// Moving along the band (src/pan.js). Run: node --test test/pan.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import '../src/pan.js';

const { reach, placed, kept, centred, aimed, along, inZoom, paced, gestures, presses } = globalThis.WaveglassPan;
const BASE = { rate: 2400000, listen: 99200000, lo: 24e6, hi: 1766e6, step: 100000, guard: 0, dir: 1 };

test('the station stays while the receiver reaches it, then goes along on the grid', () => {
  assert.deepEqual(along({ ...BASE, centre: 99.7e6 }), { view: 99.7e6, freq: 99.7e6, listen: 99.2e6 });
  assert.deepEqual(along({ ...BASE, centre: 101e6 }), { view: 101e6, freq: 101e6, listen: 100e6 });
  assert.deepEqual(along({ ...BASE, centre: 97e6, dir: -1 }), { view: 97e6, freq: 97e6, listen: 98e6 });
});
test('a station stays when only the centre moves, for as long as it is reached', () => {
  assert.equal(kept({ freq: 100e6, listen: 99.1e6, rate: 8e6 }), 99.1e6);
  assert.equal(kept({ freq: 99.1e6 + reach(8e6), listen: 99.1e6, rate: 8e6 }), 99.1e6);
  assert.equal(kept({ freq: 99.1e6 + reach(8e6) + 1, listen: 99.1e6, rate: 8e6 }), 0);
  assert.equal(kept({ freq: 100e6, listen: 0, rate: 8e6 }), 0);
});
test('a channel the receiver takes keeps its widest filter inside the band', () => {
  // 90.9 MHz from 91.963 at 2.4 MS/s: 45 % of the rate allows it, the receiver does not
  assert.equal(reach(2400000), 1010000);
  assert.equal(reach(8000000), 3600000);
  const a = along({ ...BASE, listen: 90.9e6, centre: 91.963e6 });
  assert.ok(Math.abs(a.listen - a.freq) <= 1010000 && a.listen === 91e6, JSON.stringify(a));
});
test('nothing tuned stays so, and the radio\'s range ends the way', () => {
  assert.deepEqual(along({ ...BASE, listen: 0, centre: 99.7e6 }), { view: 99.7e6, freq: 99.7e6, listen: 0 });
  assert.equal(along({ ...BASE, centre: 1 }).freq, 24e6);
  assert.equal(along({ ...BASE, centre: 9e9 }).freq, 1766e6);
});
test('the radio goes past its own spike the way the view moves', () => {
  const g = { ...BASE, guard: 150000, centre: 99.21e6 };
  assert.deepEqual(along(g), { view: 99.21e6, freq: 99.35e6, listen: 99.2e6 });
  assert.equal(along({ ...g, dir: -1 }).freq, 99.05e6);
});
test('any move the page may make is one the server takes', () => {
  let seed = 7;
  const r = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < 50000; i++) {
    const rate = [1200000, 2000000, 2400000, 8000000, 20000000][r(5)];
    const listen = 24e6 + r(1742000000);
    const a = along({ ...BASE, rate, listen, step: [500, 12500, 25000, 100000][r(4)], from: [0, 250, 5000][r(3)], guard: [0, 30000, 150000][r(3)],
      dir: r(2) ? 1 : -1, centre: listen + (r(4e7) - 2e7) });
    assert.ok(Math.abs(a.listen - a.freq) <= reach(rate) && a.freq >= 24e6 && a.freq <= 1766e6 && a.listen >= 24e6 && a.listen <= 1766e6, JSON.stringify(a));
  }
});
test('the station taken along stays on the channels of its band', () => {
  const a = along({ ...BASE, rate: 2000000, listen: 26965000, step: 10000, from: 5000, centre: 28.5e6 });
  assert.equal((a.listen - 5000) % 10000, 0);
  assert.ok(a.freq - a.listen <= reach(2000000));
  const b = along({ ...BASE, rate: 2000000, listen: 26965000, step: 10000, from: 5000, centre: 25e6, dir: -1 });
  assert.equal((b.listen - 5000) % 10000, 0);
});
test('a zoomed window moves first, and the radio takes what is left', () => {
  assert.deepEqual(inZoom([0, 100], 0.25), { zoom: [0, 100], rest: 0.25 });
  assert.deepEqual(inZoom([25, 50], 0.25), { zoom: [50, 75], rest: 0 });
  assert.deepEqual(inZoom([25, 50], -0.5), { zoom: [0, 25], rest: -0.25 });
});
test('only the newest is sent, one at a time, and a failure does not end it', async () => {
  const sent = [];
  let fail = false;
  const p = paced(async (x) => { sent.push(x); if (fail) throw new Error('away'); }, 5);
  const first = p.go(1);
  p.go(2);
  p.go(3);
  assert.equal(p.busy(), true);
  await first;
  assert.deepEqual(sent, [1, 3]);
  assert.equal(p.busy(), false);
  fail = true;
  await assert.rejects(p.go(4), /away/);
  assert.equal(p.busy(), false);
});

function stage({ grabbed = () => false, scrolls = () => false } = {}) {
  const on = (map) => (type, fn) => { map[type] = fn; };
  const el = {}; const win = {}; const frames = []; const moved = [];
  globalThis.addEventListener = on(win);
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  const held = gestures({ surfaces: [{ addEventListener: on(el) }], onMove: (px) => moved.push(px), grabbed, scrolls }).held;
  const wheel = (e) => { let kept = false; el.wheel({ deltaX: 0, deltaY: 0, deltaMode: 0, preventDefault: () => { kept = true; }, ...e }); return kept; };
  const press = (x, e) => el.pointerdown({ isPrimary: true, button: 0, clientX: x, ...e });
  const to = (x, e) => win.pointermove({ isPrimary: true, clientX: x, ...e });
  return { moved, held, wheel, press, to, up: () => win.pointerup(), frame: () => frames.splice(0).forEach((f) => f()) };
}
test('the wheel: up and right are higher, moves add up to one a frame', () => {
  const s = stage();
  assert.equal(s.wheel({ deltaY: -40 }), true);
  s.wheel({ deltaX: 10, deltaY: 1 });
  s.wheel({ deltaY: 1, deltaMode: 1 });
  s.frame();
  assert.deepEqual(s.moved, [40 + 10 - 33]);
  s.wheel({ deltaY: 5 });
  s.wheel({ deltaY: -5 });
  s.frame();
  assert.equal(s.moved.length, 1, 'there and back is no move');
});
test('the wheel is the zoom\'s with Ctrl, and the page\'s where the page scrolls', () => {
  const s = stage({ scrolls: () => true });
  assert.deepEqual([s.wheel({ deltaY: 9, ctrlKey: true }), s.wheel({ deltaY: 9, metaKey: true }), s.wheel({ deltaY: 9 }), s.wheel({ deltaX: 9 })], [false, false, false, true]);
});
test('a drag carries the band with the pointer; a click and a pinch do not', () => {
  const s = stage();
  s.to(50);
  s.press(100);
  s.to(97);
  assert.equal(s.held(), false, 'a click may tremble');
  s.to(80);
  assert.equal(s.held(), true);
  s.to(0, { isPrimary: false });
  s.frame();
  assert.deepEqual(s.moved, [20]);
  s.up();
  assert.equal(s.held(), false);
  s.press(100);
  s.press(120, { isPrimary: false });
  s.to(10);
  s.press(100, { button: 2 });
  s.to(10);
  s.frame();
  assert.equal(s.moved.length, 1);
});
test('a press on the channel\'s edge is the edge\'s', () => {
  const s = stage({ grabbed: () => true });
  s.press(100);
  s.to(10);
  s.frame();
  assert.deepEqual(s.moved, []);
});
test('a press that ends where it began is one, whatever is under it by then; a drag, a pinch and a key are none', () => {
  const el = {}; const at = [];
  presses({ addEventListener: (type, fn) => { el[type] = fn; }, getBoundingClientRect: () => ({ left: 10, top: 20 }) }, (x, y) => [x, y], (place) => at.push(place));
  const go = (type, x, y, e) => el[type]({ isPrimary: true, button: 0, clientX: x, clientY: y, ...e });
  go('pointermove', 5, 5);
  go('pointerdown', 100, 100); go('pointermove', 102, 102); go('click', 103, 102);
  assert.deepEqual(at, [[90, 80]], 'a hand may tremble: the place is where it came down');
  go('click', 103, 102);
  assert.equal(at.length, 1, 'one press is one click');
  go('pointerdown', 100, 100); go('pointermove', 160, 100); go('pointermove', 100, 100); go('click', 100, 100);
  go('pointerdown', 100, 100); go('click', 100, 105);
  go('pointerdown', 100, 100, { button: 2 }); go('click', 100, 100);
  go('pointerdown', 100, 100); go('pointerdown', 140, 100, { isPrimary: false }); go('click', 100, 100);
  assert.equal(at.length, 1);
  go('pointerdown', 100, 100); go('pointermove', 180, 100, { isPrimary: false }); go('click', 100, 100);
  assert.equal(at.length, 2, 'another finger does not move this one');
});
test('a press means what the picture showed when it came down, though the picture moves before the release', () => {
  // a chart 1000 px wide over 2 MHz; the numbers are those of the CI run in which 97.83 MHz was clicked and 97.9 played
  const picture = { freq: 97.81e6, rate: 2e6 };
  const el = {}; const heard = [];
  const grid = (hz) => Math.round(hz / 100000) * 100000;
  const meant = (x) => (x > 1000 ? null : aimed({ hz: picture.freq + (x / 1000 - 0.5) * picture.rate, near: 16000, signals: [], grid }));
  presses({ addEventListener: (type, fn) => { el[type] = fn; }, getBoundingClientRect: () => ({ left: 0, top: 0 }) }, meant, (hz) => heard.push(hz));
  const go = (type, x) => el[type]({ isPrimary: true, button: 0, clientX: x, clientY: 5 });
  go('pointerdown', 510);
  picture.freq = 97.85e6; // the frame of the tune before arrives
  go('click', 510);
  assert.deepEqual(heard, [97.8e6]);
  go('pointerdown', 1001);
  go('click', 1001);
  assert.equal(heard.length, 1, 'beside the picture a press means nothing');
});
test('a station is asked for with a centre that reaches it: the one asked for, or the nearest', () => {
  const at = { rate: 2400000, lo: 24e6, hi: 1766e6 };
  assert.equal(placed({ ...at, freq: 98e6, listen: 97.3e6 }), 98e6, 'in reach: nothing moves');
  assert.equal(placed({ ...at, freq: 159e6, listen: 156.8e6 }), 157.81e6, 'marine VHF on an RTL-SDR');
  assert.equal(placed({ ...at, freq: 98e6, listen: 145.5e6 }), 144.49e6, 'the radio went elsewhere meanwhile');
  assert.equal(placed({ ...at, freq: 1e6, listen: 24e6 }), 24e6, 'the radio\'s own range holds');
});
test('every band with a channel of its own is one an RTL-SDR takes', () => {
  let bands = 0;
  for (const f of readdirSync(new URL('../bands/', import.meta.url)).filter((x) => x.endsWith('.rhai'))) {
    const [, mhz, start] = /mhz: ([\d.]+), start: ([\d.]+)/.exec(readFileSync(new URL(`../bands/${f}`, import.meta.url), 'utf8')) || [];
    if (!start) continue;
    bands += 1;
    const freq = placed({ freq: mhz * 1e6, listen: start * 1e6, rate: 2400000, lo: 24e6, hi: 1766e6 });
    assert.ok(Math.abs(freq - start * 1e6) <= reach(2400000), f);
  }
  assert.ok(bands >= 4, `${bands} bands read`);
});
test('property: whatever is asked for, the receiver reaches it and the radio has it', () => {
  let s = 5;
  const pick = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
  for (let i = 0; i < 5000; i++) {
    const [lo, hi] = [24e6, 1766e6];
    const rate = [1024000, 2000000, 2400000, 8000000, 20000000][pick(5)];
    const [freq, listen] = [pick(2e9), lo + pick(hi - lo)];
    const c = placed({ freq, listen, rate, lo, hi });
    assert.ok(Math.abs(c - listen) <= reach(rate) && c >= lo && c <= hi, `case ${i}`);
    if (Math.abs(freq - listen) <= reach(rate) && freq >= lo && freq <= hi) assert.equal(c, freq, `case ${i}: moved for nothing`);
  }
});
const NARROW = { rate: 2400000, guard: 150000, beside: 300000, lo: 24e6, hi: 1766e6 };
test('a station picked in the view moves the picture by the least that will do', () => {
  assert.equal(centred({ ...NARROW, freq: 98e6, listen: 97.3e6 }), 98e6, 'it is reached: nothing moves');
  assert.equal(centred({ ...NARROW, freq: 98e6, listen: 96.8e6 }), 97.81e6, 'the edge the owner clicked: 190 kHz, not 1.5 MHz');
  assert.equal(centred({ ...NARROW, freq: 98e6, listen: 99.2e6 }), 98.19e6);
  assert.equal(centred({ ...NARROW, freq: 98e6, listen: 98.1e6 }), 97.95e6, 'off the spike, the near way');
  assert.equal(centred({ ...NARROW, freq: 98e6, listen: 97.9e6 }), 98.05e6);
  assert.equal(centred({ ...NARROW, freq: 98e6, listen: 145.5e6 }), 145.2e6, 'elsewhere: a view of its own');
  assert.equal(centred({ ...NARROW, freq: 24e6, listen: 24.05e6 }), 24.2e6, 'no room below');
  assert.equal(centred({ ...NARROW, freq: 1766e6, listen: 1765.95e6 }), 1765.8e6, 'no room above');
});
test('a click takes the signal under the pointer, else the grid', () => {
  const grid = (hz) => Math.round(hz / 12500) * 12500;
  const at = { near: 90e3, grid, signals: [145.5e6, 145.6e6, 145.7125e6] };
  assert.equal(aimed({ ...at, hz: 145.54e6 }), 145.5e6);
  assert.equal(aimed({ ...at, hz: 145.56e6 }), 145.6e6, 'the nearer of two');
  assert.equal(aimed({ ...at, hz: 145.9e6 }), 145.9e6);
  assert.equal(aimed({ ...at, hz: 145.906e6, signals: [] }), 145.9e6);
});
test('property: a pick in the view is reached, off the spike, and shifts it by the guard or the unreached rim at most', () => {
  let s = 9;
  const pick = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
  for (let i = 0; i < 20000; i++) {
    const rate = [1024000, 2000000, 2400000, 8000000, 20000000][pick(5)];
    const guard = [30000, 150000][pick(2)];
    const freq = 40e6 + pick(1.7e6) * 1000;
    const listen = freq - rate / 2 + pick(rate);
    const c = centred({ ...NARROW, rate, guard, freq, listen });
    const say = JSON.stringify({ rate, guard, freq, listen, c });
    assert.ok(Math.abs(c - listen) <= reach(rate) && Math.abs(c - listen) >= guard, say);
    assert.ok(Math.abs(c - freq) <= Math.max(guard, rate / 2 - reach(rate)) + 1000, say);
  }
});

test('an older response never moves a newer selection', () => {
  const apply = (hz, [ticket, echo]) => globalThis.WaveglassPan.accepted(3, ticket, hz, echo);
  assert.equal([[3, 90200000], [1, 89600000], [2, 90900000]].reduce(apply, 99000000), 90200000);
});

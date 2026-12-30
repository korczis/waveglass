// The panels of a band's view (src/panels/) in jsdom, over a band the test holds: what each says,
// what it draws and what a click does. What they compute answers the cases of proofs/Waveglass/Kit.lean,
// Panels.lean and Sky.lean. The same panels in a real browser: test/e2e.cjs. src/panels/found.js has a
// test of its own, and so has src/panels/devices.js. Run: node --test test/panels.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/floor.js';
import '../src/activity.js';
import '../src/order.js';
import '../src/pan.js';
import { cases } from './lean-cases.mjs';

const { window } = new JSDOM('<!DOCTYPE html><html lang="en"><main></main></html>');
Object.assign(globalThis, { window, document: window.document, Option: window.Option, devicePixelRatio: 2 });
Object.assign(window, { WaveglassActivity: globalThis.WaveglassActivity, WaveglassOrder: globalThis.WaveglassOrder, WaveglassPan: globalThis.WaveglassPan });
await import('../src/panels/kit.js');
for (const kind of ['constellation', 'log', 'occupancy', 'density', 'channels', 'activity', 'sky', 'stations']) await import(`../src/panels/${kind}.js`);
const { WaveglassPanels: panels, WaveglassPanelKit: kit } = window;

const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const word = (w) => w.toUpperCase();
const esc = (t) => t.replace(/</g, '&lt;');
const NAMES = { 99100000: 'Vltava' };
const NOW = 1.7667e12;
const aircraft = { sent: () => true, why: () => null, mend() {} };
const tokens = () => ({ series: '#0a141e', muted: 'grey', grid: 'line' });
// What the page answers about lines that look like interference (src/interference.js): of an even row at
// BARE Hz, perhaps one at PERHAPS Hz, and nothing about any other.
const [BARE, PERHAPS] = [7e6, 8e6];
let standing = 0; // how many lines the page counts
const LINES = {
  lineAt: ({ hz }) => (hz === BARE ? { coarse: false } : hz === PERHAPS ? { coarse: true } : null),
  lineWords: (n) => (n.coarse ? 'cannot tell' : 'interference'), lineBrief: (n) => (n.coarse ? 'perhaps one of a row' : 'one of a row'), lineWhy: (n) => (n.coarse ? 'too coarse' : 'an even row'),
  split: (all) => ({ air: all.filter((x) => x.hz !== BARE), lines: all.filter((x) => x.hz === BARE) }),
  lineCount: () => standing,
};
/** A panel in the page, with what it asked the page for: the dial, its chart, the board. */
function open(kind, more = {}) {
  const root = document.createElement('div');
  document.querySelector('main').replaceChildren(root);
  const heard = [];
  const drawn = [];
  const on = {};
  let base;
  const chart = (box, option) => { base = option; base(); return { on: (e, fn) => { on[e] = fn; }, setOption: (o) => drawn.push(o), getWidth: () => 688, getHeight: () => 176 }; };
  const kept = {};
  const board = { get: (k) => kept[k], set: (k, v) => { kept[k] = v; } };
  const panel = panels[kind].make({ root, say, word, esc, tokens, chart, board, aircraft, ...LINES, tally: (el, all) => { el.textContent = String(all.length); }, name: (hz) => NAMES[hz] || '', genre: (n) => (n ? `genre ${n}` : ''), listen: (hz) => heard.push(hz), saved: () => [98500000], ...more });
  return { root, heard, drawn, on, kept, base: () => base(), panel, paint: (view) => panel.paint({ now: NOW, dial: 0, ...view }), rows: () => [...root.querySelectorAll('li')], text: (el, part) => kit.part(el, part).textContent };
}
/** What a canvas was asked to draw; jsdom draws nothing. */
function canvas() {
  const seen = { rects: [], image: null };
  window.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() { seen.rects = []; }, fillRect: (...r) => seen.rects.push(r),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: (i) => { seen.image = i.data; } });
  Object.defineProperty(window.HTMLCanvasElement.prototype, 'clientWidth', { configurable: true, value: 240 });
  return seen;
}

test('kit: how long and since when, as proven', () => {
  const units = { 100: 's', 1000: 's', 60000: 'min' };
  const told = ([count, unit]) => `${unit === 100 ? (count / 10).toFixed(1) : count} ${units[unit]}`;
  for (const [ms, ...is] of cases('Kit', 'lasted')) assert.equal(kit.lasted(ms, say), told(is), `${ms} ms`);
  for (const [ms, is] of cases('Kit', 'since')) assert.equal(kit.ago(ms, say), `${kit.lasted(is, say)} ago`, `${ms} ms ago`);
  assert.equal(kit.mhz(446006250), '446.006');
});
test('kit: what a device said has its unit, its words and its order', () => {
  const { value, order, kind } = kit.reader({ temperature: { type: 'number', unit: '°C', digits: 1, order: 2 }, id: { type: 'number', order: 9 }, battery_ok: { type: 'boolean', order: 3 }, open: { type: 'boolean', order: 5 }, state: { type: 'string', words: { on: 'lit' }, order: 1 }, name: { type: 'string', order: 0 } }, say, word);
  assert.deepEqual([value('temperature', 21), value('id', 7), value('battery_ok', true), value('battery_ok', false), value('open', true), value('open', false), value('new', 3), value('new', 'odd'), value('state', 'on'), value('state', 'odd'), value('name', 'box')],
    ['21.0 °C', '7', 'good', 'low', 'yes', 'no', '3', 'ODD', 'LIT', 'ODD', 'BOX']);
  assert.deepEqual(order(['new', 'id', 'battery_ok', 'state']), ['state', 'battery_ok', 'id', 'new'], 'one the page was not told of comes last');
  assert.equal(kind('id').order, 9);
});
test('kit: rows stand in the order asked for whatever stood there, and one that keeps its place is not touched', () => {
  const root = document.createElement('ul');
  let puts = 0;
  const put = root.insertBefore.bind(root);
  root.insertBefore = (...a) => { puts += 1; return put(...a); };
  const paint = kit.keyed(root, () => document.createElement('li'));
  const show = (names) => { puts = 0; paint([...names], (n) => n, (li, n) => kit.set(li, n)); return root.textContent; };
  for (const [names, moved] of [['', 0], ['abcd', 4], ['abcd', 0], ['acd', 0], ['dca', 2], ['xdcya', 2], ['', 0], ['ba', 2]]) {
    assert.equal(show(names), names);
    assert.equal(puts, moved, `${names}: ${puts} put`);
  }
});
test('kit: a list somebody reaches into holds its rows, for two seconds or until the pointer leaves', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const root = document.createElement('ul');
  const paint = kit.keyed(root, () => document.createElement('li'));
  const show = (...items) => { paint(items, (x) => x[0], (li, x) => { li.textContent = x; }); return root.textContent; };
  assert.equal(show('a1', 'b1'), 'a1b1');
  for (const free of [() => root.dispatchEvent(new window.Event('pointerleave')), () => t.mock.timers.tick(2000)]) {
    root.dispatchEvent(new window.Event('pointermove'));
    t.mock.timers.tick(1999);
    assert.equal(show('b2', 'c2'), 'a1b2', 'the row there says what is new');
    free();
    assert.equal(show('b3', 'c3'), 'b3c3');
    show('a1', 'b1');
  }
});
test('kit: named readings, with ids for a link and a line of their own on a phone', () => {
  const plain = kit.facts({ snr: 'Signal' });
  plain.set({ snr: '9 dB' });
  assert.deepEqual([plain.root.textContent, plain.root.id, plain.root.classList.contains('grid-cols-[auto_1fr_auto_1fr]')], ['Signal9 dB', '', true]);
  const named = kit.facts({ snr: 'Signal' }, { id: 'quality', long: true });
  assert.deepEqual([named.root.id, named.root.querySelector('dd').id, named.root.textContent], ['quality-row', 'quality-snr', 'Signal–']);
  assert.ok(named.root.classList.contains('sm:grid-cols-[auto_1fr_auto_1fr]'));
});

test('log: the newest sixty, each with its name, length and strength, and a click listens', () => {
  const { root, heard, paint, rows, text } = open('log');
  assert.equal(panels.log.title(say), 'Log');
  paint({ log: [] });
  assert.equal(root.lastChild.classList.contains('hidden'), false);
  const e = (hz, name, from, to) => ({ hz, name, from, to, snr: 21.6 });
  paint({ log: [e(446e6, 'one', NOW, null), e(99100000, '', NOW - 9000, NOW - 5500), e(5e6, '', NOW - 9000, NOW)] });
  assert.equal(root.lastChild.classList.contains('hidden'), true);
  assert.deepEqual(rows().map((li) => ['name', 'length', 'level'].map((p) => text(li, p))),
    [['ONE · 446.000', 'on air', '+22 dB'], ['Vltava · 99.100', '3.5 s', '+22 dB'], ['5.000', '9.0 s', '+22 dB']]);
  assert.match(rows()[0].querySelector('time').textContent, /^\d\d:\d\d:\d\d/);
  rows()[1].firstChild.click();
  assert.deepEqual(heard, [99100000]);
  paint({ log: Array.from({ length: 80 }, (_, i) => e(i, '', NOW - i, NOW)) });
  assert.deepEqual([rows().length, text(rows()[59], 'name')], [60, '0.000']);
  paint({ log: [BARE, PERHAPS].map((hz) => e(hz, '', NOW - 1, null)) });
  assert.deepEqual(rows().map((li) => [text(li, 'name'), text(li, 'length')]), [['7.000 · interference', ''], ['8.000 · cannot tell', 'on air']]);
});

test('constellation: a dot stands where it is, inside the drawing, as proven', () => {
  for (const [w, reach, x, is] of cases('Symbols', 'place')) assert.equal(panels.constellation.place(w, reach, x), is, `${x} of ${reach}`);
  assert.equal(panels.constellation.reachOf([[707, 707], [-707, -1341]]), 1788);
  assert.equal(panels.constellation.reachOf([]), 4000 / 3);
});
test('constellation: the points, the places and the words agree, locked or not', () => {
  const dots = [];
  window.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() { dots.length = 0; }, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() { dots.at(-1).push('dot'); }, arc: (x, y, r) => dots.push([x, y, r]) });
  Object.defineProperty(window.HTMLCanvasElement.prototype, 'clientWidth', { configurable: true, value: 150 });
  const profile = { label: 'qpsk', table: [[707, 707], [-707, 707], [-707, -707], [707, -707]] };
  const p = open('constellation', { receiver: () => profile, tones: { green: 'on', gray: 'off' } });
  const shown = (channel) => { p.paint({ frame: { channel } }); return ['state', 'reading'].map((k) => p.text(p.root, k)); };
  const own = (id) => p.root.querySelector(`#symbols-${id}`).textContent;
  const tips = () => !kit.part(p.root, 'advice').classList.contains('hidden');
  assert.equal(panels.constellation.title(say), 'Constellation');
  assert.deepEqual(shown(null), ['nothing received yet', 'Put the dial on a digital signal: its points appear here.']);
  assert.deepEqual([tips(), dots.length, own('rate'), own('level')], [true, 4, '–', '–'], 'the places alone');
  const symbols = { rate: 4799.8, locked: true, evm: 0.0312, carrier: 12.4, points: [1, 0, 0, -1] };
  assert.deepEqual(shown({ db: -31.24, symbols }), ['locked', '2 dots stand around the 4 places, 3.1 % away from them on average.']);
  assert.deepEqual(['rate', 'evm', 'carrier', 'level'].map(own), ['4800 Bd', '3.1 %', '+12 Hz', '-31.2 dBFS']);
  assert.equal(tips(), false);
  const canvas = p.root.querySelector('canvas');
  assert.deepEqual([canvas.width, canvas.height, canvas.getAttribute('role'), canvas.getAttribute('aria-label')], [300, 300, 'img', 'Constellation: QPSK. locked']);
  // reach 4/3: right of the middle by three quarters of its half, and minus one on Q is below it
  assert.deepEqual(dots.slice(0, 2), [[262, 150, 4, 'dot'], [150, 263, 4, 'dot']]);
  assert.equal(dots.length, 6);
  assert.deepEqual(shown({ db: null, symbols: { ...symbols, locked: false, evm: 0.7, carrier: null } }), ['not locked', '2 dots, and no pattern the receiver can hold.']);
  assert.deepEqual([tips(), own('rate'), own('evm'), own('carrier'), own('level')], [true, '–', '–', '–', '–'], 'a rate is worth something only while it is held');
  assert.equal(kit.part(p.root, 'state').className.endsWith('off'), true);
  shown({ db: -30, symbols: { ...symbols, evm: null, carrier: -3 } });
  assert.deepEqual([own('evm'), own('carrier')], ['–', '-3 Hz']);
  // beside "locked" stands what it does not prove, and only there
  const warned = () => !kit.part(p.root, 'rate').classList.contains('hidden');
  assert.deepEqual([warned(), p.text(p.root, 'rate')], [true, 'The receiver can say locked at a wrong symbol rate too, so the rate has to be known.']);
  shown({ db: -30, symbols: { ...symbols, locked: false } });
  assert.equal(warned(), false, 'not locked');
});
test('occupancy: the bars, the sentence under them and the tooltip agree', () => {
  for (const [n, d, percent, busy] of cases('Panels', 'share')) assert.deepEqual([panels.occupancy.percent(n / d), panels.occupancy.busy(n / d)], [percent, busy], `${n}/${d}`);
  const { root, heard, drawn, on, base, paint } = open('occupancy');
  assert.equal(panels.occupancy.title(say), 'Occupancy');
  const channels = [{ hz: 942.4e6, name: '<b', duty: 0.97 }, { hz: 943e6, name: '', duty: 0.5 }];
  paint({ channels });
  assert.equal(root.lastChild.textContent, '1 of 2 channels in this span are on the air more than half the time.');
  assert.deepEqual([drawn[0].xAxis.data, drawn[0].series[0].data], [['942.4', '943.0'], [97, 50]]);
  const line = root.lastChild.firstChild;
  paint({ channels });
  assert.equal(root.lastChild.firstChild, line, 'the same sentence is not written again');
  const tip = base().tooltip.formatter;
  assert.deepEqual([tip([{ dataIndex: 0 }]), tip([{ dataIndex: 1 }])], ['&lt;B<br>942.400 MHz<br>97 % on air', '<br>943.000 MHz<br>50 % on air']);
  on.click({ dataIndex: 1 });
  assert.deepEqual(heard, [943e6]);
  standing = 3; // the list folds them into one entry: the lines are counted, not the entries
  paint({ channels: [...channels, { hz: BARE, name: '', duty: 1 }] });
  assert.equal(root.lastChild.textContent, '1 of 2 channels in this span are on the air more than half the time. Grey and not counted: the channels of 3 lines that look like interference.');
  assert.deepEqual([drawn.at(-1).series[0].data[2], tip([{ dataIndex: 2 }])], [{ value: 100, itemStyle: { color: 'grey' } }, '<br>7.000 MHz<br>interference']);
});

test('density: what is seen more is darker, and a click listens where it points', () => {
  const { at, shade } = panels.density;
  for (const [n, d, is] of cases('Panels', 'shade')) assert.equal(shade(n / d), is, `${n}/${d}`);
  for (const [freq, rate, x, w, is] of cases('Panels', 'at')) assert.equal(at({ freq, rate }, x, w) * 2 * w, is, `${x} of ${w}`);
  const seen = canvas();
  const { root, heard, panel, paint } = open('density');
  assert.equal(panels.density.title(say), 'Density');
  const send = (type) => root.querySelector('canvas').dispatchEvent(Object.assign(new window.MouseEvent(type, { clientX: 60 }), { isPrimary: true }));
  const click = (between = () => {}) => { send('pointerdown'); between(); send('click'); };
  click();
  assert.deepEqual(heard, [], 'nothing was read yet');
  const frame = { freq: 98e6, rate: 8e6, bins: 256, floor: -90, db: Array(256).fill(-90) };
  frame.db[64] = -40;
  for (let i = 0; i < 100; i += 1) panel.read(frame);
  paint({ frame });
  assert.deepEqual([...root.querySelectorAll('p span')].map((s) => s.textContent), ['94.000 MHz', '102.000 MHz']);
  const dark = (row, column) => seen.image[(row * 256 + column) * 4 + 3];
  assert.deepEqual([...seen.image.slice(0, 3)], [10, 20, 30], 'the colour of the theme');
  assert.deepEqual([dark(3, 64), dark(3, 65), dark(43, 65)], [255, 0, 255], 'the carrier high, the noise low');
  click();
  assert.deepEqual(heard, [96e6]);
  const later = { ...frame, freq: 100e6 };
  panel.read(later);
  click();
  assert.deepEqual(heard, [96e6, 96e6], 'the drawing still shows the span before');
  click(() => paint({ frame: later }));
  assert.deepEqual(heard, [96e6, 96e6, 96e6], 'drawn anew under the press');
  click();
  assert.equal(heard.at(-1), 98e6);
});

test('channels: the plan first, a lit tile, a bar in steps, and the dial\'s own scrolled to once', () => {
  const { bar, scroll, order } = panels.channels;
  for (const [t, is] of cases('Panels', 'bar')) assert.equal(bar(t / 10), is, `${t / 10} dB`);
  for (const [top, bottom, from, to, twice] of cases('Panels', 'scroll')) {
    assert.equal(2 * scroll({ top, bottom, height: bottom - top }, { top: from, bottom: to, height: to - from }), twice, `${top} to ${bottom}`);
  }
  assert.ok(order({ planned: true, hz: 9 }, { planned: false, hz: 1 }) < 0 && order({ planned: true, hz: 1 }, { planned: true, hz: 9 }) < 0);
  const { root, heard, paint, rows, text } = open('channels');
  assert.equal(panels.channels.title(say), 'Channels');
  const channels = [{ hz: 1e6, name: '', planned: false, snr: 80, open: true }, { hz: 3e6, name: 'b', about: 'c<', planned: true, snr: 0 }, { hz: 2e6, name: 'a', planned: true, snr: 25 }];
  paint({ channels, dial: 3e6 }); // no box to scroll
  assert.deepEqual(rows().map((li) => [text(li, 'name'), text(li, 'state'), kit.part(li, 'bar').style.width, li.firstChild.dataset.open, li.firstChild.getAttribute('aria-pressed')]),
    [['A', '', '50%', 'undefined', 'false'], ['B', '', '0%', 'undefined', 'true'], ['heard', 'on air', '100%', 'true', 'false']]);
  assert.match(rows()[1].innerHTML, /C&lt;/);
  rows()[0].firstChild.click();
  assert.deepEqual(heard, [2e6]);
  const box = root.parentElement;
  box.className = 'overflow-y-auto';
  box.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300 });
  for (const li of rows()) li.firstChild.getBoundingClientRect = () => ({ top: 900, bottom: 956, height: 56 });
  paint({ channels, dial: 3e6 });
  assert.equal(box.scrollTop, 0, 'chosen before: the reader may have scrolled away');
  paint({ channels, dial: 2e6 });
  assert.equal(box.scrollTop, 678);
  paint({ channels, dial: 7e6 }); // none of the board's
  assert.equal(box.scrollTop, 678);
  box.className = '';
  paint({ channels: [BARE, PERHAPS].map((hz) => ({ hz, name: 'x', planned: true, snr: 20, open: true })) });
  assert.deepEqual(rows().map((li) => [text(li, 'state'), text(li, 'line'), li.firstChild.title, li.firstChild.dataset.open]), [['', 'interference', 'an even row', 'false'], ['on air', 'cannot tell', 'too coarse', 'true']]);
});

test('activity: a line for each channel heard in the last two minutes, every transmission on it', () => {
  const W = 120000;
  for (const [began, ended, left, wide] of cases('Panels', 'span')) {
    const is = panels.activity.span({ from: NOW - began, to: ended ? NOW - ended : null }, NOW, 480).map((x) => Math.round(x * W));
    assert.deepEqual(is, [left, wide], `${began} to ${ended} ms ago`);
  }
  const seen = canvas();
  const { root, heard, paint, rows, text } = open('activity');
  assert.equal(panels.activity.title(say), 'Activity');
  const channels = [{ hz: 1e6, name: 'a', duty: 0.256 }, { hz: 99100000, name: '', duty: 1 }, { hz: 3e6, name: '', duty: 0 }, { hz: 4e6, name: '', duty: 0 }];
  const [, axis, empty] = root.children;
  paint({ channels, log: [{ hz: 4e6, from: NOW - 2 * W, to: NOW - W }] });
  assert.deepEqual([axis, empty].map((el) => el.classList.contains('hidden')), [true, false], 'what ended before is gone');
  paint({ channels, dial: 3e6, log: [{ hz: 3e6, from: NOW, to: null }, { hz: 1e6, from: NOW - W, to: null }, { hz: 99100000, from: NOW - 9, to: NOW - 5 }] });
  assert.deepEqual([axis, empty].map((el) => el.classList.contains('hidden')), [false, true]);
  assert.deepEqual(rows().map((li) => [text(li, 'name'), text(li, 'duty'), li.firstChild.getAttribute('aria-pressed')]),
    [['A · 1.000', '26 % on air', 'false'], ['Vltava · 99.100', '100 % on air', 'false'], ['3.000', '0 % on air', 'true']]);
  assert.deepEqual(seen.rects, [[478, 0, 2, 12]], 'one that begins now is on the line, not beyond its end');
  assert.equal(rows()[0].querySelector('canvas').width, 480);
  paint({ channels, log: [{ hz: 1e6, from: NOW - W, to: null }] });
  assert.deepEqual(seen.rects, [[0, 0, 480, 12]]);
  rows()[0].firstChild.click();
  assert.deepEqual(heard, [1e6]);
  paint({ channels: [BARE, PERHAPS].map((hz) => ({ hz, name: '', duty: 1 })), log: [BARE, PERHAPS].map((hz) => ({ hz, from: NOW - W, to: null })) });
  assert.deepEqual(rows().map((li) => [text(li, 'duty'), li.firstChild.title]), [['interference', 'an even row'], ['100 % on air', 'too coarse']]);
});

test('sky: each aircraft at its place on one scale, also across the date line', () => {
  for (const [a, b, is] of cases('Sky', 'near')) assert.equal(Math.round(panels.sky.near(a / 1e4, b / 1e4) * 1e4), is, `${a} from ${b}`);
  for (const [reach, wide, high, ...is] of cases('Sky', 'axes')) assert.deepEqual(panels.sky.axes(reach, wide, high), is);
  let why = { kind: 'rate', text: 'too slow', fix: true };
  let mended = 0;
  const { root, drawn, base, paint } = open('sky', { aircraft: { why: () => why, mend: () => { mended += 1; } } });
  assert.equal(panels.sky.title(say), 'Sky');
  const note = root.lastChild;
  const plane = (device, values, trend = []) => ({ device, values, trend: [...trend, values].map((v) => ({ values: v })) });
  const show = (...devices) => { paint({ frame: { devices: { devices } } }); return drawn.at(-1); };
  paint({ frame: {} });
  assert.equal(note.textContent, '');
  const said = root.querySelector('[data-why]');
  assert.deepEqual([said.dataset.why, said.firstChild.textContent, said.classList.contains('hidden')], ['rate', 'too slow', false]);
  said.querySelector('[data-mend]').click();
  assert.equal(mended, 1, 'its button puts it right');
  why = { text: 'a silent sky' };
  paint({ frame: { devices: { devices: [] } } });
  assert.deepEqual([said.dataset.why, said.lastChild.classList.contains('hidden')], ['', true]);
  why = null;
  assert.deepEqual(drawn[0].series.map((s) => s.id), ['aircraft']);
  const [low, high] = [{ latitude: 50, longitude: 14, callsign: 'A<', altitude: 36000, speed: 450, track: 80 }, { latitude: 51, longitude: 14 }];
  const map = show(plane(7, high), plane(2, low, [{ altitude: 1 }, { latitude: 49.9, longitude: 14 }]), plane(9, { callsign: 'X' }));
  assert.match(note.textContent, /known place: 2\./);
  assert.deepEqual(map.series.map((s) => s.id), ['way-2', 'way-7', 'aircraft']);
  assert.deepEqual(map.series[0].data, [[0, -66.7], [0, -55.6]], 'the way it came, where it said so');
  const { data, label } = map.series[2];
  assert.deepEqual(data.map((d) => [d.value, d.symbolRotate]), [[[0, -55.6], -80], [[0, 55.6], -0]]);
  assert.deepEqual([map.xAxis, map.yAxis], [{ min: -360, max: 360 }, { min: -77, max: 77 }]);
  assert.deepEqual(data.map((d) => label.formatter({ data: d })), ['A<\n36,000 ft', 'device 7']);
  const drawings = drawn.length;
  show(plane(2, low, [{ latitude: 49.9, longitude: 14 }]), plane(7, high));
  assert.equal(drawn.length, drawings, 'nothing new is not drawn again');
  assert.equal(base().tooltip.formatter({ data: data[0] }), 'A&lt;<br>36,000 ft<br>450 kt');
  const words = note.firstChild;
  show(plane(2, low), plane(7, high));
  assert.deepEqual([drawn.length, note.firstChild === words], [drawings + 1, true], 'a new theme draws the same again');
  // 0.2 degrees apart on the equator, one on either side of the date line
  const pacific = show(plane(1, { latitude: 0, longitude: 179.9 }), plane(2, { latitude: 0, longitude: -179.9 }));
  assert.deepEqual(pacific.series.at(-1).data.map((d) => d.value), [[-11.1, 0], [11.1, 0]]);
});

test('stations: who plays what and since when, in the order chosen, also before the first frame', () => {
  const thrown = [];
  window.addEventListener('error', (e) => { thrown.push(e.message); e.preventDefault(); });
  const { root, heard, kept, paint, rows, text } = open('stations');
  assert.equal(panels.stations.title(say), 'Stations');
  const choice = root.querySelector('select');
  const choose = (id) => { choice.value = id; choice.dispatchEvent(new window.Event('change')); };
  assert.deepEqual([choice.value, [...choice.options].map((o) => o.text)], ['name', ['Name', 'Frequency', 'Strongest first']]);
  choose('level');
  assert.deepEqual([kept.order, thrown], ['level', []]);
  paint({ signals: [], settled: false });
  assert.equal(root.lastChild.textContent, 'Reading the band…');
  root.querySelector('[data-filter="all"]').click();
  paint({ signals: [], settled: true });
  assert.match(root.lastChild.textContent, /^No station/);
  assert.equal(root.lastChild.classList.contains('hidden'), false);
  const signals = [{ hz: 97700000, level: 9, station: null }, { hz: 98500000, level: 20, station: { at: NOW / 1000 - 90, rt: '', pty: 0 } },
    { hz: 99100000, level: 30, station: { at: NOW / 1000 - 14, rt: 'Hello', pty: 10 } }];
  paint({ signals, settled: true, dial: 99100000 });
  assert.equal(root.lastChild.classList.contains('hidden'), true);
  assert.deepEqual(rows().map((li) => ['name', 'mhz', 'says', 'age'].map((p) => text(li, p))), [['Vltava', '99.100', 'Hello · genre 10', 'now'],
    ['No RDS name yet', '98.500', '', '2 min'], ['No RDS name yet', '97.700', '', '–']]);
  assert.deepEqual(rows().map((li) => [text(li, 'level'), kit.part(li, 'bar').style.width, kit.part(li, 'age').title]), [['+30 dB', '60%', 'RDS now'], ['+20 dB', '40%', 'RDS 2 min ago'], ['+9 dB', '18%', '']]);
  assert.deepEqual(rows().map((li) => [li.firstChild.getAttribute('aria-pressed'), kit.part(li, 'name').classList.contains('font-semibold'), kit.part(li, 'name').classList.contains('text-body')]),
    [['true', true, false], ['false', false, true], ['false', false, true]]);
  rows()[0].firstChild.click();
  assert.deepEqual(heard, [99100000]);
  choose('frequency');
  assert.equal(text(rows()[0], 'mhz'), '97.700');
  paint({ signals: [{ hz: BARE, level: 9, station: null }], settled: true });
  assert.deepEqual([text(rows()[0], 'name'), kit.part(rows()[0], 'name').title], ['interference', 'an even row']);
});
test('stations: found by name, frequency, genre or text, of all, those with RDS or those saved', () => {
  const { root, paint, rows, text } = open('stations');
  const signals = [{ hz: 97700000, level: 70, station: null }, { hz: 98500000, level: -3, station: { at: NOW / 1000 - 90, rt: '', pty: 3 } },
    { hz: 99100000, level: 30, station: { at: NOW / 1000 - 14, rt: 'Hello, world', pty: 10 } }];
  const find = (what) => { const field = root.querySelector('input'); field.value = what; field.dispatchEvent(new window.Event('input')); return rows().map((li) => text(li, 'mhz')); };
  const press = (kind) => { root.querySelector(`[data-filter="${kind}"]`).click(); return rows().map((li) => text(li, 'mhz')); };
  assert.deepEqual(find('99,1'), [], 'also before the first frame');
  paint({ signals, settled: true });
  assert.deepEqual(rows().map((li) => text(li, 'mhz')), ['99.100']);
  for (const [what, is] of [[' VLTAVA ', ['99.100']], ['99.1', ['99.100']], ['hello, w', ['99.100']], ['genre 3', ['98.500']], ['', ['99.100', '97.700', '98.500']]]) assert.deepEqual(find(what), is, what);
  assert.deepEqual(rows().slice(1).map((li) => kit.part(li, 'bar').style.width), ['100%', '0%'], 'a bar stays in its place');
  root.parentElement.scrollTop = 50;
  assert.deepEqual([press('rds'), root.parentElement.scrollTop], [['99.100', '98.500'], 0]);
  assert.deepEqual(press('saved'), ['98.500']);
  assert.deepEqual([...root.querySelectorAll('[data-filter]')].map((b) => [b.textContent, b.getAttribute('aria-pressed')]), [['All', 'false'], ['With RDS', 'false'], ['Saved', 'true']]);
  const count = root.querySelector('.text-fg-brand');
  assert.deepEqual([count.textContent, root.lastChild.classList.contains('hidden')], ['1', true]);
  assert.deepEqual([find('vltava'), count.textContent, root.lastChild.textContent, root.lastChild.classList.contains('hidden')], [[], '0', 'No matching stations.', false]);
});
test('stations: the one tuned in is brought into view, once, as proven', () => {
  for (const [high, over, y, tall, is] of cases('Panels', 'shown')) {
    const { root, paint } = open('stations');
    const box = root.parentElement;
    box.scrollTop = 1000;
    const size = (el, name, value) => Object.defineProperty(el, name, { configurable: true, value });
    size(box, 'clientHeight', high);
    size(root.firstChild, 'offsetHeight', over);
    const signals = [{ hz: 99100000, level: 30, station: null }];
    paint({ signals, settled: true });
    const li = root.querySelector('li');
    size(li, 'offsetHeight', tall);
    li.getBoundingClientRect = () => ({ top: 7 + y + 1000 - box.scrollTop });
    box.getBoundingClientRect = () => ({ top: 7 });
    paint({ signals, settled: true, dial: 99100000 });
    assert.equal(box.scrollTop, 1000, 'a panel that is not shown moves nothing');
    size(root, 'offsetHeight', 500);
    paint({ signals, settled: true, dial: 99100000 });
    assert.equal(y + 1000 - box.scrollTop, is, `${y} of ${high}`);
    box.scrollTop = 0;
    paint({ signals, settled: true, dial: 99100000 });
    assert.equal(box.scrollTop, 0, 'the reader scrolls on');
    delete box.getBoundingClientRect;
    delete box.clientHeight;
  }
});

// The screen and the buttons of whichever device is open (src/gear/face.js). Run: node --test test/face.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/gear/face.js';
import { page } from './fake-dom.mjs';

const { WaveglassFace: Face } = globalThis;
const KEYS = [{ key: 'up', label: 'Up', on: 'ArrowUp', at: 2 }, { key: 'ok', label: 'OK', on: 'Enter', at: 5 }];
const later = () => new Promise((r) => { setTimeout(r, 1); });
function made() {
  const dom = page();
  globalThis.document = dom.document;
  const at = { open: 'a', failed: [] };
  const face = Face({ $: dom.$, say: (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), name: (id) => `the lamp ${id}`, open: () => at.open, failed: (e) => at.failed.push(e.message) });
  return { ...dom, at, face, hidden: () => dom.$('unit-device').classList.contains('hidden') };
}
const frame = (at) => { const f = new Uint8Array(1024); f[at] = 1; return f; };
const dark = (p) => { const i = p.$('unit-screen').painted; return Array.from({ length: 128 }, (_, x) => x).filter((x) => i[x * 4] === 0); };

test('the pane shows the device that is open, and takes the buttons to it alone', async () => {
  const p = made();
  const [a, b] = [[], []];
  const one = p.face.put('a', { width: 128, height: 64, keys: KEYS, press: async (...k) => a.push(k) });
  const two = p.face.put('b', { width: 128, height: 64, keys: KEYS, press: async (...k) => b.push(k) });
  one.draw(frame(3));
  two.draw(frame(9));
  assert.deepEqual(dark(p), [3], 'the other one draws nothing here');
  await p.button('ok').fire('click');
  p.at.open = 'b';
  p.face.paint();
  assert.deepEqual(dark(p), [9], 'its last frame is there at once');
  await p.button('up').fire('click');
  assert.deepEqual([a, b], [[['ok', false]], [['up', false]]]);
  two.end();
  assert.equal(p.hidden(), true);
  assert.deepEqual([p.face.has('a'), p.face.has('b')], [true, false]);
  p.face.put('b', { width: 128, height: 64, keys: KEYS, reach: 'It opens the door.', press() {} }).end();
  p.face.put('c', { width: 128, height: 64, keys: KEYS, reach: 'It opens the door.', press() {} });
  assert.deepEqual(['a', 'b', 'c'].map(p.face.reach), ['', '', 'It opens the door.'], 'what its buttons can do, where its driver says so');
  await p.button('up').fire('click'); // nobody is there to be pressed
});
test('one that may not be pressed is not, by the pointer or by a key; a failure is said', async () => {
  const p = made();
  let pressed = 0;
  const own = p.face.put('a', { width: 128, height: 64, keys: KEYS, lets: false, press: async () => { pressed += 1; throw new Error('gone'); } });
  assert.ok(p.$('unit-keys').kids.every((b) => b.disabled));
  await p.button('ok').fire('click');
  p.$('unit-screen').fire('keydown', { key: 'Enter' });
  await later();
  assert.equal(pressed, 0);
  own.lets(true);
  assert.ok(p.$('unit-keys').kids.every((b) => !b.disabled));
  p.$('unit-screen').fire('keydown', { key: 'Enter' });
  await later();
  assert.deepEqual([pressed, p.at.failed], [1, ['gone']]);
});
test('a button that may still be down is told over every pane, whoever pressed it, until that is dismissed', async () => {
  const p = made();
  let wrong = Object.assign(new Error('it may be down'), { held: true });
  p.face.put('a', { width: 128, height: 64, keys: KEYS, press: async () => { if (wrong) throw wrong; } });
  p.$('unit-held').classList.toggle('hidden', true); // as the page has it at first
  const told = () => [!p.$('unit-held').classList.contains('hidden'), p.$('unit-held-said').textContent];
  p.at.open = 'b'; // another pane
  await assert.rejects(p.face.press('a', 'ok'), /may be down/);
  assert.deepEqual(told(), [true, 'OK on the lamp a may still be down: it may be down']);
  wrong = null;
  await p.face.press('a', 'ok');
  assert.deepEqual(told()[0], true, 'a good press since is no news against that');
  p.$('btn-unit-held').fire('click');
  assert.equal(told()[0], false);
  wrong = new Error('the card is not there');
  await assert.rejects(p.face.press('a', 'ok'));
  assert.equal(told()[0], false, 'another failure is not that');
  wrong = Object.assign(new Error('again'), { held: true });
  p.at.open = 'a';
  await p.button('ok').fire('click');
  assert.deepEqual([told(), p.at.failed], [[true, 'OK on the lamp a may still be down: again'], ['again']]);
});
test('who watches has the last frame at once and each new one until they stop; what is no frame is left out', () => {
  const p = made();
  const own = p.face.put('a', { width: 128, height: 64, keys: KEYS, press() {} });
  own.draw(frame(1));
  const seen = [];
  let rested = 0;
  const stop = p.face.watch('a', (f) => seen.push(f.indexOf(1)), () => { rested += 1; });
  own.draw(frame(2));
  own.draw(new Uint8Array(10));
  own.rest(true);
  own.rest(true);
  assert.deepEqual([p.hidden(), p.face.rests('a'), rested], [true, true, 1], 'told once');
  own.rest(false);
  assert.equal(rested, 2);
  stop();
  own.rest(true);
  own.rest(false);
  assert.equal(rested, 2);
  own.draw(frame(5));
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(p.face.size('a'), { width: 128, height: 64 });
});
test('property: a pixel is read where it was written, on a screen of any size', () => {
  let s = 7;
  const pick = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
  for (let i = 0; i < 2000; i++) {
    const [w, h] = [1 + pick(200), 8 * (1 + pick(12))];
    const [x, y] = [pick(w), pick(h)];
    const f = new Uint8Array(w * (h / 8));
    f[x + Math.floor(y / 8) * w] = 2 ** (y % 8);
    const [u, v] = [pick(w), pick(h)];
    assert.equal(Face.lit(f, w, x, y), true, `case ${i}`);
    assert.equal(Face.lit(f, w, u, v), u === x && v === y, `case ${i}: another pixel`);
  }
});
test('a press that is held is a long one, by the pointer or with Shift; other keys are the page\'s; the screen fills the window', async () => {
  const p = made();
  const got = [];
  const own = p.face.put('a', { width: 64, height: 32, keys: KEYS, press: async (...k) => got.push(k) });
  own.draw(new Uint8Array(256));
  assert.deepEqual([p.$('unit-screen').width, p.$('unit-screen').height], [64, 32]);
  p.button('ok').fire('pointerdown', { timeStamp: 100 });
  await p.button('ok').fire('click', { timeStamp: 600 });
  p.button('ok').fire('pointerdown', { timeStamp: 1000 });
  await p.button('ok').fire('click', { timeStamp: 1100 });
  p.$('unit-screen').fire('keydown', { key: 'Enter', shiftKey: true });
  p.$('unit-screen').fire('keydown', { key: 'q' });
  await later();
  assert.deepEqual(got, [['ok', true], ['ok', false], ['ok', true]]);
  await p.face.press('a', 'up', false);
  assert.deepEqual([p.face.keys('gone'), p.face.size('gone'), p.face.rests('gone'), p.face.reach('gone')], [[], { width: 0, height: 0 }, true, '']);
  await assert.rejects(p.face.press('gone', 'up', false), /not connected any more/);
  assert.equal(got.length, 4);
  p.$('unit-large').fire('click');
  assert.equal(p.$('unit-stage').full, true);
  p.face.put('a', { width: 64, height: 32, keys: KEYS, press() {} });
  own.end(); // the old one's end takes nothing from the new
  assert.equal(p.face.has('a'), true);
});
test('the pane is painted anew when another device is opened, and says so to the one it is of now', () => {
  const p = made();
  const told = [];
  for (const id of ['a', 'b']) p.face.put(id, { width: 128, height: 64, keys: KEYS, press() {}, shown: () => told.push(id) });
  told.length = 0;
  p.face.follow(); // the same one
  p.at.open = 'b';
  p.face.follow();
  p.face.follow();
  assert.deepEqual([told, p.face.open()], [['b'], 'b']);
});
test('its buttons are drawn from what the device says of them, and are worked by their keys', async () => {
  const p = made();
  const got = [];
  p.face.put('a', { width: 8, height: 8, press: async (...k) => got.push(k), keys: [{ key: 'a', label: 'Record', on: 'r', at: 1 }, { key: 'b', label: 'Down', on: 'ArrowDown', at: 6 }] });
  const [a, b] = p.$('unit-keys').kids;
  assert.deepEqual([a.textContent, a.style.gridArea, b.attrs['aria-label'], b.style.gridArea, b.textContent], ['Record', '1 / 1', 'Down', '2 / 3', '']);
  p.$('unit-screen').fire('keydown', { key: 'r', shiftKey: false });
  await later();
  await b.fire('click');
  assert.deepEqual(got, [['a', false], ['b', false]]);
  assert.deepEqual(p.face.keys('a').map((k) => k.key), ['a', 'b']);
  p.at.open = 'none';
  p.face.follow();
  p.$('unit-screen').fire('keydown', { key: 'r' }); // nobody is there
  const bare = p.face.put('c', { width: 8, height: 8, press() {} });
  assert.deepEqual(p.face.keys('c'), []);
  bare.end();
});

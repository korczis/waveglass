// The screen and the buttons of whichever device is open (src/gear/face.js). Run: node --test test/face.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/gear/face.js';
import { page } from './fake-dom.mjs';

const { WaveglassFace: Face } = globalThis;
const later = () => new Promise((r) => { setTimeout(r, 1); });
function made() {
  const dom = page(['up', 'ok']);
  globalThis.document = dom.document;
  const at = { open: 'a', failed: [] };
  const face = Face({ $: dom.$, open: () => at.open, failed: (e) => at.failed.push(e.message) });
  return { ...dom, at, face, hidden: () => dom.$('unit-device').classList.contains('hidden') };
}
const frame = (at) => { const f = new Uint8Array(1024); f[at] = 1; return f; };
const dark = (p) => { const i = p.$('unit-screen').painted; return Array.from({ length: 128 }, (_, x) => x).filter((x) => i[x * 4] === 0); };

test('the pane shows the device that is open, and takes the buttons to it alone', async () => {
  const p = made();
  const [a, b] = [[], []];
  const one = p.face.put('a', { width: 128, height: 64, press: async (...k) => a.push(k) });
  const two = p.face.put('b', { width: 128, height: 64, press: async (...k) => b.push(k) });
  one.draw(frame(3));
  two.draw(frame(9));
  assert.deepEqual(dark(p), [3], 'the other one draws nothing here');
  await p.buttons[1].fire('click');
  p.at.open = 'b';
  p.face.paint();
  assert.deepEqual(dark(p), [9], 'its last frame is there at once');
  await p.buttons[0].fire('click');
  assert.deepEqual([a, b], [[['ok', false]], [['up', false]]]);
  two.end();
  assert.equal(p.hidden(), true);
  assert.deepEqual([p.face.has('a'), p.face.has('b')], [true, false]);
  await p.buttons[0].fire('click'); // nobody is there to be pressed
});
test('one that may not be pressed is not, by the pointer or by a key; a failure is said', async () => {
  const p = made();
  let pressed = 0;
  const own = p.face.put('a', { width: 128, height: 64, lets: false, press: async () => { pressed += 1; throw new Error('gone'); } });
  assert.ok(p.buttons.every((b) => b.disabled));
  await p.buttons[1].fire('click');
  p.$('unit-screen').fire('keydown', { key: 'Enter' });
  await later();
  assert.equal(pressed, 0);
  own.lets(true);
  assert.ok(p.buttons.every((b) => !b.disabled));
  p.$('unit-screen').fire('keydown', { key: 'Enter' });
  await later();
  assert.deepEqual([pressed, p.at.failed], [1, ['gone']]);
});
test('who watches has the last frame at once and each new one until they stop; what is no frame is left out', () => {
  const p = made();
  const own = p.face.put('a', { width: 128, height: 64, press() {} });
  own.draw(frame(1));
  const seen = [];
  const stop = p.face.watch('a', (f) => seen.push(f.indexOf(1)));
  own.draw(frame(2));
  own.draw(new Uint8Array(10));
  own.rest(true);
  assert.equal(p.hidden(), true);
  own.rest(false);
  stop();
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
  const own = p.face.put('a', { width: 64, height: 32, press: async (...k) => got.push(k) });
  own.draw(new Uint8Array(256));
  assert.deepEqual([p.$('unit-screen').width, p.$('unit-screen').height], [64, 32]);
  p.buttons[1].fire('pointerdown', { timeStamp: 100 });
  await p.buttons[1].fire('click', { timeStamp: 600 });
  p.buttons[1].fire('pointerdown', { timeStamp: 1000 });
  await p.buttons[1].fire('click', { timeStamp: 1100 });
  p.$('unit-screen').fire('keydown', { key: 'Enter', shiftKey: true });
  p.$('unit-screen').fire('keydown', { key: 'q' });
  await later();
  assert.deepEqual(got, [['ok', true], ['ok', false], ['ok', true]]);
  await p.face.press('a', 'up', false);
  assert.equal(got.length, 4);
  p.$('unit-large').fire('click');
  assert.equal(p.$('unit-stage').full, true);
  p.face.put('a', { width: 64, height: 32, press() {} });
  own.end(); // the old one's end takes nothing from the new
  assert.equal(p.face.has('a'), true);
});

// The band's pulse (src/pulse.js) on a canvas that writes down its bars. In a real browser: test/e2e.cjs.
// Run: node --test test/pulse.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guards } from './guards.mjs';

globalThis.window = globalThis;
globalThis.devicePixelRatio = 1;
await import('../src/pulse.js');

/** The bars drawn on a canvas `w` by `h` pixels. */
function made(w, h) {
  const c = { bars: [], ink: 'navy' };
  c.canvas = { clientWidth: w, clientHeight: h, getContext: () => ({ set fillStyle(v) { c.fill = v; }, fillRect: (...r) => c.bars.push(r) }) };
  c.paint = window.WaveglassPulse({ canvas: c.canvas, tokens: () => ({ series: c.ink }) }).paint;
  return c;
}

test('every bar has its proven height and place, and stands on the ground', () => {
  for (const [[h, pulse], heights, line] of guards('Pulse', 'heights')) {
    const c = made(240, h / 1000);
    c.paint(pulse.map((v) => v / 1000));
    assert.deepEqual(c.bars.map(([, , , tall]) => Math.floor(tall * 1000 + 1e-6)), heights, line);
    for (const [, y, , tall] of c.bars) assert.ok(Math.abs(y + tall - h / 1000) < 1e-9, line);
  }
  for (const [[w, n], places, line] of guards('Pulse', 'places')) {
    const c = made(w, 40);
    c.paint(Array(n).fill(0.1));
    assert.deepEqual(c.bars.map(([x]) => x), places, line);
  }
});
test('it is drawn when it changed, in the theme\'s colour and the screen\'s pixels, and not while it is hidden', () => {
  const c = made(120, 20);
  c.paint([0.5]);
  c.paint([0.5]);
  assert.deepEqual([c.bars.length, c.fill], [1, 'navy']);
  c.ink = 'white';
  globalThis.devicePixelRatio = 2;
  c.paint([0.5]);
  assert.deepEqual([c.bars.length, c.fill, c.canvas.width, c.canvas.height], [2, 'white', 240, 40]);
  c.canvas.clientWidth = 0;
  c.paint([0.7]);
  assert.equal(c.bars.length, 2);
  globalThis.devicePixelRatio = 1;
});

// How many rows of the waterfall a frame fills (src/rows.js). Run: node --test test/rows.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/rows.js';

const T = 1766700000;
/** The rows of frames `gaps` seconds apart. */
const fill = (gaps) => { const r = globalThis.WaveglassRows(); let t = T; return [r.of(t), ...gaps.map((g) => r.of(t += g))]; };
const sum = (a) => a.reduce((x, y) => x + y, 0);

test('ten seconds are 300 rows at any pace of frames', () => {
  for (const pace of [30, 24, 15, 10]) {
    const rows = fill(Array(10 * pace).fill(1 / pace));
    assert.ok(Math.abs(sum(rows) - 301) <= 1, `${pace} a second: ${sum(rows)}`);
  }
});
test('at 10 a second a frame is three rows, at 30 usually one', () => {
  assert.deepEqual(fill([0.1, 0.1, 0.1]), [1, 3, 3, 3]);
  assert.ok(fill(Array(99).fill(1 / 30)).filter((n) => n === 1).length > 90);
});
test('two frames at once still move, and a third waits', () => assert.deepEqual(fill([0, 0, 0.034]), [1, 1, 0, 1]));
test('a pause is left out, and counting goes on after it', () => assert.deepEqual(fill([60, 0.1]), [1, 6, 3]));
test('a clock set back, or another radio, starts again', () => assert.deepEqual(fill([-3600, 0.1]), [1, 1, 3]));

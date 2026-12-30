// The colours of the waterfall (src/ramp.js). Run: node --test test/ramp.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/labs/kit.js';
import '../src/ramp.js';

const { RAMPS, RANGE_DB, UNDER_DB, table, step } = globalThis.WaveglassRamp;
const { lightness } = globalThis.WaveglassLabKit;
const along = (stops) => { const t = table(stops); return Array.from({ length: 256 }, (_, i) => lightness(t.subarray(i * 3, i * 3 + 3))); };

test('a stronger signal never looks weaker, and 6 dB more can always be seen', () => {
  for (const [name, stops] of Object.entries(RAMPS)) {
    const l = along(stops);
    const way = Math.sign(l[255] - l[0]);
    assert.equal(way, name === 'dark' ? 1 : -1, 'noise is as dark, or as light, as the page');
    let top = -Infinity;
    l.forEach((v, i) => { top = Math.max(top, v * way); assert.ok(top - v * way < 0.1, `${name}: step ${i} turns back by ${top - v * way}`); });
    const six = Math.round((6 / RANGE_DB) * 255);
    for (let i = six; i < 256; i++) assert.ok((l[i] - l[i - six]) * way > 5, `${name}: 6 dB up to step ${i} change the lightness by ${l[i] - l[i - six]}`);
  }
});
test('the ramp the waterfall had until December 2026 is what this refuses', () => {
  const l = along(['#f8fafc', '#bfdbfe', '#2a78d6', '#1baf7a', '#eda100', '#7c2d12']);
  assert.ok(Math.max(...l.slice(102, 205)) - l[102] > 20, 'a signal 35 dB over the floor was lighter than one at 16 dB');
});
test('the table begins and ends with the stops, whatever their number', () => {
  for (const stops of [['#000000', '#ffffff'], ['#102030', '#405060', '#708090']]) {
    const t = table(stops);
    const at = (i) => `#${[...t.subarray(i * 3, i * 3 + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    assert.deepEqual([t.length, at(0), at(255)], [768, stops[0], stops.at(-1)]);
  }
});
test('a level under the range takes the first colour, one over it the last', () => {
  assert.deepEqual([-200, -100 - UNDER_DB, -100 - UNDER_DB + RANGE_DB, 0].map((db) => step(db, -100)), [0, 0, 255, 255]);
  assert.equal(step(-79, -100), 128);
});

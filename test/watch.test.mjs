// The page's digest of a watched band (src/watch.js) answers as the server's does
// (native/server/tests/watch.rs reads the same cases). Run: node --test test/watch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/floor.js';
import '../src/watch.js';

const { create } = globalThis.WaveglassWatch;
for (const c of JSON.parse(readFileSync(new URL('watch-cases.json', import.meta.url), 'utf8'))) {
  test(c.name, () => {
    const w = create();
    c.frames.forEach((f) => w.take(f));
    assert.deepEqual(w.told(), c.told);
  });
}
test('the strongest 24 are told, and how many more there were', () => {
  const w = create();
  w.take({ freq: 1e8, rate: 8e6, rbw: 1000, floor: -90, simulated: true, peaks: Array.from({ length: 30 }, (_, i) => ({ hz: 97e6 + i * 1e5, db: -20 - (i % 5) })) });
  const { signals, more } = w.told();
  assert.deepEqual([signals.length, more, signals[0].mhz, signals[1].mhz], [24, 6, 97, 97.5]);
});

// The noise floor of a frame along its band (src/floor.js). Run: node --test test/floor.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guards } from './guards.mjs';
import '../src/floor.js';

const { along, at, bins, above, noise } = globalThis.WaveglassFloor;
const FRAME = { freq: 100e6, rate: 8e6, bins: 8, floor: -80, floors: [-90, -90, -60, -90, -90] };

test('it answers the cases of the proven definition', () => {
  for (const [[floors, num, den], times, line] of guards('Floor', 'along')) assert.ok(Math.abs(along(floors, num / den) * den - times) < 1e-9, line);
});
test('a place is a frequency, and past an edge the edge\'s own holds', () => {
  assert.deepEqual([96e6, 98e6, 99e6, 100e6, 104e6, 90e6, 120e6].map((hz) => at(FRAME, hz)), [-90, -90, -75, -60, -90, -90, -90]);
});
test('a frame of an older radio has one floor for all of it', () => {
  for (const floors of [undefined, []]) {
    const old = { ...FRAME, floors };
    assert.equal(at(old, 97e6), -80);
    assert.deepEqual([...bins(old)], Array(8).fill(-80));
  }
});
test('the floor under each level, worked out once a frame', () => {
  assert.deepEqual([...bins(FRAME)], [-90, -90, -82.5, -67.5, -67.5, -82.5, -90, -90]);
  assert.equal(bins(FRAME), bins(FRAME));
});
test('the noise of one hertz is what the radio measured, and of an older one what its floor makes it', () => {
  assert.equal(noise({ ...FRAME, noise: [-150, -130] }, 100e6), -140);
  for (const measured of [undefined, []]) assert.equal(noise({ ...FRAME, noise: measured }, 100e6), -60 - 60, 'a bin of 1 MHz');
});
test('a peak stands over the floor of its own place: as its radio says, else as the curve does', () => {
  assert.equal(above(FRAME, { hz: 100e6, db: -50 }), 10);
  assert.equal(above(FRAME, { hz: 97e6, db: -50 }), 40);
  assert.equal(above(FRAME, { hz: 97e6, db: -50, above: 12.5 }), 12.5);
});
test('property: the floor lies between the lowest and the highest given, everywhere', () => {
  let s = 7;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (let k = 0; k < 500; k++) {
    const floors = Array.from({ length: 1 + Math.floor(r() * 40) }, () => -120 + 80 * r());
    const v = along(floors, r() * 1.4 - 0.2);
    assert.ok(v >= Math.min(...floors) - 1e-9 && v <= Math.max(...floors) + 1e-9);
  }
});

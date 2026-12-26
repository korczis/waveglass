// The search for a gain (src/auto-gain.js), on radios that are not there. Run: node --test test/auto-gain.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/auto-gain.js';

const { levels, search } = globalThis.WaveglassAutoGain;
const HACKRF = [{ id: 'lna', min: 0, max: 40, step: 8 }, { id: 'vga', min: 0, max: 62, step: 2 }];

/** A radio whose converter's noise is at `own`, the antenna's at `air` with no gain, a station at `top`. */
function radio({ own = -90, air = -120, top = -100, refuses = () => false, silent = () => false } = {}) {
  const set = [];
  const gain = (at) => (at.lna + at.vga) / 2;
  return {
    set: async (at) => { set.push(at); return !refuses(set.length); },
    settle: async () => {},
    read: async (at) => (silent(set.length) ? null : { floor: Math.max(own, air + gain(at)), top: top + gain(at) }),
    asked: set,
  };
}

test('the levels go from none to all on the steps each stage has', () => {
  const all = levels(HACKRF);
  assert.deepEqual([all[0], all.at(-1)], [{ lna: 0, vga: 0 }, { lna: 40, vga: 62 }]);
  for (const at of all) assert.ok(at.lna % 8 === 0 && at.vga % 2 === 0);
  assert.equal(levels([{ id: 'amp', min: 0, max: 14, step: 14 }]).length, 2, 'a level that changes nothing is not tried twice');
});
test('it stops where the antenna is heard over the converter', async () => {
  const r = radio();
  const found = await search(HACKRF, r);
  assert.equal(found.why, 'noise');
  assert.deepEqual(r.asked.at(-1), found.gains, 'and leaves the radio there');
});
test('it stops before a strong station, and at the most gain where nothing stops it', async () => {
  const strong = await search(HACKRF, radio({ top: -40 }));
  assert.equal(strong.why, 'strong');
  assert.ok(strong.top <= -10);
  assert.deepEqual(await search(HACKRF, radio({ air: -200 })), { gains: { lna: 40, vga: 62 }, top: -49, why: 'most' });
});
test('a radio that refuses or falls silent ends it', async () => {
  assert.equal(await search(HACKRF, radio({ refuses: (n) => n === 2 })), null);
  assert.equal(await search(HACKRF, radio({ silent: (n) => n === 2 })), null);
  assert.equal(await search(HACKRF, radio({ air: -200, refuses: (n) => n === 15 })), null, 'refused when it goes back to the best');
});

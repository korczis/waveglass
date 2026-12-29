// A signal at the edge of hearing (src/steady.js). Run: node --test test/steady.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/steady.js';
import '../src/floor.js';
import '../src/stations.js';

const { WaveglassSteady: Steady, WaveglassStations: Stations } = globalThis;
let seed = 1;
const chance = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };

test('a signal that ended goes after the first stay; each return doubles it, up to the most', () => {
  const s = Steady();
  assert.equal(s.gone(1, Steady.FIRST_MS), false);
  let ms = Steady.FIRST_MS;
  for (let i = 0; i < 12; i++) {
    assert.equal(s.gone(1, ms), false, `time ${i}`);
    assert.equal(s.gone(1, ms + 1), true, `time ${i}`);
    ms = Math.min(Steady.MOST_MS, 2 * ms);
  }
  assert.equal(s.gone(2, Steady.FIRST_MS + 1), true, 'another signal has its own count');
  s.forget();
  assert.equal(s.gone(1, Steady.FIRST_MS + 1), true);
});
test('property: a wavering signal blinks in the list a few times an hour at first, and then no more', () => {
  for (let run = 0; run < 4; run++) {
    seed = run + 1;
    let t = 0;
    const air = Stations.create({ now: () => t });
    const frame = (peaks) => ({ freq: 98e6, rate: 2.4e6, floor: -66, simulated: false, listen: 0, stations: [], peaks });
    air.hear(frame([]));
    // it is heard for a second or two, then not for up to a minute
    let [on, until] = [true, 1000];
    const blinks = [0, 0];
    let was = false;
    const HOUR = 3600e3;
    for (; t < 2 * HOUR; t += 100) {
      if (t >= until) { on = !on; until = t + (on ? 1000 + chance() * 2000 : chance() * 60000); }
      const rows = air.signals(frame([{ hz: 97.3e6, db: -20 }, ...(on ? [{ hz: 98.3e6, db: -55 }] : [])]), { step: 100000, occupied: 220000 });
      const is = rows.some((r) => r.hz === 98.3e6);
      if (was && !is) blinks[t < HOUR ? 0 : 1] += 1;
      was = is;
    }
    assert.ok(blinks[0] <= 3 && blinks[1] === 0, `run ${run}: it left ${blinks[0]} times in the first hour, ${blinks[1]} in the second`);
  }
});

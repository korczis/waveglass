// A page that draws slower than its radio sends (src/keep-up.js). Run: node --test test/keep-up.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/keep-up.js';

const { rest, stands, REST_MS } = globalThis.WaveglassKeepUp;

/** A page on a clock of its own: 30 frames a second for `s` seconds, each third a look; a turn costs `cost` ms, and
 *  what comes meanwhile waits in the stream. `paced`: with src/keep-up.js, or as it was, each frame in its turn. */
function page({ cost, s, paced = true, every = 1000 / 30 }) {
  let now = 0; const timers = []; const seen = [];
  const take = (f) => { now += cost; seen.push({ ...f, age: now - f.t }); };
  const pace = globalThis.WaveglassKeepUp(take, { clock: () => now, later: (run, ms) => timers.push({ run, at: now + ms }), cancel: () => { timers.length = 0; } });
  const frames = Array.from({ length: Math.round((s * 1000) / every) }, (_, i) => ({ t: i * every, between: i % 3 !== 0, mode: i < 300 ? 'nfm' : 'wfm' }));
  while (frames.length || timers.length) {
    const next = Math.min(frames.length ? frames[0].t : Infinity, timers.length ? timers[0].at : Infinity);
    now = Math.max(now, next);
    if (frames.length && frames[0].t <= now) (paced ? pace.hear : take)(frames.shift());
    else timers.shift().run();
  }
  return { seen, oldest: Math.max(...seen.map((f) => f.age)), learned: seen.find((f) => f.mode === 'wfm' && !f.between).age };
}

test('a page with time for each frame takes each one as it comes', () => {
  const { seen, oldest } = page({ cost: 10, s: 20 });
  assert.equal(seen.length, 600);
  assert.ok(oldest <= 10.001, `${oldest}`);
});
test('a page that needs longer for a frame than the next one takes to come is late by a turn, not by the whole stream', () => {
  for (const cost of [40, 60, 200, 400]) {
    const was = page({ cost, s: 20, paced: false });
    const is = page({ cost, s: 20 });
    assert.ok(was.oldest > 3000 && was.learned > 1500, `as it was, ${cost} ms a frame made it ${was.oldest} ms late`);
    assert.ok(is.oldest <= 3 * cost + 200 && is.learned <= 3 * cost + 200, `${cost} ms a frame: ${is.oldest} ms late, ${is.learned} ms for a tune`);
  }
});
test('a frame only to draw never takes the place of a look, and a newer look does', () => {
  const [look, newer, draw] = [{ n: 1 }, { n: 2 }, { n: 3, between: true }];
  assert.deepEqual([stands(null, draw), stands(look, draw), stands(draw, look), stands(look, newer), stands(draw, { n: 4, between: true }).n], [draw, look, look, newer, 4]);
});
test('the pause is as long as the turn, a tenth of a second at most', () => assert.deepEqual([0, 7, 100, 5000].map(rest), [0, 7, REST_MS, REST_MS]));
test('a turn that failed is over, and what waits for a stream that was left is dropped', async () => {
  const took = []; let bad = true;
  const pace = globalThis.WaveglassKeepUp((n) => { const t = performance.now(); while (performance.now() - t < 5); if (bad) { bad = false; throw new Error('no chart'); } took.push(n); });
  assert.throws(() => pace.hear({ n: 1 }), /no chart/);
  pace.hear({ n: 2 });
  assert.deepEqual(took, []);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(took, [{ n: 2 }], 'the page\'s own clock and timers');
  pace.hear({ n: 3 }); // time enough has passed: at once
  pace.hear({ n: 4 });
  pace.stop();
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(took, [{ n: 2 }, { n: 3 }]);
  pace.hear({ n: 5 });
  assert.deepEqual(took.at(-1), { n: 5 }, 'a stream that comes back after a loss is heard');
});

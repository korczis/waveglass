// A page that draws slower than its radio sends (src/keep-up.js). Run: node --test test/keep-up.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/keep-up.js';

const { owes, rest, stands, held, MOST_MS } = globalThis.WaveglassKeepUp;

/** A page on a clock of its own: 30 frames a second for `s` seconds, each third a look; a turn costs `cost` ms, or
 *  what `cost` says of the frame, and what comes meanwhile waits in the stream. `paced`: with src/keep-up.js, or as
 *  it was, each frame in its turn. */
function page({ cost, s, paced = true, every = 1000 / 30 }) {
  let now = 0; const timers = []; const seen = [];
  const take = (f) => { now += typeof cost === 'function' ? cost(f) : cost; seen.push({ ...f, age: now - f.t }); };
  const pace = globalThis.WaveglassKeepUp(take, { clock: () => now, later: (run, ms) => timers.push({ run, at: now + ms }), cancel: () => { timers.length = 0; } });
  const frames = Array.from({ length: Math.round((s * 1000) / every) }, (_, i) => ({ t: i * every, between: i % 3 !== 0, mode: i < 300 ? 'nfm' : 'wfm' }));
  while (frames.length || timers.length) {
    const next = Math.min(frames.length ? frames[0].t : Infinity, timers.length ? timers[0].at : Infinity);
    now = Math.max(now, next);
    if (frames.length && frames[0].t <= now) (paced ? pace.hear : take)(frames.shift());
    else timers.shift().run();
  }
  return { seen, oldest: Math.max(...seen.map((f) => f.age)), learned: seen.find((f) => f.mode === 'wfm' && !f.between)?.age };
}

test('a page whose turn fits between two frames draws every one of them', () => {
  for (const cost of [10, 17, 28, 32]) { // 28 ms is what the page needs on the computers of the CI
    const { seen, oldest } = page({ cost, s: 20 });
    assert.deepEqual([seen.length, oldest < cost + 0.001], [600, true], `${cost} ms a frame: ${seen.length} of 600, ${oldest} ms late`);
  }
});
test('nor is one lost when the looks take longer than the next frame takes to come, and the others make up for it', () => {
  for (const [look, between] of [[45, 20], [60, 12], [70, 10]]) {
    const { seen, oldest } = page({ cost: (f) => (f.between ? between : look), s: 20 });
    assert.deepEqual([seen.length, oldest < 1.5 * look], [600, true], `${look} and ${between} ms: ${seen.length} of 600, ${oldest} ms late`);
  }
});
test('a stream of ten frames a second is drawn whole by a page that needs nearly all of the time between them', () => {
  assert.equal(page({ cost: 90, s: 20, every: 100 }).seen.length, 200);
});
test('a page a little slower than the stream draws a little less, not half', () => {
  const drawn = [34, 35, 37, 40, 50, 60].map((cost) => page({ cost, s: 20 }).seen.length / 20);
  assert.ok(drawn[0] > 25 && drawn[1] > 24 && drawn[3] > 18, drawn.join());
  for (let i = 1; i < drawn.length; i++) assert.ok(drawn[i] < drawn[i - 1] && drawn[i] > 0.65 * drawn[i - 1], drawn.join());
});
test('a page that needs longer for a frame than the next one takes to come is late by a turn or two, not by the whole stream', () => {
  for (const cost of [40, 60, 200, 400]) {
    const was = page({ cost, s: 20, paced: false });
    const is = page({ cost, s: 20 });
    assert.ok(was.oldest > 3000 && was.learned > 1500, `as it was, ${cost} ms a frame made it ${was.oldest} ms late`);
    assert.ok(is.oldest <= 3 * cost + 200 && is.learned <= 3 * cost + 200, `${cost} ms a frame: ${is.oldest} ms late, ${is.learned} ms for a tune`);
  }
});
test('a frame only to draw never takes the place of a look, and a newer look does', () => {
  const [look, newer, draw, other] = [{ n: 1 }, { n: 2 }, { n: 3, between: true }, { n: 4, between: true }];
  assert.deepEqual([stands(null, draw), stands(look, draw), stands(draw, look), stands(look, newer), stands(draw, other)], [draw, look, look, newer, other]);
  assert.deepEqual([held([], look), held([look], draw), held([look, draw], other), held([draw, look], newer), held([draw, draw], other)],
    [[look], [look, draw], [look], [newer], [other]]);
});
test('the pause is what the turns took longer than the frames, and a click always finds a moment', () => {
  assert.deepEqual([[0, 28, 33], [0, 40, 33], [-20, 40, 33], [0, 5000, 33], [-90, 10, 100]].map((a) => [owes(...a), rest(owes(...a))]),
    [[-5, 1], [7, 7], [-13, 1], [MOST_MS, MOST_MS], [-MOST_MS, 1]]);
});
test('a turn that failed is over, and what waits for a stream that was left is dropped', () => {
  let now = 0; let timer = null; let bad = true; const took = [];
  const pace = globalThis.WaveglassKeepUp((n) => { now += 5; if (bad) { bad = false; throw new Error('no chart'); } took.push(n); },
    { clock: () => now, later: (run, ms) => { timer = { run, at: now + ms }; return timer; }, cancel: () => { timer = null; } });
  const pass = (ms) => { now += ms; if (timer && timer.at <= now) timer.run(); };
  assert.throws(() => pace.hear({ n: 1 }), /no chart/);
  pace.hear({ n: 2 });
  assert.deepEqual(took, []);
  pass(30);
  assert.deepEqual(took, [{ n: 2 }]);
  pass(30);
  pace.hear({ n: 3 }); // time enough has passed: at once
  pace.hear({ n: 4 });
  pace.stop();
  pass(30);
  assert.deepEqual(took, [{ n: 2 }, { n: 3 }]);
  pace.hear({ n: 5 });
  assert.deepEqual(took.at(-1), { n: 5 }, 'a stream that comes back after a loss is heard');
});
test('without a clock given it takes the page\'s own, and its timers', async () => {
  const took = [];
  await new Promise((done) => { // however slow the machine is: the end is that both were taken, not a time
    const pace = globalThis.WaveglassKeepUp((n) => { took.push(n); if (took.length === 2) done(); });
    pace.hear(1);
    pace.hear(2);
  });
  assert.deepEqual(took, [1, 2]);
});

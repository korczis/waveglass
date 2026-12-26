// The silence between two stations (src/hush.js): a radio modelled with what its buffers still hold, heard
// through it. Run: node --test test/hush.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/hush.js';

const Hush = globalThis.WaveglassHush;
const RATE = 48000;
const BLOCK = 20; // ms
/** Blocks marked by what they are: 1 the old station, 9 noise, 2 the new one. */
const block = (v) => new Float32Array((RATE * BLOCK) / 1000 * 2).fill(v);
const made = () => { const t = { ms: 0 }; return { t, hush: Hush({ rate: RATE, now: () => t.ms }) }; };

/** Plays the change at `at` ms: the page's answer after `answer`, frames each 100 ms late by `lag`. */
function change({ own, answer, lag, stale, frames = true }) {
  const { t, hush } = made();
  hush.tuned('old');
  const at = 200;
  const heard = [];
  let wiped = 0;
  for (t.ms = 0; t.ms < 4000; t.ms += BLOCK) {
    if (own && t.ms === at + answer && hush.tuned('new')) wiped = t.ms;
    if (frames && t.ms % 100 === 0) { const of = t.ms - lag < at + stale ? 'old' : 'new'; if (hush.heard(of)) wiped = t.ms; }
    const x = block(t.ms < at ? 1 : t.ms < at + stale ? 9 : 2);
    hush.pass(x);
    heard.push({ ms: t.ms, first: x[0], last: x[x.length - 1] });
  }
  // what the page holds unplayed when it is told, is wiped (src/audio.js)
  return { wiped, heard: heard.map((h) => (h.ms < wiped && h.ms >= at ? { ...h, last: 0 } : h)) };
}

test('no noise of the change is heard, whoever tuned, and the new station comes soon', () => {
  for (const own of [true, false]) for (const answer of [20, 60, 100]) for (const lag of [0, 40, 100]) {
    const { heard, wiped } = change({ own, answer, lag, stale: 120 });
    const what = JSON.stringify({ own, answer, lag });
    assert.ok(wiped > 0, what);
    assert.ok(!heard.some((h) => h.last === 9), `noise: ${what}`);
    const back = heard.find((h) => h.last === 2);
    assert.ok(back && back.ms <= 200 + 120 + 100 + lag + Hush.SETTLE_MS + BLOCK, `late: ${what} ${back && back.ms}`);
  }
});
test('it rises from nothing, and is whole after that', () => {
  const { t, hush } = made();
  hush.tuned('a');
  const whole = hush.pass(block(1));
  assert.ok(whole.every((v) => v === 1), 'the first station is not touched');
  assert.equal(hush.tuned('a'), false);
  assert.equal(hush.tuned('b'), true);
  assert.ok(hush.pass(block(1)).every((v) => v === 0));
  assert.equal(hush.heard('a'), false, 'a last frame of the old one is no change back');
  assert.equal(hush.heard('b'), false);
  for (let k = 0; k < Hush.SETTLE_MS; k += BLOCK) { assert.ok(hush.pass(block(1)).every((v) => v === 0)); t.ms += BLOCK; }
  const x = hush.pass(block(1));
  assert.equal(x[0], 0);
  for (let i = 2; i < x.length; i++) assert.ok(x[i] >= x[i - 2] && x[i] <= 1);
  assert.ok(hush.pass(block(1)).every((v) => v === 1));
  assert.equal(hush.heard('a'), true, 'now it is a change back');
});
test('sound that was held up and comes late, all at once, is silenced as well: the wait is counted in sound too', () => {
  const { t, hush } = made();
  hush.tuned('a');
  hush.tuned('b');
  hush.heard('b');
  t.ms += 500; // nothing came for half a second, and now what the radio still held of the old one
  for (let k = 0; k < 7; k++) assert.ok(hush.pass(block(9)).every((v) => v === 0), `block ${k}`);
  assert.ok(hush.pass(block(9)).every((v) => v === 0), '160 ms of it, over the 150 asked for');
  assert.ok(hush.pass(block(2)).at(-1) > 0.9);
});
test('a radio that sends no frames is not silent for ever', () => {
  const { heard } = change({ own: true, answer: 20, lag: 0, stale: 120, frames: false });
  assert.equal(heard.find((h) => h.last > 0 && h.ms > 220).ms, 220 + Hush.LIMIT_MS);
  const live = Hush({ rate: RATE }); // on the page's own clock
  live.tuned('a');
  live.tuned('b');
  assert.equal(live.pass(block(1))[5], 0);
});
test('property: whatever comes in whatever order, a silence ends in time and never without a change', () => {
  let s = 3;
  const pick = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
  for (let i = 0; i < 400; i++) {
    const { t, hush } = made();
    let changed = -1e9;
    for (let k = 0; k < 120; k++) {
      t.ms += pick(200);
      const what = pick(3);
      const key = `k${pick(3)}`;
      if (what < 2 && hush[what ? 'heard' : 'tuned'](key)) changed = t.ms;
      const x = hush.pass(new Float32Array(2000).fill(1));
      if (x[1999] === 0) assert.ok(t.ms - changed < Hush.LIMIT_MS, `case ${i}`);
      else assert.equal(x[1999], 1);
    }
  }
});

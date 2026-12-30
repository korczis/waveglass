// How much audio the player keeps in hand (src/cushion.js). Run: node --test test/cushion.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/cushion.js';
import '../src/sound-delay.js';

const RATE = 48000;
const { WaveglassCushion: cushion, WaveglassDelays: DELAYS } = globalThis;
const make = () => cushion(RATE, { least: 0.6, most: 1.5, room: 0.5 });

test('it plays once the target is in hand, and then until it is dry', () => {
  const c = make();
  assert.equal(c.target(), 28800);
  assert.equal(c.ready(28799), false);
  assert.equal(c.ready(28800), true);
  assert.equal(c.ready(0), true, 'what is in hand is played out');
  c.dry();
  assert.equal(c.ready(28800), false, 'deeper now');
  assert.equal(c.ready(43200), true);
});
test('it deepens by half to its bound, and a calm minute lets it shrink to its start', () => {
  const c = make();
  for (let i = 0; i < 9; i++) c.dry();
  assert.equal(c.target(), 72000);
  c.played(RATE * 59);
  assert.equal(c.target(), 72000);
  c.played(RATE);
  assert.equal(c.target(), 64800);
  for (let i = 0; i < 40; i++) c.played(RATE * 60);
  assert.equal(c.target(), 28800);
});
test('a dry spell starts the calm minute again', () => {
  const c = make();
  c.played(RATE * 59);
  c.dry();
  c.played(RATE * 59);
  assert.equal(c.target(), 43200);
});
test('what is missing of the target is as deep as the target is now, and nothing of it is dropped again', () => {
  const c = make();
  assert.deepEqual([c.lack(0), c.lack(3840), c.lack(28800), c.lack(50000)], [28800, 24960, 0, 0]);
  c.dry();
  assert.equal(c.lack(28800), 14400);
  assert.equal(c.excess(3840 + c.lack(3840)), 0);
});
test('what is over the target and its room is dropped down to the target', () => {
  const c = make();
  assert.equal(c.excess(28800 + 24000), 0);
  assert.equal(c.excess(28800 + 24001), 24001);
});
test('each delay a listener may choose begins at its least, learns up to its most, and drops what is over its room', () => {
  for (const [name, { least, most, room }] of Object.entries(DELAYS)) {
    const c = cushion(RATE, DELAYS[name]);
    assert.equal(c.target(), least * RATE, name);
    assert.equal(c.excess(Math.round((least + room) * RATE)), 0, name);
    assert.equal(c.excess(Math.round((least + room) * RATE) + 1), Math.round(room * RATE) + 1, name);
    for (let i = 0; i < 9; i++) c.dry();
    assert.equal(c.target(), most * RATE, name);
    for (let i = 0; i < 40; i++) c.played(RATE * 60);
    assert.equal(c.target(), least * RATE, name);
  }
});

/** What an owner's page saw: how long it played, how far apart the holds came and how long each was, in seconds. */
const HOLDS = {
  'a home Wi-Fi': { seconds: 5760, every: [75, 95], held: (r) => 0.35 + 0.21 * r() },
  'seldom and long': { seconds: 5760, every: [75, 95], held: (r) => 1.5 + r() },
  // over a relay: 60 holds in 439 s, 28 of them over 1 s, the longest 1.94 s
  'over a relay': { seconds: 439, every: [4, 10.6], held: (r) => (r() < 28 / 60 ? 1 + 0.94 * r() : 0.4 + 0.6 * r()) },
  nothing: { seconds: 5760, every: [75, 95], held: () => 0 },
};
/** Plays through such holds, each of which then comes in one piece. The same come for every depth. Says the gaps heard,
 *  and in seconds the sound dropped, how far it ran behind in the mean and the most that ever waited. */
function replay(depth, { seconds, every: [least, most], held }) {
  const TICK = RATE / 100;
  const hand = cushion(RATE, depth);
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  let [n, waits, gaps, dropped, deepest, behind, starts, ends] = [0, 0, 0, 0, 0, 0, most, 0];
  for (let k = 0; k < seconds * 100; k++) {
    const t = k / 100;
    if (t >= starts) { ends = t + held(random); starts = t + least + (most - least) * random(); }
    waits += TICK;
    if (t >= ends) {
      n += waits; waits = 0;
      const d = hand.excess(n);
      n -= d; dropped += d;
    }
    deepest = Math.max(deepest, n); behind += n + waits;
    if (!hand.ready(n)) continue;
    const play = Math.min(n, TICK);
    n -= play; hand.played(play);
    if (play < TICK) { gaps++; hand.dry(); }
  }
  return { gaps, dropped: dropped / RATE, behind: behind / RATE / seconds / 100, deepest: deepest / RATE };
}
test('sound held up for seconds and then sent in one piece: a wider room keeps the reserve for the next hold', (t) => {
  for (const [name, depth] of Object.entries(DELAYS)) for (const [where, holds] of Object.entries(HOLDS)) {
    for (const room of [...new Set([0.15, 0.5, 1, 1.5, depth.room])].sort((a, b) => a - b)) {
      const r = replay({ ...depth, room }, holds);
      t.diagnostic(`${name}, ${where}, room ${room} s${room === depth.room ? ' (its own)' : ''}: ${r.gaps} gaps, ${r.dropped.toFixed(1)} s dropped, ${r.behind.toFixed(2)} s behind, ${r.deepest.toFixed(2)} s at most`);
      assert.ok(r.deepest <= depth.most + room + 1e-9, `${name}: ${JSON.stringify(r)}`);
      if (where === 'nothing') assert.deepEqual([r.gaps, r.dropped, r.deepest], [0, 0, depth.least], name);
    }
  }
  // the reason for Steady's room: where it is held up for long, it drops nothing and has fewer gaps than with half a second
  for (const where of ['seldom and long', 'over a relay']) {
    const [narrow, own] = [0.5, DELAYS.steady.room].map((room) => replay({ ...DELAYS.steady, room }, HOLDS[where]));
    assert.ok(own.gaps < narrow.gaps && own.dropped === 0 && narrow.dropped > 0, JSON.stringify([narrow, own]));
    assert.ok(own.gaps < replay(DELAYS.auto, HOLDS[where]).gaps, 'and it is steadier than Auto');
  }
  assert.equal(replay(DELAYS.auto, HOLDS['a home Wi-Fi']).gaps, 0);
});

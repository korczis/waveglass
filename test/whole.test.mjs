// A recording that is whole or says where it is not (src/whole.js). Run: node --test test/whole.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { raw } from './numbered.mjs';
import { dice, floating, line } from './whole-line.mjs';

globalThis.window = globalThis;
await import('../src/cushion.js');
await import('../src/sound-delay.js');
await import('../src/whole.js');
await import('../src/audio.js');

const Whole = globalThis.WaveglassWhole;
const RATE = 48000;
const N = 960; // 20 ms
const RUN = 1766700000;
/** What the radio made: every sample says its number, in 16 bits as it is sent. */
const made = (first, count) => Uint8Array.from({ length: count * 4 }, (_, i) => (i % 2 ? 0 : 1) + ((first + (i >> 2)) % 251) * (i % 2));
const floats = (first, count) => globalThis.WaveglassAudio.int16ToFloat(made(first, count), null, 2).samples;
const head = (first, count = N, run = RUN) => ({ run, count, first, at: 1e15 + ((first + count) / RATE) * 1e6 });
let clock; let written; let looks;
let top = 0; // how many samples the radio has made
const every = (fn) => { looks = fn; return () => { looks = null; }; };
const turn = () => new Promise((r) => { setImmediate(r); });
const make = (more = {}) => Whole({ rate: RATE, channels: 2, write: (f) => written.push(f.slice()), now: () => clock, wall: () => 0, every, ...more });
const file = () => { const out = new Float32Array(written.reduce((n, f) => n + f.length, 0)); let at = 0; for (const f of written) { out.set(f, at); at += f.length; } return out; };
/** Block `k`, made just now. */
const now = (k) => ({ ...head(k * N), at: 1e15 + (clock - 1000) * 1000 });
/** The blocks `ks` come one after the other in real time; `asks` are answered by `radio`. */
async function live(w, ks, passes = ks[0]) {
  for (const k of ks) { top = (k + 1) * N; clock += 20 * (k - passes + 1); passes = k + 1; w.take(floats(k * N, N), now(k)); if (looks) looks(); await turn(); }
}
beforeEach(() => { clock = 1000; written = []; looks = null; top = 0; });
/** What the radio says beside a piece: where its numbers stand. */
const stands = (first = top, run = RUN, ago = 0) => ({ head: { run, count: 0, first, at: 1e15 + (clock - 1000 - ago) * 1000 }, samples: new Uint8Array(0) });
/** A radio that has all it made, and says where it stands. */
const gives = (p) => { const count = Math.max(0, Math.min(p.count, top - p.first)); return [...(count ? [{ head: head(p.first, count), samples: made(p.first, count) }] : []), stands()]; };

test('a head and a stream are read as native/core/sound.rs writes them, however the bytes come', () => {
  const far = { run: RUN, count: 2, first: 2 ** 40 + 3, at: 1766700000123456 };
  const all = [raw(far, made(0, 2)), raw({ run: 0, count: 0, first: 0, at: 0 }, []), raw(head(9, 1), made(9, 1))];
  assert.deepEqual([Whole.headOf(all[0]), Whole.headOf(all[0], 9)], [far, null]);
  const bytes = Uint8Array.from(all.flatMap((b) => [...b]));
  for (const size of [1, 7, 33, 500]) {
    const read = Whole.parser();
    const got = [];
    for (let i = 0; i < bytes.length; i += size) got.push(...read(bytes.subarray(i, i + size)));
    assert.deepEqual(got.map((b) => [b.head.first, b.head.count, b.samples.length]), [[far.first, 2, 8], [0, 0, 0], [9, 1, 4]]);
  }
  assert.throws(() => Whole.parser()(new Uint8Array(28).fill(255)), /no numbered sound/);
});
test('a sound without a gap is the radio\'s own samples, and is exact once the radio has said where it ends', async () => {
  const w = make({ again: async (p) => gives(p) });
  await live(w, [0, 1, 2, 3, 4]);
  assert.equal(w.told().exact, false, 'nothing is proven before its end');
  await w.finish();
  assert.deepEqual(file(), floats(0, 5 * N));
  assert.deepEqual(w.told(), { frames: 5 * N, gaps: [], waiting: 0, known: true, parts: 1, exact: true });
  assert.equal(looks, null, 'nothing is watched');
});
test('a retune, a radio started again and another connection each begin another part, and no such recording is exact', async () => {
  for (const [next, gap] of [[{ run: RUN + 1, first: 0 }, 9600], [{ stream: 2, first: 9 * N }, 4 * N]]) {
    written = []; clock = 1000;
    const w = make({ again: async (p) => (p.run === RUN && p.first < 5 * N ? gives(p) : [stands(next.first + N, next.run)]) });
    await live(w, [0, 1, 2, 3, 4]);
    clock += 220;
    w.take(floats(next.first, N), { ...head(0), at: 1e15 + (clock - 1000) * 1000, ...next });
    const told = await ended(w);
    assert.deepEqual([told.parts, told.exact, told.gaps.filter((x) => x.part).length, told.end], [2, false, 1, undefined], JSON.stringify(told));
    assert.equal(told.gaps.reduce((n, x) => n + x.frames, 0), gap, 'the time between is silence: by the clock, or by the numbers that went on');
    assert.deepEqual(file().slice(0, 10 * N), floats(0, 5 * N));
    assert.deepEqual(file().slice(-2 * N), floats(next.first, N));
  }
});
test('a lost piece is asked for once the line is calm, a tenth of a second at a time, and put in its place', async () => {
  const asks = [];
  const w = make({ again: async (p) => { asks.push([clock, p.first / N, p.count / N]); return gives(p); } });
  await live(w, [0, 1, 9, 10]); // 7 blocks are missing
  assert.deepEqual(w.told(), { frames: 11 * N, gaps: [], waiting: 7 * N, known: true, parts: 1, exact: false });
  assert.deepEqual(file(), floats(0, 2 * N), 'what is behind the hole waits');
  await live(w, [11, 12, 14], 11); // and another one: the live sound is not held up while it is losing
  assert.equal(asks.length, 0);
  await live(w, Array.from({ length: 40 }, (_, i) => 15 + i), 15);
  assert.deepEqual(asks.map((a) => a.slice(1)), [[2, 5], [7, 2], [13, 1]]);
  await w.finish();
  assert.deepEqual(file(), floats(0, 55 * N));
  assert.deepEqual(w.told(), { frames: 55 * N, gaps: [], waiting: 0, known: true, parts: 1, exact: true }, 'what was lost and came again is there, by its number');
});
test('what the radio has no more is silence of its length, in its place', async () => {
  const w = make({ again: async (p) => [{ head: head(p.first + 100, 200), samples: made(p.first + 100, 200) }, { head: head(p.first, 9, RUN + 1), samples: made(0, 9) }, stands()].filter((b) => p.first < top || !b.head.count) });
  await live(w, [0, 3]);
  await live(w, Array.from({ length: 40 }, (_, i) => 4 + i), 4);
  await w.finish();
  const all = file();
  assert.equal(all.length, 44 * N * 2);
  assert.deepEqual(w.told().gaps, [{ at: N, frames: 100, about: false }, { at: N + 300, frames: 2 * N - 300, about: false }]);
  assert.deepEqual(all.slice(2 * N, 2 * N + 200), new Float32Array(200));
  assert.deepEqual(all.slice(2 * (N + 100), 2 * (N + 300)), floats(N + 100, 200));
  assert.deepEqual(all.slice(6 * N), floats(3 * N, 41 * N));
});
test('nothing is asked for that the radio will have let go of before it comes', async () => {
  let asked = 0;
  const w = make({ again: async () => { asked += 1; throw new Error('the connection ended'); } });
  await live(w, [0, 2]);
  await live(w, Array.from({ length: 100 }, (_, i) => 3 + i), 3); // 2 s: the way is gone, and tried once a second
  assert.ok(asked >= 1 && asked <= 2, String(asked));
  clock += Whole.KEPT_MS; looks(); await turn();
  assert.deepEqual([w.told().waiting, w.told().gaps], [0, [{ at: N, frames: N, about: false }]]);
});
test('a line that loses all the time is asked for nothing while it is recorded, and for small pieces once the recording is over', async () => {
  let asked = 0;
  const w = make({ again: async (p) => { asked += 1; assert.ok(p.count <= Whole.PIECE); return gives(p); } });
  await live(w, Array.from({ length: 200 }, (_, i) => 3 * i)); // two of three are lost
  assert.equal(asked, 0, 'the live sound goes first');
  let over = false;
  w.finish().then(() => { over = true; });
  // the live sound plays on, as bad as before: a block that comes now is no part of the recording, only word of the line
  for (let k = 200; k < 1000 && !over; k++) { clock += 60; top = (3 * k + 1) * N; w.take(floats(3 * k * N, N), now(3 * k)); if (looks) looks(); await turn(); }
  assert.deepEqual([over, asked, w.told().exact, w.told().frames], [true, 200, true, 598 * N]);
  assert.deepEqual(file(), floats(0, 598 * N));
});
test('a live sound that comes late is a line that is full: nothing is asked for until it is quick again', async () => {
  const asks = [];
  const w = make({ again: async (p) => { asks.push(p.count / N); return gives(p); } });
  let k = 0;
  const block = async (late) => { clock += 20; top = (k + 1) * N; w.take(floats(k * N, N), { ...now(k), at: 1e15 + (clock - 1000 - late) * 1000 }); k += 1; if (looks) looks(); await turn(); };
  await block(10);
  k += 100; clock += 2000; // two seconds are missing
  for (let i = 0; i < 200; i++) await block(400);
  assert.deepEqual(asks, []);
  for (let i = 0; i < 24; i++) await block(200); // calm for less than half a second
  assert.deepEqual(asks, []);
  for (let i = 0; i < 100; i++) await block(200);
  assert.deepEqual(asks, Array(20).fill(5));
  // the clocks drifted apart, or another way is slower for good: after 20 s that is how long it takes
  k += 10; clock += 200;
  for (let i = 0; i < 400; i++) await block(500);
  assert.equal(asks.length, 20);
  for (let i = 0; i < 400; i++) await block(500);
  assert.deepEqual(asks.slice(20), [5, 5]);
  await ended(w);
  assert.deepEqual(w.told().gaps, []);
});
test('what is on its way as a recording ends is waited for, and the live sound that stopped holds nothing up', async () => {
  const w = make({ again: async (p) => gives(p) });
  await live(w, [0, 9, 10]);
  let over = false;
  w.finish().then(() => { over = true; });
  clock += 1000; looks(); await turn();
  assert.equal(over, false, 'the live sound pauses: it goes first');
  clock += 2500; looks(); await turn(); await turn();
  assert.equal(over, true);
  assert.deepEqual([file(), w.told().exact], [floats(0, 11 * N), true]);
});
test('a question nobody answers holds up neither the next one nor the end of the recording', async () => {
  const answers = [];
  const w = make({ again: (p) => new Promise((yes) => { answers.push(() => yes([{ head: head(p.first, p.count), samples: made(p.first, p.count) }])); }) });
  await live(w, [0, 2]);
  let over = false;
  w.finish().then(() => { over = true; });
  const wait = async (ms) => { for (let t = 0; t < ms; t += 100) { clock += 100; if (looks) looks(); await turn(); } };
  await wait(4000);
  assert.deepEqual([answers.length, over, w.told().waiting], [1, false, N]);
  await wait(2 * Whole.PATIENCE_MS);
  assert.deepEqual([over, looks, w.told().waiting], [true, null, 0], 'the recording ends, and nothing looks after it any more');
  answers[0](); // too late: the file is closed
  await turn();
  assert.deepEqual([w.told().gaps, file().length], [[{ at: N, frames: N, about: false }], 6 * N]);
});
test('a question given up is asked once more while the recording goes on, and an answer nobody waits for changes nothing', async () => {
  const answers = [];
  const w = make({ again: (p) => new Promise((yes) => { answers.push(() => yes([{ head: head(p.first, p.count), samples: made(p.first, p.count) }])); }) });
  await live(w, [0, 2]);
  for (let k = 3; answers.length < 2 && k < 1500; k++) await live(w, [k]);
  assert.equal(answers.length, 2);
  answers[0](); await turn();
  assert.equal(w.told().waiting, N);
  answers[1](); await turn();
  assert.deepEqual([w.told().waiting, w.told().gaps], [0, []]);
});
test('a radio that answers nonsense, or gives way under the question, is asked again and the recording still ends', async () => {
  let asks = 0;
  const w = make({ again: async () => { asks += 1; if (asks % 2) throw new Error('gone'); return [{ head: null }]; } });
  await live(w, [0, 2]);
  let over = false;
  w.finish().then(() => { over = true; });
  for (let i = 0; i < 400 && !over; i++) { clock += 100; if (looks) looks(); await turn(); }
  assert.deepEqual([over, asks > 2, w.told().gaps.length], [true, true, 1]);
});
/** Time goes by and nothing comes, until `over`. */
async function wait(ms, over = () => false) { for (let t = 0; t < ms && !over(); t += 100) { clock += 100; if (looks) looks(); await turn(); } }
async function ended(w, ms = 70000) { let over = false; w.finish().then(() => { over = true; }); await wait(ms, () => over); assert.equal(over, true, 'the recording closes'); return w.told(); }

test('a recording that ends while the line is dead is not whole: its end is told by the time that passed', async () => {
  const w = make({ again: () => Promise.reject(new Error('the connection ended')) });
  await live(w, [0]);
  await wait(120000);
  assert.equal(w.quiet(), 120, 'and while it lasts it is said');
  const { gaps, frames, known } = await ended(w);
  assert.deepEqual([gaps, frames, known], [[{ at: N, frames: 120 * RATE, about: true }], N + 120 * RATE, true]);
  const none = make(); // a source that cannot be asked
  await live(none, [0]);
  await wait(5000);
  assert.deepEqual((await ended(none)).gaps, [{ at: N, frames: 5 * RATE, about: true }]);
});
test('at the end the radio says how far its numbers are: what is missing there is fetched, and a radio that made none lacks none', async () => {
  const w = make({ again: async (p) => { const count = Math.max(0, Math.min(p.count, 6 * N - p.first)); return [...(count ? [{ head: head(p.first, count), samples: made(p.first, count) }] : []), stands(6 * N)]; } });
  await live(w, [0, 1]);
  await wait(100);
  assert.deepEqual([(await ended(w)).gaps, file()], [[], floats(0, 6 * N)]);
  for (const [says, gaps] of [[[101 * N], []], [[0, RUN + 1], [[N, true]]], [[0, 0], [[N, true]]]]) {
    const still = make({ again: async () => [stands(...says)] });
    await live(still, [100], 100);
    await wait(1900); // the radio settles, or its listener chose nothing
    assert.deepEqual((await ended(still)).gaps.map((x) => [x.at, x.about]), gaps, JSON.stringify(says));
  }
});
test('a hole that is open as the recording ends keeps what came behind it, and the end', async () => {
  const w = make({ again: () => Promise.reject(new Error('the connection ended')) });
  await live(w, [0, 2]);
  await wait(3000);
  const { gaps, frames } = await ended(w);
  assert.deepEqual(gaps, [{ at: N, frames: N, about: false }, { at: 3 * N, frames: 3 * RATE, about: true }]);
  assert.deepEqual([frames, file().slice(4 * N, 6 * N)], [3 * N + 3 * RATE, floats(2 * N, N)]);
});
test('a recording that begins while the line is dead says what its beginning lacks, and nothing from before it', async () => {
  const w = make({ after: head(0) });
  clock += 30000;
  w.take(floats(1600 * N, N), head(1600 * N));
  await ended(w);
  assert.deepEqual(w.told().gaps, [{ at: 0, frames: 30 * RATE, about: false }]);
  const next = make({ after: head(0) });
  clock += 30000; // a retune
  next.take(floats(N, N), head(N));
  assert.deepEqual(next.told().gaps, []);
});
test('another run always leaves its mark, also where the clock of the radio says that nothing is missing', async () => {
  for (const at of [100, 100.02, 5]) { // the block was done late, or its clock was set back
    const w = make();
    w.take(floats(0, N), { ...head(0), at: 100e6 });
    clock += 25;
    w.take(floats(0, N), { ...head(0, N, RUN + 1), at: at * 1e6 });
    await w.finish();
    assert.deepEqual([w.told().gaps, w.told().frames, w.told().parts], [[{ at: N, frames: 0, about: true, part: true }], 2 * N, 2], String(at));
  }
  const w = make(); // and where the clock says nothing, the time that passed here does
  w.take(floats(0, N), { ...head(0), at: 100e6 });
  clock += 3020;
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: 50e6 });
  assert.deepEqual(w.told().gaps, [{ at: N, frames: 3 * RATE, about: true, part: true }]);
});
test('an older radio counts anew on every connection: nothing of what it sends is thrown away', async () => {
  const w = make();
  const streams = [Whole.parser(), Whole.parser()];
  let came = 0;
  const all = (read, blocks) => { for (let k = 0; k < blocks; k++) for (const b of read(raw({ run: 0, count: N, first: k * N, at: 0 }, made(k * N, N)))) { clock += 20; came += N; w.take(floats(k * N, N), b.head); } };
  all(streams[0], 100);
  clock += 2000;
  all(streams[1], 80);
  await w.finish();
  const { gaps, frames, known } = w.told();
  assert.deepEqual([came, frames - gaps[0].frames, known], [3.6 * RATE, 3.6 * RATE, false]);
  assert.deepEqual(gaps, [{ at: 2 * RATE, frames: 2 * RATE, about: true, part: true }]);
});
test('of a long hole only what the radio can still have is asked for, and the last minute of it comes', async () => {
  let first = Infinity; let asks = 0; let oldest = 0;
  const radio = (newest) => async (p) => {
    if (!asks) oldest = (k + 1) * N - 60 * RATE; // of what is made by now the radio has the last minute
    asks += 1; first = Math.min(first, p.first);
    const from = Math.max(p.first, newest() - 60 * RATE);
    const count = p.first + p.count - from;
    return [...(count > 0 ? [{ head: head(from, count), samples: made(from, count) }] : []), stands(newest())];
  };
  let k = 0;
  const w = make({ again: radio(() => k * N) });
  await live(w, [0]);
  k = 15001; // 300 s
  await live(w, [k], 1);
  for (let i = 0; i < 9000 && (i < 60 || i % 25 || w.told().waiting); i++) { k += 1; await live(w, [k]); }
  const [gap, ...more] = (await ended(w)).gaps;
  assert.deepEqual(more, []);
  assert.ok(asks < 60 / 0.1 + 20, `${asks} questions for a minute in pieces of 0.1 s`);
  assert.equal(first, oldest, 'to the sample: nothing the radio let go of, and nothing it still has is given up');
  assert.ok(gap.at === N && gap.frames < 250 * RATE, `${gap.frames / RATE} s of 300 are gone`);
  // after another connection the radio's side gives nothing from before it: that is not asked for either
  const again = Object.assign(async () => assert.fail('it was asked'), { from: () => head(9 * N) });
  const far = make({ again });
  await live(far, [0]); await live(far, Array.from({ length: 60 }, (_, i) => 9 + i), 9);
  assert.deepEqual(far.told().gaps, [{ at: N, frames: 8 * N, about: false }]);
});
test('no number makes a gap longer than the time that passed, and a very long one is told and not written', async () => {
  const w = make();
  await live(w, [0]);
  clock += 1000;
  w.take(floats(0, N), head(2 ** 52));
  assert.deepEqual(w.told().gaps, [{ at: N, frames: 3 * RATE, about: true }]);
  // nor do many small claims in one moment add up: two seconds are spare, and time alone gives more
  const many = make({ wall: () => 0 });
  await live(many, [0]);
  for (let k = 1; k <= 500; k++) many.take(floats(0, 1), head(k * RATE, 1));
  assert.equal(many.told().gaps.reduce((n, x) => n + x.frames, 0), 2 * RATE);
  clock += 5000;
  many.take(floats(0, 1), head(900 * RATE, 1));
  assert.equal(many.told().gaps.reduce((n, x) => n + x.frames, 0), 7 * RATE);
  const slept = make();
  await live(slept, [0]);
  clock += 8 * 3600e3;
  slept.take(floats(0, N), { ...head(N + 8 * 3600 * RATE), at: 1e15 + (clock - 1000) * 1000 });
  await slept.finish();
  assert.deepEqual([slept.told().gaps, slept.told().frames], [[{ at: N, frames: 8 * 3600 * RATE, about: false, left: true }], 2 * N]);
  // half a minute is written in parts, so that the page is not held up
  written = [];
  const part = make();
  await live(part, [0]);
  clock += 30000;
  part.take(floats(0, N), { ...head(N + 30 * RATE), at: 1e15 + (clock - 1000) * 1000 });
  assert.ok(file().length < 2 * 12 * RATE, 'not at once');
  assert.deepEqual([(await ended(part)).gaps, file().length], [[{ at: N, frames: 30 * RATE, about: false }], 2 * (30 * RATE + 2 * N)]);
});
test('over any line: a piece the radio still holds and the line can carry is not given up', async () => {
  let gaveUp = 0;
  for (let seed = 1; seed <= 2; seed++) {
    written = []; looks = null; clock = 0;
    const [kept, slow] = [60 * RATE, [30, 120, 300][seed % 3]];
    const w = make({ again: (p) => world.again(p), wall: () => 0 });
    // the line is dead for longer than the radio remembers, or for less; there are single losses beside it
    const world = line({ seed, kept, loss: 0.002, row: 1, delay: [slow / 3, slow], dead: [[2000, seed % 2 ? 68000 : 30000]], take: w.take });
    let lost = 0;
    const step = async () => {
      world.tick(); clock = world.ms; if (looks) looks(); await turn();
      if (world.ms % 200) return;
      const gap = w.told().gaps.at(-1);
      if (!gap || gap.at + gap.frames === lost) return;
      lost = gap.at + gap.frames; // one run from 0, so the place in the file is the number of the sample
      const early = lost - (world.next - kept);
      // what it could not have by the time an answer is here: the way there and back, and the looks between
      assert.ok(early <= ((2 * slow + 440) * RATE) / 1000, `seed ${seed}: ${early / RATE} s given up that the radio still held`);
    };
    while (world.ms < 72000) await step();
    let over = false;
    w.finish().then(() => { over = true; });
    for (let i = 0; i < 4000 && !over; i++) await step();
    if (seed % 2 === 0) assert.deepEqual(w.told().gaps, [], `seed ${seed}: all of it could be had`);
    gaveUp += w.told().gaps.length ? 1 : 0;
  }
  assert.equal(gaveUp, 1, 'the longer outage lacks its beginning');
});
test('a piece grows while the line is quick, and is small again once it is slow, loses or fails', async () => {
  const sizes = []; let k = 2001;
  const w = make({ again: async (p) => {
    const at = sizes.push(p.count / Whole.PIECE) - 1;
    clock += at === 6 || at === 7 ? 900 : 200;
    if (at === 9) throw new Error('gone');
    if (at === 11) { k += 2; w.take(floats(k * N, N), now(k)); } // a block is lost meanwhile
    return [{ head: head(p.first, p.count), samples: made(p.first, p.count) }];
  } });
  await live(w, [0]); await live(w, [k], 1); // 40 s are missing
  while (sizes.length < 14) { k += 1; await live(w, [k]); }
  assert.deepEqual(sizes.slice(0, 14), [1, 2, 4, 4, 4, 4, 4, 2, 1, 2, 1, 2, 1, 2]);
});
test('little is asked for in small pieces, much in larger ones: the last of a long hole comes before the radio lets go of it', async () => {
  // at 200 ms there and back, one question at a time, 0.1 s a question bring half a second of sound a second: of 40 s the
  // radio, which keeps 60, would have let go of ten before they were asked for
  for (const [gap, trip, least, most] of [[6, 200, 1, 1], [40, 200, 4, 4], [40, 300, 4, 4]]) {
    written = []; looks = null; clock = 0;
    const sizes = [];
    const w = make({ again: (p) => { sizes.push(p.count / Whole.PIECE); return world.again(p); }, wall: () => 0 });
    const back = 2000 + gap * 1000;
    const world = line({ seed: 1, loss: 0, delay: [trip / 2, trip / 2], dead: [[2000, back]], take: w.take });
    while (world.ms < back + 1000 || (w.told().waiting && world.ms < back + 70000)) { world.tick(); clock = world.ms; if (looks) looks(); await turn(); }
    assert.deepEqual([w.told().waiting, w.told().gaps], [0, []], `${gap} s at ${trip} ms`);
    const largest = Math.max(...sizes);
    assert.ok(largest >= least && largest <= most, `${gap} s at ${trip} ms: ${largest} tenths of a second`);
  }
});
test('a gap nobody can fill is told while one before it still waits, and a radio that began anew is asked for nothing old', async () => {
  let from = null; // the radio gives nothing yet
  const w = make({ again: Object.assign(async () => assert.fail('it was asked'), { from: () => from }) });
  await live(w, [0, 2]);
  clock += 1000;
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: head(3 * N).at + 1e6 });
  const { frames, gaps, waiting } = w.told();
  assert.deepEqual([gaps, waiting], [[], N]);
  assert.ok(frames > 4 * N + 0.9 * RATE, 'the second behind the hole counts in its length');
  from = head(0, 0, RUN + 1); looks(); await turn();
  assert.deepEqual([w.told().waiting, w.told().frames, w.told().gaps[0]], [0, frames, { at: N, frames: N, about: false }]);
  from = null;
  const slept = make({ again: Object.assign(async () => assert.fail('it was asked'), { from: () => from }) });
  await live(slept, [0, 2]);
  clock += 700e3;
  slept.take(floats(0, N), { ...head(0, N, RUN + 1), at: head(3 * N).at + 700e6 });
  assert.equal(slept.told().frames, 4 * N, 'and one too long to be written does not');
});
test('a recording of nothing is empty, says nothing of quiet, and closes; an end nobody can place is about', async () => {
  const none = make();
  clock += 5000;
  assert.equal(none.quiet(), 0, 'nothing came yet');
  assert.deepEqual(await ended(none), { frames: 0, gaps: [], waiting: 0, known: true, parts: 0, exact: false });
  const w = make({ again: async () => [] }); // an answer that does not say where the numbers stand
  await live(w, [0]);
  assert.equal(w.quiet(), 0, 'a block came just now');
  await wait(2000);
  assert.deepEqual((await ended(w)).gaps, [{ at: N, frames: 2 * RATE, about: true }]);
  assert.equal(w.quiet(), 0, 'it is over');
});
test('where no live sound is left to hold up, the pieces grow to the largest', async () => {
  const sizes = [];
  const w = make({ again: async (p) => { sizes.push(p.count / Whole.PIECE); return gives(p); } });
  await live(w, [0, 101]); // two seconds are missing, and the line is dead at once
  assert.equal((await ended(w)).exact, true);
  assert.deepEqual(sizes.slice(0, 4), [1, 1, 2, 4], 'the first asks where the end is');
});
test('a recording is closed within the time its caller has', async () => {
  const w = make({ again: () => new Promise(() => {}) });
  await live(w, [0, 2]);
  let over = 0; const from = clock;
  w.finish(5000).then(() => { over = clock; });
  await wait(20000);
  assert.ok(over && over - from <= 5200, String(over - from));
});
/** One recording over a made line: what it says of itself, and what the radio really made from its first block to the
 *  moment of Stop. Each block of the file is looked up among what was made. */
async function recorded(seed, how, seconds, most) {
  written = []; looks = null; clock = 0;
  const heard = [];
  let recording = true;
  const w = make({ again: how.deaf ? null : (p) => world.again(p), wall: () => 0 });
  const world = line({ seed, ...how, take: (f, h) => { clock = world.ms; if (recording) heard.push(h); w.take(f, h); } });
  const step = async () => { world.tick(); clock = world.ms; if (looks) looks(); await turn(); };
  while (world.ms < seconds * 1000) await step();
  recording = false;
  const stopped = world.ms;
  const before = world.questions;
  let over = false;
  w.finish(most).then(() => { over = true; });
  for (let i = 0; i < 4200 && !over; i++) await step();
  assert.equal(over, true, `seed ${seed}: it closes`);
  return { told: w.told(), all: file(), blocks: world.blocks, heard, stopped, confirmed: world.answers.find((a) => a.question >= before) };
}
/** All that the radio made from the first block that was heard, to the last of the run: of every life of it. */
const since = ({ blocks, heard }) => blocks.slice(blocks.findIndex((b) => b.head.run === heard[0].run && b.head.first === heard[0].first && b.head.at === heard[0].at));
/** Whether the file holds every sample from the first block heard to the end, and to wherever it goes on behind it, each in
 *  its place and nothing between. The end is where the radio stood as it gave the first answer after Stop, and Stop itself
 *  where none came. */
function whole({ all, blocks, heard, stopped, confirmed }) {
  if (!heard.length) return false;
  const sent = since({ blocks, heard });
  const due = confirmed ? blocks.slice(0, confirmed.blocks) : blocks.filter((b) => b.made <= stopped);
  const must = 2 * due.slice(blocks.length - sent.length).reduce((n, b) => n + b.head.count, 0);
  const made = floating(sent);
  return all.length >= must && all.length <= made.length && all.every((v, i) => made[i] === v);
}
/** Outside the gaps each sample is the next one the radio made; a gap is silence, and one that was counted skips as many. */
function placed({ told, all, blocks, heard }, why) {
  const sent = floating(since({ blocks, heard }));
  let at = 0; let from = 0; let lost = false;
  const same = (to) => {
    if (from < 2 * to && lost) while (at < sent.length && (sent[at] !== all[from] || sent[at + 1] !== all[from + 1])) at += 2; // reckoned: the next sample there is says where
    lost = false;
    for (; from < 2 * to; from++, at++) if (all[from] !== sent[at]) assert.fail(`${why}: sample ${from >> 1}`);
  };
  for (const x of told.gaps) {
    same(x.at);
    for (const to = 2 * (x.at + x.frames); from < to; from++) if (all[from]) assert.fail(`${why}: no silence at ${from >> 1}`);
    if (x.about || x.part) lost = true; else at += 2 * x.frames;
  }
  same(told.frames);
}
const GATE = Number(process.env.WHOLE_SEEDS || 120);
test('the model judges a recording by the end the radio confirmed, not by the press of Stop', async () => {
  const it = await recorded(1, { loss: 0, delay: [100, 100] }, 1);
  assert.deepEqual([it.told.exact, it.told.frames > RATE, whole(it)], [true, true, true]);
  assert.equal(whole({ ...it, all: it.all.slice(0, 2 * RATE) }), false, 'all that was made by Stop, and not what was confirmed');
  assert.equal(whole({ ...it, all: it.all.slice(0, -2) }), false, 'to the sample');
  assert.equal(whole({ ...it, all: it.all.slice(0, 2 * RATE), confirmed: undefined }), true, 'where nobody answered there is only Stop');
});
test('over any line: "Exact" never stands where the radio made a sample that is not there, and stands where nothing was in the way', async () => {
  const said = { exact: 0, held: 0, plain: 0 };
  for (let seed = Number(process.env.WHOLE_FROM || 1), end = seed + GATE; seed < end; seed++) {
    const roll = dice(seed + 7e6);
    const often = (p, of) => (roll() < p ? of() : undefined);
    let plain = seed % 3 === 0; // a line that loses, doubles and mixes, a radio that answers: no reason to doubt
    // a short one is of a radio that has just begun: where its numbers were it is soon again, started anew
    const length = roll() < 0.4 ? roll.from(0.06, 0.8) : roll.from(1.5, 7);
    // anywhere, and every other time between the press of Stop and the word of the radio about the end
    const at = (from = 300) => 20 * Math.floor((roll() < 0.5 ? roll.from(from, 6500) : 1000 * length + roll.from(0, 700)) / 20);
    const how = { loss: [0, 0.01, 0.1, 0.3][Math.floor(roll() * (plain ? 3 : 4))], row: 1 + Math.floor(roll() * 6), delay: [[5, 15], [20, 60], [40, 300]][Math.floor(roll() * 3)],
      twice: often(0.5, () => 0.05), mixed: often(0.4, () => 0.05), late: often(0.5, () => 60), uneven: often(0.4, () => true),
      ...(!plain && { silent: often(0.3, () => 0.3), deaf: roll() < 0.05,
        dead: often(0.3, () => { const t = at(); return [[t, t + roll.from(100, 4000)]]; }), settles: often(0.3, () => { const t = at(); return [[t, t + 20 * Math.floor(roll.from(1, 40))]]; }),
        loses: often(0.2, () => [at()]), restarts: often(0.3, () => [at(), at(), at()].slice(Math.floor(roll() * 3))), joins: often(0.2, () => [at()]) }) };
    for (const k of Object.keys(how)) if (how[k] === undefined) delete how[k];
    const it = await recorded(seed, how, length);
    const held = whole(it);
    plain &&= it.heard.length > 0; // a short one may be over before the first block is here
    const why = `seed ${seed} ${JSON.stringify([how, it.told, it.stopped])}`;
    if (it.told.exact) assert.ok(held, `it says Exact and lacks something: ${why}`);
    if (plain) assert.ok(it.told.exact, `nothing was in the way: ${why}`);
    assert.equal(it.all.length, 2 * it.told.frames, why);
    if (it.heard.length && !it.told.doubt) placed(it, why); // in doubt it says so, and the numbers may be another life's
    said.exact += it.told.exact; said.held += held; said.plain += plain;
  }
  assert.ok(said.exact > said.plain && said.exact < GATE, JSON.stringify(said));
  if (process.env.WHOLE_SEEDS) console.log(JSON.stringify(said));
});
test('a block that comes twice, or late into its hole, is written once; numbers that overlap are of a radio that was started again', async () => {
  const w = make({ again: async (p) => gives(p) });
  await onTime(w, [0, 1, 3]);
  w.take(floats(N, N), head(N)); // twice
  w.take(floats(2 * N, N), head(2 * N)); // overtaken
  w.take(floats(2 * N, 50), head(2 * N, 50));
  await w.finish();
  assert.deepEqual([file(), w.told().exact], [floats(0, 4 * N), true]);
  written = []; clock = 1000;
  const over = make();
  over.take(floats(0, 480), head(0, 480));
  clock += 30;
  over.take(floats(0, 1440), head(0, 1440)); // the same name, and a first block that is longer
  assert.deepEqual([over.told().parts, over.told().gaps[0].part, file().slice(-2880)], [2, true, floats(0, 1440)]);
});
test('another run is silence by the radio\'s clock, never longer than time has passed here', async () => {
  const w = make();
  const at = (h, s) => ({ ...h, at: s * 1e6 });
  w.take(floats(0, N), at(head(0), 100));
  clock += 1520;
  w.take(floats(0, N), at(head(0, N, RUN + 1), 101.52));
  assert.deepEqual(w.told().gaps, [{ at: N, frames: 1.5 * RATE, about: true, part: true }]);
  clock += 1000;
  w.take(floats(0, N), at(head(0, N, RUN + 2), 9000)); // its clock was set
  assert.equal(w.told().gaps[1].frames, 3 * RATE);
  assert.equal(w.told().frames, 4.5 * RATE + 3 * N);
});
test('a radio that numbers nothing leaves it open what was lost', async () => {
  const w = make();
  w.take(floats(0, N));
  w.take(floats(N, N), head(0, N, 0));
  await w.finish();
  assert.deepEqual([w.told().known, w.told().frames, file()], [false, 2 * N, floats(0, 2 * N)]);
});
test('by itself it looks after its holes on the clock of the page', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  let real = 0;
  mock.method(performance, 'now', () => real);
  mock.method(Date, 'now', () => real);
  top = 3 * N;
  const w = Whole({ rate: RATE, channels: 2, write: (f) => written.push(f), again: async (p) => gives(p) });
  w.take(floats(0, N), head(0));
  w.take(floats(2 * N, N), head(2 * N));
  const over = w.finish();
  await turn();
  real = 4000;
  mock.timers.tick(100);
  await over;
  mock.timers.reset(); mock.restoreAll();
  assert.deepEqual(file(), floats(0, 3 * N));
});
test('a page that makes the sound gives numbers of its own', () => {
  mock.method(Date, 'now', () => 5000);
  const n = Whole.numbers(RATE);
  const { stream, ...bare } = n.head(10);
  assert.deepEqual(bare, { run: 0, count: 10, first: 0, at: 5e6 });
  n.apart();
  assert.deepEqual(n.here(), { run: 0, count: 0, first: 10, at: 5e6, stream: stream + 1 }, 'another connection, and the numbers go on');
  n.again();
  for (let i = 0; i < 100; i++) n.pass(32, 2.4e6);
  assert.deepEqual([n.head(5).first, n.head(1).first, n.head(1).run], [64, 69, 5e6]);
  n.again();
  assert.deepEqual([n.head(1).run, n.head(1).first], [5e6 + 1, 1], 'never the same run twice');
  n.again(false);
  assert.equal(n.head(1).run, 0);
  mock.restoreAll();
});
// ---- the end of a recording -----------------------------------------------------------------------------------------
/** Blocks in real time: what was made at `k` comes at once, and the clock of the radio is that of head(). */
async function onTime(w, ks) { for (const k of ks) { top = Math.max(top, (k + 1) * N); clock = 1000 + ((k + 1) * N * 1000) / RATE; w.take(floats(k * N, N), head(k * N)); if (looks) looks(); await turn(); } }
test('a recording goes on to the number at which the radio stood when it was asked at Stop', async () => {
  const w = make({ again: async (p) => gives(p) });
  await onTime(w, [0, 1, 2, 3, 4]);
  clock += 200; top = 15 * N; // ten blocks were made and none came
  const over = ended(w);
  await onTime(w, [15, 16]); // made after it
  assert.deepEqual([await over, file()], [{ frames: 15 * N, gaps: [], waiting: 0, known: true, parts: 1, exact: true }, floats(0, 15 * N)]);
});
test('what comes behind Stop is in the file as far as the radio had made it, whoever brings it', async () => {
  for (const again of [async (p) => gives(p), async () => [stands(7 * N + 100)]]) { // the answer holds the rest, or only the live sound does
    written = []; clock = 1000; top = 0;
    let say;
    const w = make({ again: async (p) => { await new Promise((yes) => { say = yes; }); return again(p); } });
    await onTime(w, [0, 1, 2]);
    let over = false;
    w.finish().then(() => { over = true; });
    await onTime(w, [3, 4, 5]);
    assert.deepEqual([over, file().length], [false, 6 * N], 'what came since waits for the word of the radio');
    top = 7 * N + 100;
    say(); await turn();
    await onTime(w, [6, 7]);
    await wait(100, () => over);
    assert.deepEqual([over, w.told()], [true, { frames: 7 * N + 100, gaps: [], waiting: 0, known: true, parts: 1, exact: true }]);
    assert.deepEqual(file(), floats(0, 7 * N + 100));
  }
});
test('an end that the radio does not confirm is not proven, whatever else is there', async () => {
  const cases = {
    'nobody can be asked': null,
    'it does not answer': () => new Promise(() => {}),
    'it does not say where it stands': async () => [],
    'it says that it receives nothing': async () => [stands(0, 0)],
    'it was retuned since': async () => [stands(0, RUN + 1)],
    'it stands before what came': async () => [stands(N)],
    'its clock went on for three seconds and its numbers did not': async () => [stands(2 * N, RUN, -3000)],
    'its clock went back': async () => [stands(2 * N, RUN, 9e6)],
    'more than time has passed': async () => [stands(500 * RATE)],
  };
  for (const [why, again] of Object.entries(cases)) {
    written = []; clock = 1000;
    const w = make({ again });
    await onTime(w, [0, 1]);
    const told = await ended(w);
    assert.deepEqual([told.exact, told.end, told.parts], [false, 'unknown', 1], why);
    assert.deepEqual(file().slice(0, 4 * N), floats(0, 2 * N), why);
    assert.ok(told.frames <= 2 * N + 2.1 * RATE, why);
  }
  const late = make({ again: async () => { clock += 360; const was = [stands(20 * N)]; clock += 400; return was; } });
  await onTime(late, [0, 1]);
  assert.deepEqual((await ended(late)).gaps, [{ at: 2 * N, frames: 18 * N, about: false }], 'confirmed, and it has none of it any more');
});
test('480 samples before Stop and 480 of the next station after it: the first are in the file, the others are not, and it is not exact', async () => {
  // the radio was retuned between, and its first block after it has a run of its own
  const w = make({ again: async () => [stands(480, RUN + 1)] });
  await onTime(w, [0, 1]);
  const over = ended(w);
  w.take(floats(2 * N, 480), head(2 * N, 480));
  w.take(floats(0, 480), { ...head(0, 480, RUN + 1), at: head(3 * N).at });
  w.take(floats(480, 480), { ...head(480, 480, RUN + 1), at: head(4 * N).at });
  const told = await over;
  assert.deepEqual([told.exact, told.end, told.parts, told.frames], [false, 'unknown', 1, 2 * N]);
  // and where the old blocks are still there, they come with the answer
  written = []; clock = 1000;
  const kept = make({ again: async (p) => [{ head: head(p.first, 480), samples: made(p.first, 480) }, stands(480, RUN + 1)] });
  await onTime(kept, [0, 1]);
  assert.deepEqual([(await ended(kept)).frames, file(), kept.told().exact], [2 * N + 480, floats(0, 2 * N + 480), false]);
});
test('blocks whose times shake by a millisecond lose nothing at the end', async () => {
  const w = make({ again: async (p) => gives(p).map((b, i) => ({ ...b, head: { ...b.head, at: b.head.at + 1000 * (i % 2 ? 1 : -1) } })) });
  for (let k = 0; k < 9; k++) { clock += 20; top = (k + 1) * N; w.take(floats(k * N, N), { ...head(k * N), at: head(k * N).at + (k % 2 ? 1000 : -1000) }); }
  clock += 20; top = 10 * N;
  assert.deepEqual([await ended(w), file()], [{ frames: 10 * N, gaps: [], waiting: 0, known: true, parts: 1, exact: true }, floats(0, 10 * N)]);
});
test('what was lost shortly before Stop is filled though the line was late with what came behind it', async () => {
  const w = make({ again: async (p) => (p.first === 5 * N && p.count > 3 * N ? [stands()] : gives(p)) });
  await onTime(w, [0, 1, 2, 3, 4]);
  clock += 120; top = 11 * N; // six blocks were made, three of them are lost, and the rest is late
  const over = ended(w);
  for (const k of [8, 9, 10]) w.take(floats(k * N, N), head(k * N));
  await onTime(w, [11, 12]);
  assert.deepEqual([(await over).exact, file()], [true, floats(0, 11 * N)]);
});
test('a radio whose numbers have no time proves nothing', async () => {
  const bare = (first, count) => ({ ...head(first, count), at: 0 });
  const w = make({ again: async () => [{ head: bare(2 * N, 0), samples: new Uint8Array(0) }] });
  w.take(floats(0, N), bare(0, N));
  w.take(floats(N, N), bare(N, N));
  const told = await ended(w);
  assert.deepEqual([told.known, told.exact, file()], [false, false, floats(0, 2 * N)]);
});
test('an end without numbers is silence of the time that passed', async () => {
  const old = make();
  old.take(floats(0, N));
  clock += 3000;
  const over = ended(old);
  old.take(floats(N, N)); // behind the end
  const { gaps, known, frames } = await over;
  assert.deepEqual([gaps, known, frames], [[{ at: N, frames: 3 * RATE, about: true }], false, N + 3 * RATE]);
});
test('a word about a recording is one verdict over what was counted as it was written', () => {
  const good = { known: true, parts: 1, gaps: 0, torn: false, run: RUN, next: 100, end: { run: RUN, first: 100 } };
  assert.equal(Whole.audit(good), true);
  for (const wrong of [{ known: false }, { parts: 0 }, { parts: 2 }, { gaps: 1 }, { torn: true }, { run: RUN + 1 }, { next: 99 }, { next: NaN }, { next: undefined }, { end: null }, { end: { run: RUN, first: 101 } }]) {
    assert.equal(Whole.audit({ ...good, ...wrong }), false, JSON.stringify(wrong));
  }
});
test('what is told is summed up for whoever puts it into words', () => {
  const gaps = [{ frames: 5, about: false }, { frames: 0, about: true }, { frames: 7, about: true, part: true }, { frames: 900, about: false, left: true }];
  assert.deepEqual(Whole.sum({ gaps }), { gaps: 3, lost: 905, open: 1, left: 900, joins: 1, between: 7 });
  assert.deepEqual(Whole.sum({ gaps: [], more: { gaps: 4, frames: 40, open: 2, left: 3 } }), { gaps: 4, lost: 40, open: 2, left: 3, joins: 0, between: 0 });
});
test('the end of a part that was lost comes again, and the next part begins behind it', async () => {
  const has = (p) => { const count = Math.min(p.count, 5 * N - p.first); return [...(count > 0 ? [{ head: head(p.first, count), samples: made(p.first, count) }] : []), stands(6 * N, RUN + 1)]; };
  const w = make({ again: async (p) => has(p) });
  await onTime(w, [0, 1, 2]);
  clock += 60; // two blocks of the old run were lost, and no time was lost between the runs
  w.take(floats(5 * N, N), { ...head(0, N, RUN + 1), at: head(5 * N).at });
  for (let k = 1; k < 60; k++) { clock += 20; w.take(floats((5 + k) * N, N), { ...head(k * N, N, RUN + 1), at: head((5 + k) * N).at }); if (looks) looks(); await turn(); }
  const { gaps, parts, exact } = w.told();
  assert.deepEqual([gaps, parts, exact], [[{ at: 5 * N, frames: 0, about: true, part: true }], 2, false]);
  assert.deepEqual(file(), floats(0, 65 * N), 'bit for bit over both');
});
test('the last block of a station that is overtaken by the first one of the next goes to its place', async () => {
  const next = (k) => [floats((3 + k) * N, N), { ...head(k * N, N, RUN + 1), at: head((3 + k) * N).at }];
  for (const again of [async () => [], null]) {
    written = []; clock = 1000;
    const w = make({ again });
    await onTime(w, [0, 1]);
    clock += 40;
    w.take(...next(0));
    w.take(floats(2 * N, N), head(2 * N)); // it is late
    w.take(...next(1));
    const { gaps, parts } = w.told();
    assert.deepEqual([parts, gaps.length, gaps[0].part, file()], [2, 1, true, again ? floats(0, 5 * N) : Float32Array.from([...floats(0, 2 * N), ...new Float32Array(2 * N), ...floats(3 * N, 2 * N)])]);
  }
  // but a radio whose clock was set back is another one, and not an old block for ever
  assert.equal(Whole.joint(head(0, N, 9), { ...head(0, N, 8), at: head(0).at - 3e6 }, RATE).part, true);
});
test('another connection that begins a little earlier gives nothing twice', async () => {
  const w = make({ again: async (p) => gives(p) });
  await onTime(w, [0, 1]);
  clock += 20;
  w.take(floats(2 * N - 100, N), { ...head(2 * N - 100), stream: 9 });
  assert.deepEqual([file(), w.told().parts], [floats(0, 3 * N - 100), 2]);
});
test('a radio that was away for longer than ten minutes begins another part, and the time is told and not written', async () => {
  const w = make();
  await onTime(w, [0]);
  clock += 700e3;
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: 1e15 + 700e6 });
  const { gaps, frames } = w.told();
  assert.deepEqual([frames, gaps.length, gaps[0].part, gaps[0].left, file().length], [2 * N, 1, true, true, 4 * N]);
});
test('a block without a number behind the end is no part of the recording, and what nobody can be asked for is counted while it waits', async () => {
  const w = make({ again: (p) => (p.first === 2 * N ? new Promise(() => {}) : Promise.resolve([stands(p.first)])) });
  await onTime(w, [0, 1, 3]);
  clock += 1000;
  w.take(floats(0, N), { ...head(50 * RATE), at: 1e15 + 1.08e6 }); // it claims more than time has passed
  assert.deepEqual([w.told().waiting, w.told().frames], [N, 5 * N + 3 * RATE]);
  const over = ended(w);
  await turn(); // where it ends is known, and the hole is still asked for
  w.take(floats(0, N));
  const { frames, exact } = await over;
  assert.deepEqual([frames, exact], [5 * N + 3 * RATE, false]);
});
test('a format that refuses a block leaves a file that is not exact', async () => {
  let n = 0;
  const w = make({ again: async (p) => gives(p), write: (f) => { n += 1; if (n === 2) throw new Error('full'); written.push(f.slice()); } });
  await onTime(w, [0]);
  top = 2 * N; clock += 20;
  assert.throws(() => w.take(floats(N, N), head(N)), /full/);
  await onTime(w, [2]);
  assert.equal((await ended(w)).exact, false);
});
// ---- what an outside review found (each of these failed first) --------------------------------------------------------
test('145000 blocks of one sample behind a hole are written in one go, without a recursion and in time', async () => {
  const w = make({ again: () => new Promise(() => {}), wall: () => clock });
  w.take(floats(0, 1), head(0, 1));
  for (let i = 0; i < 145000; i++) w.take(floats(i, 1), head(2 + 2 * i, 1));
  const began = performance.now();
  clock += 3020;
  const told = await ended(w);
  assert.ok(performance.now() - began < 5000, `${performance.now() - began} ms`);
  assert.deepEqual([told.exact, told.frames > 145000], [false, true]);
});
test('a claim behind Stop is cut to the time that passed, and is no proof', async () => {
  const w = make({ again: async () => [stands(590 * RATE)] });
  await onTime(w, [0]);
  const over = ended(w);
  w.take(floats(0, N), head(590 * RATE));
  const told = await over;
  assert.ok(told.frames <= 2.1 * RATE + N, String(told.frames / RATE));
  assert.deepEqual([told.exact, told.end], [false, 'unknown']);
});
test('a claim behind Stop that the recording ends in is silence as far as its end', async () => {
  const w = make({ again: async () => [stands(51 * N)] });
  await onTime(w, [0]);
  clock += 1000;
  const over = ended(w);
  w.take(floats(0, N), head(590 * RATE)); // more than time has passed: nobody can be asked for it by number
  const told = await over;
  assert.deepEqual([told.exact, told.frames, file().length], [false, 51 * N, 102 * N]);
  assert.ok(told.gaps.length === 1 && told.gaps[0].about, JSON.stringify(told.gaps));
});
test('a recording ends by the wall clock, also where the page is looked after once a minute', async () => {
  for (const again of [() => new Promise(() => {}), () => Promise.reject(new Error('gone')), async () => [stands(590 * RATE)], null]) {
    written = []; clock = 1000;
    let real = 0;
    const w = make({ again, wall: () => real });
    w.take(floats(0, N), head(0));
    clock += 400e3; real += 400e3; // a long silence, all of it to be written
    w.take(floats(0, N), { ...head(400 * RATE), at: 1e15 + 400e6 });
    let over = false;
    w.finish().then(() => { over = true; });
    let minutes = 0;
    while (!over && minutes < 10) { clock += 60000; real += 60000; minutes += 1; if (looks) looks(); await turn(); }
    assert.ok(over && minutes <= 2, `${minutes} minutes`);
  }
});
test('every question is for whole samples, however the pieces grow and shrink', async () => {
  const asks = [];
  let k = 2400;
  const w = make({ again: async (p) => { asks.push(p); clock += [200, 250, 900, 210, 1300, 190, 333.3][asks.length % 7]; return [{ head: head(p.first, p.count), samples: made(p.first, p.count) }]; } });
  await live(w, [0]); await live(w, [k], 1);
  while (w.told().waiting && k < 9000) { k += 1; await live(w, [k]); }
  assert.ok(asks.length > 50);
  assert.deepEqual(asks.filter((p) => !Number.isInteger(p.count) || !Number.isInteger(p.first) || p.count < 1), []);
});
test('a question that is given up is called off, and one at a time is under way', async () => {
  let open = 0; let most = 0; let all = 0;
  const w = make({ again: (p, { signal }) => new Promise((_, no) => { all += 1; open += 1; most = Math.max(most, open); signal.addEventListener('abort', () => { open -= 1; no(new Error('called off')); }); }) });
  await live(w, [0, 2]);
  for (let k = 3; k < 2500; k++) await live(w, [k]);
  assert.deepEqual([all > 2, most], [true, 1]);
  await live(w, [2501]);
  await ended(w);
  assert.equal(open, 0, 'nothing is left open behind a recording that is closed');
});
test('the history of the gaps is bounded, and what is not listed is counted', async () => {
  const w = make({ wall: () => 0 });
  const blocks = Whole.GAPS + 500;
  const one = floats(0, N);
  for (let i = 0; i <= blocks; i++) { clock += 40; w.take(one, head(2 * i * N)); }
  const { gaps, more } = w.told();
  assert.deepEqual([gaps.length, more], [Whole.GAPS, { gaps: 500, frames: 500 * N, open: 0, left: 0 }]);
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: 1e6 });
  assert.equal(w.told().more.open, 1);
  clock += 700e3;
  w.take(floats(0, N), { ...head(N + 700 * RATE, N, RUN + 1), at: 701e6 });
  assert.equal(w.told().more.left, 700 * RATE);
  const { gaps: number, frames } = w.told().more;
  clock += 30e3; // longer than is written at once: still one gap
  w.take(floats(0, N), { ...head(2 * N + 730 * RATE, N, RUN + 1), at: 731e6 });
  await ended(w);
  assert.deepEqual([w.told().more.gaps, w.told().more.frames], [number + 1, frames + 30 * RATE]);
  assert.ok(Whole.answer(4800) >= 4 * 4800 && Whole.answer(4800) < 100000);
});
test('a radio started again under the same number is another run: fresh sound is never taken for what is there', async () => {
  const w = make();
  await onTime(w, [0, 1, 2, 3]);
  clock += 500;
  for (let k = 0; k < 2; k++) { w.take(floats(k * N, N), { ...head(k * N), at: 1e15 + (clock - 1000 + 20 * k) * 1000 }); clock += 20; }
  const { gaps, frames } = w.told();
  assert.deepEqual([gaps.length, gaps[0]?.about], [1, true]);
  assert.equal(frames - gaps[0].frames, 6 * N);
});
// ---- what a third reading found --------------------------------------------------------------------------------------
test('a radio that is started again while the end is awaited confirms nothing, though its numbers are back where they were', async () => {
  const run = async (meanwhile, says, first = 0) => {
    written = []; clock = 1000;
    let say;
    const w = make({ again: () => new Promise((yes) => { say = yes; }) });
    await onTime(w, Array.from({ length: first + 1 }, (_, k) => k));
    const over = ended(w);
    await meanwhile(w);
    say([says()]);
    return over;
  };
  const other = (n) => floats(500, n); // samples of another life
  // its first block comes while the radio is asked: the same name, the same numbers, made later
  const seen = await run(async (w) => { clock += 20; w.take(other(N), { ...head(0, N), at: head(N).at }); }, () => stands(N));
  assert.deepEqual([seen.exact, seen.end, seen.frames], [false, 'unknown', N]);
  // none of it comes: the time that its numbers do not account for says so
  const lost = await run(async () => { clock += 400; }, () => stands(3 * N));
  assert.deepEqual([lost.exact, lost.end], [false, 'unknown']);
  // and another connection is another part: what its numbers say is not of what was written
  const joined = await run(async (w) => { clock += 20; w.take(floats(N, N), { ...head(N), stream: 9 }); }, () => stands(2 * N));
  assert.deepEqual([joined.exact, joined.end], [false, 'unknown']);
  const plain = await run(async (w) => { clock += 20; w.take(floats(N, N), head(N)); }, () => stands(2 * N));
  assert.equal(plain.exact, true, 'and where nothing of this was, it is');
});
test('numbers that go on while the radio\'s clock does not bear them out are written, and never exact', async () => {
  const w = make({ again: async (p) => gives(p) });
  await onTime(w, [0]);
  clock += 400; top = 2 * N;
  w.take(floats(N, N), { ...head(N), at: head(N).at + 300e3 }); // another life that has come to the same number, or a radio that was held up
  const told = await ended(w);
  assert.deepEqual([told.doubt, told.exact, told.parts, told.gaps, told.frames], [true, false, 1, [], 2 * N]);
  assert.equal(Whole.joint(head(100 * N), { ...head(101 * N), at: head(101 * N).at + 300e3 }, RATE).doubt, undefined, 'a radio that has run for two seconds cannot be back there so soon');
  // at the very limit it is not proven, and behind two seconds another run
  const later = (ms, k = 1) => Whole.joint(head((k - 1) * N), { ...head(k * N), at: head(k * N).at + ms * 1000 }, RATE);
  assert.deepEqual([149, 150].map((ms) => !!later(ms).doubt), [false, true]);
  assert.deepEqual([1999, 2000].map((ms) => later(ms, 101).part), [false, true]);
});
test('a number past those a page can tell apart is no number: the block is refused where it is read, and proves nothing anywhere', async () => {
  const far = 2 ** 53;
  for (const h of [{ first: far }, { first: far - N }, { run: far }, { at: far }]) {
    const b = raw({ ...head(0), ...h }, made(0, N));
    assert.equal(Whole.headOf(b), null, JSON.stringify(h));
    assert.throws(() => Whole.parser()(b), /no numbered sound/);
  }
  assert.ok(Whole.headOf(raw({ ...head(0), first: far - N - 1 }, made(0, N))));
  const at = (first) => ({ ...head(0), first, at: 1e15 + (clock - 1000) * 1000 });
  const w = make({ again: async () => [{ head: at(far + 2 * N), samples: new Uint8Array(0) }] });
  w.take(floats(0, N), at(far)); clock += 20;
  w.take(floats(N, N), at(far + N + 1)); // one sample is missing, and here the two numbers are one
  const told = await ended(w);
  assert.deepEqual([told.known, told.exact], [false, false]);
});
test('the oldest hole is given up by the clock here, whatever comes and whatever its numbers say', async () => {
  const w = make({ again: () => new Promise(() => {}) });
  const from = clock;
  let most = 0; let out = 0;
  const waits = () => w.told().frames - written.reduce((n, f) => n + f.length / 2, 0);
  // one hole nobody answers for, and a radio that counts from 0 again every three seconds under the same name
  w.take(floats(0, N), head(0)); clock += 40; w.take(floats(2 * N, N), head(2 * N));
  for (let k = 0; clock - from < 180000; k = (k + 1) % 150) {
    clock += 20;
    w.take(floats(k * N, N), { ...head(k * N), at: 1e15 + (clock - 1000) * 1000 });
    if (looks && !(clock % 100)) { looks(); await turn(); }
    most = Math.max(most, waits());
  }
  out = written.reduce((n, f) => n + f.length / 2, 0);
  // a minute, and as long as the question about it may take
  assert.ok(most <= 76 * RATE, `${most / RATE} s waited`);
  assert.ok(out > 100 * RATE, `${out / RATE} s are written`);
  assert.ok(w.told().parts > 30, 'each time it counts anew is another part');
  const told = await ended(w);
  assert.equal(told.exact, false);
  assert.equal(told.gaps[0].frames, N, 'what was written off is said');
});
test('a hole whose answer is on the way waits for it, also past the minute, and no longer than a question may take', async () => {
  for (const answered of [true, false]) {
    written = []; looks = null; clock = 0;
    const way = []; const asked = []; const late = () => (clock >= 59500 ? 260 : 20);
    const at = (ms, go) => way.push({ ms, go });
    const w = make({ wall: () => 0, again: (p) => new Promise((yes) => {
      asked.push(clock);
      if (answered) at(clock + late(), () => { const said = gives(p); said.at(-1).head.at = 1e15 + clock * 1000; at(clock + late(), () => yes(said)); });
    }) });
    const step = async () => {
      clock += 20; const k = clock / 20 - 1; top = (k + 1) * N;
      // one block of 24 is missed, 124 times, so the line is calm no sooner than the first hole is a minute old: that one
      // is lost, and the others come behind the next block
      const missed = k % 24 === 4 && k <= 4 + 123 * 24;
      if (k !== 4) at(clock + late() + (missed ? 40 : 0), () => w.take(floats(k * N, N), head(k * N)));
      for (const it of way.splice(0)) if (it.ms <= clock) it.go(); else way.push(it);
      if (looks) looks();
      await turn();
    };
    while (clock < 72000) await step();
    if (!answered) {
      while (!w.told().gaps.length && clock < 90000) await step();
      assert.ok(clock - asked[0] <= 15200, `${clock - asked[0]} ms after it was asked for`);
      continue;
    }
    assert.equal(asked[0], 59680, 'its answer is here at 60200, when the hole is older than a minute');
    let over = false;
    w.finish().then(() => { over = true; });
    while (!over) await step();
    assert.deepEqual([w.told().gaps, w.told().exact], [[], true]);
    assert.deepEqual(file(), floats(0, file().length / 2));
  }
});
test('what waits behind a hole has a hard bound, however fast it comes, before the end is asked for and after', async () => {
  for (const over of [false, true]) {
    written = []; clock = 1000;
    const w = make({ again: () => new Promise(() => {}) });
    w.take(floats(0, N), head(0)); clock += 40;
    if (!over) w.take(floats(2 * N, N), head(2 * N));
    const end = over && w.finish();
    const long = RATE;
    for (let k = 0; k < 100; k++) w.take(new Float32Array(2 * long).fill(0.5), { ...head(3 * N + k * long, long), first: (over ? N : 3 * N) + k * long }); // no clock turns
    assert.ok(w.told().frames - file().length / 2 <= 91 * RATE, 'no more waits');
    if (!over) assert.deepEqual([w.told().waiting, w.told().gaps.length], [0, 1], 'the hole is written off, and said');
    else { await turn(); looks && looks(); await end; assert.deepEqual([w.told().exact, w.told().end], [false, 'unknown']); }
  }
  // many holes: the oldest go first, and the newest is still asked for
  written = []; clock = 1000;
  const w = make({ again: () => new Promise(() => {}) });
  for (let k = 0; k < 95; k++) { clock += 1020; w.take(new Float32Array(2 * RATE).fill(0.5), { ...head(k * (RATE + N), RATE) }); }
  const { waiting, gaps } = w.told();
  assert.ok(waiting > 0 && waiting < 94 * N && gaps.length > 30, JSON.stringify([waiting, gaps.length]));
});
test('the silence of one gap is ten minutes at the most, in however many pieces it is given up', async () => {
  const w = make({ again: async () => [stands()] });
  await live(w, [0]);
  top = 31000 * N;
  clock += 610e3;
  w.take(floats(30501 * N, N), { ...head(30501 * N), at: 1e15 + (clock - 1000) * 1000 });
  await ended(w);
  const { gaps } = w.told();
  const long = Whole.LONG_S * RATE;
  assert.deepEqual(gaps.slice(0, 2), [{ at: N, frames: long, about: false }, { at: N + long, frames: 30500 * N - long, about: false, left: true }], 'ten minutes stand there, and the rest is said');
  assert.deepEqual(Whole.sum(w.told()).left, 30500 * N - Whole.LONG_S * RATE);
  const quiet = written.reduce((n, f) => n + (f.every((v) => v === 0) ? f.length / 2 : 0), 0);
  assert.ok(quiet <= Whole.LONG_S * RATE + N, `${quiet / RATE} s of silence`);
});
test('where nobody can be asked a recording is over at once, also when no sound came for a while', async () => {
  const w = make(); // as Opus and AAC are recorded: the browser writes what it plays
  await onTime(w, [0, 1]);
  clock += 400;
  let over = false;
  w.finish().then(() => { over = true; });
  await turn();
  assert.deepEqual([over, looks, w.told().gaps], [true, null, [{ at: 2 * N, frames: 20 * N, about: true }]]);
});

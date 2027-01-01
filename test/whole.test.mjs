// A recording that is whole or says where it is not (src/whole.js). Run: node --test test/whole.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { raw } from './numbered.mjs';
import { floating, line } from './whole-line.mjs';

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
const every = (fn) => { looks = fn; return () => { looks = null; }; };
const turn = () => new Promise((r) => { setImmediate(r); });
const make = (more = {}) => Whole({ rate: RATE, channels: 2, write: (f) => written.push(f.slice()), now: () => clock, wall: () => 0, every, ...more });
const file = () => { const out = new Float32Array(written.reduce((n, f) => n + f.length, 0)); let at = 0; for (const f of written) { out.set(f, at); at += f.length; } return out; };
/** Block `k`, made just now. */
const now = (k) => ({ ...head(k * N), at: 1e15 + (clock - 1000) * 1000 });
/** The blocks `ks` come one after the other in real time; `asks` are answered by `radio`. */
async function live(w, ks, passes = ks[0]) {
  for (const k of ks) { clock += 20 * (k - passes + 1); passes = k + 1; w.take(floats(k * N, N), now(k)); if (looks) looks(); await turn(); }
}
beforeEach(() => { clock = 1000; written = []; looks = null; });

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
test('a sound without a gap is the radio\'s own samples, and a retune is no gap', async () => {
  const w = make();
  await live(w, [0, 1, 2]);
  clock += 700; // the radio settles on another station: it makes no sound, and the numbers go on
  await live(w, [3, 4]);
  await w.finish();
  assert.deepEqual(file(), floats(0, 5 * N));
  assert.deepEqual(w.told(), { frames: 5 * N, gaps: [], waiting: 0, known: true });
  assert.equal(looks, null, 'nothing is watched');
});
test('a lost piece is asked for once the line is calm, a tenth of a second at a time, and put in its place', async () => {
  const asks = [];
  const w = make({ again: async (p) => { asks.push([clock, p.first / N, p.count / N]); return [{ head: head(p.first, p.count), samples: made(p.first, p.count) }]; } });
  await live(w, [0, 1, 9, 10]); // 7 blocks are missing
  assert.deepEqual(w.told(), { frames: 11 * N, gaps: [], waiting: 7 * N, known: true });
  assert.deepEqual(file(), floats(0, 2 * N), 'what is behind the hole waits');
  await live(w, [11, 12, 14], 11); // and another one: the live sound is not held up while it is losing
  assert.equal(asks.length, 0);
  await live(w, Array.from({ length: 40 }, (_, i) => 15 + i), 15);
  assert.deepEqual(asks.map((a) => a.slice(1)), [[2, 5], [7, 2], [13, 1]]);
  await w.finish();
  assert.deepEqual(file(), floats(0, 55 * N));
  assert.deepEqual(w.told().gaps, []);
});
test('what the radio has no more is silence of its length, in its place', async () => {
  const w = make({ again: async (p) => [{ head: head(p.first + 100, 200), samples: made(p.first + 100, 200) }, { head: head(p.first, 9, RUN + 1), samples: made(0, 9) }] });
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
  const w = make({ again: async (p) => { asked += 1; assert.ok(p.count <= Whole.PIECE); return [{ head: head(p.first, p.count), samples: made(p.first, p.count) }]; } });
  await live(w, Array.from({ length: 200 }, (_, i) => 3 * i)); // two of three are lost
  assert.equal(asked, 0, 'the live sound goes first');
  let over = false;
  w.finish().then(() => { over = true; });
  // the live sound plays on, as bad as before: a block that comes now is no part of the recording, only word of the line
  for (let k = 200; k < 1000 && !over; k++) { clock += 60; w.take(floats(3 * k * N, N), now(3 * k)); if (looks) looks(); await turn(); }
  assert.deepEqual([over, asked, w.told().gaps, w.told().frames], [true, 199, [], 598 * N]);
  assert.deepEqual(file(), floats(0, 598 * N));
});
test('a live sound that comes late is a line that is full: nothing is asked for until it is quick again', async () => {
  const asks = [];
  const w = make({ again: async (p) => { asks.push(p.count / N); return [{ head: head(p.first, p.count), samples: made(p.first, p.count) }]; } });
  let k = 0;
  const block = async (late) => { clock += 20; w.take(floats(k * N, N), { ...now(k), at: 1e15 + (clock - 1000 - late) * 1000 }); k += 1; if (looks) looks(); await turn(); };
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
  const w = make({ again: async (p) => [{ head: head(p.first, p.count), samples: made(p.first, p.count) }] });
  await live(w, [0, 9, 10]);
  let over = false;
  w.finish().then(() => { over = true; });
  clock += 1000; looks(); await turn();
  assert.equal(over, false, 'the live sound pauses: it goes first');
  clock += 2500; looks(); await turn(); await turn();
  assert.equal(over, true);
  assert.deepEqual([file(), w.told().gaps], [floats(0, 11 * N), []]);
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
/** What the radio says beside a piece: where its numbers stand. */
const stands = (first, run = RUN, ago = 0) => ({ head: { run, count: 0, first, at: 1e15 + (clock - 1000 - ago) * 1000 }, samples: new Uint8Array(0) });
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
  await wait(400);
  assert.deepEqual([(await ended(w)).gaps, file()], [[], floats(0, 6 * N)]);
  for (const [says, gaps] of [[[9 * N], []], [[0, RUN + 1], [[N, true]]], [[0, 0], [[N, true]]]]) {
    const still = make({ again: async () => [stands(...says)] });
    await live(still, [8], 8);
    await wait(2000); // the radio settles, or its listener chose nothing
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
    assert.deepEqual([w.told().gaps, w.told().frames], [[{ at: N, frames: 0, about: true }], 2 * N], String(at));
  }
  const w = make(); // and where the clock says nothing, the time that passed here does
  w.take(floats(0, N), { ...head(0), at: 100e6 });
  clock += 3020;
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: 50e6 });
  assert.deepEqual(w.told().gaps, [{ at: N, frames: 3 * RATE, about: true }]);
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
  assert.deepEqual(gaps, [{ at: 2 * RATE, frames: 2 * RATE, about: true }]);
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
  assert.deepEqual(await ended(none), { frames: 0, gaps: [], waiting: 0, known: true });
  const w = make({ again: async () => [] }); // an answer that does not say where the numbers stand
  await live(w, [0]);
  assert.equal(w.quiet(), 0, 'a block came just now');
  await wait(2000);
  assert.deepEqual((await ended(w)).gaps, [{ at: N, frames: 2 * RATE, about: true }]);
  assert.equal(w.quiet(), 0, 'it is over');
});
test('where no live sound is left to hold up, the pieces grow to the largest', async () => {
  const sizes = [];
  const w = make({ again: async (p) => { sizes.push(p.count / Whole.PIECE); return [{ head: head(p.first, p.count), samples: made(p.first, p.count) }]; } });
  await live(w, [0, 101]); // two seconds are missing, and the line is dead at once
  assert.deepEqual((await ended(w)).gaps.map((x) => x.at), []);
  assert.deepEqual(sizes.slice(0, 3), [1, 2, 4]);
});
test('a recording is closed within the time its caller has', async () => {
  const w = make({ again: () => new Promise(() => {}) });
  await live(w, [0, 2]);
  let over = 0; const from = clock;
  w.finish(5000).then(() => { over = clock; });
  await wait(20000);
  assert.ok(over && over - from <= 5200, String(over - from));
});
test('over any line: what is written is what the radio made, except where a gap says otherwise', async () => {
  let lacks = 0; let mended = 0; let runs = 0; let ends = 0;
  for (let seed = 1; seed <= 18; seed++) {
    written = []; looks = null; clock = 0;
    const kind = seed % 6;
    const heard = [];
    const w = make({ again: (p) => world.again(p), wall: () => 0 });
    let recording = true;
    let quick = Infinity; // the quickest way of a block of this run
    const world = line({ seed, twice: 0.01, silent: kind === 5 ? 0.3 : 0,
      loss: [0.002, 0.02, 0.1, 0.02, 0.02, 0.05][kind], row: 1 + (seed % 5), delay: [[10, 30], [80, 120], [40, 300]][seed % 3],
      dead: kind === 1 ? [[3000, 5500]] : kind === 2 ? [[9000, 60000]] : [], settles: kind === 3 ? [[2000, 2600], [6000, 7000]] : [], loses: kind === 4 ? [5000] : [],
      take: (f, h) => {
        clock = world.ms;
        if (recording) { if (heard.length && heard.at(-1).run !== h.run) quick = Infinity; quick = Math.min(quick, world.ms - (h.at / 1000 - 1e9)); heard.push(h); }
        w.take(f, h);
      } });
    const step = async () => { world.tick(); clock = world.ms; if (looks) looks(); await turn(); };
    while (world.ms < 12000 + 20 * seed) await step();
    recording = false;
    const until = world.ms - quick; // what was made by then belongs to the recording
    let over = false;
    w.finish().then(() => { over = true; });
    for (let i = 0; i < 4000 && !over; i++) await step();
    assert.equal(over, true, `seed ${seed}: it closes`);
    const { gaps, frames, known } = w.told();
    const all = file();
    const why = `seed ${seed}: ${JSON.stringify(gaps)}`;
    assert.deepEqual([known, all.length], [true, 2 * frames], why);
    // walk the file: outside the gaps each sample is the next one the radio made; a gap that was counted skips as many
    const made = world.blocks.filter((b) => b.made - 20 < until);
    const began = made.findIndex((b) => b.head.run === heard[0].run && b.head.first === heard[0].first);
    const sent = floating(made.slice(began));
    const end = sent.length - 2 * Math.ceil((Math.max(0, made.at(-1).made - until) * RATE) / 1000 - 0.05);
    let at = 0;
    let from = 0;
    const same = (to) => { for (; from < 2 * to; from++, at++) if (all[from] !== sent[at]) assert.fail(`${why}: sample ${from >> 1}`); };
    for (const g of gaps) {
      same(g.at);
      for (const to = 2 * (g.at + g.frames); from < to; from++) if (all[from]) assert.fail(`${why}: no silence at ${from >> 1}`);
      if (!g.about) { at += 2 * g.frames; continue; }
      if (from === 2 * frames) { // the recording ended with it: it is as long as what was made and is not there
        assert.ok(Math.abs((end - at) / 2 - g.frames) <= 1, `${why}: ${(end - at) / 2} are missing`);
        ends += 1; at = end; break;
      }
      while (at < end && (sent[at] !== all[from] || sent[at + 1] !== all[from + 1])) at += 2; // reckoned: the next sample there is says where
      assert.ok(at < end, why);
      runs += 1;
    }
    same(frames);
    // and it ends where the recording did, to the sample: nothing is missing there unsaid, and nothing later is in it
    assert.equal(at, end, `${why}: ${(end - at) / 2} samples missing at the end`);
    lacks += gaps.length ? 1 : 0;
    mended += !gaps.length && world.asked ? 1 : 0;
    if (kind === 0 || kind === 3) assert.deepEqual(gaps, [], why);
  }
  assert.ok(lacks >= 5 && mended >= 6 && runs >= 3 && ends >= 1, `the lines were bad enough: ${[lacks, mended, runs, ends]}`);
});
test('blocks that come twice or overlap are written once', async () => {
  const w = make();
  w.take(floats(0, N), head(0));
  w.take(floats(500, N), head(500));
  w.take(floats(100, 50), head(100, 50));
  await w.finish();
  assert.deepEqual(file(), floats(0, 500 + N));
});
test('another run is a gap by the radio\'s clock, never longer than time has passed here', async () => {
  const w = make({ again: async () => assert.fail('nobody has it') });
  const at = (h, s) => ({ ...h, at: s * 1e6 });
  w.take(floats(0, N), at(head(0), 100));
  clock += 1520;
  w.take(floats(0, N), at(head(0, N, RUN + 1), 101.52));
  assert.deepEqual(w.told().gaps, [{ at: N, frames: 1.5 * RATE, about: true }]);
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
  const w = Whole({ rate: RATE, channels: 2, write: (f) => written.push(f), again: async (p) => [{ head: head(p.first, p.count), samples: made(p.first, p.count) }] });
  w.take(floats(0, N), head(0));
  w.take(floats(2 * N, N), head(2 * N));
  const over = w.finish();
  real = 4000;
  mock.timers.tick(100);
  await over;
  mock.timers.reset(); mock.restoreAll();
  assert.deepEqual(file(), floats(0, 3 * N));
});
test('a page that makes the sound gives numbers of its own', () => {
  mock.method(Date, 'now', () => 5000);
  const n = Whole.numbers(RATE);
  assert.deepEqual(n.head(10), { run: 0, count: 10, first: 0, at: 5e6 });
  n.again();
  for (let i = 0; i < 100; i++) n.pass(32, 2.4e6);
  assert.deepEqual([n.head(5).first, n.head(1).first, n.head(1).run], [64, 69, 5e6]);
  n.again();
  assert.deepEqual([n.head(1).run, n.head(1).first], [5e6 + 1, 1], 'never the same run twice');
  n.again(false);
  assert.equal(n.head(1).run, 0);
  mock.restoreAll();
});
// ---- the end of a recording, and what an outside review found (each of these failed first) -----------------------
const answers = (radio) => async (p) => { const n = radio(); const count = Math.max(0, Math.min(p.count, n - p.first)); return [...(count ? [{ head: head(p.first, count), samples: made(p.first, count) }] : []), stands(n)]; };
/** Blocks in real time: what was made at `k` comes at once, and the clock of the radio is that of head(). */
async function onTime(w, ks) { for (const k of ks) { clock = 1000 + ((k + 1) * N * 1000) / RATE; w.take(floats(k * N, N), head(k * N)); if (looks) looks(); await turn(); } }
test('what was lost just before Stop is asked for, and is in the file', async () => {
  const w = make({ again: answers(() => 20 * N) });
  await onTime(w, [0, 1, 2, 3, 4]);
  clock += 200; // ten blocks were made and none came
  let over = false;
  w.finish().then(() => { over = true; });
  assert.equal(over, false, 'nobody knows yet whether the end is there');
  await wait(3000, () => over);
  assert.deepEqual([over, w.told().gaps, w.told().frames], [true, [], 15 * N]);
  assert.deepEqual(file(), floats(0, 15 * N), 'up to Stop, and nothing that was made after it');
});
test('the next live block says what the end lacks, also where nobody can be asked', async () => {
  for (const [next, gaps, frames] of [[5, [], 7], [11, [{ at: 5 * N, frames: 2 * N, about: true }], 7]]) { // Stop after 7 blocks
    written = [];
    const w = make();
    await onTime(w, [0, 1, 2, 3, 4]);
    clock += 40;
    let over = false;
    w.finish().then(() => { over = true; });
    await onTime(w, [next, next + 1, next + 2, next + 3]);
    assert.deepEqual([over, w.told().gaps, w.told().frames], [true, gaps, frames * N], String(next));
    if (!gaps.length) assert.deepEqual(file(), floats(0, 7 * N));
  }
});
test('an end that nothing proves is unknown, whatever its length, and a proven one is not', async () => {
  const w = make(); // nobody can be asked, and no block comes any more
  await onTime(w, [0]);
  clock += 50;
  const told = await ended(w);
  assert.deepEqual([told.end, told.gaps], ['unknown', [{ at: N, frames: 0.05 * RATE, about: true }]]);
  const dead = make({ again: () => new Promise(() => {}) });
  await onTime(dead, [0]);
  clock += 50;
  assert.equal((await ended(dead)).end, 'unknown');
  const silent = make({ again: async () => [] }); // an answer that does not say where the numbers stand
  await onTime(silent, [0]);
  clock += 50;
  assert.equal((await ended(silent)).end, 'unknown');
  const whole = make({ again: answers(() => N) });
  await onTime(whole, [0]);
  clock += 50;
  assert.deepEqual([(await ended(whole)).end, whole.told().gaps], [undefined, []], 'the radio made nothing more: it was retuned');
});
test('Stop during a retune: the sound of the next station is no part of the recording', async () => {
  // the radio settles for 600 ms, Stop is pressed 400 ms into it; the numbers go on with the next station
  const later = (first, count) => ({ ...head(first, count), at: head(first, count).at + 600e3 });
  for (const live of [true, false]) {
    written = [];
    const w = make({ again: async (p) => [...Array.from({ length: 5 }, (_, i) => ({ head: later((5 + i) * N, N), samples: made((5 + i) * N, N) })).filter((b) => b.head.first < p.first + p.count), stands(10 * N)] });
    await onTime(w, [0, 1, 2, 3, 4]);
    clock += 400;
    let over = false;
    w.finish().then(() => { over = true; });
    if (live) { clock += 220; w.take(floats(5 * N, N), later(5 * N, N)); await turn(); }
    await wait(3000, () => over);
    assert.deepEqual([over, w.told(), file().length], [true, { frames: 5 * N, gaps: [], waiting: 0, known: true }, 10 * N], String(live));
  }
});
test('a block that was made before Stop and comes after it is in the file, cut to the sample', async () => {
  const w = make({ again: answers(() => 20 * N) });
  await onTime(w, [0, 1, 2]);
  clock += 50; // two blocks and a half were made
  let over = false;
  w.finish().then(() => { over = true; });
  clock += 30;
  for (const k of [3, 4]) { w.take(floats(k * N, N), head(k * N)); await turn(); assert.equal(over, false); }
  w.take(floats(5 * N, N), head(5 * N)); await turn();
  assert.deepEqual([over, w.told().frames, w.told().gaps], [true, 5.5 * N, []]);
  assert.deepEqual(file(), floats(0, 5.5 * N));
});
test('a radio that answers sooner than it made the last of it is asked once more', async () => {
  // Stop 30 ms after block 4: the radio is at work on block 5, and says so by the time its numbers stand at
  const late = []; // [the answer of the radio, what its numbers stand at, how old that is]
  const w = make({ again: async (p) => {
    late.push(p.first / N);
    if (late.length === 1) return [stands(5 * N, RUN, 320)];
    return [...(p.first === 5 * N && p.count > 1 ? [5, 6].map((k) => ({ head: head(k * N), samples: made(k * N, N) })) : []), stands(7 * N)];
  } });
  await onTime(w, [0, 1, 2, 3, 4]);
  clock += 301;
  let over = false;
  w.finish().then(() => { over = true; });
  await turn(); await turn();
  assert.equal(over, false, 'what it says is older than the end of the recording');
  await wait(4000, () => over); // the live sound pauses, and goes first for three seconds
  assert.deepEqual([over, w.told().gaps, w.told().frames, w.told().end], [true, [], 7 * N, undefined]);
  // one whose numbers stay behind for good proves nothing
  const stuck = make({ again: async () => [stands(N, RUN, 9e6)] });
  await onTime(stuck, [0]);
  clock += 50;
  assert.equal((await ended(stuck)).end, 'unknown');
});
test('Stop while another run begins, or a block lost twice at the very end, is marked', async () => {
  const w = make();
  await onTime(w, [0]);
  clock += 100;
  let over = false;
  w.finish().then(() => { over = true; });
  clock += 40;
  w.take(floats(0, N), head(0, N)); await turn(); // it came twice: that proves nothing
  assert.equal(over, false);
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: 1e15 + 160e3 }); await turn();
  assert.deepEqual([over, w.told().gaps.length, w.told().gaps[0].about], [true, 1, true]);
  const gone = make({ again: async () => [stands(6 * N)] }); // it made five blocks more, and has them no longer
  await onTime(gone, [0]);
  clock += 100;
  assert.deepEqual((await ended(gone)).gaps, [{ at: N, frames: 5 * N, about: true }]);
});
test('what was lost shortly before Stop is filled though the line was late with what came behind it', async () => {
  const w = make({ again: answers(() => 20 * N) });
  await onTime(w, [0, 1, 2, 3, 4]);
  clock += 120; // six blocks were made, three of them are lost, and the rest is late
  const over = ended(w);
  w.take(floats(8 * N, N), head(8 * N)); await turn();
  for (const k of [9, 10, 11]) w.take(floats(k * N, N), head(k * N));
  const told = await over;
  assert.deepEqual([told.gaps, told.frames, told.end], [[], 11 * N, undefined]);
  assert.deepEqual(file(), floats(0, 11 * N));
});
test('a radio whose numbers have no time is held to the clock here', async () => {
  const bare = (first, count) => ({ ...head(first, count), at: 0 });
  for (const live of [true, false]) {
    written = [];
    const w = make({ again: async (p) => [{ head: bare(p.first, p.count), samples: made(p.first, p.count) }, { head: bare(9 * N, 0), samples: new Uint8Array(0) }] });
    w.take(floats(0, N), bare(0, N));
    clock += 60;
    const over = ended(w);
    if (live) w.take(floats(9 * N, N), bare(9 * N, N));
    assert.deepEqual([(await over).gaps, w.told().frames], [[], 4 * N], String(live));
  }
});
test('what the radio let go of behind the end of a recording is not missing in it, and an end without numbers is silence', async () => {
  const w = make({ again: async () => [stands(200 * N)] }); // it has none of it any more
  await onTime(w, [0]);
  clock += 100;
  assert.deepEqual((await ended(w)).gaps, [{ at: N, frames: 5 * N, about: true }]);
  const old = make();
  old.take(floats(0, N));
  clock += 3000;
  const { gaps, known } = await ended(old);
  assert.deepEqual([gaps, known], [[{ at: N, frames: 3 * RATE, about: true }], false]);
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
  for (let i = 0; i <= blocks; i++) { clock += 40; w.take(floats(0, N), head(2 * i * N)); }
  const { gaps, more } = w.told();
  assert.deepEqual([gaps.length, more], [Whole.GAPS, { gaps: 500, frames: 500 * N, open: 0, left: 0 }]);
  w.take(floats(0, N), { ...head(0, N, RUN + 1), at: 0 });
  assert.equal(w.told().more.open, 1);
  clock += 700e3;
  w.take(floats(0, N), head(N + 700 * RATE, N, RUN + 1));
  assert.equal(w.told().more.left, 700 * RATE);
  const { gaps: number, frames } = w.told().more;
  clock += 30e3; // longer than is written at once: still one gap
  w.take(floats(0, N), head(2 * N + 730 * RATE, N, RUN + 1));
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

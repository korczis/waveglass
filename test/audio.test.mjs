// The player (src/audio.js) with an AudioContext made up here: the ring of its AudioWorklet, run from the
// very text the page hands over, the buffers it schedules where there is no AudioWorklet, and the stream
// it reads. What they compute answers the cases of proofs/Waveglass/Player.lean and Blocks.lean.
// With real sound: test/e2e.cjs. Run: node --test test/audio.test.mjs
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { runInThisContext } from 'node:vm';
import '../src/cushion.js';
import '../src/sound-delay.js';
import '../src/hush.js';
import '../src/whole.js';
import { guards } from './guards.mjs';
import { inPlace } from './in-place.mjs';
import { joined, NUMBERED, raw } from './numbered.mjs';

globalThis.window = globalThis;
await import('../src/audio.js');
const { RATE, createPlayer, readSource, againAt, int16ToFloat } = window.WaveglassAudio;
const DEPTH = { least: 0.6, most: 1.5, room: 0.5 }; // of these tests: what the page offers may change in src/sound-delay.js
const turn = () => new Promise((r) => { setImmediate(r); });

/** An AudioContext whose clock the test turns, and all that was asked of it. */
const asked = { contexts: [], modules: [], revoked: [] };
let can = {};
class Node_ {
  constructor(ctx, kind) { Object.assign(this, { ctx, kind, to: [], did: [], fftSize: 0 });
    this.gain = Object.fromEntries(['setTargetAtTime', 'setValueAtTime', 'linearRampToValueAtTime', 'cancelScheduledValues'].map((k) => [k, (...a) => this.did.push([k, ...a])])); }
  connect(n) { this.to.push(n); return n; }
  disconnect(n) { this.to = this.to.filter((x) => x !== n); }
}
globalThis.AudioContext = class {
  constructor(o) {
    if (o.sampleRate && can.rate) throw new Error('no such rate');
    Object.assign(this, { currentTime: 0, sampleRate: can.rate || o.sampleRate, destination: 'the speakers', buffers: [], state: 'suspended', latency: o.latencyHint });
    if (can.worklet) this.audioWorklet = { addModule: async (url) => { asked.modules.push(url); } };
    asked.contexts.push(this);
  }
  createGain() { return new Node_(this, 'gain'); }
  createAnalyser() { return new Node_(this, 'analyser'); }
  createMediaStreamDestination() { return Object.assign(new Node_(this, 'stream'), { stream: 'a stream' }); }
  createBuffer(channels, frames, rate) { return { data: Array(channels), duration: frames / rate, copyToChannel(x, c) { this.data[c] = [...x]; } }; }
  createBufferSource() { const s = new Node_(this, 'source'); s.until = Infinity; s.start = (at, offset = 0) => { Object.assign(s, { at, offset }); this.buffers.push(s); }; s.stop = (at) => { s.until = at; }; return s; }
  async resume() { if (can.refuses) await can.refuses(); this.state = 'running'; }
  async close() { this.state = 'closed'; }
};
globalThis.AudioWorkletNode = class extends Node_ {
  constructor(ctx, name, options) { super(ctx, name); this.options = options; this.port = { got: [], postMessage: (m, give) => this.port.got.push([m, give]) }; }
};
globalThis.Blob = class { constructor(parts, { type }) { this.text = parts.join(''); this.type = type; } };
URL.createObjectURL = (blob) => blob;
URL.revokeObjectURL = (blob) => asked.revoked.push(blob);

/** A player fed by the test: `give(samples)`, and `end(error)`. */
async function fed(how, onStats, more) {
  can = how;
  const feed = {};
  const player = await createPlayer((push, signal) => new Promise((yes, no) => {
    feed.give = push;
    feed.end = (e) => (e ? no(e) : yes());
    signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }), onStats, more);
  return { ...feed, player, ctx: asked.contexts.at(-1) };
}
/** What the scheduled buffers sound like on the left, sample by sample, from one time to another. */
function heardOf({ buffers }, from, to) {
  const out = new Float32Array(Math.round((to - from) * RATE));
  const gainAt = (did, t) => { // set and linear ramps, as the browser's own
    let [v, since] = [1, 0];
    for (const [k, to_, at] of did) {
      if (at > t) return k === 'linearRampToValueAtTime' ? v + ((to_ - v) * (t - since)) / (at - since) : v;
      [v, since] = [to_, at];
    }
    return v;
  };
  for (const s of buffers) {
    const [at, skip] = [Math.round(s.at * RATE), Math.round(s.offset * RATE)];
    const x = s.buffer.data[0];
    for (let i = skip; i < x.length; i++) {
      const w = at + i - skip; const k = w - Math.round(from * RATE);
      if (k >= 0 && k < out.length && w / RATE < s.until) out[k] += x[i] * gainAt(s.to[0].did, w / RATE);
    }
  }
  return out;
}
const step = (x) => x.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - x[i - 1])) : 0), 0);
const block = (ms, v = 0.5) => new Float32Array((RATE * ms) / 500).fill(v);

// ---- the ring in the AudioWorklet --------------------------------------------------------------
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { said: [], postMessage: (m) => this.port.said.push(m) }; } };
globalThis.sampleRate = RATE;
await fed({ worklet: true });
const program = asked.modules[0];
const player = inPlace('src/audio.js', /^registerProcessor\('pcm-player', \((function player[\s\S]*?\n {2}\})\)\(/.exec(program.text)[1]);
/** What `process` plays of `k` frames, left and right. */
function play(p, k, right = true) {
  const out = [new Float32Array(k).fill(9), ...(right ? [new Float32Array(k).fill(9)] : [])];
  assert.equal(p.process([], [out]), true);
  return out;
}
const push = (p, x) => p.port.onmessage({ data: x });

test('the AudioWorklet gets a whole program: the ring, the cushion and the rate', () => {
  let made;
  globalThis.registerProcessor = (name, kind) => { made = [name, new kind()]; };
  runInThisContext(program.text);
  assert.equal(made[0], 'pcm-player');
  assert.equal(made[1].cap, 4 * RATE);
  assert.equal(made[1].hand.target(), window.WaveglassDelays.auto.least * RATE);
  assert.equal(program.type, 'application/javascript');
  assert.ok(asked.revoked.includes(program));
});
test('the ring plays in order what was written, and gives up the oldest where it is full, as proven', () => {
  const open = () => ({ ready: () => true, excess: () => 0, played() {}, dry() {} });
  for (const [[cap, steps], [heard, lost], line] of guards('Player', 'played')) {
    const p = new (player(open, cap / 4))();
    const got = steps.map(([written, k]) => {
      push(p, Float32Array.from(written.flatMap((v) => [v, -v])));
      const waits = p.n;
      const [l, r] = play(p, k);
      const n = Math.min(waits, k);
      assert.ok([...l.slice(n), ...r.slice(n)].every((v) => v === 0), 'silence where nothing waits');
      assert.deepEqual([...r.slice(0, n)], [...l.slice(0, n)].map((v) => -v), 'the right stays with the left');
      return [...l.slice(0, n)];
    });
    assert.deepEqual([got, p.dropped], [heard, lost], line);
  }
});
test('it waits for its cushion, rises, counts the gap when it runs dry, and drops what is too much', () => {
  const p = new (player(window.WaveglassCushion, RATE, DEPTH))();
  push(p, block(300, 1));
  assert.ok(play(p, 128)[0].every((v) => v === 0), 'not before the cushion is full');
  assert.equal(p.underruns, 0, 'filling is no gap');
  push(p, block(300, 1));
  const [l] = play(p, 480, false); // one channel only
  assert.ok(l[0] > 0 && l[0] < 0.01 && Math.abs(l[120] - 0.5) < 0.01 && l[479] === 1, 'it rises over 5 ms');
  const rest = play(p, 0.6 * RATE)[0];
  assert.equal(p.underruns, 1);
  assert.equal(rest[0.6 * RATE - 481] < 0.01, true, 'and falls before it is dry');
  assert.equal(p.hand.target(), 0.9 * RATE, 'the next cushion is deeper');
  push(p, block(1500, 1));
  assert.equal(p.n, 0.9 * RATE, 'all above the target is dropped');
  assert.equal(p.dropped, 0.6 * RATE);
  for (let i = p.tick; i < 50; i++) play(p, 0);
  assert.deepEqual(p.port.said, [{ buffered: 0.9, underruns: 1, dropped: 0.6 }]);
});
test('what waits of another station fades to silence and keeps its length', () => {
  const p = new (player(window.WaveglassCushion, RATE, DEPTH))();
  push(p, block(600, 1));
  push(p, 'wipe');
  assert.equal(p.n, 0.6 * RATE);
  assert.deepEqual([p.l[0], p.r[120], p.l[240], p.r[p.n - 1]], [1, 0.5, 0, 0]);
});
test('another depth is in hand exactly and at once: the oldest is given up, or silence comes before it, both without a click', () => {
  const p = new (player(window.WaveglassCushion, RATE, DEPTH))();
  const keep = (least, most = 2 * least, room = least) => p.port.onmessage({ data: { least, most, room } });
  keep(0.3);
  assert.deepEqual([p.n, p.hand.target(), p.hand.ready(0)], [0, 0.3 * RATE, false], 'before the sound there is nothing to move');
  push(p, block(200, 1));
  keep(0.6);
  assert.deepEqual([p.n, p.hand.ready(0)], [0.2 * RATE, false], 'nor while it fills');
  push(p, block(400, 1));
  play(p, 0.1 * RATE);
  // deeper: 0.5 s in hand become 1 s
  keep(1);
  assert.deepEqual([p.n, p.underruns, p.dropped], [RATE, 0, 0]);
  const [l, r] = play(p, 0.75 * RATE);
  assert.deepEqual([l[0], l[120], l[240], l[0.5 * RATE - 1], l[0.5 * RATE], l[0.5 * RATE + 240]], [1, 0.5, 0, 0, 0, 1]);
  assert.ok(step(l) < 0.005 && step(r) < 0.005, 'it falls and rises');
  // shallower: of the 0.25 s left and 0.75 s more, 0.15 s stay
  push(p, block(750, -1));
  const [before] = play(p, 128);
  push(p, block(128 / 48, -1));
  keep(0.15);
  assert.deepEqual([p.n, p.dropped, p.underruns, p.hand.ready(0)], [0.15 * RATE, 0.85 * RATE, 0, true]);
  const [after] = play(p, 480);
  assert.deepEqual([before[127], after[0], after[120], after[240]], [1, 1, 0, -1], 'the old sound fades into the new one');
  assert.ok(step([...before, ...after]) < 0.01, 'no step across the choice');
  push(p, block(352 / 48, -1));
  // less than a fade is given up: it still ends in the new sound
  const q = new (player(window.WaveglassCushion, RATE, DEPTH))();
  push(q, block(600, 1));
  play(q, 480);
  q.l.fill(-1, q.at + 100); q.r.fill(-1, q.at + 100);
  q.port.onmessage({ data: { least: 0.59 - 100 / RATE, most: 1, room: 0.5 } });
  const [short] = play(q, 200);
  assert.deepEqual([q.dropped, short[0], short[199]], [100, 1, -1]);
  assert.ok(step(short) < 0.03, `${step(short)}`);
  // the same amount already: nothing moves
  push(p, block(150, 1).subarray(0, 256));
  keep(0.15);
  assert.deepEqual([p.n, p.dropped], [0.15 * RATE, 0.85 * RATE]);
  // around the end of the ring, with less in hand than a fade is long
  play(p, 0.15 * RATE - 100);
  p.at = p.cap - 50;
  keep(0.6);
  assert.deepEqual([p.n, p.at], [0.6 * RATE, p.cap - 50 - 0.6 * RATE + 100]);
  assert.ok([...p.l].every(Number.isFinite));
});

// ---- the stream ----------------------------------------------------------------------------------
test('samples of 16 bits become floats, and a split frame waits for the rest of it, as proven', () => {
  for (const [[size, held, lengths], counts, line] of guards('Blocks', 'counts').filter(([[size]]) => size === 4)) {
    assert.equal(held, 0);
    const all = Uint8Array.from({ length: lengths.reduce((a, b) => a + b, 0) }, (_, i) => (i * 37) % 251);
    let carry = null; let at = 0;
    const out = [];
    const got = lengths.map((n) => {
      const r = int16ToFloat(all.subarray(at, at += n), carry, 2);
      assert.ok(!r.carry || r.carry.length < size);
      carry = r.carry;
      out.push(...r.samples);
      return r.samples.length / 2;
    });
    assert.deepEqual(got, counts, line);
    assert.deepEqual(out, [...int16ToFloat(all, null, 2).samples], 'the same however it was cut');
  }
  assert.deepEqual([...int16ToFloat(Uint8Array.of(0, 128, 255, 127, 0, 64)).samples], [-1, 32767 / 32768, 0.5], 'mono, little-endian');
});
const served = (pieces, more = {}) => { let i = 0; return { ok: true, body: { cancel: async () => {}, getReader: () => ({ read: async () => ({ value: pieces[i], done: i++ >= pieces.length }) }) }, ...more }; };
test('a stream at an address is read to its end, whole frames at a time', async () => {
  let call;
  globalThis.fetch = async (...a) => { call = a; return served([Uint8Array.of(0), Uint8Array.of(64, 0, 192), Uint8Array.of(0, 32, 0, 32)]); };
  const got = [];
  const { signal } = new AbortController();
  await readSource('/api/audio', (x) => got.push([...x]), signal);
  assert.deepEqual(got, [[0.5, -0.5], [0.25, 0.25]]);
  assert.deepEqual(call, ['/api/audio?numbered=1', { signal, cache: 'no-store' }]);
});
test('a server that numbers its samples gives each block with its head, and a piece of them again', async () => {
  const h = (first, count) => ({ run: 7, count, first, at: 9 });
  const bytes = joined(raw(h(5, 1), [0, 64, 0, 192]), raw(h(0, 0), []), raw(h(9, 1), [0, 32, 0, 32]));
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(url); return served([bytes.slice(0, 30), bytes.slice(30)], { ...NUMBERED, arrayBuffer: async () => bytes.slice().buffer }); };
  const got = [];
  await readSource('/api/audio?bridge=a', (x, head) => got.push([[...x], head.first]), null);
  assert.deepEqual(got, [[[0.5, -0.5], 5], [[0.25, 0.25], 9]]);
  const piece = { run: 7, first: 5, count: 5 };
  assert.deepEqual((await againAt('/api/audio?bridge=a')(piece)).map((b) => b.head.first), [5, 0, 9]);
  await againAt('/api/audio')(piece);
  assert.deepEqual(asked, ['/api/audio?bridge=a&numbered=1', '/api/audio/again?bridge=a&run=7&first=5&count=5', '/api/audio/again?run=7&first=5&count=5']);
  // whatever is wrong with an answer, its body is let go of: a refusal, no sound, and one that breaks
  let left = 0;
  const cancel = async () => { left += 1; throw new Error('it ended by itself'); };
  const body = (read) => ({ cancel, getReader: () => ({ read, cancel }) });
  const nonsense = async () => ({ value: new Uint8Array(28).fill(255), done: false });
  for (const [answer, why] of [[{ ok: false, status: 503, body: body() }, /HTTP 503$/], [{ ok: true, body: body(nonsense) }, /no numbered sound/], [{ ok: true, body: body(async () => { throw new Error('the line broke'); }) }, /the line broke/]]) {
    const was = left;
    globalThis.fetch = async () => answer;
    await assert.rejects(againAt('/api/audio')(piece), why);
    assert.equal(left, was + 1, String(why));
  }
  globalThis.fetch = async () => ({ ok: false, status: 503, body: body() });
  await assert.rejects(readSource('/api/audio', () => assert.fail('played')), /HTTP 503$/);
  assert.equal(left, 4);
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  await assert.rejects(againAt('/api/audio')(piece), /^Error: \/api\/audio\/again: HTTP 503$/);
});
test('an answer about a lost piece is bounded in bytes and in time, and is called off by whoever asked', async () => {
  const piece = { run: 7, first: 5, count: 5 };
  let read = 0; let left = false;
  globalThis.fetch = async () => ({ ok: true, ...NUMBERED, body: { getReader: () => ({ read: async () => { read += 1; return { value: new Uint8Array(1000), done: false }; }, cancel: async () => { left = true; } }) } });
  await assert.rejects(againAt('/api/audio')(piece), /^Error: \/api\/audio\/again: more than was asked for$/);
  assert.deepEqual([read, left], [5, true]);
  const signals = [];
  globalThis.fetch = (_, { signal }) => new Promise((_yes, no) => { signals.push(signal); signal.addEventListener('abort', () => no(new Error('called off'))); });
  const off = new AbortController();
  const given = assert.rejects(againAt('/api/audio')(piece, { signal: off.signal }), /called off/);
  off.abort();
  await given;
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const late = assert.rejects(againAt('/api/audio')(piece), /called off/);
    mock.timers.tick(14999);
    assert.equal(signals[1].aborted, false);
    mock.timers.tick(1);
    await late;
  } finally { mock.timers.reset(); }
});
test('who records gets every block as it came, before the page mutes any of it', async () => {
  const { give, player: p } = await fed({ worklet: true });
  const got = []; const heard = [];
  const off = p.raw((f, head) => got.push([f[f.length - 1], head]));
  p.tap((f) => heard.push(f[f.length - 1]));
  p.tuned('a');
  p.heard('a');
  p.tuned('b'); // until the radio is there nothing is played
  give(block(100), { first: 3 });
  assert.deepEqual([got, heard, p.again, p.newest()], [[[0.5, { first: 3 }]], [0], null, { first: 3 }]);
  off();
  give(block(100));
  assert.deepEqual([got.length, p.newest()], [1, null]);
  const url = await createPlayer('/api/audio');
  assert.equal(typeof url.again, 'function');
  await p.stop();
  await url.stop();
});
test('a server that refuses is said, and its words are not played', async () => {
  globalThis.fetch = async () => served([new TextEncoder().encode('{"error": "no radio"}')], { ok: false, status: 503 });
  await assert.rejects(readSource('/api/audio', () => assert.fail('played')), /^Error: \/api\/audio: HTTP 503$/);
});

// ---- the player ----------------------------------------------------------------------------------
test('with an AudioWorklet each block is handed over to it, and its counters come back', async () => {
  const said = [];
  const { give, end, player: p, ctx } = await fed({ worklet: true }, (s) => said.push({ ...s }));
  assert.deepEqual([p.stats.engine, ctx.state, ctx.latency, p.analyser.fftSize], ['worklet', 'running', 'playback', 2048]);
  const x = block(100);
  const taps = [];
  const off = p.tap((f) => taps.push(f));
  give(x);
  assert.equal(off(), true);
  give(block(100));
  assert.deepEqual(taps, [x]);
  assert.equal(p.stats.received, 0.2);
  p.setVolume(0.3);
  // another station: what waits is silenced, whoever retuned
  p.tuned('a');
  p.tuned('b');
  p.heard('b');
  p.heard('c');
  const s = p.stream();
  assert.equal(s.stream, 'a stream');
  s.stop();
  await p.stop();
  await turn();
  assert.deepEqual([said.at(-1).running, said.at(-1).error], [false, undefined]);
  end();
  assert.equal(ctx.state, 'closed');
});
test('the AudioWorklet node is fed, wiped and read through its port', async () => {
  let node;
  const Made = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = class extends Made { constructor(...a) { super(...a); node = this; } };
  const said = [];
  const heard = await fed({ worklet: true }, (s) => said.push(s.buffered));
  assert.deepEqual(node.options, { outputChannelCount: [2] });
  const x = block(10);
  heard.give(x);
  assert.deepEqual(node.port.got, [[x, [x.buffer]]]);
  heard.player.tuned('a');
  heard.player.tuned('b');
  assert.equal(node.port.got[1][0], 'wipe');
  heard.player.heard('b');
  assert.equal(node.port.got.length, 2, 'the station it was tuned to is no other one');
  heard.player.heard('c');
  assert.deepEqual(node.port.got.slice(2).map(([m]) => m), ['wipe', 'fill'], 'and what the change cost is put back');
  node.port.onmessage({ data: { buffered: 0.7 } });
  assert.deepEqual(said, [0.7]);
  const deaf = await fed({ worklet: true });
  node.port.onmessage({ data: { buffered: 0.4 } });
  assert.equal(deaf.player.stats.buffered, 0.4);
  deaf.end(new Error('the radio is gone'));
  await turn();
  assert.deepEqual([deaf.player.stats.error, deaf.player.stats.running], ['the radio is gone', false]);
  await heard.player.stop();
  await turn();
  assert.equal(heard.player.stats.error, undefined, 'stopped is no failure');
  globalThis.AudioWorkletNode = Made;
});
test('the player is made with a depth, takes another while it plays, and is told of each once', async () => {
  let node;
  const Made = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = class extends Made { constructor(...a) { super(...a); node = this; } };
  const { least } = window.WaveglassDelays.short;
  const { player: p, give } = await fed({ worklet: true }, null, { depth: window.WaveglassDelays.short });
  assert.equal(p.depth(), window.WaveglassDelays.short);
  give(block(10));
  p.keep(window.WaveglassDelays.short);
  p.keep(null);
  p.keep(window.WaveglassDelays.steady);
  assert.deepEqual(node.port.got.map(([m]) => m.least ?? 'sound'), [least, 'sound', 1.2]);
  assert.equal(p.depth(), window.WaveglassDelays.steady);
  await p.stop();
  globalThis.AudioWorkletNode = Made;
});
test('without an AudioWorklet another depth holds at once too: the oldest sound is given up, never what just came, and nothing clicks', async () => {
  const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x}, not ${y}`);
  const { short, steady, auto } = window.WaveglassDelays;
  const { give, player: p, ctx } = await fed({}, null, { depth: steady });
  p.keep(short); // before the sound there is nothing to move
  p.keep(steady);
  assert.equal(ctx.buffers.length, 0);
  for (let i = 0; i < 12; i++) give(block(100, i < 6 ? 1 : -1)); // heard from 1.2 s to 2.4 s
  ctx.currentTime = 1.4;
  give(block(200, -1)); // to 2.6 s
  // shallower: 1.2 s wait, 0.15 s stay, and they are the newest
  p.keep(short);
  near(p.stats.buffered, 0.15);
  near(p.stats.dropped, 1.05);
  let x = heardOf(ctx, 1.3, 1.7);
  assert.deepEqual([x[0], x[0.2 * RATE], x[0.25 * RATE], x[0.25 * RATE + 2]], [1, -1, 0, 0], 'heard after 0.15 s, for no more came');
  assert.ok(step(x.slice(0, 0.24 * RATE)) < 0.01, 'the old sound fades into the new one');
  give(block(100, -1));
  near(ctx.buffers.at(-1).at, 1.55);
  near(p.stats.dropped, 1.05); // what comes is played
  // deeper: silence comes before what waits, and it falls and rises
  ctx.currentTime = 1.5;
  give(block(100, -1));
  p.keep(auto);
  near(p.stats.buffered, 0.6);
  near(p.stats.dropped, 1.05);
  x = heardOf(ctx, 1.45, 2.09);
  assert.deepEqual([x[0], x[0.2 * RATE], x[0.6 * RATE]], [-1, 0, -1]);
  assert.ok(step(x) < 0.01, `${step(x)}`);
  // chosen again before that silence is over: what was given up does not come back
  p.keep(short);
  near(p.stats.buffered, 0.15);
  assert.ok(heardOf(ctx, 1.6, 1.65).every((v) => v <= 0));
  assert.equal(p.stats.underruns, 0);
  // it ran dry as the choice was made: the new depth is all there is to it
  ctx.currentTime = 5;
  p.keep(steady);
  p.keep(short);
  give(block(100));
  near(ctx.buffers.at(-1).at, 5.225);
  assert.equal(p.stats.underruns, 1);
  // another station, and then another depth: the veil over the old one's sound moves with it
  const veil = ctx.buffers.at(-1).to[0].to[0];
  p.tuned('a');
  p.tuned('b');
  p.keep(steady);
  near(veil.did.at(-1)[2], 6.2);
  p.keep(short);
  near(veil.did.at(-1)[2], 5.15);
});
test('without an AudioWorklet a choice within the silence of the one before, and one just after a retune, click no more than one alone', async () => {
  const { short, steady, auto } = window.WaveglassDelays;
  const one = await fed({}, null, { depth: short });
  for (let i = 0; i < 4; i++) one.give(block(50, 1)); // heard from 0.15 s
  one.ctx.currentTime = 0.2;
  one.player.keep(auto);
  one.ctx.currentTime = 0.4; // still silent
  one.player.keep(steady);
  const x = heardOf(one.ctx, 0.17, 1.59);
  assert.deepEqual([x[0], Math.max(...x)], [1, 1], 'it is heard before and after');
  assert.ok(step(x) < 0.01, `${step(x)}`);
  // the old station waits silenced, and is not heard while it fades into the new one
  const two = await fed({}, null, { depth: auto });
  for (let i = 0; i < 10; i++) two.give(block(50, 1)); // from 0.6 s to 1.1 s
  two.ctx.currentTime = 0.6;
  two.player.tuned('a');
  two.player.tuned('b');
  for (let i = 0; i < 12; i++) two.give(block(50, 0.5)); // the new one, from 1.1 s
  two.ctx.currentTime = 1.07;
  two.player.keep(short);
  const veil = two.ctx.buffers[0].to[0].to[0];
  const [ramp] = two.ctx.buffers[0].to[0].did.filter(([k]) => k === 'linearRampToValueAtTime');
  assert.ok(veil.did.at(-1)[2] >= ramp[2], `the veil goes at ${veil.did.at(-1)[2]}, the old one is silent at ${ramp[2]}`);
});
test('without an AudioWorklet a choice may come while only silence waits: after a retune, a shallower one gave up all the sound there was', async () => {
  const { short, steady, auto } = window.WaveglassDelays;
  const { give, player: p, ctx } = await fed({}, null, { depth: steady });
  p.tuned('a');
  p.heard('a');
  for (let i = 0; i < 12; i++) give(block(100, 1)); // from 1.2 s to 2.4 s
  ctx.currentTime = 1.4;
  p.tuned('b');
  ctx.currentTime = 1.6; // the radio settled, and nothing came: 0.8 s wait, and silence is put behind them
  p.heard('b');
  p.keep(short); // the newest 0.15 s of what waits are silence
  const { length } = ctx.buffers;
  ctx.currentTime = 1.65;
  p.keep(auto);
  assert.equal(ctx.buffers.length, length, 'there is no sound to move');
  assert.ok(Math.abs(p.stats.buffered - 0.6) < 1e-9, String(p.stats.buffered));
  give(block(150, 0.5)); // of the old station yet, so silent
  assert.ok(Math.abs(ctx.buffers.at(-1).at - 2.25) < 1e-9, String(ctx.buffers.at(-1).at));
  await new Promise((r) => { setTimeout(r, 160); }); // src/hush.js: the station has settled
  give(block(100, 0.5));
  const x = heardOf(ctx, 1.7, 2.49);
  assert.deepEqual([x[0], x.at(-1), p.stats.underruns], [0, 0.5, 0], 'and the sound that comes is heard');
  assert.ok(step(x) < 0.01, `${step(x)}`);
});
test('a source that ends is heard to its end, on both engines, and only then it is said', async () => {
  let node;
  const Made = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = class extends Made { constructor(...a) { super(...a); node = this; } };
  const said = [];
  const { give, end, player: p } = await fed({ worklet: true }, (s) => said.push(s.running));
  const ring = new (player(window.WaveglassCushion, RATE, DEPTH))();
  ring.port.postMessage = (data) => node.port.onmessage({ data });
  give(block(300, 1)); // less than it waits for before it plays
  end();
  await turn();
  for (const [m] of node.port.got.splice(0)) push(ring, m);
  assert.equal(p.stats.running, true, 'what is in hand is still to be heard');
  assert.equal(play(ring, 0.3 * RATE - 1)[0][400], 1);
  await turn();
  assert.equal(p.stats.running, true);
  play(ring, 128);
  play(ring, 128);
  await turn();
  assert.deepEqual([p.stats.running, said.at(-1), ring.underruns, p.stats.error], [false, false, 0, undefined], 'its end is no gap');
  globalThis.AudioWorkletNode = Made;
  const other = await fed({});
  other.give(block(100));
  other.end();
  await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(other.player.stats.running, true);
  other.ctx.currentTime = 0.71;
  await new Promise((r) => { setTimeout(r, 300); });
  assert.equal(other.player.stats.running, false);
  // the listener stops it before
  for (const how of [{}, { worklet: true }]) {
    const one = await fed(how);
    one.give(block(100));
    one.end();
    await turn();
    assert.equal(one.player.stats.running, true);
    await one.player.stop();
    await turn();
    assert.equal(one.player.stats.running, false);
  }
});
test('sound nobody pressed for begins where the browser lets it, and is an error that says so where it does not', async () => {
  const unasked = (refuses) => { can = { worklet: true, refuses }; return createPlayer(() => assert.fail('nothing is fetched for it'), null, { pressed: false, patience: 20 }); };
  for (const refuses of [() => new Promise(() => {}), async () => { throw new Error('not allowed'); }]) { // it never answers, or it refuses
    await assert.rejects(unasked(refuses), (e) => e.needsPress === true && /only after a press/.test(e.message));
    assert.equal(asked.contexts.at(-1).state, 'closed');
  }
  can = { worklet: true };
  let fetched = 0;
  const p = await createPlayer(async () => { fetched += 1; }, null, { pressed: false });
  assert.deepEqual([fetched, p.ctx.state], [1, 'running']);
  await p.stop();
});
test('each change of centre costs the sound 130 ms, and what is kept in hand is whole again after it', async () => {
  let node;
  const Made = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = class extends Made { constructor(...a) { super(...a); node = this; } };
  const { give, player: p } = await fed({ worklet: true });
  globalThis.AudioWorkletNode = Made;
  const ring = new (player(window.WaveglassCushion, RATE, DEPTH))();
  const come = () => { for (const [m] of node.port.got.splice(0)) push(ring, m); };
  const frames = (ms) => (RATE * ms) / 1000;
  p.tuned('a');
  p.heard('a');
  give(block(600));
  come();
  play(ring, 128); // it plays, and from here on as much comes as is played
  give(new Float32Array(256));
  come();
  assert.equal(ring.n, frames(600));
  const left = [];
  for (const key of ['b', 'c', 'd', 'e']) {
    p.tuned(key);
    come();
    play(ring, frames(130)); // the radio settles: nothing comes
    p.heard(key);
    p.heard(key); // the next frame of the same tuning adds nothing
    for (let i = 0; i < 5; i++) { give(block(100, 0.25)); come(); play(ring, frames(100)); }
    left.push(ring.n / RATE);
  }
  assert.deepEqual([left, ring.underruns, ring.dropped], [[0.6, 0.6, 0.6, 0.6], 0, 0]);
  // one that fills anyway is left alone: it does not play before the sound is there
  const fresh = new (player(window.WaveglassCushion, RATE, DEPTH))();
  push(fresh, 'fill');
  assert.equal(fresh.n, 0);
});
test('five retunes in a row leave whole what the listener chose to keep in hand, on both engines', async () => {
  let node;
  const Made = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = class extends Made { constructor(...a) { super(...a); node = this; } };
  for (const [name, depth] of Object.entries(window.WaveglassDelays)) for (const worklet of [true, false]) {
    const { give, player: p, ctx } = await fed({ worklet }, null, { depth });
    const ring = worklet && new (player(window.WaveglassCushion, RATE, window.WaveglassDelays.auto))();
    const come = () => { if (worklet) for (const [m] of node.port.got.splice(0)) push(ring, m); };
    const passes = (ms) => { come(); if (worklet) play(ring, (RATE * ms) / 1000); ctx.currentTime += ms / 1000; };
    const lost = () => (worklet ? [ring.underruns, ring.dropped] : [p.stats.underruns, p.stats.dropped]);
    p.heard('0');
    give(block(depth.least * 1000)); // the buffers begin that much later, so both have it in hand once it plays
    if (!worklet) ctx.currentTime = depth.least;
    passes(20);
    give(block(20));
    for (const key of ['1', '2', '3', '4', '5']) {
      p.tuned(key);
      passes(130); // the radio settles: nothing comes
      p.heard(key);
      give(block(20));
      come();
      const left = worklet ? ring.n / RATE : p.stats.buffered;
      assert.ok(Math.abs(left - depth.least - 0.02) < 1e-6, `${name}, ${p.stats.engine}, retune ${key}: ${left} s in hand`);
      passes(20);
    }
    assert.deepEqual(lost(), [0, 0], `${name}, ${p.stats.engine}`);
    await p.stop();
  }
  globalThis.AudioWorkletNode = Made;
});
test('without one, blocks are scheduled one behind the other, the first behind the cushion though the clock has not started', async () => {
  const said = [];
  const { give, player: p, ctx } = await fed({}, (s) => said.push(s.buffered), { depth: DEPTH });
  assert.equal(p.stats.engine, 'buffers');
  const x = new Float32Array(960);
  for (let i = 0; i < 480; i++) { x[2 * i] = 0.25; x[2 * i + 1] = -0.25; }
  give(x);
  give(block(10));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a}, not ${b}`);
  near(ctx.buffers[0].at, 0.6);
  near(ctx.buffers[1].at, 0.61);
  assert.deepEqual([ctx.buffers[0].buffer.data[0][9], ctx.buffers[0].buffer.data[1][9]], [0.25, -0.25]);
  near(said.at(-1), 0.62);
  // it runs dry: one gap, and a deeper cushion
  ctx.currentTime = 5;
  give(block(10));
  assert.equal(p.stats.underruns, 1);
  near(ctx.buffers[2].at, 5.9);
  // far too much: dropped and counted
  for (let i = 0; i < 6; i++) give(block(100));
  assert.ok(p.stats.dropped > 0.05 && p.stats.dropped < 0.2, String(p.stats.dropped));
  // another station: silence over what is scheduled, sound again behind it
  const veil = ctx.buffers[0].to[0].to[0];
  p.tuned('a');
  p.tuned('b');
  assert.deepEqual(veil.did.map(([k]) => k), ['cancelScheduledValues', 'setTargetAtTime', 'setValueAtTime']);
  assert.ok(veil.did[2][2] > 6.4);
  // the first frame of another tuning: the next block has the whole cushion before it again
  p.heard('b');
  ctx.currentTime = 6.2;
  p.heard('c');
  near(p.stats.buffered, 0.9);
  give(block(10));
  near(ctx.buffers.at(-1).at, 7.1);
  ctx.currentTime = 9; // dry: the next block waits for the cushion by itself
  p.heard('d');
  near(p.stats.buffered, 0.91);
});
test('a browser that cannot run at 48 kHz schedules buffers too, and nobody need listen to the counters', async () => {
  const { give, player: p, ctx } = await fed({ rate: 44100, worklet: true }, null, { depth: DEPTH });
  assert.equal(p.stats.engine, 'buffers');
  give(block(10));
  for (let i = 0; i < 13; i++) give(block(100));
  assert.ok(ctx.buffers.length < 14 && p.stats.dropped > 0);
});

test('what an agent hears is of one station: a piece that was asked for before a retune fills nothing after it', async () => {
  const { capture } = window.WaveglassAudio;
  const N = 960; const level = (v) => new Float32Array(2 * N).fill(v);
  const bytes = (v) => { const b = new Uint8Array(4 * N); const d = new DataView(b.buffer); for (let i = 0; i < 2 * N; i++) d.setInt16(2 * i, v * 32768, true); return b; };
  let take; let untapped = 0; const asked = [];
  const now = () => Math.round((performance.timeOrigin + performance.now()) * 1000);
  const head = (run, first) => ({ run, first, count: N, at: now() });
  const again = (piece) => new Promise((yes) => { asked.push([piece, yes]); });
  const player = { again, newest: () => null, raw(fn) { take = fn; return () => { untapped += 1; }; } };
  const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const heard = capture(0.4, { player, changed: () => false });
  take(level(0.75), head(5, 0)); await nap(60); take(level(0.75), head(5, 2 * N)); // one block is lost
  for (let k = 3; !asked.length; k++) { await nap(20); take(level(0.75), head(5, k * N)); if (k === 4) await nap(520); } // and asked for
  await nap(30);
  take(level(0.125), head(6, 0)); // the radio is at another station
  asked[0][1]([{ head: { ...head(5, N) }, samples: bytes(0.75) }]); // and the piece of the old one comes
  await nap(10);
  for (let k = 1; k < 20; k++) { await nap(20); take(level(0.125), head(6, k * N)); }
  await nap(30);
  for (const [p, yes] of asked.slice(1)) yes([{ head: { run: p.run, count: 0, first: 20 * N, at: now() }, samples: new Uint8Array(0) }]);
  const { samples, gaps, known } = await heard;
  assert.deepEqual([samples.length, Math.max(...samples), Math.min(...samples), gaps, known, untapped], [2 * 20 * N, 0.125, 0.125, [], true, 1]);
  const other = capture(0.02, { player, changed: () => true });
  take(level(0.5)); // a radio without numbers
  await assert.rejects(other, /tuned or changed while it was heard/);
  // no player: the source itself, and one that fails is an error
  const source = Object.assign(async (push) => { push(level(0.25)); }, {});
  assert.deepEqual((await capture(0.02, { source, changed: () => false })).known, false);
  await assert.rejects(capture(0.02, { source: async () => { throw new Error('gone'); }, changed: () => false }), /gone/);
});
test('an agent that hears nothing is told so, and one that hears too little gets what there is', async () => {
  const { capture } = window.WaveglassAudio;
  let take;
  const player = { again: null, newest: () => null, raw(fn) { take = fn; return () => {}; } };
  mock.timers.enable({ apis: ['setTimeout'] });
  const none = capture(1, { player, changed: () => false });
  const told = assert.rejects(none, /^Error: no audio arrived$/);
  mock.timers.tick(16000);
  await told;
  const little = capture(1, { player, changed: () => false });
  take(new Float32Array(960).fill(0.5));
  mock.timers.tick(16000);
  const { samples, known } = await little;
  assert.deepEqual([samples.length, known], [960, false]);
  // the sound of a server, by its address; and where the station is another one at the end, nothing of it is given out
  globalThis.fetch = async () => served([new Uint8Array(3840).fill(1)]);
  assert.equal((await capture(0.02, { source: '/api/audio', changed: () => false })).samples.length, 1920);
  // in doubt whether it is one life of the radio nothing is said of what is missing
  const doubted = capture(0.04, { player, changed: () => false });
  const at = (ms) => ({ run: 3, count: 960, at: (1e9 + ms) * 1000 });
  take(new Float32Array(1920).fill(0.5), { ...at(20), first: 0 });
  take(new Float32Array(1920).fill(0.5), { ...at(500), first: 960 });
  assert.equal((await doubted).known, false);
  const lacks = capture(0.06, { player, changed: () => false });
  take(new Float32Array(1920).fill(0.5), { ...at(20), first: 0 });
  take(new Float32Array(1920).fill(0.5), { ...at(60), first: 1920 });
  assert.deepEqual((await lacks).gaps, [{ at: 960, frames: 960, about: false }]);
  // a listener who leaves is no failure of the source
  const left = capture(0.02, { source: async (push, signal) => { push(new Float32Array(1920)); await new Promise((_, no) => { signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))); }); }, changed: () => false });
  await left;
  mock.timers.reset();
});

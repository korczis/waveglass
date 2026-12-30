// The player (src/audio.js) with an AudioContext made up here: the ring of its AudioWorklet, run from the
// very text the page hands over, the buffers it schedules where there is no AudioWorklet, and the stream
// it reads. What they compute answers the cases of proofs/Waveglass/Player.lean and Blocks.lean.
// With real sound: test/e2e.cjs. Run: node --test test/audio.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInThisContext } from 'node:vm';
import '../src/cushion.js';
import '../src/hush.js';
import '../src/whole.js';
import { guards } from './guards.mjs';
import { inPlace } from './in-place.mjs';
import { joined, NUMBERED, raw } from './numbered.mjs';

globalThis.window = globalThis;
await import('../src/audio.js');
const { RATE, createPlayer, readSource, againAt, int16ToFloat } = window.WaveglassAudio;
const turn = () => new Promise((r) => { setImmediate(r); });

/** An AudioContext whose clock the test turns, and all that was asked of it. */
const asked = { contexts: [], modules: [], revoked: [] };
let can = {};
class Node_ {
  constructor(ctx, kind) { Object.assign(this, { ctx, kind, to: [], did: [], fftSize: 0 });
    this.gain = Object.fromEntries(['setTargetAtTime', 'setValueAtTime', 'cancelScheduledValues'].map((k) => [k, (...a) => this.did.push([k, ...a])])); }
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
  createBufferSource() { const s = new Node_(this, 'source'); s.start = (at) => { s.at = at; this.buffers.push(s); }; return s; }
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
async function fed(how, onStats) {
  can = how;
  const feed = {};
  const player = await createPlayer((push, signal) => new Promise((yes, no) => {
    feed.give = push;
    feed.end = (e) => (e ? no(e) : yes());
    signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }), onStats);
  return { ...feed, player, ctx: asked.contexts.at(-1) };
}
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
  assert.equal(made[1].hand.target(), window.WaveglassCushion(RATE).target());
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
  const p = new (player(window.WaveglassCushion, RATE))();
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
  const p = new (player(window.WaveglassCushion, RATE))();
  push(p, block(600, 1));
  push(p, 'wipe');
  assert.equal(p.n, 0.6 * RATE);
  assert.deepEqual([p.l[0], p.r[120], p.l[240], p.r[p.n - 1]], [1, 0.5, 0, 0]);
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
const served = (pieces, more = {}) => { let i = 0; return { ok: true, body: { getReader: () => ({ read: async () => ({ value: pieces[i], done: i++ >= pieces.length }) }) }, ...more }; };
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
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  await assert.rejects(againAt('/api/audio')(piece), /^Error: \/api\/audio\/again: HTTP 503$/);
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
  end();
  await turn();
  assert.deepEqual([said.at(-1).running, said.at(-1).error], [false, undefined]);
  await p.stop();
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
  const ring = new (player(window.WaveglassCushion, RATE))();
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
  const fresh = new (player(window.WaveglassCushion, RATE))();
  push(fresh, 'fill');
  assert.equal(fresh.n, 0);
});
test('without one, blocks are scheduled one behind the other, the first behind the cushion though the clock has not started', async () => {
  const said = [];
  const { give, player: p, ctx } = await fed({}, (s) => said.push(s.buffered));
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
  const veil = ctx.buffers[0].to[0];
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
  const { give, player: p, ctx } = await fed({ rate: 44100, worklet: true });
  assert.equal(p.stats.engine, 'buffers');
  give(block(10));
  for (let i = 0; i < 13; i++) give(block(100));
  assert.ok(ctx.buffers.length < 14 && p.stats.dropped > 0);
});

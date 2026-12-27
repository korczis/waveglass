// algoglyph's DSP in the page (src/dsp.js): the real wasm, its receivers against its transmitters, and the
// Worker's program run here from the very text the page starts it with. How it cuts a stream and when it
// gives one up answers the cases of proofs/Waveglass/Blocks.lean. In a real browser: test/e2e.cjs.
// Run: node --test test/dsp.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { guards } from './guards.mjs';
import { inPlace } from './in-place.mjs';
import { load } from './load.mjs';
import { how } from './receivers.mjs';

globalThis.window = globalThis;
const wasm = readFileSync(new URL('../src/wasm/agdsp.wasm', import.meta.url));
globalThis.document = { getElementById: (id) => id === 'agdsp-wasm' && { textContent: `\n${wasm.toString('base64')}\n` } };
await import('../src/dsp.js');
const Dsp = window.WaveglassDsp;
const x = await Dsp.load();
const RATE = 400000;
afterEach(() => mock.restoreAll());

/** The tone of one channel of interleaved sound at 48 kHz, by its zero crossings after `skip` samples. */
function tone(frames, channel = 0, skip = 4800) {
  let n = 0; let first = 0; let last = 0; let was = 0;
  for (let i = skip; i < frames.length / 2; i++) {
    const v = frames[2 * i + channel];
    if (was < 0 && v >= 0) { if (!n) first = i; last = i; n += 1; }
    if (v) was = v;
  }
  return ((n - 1) * 48000) / (last - first);
}
const joined = (blocks) => Float32Array.from(blocks.flatMap((b) => [...b]));

test('the module is compiled from the page once, and another ABI is refused', async () => {
  assert.equal(await Dsp.module(), await Dsp.module());
  assert.equal(await Dsp.load(), x);
  assert.equal(x.ag_dsp_abi(), Dsp.ABI);
  mock.method(WebAssembly, 'instantiate', async () => ({ exports: { ag_dsp_abi: () => 7 } }));
  load('src/dsp.js');
  await assert.rejects(window.WaveglassDsp.load('a module'), /agdsp ABI 7, expected 1/);
  window.WaveglassDsp = Dsp;
});
test('each receiver hears what the transmitter of its mode sends', () => {
  for (const [mode, width, deviation, hz] of [['wfm', 220000, 40000, 880], ['nfm', 12000, 2500, 1000], ['am', 10000, 0.6, 700]]) {
    const tx = Dsp.transmitter(x, mode, RATE, 20000, -20, hz, deviation);
    const rx = Dsp.receiver(x, how(mode, { width }), RATE, 20000);
    const out = joined(Array.from({ length: 4 }, () => rx.frames(tx.make(40000))));
    assert.equal(out.length, 2 * 4 * 4800, mode);
    assert.ok(Math.abs(tone(out) - hz) < 3, `${mode}: ${tone(out)} Hz`);
    assert.equal(out[9000], out[9001], 'one sound on both sides');
    assert.ok(Math.abs(rx.level + 20) < 3, `${mode}: ${rx.level} dBFS`);
    tx.free();
    rx.free();
    rx.free(); // once is enough, twice does no harm
    assert.equal(rx.h, 0);
  }
  assert.throws(() => Dsp.receiver(x, { block: 'waveglass.block.receiver.lsb', values: { width: 3000 } }, RATE, 0), /this receiver gives nothing to hear/);
  assert.throws(() => Dsp.spectrum(x, 1000, 100), /a spectrum of 1000 samples refused/);
});
/** Speech of 1 kHz `off` Hz beside the dial, over noise; no carrier where `on` is false. */
function speech({ am = false, off = 0, sub = 0, on = true, seconds = 1.2 }) {
  let seed = 1;
  const even = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed + 0.5) / 2 ** 32; };
  const noise = () => 0.02 * Math.sqrt(-2 * Math.log(even())) * Math.cos(2 * Math.PI * even());
  const iq = new Float32Array(2 * RATE * seconds);
  let phase = 0;
  for (let i = 0; i < iq.length / 2; i++) {
    const m = 0.6 * Math.sin((2 * Math.PI * 1000 * i) / RATE) + (sub ? 0.15 * Math.sin((2 * Math.PI * sub * i) / RATE) : 0);
    phase += (2 * Math.PI * (off + (am ? 0 : 2500 * m))) / RATE;
    const level = on ? 0.2 * (am ? 1 + m : 1) : 0;
    iq[2 * i] = level * Math.cos(phase) + noise();
    iq[2 * i + 1] = level * Math.sin(phase) + noise();
  }
  return iq;
}
/** The end of what is heard, clipped as the player clips it: how loud, and the share of it that is 1 kHz. */
function heard(mode, parameters, iq) {
  const rx = Dsp.receiver(x, how(mode, parameters), RATE, 0);
  const all = rx.frames(iq);
  const y = Array.from({ length: 14400 }, (_, i) => Math.max(-1, Math.min(1, all[all.length - 28800 + 2 * i])));
  let c = 0; let s = 0; let power = 0;
  y.forEach((v, i) => { const w = (2 * Math.PI * 1000 * i) / 48000; c += v * Math.cos(w); s += v * Math.sin(w); power += v * v; });
  const said = { rms: Math.sqrt(power / y.length), clean: (2 * (c * c + s * s)) / y.length / Math.max(power, 1e-30), ...rx.carrier() };
  rx.free();
  return said;
}
test('speech off the dial is followed and heard clean, and without the AFC it is clipped', () => {
  for (const off of [-4500, -1500, 0, 1500, 4500]) for (const mode of ['nfm', 'am']) {
    const h = heard(mode, { deviation: 2500, afc: 4000 }, speech({ am: mode === 'am', off }));
    assert.ok(h.clean > 0.9 && Math.abs(h.offset - off) < 100, `${mode} ${off}: ${JSON.stringify(h)}`);
  }
  const h = heard('nfm', { deviation: 2500, afc: 0 }, speech({ off: 4500 }));
  assert.ok(h.clean < 0.3, JSON.stringify(h));
  assert.deepEqual([h.offset, h.open, h.tone], [null, null, null]);
});
test('an empty channel is silent with a squelch, speech opens it, and the AFC alone mutes nothing', () => {
  for (const [mode, squelch] of [['nfm', 6], ['am', 4]]) {
    const am = mode === 'am';
    const none = heard(mode, { noise_squelch: squelch }, speech({ am, on: false }));
    assert.ok(none.rms < 1e-3 && none.open === false && none.offset === null, `${mode}: ${JSON.stringify(none)}`);
    const some = heard(mode, { noise_squelch: squelch }, speech({ am }));
    assert.ok(some.clean > 0.9 && some.open === true, `${mode}: ${JSON.stringify(some)}`);
    const hiss = heard(mode, { afc: 2500 }, speech({ am, on: false }));
    assert.ok(hiss.rms > 0.05 && hiss.open === null, `${mode}: ${JSON.stringify(hiss)}`);
  }
});
test('a CTCSS tone is named where it is asked for, and what the kernels refuse is said', () => {
  assert.equal(heard('nfm', { ctcss: true }, speech({ sub: 88.5, off: 800 })).tone, 88.5);
  assert.equal(heard('nfm', { ctcss: true }, speech({})).tone, null);
  assert.throws(() => Dsp.receiver(x, how('am', { afc: 9000 }), RATE, 0), /refused a squelch of 0 dB with 9000 Hz of AFC/);
  const wfm = Dsp.receiver(x, how('wfm'), RATE, 0);
  assert.deepEqual(wfm.carrier(), {});
  wfm.free();
});
test('a sideband is heard on its own side of the dial and the other is not, also in another width', () => {
  // a carrier so many Hz from the dial, which stands 20 kHz from the centre: whole turns in a block
  const carrier = (hz) => { const w = (2 * Math.PI * (20000 + hz)) / RATE; return Float32Array.from({ length: 80000 }, (_, i) => 0.1 * (i % 2 ? Math.sin : Math.cos)(w * (i >> 1))); };
  for (const [mode, side] of [['usb', 1], ['lsb', -1]]) {
    const hear = (hz, width) => {
      const rx = Dsp.receiver(x, how(mode), RATE, 20000);
      assert.equal(rx.width, 2800, 'as its profile says');
      rx.setWidth(width);
      const out = joined(Array.from({ length: 4 }, () => rx.frames(carrier(hz))));
      const said = [tone(out), rx.level, rx.width, rx.rds(), rx.pilot, out.length];
      rx.free();
      return said;
    };
    const [hz, level, ...rest] = hear(side * 1000, 2000);
    assert.ok(Math.abs(hz - 1000) < 3, `${mode}: ${hz} Hz`);
    assert.deepEqual(rest, [2000, null, null, 2 * 4 * 4800]);
    assert.ok(level > hear(side * -1000, 2000)[1] + 30, `${mode}: the other side`);
    assert.ok(hear(side * 3500, 4000)[1] > hear(side * 3500, 2000)[1] + 30, `${mode}: past a narrow channel`);
  }
});
test('a receiver algoglyph refuses is said by its name, and nothing of it stays', () => {
  const freed = mock.fn(x.ag_dsp_free);
  const counted = { ...x, ag_dsp_free: freed };
  const live = (row, width) => Dsp.receiver(counted, { block: `waveglass.block.algoglyph.${row}`, values: { width } }, RATE, 0);
  assert.throws(() => live('none', 2800), /^Error: the none receiver refused \(-?\d+\)$/);
  assert.throws(() => live('usb', 9000), /^Error: the receiver refused a width of 9000 Hz$/);
  assert.equal(freed.mock.callCount(), 2);
});
test('stereo keeps left and right apart, RDS says who sends, and a width is changed on the way', () => {
  const tx = Dsp.transmitter(x, 'wfm', RATE, 0, -20, 880, 40000).setStereo(0).setRds(0xc0de, 10, 'SIM FM 3', 'RDS by algoglyph').setNoise(-90, 5);
  const rx = Dsp.receiver(x, how('wfm'), RATE, 0);
  assert.equal(rx.rds().blocks, 0, 'nothing heard yet');
  rx.setStereo(true);
  rx.setBlend(false);
  let out; let rds;
  for (let i = 0; i < 25; i++) { out = rx.frames(tx.make(40000)); rds = rx.rds() || rds; }
  const loud = (c) => out.reduce((a, v, i) => a + (i % 2 === c ? v * v : 0), 0);
  assert.ok(loud(0) > 100 * loud(1), 'the right is silent');
  assert.equal(rds.pi.toUpperCase(), 'C0DE');
  assert.equal(rds.ps, 'SIM FM 3');
  assert.ok(rx.pilot > 0 && rx.snr > 20 && rx.cutoff > 1000 && rx.separation > 0.9, JSON.stringify([rx.pilot, rx.snr, rx.cutoff, rx.separation]));
  rx.setWidth(150000);
  assert.equal(rx.width, 150000);
  assert.throws(() => rx.setWidth(-1), /the receiver refused a width of -1 Hz/);
  assert.equal(rx.width, 150000);
  const am = Dsp.receiver(x, how('am'), RATE, 0);
  am.setStereo(true);
  assert.deepEqual([am.stereo, am.rds(), am.pilot], [false, null, null], 'only WFM has two sides and names');
});
test('the spectrum takes whole blocks of a radio\'s samples and finds the carrier', () => {
  const s = Dsp.spectrum(x, 1024, 1024);
  const iq = new Int8Array(2 * 1024 * 3 + 100);
  for (let i = 0; i < iq.length / 2; i++) { iq[2 * i] = 60 * Math.cos((2 * Math.PI * i) / 8) + (i % 3); iq[2 * i + 1] = 60 * Math.sin((2 * Math.PI * i) / 8); }
  assert.equal(s.feed(iq.subarray(0, 2046)), 0, 'less than one is none');
  assert.equal(s.feed(iq), 3);
  const { db, averages, floor, peaks } = s.take(100e6, 8e6);
  assert.deepEqual([db.length, averages], [1024, 3]);
  assert.ok(Math.abs(peaks[0].hz - 101e6) < 8e6 / 1024, `${peaks[0].hz}`);
  assert.equal(peaks[0].db, Math.max(...db));
  assert.ok(floor < peaks[0].db - 20);
});

// ---- the Worker ------------------------------------------------------------------------------------
/** The page's Worker, run here: its program where it stands in the file, what it says, and its clock. */
function worker() {
  let program;
  const Kept = [globalThis.Blob, URL.createObjectURL, globalThis.Worker];
  globalThis.Blob = class { constructor(parts) { program = parts.join(''); } };
  URL.createObjectURL = () => 'blob:program';
  let started;
  globalThis.Worker = class { constructor(url) { started = url; } };
  Dsp.air();
  [globalThis.Blob, URL.createObjectURL, globalThis.Worker] = Kept;
  assert.equal(started, 'blob:program');
  const [, factory, air] = /^'use strict';\((function factory[\s\S]*)\)\(self\);\((function air[\s\S]*)\)\(self\);$/.exec(program);
  const said = [];
  const self = { postMessage: (m, give) => said.push(give ? { ...m, perf: { ...m.perf } } : m) };
  inPlace('src/dsp.js', factory)(self);
  inPlace('src/dsp.js', air)(self);
  const later = [];
  mock.method(globalThis, 'setTimeout', (fn, ms) => { later.push([fn, ms]); });
  return { said, later, tell: (data) => self.onmessage({ data }), next: () => { const [fn, ms] = later.shift(); fn(); return ms; } };
}
const NFM = { how: how('nfm'), rate: RATE, listen: 1 };
const module = await Dsp.module();
const noise = { mode: 'nfm', offset: 0, level: -300, tone: 0, deviation: 0, noise: -80, seed: 11 };
const fm3 = { mode: 'wfm', offset: 0, level: -20, tone: 880, deviation: 40000, stereo: true, right: 0, rds: { pi: 0xc0de, pty: 10, ps: 'SIM FM 3', rt: 'hello' } };

test('the demo\'s air: its stations are sent, received and paced ahead of the clock', async () => {
  const w = worker();
  let now = 5000;
  mock.method(performance, 'now', () => now);
  const plan = { txKey: '1', how: how('wfm'), rate: RATE, block: 40000, lead: 0.3, listen: 99.1e6, txs: [noise, fm3] };
  await w.tell({ module, plan });
  const waits = [];
  for (let i = 0; i < 24; i++) waits.push(Math.round(w.next()));
  assert.deepEqual(waits.slice(0, 6), [0, 0, 0, 100, 200, 300], 'three blocks at once, then one behind the other');
  const last = w.said.at(-1);
  assert.deepEqual([last.quality.listen, last.quality.rds.ps, last.frames.length], [99.1e6, 'SIM FM 3', 9600]);
  assert.ok(last.quality.separation > 0.9, JSON.stringify(last.quality));
  now += 10000;
  assert.equal(Math.round(w.next()), 2100 + 100, 'planned before the clock moved');
  assert.equal(w.later[0][1], 0, 'and one behind the clock does not wait');
  // another width keeps the receiver, another mode does not, and mono has no separation
  await w.tell({ plan: { ...plan, how: how('wfm', { width: 150000, stereo: false }) } });
  w.next();
  assert.equal(w.said.at(-1).quality.separation, 0);
  assert.ok(w.said.at(-1).quality.rds, 'the names heard are kept');
  await w.tell({ plan: { ...plan, txKey: '2', how: how('nfm'), txs: [noise] } });
  w.next();
  assert.equal(w.said.at(-1).quality.rds, null);
  // a second of the clock: what the receiver costs is said by then
  assert.ok(w.said.every((m) => m.perf.load >= 0 && m.perf.bps === 0));
  await w.tell({ plan: { ...plan, how: { block: 'waveglass.block.receiver.lsb', values: {} } } });
  w.next();
  assert.deepEqual(w.said.at(-1), { error: 'this receiver gives nothing to hear' });
  assert.equal(w.later.length, 0, 'it ends there');
});
test('a module of another ABI is said, and a message without one starts nothing', async () => {
  const w = worker();
  await w.tell({ plan: { ...NFM, feed: true } });
  assert.deepEqual([w.said.length, w.later.length], [0, 0]);
  mock.method(WebAssembly, 'instantiate', async () => { throw 'no memory'; }); // eslint-disable-line no-throw-literal
  await w.tell({ module, plan: { ...NFM, feed: true } });
  assert.deepEqual(w.said, [{ error: 'no memory' }]);
});
test('the page\'s radio: blocks from before the module was there are received in their order', async () => {
  const tx = Dsp.transmitter(x, 'nfm', RATE, 20000, -6, 1000, 2500);
  const eight = () => Int8Array.from(tx.make(40000), (v) => Math.round(v * 127));
  const w = worker();
  await w.tell({ iq: eight() });
  await w.tell({ iq: eight() });
  assert.equal(w.said.length, 0);
  await w.tell({ module, plan: { ...NFM, feed: true, offset: 20000 } });
  assert.equal(w.said.length, 2);
  for (let i = 0; i < 2; i++) await w.tell({ iq: eight() });
  assert.ok(Math.abs(tone(joined(w.said.map((m) => m.frames))) - 1000) < 3);
});

/** The server's stream: `tries`, each what it answers a fetch with: pieces of bytes, or an error. */
async function net(tries, plan) {
  const w = worker();
  const asked = [];
  mock.method(globalThis, 'fetch', async (url) => {
    asked.push(url);
    const now = tries.shift();
    if (!Array.isArray(now)) { if (now instanceof Error) throw now; return now; }
    const pieces = now.slice();
    return { ok: true, body: { getReader: () => ({ read: async () => ({ value: pieces[0], done: !pieces.length, ...(pieces.shift() && {}) }) }) } };
  });
  globalThis.setTimeout.mock.mockImplementation((fn, ms) => { w.later.push(ms); setImmediate(fn); });
  await w.tell({ module, plan: { ...NFM, url: '/api/iq', block: 4000, retryMs: 5, ...plan } });
  while (!w.said.some((m) => m.error)) await new Promise((r) => { setImmediate(r); });
  return { ...w, asked };
}
const channel = (() => {
  const tx = Dsp.transmitter(x, 'nfm', RATE, 0, -6, 1000, 2500);
  return new Uint8Array(Int16Array.from(tx.make(40000), (v) => Math.round(v * 32767)).buffer);
})();
test('however the network cuts the server\'s channel, its blocks are the same, as proven', async () => {
  const cases = guards('Blocks', 'counts').filter(([[size]]) => size === 16000);
  assert.ok(cases.length > 3);
  for (const [[, , lengths], counts, line] of cases) {
    let at = 0;
    const pieces = lengths.map((n) => channel.slice(at, at += n));
    const { said } = await net([pieces], { retries: 0 });
    const blocks = said.filter((m) => m.frames).map((m) => m.frames);
    assert.equal(blocks.length, counts.reduce((a, b) => a + b, 0), line);
    const one = Dsp.receiver(x, how('nfm'), RATE, 0);
    const whole = [];
    for (let i = 0; i < blocks.length; i++) whole.push(one.frames(new Int16Array(channel.slice(i * 16000, (i + 1) * 16000).buffer)));
    assert.deepEqual(joined(blocks), joined(whole), line);
  }
});
test('a stream that ends is opened again, and given up after so many empty ones in a row, as proven', async () => {
  for (const [[retries, , brought], tries, line] of guards('Blocks', 'tries')) {
    const { asked, said } = await net(brought.map((b) => (b ? [channel.slice(0, 16000)] : new Error('gone'))), { retries });
    assert.equal(asked.length, tries, line);
    const notes = said.filter((m) => m.note);
    assert.equal(notes.length, tries - 1, 'each other try is said');
    if (notes.length) assert.equal(notes.at(-1).perf.reconnects, notes.length);
    assert.equal(said.at(-1).error, 'gone');
  }
});
test('what the server said is said, three tries more a second apart unless the plan says otherwise, and the bytes of a second counted', async () => {
  let now = 0;
  mock.method(performance, 'now', () => { now += 300; return now; });
  const refused = { ok: false, status: 503 };
  const { said, later } = await net([Array(6).fill(channel.slice(0, 16000)), refused, refused, refused, refused], { retries: undefined, retryMs: undefined });
  assert.equal(said.at(-1).error, '/api/iq: HTTP 503');
  assert.deepEqual(said.filter((m) => m.note).map((m) => m.note), ['reconnecting: the server ended the IQ stream', ...Array(3).fill('reconnecting: /api/iq: HTTP 503')]);
  assert.deepEqual(later, [1000, 1000, 1000, 1000]);
  assert.ok(said.some((m) => m.perf && m.perf.bps > 10000), JSON.stringify(said.map((m) => m.perf)));
  const odd = await net([{ ok: true, body: { getReader() { throw null; } } }, new Error('gone')], { retries: 1 }); // eslint-disable-line no-throw-literal
  assert.equal(odd.said[0].note, 'reconnecting: null');
});

// ---- the page's side of it --------------------------------------------------------------------------
/** The source `receive` makes, with a Worker of the test's. */
function source(plan, ...on) {
  const made = [];
  const kept = Dsp.air;
  Dsp.air = () => { const w = { got: [], ended: 0, postMessage: (m) => w.got.push(m), terminate: () => { w.ended += 1; } }; made.push(w); return w; };
  const stop = new AbortController();
  const heard = [];
  let poll; let every;
  mock.method(globalThis, 'setInterval', (fn, ms) => { poll = fn; every = ms; return 77; });
  const cleared = mock.method(globalThis, 'clearInterval', () => {});
  const done = Dsp.receive(plan, ...on)((f) => heard.push(f), stop.signal);
  done.catch(() => {});
  Dsp.air = kept;
  return { w: made[0], stop, heard, done, cleared, poll: () => poll(), every: () => every };
}
test('a source hands its Worker the module and the plan, again when it changes, and its sound to the player', async () => {
  let plan = { feed: true, listen: 1 };
  const blocks = []; const notes = []; const workers = [];
  const s = source(() => plan, (...a) => blocks.push(a), (...a) => notes.push(a), (w) => workers.push(w));
  await Dsp.module();
  assert.deepEqual(s.w.got, [{ module, plan: { feed: true, listen: 1 } }]);
  s.poll();
  assert.equal(s.w.got.length, 1, 'the same plan is not sent twice');
  plan = { feed: true, listen: 2 };
  s.poll();
  assert.deepEqual(s.w.got[1], { plan });
  s.w.onmessage({ data: { frames: 'sound', quality: 'q', perf: 'p' } });
  s.w.onmessage({ data: { note: 'reconnecting', perf: 'p' } });
  assert.deepEqual([s.heard, blocks, notes], [['sound'], [['q', 'p']], [['reconnecting', 'p']]]);
  s.stop.abort();
  await s.done;
  assert.deepEqual([workers, s.w.ended, s.cleared.mock.calls[0].arguments], [[s.w, null], 1, [77]]);
});
test('a source ends with its Worker\'s failure, whichever way it is said, and at once when it was stopped before', async () => {
  const quiet = source(() => ({}), () => {});
  quiet.w.onmessage({ data: { note: 'nobody asked' } });
  quiet.w.onmessage({ data: { error: 'no receiver for ssb' } });
  await assert.rejects(quiet.done, /^Error: no receiver for ssb$/);
  for (const [message, said] of [['out of memory', /^Error: out of memory$/], ['', /^Error: the DSP worker failed$/]]) {
    const s = source(() => ({}), () => {});
    s.w.onerror({ message });
    await assert.rejects(s.done, said);
    assert.equal(s.w.ended, 1);
  }
  const worker_ = { terminate() { this.ended = true; } };
  mock.method(Dsp, 'air', () => worker_);
  await Dsp.receive(() => assert.fail('no plan is made'))(null, AbortSignal.abort());
  assert.equal(worker_.ended, true);
});

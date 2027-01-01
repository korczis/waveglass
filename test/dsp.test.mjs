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
import { cases } from './lean-cases.mjs';
import { joined as together, NUMBERED, raw } from './numbered.mjs';
import { how, kinds, registry } from './receivers.mjs';
import { sent } from './symbols-air.mjs';

globalThis.window = globalThis;
const wasm = readFileSync(new URL('../src/wasm/agdsp.wasm', import.meta.url));
globalThis.document = { getElementById: (id) => id === 'agdsp-wasm' && { textContent: `\n${wasm.toString('base64')}\n` } };
await import('../src/floor.js');
await import('../src/whole.js');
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
  assert.throws(() => Dsp.spectrum(x, 1000), /a spectrum of 1000 samples refused/);
  assert.throws(() => Dsp.receiver(x, how('nfm'), 1234, 0), /fm-voice refused$/, 'a rate it cannot take');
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
  assert.throws(() => Dsp.receiver(counted, how('qpsk', { 'symbol-rate': 10 }), RATE, 0), /^Error: the qpsk receiver refused symbol-rate 10$/);
  assert.equal(freed.mock.callCount(), 3);
});

// ---- a receiver of symbols ---------------------------------------------------------------------------
const DRAWN = kinds.list.filter((p) => kinds.draws(p.id));
/** What a receiver says after `iq`, in blocks as the Worker gives them, and that none of it is sound. */
function points(rx, iq) {
  for (let i = 0; i < iq.length; i += 80000) assert.equal(rx.frames(iq.subarray(i, i + 80000)), null, 'points are no sound');
  return rx.symbols();
}
test('the newest points are kept, however the stream was cut, as proven', () => {
  for (const [most, was, block, is] of cases('Symbols', 'window')) assert.deepEqual(Dsp.newest(was, Float32Array.from(block), most), is);
});
test('every modulation of symbols is locked to and its points stand on its own table', () => {
  assert.equal(DRAWN.length, 15);
  for (const { aliases: [row], table } of DRAWN) {
    // the wider loop finds the densest tables within the second and a half
    const rx = Dsp.receiver(x, how(row, { 'carrier-loop': 30 }), RATE, 20000);
    const { bandwidth, symbols: s } = points(rx, sent({ row, table, rate: RATE, seconds: 1.6, off: 20020 }));
    const said = `${row}: ${JSON.stringify({ ...s, points: s.points.length })}`;
    assert.ok(s.locked && s.evm < 0.05 && Math.abs(s.rate - 4800) < 5 && Math.abs(s.carrier - 20) < 3, said);
    assert.deepEqual([bandwidth, s.points.length], [6480, 2 * Dsp.MOST], said);
    const far = (i, q) => Math.min(...table.map(([a, b]) => Math.hypot(i - a / 1000, q - b / 1000)));
    let worst = 0;
    for (let k = 0; k < s.points.length; k += 2) worst = Math.max(worst, far(s.points[k], s.points[k + 1]));
    assert.ok(worst < 0.12, `${said}: ${worst} from the nearest place`);
    assert.ok(Number.isFinite(rx.level), said);
    rx.free();
  }
});
test('the example of a TETRA carrier is a receiver of its own, and holds such a carrier 60 Hz off the dial', async () => {
  const all = await registry();
  const tetra = await all.install(readFileSync(new URL('../docs/examples/profiles/tetra-carrier.rhai', import.meta.url), 'utf8'));
  const mine = globalThis.WaveglassProfiles.of(all.registry.profiles);
  assert.deepEqual([mine.draws(tetra.id), mine.hears(tetra.id), mine.wide({ mode: tetra.id }), tetra.table], [true, false, 24300, kinds.get('dqpsk-pi4').table]);
  const rx = Dsp.receiver(x, mine.how({ mode: tetra.id }), RATE, 0);
  const { bandwidth, symbols: s } = points(rx, sent({ row: 'dqpsk-pi4', table: tetra.table, rate: RATE, seconds: 0.5, symbolRate: 18000, off: 60 }));
  rx.free();
  assert.ok(bandwidth === 24300 && s.locked && s.evm < 0.05 && Math.abs(s.rate - 18000) < 20 && Math.abs(s.carrier - 60) < 5, JSON.stringify({ ...s, points: 0 }));
  assert.throws(() => all.choose(undefined, { profile: tetra.id, parameters: { 'symbol-rate': 9600 } }, { rate: RATE, offset: 0 }), /symbol-rate/, 'its rate is the system\'s');
});
test('a receiver of symbols takes the sender\'s rate and roll-off, and does not lock to another rate or to noise', () => {
  const { table } = kinds.get('qpsk');
  const air = { row: 'qpsk', table, rate: RATE, seconds: 1, symbolRate: 9600, rolloff: 0.2 };
  const run = (parameters, iq) => { const rx = Dsp.receiver(x, how('qpsk', parameters), RATE, 0); const said = points(rx, iq); rx.free(); return said; };
  const right = run({ 'symbol-rate': 9600, rolloff: 20 }, sent(air));
  assert.ok(right.symbols.locked && right.bandwidth === 11520, JSON.stringify(right.symbols));
  assert.equal(run({ 'symbol-rate': 7000, rolloff: 20 }, sent(air)).symbols.locked, false);
  assert.equal(run({}, sent({ ...air, level: 0 })).symbols.locked, false);
  // a bare carrier holds the loops as well: one place has all the points, as the feature's record says
  const bare = run({}, Float32Array.from({ length: 2 * RATE }, (_, i) => (i % 2 ? 0 : 0.1) + 0.002 * Math.sin(i * i))).symbols;
  assert.ok(bare.locked && bare.points.every((v, i) => Math.abs(v - bare.points[i % 2]) < 0.05), JSON.stringify(bare.evm));
  const none = Dsp.receiver(x, how('qpsk'), RATE, 0);
  assert.deepEqual(none.symbols(), { bandwidth: 6480, symbols: { rate: 4800, locked: false, evm: 1, carrier: 0, points: [] } });
  none.status = () => ({ rate: 4800, locked: false, evm: NaN, carrier: NaN });
  assert.deepEqual([none.symbols().symbols.evm, none.symbols().symbols.carrier], [null, null], 'what is not known is no number');
  none.free();
  const usb = Dsp.receiver(x, how('usb'), RATE, 0);
  assert.deepEqual(usb.symbols(), {}, 'one that gives sound says nothing of points');
  usb.free();
});
test('locked is said only of points that hold: not of a receiver begun anew, nor long after samples are lost', () => {
  const { table } = kinds.get('qpsk');
  const air = sent({ row: 'qpsk', table, rate: RATE, seconds: 3.6 });
  const BLOCK = 20000; // the Worker's: 240 symbols, fewer than are shown
  let at = 0;
  const next = (rx, what) => {
    rx.frames(air.subarray(2 * at, 2 * (at + BLOCK)));
    at += BLOCK;
    const { symbols: s } = rx.symbols();
    // the lock and the error are one reading: four places hold under 34 %
    assert.ok(!s.locked || s.evm < 0.342, `${what}: locked at ${s.evm}`);
    return s;
  };
  for (const start of [0, 3371, 7919, 15013]) {
    for (const parameters of [{}, { 'carrier-loop': 25 }, { 'carrier-loop': 25, rolloff: 30 }, { 'symbol-rate': 7000 }, {}]) {
      at = start;
      const what = `${JSON.stringify(parameters)} from ${start}`;
      const rx = Dsp.receiver(x, how('qpsk', parameters), RATE, 0);
      assert.ok(!next(rx, what).locked, `${what}: locked after one block`);
      let s;
      for (let i = 0; i < 10; i++) s = next(rx, what);
      assert.equal(s.locked, !parameters['symbol-rate'], what);
      if (s.locked) for (const lost of [7, 41, 4037, BLOCK]) {
        at += lost;
        for (let i = 0; i < 10; i++) s = next(rx, `${what}, ${lost} lost`);
        assert.ok(s.locked, `${what}: ${lost} lost, and it finds the symbols again`);
      }
      rx.free();
    }
  }
});

test('a receiver can say locked at a wrong symbol rate, which is why the page says so beside it', () => {
  // two places at another rate, four at twice the sender's
  for (const [row, symbolRate, told] of [['bpsk', 4800, 7000], ['qpsk', 2400, 4800]]) {
    const air = sent({ row, table: kinds.get(row).table, rate: RATE, seconds: 2.5, symbolRate });
    const rx = Dsp.receiver(x, how(row, { 'symbol-rate': told }), RATE, 0);
    let held = 0;
    for (let k = 0; k < air.length; k += 40000) { rx.frames(air.subarray(k, k + 40000)); held += rx.symbols().symbols.locked; }
    assert.ok(held > 10, `${row} at ${told} for ${symbolRate}: ${held}`);
    rx.free();
  }
});

/** The exports of native/symbols.rs as the page calls them, over the sender of the tests. */
function stations(real) {
  const open = new Map();
  let last = 0;
  const room = (n) => real.ag_dsp_input(spare(real), n);
  return { open, wg_symbols_new: (rate, offset, level) => { open.set(++last, { rate, offset, level }); return last; },
    wg_symbols_text: (h, n) => { const s = open.get(h); s.len = n; s.at = room(64); return s.at; },
    wg_symbols_open: (h, symbolRate, rolloff) => {
      const s = open.get(h);
      const row = new TextDecoder().decode(new Uint8Array(real.memory.buffer, s.at, s.len));
      if (!kinds.draws(row)) return false;
      s.iq = sent({ row, table: kinds.get(row).table, rate: s.rate, seconds: 1.2, symbolRate, rolloff, off: s.offset, level: 10 ** (s.level / 20) });
      s.from = 0;
      return true;
    },
    wg_symbols_run: (h, n) => {
      const s = open.get(h);
      const at = room(n);
      new Float32Array(real.memory.buffer, at, 2 * n).set(s.iq.subarray(2 * s.from, 2 * (s.from + n)));
      s.from += n;
      return at;
    },
    wg_symbols_free: (h) => open.delete(h) };
}
let kept = 0;
const spare = (real) => { kept ||= real.ag_dsp_tx_new(RATE, 0, 0, -300, 0, 0); return kept; };
test('a station of symbols is named, sent and freed, and one nobody sends is refused', () => {
  const air = stations(x);
  const both = { ...x, memory: x.memory, ...air };
  const s = Dsp.sender(both, RATE, 0, -20, { row: 'qpsk', symbolRate: 4800, rolloff: 0.35 });
  const iq = s.make(40000);
  assert.equal(iq.length, 80000);
  const power = iq.reduce((a, v) => a + v * v, 0) / 40000;
  assert.ok(Math.abs(10 * Math.log10(power) + 20) < 1, `${power}`);
  s.free();
  assert.throws(() => Dsp.sender(both, RATE, 0, -20, { row: 'usb', symbolRate: 4800, rolloff: 0.35 }), /^Error: no station sends usb at 4800 symbols a second$/);
  assert.equal(air.open.size, 0);
});
await import('../src/signals.js');
/** Noise of -20 dBFS over the whole band, as it comes from the air and as a radio's bytes. */
function hiss() {
  const tx = Dsp.transmitter(x, 'nfm', RATE, 0, -300, 0, 0).setNoise(-20, 11);
  const iq = tx.make(8 * 65536);
  tx.free();
  return [iq, Int8Array.from(iq, (v) => Math.max(-128, Math.min(127, Math.round(v * 128))))];
}
const IN_IT = -20 + 10 * Math.log10(2800 / RATE); // what 2.8 kHz of it holds, dBFS
test('noise alone moves no sideband\'s meter, whatever the size of the transform', () => {
  const [, eight] = hiss();
  for (const fft of [1024, 4096, 16384]) {
    const look = Dsp.spectrum(x, fft);
    look.feed(eight);
    const seen = look.take(1e6, RATE);
    const snr = (db) => window.WaveglassSignals.heard({ ...seen, freq: 1e6, rate: RATE, bins: seen.db.length, listen: 1050000, channel: { db, bandwidth: 2800 } }, 2800).snr;
    assert.ok(snr(IN_IT) < 1, `${fft}: ${snr(IN_IT).toFixed(2)} dB`);
    assert.ok(Math.abs(snr(IN_IT + 20) - 20) < 1, `${fft}: ${snr(IN_IT + 20).toFixed(2)} dB of 20`);
    look.free();
  }
});
test('a sideband\'s receiver reads the noise of its own width', () => {
  const [iq] = hiss();
  const rx = Dsp.receiver(x, how('usb'), RATE, 50000);
  const levels = Array.from({ length: 40 }, (_, i) => { rx.frames(iq.subarray(i * 24000, (i + 1) * 24000)); return rx.level; }).slice(8);
  rx.free();
  const db = 10 * Math.log10(levels.reduce((sum, v) => sum + 10 ** (v / 10), 0) / levels.length);
  assert.ok(Math.abs(db - IN_IT) < 1, `${db.toFixed(1)} dBFS, not ${IN_IT.toFixed(1)}`);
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
  const s = Dsp.spectrum(x, 1024);
  const iq = new Int8Array(2 * 1024 * 3 + 100);
  for (let i = 0; i < iq.length / 2; i++) { iq[2 * i] = 60 * Math.cos((2 * Math.PI * i) / 8) + (i % 3); iq[2 * i + 1] = 60 * Math.sin((2 * Math.PI * i) / 8); }
  assert.equal(s.feed(iq.subarray(0, 2046)), 0, 'less than one is none');
  assert.equal(s.feed(iq), 3);
  const { db, averages, floor, floors, peaks } = s.take(100e6, 8e6);
  assert.deepEqual([db.length, averages], [1024, 3]);
  assert.ok(Math.abs(peaks[0].hz - 101e6) < 8e6 / 1024, `${peaks[0].hz}`);
  assert.equal(peaks[0].db, Math.max(...db));
  assert.ok(floor < peaks[0].db - 20);
  assert.equal(floors.length, 33);
  assert.equal([...floors].sort((p, q) => p - q)[16], floor, 'the one number is the middle one of the curve');
  assert.ok(Math.abs(peaks[0].above - (peaks[0].db - globalThis.window.WaveglassFloor.at({ freq: 100e6, rate: 8e6, floors }, peaks[0].hz))) < 0.3);
  assert.equal(s.take(100e6, 8e6), null, 'nothing came since');
  const held = s.stand(100e6, 8e6, [peaks[0].db - 10]);
  assert.deepEqual([held.db, held.peaks.length, held.peaks[0].bin, Math.round(held.peaks[0].above)], [db, 1, peaks[0].bin, 10], 'the same look over another floor');
  assert.equal(s.stand(100e6, 8e6, [NaN]), null, 'a floor that is no number is none');
  s.free();
  assert.equal(s.feed(iq), 0, 'one given up takes nothing');
  const own = Dsp.spectrum(x, 1024, false); // a radio with no carrier of its own: one at the centre is a signal
  own.feed(Int8Array.from({ length: 2048 }, (_, i) => (i % 2 ? 0 : 60 + ((i * 7) % 5))));
  assert.equal(own.take(100e6, 8e6).peaks[0].bin, 512);
  own.free();
});

// ---- the Worker ------------------------------------------------------------------------------------
/** The page's Worker, run here: its program where it stands in the file, what it says, and its clock. */
function worker() {
  let program;
  const Kept = [globalThis.Blob, URL.createObjectURL, URL.revokeObjectURL, globalThis.Worker];
  globalThis.Blob = class { constructor(parts) { program = parts.join(''); } };
  URL.createObjectURL = () => 'blob:program';
  const revoked = [];
  URL.revokeObjectURL = (url) => { assert.equal(started, url, 'the Worker has it first'); revoked.push(url); };
  let started;
  globalThis.Worker = class { constructor(url) { started = url; } };
  Dsp.air();
  [globalThis.Blob, URL.createObjectURL, URL.revokeObjectURL, globalThis.Worker] = Kept;
  assert.deepEqual([started, revoked], ['blob:program', ['blob:program']]);
  // between the two stands the rules' code, when the page has it: rules.test.mjs runs that in its own place
  const [, factory, air] = /^'use strict';\((function factory[\s\S]*?\n\})\)\(self\);[\s\S]*?\((function air[\s\S]*)\)\(self\);$/.exec(program);
  const said = [];
  const self = { WaveglassWhole: globalThis.WaveglassWhole, postMessage: (m, give) => said.push(give ? { ...m, perf: { ...m.perf } } : m) };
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
test('the demo\'s air sends symbols too: its receiver answers with points and no sound', async () => {
  const instantiate = WebAssembly.instantiate;
  mock.method(WebAssembly, 'instantiate', async (...a) => { const i = await instantiate(...a); kept = 0; return { exports: { ...i.exports, ...stations(i.exports) } }; });
  const w = worker();
  await w.tell({ module, plan: { txKey: '1', how: how('qpsk'), rate: RATE, block: 40000, lead: 0.3, listen: 1296.2e6,
    txs: [noise, { symbols: { row: 'qpsk', symbolRate: 4800, rolloff: 0.35 }, offset: 0, level: -35 }] } });
  for (let i = 0; i < 10; i++) { assert.ok(w.later.length, JSON.stringify(w.said.at(-1))); w.next(); }
  const { frames, quality } = w.said.at(-1);
  assert.equal(frames, null);
  assert.deepEqual([quality.listen, quality.bandwidth, quality.symbols.locked, quality.rds], [1296.2e6, 6480, true, null]);
  kept = 0;
});
test('Listen on the public page: its first dial sounds, an empty voice channel is silent until it is opened, a sender is heard', async () => {
  await import('../src/demo.js');
  const { stations } = JSON.parse(readFileSync(new URL('../sim/stations.json', import.meta.url), 'utf8'));
  const demo = window.WaveglassDemo.createDemo(stations.filter((s) => !s.protocol), [], await registry());
  let plan;
  mock.method(Dsp, 'receive', (p) => { plan = p; return () => new Promise(() => {}); });
  demo.audioSource()(() => {}, null);
  const hear = async (tuning) => {
    await demo.tune(tuning);
    const w = worker();
    await w.tell({ module, plan: { ...plan(), block: 40000, lead: 0.3 } });
    for (let i = 0; i < 15; i++) w.next();
    const { frames, quality } = w.said.at(-1);
    return [Math.sqrt(frames.reduce((sum, v) => sum + v * v, 0) / frames.length) > 0.01, quality.open];
  };
  const { freq } = window.WaveglassDemo.DEFAULTS;
  assert.deepEqual(await hear({ listen: freq }), [true, undefined], 'what a first visitor hears');
  assert.deepEqual(await hear({ freq: 434e6, listen: 434e6, mode: 'nfm' }), [false, false]);
  assert.deepEqual(await hear({ parameters: { squelch: 0 } }), [true, null], 'opened by hand');
  assert.deepEqual(await hear({ freq: 446e6, listen: 446.05625e6, parameters: { squelch: 4 } }), [true, true]);
});
test('a module that cannot be loaded is said, and a message without one starts nothing', async () => {
  const w = worker();
  await w.tell({ plan: { ...NFM, feed: true } });
  assert.deepEqual([w.said.length, w.later.length], [0, 0]);
  mock.method(WebAssembly, 'instantiate', async () => { throw new Error('no memory'); });
  await w.tell({ module, plan: { ...NFM, feed: true } });
  assert.deepEqual(w.said, [{ error: 'the receiver could not be loaded: no memory' }]);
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
    return { ok: true, ...(now.numbered && NUMBERED), body: { getReader: () => ({ read: async () => ({ value: pieces[0], done: !pieces.length, ...(pieces.shift() && {}) }) }) } };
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
    const full = counts.reduce((a, b) => a + b, 0);
    const left = lengths.reduce((a, b) => a + b, 0) - 16000 * full; // what filled no block is heard as the stream is given up
    assert.equal(blocks.length, full + (left > 3 ? 1 : 0), line);
    const one = Dsp.receiver(x, how('nfm'), RATE, 0);
    const whole = [];
    for (let i = 0; i < blocks.length; i++) whole.push(one.frames(new Int16Array(channel.slice(i * 16000, i < full ? (i + 1) * 16000 : full * 16000 + left - (left % 4)).buffer)));
    assert.deepEqual(joined(blocks), joined(whole), line);
  }
});
test('the page\'s own sound says which it is: by the numbers of the IQ, and by nothing where it has none', async () => {
  const SIZE = 16000; // 4000 samples of the channel are 480 of the sound
  const piece = (first, run = 7) => raw({ run, count: 4000, first, at: 0 }, channel.slice(0, SIZE));
  const heads = (said) => said.filter((m) => m.frames).map((m) => m.head);
  const one = Object.assign([together(piece(0), piece(4000)), together(raw({ run: 0, count: 0, first: 0, at: 0 }, []), piece(12000)), piece(12000 + 8000)], { numbered: true });
  const two = Object.assign([piece(40000), piece(5, 8)], { numbered: true }); // the stream ended and came back, then the radio lost some
  const { said, asked } = await net([one, two, new Error('gone')], { retries: 0, url: '/api/iq?bridge=a' });
  assert.deepEqual(new Set(asked), new Set(['/api/iq?bridge=a&numbered=1']));
  const got = heads(said);
  assert.deepEqual(got.map((h) => h.first), [0, 480, 1440, 2400, 4800, 0]);
  assert.deepEqual([got.every((h) => h.count === 480), new Set(got.slice(0, 5).map((h) => h.run)).size, got[5].run > got[4].run], [true, 1, true]);
  assert.deepEqual(heads((await net([[channel.slice(0, SIZE)]], { retries: 0 })).said).map((h) => h.run), [0], 'an older server');
  // the page's own radio says how many samples it dropped
  const w = worker();
  await w.tell({ module, plan: { ...NFM, feed: true } });
  for (const lost of [undefined, 4000, 0]) await w.tell({ iq: new Int8Array(8000), at: 0, lost });
  assert.deepEqual(heads(w.said).map((h) => h.first), [0, 960, 1440]);
});
test('what waits for a whole block outlives the connection, and a gap stands where it is, whatever the sizes of the blocks', async () => {
  // the line cuts the channel into 30 ms (12000 samples) and the receiver takes 50 ms (20000) at a time
  const many = (() => { const tx = Dsp.transmitter(x, 'nfm', RATE, 0, -6, 1000, 2500); return new Uint8Array(Int16Array.from(tx.make(10 * 12000), (v) => Math.round(v * 32767)).buffer); })();
  const piece = (k, run = 7) => raw({ run, count: 12000, first: k * 12000, at: 0 }, many.slice(k * 48000, (k + 1) * 48000));
  const sound = (said) => said.filter((m) => m.frames).map((m) => m.head);
  const as = (...parts) => Object.assign(parts, { numbered: true });
  const ms = (h) => [h.first / 48, h.count / 48];
  const plan = { retries: 1, block: 20000 };
  const gone = [new Error('gone'), new Error('gone')];
  // 180 ms without a gap, over three connections: all 180 are there, also what fills no block, and the same as over one
  const cut = (await net([as(piece(0), piece(1)), as(piece(2)), as(piece(3), piece(4), piece(5)), ...gone], plan)).said;
  const one = (await net([as(together(...[0, 1, 2, 3, 4, 5].map((k) => piece(k)))), ...gone], plan)).said;
  assert.deepEqual(sound(cut).map(ms), [[0, 50], [50, 50], [100, 50], [150, 30]]);
  assert.deepEqual([new Set(sound(cut).map((h) => h.run)).size, new Set(sound(cut).map((h) => h.stream)).size, new Set(sound(one).map((h) => h.stream)).size], [1, 2, 1], 'another connection is told');
  assert.deepEqual(joined(cut.filter((m) => m.frames).map((m) => m.frames)), joined(one.filter((m) => m.frames).map((m) => m.frames)));
  // 90 ms, then 60 ms lost, in one connection and over two: what waited is heard before the gap, which begins at 90 ms
  for (const tries of [[as(piece(0), piece(1), piece(2), piece(5), piece(6))], [as(piece(0), piece(1), piece(2)), as(piece(5), piece(6))]]) {
    const heads = sound((await net([...tries, ...gone], plan)).said);
    assert.deepEqual(heads.map(ms), [[0, 50], [50, 40], [150, 50], [200, 10]], `${tries.length}`);
  }
  // another run, and a server that numbers no more: what waited is still of the run before
  const other = sound((await net([as(piece(0), piece(1), raw({ run: 8, count: 12000, first: 0, at: 0 }, many.slice(0, 48000)), raw({ run: 8, count: 12000, first: 12000, at: 0 }, many.slice(0, 48000))), ...gone], plan)).said);
  assert.deepEqual([other.map(ms), new Set(other.map((h) => h.run)).size], [[[0, 50], [50, 10], [0, 50], [50, 10]], 2]);
  const old = sound((await net([as(piece(0), piece(1)), [many.slice(0, 80000)], ...gone], plan)).said);
  assert.deepEqual([old.map(ms), old.at(-1).run], [[[0, 50], [50, 10], [0, 50]], 0]);
  // a block that comes again after the connection is heard once
  const twice = sound((await net([as(piece(0), piece(1)), as(piece(1), piece(2), piece(3)), ...gone], plan)).said);
  assert.deepEqual(twice.map(ms), [[0, 50], [50, 50], [100, 20]], 'and what fills no block is heard as the stream is given up');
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
test('the bytes of a second are of the second they came in, also those that waited for the module', async () => {
  let now = 0;
  mock.method(performance, 'now', () => now);
  const w = worker();
  const eight = (at) => w.tell({ iq: new Int8Array(2 * RATE * 0.1), at });
  // eight blocks came while the module was being made ready: they are received together, 0.8 s late
  for (let i = 1; i <= 8; i++) await eight(5000 + 100 * i);
  now = 5900;
  await w.tell({ module, plan: { ...NFM, feed: true } });
  for (let i = 9; i <= 40; i++) { now = 5000 + 100 * i; await eight(now); }
  const told = new Set(w.said.map((m) => m.perf.bps));
  assert.deepEqual([...told], [0, 2 * RATE]);
});
test('a page without the rules has a Worker that receives as usual', async () => {
  const { WaveglassRules } = globalThis;
  delete globalThis.WaveglassRules;
  const w = worker();
  Object.assign(globalThis, { WaveglassRules });
  await w.tell({ module, plan: { ...NFM, feed: true, how: { ...NFM.how, rules: { squelch: 'false' } } } });
  await w.tell({ iq: new Int8Array(80000) });
  assert.equal(w.said.at(-1).quality.wrong, null);
});
test('what the server said is said, three tries more a second apart unless the plan says otherwise, and the bytes of a second counted', async () => {
  let now = 0;
  mock.method(performance, 'now', () => { now += 300; return now; });
  let left = 0;
  const refused = { ok: false, status: 503, body: { cancel: async () => { left += 1; throw new Error('it ended by itself'); } } };
  const { said, later } = await net([Array(6).fill(channel.slice(0, 16000)), refused, refused, refused, refused], { retries: undefined, retryMs: undefined });
  assert.equal(said.at(-1).error, '/api/iq: HTTP 503');
  assert.deepEqual(said.filter((m) => m.note).map((m) => m.note), ['reconnecting: the server ended the IQ stream', ...Array(3).fill('reconnecting: /api/iq: HTTP 503')]);
  assert.deepEqual(later, [1000, 1000, 1000, 1000]);
  assert.equal(left, 4, 'the words of a refusal are not waited for');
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
  const its = Dsp.receive(plan, ...on);
  const done = its((f) => heard.push(f), stop.signal);
  done.catch(() => {});
  Dsp.air = kept;
  return { its, w: made[0], stop, heard, done, cleared, poll: () => poll(), every: () => every };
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
test('a recording that ends asks the Worker where its numbers stand: of a radio of the page it says so, of a server\'s channel it cannot', async () => {
  const s = source(() => ({}), () => {});
  assert.ok(s.its.again.from().run > 1e300, 'nothing is given a second time');
  const [one, two] = [s.its.again(), s.its.again()];
  assert.deepEqual(s.w.got.slice(-2), [{ stands: true }, { stands: true }]);
  const head = { run: 7, count: 0, first: 480, at: 9, stream: 1 };
  s.w.onmessage({ data: { stands: head } });
  s.w.onmessage({ data: { stands: null } });
  assert.deepEqual([(await one).map((b) => b.head), await two], [[head], []]);
  const late = s.its.again();
  s.stop.abort();
  await s.done;
  await assert.rejects(late, /the sound ended/);
  await assert.rejects(s.its.again(), /there is no sound/);
  // and what the Worker answers: behind all the sound it has sent
  const w = worker();
  const feed = { ...NFM, feed: true };
  await w.tell({ module, plan: feed });
  await w.tell({ iq: new Int8Array(8000), at: 0 });
  await w.tell({ stands: true });
  assert.deepEqual([w.said[0].head.run, w.said.at(-1).stands.first, w.said.at(-1).stands.count], [w.said.at(-1).stands.run, 480, 0]);
  // another station, or another receiver, is another part; a gap that was counted is none, and neither is another width
  await w.tell({ plan: { ...feed, epoch: 1, how: how('nfm', { width: 9000 }) } });
  await w.tell({ iq: new Int8Array(8000), at: 0 });
  assert.equal(w.said.at(-1).head.run, w.said[0].head.run);
  await w.tell({ plan: { ...feed, listen: 2 } });
  await w.tell({ iq: new Int8Array(8000), at: 0 });
  assert.ok(w.said.at(-1).head.run > w.said[0].head.run);
  const from = worker();
  await from.tell({ plan: { ...NFM, url: '/api/iq' } });
  await from.tell({ stands: true });
  assert.deepEqual(from.said, [{ stands: null }]);
});
test('another hang reaches the receiver in its Worker, and is held by a squelch that heard the voice', async () => {
  const BLOCK_S = 0.1;
  const shutsAfter = async (heard) => {
    const plan = (hang) => ({ ...NFM, how: how('nfm', { hang }), feed: true, offset: 20000 });
    let now = plan(250);
    const s = source(() => now);
    await Dsp.module();
    const w = worker();
    await w.tell(s.w.got[0]);
    const tx = Dsp.transmitter(x, 'nfm', RATE, 20000, -6, 1000, 2500);
    const eight = () => Int8Array.from(tx.make(RATE * BLOCK_S), (v) => Math.round(v * 127));
    const say = async (blocks) => { for (let i = 0; i < blocks; i++) await w.tell({ iq: eight() }); };
    await say(10);
    assert.equal(w.said.at(-1).quality.open, true);
    now = plan(3000);
    s.poll();
    await w.tell(s.w.got[1]);
    await say(heard);
    const from = w.said.length;
    let seed = 1;
    const hiss = () => { seed = (seed * 16807) % 2147483647; return (seed % 21) - 10; };
    for (let i = 0; i < 40; i++) await w.tell({ iq: Int8Array.from({ length: 2 * RATE * BLOCK_S }, hiss) });
    s.stop.abort();
    await s.done;
    return w.said.slice(from).findIndex((m) => m.quality.open === false) * BLOCK_S;
  };
  const held = await shutsAfter(3);
  assert.ok(held >= 2.9 && held <= 3.2, `shut after ${held} s`);
  assert.ok(await shutsAfter(0) <= 0.2, 'one made anew as the voice ends has nothing to hold');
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

test('fifty starts leave nothing behind: one instance for each Worker, none on the page, each Worker ended, no timer, no program kept', async (t) => {
  let instances = 0;
  const { instantiate, Instance } = WebAssembly;
  t.mock.method(WebAssembly, 'instantiate', (...a) => { instances += 1; return instantiate(...a); });
  t.mock.method(WebAssembly, 'Instance', function (...a) { instances += 1; return new Instance(...a); });
  const [timers, urls] = [new Set(), new Set()];
  let count = 0;
  t.mock.method(globalThis, 'setInterval', () => { timers.add(count += 1); return count; });
  t.mock.method(globalThis, 'clearInterval', (id) => { timers.delete(id); });
  t.mock.method(URL, 'createObjectURL', () => { urls.add(`blob:${count += 1}`); return `blob:${count}`; });
  t.mock.method(URL, 'revokeObjectURL', (url) => { urls.delete(url); });
  const all = [];
  const { Worker } = globalThis;
  globalThis.Worker = class { constructor() { Object.assign(this, { ended: 0, got: [] }); all.push(this); } postMessage(m) { this.got.push(m); } terminate() { this.ended += 1; } };
  t.after(() => { globalThis.Worker = Worker; });
  const lives = () => all.filter((w) => !w.ended).length;
  for (let i = 0; i < 50; i++) {
    const stop = new AbortController();
    let at = 1;
    const done = Dsp.receive(() => ({ ...NFM, feed: true, listen: at }))(() => {}, stop.signal);
    done.catch(() => {});
    const w = all.at(-1);
    assert.deepEqual([all.length, lives(), timers.size], [i + 1, 1, 1]);
    if (i % 3 === 1) { stop.abort(); await done; } // stopped before the module is there
    else {
      await Dsp.module();
      const air = worker();
      const before = instances;
      await air.tell(w.got[0]);
      for (at = 2; at < 5; at++) await air.tell({ plan: { ...NFM, feed: true, listen: at } }); // retuned as it plays
      assert.equal(instances - before, 1);
      if (i % 3) { w.onmessage({ data: { error: 'it failed' } }); await assert.rejects(done, /it failed/); } else { stop.abort(); await done; }
    }
    assert.deepEqual([lives(), w.ended, timers.size, urls.size], [0, 1, 0, 0]);
  }
  assert.equal(instances, 33, 'and the page made none of its own');
});

// ---- what a voice receiver decides, and a profile's rules ---------------------------------------------
await import('./voice.mjs');

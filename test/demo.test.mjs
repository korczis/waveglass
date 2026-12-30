// The radio in the page (src/demo.js): its spectrum, its peaks, what it takes and what it puts on the air.
// Its rules answer the cases of proofs/Waveglass/Demo.lean; its devices are read by the real wasm. The
// receiver's Worker is test/dsp.test.mjs's, the page around it test/e2e.cjs's. Run: node --test test/demo.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { guards } from './guards.mjs';
import { registry } from './receivers.mjs';

globalThis.window = globalThis;
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
let revision = null;
globalThis.document = { getElementById: () => ({ textContent: read('src/wasm/agdsp.wasm').toString('base64') }), querySelector: (q) => (q === 'meta[name="waveglass-revision"]' ? revision : null) };
await import('../src/whole.js');
await import('../src/dsp.js');
await import('../src/devices.js');
await import('../src/demo.js');
const all = await registry();
const createDemo = (air, records = []) => window.WaveglassDemo.createDemo(air, records, all);
const { synthSpectrum, findPeaks, rng, validate, DEFAULTS, LIMITS } = window.WaveglassDemo;
const { stations } = JSON.parse(read('sim/stations.json'));
const { protocols } = JSON.parse(read('server/protocols.json'));
afterEach(() => mock.restoreAll());

test('chance is the same in every run, even and normal', () => {
  const [a, b] = [rng(7), rng(7)];
  const even = Array.from({ length: 4000 }, () => a.u());
  assert.deepEqual(even.slice(0, 9), Array.from({ length: 9 }, () => b.u()));
  assert.ok(even.every((v) => v >= 0 && v < 1) && Math.abs(even.reduce((x, y) => x + y) / 4000 - 0.5) < 0.02);
  const normal = Array.from({ length: 4000 }, () => a.g());
  assert.ok(Math.abs(normal.reduce((x, y) => x + y) / 4000) < 0.05);
  assert.ok(Math.abs(normal.reduce((x, y) => x + y * y, 0) / 4000 - 1) < 0.1);
});
test('the spectrum shows each station where it is, for as long as it sends, over a floor that rises with the gain', () => {
  const p = { ...DEFAULTS, freq: 100e6 };
  const at = (db, mhz) => db[Math.floor(((mhz * 1e6 - (p.freq - p.rate / 2)) / p.rate) * 1024)];
  const air = [{ kind: 'fm', mhz: 98, dbfs: -20, tone_hz: 440 }, { kind: 'fm', mhz: 99, dbfs: -20, tone_hz: 440, deviation_hz: 20000 }, { kind: 'cw', mhz: 101, dbfs: -30 },
    { kind: 'cw', mhz: 102, dbfs: -30, burst: { on_s: 1, every_s: 10 } }, { kind: 'cw', mhz: 96, dbfs: 0 }, { kind: 'cw', mhz: 104, dbfs: 0 }, { kind: 'cw', mhz: 103, dbfs: 40 }];
  const db = synthSpectrum(air, p, 1024, rng(1));
  const quiet = at(db, 100.5);
  for (const mhz of [98, 99, 101, 102]) assert.ok(at(db, mhz) > quiet + 15, `${mhz}: ${at(db, mhz)} over ${quiet}`);
  assert.equal(at(db, 103), 0, 'a converter has no more than full scale');
  assert.ok(db[512] > -31 && db[512] < -29, 'the spike at the centre');
  const later = synthSpectrum(air, p, 1024, rng(1), 5);
  assert.ok(at(later, 102) < quiet + 6, 'a burst that is over');
  assert.equal(at(later, 101), at(db, 101));
  const median = (l) => l.slice().sort((a, b) => a - b)[512];
  assert.ok(median(synthSpectrum([], { ...p, lna: 40, vga: 40, amp: true }, 1024, rng(1))) > median(db) + 20);
});
test('a station of symbols is as wide as its symbol rate, and its power is spread over it', () => {
  const p = { ...DEFAULTS, freq: 100e6, rate: 2.048e6, lna: 24, vga: 20, amp: false }; // 2 kHz a bin, the level as it is told
  const sent = (kind, more) => synthSpectrum([{ kind, mhz: 100.401, dbfs: -20, ...more }], p, 1024, rng(1));
  const [carrier, symbols] = [sent('cw'), sent('qpsk', { symbol_rate: 40000, rolloff: 0.35 })];
  assert.deepEqual([712, 704, 720].map((bin) => symbols[bin]), [-33, -33, -33], 'twenty bins, 13 dB under one');
  assert.equal(carrier[712], -20);
  assert.ok(symbols[728] < -60 && carrier[704] < -60, 'and nothing beside it');
});
test('peaks stand apart, over the floor and never on the radio\'s own spike, as proven', () => {
  for (const [[sep, most, margin, db], bins, line] of guards('Demo', 'peaks')) {
    assert.deepEqual(findPeaks(db, 100e6, 12e6, most, sep, margin).peaks.map((q) => q.bin), bins, line);
  }
  const db = Array(1024).fill(-80);
  db[768] = -30;
  assert.deepEqual(findPeaks(db, 100e6, 1.024e6), { floor: -80, peaks: [{ hz: 100256500, db: -30, bin: 768 }] });
});
test('a width is taken on its mode\'s step, and a station is kept while its channel is in the band, as proven', async () => {
  const demo = createDemo([]);
  for (const [[min, max, step, w], is, line] of guards('Demo', 'width')) {
    const { aliases: [mode] } = all.registry.profiles.find(({ parameters: { width } }) => width && width.min === min && width.max === max && width.step === step);
    const ask = async () => (await demo.tune({ mode, width: w })).width;
    if (is === null) await assert.rejects(ask, new RegExp(`${min}\\.\\.${max}`), line);
    else assert.equal(await ask(), is, line);
  }
  for (const [[listen, freq, rate], stays, line] of guards('Demo', 'kept')) {
    assert.equal(validate({ ...DEFAULTS, listen, freq: 1e9 }, { freq, rate }).listen, stays ? listen : 0, line);
    const ask = () => validate(DEFAULTS, { listen, freq, rate }).listen;
    if (stays) assert.equal(ask(), listen); else assert.throws(ask, /listen must lie inside the tuned band/);
  }
});
test('what the server refuses is refused here, and nothing of it is taken', async () => {
  for (const [u, why] of [[{ volume: 3 }, /unknown parameter: volume/], [{ freq: 5 }, /freq must be within 1000000\.\.6000000000 Hz/],
    [{ freq: 7e9 }, /freq must be/], [{ freq: NaN }, /freq must be/], [{ rate: 3e6 }, /rate must be one of 2000000/], [{ fft: 100 }, /fft must be one of 1024, 2048, 4096, 8192, 16384/],
    [{ lna: 25 }, /lna must be 0\.\.40 in steps of 8 dB/], [{ gains: { vga: 64 } }, /vga must be 0\.\.62 in steps of 2 dB/], [{ vga: -2 }, /vga must be/], [{ lna: NaN }, /lna must be/]]) assert.throws(() => validate(DEFAULTS, u), why, JSON.stringify(u));
  const demo = createDemo([]);
  const was = await demo.plan();
  await assert.rejects(demo.tune({ freq: 100e6, mode: 'ssb' }), /mode must be one of wfm, nfm, am/);
  await assert.rejects(demo.tune({ freq: 5, mode: 'am' }), /freq must be/);
  assert.deepEqual([(await demo.status()).params.freq, await demo.plan()], [98e6, was], 'the radio and the receiver, both or neither');
  const p = await demo.tune({ mode: 'am', gains: { lna: 40 }, switches: { amp: true } });
  assert.deepEqual([p.width, p.lna, p.amp], [10000, 40, true], 'another mode starts from its own width');
  assert.equal((await demo.tune({ mode: 'am' })).width, 10000);
  assert.equal((await demo.tune({ mode: 'nfm', width: 8000 })).width, 8000);
});
test('what a request would come to is said without being done, and one made for an older plan is refused', async () => {
  const demo = createDemo([]);
  const was = await demo.plan();
  const would = await demo.plan({ mode: 'am' });
  assert.deepEqual([would.restarts, would.configuration, (await demo.status()).params.mode], [true, was.configuration, 'wfm']);
  assert.deepEqual(await demo.plan(), was);
  assert.equal((await demo.tune({ mode: 'am', expect: was.configuration })).mode, 'am');
  await assert.rejects(demo.tune({ mode: 'nfm', expect: was.configuration }), /somebody tuned since/);
  assert.equal((await demo.plan()).configuration, was.configuration + 1);
  const { limits } = await demo.status();
  assert.deepEqual([limits.profiles, limits.registry], [all.registry.profiles, { authority: all.registry.authority, revision: all.registry.revision }]);
});

test('the demo sends frames while somebody looks, two of three only to draw', async () => {
  let tick;
  mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 5; });
  const cleared = mock.method(globalThis, 'clearInterval', () => {});
  const demo = createDemo(stations.filter((s) => !s.protocol));
  const [a, b] = [[], []];
  const offs = [demo.connect((f) => a.push(f)), demo.connect((f) => b.push(f))];
  assert.equal(setInterval.mock.callCount(), 1);
  for (let i = 0; i < 6; i++) tick();
  assert.deepEqual(a.map((f) => [f.seq, !!f.between]), [[1, true], [2, true], [3, false], [4, true], [5, true], [6, false]]);
  assert.deepEqual(a, b);
  const [f] = a;
  assert.deepEqual([f.schema, f.simulated, f.db.length, f.devices, f.channel, f.gain], ['frame/1', true, 1024, null, null, { lna: 24, vga: 20, amp: false }]);
  assert.ok(f.peaks.some((q) => Math.abs(q.hz - 99.1e6) < 1e5));
  assert.deepEqual((await demo.status()).radio, { streaming: true, viewers: 2, listeners: 0, overflows: 0 });
  assert.equal((await demo.status()).revision, 'dev');
  revision = { content: 'abc' };
  assert.equal((await demo.status()).revision, 'abc');
  offs[0]();
  assert.equal(cleared.mock.callCount(), 0);
  offs[1]();
  assert.equal(cleared.mock.callCount(), 1);
  assert.equal((await demo.status()).radio.streaming, false);
  const { params } = await demo.status();
  assert.deepEqual({ ...params, ...DEFAULTS }, params);
  assert.deepEqual([params.mode, params.width, params.deemph, params.stereo, params.blend], ['wfm', 220000, 50, true, true]);
  assert.deepEqual(await demo.tune({ freq: 101e6 }), { ...params, freq: 101e6 });
  await assert.rejects(demo.tune({ freq: 1 }), /freq must be/);
  assert.equal((await demo.status()).params.freq, 101e6);
});
test('a profile\'s rule for the floor holds the demo\'s frames against it, once its interpreter is there', async () => {
  let tick;
  mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 5; });
  mock.method(globalThis, 'clearInterval', () => {});
  const own = await registry();
  const { id, rules } = await own.install(String(read('docs/examples/profiles/one-flat-floor.rhai')), true);
  const demo = window.WaveglassDemo.createDemo(stations.filter((s) => !s.protocol), [], own);
  window.WaveglassDsp.rules = async () => new WebAssembly.Module(read('src/wasm/rhai.wasm'));
  await demo.tune({ profile: id });
  let f;
  const off = demo.connect((x) => { f = x; });
  tick();
  assert.deepEqual([f.floors, f.rules], [undefined, { for: Object.keys(rules), wrong: null }], 'the usual floor until then');
  await new Promise((r) => { setImmediate(r); });
  tick();
  assert.ok(f.floors.every((v) => Math.abs(v - f.floor - 2) < 1e-6), JSON.stringify([f.floor, f.floors]));
  assert.ok(f.peaks.length && f.peaks.every((p) => p.db - f.floor >= 8 - 1e-6), 'a peak stands 6 dB over the floor it is held against');
  off();
  delete window.WaveglassDsp.rules;
});
test('the invented devices are heard in their band, by the page\'s own receiver', async () => {
  let tick;
  let now = 1.7667e12;
  mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 5; });
  mock.method(Date, 'now', () => now);
  const senders = stations.filter((s) => s.protocol);
  const demo = createDemo(stations, protocols);
  let f;
  demo.connect((x) => { f = x; });
  tick();
  assert.equal(f.devices, null, 'no such device sends at 98 MHz');
  await demo.tune({ freq: 434e6, rate: 2e6 });
  tick();
  assert.deepEqual(f.devices, { schema: 'waveglass-devices/1', bursts: 0, read: 0, devices: [], lost: 0 }, 'its receiver is being loaded');
  await window.WaveglassDsp.load();
  await new Promise((r) => { setImmediate(r); });
  for (let i = 0; i < 200 && f.devices.devices.length < 2; i++) { now += 100; tick(); }
  const near = senders.filter((s) => s.mhz < 500).map((s) => s.protocol).sort();
  assert.deepEqual(f.devices.devices.map((d) => d.protocol).sort(), near);
  now += 60000; // a page asleep goes on where it is
  tick();
  await demo.tune({ freq: 98e6 });
  tick();
  assert.equal(f.devices, null);
});
test('what is listened to goes on the air: the stations in reach, the band\'s noise, and a plan that says what changed', async () => {
  const air = [...stations.filter((s) => !s.protocol), { kind: 'am', mhz: 124.5, dbfs: -50 }, { kind: 'fm', mhz: 99.2, dbfs: -30, tone_hz: 300, rds: { pi: '1234', ps: 'B' } }, { kind: 'fm', mhz: 99.0, dbfs: -30 }];
  const demo = createDemo(air);
  let plan; let block; let end; let stop;
  mock.method(window.WaveglassDsp, 'receive', (p, onBlock) => { plan = p; block = onBlock; return () => new Promise((yes, no) => { end = no; stop = yes; }); });
  let tick;
  mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 5; });
  let f;
  demo.connect((x) => { f = x; });
  const plays = demo.audioSource()(() => {}, null);
  assert.equal(plan().txs.length, 1, 'nothing chosen: noise alone');
  await demo.tune({ freq: 99e6, listen: 99.1e6 });
  const wfm = plan();
  assert.deepEqual(wfm.txs.map((t) => [t.mode, t.offset]), [['nfm', 0], ['wfm', 0], ['wfm', 100000], ['wfm', -100000]]);
  const [noise, fm3, second, silent] = wfm.txs;
  assert.ok(Math.abs(noise.noise - (-70 + 10 * Math.log10(0.05))) < 1e-9);
  assert.deepEqual([fm3.stereo, fm3.right, fm3.deviation, fm3.rds], [true, 0, 40000, { pi: 0xc0de, pty: 10, ps: 'SIM FM 3', rt: 'RDS by algoglyph' }]);
  assert.deepEqual([second.stereo, second.right, second.deviation, second.rds], [false, 300, 75000, { pi: 0x1234, pty: 0, ps: 'B', rt: '' }]);
  assert.deepEqual([silent.deviation, silent.tone, silent.rds], [0, 0, null]);
  assert.deepEqual([wfm.how.values.stereo, wfm.how.values.blend, wfm.how.values.width], [true, true, 220000]);
  tick();
  assert.equal(f.channel, null, 'no reading yet');
  block({ listen: 99.1e6, snr: 40 });
  tick();
  assert.deepEqual([f.channel, demo.airBlocks], [{ bandwidth: 220000, listen: 99.1e6, snr: 40 }, 1]);
  await demo.tune({ lna: 16 });
  assert.notEqual(plan().txKey, wfm.txKey);
  assert.deepEqual(plan().how, wfm.how, 'a gain keeps the receiver');
  await demo.tune({ freq: 124e6, listen: 124.45e6, mode: 'am' });
  tick();
  assert.equal(f.channel, null, 'the reading is of the station before');
  const am = plan();
  assert.deepEqual(am.txs.map((t) => [t.mode, t.deviation]), [['nfm', 0], ['am', 0.6], ['am', 0.5]]);
  assert.deepEqual([am.how.block, am.how.station], ['waveglass.block.receiver.am-voice', false]);
  await demo.tune({ freq: 145e6, listen: 144.8e6, mode: 'nfm' });
  assert.equal(plan().txs[1].mode, 'nfm', 'a carrier has no sound of its own');
  await demo.tune({ freq: 1296e6, listen: 1296.21e6 });
  const { symbol_rate: symbolRate, rolloff, dbfs } = stations.find((s) => s.symbol_rate);
  assert.deepEqual(plan().txs[1], { symbols: { row: 'qpsk', symbolRate, rolloff }, offset: -10000, level: dbfs - 8 }, 'a digital station is sent as its symbols');
  await demo.tune({ freq: 145e6, listen: 144.8e6 });
  block({ listen: 144.8e6, snr: 9 });
  end(new Error('the Worker failed'));
  await assert.rejects(plays, /the Worker failed/);
  tick();
  assert.equal(f.channel, null);
  const again = demo.audioSource()(() => {}, null);
  const [older, stopOlder] = [block, stop];
  const newer = demo.audioSource()(() => {}, null);
  older({ listen: 144.8e6, snr: 1 });
  stopOlder();
  await again;
  block({ listen: 144.8e6, snr: 9 });
  tick();
  assert.equal(f.channel.snr, 9, 'a receiver that ends after another began takes nothing with it');
  stop();
  await newer;
  tick();
  assert.equal(f.channel, null, 'stopped: nobody receives');
});

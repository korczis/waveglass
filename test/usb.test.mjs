// A HackRF over WebUSB (src/usb.js) against the model of one the browser test uses (test/fake-hackrf.js):
// no real device is opened. What it sends and hands over answers the cases of proofs/Waveglass/Usb.lean;
// the spectrum is the real wasm's. In a real browser: test/e2e.cjs. Run: node --test test/usb.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { guards } from './guards.mjs';
import { load } from './load.mjs';
import { registry } from './receivers.mjs';

globalThis.window = globalThis;
globalThis.sessionStorage = { getItem: () => null };
let revision = null;
globalThis.document = { getElementById: () => ({ textContent: readFileSync(new URL('../src/wasm/agdsp.wasm', import.meta.url)).toString('base64') }), querySelector: () => revision };
load('test/fake-hackrf.js');
await import('../src/dsp.js');
await import('../src/demo.js');
await import('../src/gear/params.js');
await import('../src/gear/types.js');
globalThis.WaveglassDrivers = []; // src/gear/local.js: the driver adds itself
await import('../src/crystal.js');
await import('../src/usb.js');
const Usb = window.WaveglassUsb;
const all = await registry();
const fake = window.__fakeHackrf;
const RECORD = JSON.parse(readFileSync(new URL('../drivers/hackrf.json', import.meta.url), 'utf8'));
const ITS = globalThis.WaveglassTypes.limits(RECORD, RECORD.browser[0]); // what the page hands over of it
const RESET = { board: 2, cancel: false, noBulk: false, fail: 0, refuseGain: false, stall: false };
const turn = () => new Promise((r) => { setImmediate(r); });
const ear = { offered: [], closed: 0, offer(i8, rate, freq) { ear.offered.push([i8.length, rate, freq]); }, skip() {}, heard: () => 'devices', needs: (rate, freq) => [rate, freq], close() { ear.closed += 1; } };
window.WaveglassDevices = { apart: () => ear };
afterEach(() => { mock.restoreAll(); fake.set(RESET); fake.log.length = 0; ear.offered.length = 0; ear.closed = 0; });

/** The device of the model with a stream the test hands out: `give(bytes)` is the next transfer. */
async function device() {
  const real = await navigator.usb.requestDevice({ filters: [{ vendorId: 0x1d50, productId: 0x6089 }] });
  const asked = [];
  const d = Object.create(real, {
    transferIn: { configurable: true, value: (endpoint, length) => new Promise((yes, no) => { asked.push({ yes, no, endpoint, length }); }) },
    releaseInterface: { configurable: true, value: async (n) => { await real.releaseInterface(n); for (const a of asked.splice(0)) a.no(new Error('cancelled')); } },
  });
  d.asked = asked;
  d.answer = async (status, bytes = new Int8Array(0)) => { asked.shift().yes({ status, data: new DataView(bytes.buffer) }); await turn(); };
  d.give = (n = 65536) => d.answer('ok', Int8Array.from({ length: n }, (_, i) => (i % 2 ? 40 * Math.sin((2 * Math.PI * (i >> 1)) / 8) : 40 * Math.cos((2 * Math.PI * (i >> 1)) / 8)) + (i % 3)));
  return d;
}
/** A radio made of it, whose frames come when the test says so. */
async function radio(start = {}) {
  let tick;
  mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 9; });
  const d = await device();
  const r = await Usb.createUsbRadio(d, start, [], all, ITS);
  await turn();
  return { d, r, tick: () => tick() };
}
const sent = (request) => fake.log.filter((e) => e.request === request);
const u32 = (data) => [new DataView(Uint8Array.from(data).buffer).getUint32(0, true), new DataView(Uint8Array.from(data).buffer).getUint32(4, true)];

test('a frequency, a filter and a gain are sent as the radio takes them, as proven', async () => {
  for (const [[hz], is, line] of guards('Usb', 'split')) assert.deepEqual(u32([...new Uint8Array(Usb.freqBytes(hz))]), is, line);
  assert.deepEqual(u32([...new Uint8Array(Usb.rateBytes(8e6))]), [8e6, 1]);
  for (const [[khz], is, line] of guards('Usb', 'filterFor')) assert.equal(Usb.filterFor(khz * 1000), is * 1000, line);
  for (const [[db], is, line] of guards('Usb', 'lna')) assert.equal(Usb.lnaGain(db) + 0, is, line);
  for (const [[db], is, line] of guards('Usb', 'vga')) assert.equal(Usb.vgaGain(db) + 0, is, line);
  const d = await Usb.open(await device());
  const halves = guards('Usb', 'halves').map(([[hz], is]) => [hz, is]);
  for (const rate of ITS.rates) {
    const width = Usb.filterFor(rate * 0.75);
    await d.setRate(rate);
    const known = halves.find(([hz]) => hz === width);
    if (known) assert.deepEqual([sent(7).at(-1).value, sent(7).at(-1).index], known[1]);
    assert.equal(fake.radio.filter, width);
  }
  await d.close();
});
test('the driver opens what the reader allowed with the settings made before, and gives back what it could not start', async () => {
  const [{ code, api, make }] = globalThis.WaveglassDrivers;
  assert.deepEqual([code, api], ['hackrf', 'usb']);
  const read = [];
  const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
  const driver = make({ say, heard: (t) => t.toUpperCase(), tuning: async () => ({ freq: 99e6, rate: 4e6 }), records: [], profiles: async () => all, onBlock: (...x) => read.push(x) });
  const { source, note, close } = await driver.open(await device(), { settings: { gains: { vga: 30 } }, limits: ITS });
  const { params } = await source.status();
  assert.deepEqual([params.freq, params.rate, params.vga, note], [99e6, 4e6, 30, 'HackRF One · firmware 2024.02.1 (fake)']);
  let back;
  mock.method(window.WaveglassDsp, 'receive', (p, block) => { back = block; });
  source.audioSource();
  back('q', 'p');
  assert.deepEqual(read, [['q', 'p']], 'the receiver of this browser says its readings');
  await close();
  const mute = await device(); // a firmware that says no version
  const { controlTransferIn: says } = mute;
  Object.defineProperty(mute, 'controlTransferIn', { value: (setup, n) => (setup.request === 15 ? Promise.resolve({ status: 'ok', data: new DataView(new ArrayBuffer(1)) }) : says.call(mute, setup, n)) });
  const old = await driver.open(mute, { settings: {}, limits: ITS });
  assert.equal(old.note, 'HackRF One · firmware ?');
  await old.close();
  const d = await device();
  await assert.rejects(driver.open(d, { settings: {}, limits: { ...ITS, gains: [{ id: 'mixer', label: 'M', min: 0, max: 9, step: 1, default: 0 }] } }), /has no stage mixer/);
  assert.equal(d.opened, false);
  // refused before the radio is asked, by one that was open already and will not close
  const held = Object.assign(await device(), { close: async () => { throw new Error('held'); } });
  await held.open();
  await assert.rejects(driver.open(held, { settings: {}, limits: { ...ITS, switches: [{ id: 'mixer', default: false }] } }), /has no stage mixer/);
  assert.equal(driver.why(new Error('busy')), 'could not open the radio: BUSY');
});
test('the radio alone is asked for the corrected centre, and what was said is kept by its serial number', async () => {
  const drawer = { '0000000000000000fake': -1.5 };
  let full = false;
  const crystals = { get: (serial) => drawer[serial] || 0, set: (serial, ppm) => { if (!full) drawer[serial] = ppm; return !full; } };
  const r = await Usb.createUsbRadio(await device(), { freq: 100e6, rate: 4e6 }, [], all, ITS, crystals);
  const told = async () => { const s = await r.status(); return [fake.radio.freq, s.params.freq, s.params.ppm, s.radio.crystal]; };
  const kept = { kept: true, error: null };
  assert.deepEqual(await told(), [99999850, 100e6, -1.5, kept], 'it starts with what is kept');
  assert.deepEqual((await r.status()).limits.ppm, { min: -200, max: 200, step: 0.001, by: 'waveglass' });
  const tunes = () => sent(16).length;
  let n = tunes();
  await r.tune({ freq: 200e6 });
  assert.deepEqual([await told(), tunes() - n], [[199999700, 200e6, -1.5, kept], 1], 'once');
  n = tunes();
  await r.tune({ gains: { lna: 8 } });
  assert.equal(tunes(), n, 'a gain asks for no centre');
  const said = await r.tune({ ppm: 20.00049 });
  assert.deepEqual([said.ppm, said.freq, fake.radio.freq, drawer], [20, 200e6, 200004000, { '0000000000000000fake': 20 }]);
  for (const [ppm, why] of [[200.1, /ppm must be within -200\.\.200/], ['x', /ppm must be a number/]]) await assert.rejects(r.tune({ ppm }), why);
  // the radio refuses the new centre: the old correction holds, and nothing new is kept
  fake.set({ fail: 16 });
  await assert.rejects(r.tune({ ppm: 3 }), /request 16/);
  fake.set(RESET);
  assert.deepEqual([(await told())[2], drawer], [20, { '0000000000000000fake': 20 }]);
  // the centre is taken and a gain after it is not: the correction it was tuned with holds
  fake.set({ refuseGain: true });
  await assert.rejects(r.tune({ ppm: 4, gains: { lna: 16 } }), /refused a gain/);
  fake.set(RESET);
  assert.deepEqual((await told()).slice(0, 3), [200000800, 200e6, 4]);
  full = true;
  await r.tune({ ppm: 5 });
  assert.deepEqual(await told(), [200001000, 200e6, 5, { kept: false, error: 'this browser keeps no more' }]);
  await r.close();
  const alone = await Usb.createUsbRadio(await device(), {}, [], all, ITS);
  assert.equal((await alone.tune({ ppm: 1 })).ppm, 1, 'it holds with nobody to keep it');
  await alone.close();
});
test('a stage its record leaves out stays at rest, and nobody can ask for it', async () => {
  const d = await device();
  const r = await Usb.createUsbRadio(d, { gains: { lna: 39 } }, [], all, { ...ITS, rates: [4e6], switches: [] });
  const { params } = await r.status();
  assert.deepEqual([params.rate, params.lna, params.amp, fake.radio.amp], [4e6, 40, false, 0]);
  await assert.rejects(r.tune({ amp: true }), /unknown parameter: amp/);
  await r.close();
  const s = await Usb.createUsbRadio(await device(), {}, [], all, { ...ITS, rates: [2e6] });
  assert.equal((await s.status()).params.rate, 2e6, 'the only rate it has');
  await s.close();
});
test('it starts where the page was, stopped first, with nothing that transmits', async () => {
  revision = { content: 'abc' };
  const { d, r } = await radio({ freq: 99e6, rate: 20e6, lna: 39, gains: { lna: 7, vga: 21 }, switches: { amp: true }, tuner: 30 });
  assert.deepEqual(fake.log.filter((e) => e.request).slice(0, 10).map((e) => e.request), [14, 15, 1, 6, 7, 16, 19, 20, 17, 1]);
  assert.deepEqual([fake.log[1 + 2].value, sent(1).at(-1).value], [0, 1]);
  const s = await r.status();
  assert.deepEqual([s.params.freq, s.params.rate, s.params.lna, s.params.vga, s.params.amp], [99e6, 8e6, 8, 22, true]);
  assert.deepEqual(s.devices, [{ driver: 'webusb', label: 'HackRF One (USB)', version: '2024.02.1 (fake)', serial: '0000000000000000fake' }]);
  assert.deepEqual([s.revision, s.radio, r.board, r.usb], ['abc', { streaming: true, viewers: 0, listeners: 0, overflows: 0, crystal: { kept: true, error: null } }, 'HackRF One', true]);
  assert.deepEqual(d.asked.map((a) => [a.endpoint, a.length]), Array(4).fill([1, 262144]));
  revision = null;
  assert.equal((await r.status()).revision, 'dev');
  await r.close();
  assert.deepEqual([fake.radio.mode, d.opened, ear.closed], [0, false, 1]);
  const again = await radio({ rate: 4e6 });
  assert.equal((await again.r.status()).params.rate, 4e6);
  await again.r.close();
});
test('a device that is refused, or refuses, is given back', async () => {
  for (const [knobs, why] of [[{ noBulk: true }, /no bulk IN endpoint/], [{ board: 7 }, /board id 7 is not a HackRF One/], [{ fail: 14 }, /request 14 answered stall/], [{ fail: 16 }, /request 16 answered stall/],
    [{ refuseGain: true }, /refused a gain of 24 dB/]]) {
    fake.set(knobs);
    const d = await device();
    await assert.rejects(Usb.createUsbRadio(d, {}, [], all, ITS), why);
    assert.equal(d.opened, false, `${why}: it stays open`);
    fake.set(RESET);
  }
  // unplugged: nothing of it answers any more, and what is said is why it failed
  const gone = Object.assign(await device(), { claimInterface: async () => { throw new Error('unplugged'); }, close: async () => { throw new Error('gone'); } });
  await assert.rejects(Usb.open(gone), /^Error: unplugged$/);
});
test('what the radio sends is drawn, ten times a second, and counted', async () => {
  let now = 1000;
  mock.method(performance, 'now', () => now);
  const { d, r, tick } = await radio({ freq: 100e6, rate: 8e6, fft: 1024 });
  const seen = [];
  const off = r.connect((f) => seen.push(f), () => assert.fail('no failure'));
  tick();
  assert.equal(seen.length, 0, 'nothing came yet');
  for (let i = 0; i < 40; i++) await d.give();
  now += 1000;
  tick();
  const [f] = seen;
  assert.deepEqual(f.devices_need, [8e6, 100e6], 'why no device is read at this rate and centre');
  assert.deepEqual([f.seq, f.source, f.simulated, f.averages, f.devices, f.channel], [1, 'usb', false, 64, 'devices', null], 'no more is averaged than is drawn');
  assert.ok(Math.abs(f.peaks[0].hz - 101e6) < 8e3, String(f.peaks[0].hz));
  assert.deepEqual(f.usb, { bps: 40 * 65536, drops: 0 });
  assert.deepEqual(ear.offered[0], [65536, 8e6, 100e6]);
  off();
  await d.give();
  tick();
  assert.equal(seen.length, 1);
  await r.close();
});
test('a tuning sends only what changes, and a request that is refused leaves the page where the radio is', async () => {
  const { d, r, tick } = await radio({ freq: 100e6, listen: 100.5e6 });
  const seen = [];
  r.connect((f) => seen.push(f));
  await d.give();
  fake.log.length = 0;
  assert.equal((await r.tune({ stereo: false })).stereo, false);
  assert.equal(fake.log.length, 0);
  await d.give();
  assert.deepEqual([(await r.tune({ gains: { lna: 17 } })).lna, fake.radio.lna], [16, 16]);
  tick();
  assert.equal(seen.length, 1, 'a gain keeps the spectrum');
  await d.give();
  await r.tune({ fft: 2048 });
  tick();
  assert.equal(seen.length, 1, 'another transform starts anew');
  const p = await r.tune({ rate: 4e6, freq: 101e6, vga: 31, amp: true });
  assert.deepEqual([p.listen, p.vga, fake.radio], [100.5e6, 32, { ...fake.radio, rate: 4e6, freq: 101e6, filter: 2.5e6, vga: 32, amp: 1 }]);
  await assert.rejects(r.tune({ fft: 100 }), /fft must be one of/);
  fake.set({ refuseGain: true });
  await assert.rejects(r.tune({ freq: 120e6, lna: 8 }), /refused a gain of 8 dB/);
  for (let i = 0; i < 4 + 16; i++) await d.give(); // the four in flight, and 120 ms at 4 MS/s, are held back
  tick();
  assert.deepEqual([fake.radio.freq, seen.at(-1).freq, seen.at(-1).listen, seen.at(-1).gain.lna], [120e6, 120e6, 0, 16], 'the frame names the band it is of');
  await r.close();
});
test('what is received is the page\'s to choose: it starts with it, says what a request would come to, and refuses one made for an older plan', async () => {
  const { d, r } = await radio({ freq: 124e6, listen: 124.5e6, profile: 'waveglass.profile.analog.am.voice', parameters: { width: 6000 } });
  const { params, limits } = await r.status();
  assert.deepEqual([params.mode, params.width, limits.profiles], ['am', 6000, all.registry.profiles]);
  const was = await r.plan();
  fake.log.length = 0;
  const would = await r.plan({ mode: 'nfm' });
  assert.deepEqual([would.restarts, would.configuration, (await r.status()).params.mode, await r.plan()], [true, was.configuration, 'am', was]);
  assert.equal((await r.tune({ mode: 'nfm', expect: was.configuration })).mode, 'nfm');
  await assert.rejects(r.tune({ mode: 'wfm', expect: was.configuration }), /somebody tuned since/);
  await assert.rejects(r.tune({ freq: 125e6, mode: 'ssb' }), /mode must be one of wfm, nfm, am/);
  assert.deepEqual([fake.log.length, (await r.status()).params.freq, (await r.plan()).configuration], [0, 124e6, was.configuration + 1], 'the radio and the receiver, both or neither');
  // the radio refuses a gain after it took a frequency: the receiver stays the one it was
  fake.set({ refuseGain: true });
  await assert.rejects(r.tune({ freq: 125e6, lna: 8, mode: 'am' }), /refused a gain of 8 dB/);
  assert.deepEqual([(await r.status()).params.freq, (await r.status()).params.mode], [125e6, 'nfm']);
  await r.close();
  assert.equal(d.opened, false);
  fake.set(RESET);
  // a receiver of another radio, which this page does not know
  const other = await radio({ profile: 'local.profile.gone', parameters: {} });
  assert.equal((await other.r.status()).params.mode, 'wfm');
  await other.r.close();
});
test('a radio that is refused or closed holds no registry back', async () => {
  let users = 0;
  const counted = { ...all, registry: all.registry, uses: (fn) => { users += 1; const leave = all.uses(fn); return () => { users -= 1; leave(); }; } };
  fake.set({ fail: 16 });
  await assert.rejects(Usb.createUsbRadio(await device(), {}, [], counted, ITS), /request 16/);
  assert.equal(users, 0);
  fake.set(RESET);
  const r = await Usb.createUsbRadio(await device(), {}, [], counted, ITS);
  assert.equal(users, 1);
  await r.close();
  assert.equal(users, 0);
});
test('the receiver has eight blocks at most on their way, and what is dropped is counted, as proven', async () => {
  let plan; let onBlock; let onWorker;
  mock.method(window.WaveglassDsp, 'receive', (p, block, note, w) => { plan = p; onBlock = block; onWorker = w; return 'a source'; });
  for (const [[a, b, c], [got, lost], line] of guards('Usb', 'handed')) {
    const { d, r } = await radio({});
    assert.equal(r.audioSource(), 'a source');
    onBlock('q', 'p'); // nobody asked for the readings
    const read = [];
    r.onBlock = (...x) => read.push(x);
    await d.give(4096);
    const posted = []; let missing = 0;
    onWorker({ postMessage: (m, give) => { missing += m.lost; assert.equal(give[0], m.iq.buffer); assert.ok(m.at > 0 && m.at <= performance.now()); posted.push(m.iq.length); } });
    for (let i = 0; i < a; i++) await d.give(4096);
    for (let i = 0; i < b; i++) onBlock('q', 'p');
    for (let i = 0; i < c; i++) await d.give(4096);
    assert.deepEqual([posted.length, r.drops, read.length], [got, lost, b], line);
    // what was dropped is said with the next block that goes
    onBlock('q', 'p');
    await d.give(4096);
    assert.equal(missing, lost * posted[0] / 2, line);
    assert.equal((await r.status()).radio.listeners, 1);
    onWorker(null);
    await d.give(4096);
    assert.equal(posted.length, got + 1);
    await r.close();
  }
  const { r } = await radio({ freq: 100e6 });
  r.audioSource();
  assert.deepEqual([plan().offset, plan().how.values.stereo, plan().how.values.blend], [0, true, true], 'nothing chosen: the centre');
  await r.tune({ listen: 100.7e6, stereo: false, blend: false });
  assert.deepEqual([plan().offset, plan().listen, plan().how.values.stereo, plan().how.values.blend, plan().feed], [700000, 100.7e6, false, false, true]);
  await r.tune({ mode: 'nfm', parameters: { hang: 3000 } });
  assert.equal(plan().how.values.hang, 3000, 'how long its squelch stays open is told to the receiver too');
  await r.close();
});
test('a receiver that ends after another began leaves the other its samples', async () => {
  const ons = [];
  mock.method(window.WaveglassDsp, 'receive', (p, block, note, on) => { ons.push(on); });
  const { d, r } = await radio({});
  r.audioSource();
  r.audioSource();
  const got = [0, 0];
  ons.forEach((on, i) => on({ postMessage: () => { got[i] += 1; } })); // the heard one, then the unheard one
  ons[0](null);
  await d.give(4096);
  assert.deepEqual([got, (await r.status()).radio.listeners], [[0, 1], 1]);
  ons[1](null);
  await d.give(4096);
  assert.deepEqual([got, (await r.status()).radio.listeners], [[0, 1], 0]);
  await r.close();
});
test('a profile\'s rule for the floor holds the radio\'s frames against it, once its interpreter is there', async () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
  let tick;
  mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 9; });
  const own = await registry();
  const { id } = await own.install(String(read('docs/examples/profiles/one-flat-floor.rhai')), true);
  window.WaveglassDsp.rules = async () => new WebAssembly.Module(read('src/wasm/rhai.wasm'));
  const d = await device();
  const r = await Usb.createUsbRadio(d, { freq: 100e6, rate: 8e6, fft: 1024 }, [], own);
  await turn();
  await r.tune({ profile: id });
  const seen = [];
  r.connect((f) => seen.push(f), () => assert.fail('no failure'));
  for (let i = 0; i < 2; i++) { await d.give(); tick(); await turn(); }
  const [usual, flat] = seen;
  assert.deepEqual([usual.rules, flat.rules], Array(2).fill({ for: ['floor'], wrong: null }));
  assert.ok(new Set(usual.floors).size > 1, 'a curve until then');
  assert.equal(new Set(flat.floors).size, 1);
  assert.ok(Math.abs(flat.floor - usual.floor - 2) < 1.5, `${usual.floor} ${flat.floor}`);
  await r.close();
  delete window.WaveglassDsp.rules;
});
test('a stream that stalls is said once a tick to who looks, and one that is closed is no failure', async () => {
  const { d, r, tick } = await radio({});
  const said = [];
  r.connect(() => assert.fail('a frame'), (why) => said.push(why));
  await d.answer('stall');
  tick();
  assert.deepEqual(said, ['the radio stopped: the stream answered stall']);
  assert.equal((await r.status()).radio.streaming, false);
  await r.close();
  // a transfer that is answered while the page lets go is not looked at
  const d2 = await device();
  const o = await Usb.open(d2);
  const stop = o.start(() => assert.fail('taken'), () => assert.fail('no failure'));
  await turn();
  stop();
  await d2.give(16);
  await o.close();
  // opened again it has its configuration, and one without a serial number is a radio too
  const chosen = mock.method(d2, 'selectConfiguration');
  Object.defineProperty(d2, 'serialNumber', { value: undefined });
  const back = await Usb.open(d2);
  assert.deepEqual([back.serial, chosen.mock.callCount()], ['', 0]);
  await back.close();
  // unplugged: closing says nothing more
  const d3 = await device();
  const u = await Usb.open(d3);
  fake.set({ fail: 1 });
  for (const what of ['releaseInterface', 'close']) Object.defineProperty(d3, what, { value: async () => { throw new Error('gone'); } });
  await u.close();
});
test('whatever ends it ends at rest and in a bounded time, and nothing is made of what came before it settled (test/usb-rest.test.mjs, on a clock of its own)', () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['test/usb-rest.test.mjs'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  assert.equal(status, 0, `${stdout}${stderr}`);
});

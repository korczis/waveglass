// node test/usb-rest.test.mjs: the page's own radio on USB (src/usb.js) outside a browser, on the model of a
// HackRF (test/fake-hackrf.js): tunes are taken one after another, and nothing is made of samples from before the radio
// settled. Whatever ends it, a failure or its reader, ends with the amplifier off and in a bounded time, and it takes
// no setting after that. What it sends and hands over otherwise: test/usb.test.mjs.
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sent as symbols } from './symbols-air.mjs';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const wasm = (name) => readFileSync(join(ROOT, `src/wasm/${name}.wasm`));
const json = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));

// ---- a clock of its own: every timer comes at its time, in order, and none is waited for
let now = 0;
let timers = [];
let number = 0;
let busy = 0; // what truly takes time, and time stands meanwhile
const truly = (work) => { busy += 1; return work.finally(() => { busy -= 1; }); };
for (const k of ['compile', 'instantiate']) { const real = WebAssembly[k]; WebAssembly[k] = (...a) => truly(real(...a)); }
const later = (every) => (fn, ms = 0, ...args) => { number += 1; timers.push({ id: number, at: now + Math.max(0, ms), every: every && ms, fn, args }); return number; };
globalThis.setTimeout = later(false);
globalThis.setInterval = later(true);
globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers = timers.filter((t) => t.id !== id); };
performance.now = () => now;
Date.now = () => 1.8e12 + now;
(function run() { // what the last timer began is over before the next one comes
  setImmediate(() => setImmediate(() => {
    const [t] = timers.sort((a, b) => a.at - b.at || a.id - b.id);
    if (t && !busy) {
      now = Math.max(now, t.at);
      if (t.every) t.at += t.every; else timers.shift();
      t.fn(...t.args);
    }
    run();
  }));
})();
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---- as much of a browser as the radio needs
const plans = []; // what the receiver's Worker was told to receive
const heard = []; // the blocks the receiver's Worker got
let answers = null; // while the receiver's Worker is behind: what it has not said yet
const sent = []; // the numbers of the first samples the devices' Worker got
globalThis.window = globalThis;
globalThis.sessionStorage = { getItem: () => null };
globalThis.document = { querySelector: () => null, getElementById: () => ({ textContent: wasm('agdsp').toString('base64') }) };
globalThis.Worker = class {
  postMessage(data) {
    if (data.plan) plans.push(data.plan);
    if (!data.iq) return;
    if ('first' in data) sent.push(data.first); else heard.push(data.iq);
    const say = () => this.onmessage({ data: 'first' in data ? { said: null } : { frames: new Float32Array(0), quality: null, perf: null } });
    setImmediate(() => { if (answers && !('first' in data)) answers.push(say); else say(); });
  }
  terminate() {}
};
for (const f of ['bands', 'rules', 'profiles', 'gear/params', 'carrier', 'devices', 'whole', 'dsp', 'demo', 'gear/local', 'crystal', 'usb']) await import(`../src/${f}.js`);
await import('./fake-hackrf.js');

const fake = globalThis.__fakeHackrf;
const { createUsbRadio, SETTLE_MS, CONTROL_MS } = globalThis.WaveglassUsb;
const HACKRF = json('drivers/hackrf.json');
const LIMITS = { rates: HACKRF.browser[0].rates, freq: [HACKRF.freq.min, HACKRF.freq.max], gains: HACKRF.gains, switches: HACKRF.switches };
const RATE = 2e6;
const CENTRE = 99e6;
const BLOCK = 131072; // samples of one transfer
const IN_FLIGHT = 4; // transfers the page has asked for at any time
const calm = { fail: 0, times: 0, late: false, slow: 0, hang: 0, loose_ms: 0, refuseGain: false, stall: false };
const [device] = await navigator.usb.getDevices();
const { spectrum } = globalThis.WaveglassDsp;
let spectra = 0; // made and not freed
globalThis.WaveglassDsp.spectrum = (...a) => {
  const s = spectrum(...a);
  const { free } = s;
  spectra += 1;
  s.free = () => { spectra -= 1; s.free = () => lost.push(new Error('a spectrum is freed twice')); free(); };
  return s;
};
const lost = [];
process.on('unhandledRejection', (e) => lost.push(e));
let handed = 0; // samples the radio gave since it was last set to 0
const { transferIn } = device;
device.transferIn = (...a) => { const t = transferIn(...a); t.then((r) => { handed += r.data.byteLength / 2; }, () => {}); return t; };

async function open(start = {}) {
  fake.set(calm);
  const store = { getItem: () => null, setItem() {} };
  const all = await globalThis.WaveglassProfiles.local({ wasm: async () => wasm('profile'), rhai: async () => wasm('rhai'), storage: store });
  return createUsbRadio(device, { freq: CENTRE, rate: RATE, listen: 99.5e6, ...start }, json('server/protocols.json').protocols, all, LIMITS);
}
async function until(what, is) {
  for (const end = now + 5000; !is();) {
    if (now > end) throw new Error(`waited in vain for ${what}`);
    await wait(5);
  }
}
/** What `promise` comes to, or an error when it takes longer than `ms` of the clock. */
const within = (ms, what, promise) => Promise.race([promise, wait(ms).then(() => { throw new Error(`${what} takes longer than ${ms} ms`); })]);
/** The requests sent since `from`, as [number, value]. */
const requests = (from) => fake.log.slice(from).filter((e) => e.dir).map((e) => [e.request, e.dir === 'out' ? e.value : e.index]);
const REST = [[17, 0], [1, 0]];
const UNKNOWN = '; whether its amplifier is on is unknown: unplug the radio';
const atRest = () => [fake.radio.amp, fake.radio.mode].join() === '0,0';
/** The radio's own setting, in the page's words. */
const hardware = () => ({ freq: fake.radio.freq, rate: fake.radio.rate, lna: fake.radio.lna, vga: fake.radio.vga, amp: !!fake.radio.amp });
const told = async (source) => { const { freq, rate, lna, vga, amp } = (await source.status()).params; return { freq, rate, lna, vga, amp }; };
/** How much of a block is the carrier of a radio that has not settled: 60 when all of it is. */
function loose(i8) {
  let sum = 0;
  for (let i = 0; i < i8.length / 2; i++) sum += [i8[2 * i], i8[2 * i + 1], -i8[2 * i], -i8[2 * i + 1]][i & 3];
  return Math.abs(sum / (i8.length / 2));
}

let failed = 0;
async function check(name, fn) {
  try {
    await within(20000, 'this check', fn());
    assert.deepEqual(lost.splice(0), [], 'every refusal is heard');
    console.log('ok  ', name);
  } catch (e) {
    failed += 1;
    fake.unplug(); // whatever hangs ends here, not in the next check
    await wait(3000);
    lost.length = 0;
    console.log('FAIL', name, '\n    ', String(e.message).slice(0, 700));
  }
}
/** A check with an opened radio, which is closed whatever comes of it. */
const withRadio = (name, start, fn) => check(name, async () => {
  const source = await open(start);
  const states = [];
  const frames = [];
  source.connect((f) => frames.push(f), (text, over) => states.push([text, over]));
  try { await fn(source, { states, frames }); } finally { fake.set(calm); await source.close(); }
});
/** The same while its receiver runs. */
const listening = (name, fn) => withRadio(name, {}, async (source, seen) => {
  const end = new AbortController();
  const over = source.audioSource()(() => {}, end.signal);
  heard.length = 0;
  try { await until('the receiver to hear', () => heard.length); await fn(source, seen); } finally { end.abort(); await over; }
});

// ---- a receiver that falls behind
for (const [page, ms] of [['quick', 0], ['slow', 250]]) { // what the page needs for each transfer of 65 ms
  await listening(`on a ${page} page a receiver that falls behind has blocks dropped, and is given new ones once it answers`, async (source) => {
    const give = device.transferIn;
    device.transferIn = (...a) => give(...a).then((r) => { now += ms; return r; });
    try {
      let n = heard.length;
      await until('a dozen blocks', () => heard.length > n + 12);
      assert.equal(source.drops, 0, 'a page that is slow gives its receiver fewer blocks, and none is too many');
      answers = [];
      n = heard.length;
      await until('blocks to be dropped', () => source.drops > 3);
      assert.ok(answers.length <= 8 && heard.length - n <= 8, `${heard.length - n} blocks went to it`);
      const { drops } = source;
      const all = answers;
      answers = null;
      n = heard.length;
      for (const say of all) say();
      await until('new blocks for it', () => heard.length > n + 10);
      assert.equal(source.drops, drops);
    } finally { answers = null; device.transferIn = give; }
  });
}

// ---- a tune that fails midway
const ALL = { freq: 105e6, rate: 4e6, lna: 32, vga: 40, amp: true };
for (const [what, request] of [['rate', 6], ['filter', 7], ['frequency', 16], ['LNA gain', 19], ['VGA gain', 20], ['amplifier', 17]]) {
  await withRadio(`a tune that fails at the ${what} leaves the page where the radio is, and it goes on`, {}, async (source, { states, frames }) => {
    assert.deepEqual(hardware(), await told(source));
    fake.set({ fail: request, times: 1 });
    await assert.rejects(source.tune(ALL), new RegExp(`request ${request} answered stall`));
    assert.deepEqual(await told(source), hardware(), 'the page says what the radio took');
    const n = frames.length;
    await until('a frame after it', () => frames.length > n);
    assert.deepEqual(states, []);
    assert.deepEqual(await source.tune(ALL).then(() => hardware()), ALL, 'and takes the next one');
  });
}
await withRadio('two tunes at once are taken one after the other', {}, async (source) => {
  fake.set({ slow: 5 });
  await Promise.all([source.tune({ freq: 105e6, rate: 4e6 }), source.tune({ lna: 32 })]);
  assert.deepEqual(await told(source), hardware());
  assert.deepEqual([fake.radio.freq, fake.radio.rate, fake.radio.lna], [105e6, 4e6, 32]);
});
await withRadio('a radio unplugged in the middle of a tune is told as stopped', {}, async (source, { states }) => {
  fake.set({ slow: 20 });
  const tune = source.tune(ALL);
  setTimeout(() => fake.unplug(), 30);
  await assert.rejects(tune, /disconnected/);
  await until('the page to be told', () => states.length);
  assert.match(states[0][0], /^the radio stopped: /);
  assert.equal((await source.status()).radio.streaming, false);
});
await check('a radio that fails as it is opened is left with its amplifier off', async () => {
  const opening = open({ switches: { amp: true } });
  fake.set({ fail: 17, times: 1, late: true });
  await assert.rejects(opening, /request 17 answered stall/);
  assert.deepEqual([fake.radio.amp, fake.radio.mode], [0, 0]);
  await device.close();
});

// ---- nothing is made of what came before the radio settled
await check('the page waits as long as the radio\'s own thread', () => {
  assert.equal(SETTLE_MS, Number(/settle: ms\((\d+)\)/.exec(readFileSync(join(ROOT, 'native/radio/engine.rs'), 'utf8'))[1]));
});
for (const [what, update] of [['frequency', { freq: 99.2e6 }], ['rate', { rate: 4e6 }], ['frequency and gain', { freq: 99.2e6, lna: 32, vga: 40 }]]) {
  await listening(`another ${what}: neither the spectrum nor the sound has what came before it settled`, async (source, { frames }) => {
    fake.set({ loose_ms: 50, slow: 40 }); // and up to 65 ms of a transfer from before it
    heard.length = 0;
    const tune = source.tune(update);
    frames.length = 0;
    await tune;
    handed = 0;
    assert.deepEqual(heard.map(loose).filter((x) => x > 5), [], 'nothing while it was being set');
    heard.length = 0;
    frames.length = 0;
    await until('sound and a frame', () => heard.length > 1 && frames.length > 1);
    assert.deepEqual(heard.map(loose).filter((x) => x > 5), []);
    const { rate } = fake.radio;
    const carrier = fake.radio.freq + rate / 4;
    assert.deepEqual(frames.flatMap((f) => f.peaks).filter((p) => Math.abs(p.hz - carrier) < rate / 512 && p.db > -20), []);
    assert.equal(handed - heard.reduce((n, b) => n + b.length / 2, 0), IN_FLIGHT * BLOCK + 0.12 * rate, 'so many samples and no more');
  });
}
await listening('a tune that failed after the frequency has its samples held back too', async (source) => {
  fake.set({ loose_ms: 100, fail: 19, times: 1 });
  await assert.rejects(source.tune({ freq: 99.2e6, lna: 32 }), /request 19/);
  heard.length = 0;
  await until('sound', () => heard.length > 1);
  assert.deepEqual(heard.map(loose).filter((x) => x > 5), []);
});
await listening('a gain or a switch alone holds nothing back, while it is being set or after, failed or not', async (source, { frames }) => {
  const same = () => assert.equal(heard.reduce((n, b) => n + b.length / 2, 0), handed);
  heard.length = 0;
  handed = 0;
  fake.set({ slow: 80 });
  await source.tune({ lna: 32, amp: true });
  await until('sound while it was being set', () => heard.length > 0);
  same();
  fake.set({ fail: 20, times: 1 });
  await assert.rejects(source.tune({ lna: 16, vga: 40 }), /request 20/);
  frames.length = 0;
  const n = heard.length;
  await until('sound and a frame', () => heard.length > n + 1 && frames.length);
  same();
});
await listening('a gain set while the radio still settles does not cut that short, nor begin it again', async (source) => {
  await source.tune({ freq: 99.2e6 });
  heard.length = 0;
  handed = 0;
  await source.tune({ lna: 32 });
  await until('sound', () => heard.length > 1);
  assert.equal(handed - heard.reduce((n, b) => n + b.length / 2, 0), IN_FLIGHT * BLOCK + 0.12 * RATE);
});
await listening('another receiver, or the same tuning again, holds nothing back', async (source) => {
  await source.tune({ mode: 'nfm', listen: 99.4e6, freq: CENTRE, lna: 24 });
  heard.length = 0;
  handed = 0;
  await source.tune({ fft: 2048 });
  await until('sound', () => heard.length > 1);
  assert.equal(heard.reduce((n, b) => n + b.length / 2, 0), handed);
});
await withRadio('the devices\' receiver is told how many samples it did not get', { freq: 433.92e6, listen: 0 }, async (source) => {
  sent.length = 0;
  await until('a block for it', () => sent.length > 1);
  await source.tune({ freq: 433.8e6 });
  const last = sent.at(-1);
  const n = sent.length;
  await until('the next block', () => sent.length > n);
  assert.equal(sent[n] - last, (1 + IN_FLIGHT) * BLOCK + 0.12 * RATE);
  const from = sent.length;
  await source.tune({ lna: 32 });
  await until('blocks after another gain', () => sent.length > from + 2);
  assert.deepEqual(sent.slice(from + 1).map((x, i) => x - sent[from + i]), sent.slice(from + 1).map(() => 131072), 'none is missing');
});
await listening('what a transfer in flight already held when the retune came is not used', async (source) => {
  await wait(60); // most of a transfer of 65 ms is filled
  heard.length = 0;
  handed = 0;
  fake.set({ loose_ms: 50 });
  const { old } = fake;
  await source.tune({ freq: 99.2e6 });
  assert.ok(fake.old - old > 0.03 * RATE, `${fake.old - old} samples from before it`);
  await until('sound', () => heard.length > 2);
  assert.deepEqual(heard.map(loose).filter((x) => x > 5), []);
  assert.equal(handed - heard.reduce((n, b) => n + b.length / 2, 0), IN_FLIGHT * BLOCK + 0.12 * RATE);
});
/** The page answers nothing for `ms` as `request` is sent: the transfers in flight fill meanwhile, and wait. */
async function heldUp(request, ms, fn) {
  const { controlTransferOut } = device;
  device.controlTransferOut = function send(setup, data) { if (setup.request === request) now += ms; return controlTransferOut.call(this, setup, data); };
  try { await fn(); } finally { device.controlTransferOut = controlTransferOut; }
}
for (const [mega, ms] of [[2, 250], [8, 60], [10, 45]]) {
  await listening(`at ${mega} MS/s a page held up across a retune finds all its transfers full of what came before it, and uses none`, async (source, { frames }) => {
    await source.tune({ rate: mega * 1e6 });
    heard.length = 0;
    await until('sound', () => heard.length > 1);
    fake.set({ loose_ms: 50 });
    const { old } = fake;
    await heldUp(16, ms, () => source.tune({ freq: 99.2e6 }));
    assert.ok(fake.old - old > 3 * BLOCK, `${fake.old - old} samples from before it`);
    heard.length = 0;
    frames.length = 0;
    await until('sound and a frame', () => heard.length > 4 && frames.length > 1);
    assert.deepEqual(heard.map(loose).filter((x) => x > 5), []);
  });
}
await withRadio('the first frame of another frequency shows its station, though the page was held up', { freq: 98e6, rate: 8e6, listen: 0 }, async (source, { frames }) => {
  await until('a frame', () => frames.length);
  await heldUp(16, 250, () => source.tune({ freq: CENTRE, rate: RATE, fft: 2048 }));
  frames.length = 0;
  await until('a frame', () => frames.length);
  const [{ freq, rate, fft, peaks }] = frames;
  assert.deepEqual([freq, rate, fft], [CENTRE, RATE, 2048]);
  assert.ok(peaks.some((p) => Math.abs(p.hz - 99.5e6) < 60e3), `the station at 99.5 MHz: ${peaks.map((p) => p.hz)}`);
});
await listening('the sound\'s receiver is told of the gap after a retune, one that failed midway too, and of none after a gain', async (source) => {
  const epoch = () => plans.at(-1).epoch;
  const first = epoch();
  await source.tune({ lna: 32 });
  await wait(60);
  assert.equal(epoch(), first);
  fake.set({ fail: 19, times: 1 });
  await assert.rejects(source.tune({ freq: 99.2e6, lna: 24 }), /request 19/);
  await wait(60);
  assert.notEqual(epoch(), first);
});
// a receiver of points gives no sound, so what it is given is read where it is handed over, and by its plan
await listening('a receiver of points gets no sample from before a retune either, and is told of the gap before the first one after it', async (source) => {
  await source.tune({ mode: 'qpsk' });
  await wait(60);
  const { how, epoch } = plans.at(-1);
  assert.equal(how.block, 'waveglass.block.algoglyph.qpsk');
  fake.set({ loose_ms: 50 });
  const { old } = fake;
  await heldUp(16, 250, () => source.tune({ freq: 99.2e6 }));
  assert.ok(fake.old - old > 3 * BLOCK, `${fake.old - old} samples from before it`);
  heard.length = 0;
  await until('its first block', () => heard.length);
  assert.deepEqual([plans.at(-1).how, plans.at(-1).epoch, plans.at(-1).offset], [how, epoch + 1, 99.5e6 - 99.2e6]);
  await until('more of them', () => heard.length > 4);
  assert.deepEqual(heard.map(loose).filter((x) => x > 5), []);
});
/** The program of the receiver's Worker, run here: `self` is told what the page would send. */
async function program(said) {
  let source = '';
  const { Worker } = globalThis;
  globalThis.Worker = class { constructor(url) { source = truly(resolveObjectURL(url).text()); } };
  globalThis.WaveglassDsp.air();
  globalThis.Worker = Worker;
  const self = { postMessage: (m) => said.push(m) };
  new Function('self', await source)(self);
  return self;
}
const RECEIVERS = {
  'waveglass.block.receiver.am-voice': { width: 10000 },
  'waveglass.block.algoglyph.usb': { width: 2800 },
  'waveglass.block.algoglyph.qpsk': { 'symbol-rate': 4800, rolloff: 0.35 },
};
const AIR = Int8Array.from(symbols({ row: 'qpsk', table: [[707, 707], [-707, 707], [-707, -707], [707, -707]], rate: RATE, seconds: 0.1 }), (v) => Math.round(v * 128));
for (const [block, values] of Object.entries(RECEIVERS)) await check(`${block} begins anew after a gap, with nothing of what it had`, async () => {
  const said = [];
  const self = await program(said);
  const { receiver } = self.WaveglassDsp;
  let built = 0;
  self.WaveglassDsp.receiver = (...a) => { built += 1; return receiver(...a); };
  const how = { block, station: false, values };
  const plan = (epoch) => ({ feed: true, rate: RATE, offset: 0, listen: CENTRE, how, epoch });
  let at = 0;
  const hear = () => { at += 131072; return self.onmessage({ data: { iq: AIR.slice(at - 131072, at) } }); };
  await self.onmessage({ data: { module: await globalThis.WaveglassDsp.module(), plan: plan(1) } });
  await hear();
  await self.onmessage({ data: { plan: plan(1) } });
  await hear();
  assert.equal(built, 1);
  await self.onmessage({ data: { plan: plan(2) } });
  await hear();
  assert.deepEqual([built, said.length, said.filter((m) => m.error)], [2, 3, []]);
  if (!said[0].quality.symbols) return;
  // 33 ms of 4800 symbols a second are about 157 points, two blocks of them more than are kept
  const points = said.map((m) => m.quality.symbols.points.length / 2);
  assert.ok(points[0] < 170 && points[1] === self.WaveglassDsp.MOST && points[2] < 170, `the points kept: ${points}`);
});

// ---- the end of it: at rest, in a bounded time, and nothing set after it
const AMP = { switches: { amp: true } };
await check('closing switches the amplifier off, then the radio, and lets go of it', async () => {
  const source = await open(AMP);
  await wait(100);
  const from = fake.log.length;
  await source.close();
  assert.deepEqual([requests(from), atRest(), device.opened, spectra], [REST, true, false, 0]);
  await assert.rejects(source.tune({ amp: true }), { message: 'the radio was closed' });
  assert.deepEqual(requests(from), REST, 'a tune after it sends nothing');
});
for (const [when, ms, reached] of [['the rate', 20, 1], ['the frequency', 100, 3], ['the amplifier, its last,', 220, 6]]) {
  await check(`closing while a tune sets ${when} sends no other setting`, async () => {
    const source = await open();
    const from = fake.log.length;
    fake.set({ slow: 40 });
    const tune = source.tune(ALL);
    const queued = source.tune({ lna: 0, amp: true });
    const refused = Promise.all([tune, queued].map((t) => assert.rejects(t, { message: 'the radio was closed' })));
    await wait(ms);
    const closing = source.close();
    assert.deepEqual(requests(from).slice(-2), REST, 'asked before anything is waited for: the page may be going away');
    await closing;
    await refused;
    const sent = requests(from).filter(([request, value]) => !(request === 1 && value === 1)); // it begins to receive
    assert.deepEqual([sent.length, sent.slice(-2)], [reached + 2, REST]);
    assert.deepEqual([atRest(), device.opened, spectra], [true, false, 0]);
  });
}
await withRadio('a stream that stalls leaves the amplifier off', AMP, async (source, { states }) => {
  fake.set({ stall: true });
  await until('the page to be told', () => states.length);
  assert.deepEqual(states[0], ['the radio stopped: the stream answered stall', true]);
  assert.ok(atRest());
  const from = fake.log.length;
  await assert.rejects(source.tune({ amp: true }), { message: 'the stream answered stall' });
  assert.deepEqual(requests(from), []);
});
await withRadio('a stream that fails in the middle of a tune ends it: nothing else is set, and the amplifier is off', {}, async (source, { states }) => {
  const before = await told(source);
  await wait(10);
  const from = fake.log.length;
  fake.set({ stall: true, slow: 100 });
  await assert.rejects(source.tune(ALL), { message: 'the stream answered stall' });
  await until('the page to be told', () => states.length);
  const sent = requests(from);
  assert.deepEqual([sent.slice(-2), sent.filter(([r, v]) => r === 17 && v === 1)], [REST, []]);
  assert.deepEqual([await told(source), spectra, states[0][1]], [before, 1, true]);
});
await withRadio('a stream that fails during the last setting of a tune does not let it pass as accepted', {}, async (source) => {
  await wait(10);
  fake.set({ stall: true, slow: 400 });
  await assert.rejects(source.tune({ amp: true }), { message: 'the stream answered stall' });
  await until('the radio to rest', atRest);
  assert.equal((await told(source)).amp, false);
});
await withRadio('a stream that fails under a tune that then fails too leaves the amplifier off', AMP, async (source) => {
  await wait(10);
  const from = fake.log.length;
  fake.set({ stall: true, slow: 140, fail: 17, times: 1, late: true });
  await assert.rejects(source.tune({ lna: 32, amp: false }), { message: 'the stream answered stall' });
  await until('the radio to rest', atRest);
  await wait(1000);
  const sent = requests(from);
  assert.deepEqual([sent.filter(([r, v]) => r === 17 && v === 1).length, sent.slice(-2), atRest()], [0, REST, true]);
});

// ---- the amplifier is never said to be off when it may be on
/** What the page says of it: in its status and in the last frame. */
const said = async (source, frames) => [(await source.status()).params.amp, frames.at(-1).gain.amp];
for (const late of [false, true]) {
  const how = late ? 'refused, though it was done' : 'refused';
  for (const on of [true, false]) {
    await withRadio(`the amplifier ${on ? 'on' : 'off'}, ${how}: it is sent off, and off is what is said`, { switches: { amp: !on } }, async (source, { states, frames }) => {
      const from = fake.log.length;
      fake.set({ fail: 17, times: 1, late });
      await assert.rejects(source.tune({ amp: on }), { message: 'request 17 answered stall' });
      assert.deepEqual(requests(from).filter(([r]) => r === 17), [[17, Number(on)], [17, 0]]);
      frames.length = 0;
      await until('a frame', () => frames.length);
      assert.deepEqual([fake.radio.amp, ...await said(source, frames), states], [0, false, false, []]);
      assert.equal((await source.tune({ amp: true })).amp, true, 'and it takes the next one');
    });
    await withRadio(`the amplifier ${on ? 'on' : 'off'}, ${how}, and so is sending it off: the radio has stopped, its amplifier is unknown`, { switches: { amp: !on } }, async (source, { states, frames }) => {
      await until('a frame', () => frames.length);
      fake.set({ fail: 17, late });
      const why = `request 17 answered stall${UNKNOWN}`;
      await assert.rejects(source.tune({ freq: 105e6, amp: on }), { message: why });
      await until('the page to be told', () => states.length);
      assert.deepEqual(states[0], [`the radio stopped: ${why}`, true]);
      assert.equal((await source.status()).params.amp, null);
      await assert.rejects(source.tune({ lna: 32 }), { message: why });
    });
  }
}
await withRadio('the amplifier refused after the other settings were taken: they are shown, and it is off', {}, async (source, { states }) => {
  fake.set({ fail: 17, times: 1, late: true });
  await assert.rejects(source.tune(ALL), { message: 'request 17 answered stall' });
  assert.deepEqual([await told(source), hardware(), states], [{ ...ALL, amp: false }, { ...ALL, amp: false }, []]);
});
for (const on of [true, false]) {
  await withRadio(`the amplifier ${on ? 'on' : 'off'}, and no answer: it is unknown, though the settings before it were taken`, { switches: { amp: !on } }, async (source) => {
    fake.set({ hang: 17 });
    await assert.rejects(source.tune({ lna: 32, amp: on }), { message: `request 17 did not answer in time${UNKNOWN}` });
    assert.equal((await source.status()).params.amp, null);
  });
}
await withRadio('another setting refused says nothing against an amplifier that is known', AMP, async (source) => {
  const from = fake.log.length;
  fake.set({ fail: 20, times: 1 });
  await assert.rejects(source.tune({ vga: 40 }), { message: 'request 20 answered stall' });
  assert.deepEqual([(await source.status()).params.amp, requests(from).filter(([r]) => r === 17)], [true, []]);
});
await check('a radio that refuses its amplifier as it is opened is not opened, and it is said that it is unknown', async () => {
  const opening = open(AMP);
  fake.set({ fail: 17, late: true });
  await assert.rejects(opening, { message: `request 17 answered stall${UNKNOWN}` });
  assert.equal(device.opened, false);
});
await check('one that was unplugged has no power for it', async () => {
  const source = await open(AMP);
  fake.unplug();
  await source.close();
  assert.equal(source.amp, false);
});
await check('a radio opened after one whose amplifier was unknown begins with it off', async () => {
  const source = await open({ amp: null });
  assert.deepEqual([(await source.status()).params.amp, fake.radio.amp], [false, 0]);
  await source.close();
});
await check('after it was closed the driver says what is left to do: nothing, or to unplug it', async () => {
  const all = await globalThis.WaveglassProfiles.local({ wasm: async () => wasm('profile'), rhai: async () => wasm('rhai'), storage: { getItem: () => null, setItem() {} } });
  const driver = globalThis.WaveglassDrivers[0].make({ say: (s) => s, heard: (s) => s, tuning: async () => ({}), records: [], profiles: async () => all });
  for (const [knobs, left] of [[{}, ''], [{ fail: 17 }, UNKNOWN.slice(2)], [{ hang: 17 }, UNKNOWN.slice(2)]]) {
    fake.set(calm);
    const link = await driver.open(device, { settings: AMP, limits: LIMITS });
    fake.set(knobs);
    await link.close();
    assert.equal(link.left(), left);
  }
});
for (const [what, request] of [['rate', 6], ['frequency', 16], ['amplifier', 17]]) {
  await withRadio(`a request for the ${what} that is never answered stops the radio, and its late answer changes nothing`, {}, async (source, { states }) => {
    const before = await told(source);
    await wait(100);
    const from = fake.log.length;
    fake.set({ hang: request });
    const why = `request ${request} did not answer in time${request === 17 ? UNKNOWN : ''}`;
    const next = assert.rejects(source.tune({ lna: 0 }).then(() => source.tune(ALL)).then(() => source.tune({ vga: 0 })), { message: why });
    await within(2 * CONTROL_MS + 100, 'the refusal', next);
    await within(200, 'the word of it', until('the page to be told', () => states.length));
    assert.deepEqual(states[0], [`the radio stopped: ${why}`, true]);
    const sent = requests(from);
    assert.equal(sent.findIndex(([r]) => r === request), sent.length - 3, 'it is not set back');
    assert.deepEqual(sent.slice(-2), REST);
    const s = await told(source);
    fake.answer();
    await wait(100);
    assert.ok(atRest(), 'what waited behind it is done in its order');
    assert.deepEqual([requests(from).length, await told(source), { ...s, lna: before.lna }], [sent.length, s, { ...before, amp: request === 17 ? null : false }]);
    await assert.rejects(source.tune({ lna: 32 }), { message: why });
  });
}
await withRadio('an answer that comes as the time runs out is taken: a page held up finds both at once', {}, async (source, { states }) => {
  fake.set({ slow: CONTROL_MS });
  await source.tune({ lna: 32 });
  assert.deepEqual([fake.radio.lna, states], [32, []]);
});
await check('a radio that does not answer as it is brought to rest is told, and closed in a bounded time', async () => {
  const source = await open(AMP);
  const states = [];
  source.connect(() => {}, (text) => states.push(text));
  fake.set({ stall: true, hang: 17 });
  await until('the page to be told', () => states.length);
  assert.equal(states[0], `the radio stopped: the stream answered stall${UNKNOWN}`);
  assert.equal((await source.status()).params.amp, null);
  await within(CONTROL_MS + 100, 'closing', source.close());
  assert.deepEqual([device.opened, spectra], [false, 0]);
});
for (const [what, tune] of [['', false], [' nor to the tune before it', true]]) {
  await check(`closing does not wait for ever for a radio that does not answer to it${what}`, async () => {
    const source = await open(AMP);
    fake.set({ hang: tune ? 16 : 17 });
    const refused = tune && assert.rejects(source.tune({ freq: 105e6 }), /the radio was closed/);
    await wait(10);
    await within((tune ? 2 : 1) * CONTROL_MS + 100, 'closing', source.close());
    await refused;
    assert.deepEqual([device.opened, spectra], [false, 0]);
  });
}
await check('nor for a browser that does not let go of it', async () => {
  const { close, releaseInterface } = device;
  const source = await open();
  await wait(100);
  Object.assign(device, { close: () => new Promise(() => {}), releaseInterface: () => new Promise(() => {}) });
  try { await within(3 * CONTROL_MS + 100, 'closing', source.close()); } finally { Object.assign(device, { close, releaseInterface }); await device.close(); }
  assert.ok(atRest());
});
await check('a radio whose devices have no receiver is not opened, and its amplifier is off', async () => {
  const { apart } = globalThis.WaveglassDevices;
  globalThis.WaveglassDevices.apart = () => { throw new Error('no Worker here'); };
  try { await assert.rejects(open(AMP), { message: 'no Worker here' }); } finally { globalThis.WaveglassDevices.apart = apart; await device.close(); }
  assert.deepEqual([atRest(), spectra], [true, 0]);
});
await check('a radio that does not answer as it is opened is refused in a bounded time', async () => {
  const [{ make }] = globalThis.WaveglassDrivers;
  const all = await globalThis.WaveglassProfiles.local({ wasm: async () => wasm('profile'), rhai: async () => wasm('rhai'), storage: { getItem: () => null, setItem() {} } });
  const driver = make({ say: (s) => s, heard: (s) => s, tuning: async () => ({}), records: [], profiles: async () => all });
  for (const request of [14, 17]) {
    fake.set({ ...calm, hang: request });
    await within(2 * CONTROL_MS + 100, 'opening', assert.rejects(driver.open(device, { settings: {}, limits: LIMITS }), { message: `request ${request} did not answer in time${request === 17 ? UNKNOWN : ''}` }));
    assert.deepEqual([device.opened, spectra], [false, 0]);
  }
  fake.set(calm);
});
console.log(failed ? `${failed} FAILED` : 'usb: all passed');
process.exit(failed ? 1 : 0);

// node test/usb.test.mjs: the page's own radio on USB (src/usb.js) outside a browser, on the model of a
// HackRF (test/fake-hackrf.js): a tune is in force whole or not at all, whatever the radio answers
// midway, and nothing is made of samples from before the radio settled.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const wasm = (name) => readFileSync(join(ROOT, `src/wasm/${name}.wasm`));
const json = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));

// ---- as much of a browser as the radio needs
const heard = []; // the blocks the receiver's Worker got
const sent = []; // the numbers of the first samples the devices' Worker got
globalThis.window = globalThis;
globalThis.sessionStorage = { getItem: () => null };
globalThis.document = { querySelector: () => null, getElementById: () => ({ textContent: wasm('agdsp').toString('base64') }) };
globalThis.Worker = class {
  postMessage(data) {
    if (!data.iq) return;
    if ('first' in data) sent.push(data.first); else heard.push(data.iq);
    setImmediate(() => this.onmessage({ data: 'first' in data ? null : { frames: new Float32Array(0), quality: null, perf: null } }));
  }
  terminate() {}
};
for (const f of ['bands', 'profiles', 'gear/params', 'devices', 'dsp', 'demo', 'gear/local', 'usb']) await import(`../src/${f}.js`);
await import('./fake-hackrf.js');

const fake = globalThis.__fakeHackrf;
const { createUsbRadio, SETTLE_MS } = globalThis.WaveglassUsb;
const HACKRF = json('drivers/hackrf.json');
const LIMITS = { rates: HACKRF.browser[0].rates, freq: [HACKRF.freq.min, HACKRF.freq.max], gains: HACKRF.gains, switches: HACKRF.switches };
const RATE = 2e6;
const CENTRE = 99e6;
const calm = { fail: 0, times: 0, late: false, slow: 0, loose_ms: 0, refuseGain: false, stall: false };
const [device] = await navigator.usb.getDevices();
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
  for (const end = Date.now() + 30000; !is();) {
    if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
    await new Promise((r) => { setTimeout(r, 5); });
  }
}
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
  try { await fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, '\n    ', String(e.message).slice(0, 700)); }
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

// ---- a tune is whole
const ALL = { freq: 105e6, rate: 4e6, lna: 32, vga: 40, amp: true };
for (const [what, request] of [['rate', 6], ['filter', 7], ['frequency', 16], ['LNA gain', 19], ['VGA gain', 20], ['amplifier', 17]]) {
  await withRadio(`a tune that fails at the ${what} leaves the radio as it was told`, {}, async (source, { states, frames }) => {
    const before = await told(source);
    assert.deepEqual(hardware(), before);
    const { filter } = fake.radio;
    fake.set({ fail: request, times: 1, late: true });
    await assert.rejects(source.tune(ALL), new RegExp(`request ${request} answered stall`));
    assert.deepEqual(hardware(), before, 'the radio is where the page says');
    assert.equal(fake.radio.filter, filter);
    assert.deepEqual(await told(source), before);
    const n = frames.length;
    await until('a frame after it', () => frames.length > n);
    assert.deepEqual(states, [], 'it goes on');
    assert.deepEqual(await source.tune(ALL).then(() => hardware()), ALL, 'and takes the next one');
  });
}
await withRadio('a size of the spectrum there is none of is refused before the radio moves', {}, async (source, { frames }) => {
  const before = await told(source);
  await assert.rejects(source.tune({ ...ALL, fft: 1000 }), /a spectrum of 1000 samples refused/);
  assert.deepEqual([hardware(), await told(source)], [before, before]);
  const n = frames.length;
  await until('a frame after it', () => frames.length > n);
});
await withRadio('two tunes at once are taken one after the other', {}, async (source) => {
  fake.set({ slow: 5 });
  await Promise.all([source.tune({ freq: 105e6, rate: 4e6 }), source.tune({ lna: 32 })]);
  assert.deepEqual(await told(source), hardware());
  assert.deepEqual([fake.radio.freq, fake.radio.rate, fake.radio.lna], [105e6, 4e6, 32]);
});
await withRadio('a radio that cannot be set back is told as stopped, and its amplifier is off', { switches: { amp: true } }, async (source, { states, frames }) => {
  assert.equal(fake.radio.amp, 1);
  fake.set({ fail: 16 });
  const why = 'a tune failed midway and the radio could not be set back: request 16 answered stall';
  await assert.rejects(source.tune({ freq: 105e6, rate: 4e6 }), { message: why });
  assert.deepEqual([fake.radio.amp, fake.radio.mode], [0, 0]);
  await until('the page to be told', () => states.length);
  assert.deepEqual(states[0], [`the radio stopped: ${why}`, true]);
  const { streaming, error } = (await source.status()).radio;
  assert.deepEqual([streaming, error], [false, why]);
  const n = frames.length;
  const s = states.length;
  await until('it to be told again', () => states.length > s);
  assert.equal(frames.length, n, 'no frame of the old numbers');
  fake.set(calm);
  await assert.rejects(source.tune({ freq: 105e6 }), { message: why }, 'it takes nothing until it is opened again');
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
    fake.set({ loose_ms: 100, slow: 40 });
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
    assert.equal(handed - heard.reduce((n, b) => n + b.length / 2, 0), 0.12 * rate, 'so many samples and no more');
  });
}
await listening('a tune that was taken back has its samples held back too', async (source) => {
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
  assert.equal(handed - heard.reduce((n, b) => n + b.length / 2, 0), 0.12 * RATE);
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
  assert.equal(sent[n] - last, 131072 + 0.12 * RATE);
  const from = sent.length;
  await source.tune({ lna: 32 });
  await until('blocks after another gain', () => sent.length > from + 2);
  assert.deepEqual(sent.slice(from + 1).map((x, i) => x - sent[from + i]), sent.slice(from + 1).map(() => 131072), 'none is missing');
});
console.log(failed ? `${failed} FAILED` : 'usb: all passed');
process.exit(failed ? 1 : 0);

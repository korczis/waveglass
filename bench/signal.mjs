// What the modules on the signal's way cost (src/dsp.js, audio.js, usb.js, demo.js, remote.js), one line a
// figure, with the real wasm and a device, a sound card and a connection made up here: nothing is opened
// and nobody is asked. --check refuses a figure past its bound (exit 1). A figure is the processor's time,
// not the clock's: a machine that is busy with something else says nothing of this code. The receiver's bound
// is well under the tenth of a second it has; the others leave a slower machine an order or two.
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import '../src/cushion.js';
import '../src/hush.js';
import '../src/patience.js';
import '../src/devices.js';
import { how, kinds, registry } from '../test/receivers.mjs';
import { sent as symbols } from '../test/symbols-air.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url));
const { window } = new JSDOM(read('src/index.html').toString().replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://radio.example/' });
const { document } = window;
Object.assign(globalThis, { window, document });
for (const k of ['localStorage', 'sessionStorage', 'location']) Object.defineProperty(globalThis, k, { configurable: true, value: window[k] });
for (const k of ['WaveglassCushion', 'WaveglassHush', 'WaveglassPatience', 'WaveglassDevices', 'WaveglassBands', 'WaveglassProfiles', 'WaveglassFloor', 'WaveglassRules']) window[k] = globalThis[k];
for (const k of ['addEventListener', 'removeEventListener']) globalThis[k] = window[k].bind(window);
window.isSecureContext = true;
document.body.insertAdjacentHTML('beforeend', `<script id="agdsp-wasm" type="text/plain">${read('src/wasm/agdsp.wasm').toString('base64')}</script>`);
window.WaveglassDrivers = []; // src/gear/local.js: a driver adds itself
for (const f of ['gear/params', 'gear/types', 'gear/state', 'gear/page', 'panels/kit', 'unheard', 'radios', 'remote-keys', 'dsp', 'demo', 'crystal', 'usb', 'audio', 'remote']) await import(`../src/${f}.js`);
for (const k of ['WaveglassRadioRows', 'WaveglassRemoteKeys', 'WaveglassParams', 'WaveglassCrystal']) window[k] = globalThis[k];
const all = await registry();
const demo = window.WaveglassDemo.createDemo([], [], all);
const never = () => new Promise(() => {});
const nothing = () => {};
const turn = () => new Promise((r) => { setImmediate(r); });
let sink = 0;

// a broadcast in stereo with its names, 0.1 s of it, and a transfer of a radio's 8-bit samples
const Dsp = window.WaveglassDsp;
const x = await Dsp.load();
const RATE = 400000;
const sent = Dsp.transmitter(x, 'wfm', RATE, 0, -20, 880, 40000).setStereo(0).setRds(0xc0de, 10, 'SIM FM 3', 'hello').make(40000);
const rx = Dsp.receiver(x, how('wfm'), RATE, 0);
rx.setStereo(true);
const sideband = Dsp.receiver(x, how('usb'), RATE, 0);
const dense = Dsp.receiver(x, how('qam-64', { 'symbol-rate': 40000 }), RATE, 0);
const places = symbols({ row: 'qam-64', table: kinds.get('qam-64').table, rate: RATE, seconds: 0.1, symbolRate: 40000 });
const quiet = window.WaveglassUnheard(nothing);
const still = () => never;
const voice = Dsp.receiver(x, how('nfm', { squelch: 6, afc: 2000 }), RATE, 0);
const asks = window.WaveglassRules.of(new WebAssembly.Module(read('src/wasm/rhai.wasm')), window.WaveglassBands.asker)({ floor: 'higher(usual, median)' });
const looked = { floor: -80, floors: Array.from({ length: 33 }, (_, i) => -90 + i) };
const bytes = Int8Array.from({ length: 262144 }, (_, i) => 60 * Math.sin(i / 5) + (i % 3));
const spectrum = Dsp.spectrum(x, 4096);

// the ring of the AudioWorklet, from the text the page hands over, and the bytes of a server's sound
let program;
let Player;
Object.assign(globalThis, { sampleRate: 48000, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: nothing }; } }, registerProcessor: (_, kind) => { Player = kind; },
  Blob: class { constructor([text]) { program = text; } } });
const node = () => ({ gain: {}, port: {}, connect: (n) => n });
Object.assign(globalThis, { AudioWorkletNode: class { constructor() { return node(); } }, AudioContext: class { constructor() { Object.assign(this, { sampleRate: 48000, audioWorklet: { addModule: never } }); } createGain() { return node(); } createAnalyser() { return node(); } } });
Object.assign(URL, { createObjectURL: () => '', revokeObjectURL: nothing });
window.WaveglassAudio.createPlayer(never);
runInThisContext(program);
const ring = new Player();
const sound = new Float32Array(9600).fill(0.5);
const out = [[new Float32Array(4800), new Float32Array(4800)]];
for (let i = 0; i < 7; i++) ring.push(sound);
const pcm = new Uint8Array(19200);

// a HackRF that answers everything, and gives a transfer when it is asked to
const waiting = [];
const ok = (v) => ({ status: 'ok', data: new DataView(Uint8Array.of(v).buffer) });
const device = { open: nothing, selectConfiguration: nothing, claimInterface: nothing, releaseInterface: async () => { for (const yes of waiting.splice(0)) yes(ok(0)); }, close: async () => {},
  configuration: { configurationValue: 1, interfaces: [{ interfaceNumber: 0, alternates: [{ endpoints: [{ direction: 'in', type: 'bulk', endpointNumber: 1 }] }] }] },
  controlTransferOut: async () => ({ status: 'ok' }), controlTransferIn: async () => ok(2), transferIn: () => new Promise((yes) => { waiting.push(yes); }) };
window.WaveglassDevices = { apart: () => ({ offer: nothing, skip: nothing, heard: () => null, needs: () => null, close: nothing }) };
const HACKRF = JSON.parse(read('drivers/hackrf.json'));
const usb = await window.WaveglassUsb.createUsbRadio(device, {}, [], all, globalThis.WaveglassTypes.limits(HACKRF, HACKRF.browser[0]));
window.WaveglassDsp.receive = (plan, onBlock, onNote, onWorker) => onWorker({ postMessage: ({ iq }) => { sink += iq.length; onBlock(); } }); // a receiver that keeps up
usb.audioSource();
await turn();

const { synthSpectrum, findPeaks, rng, validate, DEFAULTS } = window.WaveglassDemo;
const { stations } = JSON.parse(read('sim/stations.json'));
const chance = rng(7);
const frame = JSON.stringify({ seq: 1, freq: 98e6, db: synthSpectrum(stations, DEFAULTS, 1024, chance) });

// a radio that answers at once, over a connection that stands as soon as it is asked for
let stream;
globalThis.RTCPeerConnection = class {
  createDataChannel(kind) {
    const c = { readyState: 'open', send(text) { const q = JSON.parse(text); queueMicrotask(() => c.onmessage({ data: JSON.stringify({ n: q.n, ok: { radio: {}, tune: true } }) })); }, close: nothing };
    if (kind === 'api') this.api = c; else stream = c;
    return c;
  }
  async createOffer() { return { sdp: 'a=fingerprint:sha-256 AA\r\na=candidate:1 typ srflx' }; }
  async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'complete'; queueMicrotask(() => queueMicrotask(() => this.onicegatheringstatechange())); }
  async setRemoteDescription() { setImmediate(() => this.api.onopen()); }
  async getStats() { return new Map([['a', { type: 'candidate-pair', nominated: true, state: 'succeeded', currentRoundTripTime: 0.02 }]]); }
  close() {}
};
globalThis.fetch = async (_, o) => ({ ok: true, json: async () => (o.method ? { sdp: 'a=fingerprint:sha-256 BB' } : { radios: [] }) });
let source;
const remotes = window.WaveglassRemotes({ $: (id) => document.getElementById(id), config: { rendezvous: 'https://meet.example', stun: [] }, say: String, word: String, heard: String,
  danger: nothing, select: globalThis.WaveglassRadioChoice(), join: async (s) => { source = s; }, leave: nothing, wants: () => null, changed: nothing });
await remotes.choose('attic', 'an invented key');
source.connect((f) => { sink += f.db.length; });

const FIGURES = [
  // ten times a second, while a station is heard
  { module: 'src/dsp.js', name: 'a tenth of a second of stereo received', bound: 60e6, rounds: 5, run: () => { sink += rx.frames(sent).length; } },
  { module: 'src/dsp.js', name: 'a tenth of a second of one sideband received', bound: 40e6, rounds: 5, run: () => { sink += sideband.frames(sent).length; } },
  { module: 'src/dsp.js', name: 'a tenth of a second of 64-QAM at 40000 symbols a second, and its points', bound: 60e6, rounds: 5, run: () => { dense.frames(places); sink += dense.symbols().symbols.points.length; } },
  // asked at every frame, begun at a retune
  { module: 'src/unheard.js', name: 'a source ended and another begun', bound: 300000, rounds: 500, run: (i) => { quiet.want(`${i % 2}`, still); quiet.want(`${i % 2}`, still); } },
  { module: 'src/dsp.js', name: 'a tenth of a second of a voice, with squelch, AFC and CTCSS', bound: 40e6, rounds: 5, run: () => { sink += voice.frames(sent).length; } },
  { module: 'src/rules.js', name: "a look's floor decided by an expression", bound: 5e6, rounds: 50, run: () => { sink += window.WaveglassRules.floors(asks, looked).value.length; } },
  { module: 'src/dsp.js', name: 'a transfer in the spectrum, and a frame of it', bound: 40e6, rounds: 5, run: () => { spectrum.feed(bytes); sink += spectrum.take(98e6, 8e6).peaks.length; } },
  { module: 'src/audio.js', name: 'a tenth of a second written to the ring and played', bound: 2e6, rounds: 50, run: () => { ring.push(sound); ring.process(null, out); sink += out[0][0][9]; } },
  { module: 'src/audio.js', name: 'a tenth of a second made floats', bound: 1e6, rounds: 100, run: () => { sink += window.WaveglassAudio.int16ToFloat(pcm, null, 2).samples.length; } },
  // sixty times a second at 8 MS/s
  { module: 'src/usb.js', name: 'a transfer taken', bound: 3e6, rounds: 20, run: async () => { waiting.shift()({ status: 'ok', data: new DataView(bytes.buffer) }); await turn(); } },
  // thirty times a second
  { module: 'src/demo.js', name: 'a spectrum of 1024 bins and its peaks', bound: 20e6, rounds: 50, run: () => { sink += findPeaks(synthSpectrum(stations, DEFAULTS, 1024, chance), 98e6, 8e6).peaks.length; } },
  { module: 'src/demo.js', name: 'a tuning checked', bound: 20000, rounds: 5000, run: (i) => { sink += validate(DEFAULTS, { freq: 98e6 + i, listen: 98.1e6 }).listen; } },
  // with the receiver asked of the registry, in wasm
  { module: 'src/demo.js', name: 'a tuning done', bound: 25e6, rounds: 50, run: async (i) => { sink += (await demo.tune({ freq: 98e6 + i, listen: 98.1e6, width: 151000 })).width; } },
  { module: 'src/remote.js', name: 'a frame from the radio handed on', bound: 1e6, rounds: 200, run: () => stream.onmessage({ data: frame }) },
  { module: 'src/remote.js', name: 'a question answered', bound: 300000, rounds: 200, run: async () => { sink += (await source.tune({ freq: 98e6 })).tune ? 1 : 0; } },
  { module: 'src/remote.js', name: 'a radio called with a key', bound: 20e6, rounds: 5, run: async () => { sink += await remotes.choose('attic', 'an invented key') ? 1 : 0; } },
];
let past = 0;
for (const { module, name, bound, rounds, run } of FIGURES) {
  const runs = [];
  for (let k = 0; k < 7; k += 1) {
    const t = process.cpuUsage();
    for (let i = 0; i < rounds; i += 1) { const p = run(i); if (p) await p; }
    const { user, system } = process.cpuUsage(t);
    runs.push(((user + system) * 1e3) / rounds);
  }
  const ns = runs.sort((a, b) => a - b)[3];
  if (ns > bound) past += 1;
  console.log(`${module}: ${name}: ${ns.toFixed(0)} ns of ${bound}${ns <= bound ? '' : '  <- past its bound'}`);
}
await usb.close();
window.close();
if (!Number.isFinite(sink)) throw new Error('nothing was computed');
process.exit(process.argv.includes('--check') && past ? 1 : 0);

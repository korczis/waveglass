// What the page's proven modules cost, one line a figure. --check refuses a figure past its bound
// (exit 1). A bound is about five times what a hosted CI runner needs, which is itself about five
// times what a workstation does: a loaded runner passes, and a loss of an order does not.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/auto-gain.js';
import '../src/cushion.js';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/flipper/air.js';
import '../src/gear/local.js';
import '../src/flipper/view.js';
import '../src/gear/state.js';
import '../src/gear/params.js';
import '../src/gear/page.js';
import '../src/bands.js';
import '../src/finder.js';
import { page as tiny } from '../test/tiny-dom.mjs';
import '../src/pan.js';
import '../src/patience.js';
import '../src/rows.js';
import '../src/survey.js';
import '../test/fake-flipper.js';
import { page as flipperPage } from '../test/fake-dom.mjs';
import '../src/order.js';
import '../src/steady.js';
import '../src/hush.js';
import '../src/flac.js';
import '../src/recorder.js';
import '../src/clip.js';
import '../src/setup-model.js';
import '../src/watch.js';

const { WaveglassCushion: cushion, WaveglassPan: pan, WaveglassAutoGain: gain, WaveglassRows: rows, WaveglassPatience: patience } = globalThis;
const ROUNDS = 200000;

/** Nanoseconds a call, the median of seven runs. */
async function cost(fn, rounds = ROUNDS) {
  const runs = [];
  for (let k = 0; k < 7; k++) {
    const t = performance.now();
    for (let i = 0; i < rounds; i++) { const p = fn(i); if (p) await p; }
    runs.push(((performance.now() - t) * 1e6) / rounds);
  }
  return runs.sort((a, b) => a - b)[3];
}

let sink = 0;
const order = globalThis.WaveglassOrder.create();
const steady = globalThis.WaveglassSteady();
const hush = globalThis.WaveglassHush({ rate: 48000 });
const SOUND = new Float32Array(1920).fill(0.5);
const AIR = Array.from({ length: 40 }, (_, i) => ({ hz: 87500000 + ((i * 17) % 40) * 200000, name: i % 5 ? `Radio ${i % 9}` : '', level: i % 13 }));
const hand = cushion(48000);
const wall = rows();
const STAGES = [{ id: 'lna', min: 0, max: 40, step: 8 }, { id: 'vga', min: 0, max: 62, step: 2 }];
const shown = { classList: { remove() { sink += 1; } } };
const arrived = new Function('document', readFileSync(fileURLToPath(new URL('../src/arrived.js', import.meta.url)), 'utf8'));
const { WaveglassFlipperWire: wire, WaveglassFlipperAir: air, WaveglassFlipperLink: open, WaveglassDrivers: [handheld], WaveglassGear: gear, WaveglassParams: params, WaveglassDevicesPage: devices, WaveglassLocal: local, WaveglassFinder: finder } = globalThis;
const BANDS = JSON.parse(readFileSync(fileURLToPath(new URL('../server/bands.json', import.meta.url)), 'utf8')).bands;
const PLACES = finder.index(BANDS);
globalThis.window = globalThis;
await import('../src/panels/kit.js');
await import('../src/bands-menu.js');
const tune = tiny({ 'pane-tune': { 'band-finder': { 'find-form': { 'find-band': {} }, 'band-ruler': {}, 'band-here': {}, 'find-state': {}, 'find-list': { }, 'bands-list': {} } } });
tune.$('find-list').hidden = true;
const menu = globalThis.WaveglassBandsMenu({ $: tune.$, say: (s) => s, word: (s) => s, esc: String, page: () => '', parse: () => 0, pick() {} });
menu.draw(BANDS);
const memory = await globalThis.WaveglassSurvey({ wasm: readFileSync(fileURLToPath(new URL('../src/wasm/survey.wasm', import.meta.url))), bands: [] });
const LOOK = { t: 1, freq: 98e6, rate: 8e6, floor: -90, db: Array(1024).fill(-90.5), peaks: Array.from({ length: 32 }, (_, k) => ({ hz: 98.1e6 + k * 1e5, db: -40 })) };
const model = globalThis.WaveglassSetupModel;
const watch = globalThis.WaveglassWatch.create();
const FRAME = { freq: 1e8, rate: 8e6, rbw: 1000, floor: -90, simulated: true, peaks: Array.from({ length: 40 }, (_, i) => ({ hz: 97e6 + i * 1e5, db: -20 - i })) };
const RADIOS = Array.from({ length: 32 }, (_, n) => ({ id: n ? `attic-${n + 1}` : 'attic', name: 'Attic', driver: 'sim', revision: n, start: { freq: 98e6 + n, gains: { lna: 24 } } }));
const TAKEN = RADIOS.map((r) => r.id);
const SCREEN = wire.main(1, wire.KIND.frame, wire.block(1, new Uint8Array(1024)));
const RECORDING = new TextEncoder().encode(`Frequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: RAW\n${'RAW_Data: 97 -2250 65\n'.repeat(2000)}`);
const flipper = globalThis.fakeFlipper();
await flipper.port.open({ baudRate: 230400 });
const link = await open(flipper.port);
const pane = flipperPage(['ok']);
globalThis.document = pane.document;
globalThis.addEventListener = () => {};
const PANE = { $: pane.$, say: (t) => t, heard: (t) => t, danger() {} };
const BAND = [gear.SPECTRUM];
const DEVICES = Array.from({ length: 20 }, (_, i) => ({ id: `a:${i}`, name: `Radio ${i}`, can: BAND }));
const KNOWN = gear.next(gear.next(gear.START, { type: 'seen', way: 'a', devices: DEVICES }), { type: 'open', id: 'a:7' });
const list = devices.make();
list.way('a', { choose() {} });
list.gear.send({ type: 'seen', way: 'a', devices: DEVICES });
const GAIN = { key: 'gain', kind: 'range', min: 0, max: 62, step: 0.5 };
const HERE = { gear: list.gear, put() {}, drivers: [handheld], browser: {}, context: PANE, say: (t) => t };
const recorder = globalThis.WaveglassRecorder;
const SPEECH = Int16Array.from({ length: 8192 }, (_, i) => 6000 * Math.sin((i >> 1) / 40) + ((i * 7919) % 97));
const control = () => Object.assign(new EventTarget(), { setAttribute() {}, classList: { toggle() {} } });
const CLIP = { $: control, say: (t) => t, rate: 48000, channels: 2, player: () => null, board: { get: () => 'wav' } };
export const FIGURES = [
  // each move of the pointer, 120 a second
  { module: 'src/pan.js', name: 'a move along the band', bound: 500, run: (i) => { sink += pan.along({ centre: 99e6 + i * 10, rate: 2400000, listen: 99200000, lo: 24e6, hi: 1766e6, step: 100000, guard: 150000, dir: 1 }).freq; } },
  { module: 'src/pan.js', name: 'a move inside a zoom', bound: 500, run: (i) => { sink += pan.inZoom([20, 60], (i % 100) / 100).rest; } },
  // each frame, 30 a second
  { module: 'src/rows.js', name: 'the rows of a frame', bound: 500, run: (i) => { sink += wall.of(1.7667e9 + i * 0.0334); } },
  // each 128 samples of sound, 375 a second, on the audio thread
  { module: 'src/cushion.js', name: 'a block of audio', bound: 500, run: (i) => { sink += hand.excess(i % 60000); if (hand.ready(i % 60000)) hand.played(128); if (i % 997 === 0) hand.dry(); } },
  // once a search
  { module: 'src/auto-gain.js', name: 'the levels of two stages', bound: 60000, run: () => { sink += gain.levels(STAGES).length; }, rounds: 2000 },
  // once an attempt to reach a radio, twelve seconds apart
  { module: 'src/patience.js', name: 'the pause before the next call', bound: 500, run: (i) => { sink += patience.pause(i % 9, i % 1000); } },
  // each look, 10 a second, and what the open panel asks once a second
  { module: 'src/survey.js', name: 'a look remembered', bound: 10e6, run: () => memory.see(LOOK), rounds: 100 },
  { module: 'src/survey.js', name: 'the signals of a band', bound: 20e6, run: () => { sink += memory.ask('emissions', { limit: 100 }).emissions.length; }, rounds: 50 },
  // each change of the Flipper's screen, some 20 a second
  { module: 'src/flipper/wire.js', name: 'a frame of the screen read', bound: 100000, run: () => { sink += wire.framer()(SCREEN).length; }, rounds: 2000 },
  // once a file
  { module: 'src/flipper/air.js', name: 'what a recording says of itself', bound: 100000, run: () => { sink += air(null).facts(RECORDING).mhz; }, rounds: 2000 },
  // each request, the model's own answer included
  { module: 'src/flipper/link.js', name: 'a request and its answer', bound: 2000000, run: async () => { sink += (await link.power()).charge_level.length; }, rounds: 200 },
  // each row of the list, ten times a second
  { module: 'src/steady.js', name: 'may a row go', bound: 2000, run: (i) => { sink += steady.gone(i % 40, 100) ? 1 : 0; } },
  // each 20 ms of sound
  { module: 'src/hush.js', name: 'a block let through', bound: 20000, run: () => { sink += hush.pass(SOUND)[0]; } },
  // 85 ms of stereo sound while it is recorded as FLAC
  { module: 'src/flac.js', name: 'a block of 4096 frames packed', bound: 20000000, run: () => { sink += globalThis.WaveglassFlac({ rate: 48000, channels: 2 }).write(SPEECH)[0].length; }, rounds: 40 },
  // once a recording
  { module: 'src/recorder.js', name: 'the head of a WAV', bound: 50000, run: (i) => { sink += recorder.wavHead({ n: i * 4, rate: 48000, channels: 2, bits: 16 }).byteLength; }, rounds: 20000 },
  // once a page
  { module: 'src/clip.js', name: 'the recorder made ready', bound: 200000, run: () => { sink += globalThis.WaveglassClip(CLIP) ? 1 : 0; }, rounds: 200 },
  // three times a second while the board of stations is open
  { module: 'src/order.js', name: 'forty stations put in order', bound: 1000000, run: () => { sink += order.arrange(AIR, 'name').length; }, rounds: 500 },
  // once a page
  { module: 'src/flipper/view.js', name: 'the driver made ready', bound: 200000, run: () => { handheld.make(PANE); sink += 1; }, rounds: 2000 },
  // each frame of the spectrum, ten a second, and each second of the clock
  { module: 'src/gear/state.js', name: 'a second of twenty devices', bound: 100000, run: () => { sink += gear.next(KNOWN, { type: 'tick' }).devices.length; }, rounds: 5000 },
  // each move of a slider
  { module: 'src/gear/params.js', name: 'a value put on its step', bound: 5000, run: (i) => { sink += params.snap(GAIN, (i % 700) / 10); } },
  // each change of a device
  { module: 'src/gear/page.js', name: 'the picture of twenty devices', bound: 500000, run: () => { sink += list.picture().groups.length; }, rounds: 2000 },
  // once a page
  { module: 'src/gear/local.js', name: 'the drivers made ready', bound: 200000, run: () => { sink += local(HERE).ways().length; }, rounds: 2000 },
  // three times a second
  { module: 'src/bands-menu.js', name: 'the bands and what is on the air', bound: 2000000, run: (i) => { menu.paint({ here: 'marine-vhf', dial: 156e6 + i, reach: [24e6, 1766e6], channels: [] }); sink += 1; }, rounds: 200 },
  // each letter typed
  { module: 'src/finder.js', name: 'a word looked up in every channel', bound: 5000000, run: () => { sink += finder.find(PLACES, 'marine dis').length; }, rounds: 500 },
  // once a page
  { module: 'src/setup-model.js', name: 'an id beside 32 radios', bound: 60000, run: () => { sink += model.idOf('Attic', TAKEN).length; }, rounds: 2000 },
  { module: 'src/setup-model.js', name: 'an import of 32 radios told', bound: 6e6, run: () => { sink += model.plan(RADIOS, RADIOS).length; }, rounds: 50 },
  { module: 'src/watch.js', name: 'a frame of 40 peaks taken', bound: 200000, run: () => watch.take(FRAME), rounds: 2000 },
  { module: 'src/arrived.js', name: 'the parts shown', bound: 500, run: () => arrived({ getElementById: () => shown }) },
];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let past = 0;
  for (const f of FIGURES) {
    const ns = await cost(f.run, f.rounds);
    const holds = ns <= f.bound;
    if (!holds) past += 1;
    console.log(`${f.module}: ${f.name}: ${ns.toFixed(0)} ns of ${f.bound}${holds ? '' : '  <- past its bound'}`);
  }
  if (!Number.isFinite(sink)) throw new Error('nothing was computed');
  if (process.argv.includes('--check') && past) process.exit(1);
}

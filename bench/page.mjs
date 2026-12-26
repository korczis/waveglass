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
import '../src/flipper/view.js';
import '../src/pan.js';
import '../test/fake-flipper.js';
import { page as flipperPage } from '../test/fake-dom.mjs';
import '../src/patience.js';
import '../src/order.js';
import '../src/steady.js';
import '../src/hush.js';
import '../src/flac.js';
import '../src/recorder.js';
import '../src/clip.js';

const { WaveglassCushion: cushion, WaveglassPan: pan, WaveglassAutoGain: gain, WaveglassPatience: patience } = globalThis;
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
const STAGES = [{ id: 'lna', min: 0, max: 40, step: 8 }, { id: 'vga', min: 0, max: 62, step: 2 }];
const shown = { classList: { remove() { sink += 1; } } };
const arrived = new Function('document', readFileSync(fileURLToPath(new URL('../src/arrived.js', import.meta.url)), 'utf8'));
const { WaveglassFlipperWire: wire, WaveglassFlipperAir: air, WaveglassFlipperLink: open, WaveglassFlipperView: view } = globalThis;
const FRAME = wire.main(1, wire.KIND.frame, wire.block(1, new Uint8Array(1024)));
const RECORDING = new TextEncoder().encode(`Frequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: RAW\n${'RAW_Data: 97 -2250 65\n'.repeat(2000)}`);
const flipper = globalThis.fakeFlipper();
await flipper.port.open({ baudRate: 230400 });
const link = await open(flipper.port);
const pane = flipperPage(['ok']);
globalThis.document = pane.document;
globalThis.addEventListener = () => {};
const recorder = globalThis.WaveglassRecorder;
const SPEECH = Int16Array.from({ length: 8192 }, (_, i) => 6000 * Math.sin((i >> 1) / 40) + ((i * 7919) % 97));
const control = () => Object.assign(new EventTarget(), { setAttribute() {}, classList: { toggle() {} } });
const CLIP = { $: control, say: (t) => t, rate: 48000, channels: 2, player: () => null, board: { get: () => 'wav' } };
const PANE = { $: pane.$, say: (t) => t, heard: (t) => t, danger() {}, serial: flipper.serial };
export const FIGURES = [
  // each move of the pointer, 120 a second
  { module: 'src/pan.js', name: 'a move along the band', bound: 500, run: (i) => { sink += pan.along({ centre: 99e6 + i * 10, rate: 2400000, listen: 99200000, lo: 24e6, hi: 1766e6, step: 100000, guard: 150000, dir: 1 }).freq; } },
  { module: 'src/pan.js', name: 'a move inside a zoom', bound: 500, run: (i) => { sink += pan.inZoom([20, 60], (i % 100) / 100).rest; } },
  // each 128 samples of sound, 375 a second, on the audio thread
  { module: 'src/cushion.js', name: 'a block of audio', bound: 500, run: (i) => { sink += hand.excess(i % 60000); if (hand.ready(i % 60000)) hand.played(128); if (i % 997 === 0) hand.dry(); } },
  // once a search
  { module: 'src/auto-gain.js', name: 'the levels of two stages', bound: 60000, run: () => { sink += gain.levels(STAGES).length; }, rounds: 2000 },
  // each change of the Flipper's screen, some 20 a second
  { module: 'src/flipper/wire.js', name: 'a frame of the screen read', bound: 100000, run: () => { sink += wire.framer()(FRAME).length; }, rounds: 2000 },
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
  { module: 'src/flipper/view.js', name: 'the pane made ready', bound: 200000, run: () => { view(PANE); sink += 1; }, rounds: 2000 },
  // once an attempt to reach a radio, twelve seconds apart
  { module: 'src/patience.js', name: 'the pause before the next call', bound: 500, run: (i) => { sink += patience.pause(i % 9, i % 1000); } },
  // once a page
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

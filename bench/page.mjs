// What the page's proven modules cost, one line a figure. --check refuses a figure past its bound
// (exit 1). A bound is about five times what a hosted CI runner needs, which is itself about five
// times what a workstation does: a loaded runner passes, and a loss of an order does not.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/auto-gain.js';
import '../src/cushion.js';
import '../src/pan.js';
import '../src/rows.js';
import '../src/bands.js';
import '../src/survey.js';
import '../src/patience.js';
import '../src/setup-model.js';
import '../src/watch.js';

const { WaveglassCushion: cushion, WaveglassPan: pan, WaveglassAutoGain: gain, WaveglassRows: rows, WaveglassPatience: patience } = globalThis;
const ROUNDS = 200000;

/** Nanoseconds a call, the median of seven runs. */
function cost(fn, rounds = ROUNDS) {
  const runs = [];
  for (let k = 0; k < 7; k++) {
    const t = performance.now();
    for (let i = 0; i < rounds; i++) fn(i);
    runs.push(((performance.now() - t) * 1e6) / rounds);
  }
  return runs.sort((a, b) => a - b)[3];
}

let sink = 0;
const hand = cushion(48000);
const wall = rows();
const STAGES = [{ id: 'lna', min: 0, max: 40, step: 8 }, { id: 'vga', min: 0, max: 62, step: 2 }];
const shown = { classList: { remove() { sink += 1; } } };
const arrived = new Function('document', readFileSync(fileURLToPath(new URL('../src/arrived.js', import.meta.url)), 'utf8'));
const memory = await globalThis.WaveglassSurvey({ wasm: readFileSync(fileURLToPath(new URL('../src/wasm/survey.wasm', import.meta.url))), bands: [] });
const LOOK = { t: 1, freq: 98e6, rate: 8e6, floor: -90, db: Array(1024).fill(-90.5), peaks: Array.from({ length: 32 }, (_, k) => ({ hz: 98.1e6 + k * 1e5, db: -40 })) };
const model = globalThis.WaveglassSetupModel;
const watch = globalThis.WaveglassWatch.create();
const FRAME = { freq: 1e8, rate: 8e6, rbw: 1000, floor: -90, simulated: true, peaks: Array.from({ length: 40 }, (_, i) => ({ hz: 97e6 + i * 1e5, db: -20 - i })) };
const RADIOS = Array.from({ length: 32 }, (_, n) => ({ id: n ? `attic-${n + 1}` : 'attic', name: 'Attic', driver: 'sim', revision: n, start: { freq: 98e6 + n, gains: { lna: 24 } } }));
const TAKEN = RADIOS.map((r) => r.id);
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
  // each look, 10 a second, and what the open panel asks once a second
  { module: 'src/survey.js', name: 'a look remembered', bound: 10e6, run: () => memory.see(LOOK), rounds: 100 },
  { module: 'src/survey.js', name: 'the signals of a band', bound: 20e6, run: () => { sink += memory.ask('emissions', { limit: 100 }).emissions.length; }, rounds: 50 },
  // once an attempt to reach a radio, twelve seconds apart
  { module: 'src/patience.js', name: 'the pause before the next call', bound: 500, run: (i) => { sink += patience.pause(i % 9, i % 1000); } },
  // once a page
  { module: 'src/setup-model.js', name: 'an id beside 32 radios', bound: 60000, run: () => { sink += model.idOf('Attic', TAKEN).length; }, rounds: 2000 },
  { module: 'src/setup-model.js', name: 'an import of 32 radios told', bound: 6e6, run: () => { sink += model.plan(RADIOS, RADIOS).length; }, rounds: 50 },
  { module: 'src/watch.js', name: 'a frame of 40 peaks taken', bound: 200000, run: () => watch.take(FRAME), rounds: 2000 },
  { module: 'src/arrived.js', name: 'the parts shown', bound: 500, run: () => arrived({ getElementById: () => shown }) },
];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let past = 0;
  for (const f of FIGURES) {
    const ns = cost(f.run, f.rounds);
    const holds = ns <= f.bound;
    if (!holds) past += 1;
    console.log(`${f.module}: ${f.name}: ${ns.toFixed(0)} ns of ${f.bound}${holds ? '' : '  <- past its bound'}`);
  }
  if (!Number.isFinite(sink)) throw new Error('nothing was computed');
  if (process.argv.includes('--check') && past) process.exit(1);
}

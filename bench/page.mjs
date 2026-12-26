// What the page's proven modules cost, one line a figure. --check refuses a figure past its bound
// (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss. The hosted runners
// differ twofold: one block of audio took 58 ns on one and 123 on another, of the same code.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/auto-gain.js';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';
import '../src/tree.js';
import '../src/band-tree.js';
import '../src/cushion.js';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/flipper/air.js';
import '../src/flipper/view.js';
import '../src/pan.js';
import '../test/fake-flipper.js';
import { page as flipperPage } from '../test/fake-dom.mjs';
import '../src/patience.js';

const { WaveglassCushion: cushion, WaveglassPan: pan, WaveglassAutoGain: gain, WaveglassPatience: patience } = globalThis;
const ROUNDS = 200000;

/** Nanoseconds a call, the fastest of seven runs: what else a machine does only ever adds to a run, so the
 *  fastest is nearest to what the code costs, and a slower code is slower in every one. */
async function cost(fn, rounds = ROUNDS) {
  const runs = [];
  for (let k = 0; k < 7; k++) {
    const t = performance.now();
    for (let i = 0; i < rounds; i++) { const p = fn(i); if (p) await p; }
    runs.push(((performance.now() - t) * 1e6) / rounds);
  }
  return Math.min(...runs);
}

let sink = 0;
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
const PANE = { $: pane.$, say: (t) => t, heard: (t) => t, danger() {}, serial: flipper.serial };
const BAND_ROWS = JSON.parse(readFileSync(fileURLToPath(new URL('../server/bands.json', import.meta.url)), 'utf8')).bands;
const BAND_WORDS = { say: (t) => t, word: (t) => t, esc: (t) => t, modes: { wfm: { label: 'WFM' }, nfm: { label: 'NFM' }, am: { label: 'AM' } }, limits: [24e6, 1766e6] };
const PLAN = JSON.parse(readFileSync(fileURLToPath(new URL('../server/allocations/cz.json', import.meta.url)), 'utf8'));
const EVERY_BAND = [...BAND_ROWS, ...globalThis.WaveglassAllocations.views(PLAN, 'cs', BAND_ROWS)];
const TREE = globalThis.WaveglassTree.create(globalThis.WaveglassBandTree.source(PLAN, { lang: 'cs' }), { lang: 'cs' });
const BRANCHES = TREE.branches(EVERY_BAND);
const TREE_WORDS = { esc: (t) => t, row: (leaf) => globalThis.WaveglassBandList.rows([leaf.item], BAND_WORDS) };
const BAND_SIGNALS = Array.from({ length: 40 }, (_, i) => ({ hz: 94e6 + i * 2e5 }));
export const FIGURES = [
  // each change of the frequency
  { module: 'src/allocations.js', name: 'what one frequency is for', bound: 200000, run: (i) => { sink += globalThis.WaveglassAllocations.ask(PLAN, 1e6 + (i * 7919e3) % 5.9e9, 6250).uses.length; }, rounds: 5000 },
  // once, as the page starts
  { module: 'src/allocations.js', name: 'a view for every band of the plan', bound: 60e6, run: () => { sink += globalThis.WaveglassAllocations.views(PLAN, 'en', BAND_ROWS).length; }, rounds: 20 },
  // each frame, thirty a second at most: every band asked what is heard in it
  { module: 'src/band-list.js', name: 'the signals of every band', bound: 100000, run: (i) => { for (const b of BAND_ROWS) sink += globalThis.WaveglassBandList.heard(b, BAND_SIGNALS, { freq: 98e6 + i, rate: 8e6 }) || 0; }, rounds: 5000 },
  // once a radio is chosen
  { module: 'src/tree.js', name: 'the tree of every band', bound: 20e6, run: () => { sink += TREE.branches(EVERY_BAND).length; }, rounds: 50 },
  { module: 'src/tree.js', name: 'the tree drawn', bound: 20e6, run: () => { sink += globalThis.WaveglassTree.html(BRANCHES, TREE_WORDS).length; }, rounds: 100 },
  { module: 'src/tree.js', name: 'a search as it is typed', bound: 20e6, run: () => { sink += TREE.search(EVERY_BAND, 'letectvi 124').length; }, rounds: 50 },
  { module: 'src/band-tree.js', name: 'the signals under every branch', bound: 2e6, run: (i) => { for (const n of BRANCHES) sink += globalThis.WaveglassBandTree.heard(n.items, BAND_SIGNALS, { freq: 98e6 + i, rate: 8e6 }) || 0; }, rounds: 500 },
  { module: 'src/band-list.js', name: 'the list of bands drawn', bound: 500000, run: () => { sink += globalThis.WaveglassBandList.rows(BAND_ROWS, BAND_WORDS).length; }, rounds: 2000 },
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

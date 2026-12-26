// What the page's modules of state and place cost (addresses, bands, signals, the scan, the panes),
// one line a figure, the ones that draw over jsdom, which is slower than a browser. --check refuses a
// figure past its bound (exit 1). A bound is some 25 times what a workstation needs: a loaded CI
// runner passes, and a loss of two orders does not.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import '../src/activity.js';
import '../src/bands.js';
import '../src/pan.js';
import '../src/scanner.js';
import '../src/stations.js';
import '../src/steady.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const { window } = new JSDOM(read('src/index.html').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' });
Object.assign(globalThis, { window, document: window.document });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: window.localStorage });
window.WaveglassScanner = globalThis.WaveglassScanner;
for (const f of ['panels/kit', 'radios', 'address', 'signals', 'tuner', 'memories']) await import(`../src/${f}.js`);

const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const nothing = () => {};
let sink = 0;
const { bands } = JSON.parse(read('server/bands.json'));
const fm = bands.find((b) => b.id === 'fm-broadcast');
const pmr = bands.find((b) => b.id === 'pmr446');
const script = { label: 'PMR', mhz: 446.1, mode: 'nfm', plan: pmr.plan };
const schema = JSON.parse(read('server/band.schema.json'));
const PEAKS = Array.from({ length: 40 }, (_, i) => ({ hz: 94.1e6 + i * 2e5, db: -30 - (i % 7) }));
const frame = { freq: 98e6, rate: 8e6, bins: 1024, floor: -90, simulated: true, listen: 0, stations: [], db: Array.from({ length: 1024 }, (_, i) => -90 + (i % 40 ? 0 : 50)), peaks: PEAKS };
const SIGNALS = PEAKS.map((p) => ({ hz: p.hz, level: 40, live: true, station: null }));
const air = globalThis.WaveglassStations.create();
const act = globalThis.WaveglassActivity.create();
const density = globalThis.WaveglassActivity.density();
const scan = globalThis.WaveglassScanner.create();
scan.start(fm);
const VIEW = { channels: [], signals: SIGNALS, dial: SIGNALS[0].hz, freq: 98e6, rate: 8e6, settled: true };
const signals = window.WaveglassSignals({ list: document.createElement('ul'), count: document.createElement('span'), empty: '', reading: '', page: () => '', genre: String, name: () => '' });
const tuner = window.WaveglassTuner({ $, say, word: String, esc: String, kept: () => [], tune: nothing, retune: nothing, recall: nothing, seek: nothing, hear: nothing, onScan: nothing });
localStorage.setItem('waveglass.memories', JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ hz: 88e6 + i * 1e5, mode: 'wfm', name: `Radio ${i}` }))));
const memories = window.WaveglassMemories({ $, say, esc: String, modes: { wfm: { label: 'WFM' } }, name: () => '', page: () => '', onChange: nothing, onRecall: nothing });

export const FIGURES = [
  { module: 'src/address.js', name: 'an address read', bound: 20000, rounds: 2000, run: () => { sink += window.WaveglassAddresses.base('attic.local:9000').length; } },
  // each frame, 10 to 30 a second
  { module: 'src/bands.js', name: 'the band of a tuning', bound: 500000, rounds: 5000, run: () => { sink += globalThis.WaveglassBands.at(bands, { freq: 446.1e6, listen: 446.05e6, rate: 2e6, mode: 'nfm' }) ? 1 : 0; } },
  // each change of a script in the editor
  { module: 'src/bands.js', name: 'a script held to the contract', bound: 300000, rounds: 500, run: () => { sink += globalThis.WaveglassBands.check(script, schema).length + globalThis.WaveglassBands.complete('pmr', script).width; } },
  { module: 'src/signals.js', name: 'the level of a channel', bound: 5000, rounds: 20000, run: () => { sink += window.WaveglassSignals.level(frame, 97.9e6, 98.1e6, true); } },
  { module: 'src/signals.js', name: 'forty rows brought up to date', bound: 25e6, rounds: 20, run: (i) => { signals.paint(SIGNALS, SIGNALS[i % 40].hz, true); } },
  { module: 'src/scanner.js', name: 'a step of the scan', bound: 150000, rounds: 2000, run: () => { const m = scan.step(VIEW); if (m) VIEW.dial = m.listen; } },
  { module: 'src/tuner.js', name: 'the presets of a frame', bound: 500000, rounds: 50, run: () => tuner.frame({ ...VIEW, band: pmr }) },
  // each star
  { module: 'src/memories.js', name: 'ten kept stations drawn', bound: 300e6, rounds: 5, run: () => memories.paint() },
  { module: 'src/stations.js', name: 'forty peaks made signals', bound: 1.2e6, rounds: 200, run: () => { sink += air.signals(frame, { step: 100000, occupied: 180000 }).length; } },
  { module: 'src/activity.js', name: 'a frame read for transmissions', bound: 600000, rounds: 200, run: () => act.read(frame, fm, []) },
  { module: 'src/activity.js', name: 'a frame in the density', bound: 500000, rounds: 200, run: () => density.read(frame) },
];

let past = 0;
for (const { module, name, bound, rounds, run } of FIGURES) {
  const runs = [];
  for (let k = 0; k < 7; k += 1) {
    const t = performance.now();
    for (let i = 0; i < rounds; i += 1) { const p = run(i); if (p) await p; }
    runs.push(((performance.now() - t) * 1e6) / rounds);
  }
  const ns = runs.sort((a, b) => a - b)[3];
  if (ns > bound) past += 1;
  console.log(`${module}: ${name}: ${ns.toFixed(0)} ns of ${bound}${ns <= bound ? '' : '  <- past its bound'}`);
}
if (!Number.isFinite(sink)) throw new Error('nothing was computed');
window.close();
if (process.argv.includes('--check') && past) process.exit(1);

// What the page's modules of state and place cost (addresses, bands, signals, the scan, the panes),
// one line a figure, the ones that draw over jsdom, which is slower than a browser. --check refuses a
// figure past its bound (exit 1). A bound is some 25 times what a workstation needs: a loaded CI
// runner passes, and a loss of two orders does not.
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import '../src/activity.js';
import '../src/bands.js';
import '../src/board.js';
import '../src/i18n.js';
import '../src/pan.js';
import '../src/scanner.js';
import '../src/stations.js';
import '../src/steady.js';
import '../src/typed.js';
import { kinds } from '../test/receivers.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const { window } = new JSDOM(read('src/index.html').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' });
Object.assign(globalThis, { window, document: window.document });
Object.assign(globalThis, { devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800, addEventListener: window.addEventListener.bind(window), Event: window.Event });
for (const k of ['localStorage', 'location', 'history']) Object.defineProperty(globalThis, k, { configurable: true, value: window[k] });
for (const k of ['WaveglassScanner', 'WaveglassActivity']) window[k] = globalThis[k];
Object.assign(window.HTMLElement.prototype, { showPopover() {}, hidePopover() {} });
window.Alpine = { store: (name, value) => { window.Alpine[name] = value; } };
for (const f of ['panels/kit', 'radios', 'address', 'signals', 'tuner', 'memories', 'band-view', 'front-end', 'theme', 'pulse', 'rail', 'tips', 'webmcp', 'bridges']) await import(`../src/${f}.js`);
window.WaveglassRadioRows = globalThis.WaveglassRadioRows;
document.dispatchEvent(new window.Event('alpine:init'));
globalThis.matchMedia = () => ({ matches: true }); // jsdom has none, and without it the script would stop at once
const early = Object.fromEntries(['rail-early', 'banner-early'].map((f) => [f, runInThisContext(`() => { ${read(`src/${f}.js`)} }`)]));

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
const memories = window.WaveglassMemories({ $, say, esc: String, label: String, name: () => '', page: () => '', onChange: nothing, onRecall: nothing });
const board = globalThis.WaveglassBoard.create({ storage: window.localStorage });
window.WaveglassPanels = Object.fromEntries(fm.panels.map((k) => [k, { title: String, make: () => ({ paint: nothing }) }]));
window.WaveglassCards = { station: { make: () => ({ paint: nothing }) } };
const view = window.WaveglassBandView({ $, board, say, word: String, tools: {} });
view.show(fm);
const hackrf = JSON.parse(read('drivers/hackrf.json'));
const front = window.WaveglassFrontEnd({ box: $('front-end'), esc: String, word: String });
front.paint(hackrf);
const TUNING = { gains: { lna: 24, vga: 20 }, switches: Object.fromEntries(hackrf.switches.map((s) => [s.id, false])) };
const query = new URLSearchParams();
const ink = { fillRect: () => { sink += 1; } };
const pulse = window.WaveglassPulse({ canvas: { clientWidth: 480, clientHeight: 40, getContext: () => ink }, tokens: () => ({ series: 'navy' }) });
const SHARES = Array.from({ length: 120 }, (_, i) => (i % 17) / 40);
const rail = window.WaveglassRail({ $, board, wide: { matches: true }, drawer: () => null, resize: nothing });
const control = Object.assign(document.createElement('button'), { title: 'Seek up' });
const other = document.createElement('p');
document.body.append(control, other);
const point = (el) => el.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
const wait = globalThis.setTimeout;
const atOnce = (fn, ms, ...given) => { fn(...given); return 0; }; // a tip without its wait
const { tools } = JSON.parse(read('server/mcp.json'));
const answers = Object.fromEntries(tools.map((t) => [t.name, nothing]));
document.modelContext = { registerTool: () => { sink += 1; } };
const RADIOS = Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, name: `Radio ${i}`, device: 'HackRF', source: 'mdns', online: true, chosen: !i, simulated: false }));
globalThis.fetch = async () => ({ ok: true, json: async () => ({ bridges: RADIOS }) });
const bridges = window.WaveglassBridges({ box: $('bridges'), list: $('bridges-list'), say, word: String, shown: () => true, onChange: async () => true });
await bridges.choose('r0');

export const FIGURES = [
  { module: 'src/address.js', name: 'an address read', bound: 20000, rounds: 2000, run: () => { sink += window.WaveglassAddresses.base('attic.local:9000').length; } },
  // each frame, 10 to 30 a second
  { module: 'src/bands.js', name: 'the band of a tuning', bound: 500000, rounds: 5000, run: () => { sink += globalThis.WaveglassBands.at(bands, { freq: 446.1e6, listen: 446.05e6, rate: 2e6, mode: 'nfm' }) ? 1 : 0; } },
  // each change of a script in the editor
  { module: 'src/bands.js', name: 'a script held to the contract', bound: 300000, rounds: 500, run: () => { sink += globalThis.WaveglassBands.check(script, schema).length + globalThis.WaveglassBands.complete('pmr', script, kinds).width; } },
  { module: 'src/signals.js', name: 'the level of a channel', bound: 5000, rounds: 20000, run: () => { sink += window.WaveglassSignals.level(frame, 97.9e6, 98.1e6, true); } },
  { module: 'src/signals.js', name: 'forty rows brought up to date', bound: 25e6, rounds: 20, run: (i) => { signals.paint(SIGNALS, SIGNALS[i % 40].hz, true); } },
  { module: 'src/scanner.js', name: 'a step of the scan', bound: 150000, rounds: 2000, run: () => { const m = scan.step(VIEW); if (m) VIEW.dial = m.listen; } },
  { module: 'src/tuner.js', name: 'the presets of a frame', bound: 500000, rounds: 50, run: () => tuner.frame({ ...VIEW, band: pmr }) },
  // each star
  { module: 'src/memories.js', name: 'ten kept stations drawn', bound: 300e6, rounds: 5, run: () => memories.paint() },
  { module: 'src/stations.js', name: 'forty peaks made signals', bound: 1.2e6, rounds: 200, run: () => { sink += air.signals(frame, { step: 100000, occupied: 180000 }).length; } },
  { module: 'src/activity.js', name: 'a frame read for transmissions', bound: 600000, rounds: 200, run: () => act.read(frame, fm, []) },
  { module: 'src/band-view.js', name: 'a frame handed to the panels', bound: 500000, rounds: 200, run: () => view.frame(frame, SIGNALS, 0, true) },
  { module: 'src/band-view.js', name: 'another band shown', bound: 35e6, rounds: 20, run: (i) => view.show({ ...fm, about: String(i) }) },
  { module: 'src/front-end.js', name: 'the gains written in the address and read', bound: 100000, rounds: 2000, run: () => { front.toUrl(query, TUNING); sink += front.fromUrl(query).gains.lna; } },
  // each tuning: the form filled and the address written
  { module: 'src/typed.js', name: 'a frequency shown and read', bound: 25000, rounds: 20000, run: (i) => { sink += globalThis.WaveglassTyped.frequency(globalThis.WaveglassTyped.shown(446006250 + i)); } },
  // each sentence of the page
  { module: 'src/i18n.js', name: 'a message with two values', bound: 100000, rounds: 20000, run: (i) => { sink += globalThis.WaveglassI18n.say('{1} of {2} shown', i, 10).length; } },
  // each press
  { module: 'src/theme.js', name: 'the theme turned', bound: 1e6, rounds: 200, run: () => window.Alpine.theme.toggle() },
  { module: 'src/pulse.js', name: 'two minutes of bars', bound: 2.5e6, rounds: 500, run: (i) => { SHARES[0] = (i % 9) / 10; pulse.paint(SHARES); } },
  { module: 'src/rail.js', name: 'a pane folded or opened', bound: 2e6, rounds: 100, run: () => rail.press('sound') },
  // once a page, before the first paint
  { module: 'src/rail-early.js', name: 'the fold read', bound: 250000, rounds: 2000, run: early['rail-early'] },
  { module: 'src/banner-early.js', name: 'the banner decided', bound: 10000, rounds: 2000, run: early['banner-early'] },
  // each control a pointer rests on, and leaves
  { module: 'src/tips.js', name: 'a tip opened, placed and closed', bound: 5e6, rounds: 500, run: () => { globalThis.setTimeout = atOnce; point(control); sink += document.getElementById('tip').style.top.length; point(other); globalThis.setTimeout = wait; } },
  // once a page
  { module: 'src/webmcp.js', name: 'the tools offered', bound: 200000, rounds: 200, run: () => window.WaveglassWebmcp.register(tools, answers) },
  // every five seconds
  { module: 'src/bridges.js', name: 'eight radios brought up to date', bound: 12e6, rounds: 50, run: () => { sink += bridges.repaint().length; } },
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

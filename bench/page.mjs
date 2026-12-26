// What the page's proven modules cost, one line a figure. --check refuses a figure past its bound
// (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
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

// The "map" panel placed on a real map, measured with a faked MapLibre, so the figure is the panel's
// own decide-what-changed cost, not the library's. Covered whole in test/map.test.mjs.
const mapEl = () => { const p = { setAttribute() {} };
  return { classList: { add() {}, remove() {}, toggle: () => false, contains: () => false }, style: {},
    setAttribute() {}, getAttribute() {}, addEventListener() {}, removeEventListener() {}, append() {},
    querySelector: () => p, set innerHTML(v) { void v; }, textContent: '' }; };
const mapMl = (() => {
  function MapBox() { const m = { on: () => m, addControl: () => m, addSource() {}, addLayer() {},
    getSource: () => undefined, setPaintProperty() {}, fitBounds() {}, resize() {} }; return m; }
  function Marker() { const k = { setLngLat: () => k, setPopup: () => k, addTo: () => k, remove() {} }; return k; }
  function Popup() { return { setHTML() {}, remove() {} }; }
  return { Map: MapBox, Marker, Popup, NavigationControl() {}, LngLatBounds: () => ({ extend() {} }) };
})();
const mapWin = { WaveglassPanelKit: { node: () => mapEl() }, WaveglassPanels: {}, matchMedia: () => ({ matches: false }), maplibregl: mapMl };
const mapDoc = { createElement: () => mapEl(), head: { append() {} }, documentElement: { lang: 'en' }, addEventListener() {}, removeEventListener() {} };
new Function('window', 'document', 'location', 'requestAnimationFrame',
  readFileSync(fileURLToPath(new URL('../src/panels/map.js', import.meta.url)), 'utf8'))(
  mapWin, mapDoc, { pathname: '/app/', hash: '' }, (f) => f());
const mapPanel = mapWin.WaveglassPanels.map.make({ root: mapEl(), say: (s) => s, esc: (s) => s, tokens: () => ({ series: '#ef4444', muted: '#64748b' }) });
await new Promise((r) => setTimeout(r, 0)); // the (faked) library resolves: the map is made
const plane = (device, longitude) => ({ device,
  trend: [{ values: { latitude: 49, longitude } }, { values: { latitude: 50, longitude } }],
  values: { latitude: 50, longitude, altitude: 36000, speed: 450, track: 90, callsign: `SIM${device}`, id: device } });
const MAPFRAMES = [0, 1].map((n) => ({ devices: { devices: [plane(1, 13 + n), plane(2, 14 + n), plane(3, 15 + n)] } }));

export const FIGURES = [
  // each move of the pointer, 120 a second
  { module: 'src/pan.js', name: 'a move along the band', bound: 200, run: (i) => { sink += pan.along({ centre: 99e6 + i * 10, rate: 2400000, listen: 99200000, lo: 24e6, hi: 1766e6, step: 100000, guard: 150000, dir: 1 }).freq; } },
  { module: 'src/pan.js', name: 'a move inside a zoom', bound: 200, run: (i) => { sink += pan.inZoom([20, 60], (i % 100) / 100).rest; } },
  // each 128 samples of sound, 375 a second, on the audio thread
  { module: 'src/cushion.js', name: 'a block of audio', bound: 100, run: (i) => { sink += hand.excess(i % 60000); if (hand.ready(i % 60000)) hand.played(128); if (i % 997 === 0) hand.dry(); } },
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
  // each new frame placed on the map, some three a second
  { module: 'src/panels/map.js', name: 'a paint placed on the map', bound: 200000, run: (i) => { mapPanel.paint({ frame: MAPFRAMES[i & 1] }); sink += 1; }, rounds: 2000 },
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

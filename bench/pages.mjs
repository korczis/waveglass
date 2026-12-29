// What the modules of the site's pages and of the player's own surfaces cost (the figures, the graphs, the
// landing, the waterfall, the board, the radios, the editor), one line a figure, over jsdom, which is slower
// than a browser. --check refuses a figure past its bound (exit 1). A bound is some 25 times what a
// workstation needs: a loaded CI runner passes, and a loss of two orders does not.
import { readFileSync } from 'node:fs';
import '../src/ramp.js';
import '../src/bands.js';
import '../src/board.js';
import '../src/gear/state.js';
import '../src/gear/page.js';
import { topology } from '../scripts/guides.mjs';
import { FM, open as page, settle } from '../test/entity-page.mjs';
import { open as landing } from '../test/landing-page.mjs';
import { close, libraries } from '../test/layout.mjs';
import { load } from '../test/load.mjs';
import { kinds } from '../test/receivers.mjs';
import { visit, width } from '../test/visit.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const say = (text) => text;
const player = () => { const p = visit(read('src/index.html').replace(/<script[\s\S]*?<\/script>/g, '')); return { ...p, $: (id) => document.getElementById(id) }; };
const GRAPH = topology(new URL('..', import.meta.url).pathname);
let sink = 0;

// each makes its page and returns what is measured: a page's script reads the document that is open
const FIGURES = [
  // each step of a slider
  { module: 'src/board.js', name: 'a value written and read', bound: 100000, rounds: 5000, make: () => {
    const kept = new Map();
    const board = globalThis.WaveglassBoard.create({ storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) } });
    return (i) => { board.set('volume', (i % 100) / 100); sink += board.get('volume'); };
  } },
  // every five seconds
  { module: 'src/radios.js', name: 'twenty radios brought up to date', bound: 100e6, rounds: 20, make: () => {
    player();
    load('src/radios.js');
    const paint = globalThis.WaveglassRadioRows({ attr: 'id', title: 'Twenty', onChoose() {} });
    const { gear } = globalThis.WaveglassDevicesPage;
    return (i) => { paint(Array.from({ length: 20 }, (_, k) => ({ id: String(k), name: `Radio ${k}`, about: `${i}`, tone: k % 2 ? 'on' : 'off', current: k === i % 20 }))); sink += gear.get().devices.length; };
  } },
  // each press of Apply, the interpreter's own time aside
  { module: 'src/band-editor.js', name: 'a script applied', bound: 25e6, rounds: 50, make: () => {
    const { $ } = player();
    const kept = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } });
    globalThis.WaveglassBands = { ...globalThis.WaveglassBands, interpreter: async () => (s) => ({ ok: JSON.parse(s) }) };
    $('band-dialog').showModal = () => {};
    load('src/band-editor.js');
    let done;
    globalThis.WaveglassBandEditor({ $, say, scripts: { fm: '{"label":"FM","mhz":98,"mode":"wfm"}' }, schema: JSON.parse(read('server/band.schema.json')), wasm: async () => '', kinds: () => kinds, lacks: () => [], onChange: () => done() }).open('fm');
    return () => new Promise((r) => { done = r; $('band-apply').click(); });
  } },
  // each frame, 30 a second: the pixels, without what a canvas needs to draw them
  { module: 'src/waterfall.js', name: 'a frame of 1024 bins, slid and placed', bound: 500000, rounds: 200, make: () => {
    const { window } = player();
    window.WaveglassRamp = globalThis.WaveglassRamp;
    load('src/floor.js');
    load('src/waterfall.js');
    const ctx = { drawImage() {}, fillRect() {}, putImageData: (img) => { sink += img.data[40]; }, createImageData: (n, high) => ({ data: new Uint8ClampedArray(n * high * 4) }) };
    window.HTMLCanvasElement.prototype.getContext = () => ctx;
    const chart = { getWidth: () => 800, convertFromPixel: (at, [x]) => [94 + x / 100, 0], convertToPixel: (at, xy) => xy, setOption() {} };
    const fall = window.WaveglassWaterfall({ rows: 160, grid: { left: 40, right: 10 }, ramp: () => ['#000000', '#2a78d6', '#ffffff'], chart: () => chart, spectrum: () => chart });
    fall.retheme();
    const db = Array.from({ length: 1024 }, (_, i) => -90 + (i % 50));
    return (i) => { const f = { freq: 98e6 + (i % 9) * 1e4, rate: 8e6, bins: 1024, floor: -90, db }; fall.push(f, 1); sink += fall.draw(f, 98e6, [])[0]; };
  } },
  // three times a second while the spectrum shows them, over all the frames that are kept
  { module: 'src/waterfall.js', name: '300 frames of 1024 bins: the levels, the envelope and the persistence', bound: 1e9, rounds: 5, make: () => {
    const { window } = player();
    load('src/floor.js');
    load('src/signals.js');
    window.WaveglassRamp = globalThis.WaveglassRamp;
    load('src/waterfall.js');
    const ctx = { putImageData: (img) => { sink += img.data[40]; }, createImageData: (n, high) => ({ data: new Uint8ClampedArray(n * high * 4) }) };
    window.HTMLCanvasElement.prototype.getContext = () => ctx;
    const fall = window.WaveglassWaterfall({ rows: 160, grid: {}, ramp: () => ['#000000', '#ffffff'], chart: () => null, spectrum: () => null });
    fall.retheme();
    for (let t = 0; t < 300; t += 1) fall.remember({ freq: 98e6, rate: 8e6, bins: 1024, floor: -90, db: Array.from({ length: 1024 }, (_, i) => -90 + ((i + t) % 50)), t: t / 16 });
    return () => { sink += fall.levels(97.9e6, 98.1e6).length + fall.envelope()[0].length + fall.persistence(-100, -20).width; };
  } },
  // each choice of a way to run it: the real layout and drawing of the topology guide
  { module: 'src/graph.js', name: 'the topology laid out and drawn', bound: 3e9, rounds: 2, make: () => {
    const { window } = visit('<div id="box"></div>');
    libraries(window);
    load('src/graph.js');
    width(document.getElementById('box'), 1100);
    const g = window.WaveglassGraph.mount(document.getElementById('box'), { root: '', colors: () => ({ ink: '#111111', muted: '#888888', surface: '#ffffff', palette: ['#2a78d6', '#eb6834'] }), says() {}, open() {} });
    const edges = GRAPH.edges.filter((e) => e.modes.includes(GRAPH.modes[0].id)).map((e, i) => ({ id: `e${i}`, from: e.from, to: e.to, label: e.protocol, says: '', live: true }));
    const nodes = GRAPH.nodes.filter((n) => edges.some((e) => e.from === n.id || e.to === n.id)).map((n) => ({ id: n.id, label: n.label, href: '', slot: 0, live: true }));
    return async () => { sink += await g.draw({ nodes, edges }) ? g.width : 0; };
  } },
  { module: 'src/graph-figure.js', name: 'a choice made ready to draw', bound: 10e6, rounds: 200, make: async () => {
    const props = { ...GRAPH, edges: GRAPH.edges.map((e, i) => ({ ...e, id: `e${i}` })) };
    const p = visit(`<div id="f-frame"><input type="radio" data-fig-control="mode" value="${GRAPH.modes[0].id}" checked><div id="f" data-figure="topology"></div><p data-graph-says></p><p data-graph-failed><span></span><button></button></p>
      <i data-fig-out="about"></i><i data-fig-out="edges"></i><script type="application/json" id="f-props">${JSON.stringify(props).replace(/</g, '\\u003c')}</script></div>`);
    p.window.WaveglassI18n = globalThis.WaveglassI18n;
    load('src/graph-figure.js');
    p.window.WaveglassGraph = { mount: () => ({ draw: async (v) => { sink += v.nodes.length; return true; } }) };
    const f = p.window.WaveglassGraphFigure.mount(document.getElementById('f'), { root: '', start: p.asked(), setParam() {} });
    const first = f.draw();
    for (const t of document.querySelectorAll('head script')) t.onload();
    await first;
    return () => f.draw();
  } },
  // each step of a slider
  { module: 'src/entity.js', name: `an FM signal of ${FM.n} samples, read and transformed`, bound: 250e6, rounds: 5, make: async () => {
    const w = page({ figures: ['fm'] });
    await settle();
    return () => w.page.drawFigure(w.page.figures[0]);
  } },
  // each letter typed, each press on a column
  { module: 'src/entity.js', name: 'a table of 200 rows filtered and sorted', bound: 300e6, rounds: 5, make: () => {
    const w = page({ table: Array.from({ length: 200 }, (_, i) => [`Row ${i}`, String((i * 37) % 200)]) });
    return (i) => { w.page.filterTable('t', String(i)); w.page.sortTable('t', 1, i % 2 ? 1 : -1); sink += 1; };
  } },
  // eight times a second while the landing is in view
  { module: 'src/landing.js', name: 'a frame of the live band and its stations', bound: 60e6, rounds: 20, make: () => {
    const w = landing({ reduce: true });
    return (i) => { w.landing.retune(90 + (i % 16), false); w.drawn.length = 0; };
  } },
];

let past = 0;
for (const { module, name, bound, rounds, make } of FIGURES) {
  const run = await make();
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
close();
if (!Number.isFinite(sink)) throw new Error('nothing was computed');
if (process.argv.includes('--check') && past) process.exit(1);

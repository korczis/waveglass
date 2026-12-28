// The landing for src/landing.js: its elements, the stations of the simulator and a small matrix, over a chart
// that keeps what it is told to draw.
import { readFileSync } from 'node:fs';
import '../src/i18n.js';
import { load } from './load.mjs';
import { visit } from './visit.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
export const STATIONS = JSON.parse(read('sim/stations.json')).stations;
const cell = (state, more = {}) => ({ state, ...(state === 'yes' ? { evidence: [{ where: 'src/a.js', text: 'it "runs"', href: '/a?x&y' }] } : {}), ...more });
export const row = (id, ...states) => ({ id, short: `The <${id}>`, record: `/records/${id}`, cells: Object.fromEntries(states.map((s, i) => [`c${i}`, cell(s, s === 'na' ? { reason: 'no server' } : {})])) });
const MATRIX = { columns: ['c0', 'c1'], labels: { c0: 'Tests', c1: 'API & MCP' }, rows: [row('all', 'yes', 'yes'), row('some', 'yes', 'na'), row('gap', 'gap', 'na')] };

export function open({ hash, reduce, data = MATRIX } = {}) {
  const p = visit(`<meta name="waveglass-root" content="./"><div id="live"><div id="live-spectrum"></div><canvas id="live-waterfall" width="32" height="8"></canvas><input id="live-centre" value="98"><output id="live-out"></output>
    <ul id="live-stations"></ul><button id="live-pause"></button><button data-max="live"></button></div><div id="topology-frame"><button data-max="topology-frame"></button><div id="topology"></div></div>
    <p id="matrix-summary"></p><select id="matrix-filter"><option value="all"><option value="gap"><option value="na"></select><table><thead id="matrix-head"></thead><tbody id="matrix-body"></tbody></table>
    <script type="application/json" id="stations">${JSON.stringify({ stations: STATIONS })}</script><script type="application/json" id="existence">${JSON.stringify(data)}</script>`, { hash, reduce });
  const w = { ...p, drawn: [], on: {}, sized: { chart: 0, graph: 0 } };
  p.window.WaveglassI18n = globalThis.WaveglassI18n;
  p.window.WaveglassGraphFigure = { mount: (box, tools) => { w.graph = { box, tools }; return { frame: document.getElementById('topology-frame'), resize: () => { w.sized.graph += 1; } }; } };
  globalThis.echarts = { init: () => ({ setOption: (o) => w.drawn.push(o), on: (type, fn) => { w.on[type] = fn; }, resize: () => { w.sized.chart += 1; } }) };
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!w.hidden });
  load('src/demo.js');
  load('src/landing.js');
  w.$ = (id) => document.getElementById(id);
  w.landing = p.window.WaveglassLanding;
  w.marks = () => w.drawn.at(-1).series[1].data;
  return w;
}

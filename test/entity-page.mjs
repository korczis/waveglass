// A page of the site for src/entity.js: two charts, a table, the search and the figures of the guides, with
// the repository's own facts as their data, over charts that keep what they are told to draw.
import { readFileSync } from 'node:fs';
import '../src/bands.js';
import '../src/i18n.js';
import '../src/wave.js';
import '../src/ramp.js';
import { labs, settings } from '../scripts/labs.mjs';
import { facts } from '../scripts/guides.mjs';
import { load } from './load.mjs';
import { until, visit } from './visit.mjs';

const at = (file) => new URL(`../${file}`, import.meta.url);
export const { fm: FM, gain: GAIN } = facts(at('.').pathname);
export const PROTOCOLS = JSON.parse(readFileSync(at('server/protocols.json'), 'utf8')).protocols;
export const INDEX = Array.from({ length: 12 }, (_, i) => ({ t: `Page <${i}>`, k: 'guide', s: i % 2 ? 'odd' : 'even', p: `guides/${i}/` }));
export const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => { setImmediate(r); }); };

const { wave } = JSON.parse(readFileSync(at('server/knowledge.json'), 'utf8')).records.find((r) => r.id === 'gsm');
export const WAVE = { wave, hertz: wave.hertz, channel: 200000, labels: { time: 'T', frequency: 'F', frequency_word: 'W', envelope: 'E', phase: 'P', inphase: 'I', channel: 'C' } };

const range = (name, value, max = 1000, min = -100) => `<output data-fig-val="${name}" data-unit=" u"></output><input type="range" data-fig-control="${name}" min="${min}" max="${max}" step="any" value="${value}">`;
const outs = (...names) => names.map((n) => `<output data-fig-out="${n}"></output>`).join('');
const figure = (id, kind, props, inner) => `<section id="${id}-frame"><button data-max="${id}-frame"></button>${inner}<div id="${id}" data-figure="${kind}" aria-label="${id}"></div><script type="application/json" id="${id}-props">${JSON.stringify(props)}</script></section>`;
const chart = (id, props) => `<div id="${id}-frame"><button data-max="${id}-frame"></button><div id="${id}" data-chart="${id}" aria-label="The bars">static</div></div><script type="application/json" id="${id}-props">${JSON.stringify(props)}</script>`;
const FIGURES = {
  fm: () => figure('fm', 'fm', FM, `${range('dev', FM.deviation)}${range('tone', FM.tone, 20000)}${range('snr', FM.snr)}${outs('beta', 'carson', 'rbw')}`),
  gain: () => figure('gain', 'gain', GAIN, `<input type="radio" name="s" data-fig-control="src" value="server" checked><input type="radio" name="s" data-fig-control="src" value="usb">
    <select data-fig-control="rate">${GAIN.sources.server.rates.map((r) => `<option value="${r}"${r === GAIN.rate ? ' selected' : ''}>`).join('')}</select><select data-fig-control="fft">${GAIN.ffts.map((r) => `<option value="${r}"${r === GAIN.fft ? ' selected' : ''}>`).join('')}</select>
    ${range('lna', GAIN.lna.value)}${range('vga', GAIN.vga.value)}<input type="checkbox" data-fig-control="amp">${outs('total', 'rbw', 'merged', 'filter', 'listen', 'decimation')}`),
  dag: () => figure('dag', 'dag', {}, ''),
  wave: () => figure('wave', 'wave', WAVE, `${range('index', WAVE.wave.index)}${range('snr', 40)}${outs('occupied', 'crest')}`),
};
const task = (t, i) => `<li data-lab-task="${i}"><output></output><button data-lab-solve="${i}"></button><details></details></li>`;
/** A lab as an article places it: its controls carry its name (scripts/labs.mjs). */
const placed = (id, given, s = settings(labs[id])) => figure(`lab-${id}`, 'lab', { lab: id, uses: labs[id].uses, given }, `${labs[id].controls.map((c) => (c.options
  ? `<select data-fig-control="${id}.${c.name}">${c.options.map(([v]) => `<option value="${v}"${v === s[c.name] ? ' selected' : ''}></option>`).join('')}</select>` : range(`${id}.${c.name}`, s[c.name], c.max, c.min))).join('')}${outs(...Object.keys(labs[id].outputs))}${labs[id].tasks.map(task).join('')}`);
/** The figure of a protocol, as scripts/pages.mjs makes it: it starts from the values of the record's example. */
function frame(p) {
  const record = JSON.stringify({ id: p.id, line: p.line, frame: p.frame, checks: p.checks, fields: p.fields });
  const names = Object.fromEntries(p.fields.filter((f) => f.name).map((f, i) => [f.name, { label: `L ${f.name}`, ...(i ? { unit: 'u' } : {}) }]));
  return figure('frame', 'frame', { record, names }, `${p.fields.filter((f) => f.name).map((f) => (typeof p.example.values[f.name] === 'boolean' ? `<input type="checkbox" data-fig-control="${f.name}">` : range(f.name, p.example.values[f.name], 2 ** 40, -1000))).join('')}${range('clock', 0)}${range('lost', 0, p.frame.repeats)}${outs('raw', 'rows', 'reading')}`);
}

export function open({ hash = '', reduce, revision = 'abc', lang = 'en', figures = [], lab, given, protocol, charts = {}, table = [], second = [], few = false, explorer = false, echarts: there = true } = {}) {
  const tabled = (id, rows) => (rows.length ? `<section data-table="${id}">${few ? '' : `<input data-table-search="${id}">`}<table id="${id}"><thead><tr>${rows[0].map((_, i) => `<th aria-sort="none"><button data-sort="${i}"></button></th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td data-sort-value="${v}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>${few ? '' : `<p data-table-count="${id}"></p>`}</section>` : '');
  const p = visit(`<html lang="${lang}"><meta name="waveglass-root" content="../"><meta name="waveglass-revision" content="${revision}"><body><p id="entity-newer" class="hidden"></p><input id="entity-search"><ul id="entity-search-results"></ul>
    ${Object.entries(charts).map(([id, props]) => chart(id, props)).join('')}
    ${tabled('t', table)}${tabled('u', second)}
    ${figures.map((k) => FIGURES[k]()).join('')}${lab ? placed(lab, given) : ''}${protocol ? frame(protocol) : ''}${explorer ? '<div data-explorer></div>' : ''}</body></html>`, { hash, reduce });
  const w = { ...p, charts: [], assets: [], fetched: [], mounted: [], resized: 0, broken: '', served: { 'revision.txt': 'abc\n' } };
  Object.assign(p.window, { WaveglassI18n: globalThis.WaveglassI18n, WaveglassTheme: { chart: 'light' } });
  const echarts = { init: (box, theme, how) => {
    const c = { box, theme, how, drawn: [], on: {}, resized: 0 };
    w.charts.push(c);
    const api = { setOption: (...a) => c.drawn.push(a), resize: () => { c.resized += 1; }, getWidth: () => w.wide || 800, getHeight: () => 500,
      on: (type, fn) => { c.on[type] = fn; return api; }, off: (type) => { delete c.on[type]; return api; } };
    return api;
  } };
  const arrives = { 'explorer.js': () => { p.window.WaveglassExplorer = { mount: (how) => { w.explored = how.root; } }; }, 'echarts.min.js': () => { globalThis.echarts = p.window.echarts = echarts; }, 'bands.js': () => { p.window.WaveglassBands = globalThis.WaveglassBands; }, 'wave.js': () => { p.window.WaveglassWave = globalThis.WaveglassWave; },
    'labs/kit.js': () => { p.window.WaveglassLabKit = globalThis.WaveglassLabKit; }, 'ramp.js': () => { p.window.WaveglassRamp = globalThis.WaveglassRamp; }, [`labs/${lab}.js`]: () => { p.window.WaveglassLabs = globalThis.WaveglassLabs; } };
  delete globalThis.echarts;
  if (there) arrives['echarts.min.js']();
  globalThis.fetch = async (url) => {
    w.fetched.push(url);
    const name = url.split('/').pop();
    if (w.broken === name) throw new Error(`${name} did not load`);
    if (w.hold) await w.hold;
    const text = w.served[name];
    return { ok: text !== undefined, json: async () => INDEX, text: async () => text ?? '<h1>404</h1>', arrayBuffer: async () => readFileSync(at(`src/wasm/${name}`)) };
  };
  load('src/graph-figure.js');
  Object.assign(p.window.WaveglassGraphFigure, {
    loadAsset: async (root, name) => { w.assets.push(root + name); if (w.broken === name) throw new Error(`${name} did not load`); arrives[name](); },
    mount: (box, tools) => { const f = { id: box.id, frame: document.getElementById(`${box.id}-frame`), graph: {}, tools, resize: () => { w.resized += 1; } }; w.mounted.push(f); return f; } });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!w.hidden });
  load('src/entity.js');
  w.$ = (id) => document.getElementById(id);
  w.page = p.window.WaveglassEntity;
  w.near = async (id, isIntersecting = true) => { p.tell('near', w.$(`${id}-frame`), { isIntersecting }); await settle(); if (isIntersecting) await until(() => w.$(id).dataset.drawn); };
  w.out = () => Object.fromEntries([...document.querySelectorAll('[data-fig-out]')].map((o) => [o.dataset.figOut, o.textContent]));
  w.control = (name, value) => document.querySelector(`[data-fig-control="${name}"]${value === undefined ? '' : `[value="${value}"]`}`);
  w.set = async (name, value) => { const c = w.control(name); if (c.type === 'checkbox') c.checked = value; else c.value = value; p.fire(c, c.type === 'range' ? 'input' : 'change'); await settle(); };
  w.option = (i = 0) => w.charts[i].drawn.at(-1)[0];
  return w;
}

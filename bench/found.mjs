// What the panel src/panels/found.js costs over a full band, once a second, and with the view of a scan around it
// (src/scan-view.js). --check refuses a figure
// past its bound (exit 1); the bound leaves a loaded CI runner room and still catches a tenfold loss.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import '../src/bands.js';
import '../src/survey.js';
import { figure, judged } from './measure.mjs';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/panels/found.js');
await import('../src/scan-view.js');

const survey = await globalThis.WaveglassSurvey({ wasm: readFileSync(new URL('../src/wasm/survey.wasm', import.meta.url)), bands: [], here: () => 1 });
const frame = { t: 1, freq: 98e6, rate: 8e6, floor: -90, db: Array(1024).fill(-90), peaks: Array.from({ length: 90 }, (_, k) => ({ hz: 95.1e6 + k * 6e4, db: -40 })) };
survey.see(frame);
const root = document.querySelector('main');
const panel = window.WaveglassPanels.found.make({ root, say: String, word: String, listen() {}, survey: () => survey });
let i = 0;
await figure('src/panels/found.js: a full band painted', 150, () => panel.paint({ band: { parts: [] }, frame, dial: 0, now: (i += 1) * 2000 }), { unit: 'ms', runs: 20 });
if (root.querySelectorAll('li').length < 80) throw new Error('the signals were not drawn');
// the list of radios comes every five seconds, and each time the view says how far the scan is
document.body.innerHTML = '<section id="band-view"><div id="scan-switch"><button data-view="scan"></button></div><div id="job-view"></div><div id="scan-view"><h2 id="scan-title"></h2><p id="scan-way"></p><p id="scan-why"></p><div id="scan-found"></div></div></section>';
const scan = window.WaveglassScan({ $: (id) => document.getElementById(id), say: String, word: String, heard: String, tools: { listen() {} }, ask: async () => null, jobs: { has: () => true, show() {} } });
let at = 0;
await figure('src/scan-view.js: how far a scan is', 20, () => scan.show({ kind: 'scan', state: 'running', last: { hz: [87.5e6, 108e6], window: at += 1, windows: 50, on_mhz: 98, passes: 1, pass_s: 4 } }), { unit: 'ms', runs: 50 });
judged();

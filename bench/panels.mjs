// What the panels of a band's view (src/panels/) and the cards beside the dial (src/cards/) cost, one
// line a figure: a busy band painted, which the page does three times a second and has 300 ms for.
// --check refuses a figure past its bound (exit 1); a bound leaves a loaded CI runner room and still
// catches a loss of an order. jsdom builds elements far slower than a browser does.
import { JSDOM } from 'jsdom';
import '../src/floor.js';
import '../src/activity.js';
import '../src/order.js';
import '../src/pan.js';

const { window } = new JSDOM('<!DOCTYPE html><html lang="en"><main></main></html>');
Object.assign(globalThis, { window, document: window.document, Option: window.Option, devicePixelRatio: 2 });
Object.assign(window, { WaveglassActivity: globalThis.WaveglassActivity, WaveglassOrder: globalThis.WaveglassOrder, WaveglassPan: globalThis.WaveglassPan });
let drawn = 0;
window.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() { drawn += 1; }, fillRect() { drawn += 1; }, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() { drawn += 1; } });
await import('../src/panels/kit.js');
for (const kind of ['constellation', 'log', 'occupancy', 'density', 'channels', 'activity', 'sky', 'stations']) await import(`../src/panels/${kind}.js`);
for (const kind of ['channel', 'station', 'traffic']) await import(`../src/cards/${kind}.js`);

const NOW = 1.7667e12;
const PLACES = { label: '64-QAM', table: Array.from({ length: 64 }, (_, k) => [(k % 8) * 300 - 1050, (k >> 3) * 300 - 1050]) };
const POINTS = Array.from({ length: 512 }, (_, k) => Math.sin(k)); // as many as a frame carries
const chart = (box, base) => { base(); return { on() {}, setOption() { drawn += 1; }, getWidth: () => 600, getHeight: () => 300 }; };
const page = { say: (t) => t, word: String, esc: String, name: () => '', genre: String, listen() {}, saved: () => [], chart, board: { get: () => 'level', set() {} }, tones: { green: '', gray: '' }, receiver: () => PLACES,
  lineAt: ({ hz }) => (hz % 1e6 ? null : { coarse: false }), lineWords: () => 'a line', lineWhy: () => 'why', lineBrief: () => 'brief', split: (all) => ({ air: all, lines: [] }), lineCount: () => 0, tally() {},
  aircraft: { why: () => null, mend() {} },
  tokens: () => ({ series: '#2a78d6', muted: '#6b7280', grid: '#e5e7eb' }) };
/** The band at paint `i`: 124 channels, 200 transmissions, 40 stations, 60 aircraft; all of it moves. */
function view(i) {
  const now = NOW + i * 300;
  const channels = Array.from({ length: 124 }, (_, k) => ({ hz: 935.2e6 + k * 2e5, name: `${k}`, about: '', planned: k % 5 > 0, snr: (k * 7 + i) % 50, open: (k + i) % 9 === 0, last: now - k * 1000, duty: ((k + i) % 100) / 100 }));
  const values = (k) => ({ latitude: 50 + k / 100, longitude: 14 + (k + i) / 100, speed: 400 + i, track: k });
  return { now, dial: channels[i % 124].hz, channels, settled: true, name: `Radio ${i}`, playing: true, station: null, pulse: Array(120).fill(0.5),
    band: { width: 2e5, parts: [{ from: 935, to: 960, name: 'down' }] }, frame: { freq: 947e6, rate: 2e7, bins: 1024, floor: -90, db: Array(1024).fill(-80 + (i % 9)),
      devices: { bursts: 9, read: 9, devices: Array.from({ length: 60 }, (_, k) => ({ device: k, protocol: 'mode-s', hz: 1090e6, snr_db: 20, readings: i, last: now / 1000, values: values(k), trend: Array(60).fill({ values: values(k) }) })) } },
    channel: { db: -30, symbols: { rate: 4800 + i, locked: i % 2 > 0, evm: 0.05, carrier: i, points: POINTS }, rds: { pi: 'C0DE', pty: 10, rt: `Song ${i}` } }, quality: { snr: `${i} dB`, cut: '15 kHz', pilot: '9 %', rds: '99 %', stereo: 'stereo', on: true },
    log: Array.from({ length: 200 }, (_, k) => ({ hz: channels[(i - k + 248) % 124].hz, name: '', from: now - k * 300, to: k < 5 ? null : now - k * 300 + 1400, snr: 20 + (k % 20) })), // one more each time
    signals: Array.from({ length: 40 }, (_, k) => ({ hz: 88e6 + k * 5e5, level: (k * 17 + i) % 60, station: { at: now / 1000 - k, rt: `Song ${i}`, pty: k % 30 } })) };
}
const root = () => { const el = document.createElement('div'); document.querySelector('main').replaceChildren(el); return el; };
const made = (all, kind) => { const p = all[kind].make({ root: root(), ...page }); return (i) => { if (p.read) p.read(VIEWS[i].frame); p.paint(VIEWS[i]); }; };
const VIEWS = Array.from({ length: 12 }, (_, i) => view(i));
const rows = window.WaveglassPanelKit.keyed(root(), () => document.createElement('p'));
const NUMBERS = Array.from({ length: 200 }, (_, k) => k);
const FIGURES = [
  ['src/panels/kit.js', '200 rows turned round', 150, (i) => rows(i % 2 ? NUMBERS : [...NUMBERS].reverse(), String, (el, k) => window.WaveglassPanelKit.set(el, `${k} ${i}`))],
  ['src/panels/constellation.js', '256 points over 64 places', 20, made(window.WaveglassPanels, 'constellation')],
  ['src/panels/log.js', '60 transmissions of 200', 250, made(window.WaveglassPanels, 'log')],
  ['src/panels/occupancy.js', '124 channels', 20, made(window.WaveglassPanels, 'occupancy')],
  ['src/panels/density.js', 'a frame read and 12288 cells', 100, made(window.WaveglassPanels, 'density')],
  ['src/panels/channels.js', '124 tiles', 250, made(window.WaveglassPanels, 'channels')],
  ['src/panels/activity.js', '124 lines of 200 transmissions', 250, made(window.WaveglassPanels, 'activity')],
  ['src/panels/sky.js', '60 aircraft with 60 places each', 100, made(window.WaveglassPanels, 'sky')],
  ['src/panels/stations.js', '40 stations by level', 250, made(window.WaveglassPanels, 'stations')],
  ['src/cards/channel.js', 'one of 124 channels', 20, made(window.WaveglassCards, 'channel')],
  ['src/cards/station.js', 'a name, a song and its readings', 20, made(window.WaveglassCards, 'station')],
  ['src/cards/traffic.js', '124 channels and 200 transmissions', 20, made(window.WaveglassCards, 'traffic')],
];
let past = 0;
for (const [module, name, bound, run] of FIGURES) {
  run(0); // the first builds the rows: once a panel, not once a paint
  const took = VIEWS.slice(1).map((_, i) => { const t = performance.now(); run(i + 1); return performance.now() - t; }).sort((a, b) => a - b);
  const median = took[took.length >> 1];
  if (median > bound) past += 1;
  console.log(`${module}: ${name}: ${median.toFixed(2)} ms of ${bound}${median <= bound ? '' : '  <- past its bound'}`);
}
if (!drawn) throw new Error('nothing was drawn');
if (process.argv.includes('--check') && past) process.exit(1);

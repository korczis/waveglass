// The front end the demo and the WebUSB radio state (src/demo.js LIMITS) is the HackRF's record,
// and the words of a frame's gains name no radio. Run: node test/front-end.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const check = (name, fn) => { fn(); console.log(`ok   ${name}`); };
globalThis.window = globalThis;
const require = createRequire(import.meta.url);
require('../src/demo.js');
require('../src/gear/params.js');
require('../src/front-end.js');
require('../src/floor.js');
require('../src/signals.js');
require('../src/auto-gain.js');
const record = (id) => JSON.parse(readFileSync(new URL(`../drivers/${id}.json`, import.meta.url), 'utf8'));

check('the radios in the page have the front end of their records', () => {
  for (const id of ['hackrf', 'sim']) {
    const { gains, switches, dc_spike: spike } = record(id);
    assert.equal(window.WaveglassDemo.LIMITS.dc_spike, spike, id);
    assert.deepEqual(window.WaveglassDemo.LIMITS.gains, gains.map(({ element, ...g }) => g), id);
    assert.deepEqual(window.WaveglassDemo.LIMITS.switches, switches.map(({ gain, setting, ...s }) => s), id);
  }
});
check('a tuning takes the front end in both forms, and refuses a stage the radio lacks', () => {
  const { validate, DEFAULTS } = window.WaveglassDemo;
  const p = validate(DEFAULTS, { gains: { lna: 16 }, switches: { amp: true }, vga: 30 });
  assert.deepEqual([p.lna, p.vga, p.amp, 'gains' in p], [16, 30, true, false]);
  assert.throws(() => validate(DEFAULTS, { gains: { tuner: 5 } }), /unknown parameter: tuner/);
});
check('a frame says its gains by the stages it has', () => {
  const { text } = window.WaveglassFrontEnd;
  assert.equal(text({ lna: 24, vga: 20, amp: false }), 'LNA 24 · VGA 20 dB');
  assert.equal(text({ lna: 24, vga: 20, amp: true }), 'LNA 24 · VGA 20 dB · AMP');
  assert.equal(text({ tuner: 30, biastee: true }), 'TUNER 30 dB · BIASTEE');
});
check('no link touches a switch that powers the antenna, whatever it is called', () => {
  const { document } = new JSDOM('<div id="box"></div>').window;
  const box = document.getElementById('box');
  globalThis.document = document;
  const front = (limits, records) => { const f = window.WaveglassFrontEnd({ box, esc: String, word: String, say: String, records }); f.paint(limits); return f; };
  const said = { gains: [{ id: 'g', label: 'G', min: 0, max: 9, step: 1 }], switches: [{ id: 'volts', label: 'V', powers_antenna: true }, { id: 'amp', label: 'A', powers_antenna: false }] };
  const older = { gains: [], switches: [{ id: 'biastee', label: 'B' }, { id: 'amp', label: 'A' }, { id: 'own', label: 'O' }] }; // a server that does not say it
  const records = { rtlsdr: record('rtlsdr'), hackrf: record('hackrf'), other: {} };
  const ask = (f, q) => f.fromUrl(new URLSearchParams(q));
  assert.deepEqual(ask(front(said), 'g=5&volts=1&amp=1'), { gains: { g: 5 }, switches: { amp: true } });
  assert.deepEqual(ask(front(said), 'volts=0'), {}, 'off would cut a preamplifier in use');
  assert.deepEqual(front(said).heldBack(new URLSearchParams('volts=1&amp=1')), ['V'], 'and the page can say which it was');
  assert.deepEqual(front(said).heldBack(new URLSearchParams('volts=0')), []);
  assert.deepEqual([true, false].map((volts) => front(said).powered({ gains: { g: 5 }, switches: { volts, amp: true } })), [['volts'], []], 'a kept station says it was on');
  assert.deepEqual(ask(front(older, records), 'biastee=1&own=1&amp=1'), { switches: { amp: true } });
  assert.deepEqual(ask(front(older, records), 'biastee=0'), {});
  const q = new URLSearchParams('volts=1&f=98');
  front(said).toUrl(q, { gains: { g: 5 }, switches: { volts: true, amp: true } });
  assert.equal(String(q), 'f=98&g=5&amp=1', 'nor is it written into the address');
  delete globalThis.document;
});
check('the meter leaves out the spike the radio makes itself, never a signal beside it', () => {
  const { level } = window.WaveglassSignals;
  const db = new Array(1024).fill(-70);
  const frame = { freq: 100e6, rate: 1.024e6, bins: 1024, db }; // 1 kHz a bin, the centre is bin 512
  db[512] = -30;
  assert.equal(level(frame, 99.9e6, 100.1e6, true), -70, 'the spike alone is no signal');
  assert.equal(level(frame, 99.9e6, 100.1e6, false), -30, 'a radio without a spike means what it shows');
  db[520] = -50;
  assert.equal(level(frame, 99.9e6, 100.1e6, true), -50);
  assert.equal(level(frame, 99.9995e6, 100.0005e6, true), -30, 'a channel of the spike only');
  assert.equal(level(frame, 90e6, 91e6, true), null, 'outside the frame');
});
// What a HackRF answered on 2026-12-25 ([LNA + VGA dB, floor, strongest] in dBFS): the floor lies flat on the
// converter's noise, dips where the converter gives next to nothing, and rises with the antenna's.
const HEARD = {
  '433 MHz': [[0, -78.3, -74], [4, -88.5, -84.2], [18, -78.5, -74.6], [22, -78.3, -73.8], [36, -78.2, -74.3], [40, -77.8, -73.6], [44, -77.6, -73],
    [58, -73.9, -68.4], [62, -70.2, -63.5], [66, -66.4, -58.8], [80, -56, -46.9], [84, -52.3, -43.9], [98, -39.9, -28.7], [102, -36.2, -25.3]],
  'FM, a strong band': [[0, -78.8, -61], [4, -83.6, -69.3], [18, -80.6, -52.5], [22, -80, -47.2], [36, -74.4, -33.8], [40, -71.1, -28.8], [44, -67.4, -25.1],
    [58, -53.2, -12.1], [62, -48.6, -7.1], [66, -45.1, -4.9], [80, -38, -5], [84, -37.4, -5.2], [98, -36.6, -4.6], [102, -36.6, -5.1]],
  // no antenna: the converter's noise alone, with a transmitter beside it and without
  'a transmitter near': Array.from({ length: 103 }, (_, db) => [db, -78, db - 60]),
  nothing: Array.from({ length: 103 }, (_, db) => [db, -78, -74]),
};
const { gains } = record('hackrf');
const sum = (g) => Object.values(g).reduce((a, b) => a + b, 0);
const climb = async (band, { lost, denied } = {}) => {
  const tuned = [];
  const waits = [];
  const got = await window.WaveglassAutoGain.search(gains, {
    set: async (g) => { tuned.push(g); return tuned.length !== denied; },
    settle: async (ms) => { waits.push(ms); },
    read: async (g) => { const [, floor, top] = HEARD[band].find(([db]) => db === sum(g)); return lost ? null : { floor, top }; } });
  return { got, tuned, waits };
};
const [quiet, fm, near, nothing] = [await climb('433 MHz'), await climb('FM, a strong band'), await climb('a transmitter near'), await climb('nothing')];
const none = [await climb('433 MHz', { lost: true }), await climb('433 MHz', { denied: 1 }), await climb('433 MHz', { denied: quiet.tuned.length })];
check('every level stands on the steps of its stages, from the least gain to the most', () => {
  const { levels } = window.WaveglassAutoGain;
  const all = levels(gains);
  assert.deepEqual([all[0], all.at(-1)], [{ lna: 0, vga: 0 }, { lna: 40, vga: 62 }]);
  for (const at of all) for (const g of gains) assert.equal((at[g.id] - g.min) % g.step, 0);
  assert.equal(levels([{ id: 'agc', min: 0, max: 1, step: 1 }]).length, 2, 'a level is not tried twice');
});
check('the gain is found where the noise off the antenna stands over the one of the converter', () => {
  assert.deepEqual([quiet.got.why, sum(quiet.got.gains)], ['noise', 62]);
  assert.deepEqual([fm.got.why, sum(fm.got.gains)], ['noise', 40]);
  assert.deepEqual(quiet.tuned.at(-1), quiet.got.gains, 'and it is what the radio is left at');
  // every level waits for the samples of the gain before to run out
  assert.ok(quiet.waits.length === quiet.tuned.length - 1 && quiet.waits.every((ms) => ms >= 500));
});
check('a strong station stops the climb where it still has room; with no antenna it takes all there is', () => {
  assert.equal(near.got.why, 'strong');
  assert.ok(near.got.top <= -10 && near.got.top > -25, String(near.got.top));
  assert.deepEqual(near.tuned.at(-1), near.got.gains);
  assert.deepEqual([nothing.got.why, nothing.got.gains], ['most', { lna: 40, vga: 62 }]);
});
check('a radio that refuses, or sends no frame of the gain, is no answer', () => {
  assert.deepEqual(none.map((r) => r.got), [null, null, null]);
});
console.log('front end: all passed');

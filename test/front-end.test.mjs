// The front end the demo and the WebUSB radio state (src/demo.js LIMITS) is the HackRF's record,
// and the words of a frame's gains name no radio. Run: node test/front-end.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const check = (name, fn) => { fn(); console.log(`ok   ${name}`); };
globalThis.window = globalThis;
const require = createRequire(import.meta.url);
require('../src/demo.js');
require('../src/front-end.js');
require('../src/signals.js');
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
console.log('front end: all passed');

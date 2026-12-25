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
const record = (id) => JSON.parse(readFileSync(new URL(`../drivers/${id}.json`, import.meta.url), 'utf8'));

check('the radios in the page have the front end of their records', () => {
  for (const id of ['hackrf', 'sim']) {
    const { gains, switches } = record(id);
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
console.log('front end: all passed');

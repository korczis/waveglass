// The numbers a person types and a link carries (src/typed.js), against the cases of
// proofs/Waveglass/Typed.lean. In a real browser: test/e2e.cjs. Run: node --test test/typed.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/typed.js';
import { guards } from './guards.mjs';

const { frequency, shown, step } = globalThis.WaveglassTyped;
const UNIT = { 0: [''], 3: ['k', ' kHz', 'K'], 6: ['m', 'MHz', ' mhz'], 9: ['g', ' GHz'] };

test('a frequency is read as proven, with either decimal mark and any unit, and what is no one number is refused', () => {
  for (const [[text, unit], hz, line] of guards('Typed', 'frequency')) {
    for (const u of UNIT[unit]) for (const t of [text, text.replace('.', ',')]) assert.equal(frequency(` ${t}${u} `), hz, `${t}${u}: ${line}`);
  }
  assert.equal(frequency('1,234.5'), 0, 'two marks are no one number');
  assert.equal(frequency('9'.repeat(400)), 0, 'nor is one without end');
});
test('a frequency is shown to the hertz, and read again it is itself', () => {
  for (const [[hz], text, line] of guards('Typed', 'shown')) assert.equal(shown(hz), text, line);
  for (let hz = 1; hz < 1e11; hz = Math.ceil(hz * 1.0007) + (hz % 7)) assert.equal(frequency(shown(hz)), hz);
});
test('a link asks for a step that goes up, or gets the receiver\'s own', () => {
  for (const [[text, own], is, line] of guards('Typed', 'step')) assert.equal(step(text, own), is, line);
  assert.equal(step(null, 6250), 6250, 'a link that says none');
});

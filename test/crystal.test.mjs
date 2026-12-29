// The correction of a crystal on the page (src/crystal.js): its arithmetic against proofs/Waveglass/Crystal.lean, and
// its field over the page's own HTML in jsdom. In a real browser: test/many.cjs with a server's radio, test/e2e.cjs
// with one on USB. Run: node --test test/crystal.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/crystal.js';
import { guards } from './guards.mjs';

const { hardware, centre, read, typed, field, LIMITS } = globalThis.WaveglassCrystal;
const { document, Event } = new JSDOM(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '')).window;
const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);

test('the radio is asked for the nearest hertz of the corrected centre, as the server asks', () => {
  for (const [[asked, by], is, line] of guards('Crystal', 'hardware')) assert.equal(hardware(asked, by), is, line);
  for (const line of readFileSync(new URL('../native/radio/tests/data/proven.jsonl', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('["crystal"'))) {
    const [, asked, by, is] = JSON.parse(line);
    assert.equal(hardware(asked, by), is, line);
  }
  assert.deepEqual([centre({ freq: 100e6, ppm: 20 }), centre({ freq: 100e6, ppm: -1.5 }), centre({ freq: 100e6, ppm: 0 })], [100002000, 99999850, 100e6]);
});
test('a correction is a number a crystal can be off by, to a thousandth', () => {
  assert.deepEqual([read(1.23456), Object.is(read(-0.0001), 0), read(-200)], [1.235, true, -200]);
  for (const bad of ['3', NaN, Infinity, null]) assert.throws(() => read(bad), /ppm must be a number/);
  assert.throws(() => read(-201), /ppm must be within -200\.\.200/);
  assert.deepEqual([' 12,5 ', '\u22123', '-0.25', '1e1'].map(typed), [12.5, -3, -0.25, 10]);
  assert.ok(['', ' ', 'much', '1,2,3'].every((t) => Number.isNaN(typed(t))));
});
test('the field says the correction, asks the radio for another one, and shows the old one where it is refused', async () => {
  const asked = [];
  let takes = true;
  const f = field({ $, say, async tune(ppm) { asked.push(ppm); return takes; } });
  const seen = () => !$('crystal').classList.contains('hidden');
  const write = async (text) => { $('in-ppm').value = text; $('in-ppm').dispatchEvent(new Event('change')); await null; await null; };
  f.paint({});
  assert.equal(seen(), false, 'a radio whose program knows none');
  f.paint({ ppm: LIMITS });
  f.fill({});
  assert.deepEqual([seen(), $('in-ppm').value], [true, '0']);
  f.fill({ ppm: -12.5 });
  assert.equal($('in-ppm').value, '-12.5');
  await write('much');
  assert.deepEqual([$('ppm-wrong').textContent, $('ppm-wrong').classList.contains('hidden'), $('in-ppm').hasAttribute('aria-invalid'), asked], ['A number from -200 to 200.', false, true, []]);
  await write('7,25');
  assert.deepEqual([$('ppm-wrong').classList.contains('hidden'), $('in-ppm').hasAttribute('aria-invalid'), asked], [true, false, [7.25]]);
  f.fill({ ppm: 7.25 });
  takes = false;
  await write('9');
  assert.deepEqual([asked, $('in-ppm').value], [[7.25, 9], '7.25']);
  const sent = new Event('submit', { cancelable: true });
  $('crystal').dispatchEvent(sent);
  assert.equal(sent.defaultPrevented, true, 'Enter loads no page');
  f.told({ crystal: { kept: false, error: 'the disk is full' } });
  assert.match($('ppm-state').textContent, /could not be kept/);
  for (const radio of [{ crystal: { kept: true, error: null } }, {}]) { f.told(radio); assert.equal($('ppm-state').textContent, ''); }
});

// The gain stages and switches of a radio as a form and in the page's address (src/front-end.js), over jsdom.
// The records of the radios and a frame's words: test/front-end.test.mjs. Run: node --test test/gains.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document });
await import('../src/front-end.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const record = (id) => { const { gains, switches } = JSON.parse(readFileSync(new URL(`../drivers/${id}.json`, import.meta.url), 'utf8')); return { gains, switches }; };
function made() {
  document.body.innerHTML = '<form></form>';
  const box = document.querySelector('form');
  return { box, f: window.WaveglassFrontEnd({ box, esc, word: (t) => t.toUpperCase() }), names: () => [...box.querySelectorAll('input')].map((i) => [i.name, i.type]) };
}
const stage = (id) => ({ id: `s${id}`, label: 'x', min: 0, max: 99, step: 1 });

test('what a radio writes in the address is what it reads there, and an earlier radio\'s is gone: the proven cases', () => {
  for (const [[past, values, query, ids], read, line] of guards('Query', 'travels')) {
    const { f } = made();
    const q = new URLSearchParams(query.map(([id, v]) => [`s${id}`, String(v)]));
    f.paint({ gains: past.map(stage) });
    f.paint({ gains: values.map(([id]) => stage(id)) });
    f.toUrl(q, { gains: Object.fromEntries(values.map(([id, v]) => [`s${id}`, v])) });
    const other = made().f;
    other.paint({ gains: ids.map(stage) });
    const asked = other.fromUrl(q).gains || {};
    assert.deepEqual(ids.map((id) => asked[`s${id}`] ?? null), read, line);
  }
});
test('a link asks for a gain the stage has, the nearest one, and for none where it says no number: the proven cases', () => {
  for (const [[min, max, step, v], is, line] of guards('Query', 'near')) {
    const { f } = made();
    f.paint({ gains: [{ ...stage(1), min, max, step }] });
    assert.deepEqual(f.fromUrl(new URLSearchParams(`s1=${v}`)), { gains: { s1: is } }, line);
  }
  const { f } = made();
  f.paint({ gains: [stage(1)] });
  assert.deepEqual(['s1=', 's1=loud'].map((q) => f.fromUrl(new URLSearchParams(q))), [{}, {}]);
});
test('the form is the radio\'s own, says each stage in dB, and answers what it was filled with', () => {
  const { box, f, names } = made();
  const hackrf = record('hackrf');
  f.paint(hackrf);
  assert.deepEqual(names(), [...hackrf.gains.map((g) => [g.id, 'range']), ...hackrf.switches.map((s) => [s.id, 'checkbox'])]);
  const tuning = { gains: { lna: 16, vga: 30 }, switches: Object.fromEntries(hackrf.switches.map((s, i) => [s.id, i === 0])) };
  f.fill(tuning);
  assert.deepEqual(f.read(), tuning);
  assert.equal(document.getElementById('out-lna').textContent, '16 dB');
  const lna = document.getElementById('in-lna');
  lna.value = '24';
  lna.dispatchEvent(new window.Event('input'));
  assert.equal(document.getElementById('out-lna').textContent, '24 dB');
  const [first] = box.children;
  f.paint(record('hackrf'));
  assert.equal(box.firstElementChild, first, 'the same radio is not drawn again');
  assert.equal(box.querySelector('label').textContent.trim(), 'LNA GAIN 24 dB');
  f.paint(record('rtlsdr'));
  assert.equal(names().some(([n]) => n === 'lna'), false);
  f.paint({});
  assert.deepEqual([names(), f.read()], [[], { gains: {}, switches: {} }]);
});
test('a tuning says a stage flat or by its kind; a switch travels as 0 or 1', () => {
  const { f } = made();
  f.paint({ gains: [stage(1)], switches: [{ id: 'amp', label: 'Amp', powers_antenna: false }, { id: 'bias', label: 'Bias', powers_antenna: false }] });
  assert.deepEqual(f.values({ s1: 7, amp: true, switches: { bias: false } }), { s1: 7, amp: 1, bias: 0 });
  const p = { gains: { s1: 9 }, switches: { amp: false, bias: true } };
  assert.equal(f.text(p), 'S1 9 dB · BIAS');
  const q = new URLSearchParams();
  f.toUrl(q, p);
  assert.equal(String(q), 's1=9&amp=0&bias=1');
  assert.deepEqual(f.fromUrl(q), p);
  assert.deepEqual(f.fromUrl(new URLSearchParams('freq=1')), {}, 'an address that asks nothing of it');
});

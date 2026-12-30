// The gain stages and switches of a radio as a form and in the page's address (src/front-end.js), over jsdom; the
// settings of any device drawn from their descriptors too (src/gear/params.js).
// The records of the radios and a frame's words: test/front-end.test.mjs. Run: node --test test/gains.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document });
await import('../src/gear/params.js');
window.WaveglassParams = globalThis.WaveglassParams;
await import('../src/front-end.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const record = (id) => { const { gains, switches } = JSON.parse(readFileSync(new URL(`../drivers/${id}.json`, import.meta.url), 'utf8')); return { gains, switches }; };
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
function made(more = {}) {
  document.body.innerHTML = '<form></form>';
  const box = document.querySelector('form');
  const asked = [];
  return { box, asked, f: window.WaveglassFrontEnd({ box, esc, say, word: (t) => t.toUpperCase(), onSet: (update, d) => asked.push([update, d && d.key]), ...more }), names: () => [...box.querySelectorAll('input[name]')].map((i) => [i.name, i.type]) };
}
const at = (key) => document.getElementById(`in-${key}`);
const does = (el, what, value) => { if (value !== undefined) el.value = value; el.dispatchEvent(new window.Event(what)); };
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
  assert.equal(at('lna-number').value, '16');
  does(at('lna'), 'input', '24');
  assert.equal(at('lna-number').value, '24');
  const [first] = box.children;
  f.paint(record('hackrf'));
  assert.equal(box.firstElementChild, first, 'the same radio is not drawn again');
  assert.deepEqual([box.querySelector('label').textContent, at('lna-number').getAttribute('aria-label')], ['LNA GAIN', 'LNA GAIN, dB']);
  f.paint(record('rtlsdr'));
  assert.equal(names().some(([n]) => n === 'lna'), false);
  f.paint({});
  assert.deepEqual([names(), f.read()], [[], {}]);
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
test('a switch nobody knows the state of is neither on nor off, and is said so until it is known', () => {
  const { f } = made();
  f.paint({ switches: [{ id: 'amp', label: 'Amp', powers_antenna: false }] });
  const state = () => [at('amp').checked, at('amp').indeterminate, at('amp-wrong').textContent, at('amp-wrong').classList.contains('hidden'), at('amp').getAttribute('aria-describedby')];
  f.fill({ amp: null });
  assert.deepEqual(state(), [false, true, 'Whether it is on is unknown.', false, 'in-amp-wrong']);
  assert.deepEqual([f.text({ amp: null }), f.values({ amp: null }), window.WaveglassFrontEnd.text({ lna: 8, amp: null })], [' dB · AMP ?', {}, 'LNA 8 dB · AMP ?']);
  const q = new URLSearchParams();
  f.toUrl(q, { amp: null });
  assert.equal(String(q), '');
  f.fill({ amp: false });
  assert.deepEqual(state(), [false, false, '', true, null]);
});
test('an address leaves a switch that powers the antenna alone, and says which one it asked for', () => {
  const { f } = made();
  const one = (id, powers) => ({ id, label: id, ...(powers === undefined ? {} : { powers_antenna: powers }) });
  f.paint({ switches: [one('amp', false), one('bias', true), one('odd')] }); // the last by a server that does not say it
  const q = new URLSearchParams('amp=1&bias=1&odd=1');
  assert.deepEqual([f.fromUrl(q), f.heldBack(q)], [{ switches: { amp: true } }, ['BIAS', 'ODD']]);
  assert.deepEqual(f.heldBack(new URLSearchParams('amp=1&bias=0')), []);
  assert.deepEqual([f.powered({ switches: { amp: true, bias: true } }), f.powered({ switches: { amp: true } })], [['bias'], []], 'and which one is on');
  f.toUrl(q, { switches: { amp: false, bias: true, odd: true } });
  assert.equal(String(q), 'amp=0', 'nor does the page write it into a link');
});
test('a setting a radio describes that may power the antenna stands in no address, is taken from none, and is not sent again', () => {
  const { f } = made();
  const its = [{ key: 'feed', name: 'Feed', kind: 'switch' }, { key: 'lamp', name: 'Lamp', kind: 'switch', powers: false }];
  f.paint({ gains: [stage(1)], switches: [{ id: 'bias', label: 'Bias', powers_antenna: true }], params: its });
  const planted = new URLSearchParams('feed=1&lamp=1');
  assert.deepEqual([f.fromUrl(planted), f.heldBack(planted)], [{ settings: { lamp: true } }, ['FEED']]);
  const on = { gains: { s1: 7 }, switches: { bias: true }, settings: { feed: true, lamp: true } };
  assert.deepEqual(f.powered(on), ['bias', 'feed']);
  const q = new URLSearchParams('feed=1');
  f.toUrl(q, on);
  assert.equal(String(q), 's1=7&lamp=1', 'and one that was planted there goes');
  assert.match(document.getElementById(at('feed').getAttribute('aria-describedby')).textContent, /voltage on the antenna/);
  // after a question a tuning is sent again: its "on" may be an old one, by itself or among the others
  assert.deepEqual(f.harmless({ freq: 1, bias: true, feed: true, ...on }), { freq: 1, gains: { s1: 7 }, switches: {}, settings: { lamp: true } });
  assert.deepEqual(f.harmless({ freq: 1 }), { freq: 1 });
});
test('a switch that powers the antenna and that the page cannot draw is not sent again either', () => {
  const { f } = made();
  const { warn } = console;
  console.warn = () => {};
  f.paint({ switches: [{ id: 'bias', label: 'B'.repeat(81), powers_antenna: true }, { id: 'amp', label: 'A'.repeat(81), powers_antenna: false }], params: [{ key: 'feed', name: 'Feed', kind: 'range', min: 0, max: 9, step: 1 }, { key: 'lamp', kind: 'switch', powers: false }, null] });
  console.warn = warn;
  assert.equal(at('bias'), null, 'its label is too long');
  assert.deepEqual(f.harmless({ bias: true, feed: 3, switches: { bias: true, amp: true }, settings: { feed: 3, lamp: true } }), { switches: { amp: true }, settings: { lamp: true } });
  f.paint({ switches: [{ id: 'bias', label: 'Bias', powers_antenna: false }] });
  assert.deepEqual(f.harmless({ bias: true }), { bias: true }, 'another radio\'s is another switch');
});
test('all that the form stands at leaves out a described setting that may power the antenna: it is asked for when it is changed', () => {
  const { f, asked } = made();
  f.paint({ switches: [{ id: 'bias', label: 'Bias', powers_antenna: true }], params: [{ key: 'feed', name: 'Feed', kind: 'switch' }, { key: 'lamp', name: 'Lamp', kind: 'switch', powers: false }] });
  f.fill({ switches: { bias: true } }); // what the settings stand at, this radio does not say
  assert.deepEqual(f.read(), { switches: { bias: true }, settings: { lamp: false } });
  at('feed').checked = true;
  does(at('feed'), 'change');
  assert.deepEqual(asked, [[{ settings: { feed: true } }, 'feed']]);
});
test('an address, and a tuning sent again, carry a described setting only where it is proven that they may', () => {
  for (const [[powers, known], may, line] of guards('Drivers', 'carried')) {
    const { f, asked } = made({ records: { one: { switches: [{ id: 'feed', powers_antenna: known }] } } });
    f.paint({ params: [{ key: 'feed', name: 'Feed', kind: 'switch', default: true, ...(powers !== null && { powers }) }, { key: 'lamp', name: 'Lamp', kind: 'switch', default: true, powers: false }, null] });
    f.fill({ settings: { feed: false, lamp: false } });
    const q = new URLSearchParams();
    f.toUrl(q, { settings: { feed: true } });
    const again = f.harmless({ feed: true, settings: { feed: true } });
    at('defaults').click();
    assert.deepEqual([q.has('feed'), 'settings' in f.fromUrl(new URLSearchParams('feed=1')), 'feed' in again, 'feed' in again.settings, 'feed' in asked[0][0].settings], [may, may, may, may, may], line);
  }
});
test('a switch an older server does not explain is known from the records of the radios', () => {
  document.body.innerHTML = '<form></form>';
  const records = { a: { switches: [{ id: 'amp', powers_antenna: false }, { id: 'bias', powers_antenna: true }] }, b: {} };
  const f = window.WaveglassFrontEnd({ box: document.querySelector('form'), esc, say, word: String, records });
  f.paint({ switches: [{ id: 'amp', label: 'Amp' }, { id: 'bias', label: 'Bias' }] });
  const q = new URLSearchParams('amp=1&bias=1');
  assert.deepEqual([f.fromUrl(q), f.heldBack(q)], [{ switches: { amp: true } }, ['Bias']]);
  does(at('amp'), 'change'); // a page that wants to know of no change is told of none
});
test('what is changed is asked for at once, on a step of its own, and the defaults come back by one button', () => {
  const { asked, f } = made();
  f.paint({ gains: [{ ...stage(1), max: 40, step: 8, default: 16 }], switches: [{ id: 'amp', label: 'Amp', powers_antenna: false, default: false }] });
  f.fill({});
  const back = at('defaults');
  assert.deepEqual([at('s1').value, back.disabled], ['16', true]);
  does(at('s1-number'), 'change', '21');
  assert.deepEqual([at('s1').value, at('s1-number').value, back.disabled], ['24', '24', false]);
  does(at('s1'), 'change', '8');
  at('amp').checked = true;
  does(at('amp'), 'change');
  back.click();
  assert.deepEqual(asked, [[{ gains: { s1: 24 } }, 's1'], [{ gains: { s1: 8 } }, 's1'], [{ switches: { amp: true } }, 'amp'], [{ gains: { s1: 16 }, switches: { amp: false } }, null]]);
  assert.deepEqual([f.read(), back.disabled], [{ gains: { s1: 16 }, switches: { amp: false } }, true]);
});
test('a voltage on the antenna is said beside its switch and goes off without being asked for', () => {
  const { asked, f } = made();
  f.paint({ switches: [{ id: 'bias', label: 'Bias', powers_antenna: true }, { id: 'amp', label: 'Amp', powers_antenna: false }] });
  f.fill({ switches: { bias: true, amp: true } });
  assert.match(document.getElementById(at('bias').getAttribute('aria-describedby')).textContent, /voltage on the antenna/);
  assert.deepEqual([f.unpower(), f.read(), asked], [['bias'], { switches: { bias: false, amp: true } }, []]);
});
test('a device of one\'s own: a choice, words, an action that asks first, one that needs another, and what is advanced', () => {
  const { box, asked, f } = made();
  const own = [
    { key: 'mode', name: 'Mode', kind: 'choice', options: [{ value: 'slow', name: 'Slow' }, { value: 'fast', name: 'Fast' }], default: 'slow' },
    { key: 'rate', name: 'Rate', kind: 'range', min: 0, max: 10, step: 1, default: 5, needs: { key: 'mode', is: ['fast'] } },
    { key: 'lamp', name: 'Lamp', kind: 'switch', default: false },
    { key: 'glow', name: 'Glow', kind: 'switch', default: false, needs: { key: 'lamp', is: [true, false] } },
    { key: 'place', name: 'Place', kind: 'text', hint: 'attic', needed: true },
    { key: 'code', name: 'Code', kind: 'text', secret: true, advanced: true },
    { key: 'beep', name: 'Beep', kind: 'action' },
    { key: 'wipe', name: 'Wipe', kind: 'action', confirm: 'Everything on it is lost.' }];
  const warned = [];
  const { warn } = console;
  console.warn = (t) => warn && warned.push(t);
  f.show(own, ['odd: no name']);
  console.warn = warn;
  assert.deepEqual(warned, ['a setting left out: odd: no name']);
  f.fill({});
  assert.equal(document.getElementById(at('rate').getAttribute('aria-describedby')).textContent, 'Needs MODE: FAST');
  assert.match(document.getElementById('in-glow-needs').textContent, /^Needs LAMP: on \/ off$/);
  const off = () => at('rate').closest('fieldset').disabled;
  assert.equal(off(), true);
  does(at('mode'), 'change', 'fast');
  assert.equal(off(), false);
  assert.deepEqual([at('place').placeholder, at('place').required, at('code').type, at('code').closest('details').id], ['attic', true, 'password', 'in-advanced']);
  at('beep').click();
  const asks = at('wipe-ask').classList;
  at('wipe').click();
  assert.equal(asks.contains('hidden'), false);
  at('wipe-yes').click();
  assert.deepEqual([asks.contains('hidden'), document.activeElement.id, asked.map(([, key]) => key)], [true, 'in-wipe', ['mode', 'beep', 'wipe']]);
  assert.equal(box.querySelectorAll('fieldset').length, own.length);
});
test('why a value is not taken stands under its setting, which is unfolded and has the focus, until it is taken back', () => {
  const { f } = made();
  const options = ['a', 'b'].map((value) => ({ value, name: value }));
  f.show([{ key: 'plain', name: 'Plain', kind: 'text' }, { key: 'far', name: 'Far', kind: 'text', advanced: true }, { key: 'some', name: 'Some', kind: 'many', options }]);
  const wrong = (key) => { const p = at(`${key}-wrong`); return [p.textContent, p.classList.contains('hidden')]; };
  f.refuse('far', 'no such place');
  assert.deepEqual(wrong('far'), ['no such place', false]);
  assert.deepEqual([at('far').getAttribute('aria-describedby'), at('far').hasAttribute('aria-invalid')], ['in-far-wrong', true]);
  assert.deepEqual([at('advanced').open, document.activeElement], [true, at('far')]);
  f.refuse('some', 'one of them');
  assert.equal(document.activeElement, at('some').querySelector('input'), 'of many boxes the first has the focus');
  f.refuse('plain', 'too long');
  f.refuse('far', '');
  assert.deepEqual(wrong('far'), ['', true]);
  assert.deepEqual([at('far').getAttribute('aria-describedby'), at('far').hasAttribute('aria-invalid')], [null, false]);
  assert.equal(document.activeElement, at('plain'), 'what is taken back moves no one');
});
test('a number is written in its own unit, of many any are chosen, and what cannot work now may be out of sight', () => {
  const { box, asked } = made();
  const options = ['a', 'b'].map((value) => ({ value, name: value }));
  const f = window.WaveglassFrontEnd({ box, esc, say, word: (t) => t, onSet: (update, d) => asked.push([update, d.key]), unmet: 'hidden' });
  f.show([{ key: 'on', name: 'On', kind: 'switch', help: 'what it does' }, { key: 'hz', name: 'Middle', kind: 'number', scale: 1e6, unit: 'MHz', needed: true },
    { key: 'count', name: 'Count', kind: 'number' }, { key: 'some', name: 'Some', kind: 'many', options, needs: { key: 'on', is: [true] } }]);
  assert.deepEqual([box.querySelector('label[for=in-hz]').textContent, at('hz').required, at('count').required], ['Middle (MHz)', true, false]);
  assert.equal(at('on').getAttribute('aria-describedby'), 'in-on-help');
  f.fill({});
  const field = at('some').closest('fieldset');
  assert.deepEqual([field.classList.contains('hidden'), [...f.working()].includes('some')], [true, false]);
  does(at('hz'), 'change', '433.92');
  assert.deepEqual([asked.at(-1)[1], JSON.stringify(asked.at(-1)[0]).includes('433920000')], ['hz', true]);
  at('on').checked = true;
  does(at('on'), 'change');
  assert.deepEqual([field.classList.contains('hidden'), [...f.working()].includes('some')], [false, true]);
  f.fill({ on: true, hz: 100e6, count: 3, some: ['b'] });
  assert.deepEqual([at('hz').value, at('count').value, [...at('some').querySelectorAll('input')].map((b) => b.checked)], ['100', '3', [false, true]]);
  assert.match(JSON.stringify(f.read()), /"some":\["b"\]/);
  f.fill({ on: true });
  assert.deepEqual([...at('some').querySelectorAll('input')].map((b) => b.checked), [false, false], 'none is chosen');
});

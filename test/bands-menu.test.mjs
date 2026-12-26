// The bands of the Tune pane (src/bands-menu.js) on a small document: what each row says, what is asked of
// the page and where the focus goes. test/bands-menu.cjs does the same by hand in Chrome.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { page } from './tiny-dom.mjs';

globalThis.window = globalThis;
globalThis.CSS = { escape: (s) => s };
await import('../src/panels/kit.js');
await import('../src/bands.js');
await import('../src/finder.js');
await import('../src/bands-menu.js');
const BANDS = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8')).bands;
const say = (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i - 1]);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function menu(bands = BANDS) {
  const { document, $ } = page({ 'pane-tune': { 'band-finder': { 'find-form': { 'find-band': {} }, 'band-ruler': {}, 'band-here': {}, 'find-state': {}, 'find-list': {}, 'bands-list': {} } }, elsewhere: {} });
  globalThis.document = document;
  $('find-list').hidden = true;
  const asked = [];
  const view = globalThis.WaveglassBandsMenu({ $, say, word: (s) => s, esc, page: (b) => `<a data-page="${b.id}">page</a>`, parse: (s) => (/^[\d.]+$/.test(s) ? Math.round(Number(s) * 1e6) : 0), pick: ({ band, hz }) => asked.push([band && band.id, hz]) });
  view.draw(bands);
  const type = (text) => { $('find-band').focus(); $('find-band').value = text; $('find-band').fire('input'); };
  const rows = (id) => $(id).querySelectorAll('button');
  return { ...view, $, document, asked, type, rows, row: (id) => $('bands-list').querySelector(`[data-band="${id}"]`), lit: () => $('band-ruler').querySelectorAll('[data-lit="true"]').map((m) => m.dataset.mark) };
}
const REACH = [24e6, 1766e6];
const MARINE = { here: 'marine-vhf', dial: 156.8e6, reach: REACH, channels: [{ hz: 156.8e6, open: true, last: 1 }, { hz: 156.45e6, open: false, last: Date.now() - 5000 }, { hz: 156.05e6, open: false, last: 0 }] };

test('the bands stand in the order given, a script\'s own `order` with it, the one in use is marked, one out of reach says so', () => {
  const m = menu();
  m.paint(MARINE);
  assert.deepEqual(m.rows('bands-list').map((b) => b.dataset.band), BANDS.map((b) => b.id));
  assert.deepEqual(menu([...BANDS].reverse()).rows('bands-list').map((b) => b.dataset.band), BANDS.map((b) => b.id).reverse());
  assert.deepEqual(m.rows('bands-list').filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.dataset.band), ['marine-vhf']);
  const wifi = m.row('wi-fi-2-4-ghz');
  assert.deepEqual([wifi.disabled, wifi.querySelector('[data-range]').textContent], [true, 'out of reach']);
  assert.equal(m.$('band-here').textContent, 'Marine VHF · Ships · 1 on air');
  assert.deepEqual(m.lit(), ['marine-vhf']);
  m.paint({ ...MARINE, here: '', dial: 300e6, channels: [] });
  assert.equal(m.$('band-here').textContent, 'Outside the bands');
  assert.deepEqual(m.lit(), []);
});
test('a row tunes its band; the row pointed at, or reached by keys, lights its mark', () => {
  const m = menu();
  m.paint(MARINE);
  m.row('airband').click();
  m.$('bands-list').fire('click'); // between the rows
  assert.deepEqual(m.asked, [['airband', 0]]);
  m.row('pmr446').fire('pointerover');
  assert.deepEqual(m.lit(), ['pmr446']);
  m.$('bands-list').fire('pointerover');
  m.$('bands-list').fire('pointerleave');
  assert.deepEqual(m.lit(), ['marine-vhf']);
  m.row('gsm-900').fire('focusin');
  assert.deepEqual(m.lit(), ['gsm-900']);
  m.row('gsm-900').fire('focusout');
  assert.deepEqual(m.lit(), ['marine-vhf']);
});
test('what is typed is found, says when it is heard, and is tuned only when it is chosen', () => {
  const m = menu();
  m.paint(MARINE);
  const heard = () => m.$('find-list').querySelectorAll('[data-heard]').map((e) => [e.dataset.of, e.dataset.open, e.textContent]);
  m.type('16');
  assert.deepEqual([m.$('bands-list').hidden, m.$('find-list').hidden, m.$('find-state').textContent], [true, false, '5 found']);
  assert.deepEqual(heard()[0], ['marine-vhf', 'true', 'on air']);
  assert.deepEqual(heard()[1], ['pmr446', 'false', ''], 'nothing is said of a band that is not heard');
  m.type('156.45');
  assert.match(heard()[0][2], /^5(\.\d)? s ago$/);
  m.type('156.05');
  assert.equal(heard()[0][2], '', 'never heard');
  assert.deepEqual(m.asked, []);
  m.type('marine 16');
  assert.ok(m.$('find-form').fire('submit'));
  assert.deepEqual(m.asked, [['marine-vhf', 156.8e6]]);
  assert.deepEqual([m.$('find-band').value, m.$('find-list').hidden, m.document.activeElement.dataset.band], ['', true, 'marine-vhf']);
  m.type('300');
  m.$('find-list').querySelector('button').click();
  assert.deepEqual(m.asked[1], [null, 300e6]);
  assert.equal(m.document.activeElement, m.$('find-band'), 'no band holds it');
  m.type('airband');
  m.$('find-list').fire('click'); // between the rows
  m.$('elsewhere').focus();
  m.$('find-form').fire('submit');
  assert.deepEqual(m.asked[2], ['airband', 0]);
});
test('many are cut to eight and none is said to be none; one out of reach cannot be chosen', () => {
  const m = menu();
  m.paint(MARINE);
  m.type('wi-fi');
  assert.match(m.$('find-state').textContent, /^\d+ found, the first 8 shown$/);
  assert.equal(m.rows('find-list').length, 8);
  assert.ok(m.rows('find-list').every((b) => b.disabled && b.querySelector('[data-about]').textContent.startsWith('out of reach · ')));
  m.$('find-form').fire('submit');
  assert.deepEqual(m.asked, []);
  m.type('zzz');
  assert.match(m.$('find-state').textContent, /^Nothing is called that/);
});
test('the arrows go between the field and the rows, Escape empties the field, other keys are the page\'s', () => {
  const m = menu();
  m.paint(MARINE);
  const key = (k) => m.document.activeElement.fire('keydown', { key: k });
  const at = () => m.document.activeElement.dataset.at;
  m.type('16');
  assert.ok(key('ArrowDown'));
  assert.equal(at(), '0');
  key('ArrowDown'); assert.equal(at(), '1');
  key('ArrowUp'); key('ArrowUp');
  assert.equal(m.document.activeElement, m.$('find-band'));
  assert.equal(key('a'), false);
  assert.ok(key('Escape'));
  assert.equal(m.$('find-band').value, '');
  assert.equal(key('Escape'), false, 'nothing to empty');
  for (let i = 0; i < 20; i++) key('ArrowDown');
  assert.equal(m.document.activeElement.dataset.band, 'ads-b', 'the last one that can be reached');
  m.$('bands-list').querySelector('[data-page="airband"]').focus();
  assert.equal(key('ArrowDown'), false, 'a link is not a row');
});
test('a band whose script changed is drawn again, with what was being looked for; a name is markup nowhere', () => {
  const m = menu();
  m.paint(MARINE);
  m.look('maritime');
  assert.equal(m.document.activeElement, m.$('find-band'));
  assert.equal(m.rows('find-list').length, 0);
  m.draw(BANDS.map((b) => (b.id === 'marine-vhf' ? { ...b, label: 'Maritime <b>"1"</b>' } : b)));
  assert.equal(m.rows('find-list')[0].querySelector('[data-name]').textContent, 'Maritime <b>"1"</b>');
  assert.equal(m.row('marine-vhf').querySelector('b'), null);
});

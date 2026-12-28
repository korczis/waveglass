// The panel Found (src/panels/found.js) in jsdom, over the engine it ships with. The same panel in a
// real browser: test/e2e.cjs. Run: node --test test/found.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/bands.js';
import '../src/survey.js';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/panels/found.js');

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url));
const { bands } = JSON.parse(read('server/bands.json'));
const fm = bands.find((b) => b.id === 'fm-broadcast');
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
let here = 0;
const memory = await globalThis.WaveglassSurvey({ wasm: read('src/wasm/survey.wasm'), bands, here: () => here });
const frame = (t, mhz, peaks) => ({ t, freq: mhz * 1e6, rate: 8e6, floor: -90, db: Array(1024).fill(-90), peaks: peaks.map(([m, db, name]) => ({ hz: m * 1e6, db, name })) });
const see = (t, ...rest) => { here = t; memory.see(frame(t, ...rest)); };

const lines = { lineAt: () => null, lineWords: () => 'looks like interference', lineWhy: () => 'one of 8' };
function panel(survey = () => memory, more = {}) {
  memory.begin();
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const heard = [];
  let now = 1e6;
  const p = window.WaveglassPanels.found.make({ root, say, word: (w) => w.toUpperCase(), listen: (hz) => heard.push(hz), survey, ...lines, ...more });
  const paint = (more = {}) => { now += 1000; p.paint({ band: fm, frame: frame(0, 98, []), dial: 0, now, ...more }); };
  return { root, heard, paint, again: () => p.paint({ band: fm, frame: frame(0, 98, []), dial: 0, now }), rows: () => [...root.querySelectorAll('li')], says: () => root.lastChild.textContent };
}

test('it lists what was found with its grounds, and hatches what nobody looked at', () => {
  const { root, heard, paint, again, rows, says } = panel();
  assert.equal(window.WaveglassPanels.found.title(say), 'Found');
  paint();
  assert.equal(says(), 'Nothing found yet that this list would show.');
  for (let t = 1; t < 5; t += 1) see(t, 98, [[99.2, -40, 'VLTAVA'], [96, -60]]);
  again();
  assert.equal(rows().length, 0, 'once a second is enough');
  paint({ dial: 99.2e6 });
  const [low, high] = rows();
  assert.deepEqual([low, high].map((li) => li.querySelector('[data-name]').textContent), ['96.000', 'VLTAVA · 99.200']);
  assert.deepEqual([low, high].map((li) => li.firstChild.getAttribute('aria-pressed')), ['false', 'true']);
  assert.match(high.textContent, /on air\+50 dB.*Measured50 dB over the noise at most, heard in 4 of 4 looks, first 3.0 s ago.*Allocatedthe band plan has FM BROADCAST here.*Decodedits own transmission says VLTAVA/s);
  assert.doesNotMatch(low.textContent, /Decoded/);
  const look = [...root.querySelectorAll('[data-strip] span')].map((x) => (/repeating/.test(x.style.background) ? '/' : /brand/.test(x.style.background) ? '#' : '.')).join('');
  assert.match(look, /^\/+\.+.*#.*\.+\/+$/);
  assert.match(root.querySelector('[data-seen]').textContent, /^3\d % of this band looked at/);
  high.firstChild.click();
  assert.deepEqual(heard, [99.2e6]);
  const [ask, why] = [high.querySelector('[data-ask]'), high.querySelector('[data-why]')];
  for (const open of ['true', 'false']) {
    ask.click();
    assert.deepEqual([ask.getAttribute('aria-expanded'), why.classList.contains('hidden'), why.classList.contains('grid')], [open, open !== 'true', open === 'true']);
  }
});
test('a state is chosen, what is gone says since when, and the weaker rest is counted', () => {
  const { root, paint, rows, says } = panel();
  see(1, 98, [[99.2, -40]]);
  for (let t = 2; t < 6; t += 1) see(t, 98, [[96, -60]]);
  root.querySelector('[role="group"]').click(); // beside the buttons: nothing is chosen
  root.querySelector('[data-state="gone"]').click();
  paint();
  assert.equal(rows().length, 1);
  assert.match(rows()[0].textContent, /99\.200.* ago/s);
  assert.equal(rows()[0].querySelector('[data-dot]').title, 'gone');
  root.querySelector('[data-state="any"]').click();
  here = 400;
  paint();
  assert.equal(rows()[0].querySelector('[data-dot]').title, 'not looked at lately');
  // where no band is the span stands for it
  const many = Array.from({ length: 120 }, (_, k) => [500.1 + k * 0.025, -40]);
  see(500, 502, many);
  see(501, 502, many);
  paint({ band: { parts: [] }, frame: frame(0, 502, []) });
  assert.equal(rows().length, 100);
  assert.doesNotMatch(rows()[0].textContent, /Allocated/);
  assert.match(says(), /^and \d+ weaker ones$/);
});
test('a line of an even row is there, but nobody is on the air: what it cannot tell, and a named station, are', () => {
  const at = { 96: { coarse: false }, 97: { coarse: true }, 99.2: { coarse: false } };
  const { paint, rows } = panel(undefined, { lineAt: (x) => at[Math.round(x.at / 1e5) / 10] || null });
  for (let t = 1; t < 5; t += 1) see(t, 98, [[95, -50], [96, -50], [97, -50], [99.2, -40, 'VLTAVA']]);
  paint();
  assert.deepEqual(rows().map((li) => [li.querySelector('[data-when]').textContent, li.querySelector('[data-when]').title]),
    [['on air', ''], ['looks like interference', 'one of 8'], ['on air', ''], ['on air', '']]);
});
test('of a scan it shows the whole range, each find with the page of its band, once the server answered', () => {
  let answered = false;
  const far = { ask: (...q) => (answered ? memory.ask(...q) : null) };
  const { root, paint, again, rows } = panel(() => far, { lineAt: undefined, range: { from_mhz: 80, to_mhz: 120 }, bandPage: (label) => (label === 'FM broadcast' ? 'bands/fm-broadcast/' : '') });
  for (let t = 1; t < 9; t += 1) see(t, t < 5 ? 98 : 118, [[t < 5 ? 99.2 : 118.3, -40]]);
  paint({ band: undefined, frame: undefined });
  assert.equal(rows().length, 0, 'it was asked, and nothing came yet');
  answered = true;
  again();
  const pages = rows().map((li) => { const a = li.querySelector('[data-band]'); return a && [a.getAttribute('href'), a.textContent, a.nextSibling.hasAttribute('data-ask')]; });
  assert.deepEqual(pages, [['bands/fm-broadcast/', 'FM BROADCAST', true], null], 'a band with no page has no link');
  assert.match(root.querySelector('[data-seen]').textContent, /^\d\d % of the range looked at; the hatched rest is unknown, not empty\.$/);
  assert.match(root.querySelector('[data-strip]').getAttribute('aria-label'), /^\d\d % of the range looked at$/);
});
test('without its engine it waits', () => {
  const { paint, says } = panel(() => null);
  paint();
  assert.equal(says(), '');
});

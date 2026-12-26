// What runs before the first paint: the folded pane (src/rail-early.js) and the demo's banner
// (src/banner-early.js), over jsdom. In a real browser: test/e2e.cjs. Run: node --test test/early.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/board.js';
import { load } from './load.mjs';

/** Loads a script on a page at `url` whose storage holds `kept`; `blocked`: the browser gives none. */
function page(script, { url = 'https://site.example/', kept = {}, blocked = false } = {}) {
  const { window } = new JSDOM('<p id="demo-banner" class="hidden"></p>', { url });
  for (const [k, v] of Object.entries(kept)) window.localStorage.setItem(k, v);
  for (const k of ['document', 'location']) Object.defineProperty(globalThis, k, { configurable: true, value: window[k] });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { if (blocked) throw new Error('SecurityError'); return window.localStorage; } });
  load(script);
  return window;
}
const folded = (o) => page('src/rail-early.js', o).document.documentElement.classList.contains('pane-folded');
const banner = (url) => !page('src/banner-early.js', { url }).document.getElementById('demo-banner').classList.contains('hidden');

test('the pane is folded as the board says it was left', () => {
  const { window } = new JSDOM('', { url: 'https://site.example/' });
  const board = globalThis.WaveglassBoard.create({ storage: window.localStorage });
  for (const on of [true, false]) {
    board.set('folded', true);
    board.set('folded', on);
    assert.equal(folded({ kept: { ...window.localStorage } }), on);
  }
});
test('it is folded as a page before the board left it, and open where nothing can be read', () => {
  assert.equal(folded({ kept: { 'waveglass.pane.folded': '1' } }), true);
  assert.equal(folded({ kept: { 'waveglass.pane.folded': '0' } }), false);
  assert.equal(folded(), false);
  assert.equal(folded({ kept: { 'waveglass.state': '{' } }), false);
  assert.equal(folded({ blocked: true }), false);
});
test('the banner shows at once on the public site and where the demo is asked for, and nowhere else', () => {
  for (const [url, shows] of [['https://site.example/waveglass/app/', true], ['https://site.example/app/index.html', true], ['http://radio.example/?demo=1', true],
    ['http://radio.example/', false], ['http://radio.example/?demo=0', false], ['http://radio.example/app/docs/', false]]) assert.equal(banner(url), shows, url);
});

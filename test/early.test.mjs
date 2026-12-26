// What runs before the first paint: the folded pane and the room for the FM view (src/rail-early.js) and the demo's banner
// (src/banner-early.js), over jsdom. In a real browser: test/e2e.cjs. Run: node --test test/early.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/board.js';
import { load } from './load.mjs';

/** Loads a script on a page at `url` whose storage holds `kept`; `blocked`: the browser gives none. */
function page(script, { url = 'https://site.example/', kept = {}, blocked = false, wide = true } = {}) {
  const { window } = new JSDOM('<p id="demo-banner" class="hidden"></p><button id="fm-layout" class="hidden"></button>', { url });
  for (const [k, v] of Object.entries(kept)) window.localStorage.setItem(k, v);
  for (const k of ['document', 'location']) Object.defineProperty(globalThis, k, { configurable: true, value: window[k] });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { if (blocked) throw new Error('SecurityError'); return window.localStorage; } });
  globalThis.matchMedia = (query) => ({ matches: wide && query === '(min-width: 1024px)' });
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
test('a link to an FM station keeps the room of the FM view, on a wide page whose owner did not leave it', () => {
  const desk = (o) => {
    const { document } = page('src/rail-early.js', o);
    const on = document.documentElement.classList.contains('fm-desk');
    assert.deepEqual([...document.getElementById('fm-layout').classList], [on ? 'inline-flex' : 'hidden'], 'its button comes with it');
    return on;
  };
  const at = (query, more) => desk({ url: `https://site.example/app/?${query}`, ...more });
  for (const [query, is] of [['listen=99.1&m=wfm', true], ['f=99.1&m=wfm', true], ['listen=87.5&m=wfm', true], ['listen=108&m=wfm', true], ['listen=87.4&m=wfm', false], ['listen=108.1&m=wfm', false],
    ['f=99.1&listen=145.5&m=wfm', false], ['listen=99.1&m=nfm', false], ['listen=99.1', false], ['m=wfm', false], ['listen=x&m=wfm', false], ['', false]]) assert.equal(at(query), is, query);
  assert.equal(at('listen=99.1&m=wfm', { wide: false }), false, 'a phone has one column');
  const { window } = new JSDOM('', { url: 'https://site.example/' });
  const board = globalThis.WaveglassBoard.create({ storage: window.localStorage });
  for (const on of [false, true]) {
    board.set('fmDesk', on);
    assert.equal(at('listen=99.1&m=wfm', { kept: { ...window.localStorage } }), on, 'as it was left');
  }
});
test('the banner shows at once on the public site and where the demo is asked for, and nowhere else', () => {
  for (const [url, shows] of [['https://site.example/waveglass/app/', true], ['https://site.example/app/index.html', true], ['http://radio.example/?demo=1', true],
    ['http://radio.example/', false], ['http://radio.example/?demo=0', false], ['http://radio.example/app/docs/', false]]) assert.equal(banner(url), shows, url);
});

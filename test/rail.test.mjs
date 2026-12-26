// The rail and its panes (src/rail.js) over the page's own HTML in jsdom, wide and on a phone. In a real
// browser: test/panes.cjs. Run: node --test test/rail.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/board.js';
import { guards } from './guards.mjs';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
globalThis.window = globalThis;
await import('../src/rail.js');

function made({ wide = true, pane, drawer = true } = {}) {
  globalThis.document = new JSDOM(html, { url: 'http://radio.example/' }).window.document;
  const kept = {};
  const board = globalThis.WaveglassBoard.create({ storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem() {} } });
  if (pane) board.set('pane', pane);
  const w = { board, wide: { matches: wide }, sized: 0, up: false };
  w.sheet = drawer ? { isVisible: () => w.up, show: () => { w.up = true; }, hide: () => { w.up = false; } } : null;
  w.kinds = [...document.querySelectorAll('[data-pane-open]')].map((b) => b.dataset.paneOpen);
  w.button = (k) => document.querySelector(`[data-pane-open="${k}"]`);
  w.rail = window.WaveglassRail({ $: (id) => document.getElementById(id), board, wide: w.wide, drawer: () => w.sheet, resize: () => { w.sized += 1; } });
  /** Which pane is chosen, and whether its button says that it is seen. */
  w.state = () => [w.rail.open(), w.button(w.rail.open()).getAttribute('aria-expanded') === 'true'];
  w.shown = () => [...document.querySelectorAll('#sidebar [data-pane]')].filter((p) => !p.classList.contains('hidden')).map((p) => p.dataset.pane);
  return w;
}

test('each press does what it is proven to, wide and on a phone, and one pane is open at a time', () => {
  for (const wide of [true, false]) {
    for (const [[[first, seen], keys], after, line] of guards('Rail', 'presses')) {
      const w = made({ wide });
      w.rail.show(w.kinds[first]);
      if (!seen) w.rail.press(w.kinds[first]);
      assert.deepEqual(w.state(), [w.kinds[first], seen]);
      const states = keys.map((k) => { w.button(w.kinds[k]).firstElementChild.dispatchEvent(new document.defaultView.Event('click', { bubbles: true })); assert.deepEqual(w.shown(), [w.rail.open()]); return w.state(); });
      assert.deepEqual(states, after.map(([k, on]) => [w.kinds[k], on]), `${wide} ${line}`);
      assert.equal(document.querySelectorAll('[data-pane-open][aria-expanded="true"]').length, after.at(-1)[1] ? 1 : 0);
    }
  }
});
test('the pane and its fold are kept, and an unknown one falls to the first', () => {
  const w = made({ pane: 'sound' });
  assert.equal(w.rail.open(), 'sound');
  w.rail.press('sound');
  assert.deepEqual([w.board.get('folded'), w.board.get('pane'), w.sized, document.documentElement.classList.contains('pane-folded')], [true, 'sound', 1, true]);
  w.rail.show('about');
  assert.deepEqual([w.board.get('folded'), w.board.get('pane'), w.sized], [false, 'about', 2]);
  assert.equal(made({ pane: 'gone' }).rail.open(), w.kinds[0]);
});
test('a pane asked for from the FM view leaves that view, which covers the panes', () => {
  const w = made({ pane: 'sound' });
  document.documentElement.classList.add('fm-desk');
  w.board.on('fmDesk', (on) => document.documentElement.classList.toggle('fm-desk', on)); // src/app.js
  w.rail.paint();
  assert.deepEqual(w.state(), ['sound', false], 'under it no pane is seen');
  w.rail.press('sound');
  assert.deepEqual([w.state(), w.board.get('fmDesk'), w.board.get('folded')], [['sound', true], false, false]);
});
test('a click beside the buttons does nothing, and a page whose drawer is not made yet stands', () => {
  const w = made({ wide: false, drawer: false });
  document.getElementById('rail').click();
  w.rail.show('sound');
  assert.deepEqual([w.rail.open(), w.state()[1]], ['sound', false]);
});

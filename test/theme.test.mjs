// The dark mode of every page (src/theme.js) over jsdom, with Alpine's store as Alpine gives it. In a real
// browser: test/site.cjs. Run: node --test test/theme.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { load } from './load.mjs';

/** A page as the head left it, and its store once Alpine starts. */
function page(dark, blocked = false) {
  const { window } = new JSDOM(`<html class="${dark ? 'dark' : ''}"></html>`, { url: 'https://site.example/' });
  const w = { window, stores: {}, told: 0, html: window.document.documentElement };
  window.Alpine = { store: (name, value) => { w.stores[name] = value; } };
  Object.assign(globalThis, { window, document: window.document, Event: window.Event });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { if (blocked) throw new Error('SecurityError'); return window.localStorage; } });
  window.document.addEventListener('dark-mode', () => { w.told += 1; });
  load('src/theme.js');
  window.document.dispatchEvent(new window.Event('alpine:init'));
  return w;
}

test('the store begins as the page was painted, and a press turns it, keeps it and tells the charts', () => {
  for (const dark of [true, false]) {
    const w = page(dark);
    assert.equal(w.stores.theme.dark, dark);
    for (const [i, now] of [!dark, dark].entries()) {
      w.stores.theme.toggle();
      assert.deepEqual([w.stores.theme.dark, w.html.classList.contains('dark'), w.window.localStorage.getItem('color-theme'), w.told], [now, now, now ? 'dark' : 'light', i + 1]);
    }
  }
});
test('where storage is blocked it turns for this page', () => {
  const w = page(false, true);
  w.stores.theme.toggle();
  assert.deepEqual([w.html.classList.contains('dark'), w.told], [true, 1]);
});
test('a chart\'s tooltip takes its colours from the page', () => {
  const { window } = page(false);
  const { tooltip } = window.WaveglassTheme.chart;
  for (const c of [tooltip.backgroundColor, tooltip.borderColor, tooltip.textStyle.color]) assert.match(c, /^var\(--viz-\w+\)$/);
});

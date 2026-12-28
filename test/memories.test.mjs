// The stations kept in this browser (src/memories.js) over jsdom's storage. In a real browser: test/e2e.cjs.
// Run: node --test test/memories.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('', { url: 'http://radio.example/' });
Object.assign(globalThis, { window, document: window.document });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: window.localStorage });
await import('../src/memories.js');
const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const MODES = ['wfm', 'nfm', 'am'];
const KEY = 'waveglass.memories';

function made(kept, heard = '') {
  document.body.innerHTML = '<p id="memories-empty"></p><ul id="memories-list"></ul>';
  if (kept === undefined) localStorage.clear(); else localStorage.setItem(KEY, typeof kept === 'string' ? kept : JSON.stringify(kept));
  const w = { changes: 0, recalled: [] };
  w.m = window.WaveglassMemories({ $, say, esc, label: (mode) => ({ wfm: 'WFM', nfm: 'NFM', am: 'AM' })[mode] || mode, name: () => heard, page: (hz) => `<i>${hz}</i>`, onChange: () => { w.changes += 1; }, onRecall: (m) => w.recalled.push(m) });
  w.m.paint();
  w.rows = () => [...$('memories-list').children].map((li) => [...li.querySelectorAll('[data-recall] > span > span')].map((s) => s.textContent.trim()));
  return w;
}

test('the star keeps a station or forgets it, in order of frequency: the proven cases', () => {
  for (const [[[hz, mode], kept], after, line] of guards('Memories', 'toggle')) {
    const w = made(kept.map(([h, m]) => ({ hz: h, mode: MODES[m] })));
    w.m.toggle({ hz, mode: MODES[mode] });
    assert.deepEqual(w.m.load().map((m) => [m.hz, MODES.indexOf(m.mode)]), after, line);
    assert.equal(w.changes, 1);
    assert.equal($('memories-list').children.length, after.length);
  }
});
test('a row says the name heard now, else the one kept, else the frequency', () => {
  const kept = [{ hz: 99.1e6, mode: 'wfm', name: '<Kept>' }, { hz: 446.00625e6, mode: 'nfm', name: '' }];
  assert.deepEqual(made(kept).rows(), [['<Kept>', '99.100 MHz · WFM'], ['446.00625', 'NFM']]);
  assert.equal(made(kept, 'Heard').rows()[0][0], 'Heard');
  assert.equal($('memories-empty').classList.contains('hidden'), true);
  assert.deepEqual([made().rows(), $('memories-empty').classList.contains('hidden')], [[], false]);
});
test('two places a few hundred hertz apart are told apart, in the row and in what forgets it', () => {
  const w = made([{ hz: 14.2001e6, mode: 'am', name: '' }, { hz: 14.2004e6, mode: 'am', name: '' }]);
  assert.deepEqual(w.rows().map((r) => r[0]), ['14.2001', '14.2004']);
  assert.deepEqual([...document.querySelectorAll('[data-forget]')].map((b) => b.title), ['Forget 14.2001 MHz', 'Forget 14.2004 MHz']);
});
test('a click recalls a station or forgets it', () => {
  const kept = [{ hz: 99.1e6, mode: 'wfm', name: 'A' }, { hz: 99.1e6, mode: 'nfm', name: 'B' }];
  const w = made(kept);
  $('memories-list').click();
  $('memories-list').querySelector('[data-recall] span').click();
  assert.deepEqual(w.recalled, [kept[0]]);
  $('memories-list').querySelector('[data-forget][data-mode="nfm"]').click();
  assert.deepEqual(w.m.load(), [kept[0]]);
});
test('a station kept before its name came takes it, once', () => {
  const w = made([{ hz: 99.1e6, mode: 'wfm', name: '' }]);
  w.m.learn(99.1e6, 'wfm', '');
  w.m.learn(97.7e6, 'wfm', 'Other');
  assert.equal(w.changes, 0);
  w.m.learn(99.1e6, 'wfm', 'Radio');
  w.m.learn(99.1e6, 'wfm', 'Another');
  assert.deepEqual([w.m.find(99.1e6, 'wfm').name, w.changes], ['Radio', 1]);
});
test('what is unreadable, or says no mode, is no station; one of a receiver this radio lacks is kept under its own name', () => {
  assert.deepEqual(made('{').m.load(), []);
  assert.deepEqual(made('{"a":1}').m.load(), []);
  const w = made([{ hz: 'x', mode: 'wfm' }, { hz: 3 }, { hz: 1, mode: '<lsb>' }, { hz: 2, mode: 'am' }]);
  assert.deepEqual(w.m.load(), [{ hz: 1, mode: '<lsb>' }, { hz: 2, mode: 'am' }]);
  assert.equal(w.rows()[0][1], '<lsb>');
});

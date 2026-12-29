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
test('kept with its settings, a station stands there once and no other is touched: the proven cases', () => {
  for (const [[[hz, mode], kept], after, line] of guards('Memories', 'keep')) {
    const w = made(kept.map(([h, m]) => ({ hz: h, mode: MODES[m] })));
    w.m.keep({ hz, mode: MODES[mode], parameters: { afc: 1 } });
    assert.deepEqual(w.m.load().map((m) => [m.hz, MODES.indexOf(m.mode)]), after, line);
    assert.deepEqual(w.m.load().filter((m) => m.parameters).length, 1, line);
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
test('a station is kept again with the settings it has now, in the place of the old ones', () => {
  const w = made([{ hz: 446.00625e6, mode: 'nfm', name: 'PMR 1', parameters: { squelch: 0 } }, { hz: 99.1e6, mode: 'wfm' }]);
  w.m.keep({ hz: 446.00625e6, mode: 'nfm', name: 'PMR 1', parameters: { squelch: 6, afc: 2500 } });
  assert.deepEqual([w.m.load().length, w.m.find(446.00625e6, 'nfm').parameters, w.changes], [2, { squelch: 6, afc: 2500 }, 1]);
  w.m.keep({ hz: 27.205e6, mode: 'nfm', parameters: { width: 10000 } });
  assert.deepEqual(w.m.load().map((m) => m.hz), [27.205e6, 99.1e6, 446.00625e6], 'one not kept before is added in its place');
});
test('one picked by hand comes back with its receiver, one under Auto with the receiver of its frequency: the proven cases', () => {
  const { recalled } = window.WaveglassMemories;
  for (const [[hand, mode, own], answer, line] of guards('Memories', 'recalled')) {
    const { hand: picked, mode: with_ } = recalled({ mode, ...(hand !== null && { hand }) }, own);
    assert.deepEqual([picked, with_], answer, line);
  }
});
test('the settings are kept and set again as they are proven, and never one the radio refuses', () => {
  const { keeps, settings } = window.WaveglassMemories;
  const spec = (min, max, own) => ({ a: { min, max, default: own } });
  for (const [[hand, held, own], answer, line] of guards('Memories', 'keeps')) assert.equal(keeps(spec(0, 30, own), { a: held }, hand).a ?? null, answer, line);
  for (const [[min, max, own, kept], answer, line] of guards('Memories', 'settings')) assert.equal(settings(spec(min, max, own), kept === null ? {} : { a: kept }).a, answer, line);
});
test('a choice and a switch are set again where the receiver has them; what it lacks is left out', () => {
  const { keeps, settings } = window.WaveglassMemories;
  const specs = { deemph: { values: [50, 75], default: 50 }, stereo: { default: true }, width: { min: 100000, max: 260000, default: 220000 } };
  const held = { deemph: 75, stereo: true, width: 180000, afc: 3 };
  assert.deepEqual([keeps(specs, held, true), keeps(specs, held, false)], [{ deemph: 75, stereo: true, width: 180000 }, { deemph: 75, width: 180000 }]);
  assert.deepEqual(settings(specs, { ...held, stereo: false }), { deemph: 75, stereo: false, width: 180000 });
  assert.deepEqual(settings(specs, { deemph: 60, stereo: 'no', width: '180000', afc: 3 }), { deemph: 50, stereo: true, width: 220000 });
});

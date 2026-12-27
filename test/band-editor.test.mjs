// The editor of a band's view (src/band-editor.js) over the page's own HTML in jsdom, with an interpreter
// that answers as native/rhai does: { ok } or { error }. The real one in a real browser: test/e2e.cjs.
// Run: node --test test/band-editor.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { load } from './load.mjs';
import { kinds } from './receivers.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const html = read('src/index.html').replace(/<script[\s\S]*?<\/script>/g, '');
const KEY = 'waveglass.bands';
const script = (label) => JSON.stringify({ label, mhz: 98, mode: 'wfm' });
const SCRIPTS = { fm: script('FM'), pmr: script('PMR') };
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const settle = () => new Promise((r) => { setImmediate(r); });

function made({ kept, wasm = async () => 'bytes' } = {}) {
  const { window } = new JSDOM(html, { url: 'http://radio.example/' });
  Object.assign(globalThis, { window, document: window.document });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: window.localStorage });
  if (kept !== undefined) localStorage.setItem(KEY, kept);
  const w = { loads: 0, changes: [] };
  // the scripts of this test are JSON; one that begins with ! is wrong at a line, one with ? nowhere
  window.WaveglassBands = { ...globalThis.WaveglassBands, interpreter: async (bytes) => { assert.equal(bytes, 'bytes'); w.loads += 1;
    return (s) => (s[0] === '!' ? { error: { message: 'no such thing', line: 3 } } : s[0] === '?' ? { error: { message: 'too long' } } : { ok: JSON.parse(s) }); } };
  load('src/band-editor.js');
  const $ = (id) => document.getElementById(id);
  const dialog = $('band-dialog');
  Object.assign(dialog, { showModal: () => { dialog.open = true; }, close: () => { dialog.open = false; } });
  Object.assign(w, { $, dialog, window, editor: window.WaveglassBandEditor({ $, say, scripts: SCRIPTS, schema: JSON.parse(read('server/band.schema.json')), wasm, kinds: () => kinds, onChange: (id, band) => w.changes.push([id, band && band.label]) }) });
  w.kept = () => JSON.parse(localStorage.getItem(KEY));
  w.says = () => [[...$('band-errors').children].map((li) => li.textContent), /success/.test($('band-errors').className)];
  w.write = async (text) => { $('band-script').value = text; $('band-apply').click(); await settle(); };
  return w;
}

test('it opens on the script of the band in view, or on the reader\'s own', async () => {
  const w = made({ kept: JSON.stringify({ pmr: script('Mine') }) });
  assert.deepEqual([w.editor.has('fm'), w.editor.has('dab')], [true, false]);
  w.editor.open('fm');
  assert.deepEqual([w.dialog.open, w.$('band-script').value, w.$('band-file').textContent, w.says()[0]], [true, SCRIPTS.fm, 'bands/fm.rhai', []]);
  await settle();
  w.$('band-close').click();
  assert.equal(w.dialog.open, false);
  w.editor.open('pmr');
  assert.equal(w.$('band-script').value, script('Mine'));
  await settle();
  assert.equal(w.loads, 1, 'the interpreter is loaded once');
});
test('a script that runs and keeps the contract is the view, and stays in this browser until it is reset', async () => {
  const w = made();
  w.editor.open('fm');
  await w.write(script('Mine'));
  assert.deepEqual([w.changes, w.kept(), w.says()], [[['fm', 'Mine']], { fm: script('Mine') }, [['The view runs your version. It stays in this browser.'], true]]);
  w.$('band-reset').click();
  await settle();
  assert.deepEqual([w.changes[1], w.kept(), w.says(), w.$('band-script').value], [['fm', 'FM'], {}, [['The original is back.'], true], SCRIPTS.fm]);
});
test('a browser that keeps nothing is said, and neither the view nor what was kept changes', async () => {
  const w = made({ kept: JSON.stringify({ fm: script('Mine') }) });
  const kept = localStorage.getItem(KEY);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => kept, setItem() { throw new Error('QuotaExceededError'); } } });
  w.editor.open('fm');
  await w.write(script('Newer'));
  assert.deepEqual(w.says(), [['This browser did not keep your version, so the view stays as it was: its storage is full or closed to this page.'], false]);
  w.$('band-reset').click();
  await settle();
  assert.deepEqual(w.says(), [['This browser could not forget your version: check the storage of this site.'], false]);
  assert.deepEqual([w.changes, w.$('band-script').value], [[], script('Newer')]);
});
test('one that is wrong is said, and changes nothing', async () => {
  const w = made();
  w.editor.open('fm');
  for (const [text, line] of [['!', 'Line 3: no such thing'], ['?', 'too long'], ['{"label":"x","mode":"wfm"}', 'mhz is missing'],
    ['{"label":"x","mhz":7,"mode":"dsb"}', 'dsb is no receiver of this radio: wfm, nfm, am, usb, lsb, waveglass.profile.analysis.spectrum'],
    ['{"label":"x","mhz":7,"mode":"am","hear":"cw"}', 'cw is no receiver of this radio: wfm, nfm, am, usb, lsb, waveglass.profile.analysis.spectrum']]) {
    await w.write(text);
    assert.deepEqual(w.says(), [[line], false]);
  }
  assert.deepEqual([w.changes, w.kept()], [[], null]);
});
test('Ctrl or Cmd and Enter applies, and no key of the text reaches the page', async () => {
  const w = made();
  const heard = [];
  document.addEventListener('keydown', (e) => heard.push(e.key));
  w.editor.open('fm');
  const press = async (key, more) => { const e = new w.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }); w.$('band-script').dispatchEvent(e); await settle(); return e.defaultPrevented; };
  assert.deepEqual([await press('Enter'), await press('a', { ctrlKey: true }), w.changes.length], [false, false, 0]);
  assert.deepEqual([await press('Enter', { ctrlKey: true }), await press('Enter', { metaKey: true }), w.changes.length, heard], [true, true, 2, []]);
});
test('a script applied while the interpreter still loads is kept for its own band, though another is open by then', async () => {
  let give;
  const w = made({ wasm: () => new Promise((r) => { give = r; }) });
  w.editor.open('fm');
  const loads = [give];
  w.$('band-script').value = script('Mine');
  w.$('band-apply').click();
  loads.push(give);
  w.editor.open('pmr');
  loads.push(give);
  for (const g of loads) g('bytes');
  await settle();
  assert.deepEqual([w.changes, w.kept(), w.$('band-script').value, w.says()[0]], [[['fm', 'Mine']], { fm: script('Mine') }, SCRIPTS.pmr, []]);
});
test('the reader\'s own bands: one that no longer runs and one of no band here are left out; what is unreadable is none', async () => {
  const own = async (kept) => Object.entries(await made({ kept }).editor.own()).map(([id, b]) => [id, b.label]);
  assert.deepEqual(await own(JSON.stringify({ fm: '!', pmr: script('Mine'), gone: script('Old') })), [['pmr', 'Mine']]);
  for (const kept of ['{', 'null', undefined]) assert.deepEqual(await own(kept), []);
});
test('an interpreter that does not load is said', async () => {
  const w = made({ wasm: async () => { throw new Error('offline'); } });
  w.editor.open('fm');
  await settle();
  assert.deepEqual(w.says(), [['The interpreter did not load: offline'], false]);
});

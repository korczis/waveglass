// The editor of modules (src/band-editor.js) over the page's own HTML in jsdom, with the interpreter the
// page runs: every line and branch. The same in a real browser: test/e2e.cjs.
// Run: node --test test/band-editor.test.mjs (after scripts/native.sh, for src/wasm/rhai.wasm)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const at = (f) => new URL(`../${f}`, import.meta.url);
const json = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const page = () => new JSDOM(readFileSync(at('src/index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' }).window;
const window = page();
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage });
for (const f of ['bands', 'profiles', 'band-list', 'modules', 'band-editor']) await import(`../src/${f}.js`);
const { idOf, template } = globalThis.WaveglassBandEditor;
const kinds = globalThis.WaveglassProfiles.of(json('server/profiles.json').registry.profiles);
const { protocols } = json('server/protocols.json');

const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const PMR = readFileSync(at('bands/pmr446.rhai'), 'utf8');
const dialog = $('band-dialog');
let shown = 0;
Object.assign(dialog, { showModal() { this.open = true; shown += 1; }, close() { this.open = false; } }); // jsdom has no dialog
let changes = [];
const make = ($$, wasm) => globalThis.WaveglassBandEditor({ $: $$, say, scripts: { pmr446: PMR }, schema: json('server/band.schema.json'), kinds: () => kinds,
  wasm,
  lacks: (band) => globalThis.WaveglassModules.lacks(band, protocols), start: () => ({ hz: 868.3e6, mode: 'nfm', label: 'My "module"' }),
  onChange: (id, band) => changes.push([id, band]) });
const editor = make($, async () => readFileSync(at('src/wasm/rhai.wasm')));

const wait = async (done) => { for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => { setTimeout(r, 5); }); assert.ok(done(), `it said: ${$('band-errors').textContent}`); };
const lines = () => [...$('band-errors').children].map((li) => li.textContent);
const apply = async (source) => { if (source !== undefined) $('band-script').value = source; $('band-errors').textContent = ''; $('band-apply').click(); await wait(() => lines().length); return lines(); };
const kept = () => JSON.parse(localStorage.getItem('waveglass.bands') || '{}');

beforeEach(() => { localStorage.clear(); changes = []; dialog.open = false; });

test('an id is made of the label, whatever it is written in', () => {
  assert.deepEqual(['Meteostanice Žďár', ' 868 MHz! ', '雷'].map(idOf), ['own-meteostanice-zdar', 'own-868-mhz', 'own-module']);
});
test('the script to start from works at the frequency on the dial', async () => {
  editor.create();
  assert.deepEqual([$('band-script').value, dialog.open, $('band-dialog-title').textContent, $('band-file').textContent, $('band-reset').hidden],
    [template({ hz: 868.3e6, mode: 'nfm', label: 'My "module"' }), true, 'Your own module', '', true]);
  assert.match((await apply())[0], /^The view runs your version/);
  const [[id, band]] = changes;
  assert.deepEqual([id, band.id, band.label, band.mhz, band.mode, band.parts[0].from], ['own-my-module', id, 'My "module"', 868.3, 'nfm', 868.2]);
  assert.equal(globalThis.WaveglassModules.resolve([band], { freq: 868.3e6, listen: 0, rate: 0 }).by, 'channel');
  assert.deepEqual([$('band-file').textContent, $('band-reset').hidden, $('band-reset').textContent], ['own-my-module.rhai', false, 'Delete this module']);
});
test('it keeps its id when it gets another label, and a second one of the same name is refused', async () => {
  editor.create();
  await apply();
  await apply($('band-script').value.replace('My \\"module\\"', 'Gate'));
  assert.deepEqual([Object.keys(kept()), changes[1][0], changes[1][1].label], [['own-my-module'], 'own-my-module', 'Gate']);
  $('band-new').click();
  assert.deepEqual(await apply(), ['You already have a module called My "module": give this one another label.']);
  assert.equal(changes.length, 2);
});
test('one of your own is deleted, and the others stay', async () => {
  editor.create();
  await apply();
  editor.create();
  await apply(template({ hz: 1e8, mode: 'am', label: 'Second' }));
  $('band-reset').click();
  assert.deepEqual([Object.keys(kept()), dialog.open, changes.at(-1)], [['own-my-module'], false, ['own-second', null]]);
});
test('a script that is wrong says where, and nothing is kept', async () => {
  editor.open('pmr446');
  assert.deepEqual([$('band-script').value, $('band-file').textContent, $('band-dialog-title').textContent], [PMR, 'bands/pmr446.rhai', 'Edit this view']);
  assert.match((await apply('#{\n label: }'))[0], /^Line 2: /);
  assert.match((await apply('|x| x'))[0], /^Output type incorrect/, 'what has no line is said without one');
  assert.match((await apply('#{ label: "PMR446", mhz: 446.1, mode: "nfm", colour: 1 }'))[0], /^colour is not a key/);
  assert.match((await apply('#{ label: "PMR446", mhz: 446.1, mode: "lsb" }'))[0], /^lsb is no receiver of this radio: /);
  assert.match((await apply('#{ label: "PMR446", mhz: 446.1, mode: "nfm", panels: ["devices"] }')).join(' '), /devices/);
  assert.deepEqual([changes, kept()], [[], {}]);
});
test('a shipped view is changed with the keyboard, read again, and put back', async () => {
  editor.open('pmr446');
  $('band-script').value = '#{ label: "Mine", mhz: 446.1, mode: "nfm" }';
  let outside = 0;
  document.addEventListener('keydown', () => { outside += 1; });
  const key = (init) => { const e = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); $('band-script').dispatchEvent(e); return e.defaultPrevented; };
  assert.deepEqual([key({ key: 'Enter' }), key({ key: 'm' }), key({ key: 'Enter', metaKey: true })], [false, false, true]);
  await wait(() => changes.length === 1);
  assert.deepEqual([changes[0][0], changes[0][1].label, outside], ['pmr446', 'Mine', 0]);
  $('band-close').click();
  assert.equal(dialog.open, false);
  editor.open('pmr446');
  assert.match($('band-script').value, /Mine/);
  assert.equal($('band-reset').textContent, 'Back to the original');
  $('band-reset').click();
  await wait(() => changes.length === 2);
  assert.deepEqual([$('band-script').value, kept(), changes[1][1].label, lines()], [PMR, {}, 'PMR446', ['The original is back.']]);
});
test('what is kept is read when the page starts: what does not run or belongs to nothing is left out', async () => {
  const good = template({ hz: 1e8, mode: 'am', label: 'A' });
  localStorage.setItem('waveglass.bands', JSON.stringify({ 'own-a': good, 'own-b': '#{', pmr446: PMR, gone: good }));
  assert.deepEqual(Object.keys(await editor.own()), ['own-a', 'pmr446']);
  for (const text of ['not json', 'null']) { localStorage.setItem('waveglass.bands', text); assert.deepEqual(await editor.own(), {}); }
});
test('a script is opened from a file and saved to one', async () => {
  const input = $('band-open');
  const give = async (files) => { Object.defineProperty(input, 'files', { value: files, configurable: true }); input.dispatchEvent(new window.Event('change')); await new Promise((r) => { setImmediate(r); }); };
  editor.open('pmr446');
  const before = shown;
  await give([]);
  assert.equal($('band-script').value, PMR);
  await give([{ text: async () => '#{ label: "Filed", mhz: 100, mode: "am" }' }]);
  assert.deepEqual([$('band-script').value, $('band-dialog-title').textContent, shown], ['#{ label: "Filed", mhz: 100, mode: "am" }', 'Your own module', before]);
  const saved = [];
  URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:x'; };
  URL.revokeObjectURL = (url) => saved.push(url);
  window.HTMLAnchorElement.prototype.click = function click() { saved.push(this.download); };
  $('band-save').click();
  await apply();
  $('band-save').click();
  assert.equal(await saved[0].text(), '#{ label: "Filed", mhz: 100, mode: "am" }');
  assert.deepEqual([saved[1], saved[2], saved[4]], ['module.rhai', 'blob:x', 'own-filed.rhai']);
});
test('without the interpreter each press says so, and what is kept stays', async () => {
  const { document: far } = page(); // a page of its own: the first editor's buttons are not pressed too
  const $far = (id) => far.getElementById(id);
  Object.assign($far('band-dialog'), { showModal() {}, close() {} });
  const other = make($far, async () => { throw new Error('offline'); });
  localStorage.setItem('waveglass.bands', JSON.stringify({ pmr446: PMR }));
  await assert.rejects(other.own(), /offline/);
  for (const press of [() => other.open('pmr446'), () => $far('band-apply').click(), () => $far('band-reset').click()]) {
    $far('band-errors').textContent = '';
    press();
    await new Promise((r) => { setTimeout(r, 20); });
    assert.equal($far('band-errors').textContent, 'The interpreter did not load: offline');
  }
  assert.deepEqual([Object.keys(kept()), changes], [['pmr446'], []]);
});

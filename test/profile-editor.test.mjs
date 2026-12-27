// The dialog of receivers of one's own (src/profile-editor.js) over the page's own HTML in jsdom, every
// line and branch. The same dialog in a real browser, over a real server: test/profiles.cjs.
// Run: node --test test/profile-editor.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const at = (f) => new URL(`../${f}`, import.meta.url);
const { window } = new JSDOM(readFileSync(at('src/index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' });
Object.assign(globalThis, { window, document: window.document, sessionStorage: window.sessionStorage });
window.WaveglassProfiles = { RULES: { squelch: { about: 'Squelch' } } };
await import('../src/profile-editor.js');

const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tick = () => new Promise((r) => { setImmediate(r); });
const click = async (el) => { el.click(); await tick(); };
const lines = () => [...$('profile-errors').children].map((li) => li.textContent);
const good = () => $('profile-errors').className.includes('success');
const key = (init) => { const e = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); $('profile-source').dispatchEvent(e); return e; };

let own;
let fails; // what the next change is refused with
let asked;
const change = async (...what) => { asked.push(what); if (fails) throw fails; };
const target = { where: 'Kept here.', own: () => own,
  install: async (source, accept) => { await change('install', source, ...(accept ? [true] : [])); return source === 'nameless' ? { id: 'local.profile.x' } : { id: 'local.profile.x', label: 'Mine' }; },
  remove: (id) => change('remove', id) };
const dialog = $('profile-dialog');
Object.assign(dialog, { showModal() { this.open = true; }, close() { this.open = false; } }); // jsdom has no dialog
window.WaveglassProfileEditor({ $, say, word: String, heard: (t) => `(${t})`, esc, start: 'an example', target: () => target });

beforeEach(async () => {
  [own, fails, asked] = [[], null, []];
  $('profile-source').value = '';
  await click($('btn-profiles'));
});

test('it opens with an example, keeps what was written, and closes', async () => {
  assert.deepEqual([dialog.open, $('profile-source').value, $('profile-where').textContent, lines()], [true, 'an example', 'Kept here.', []]);
  assert.match($('profile-list').textContent, /None yet/);
  assert.equal($('profile-source').selectionStart, 0, 'it is read from its start');
  $('profile-source').value = 'mine';
  await click($('profile-close'));
  assert.equal(dialog.open, false);
  await click($('btn-profiles'));
  assert.equal($('profile-source').value, 'mine');
});

test('a package is put in by the button and by the keyboard, and the page hears no other key', async () => {
  await click($('profile-put'));
  assert.deepEqual([asked, good(), lines(), $('profile-put').disabled], [[['install', 'an example']], true, ['Mine is in: choose it beside the dial.'], false]);
  $('profile-source').value = 'nameless';
  let outside = 0;
  document.addEventListener('keydown', () => { outside += 1; });
  assert.deepEqual([key({ key: 'Enter', ctrlKey: true }).defaultPrevented, key({ key: 'Enter' }).defaultPrevented, key({ key: 'm' }).defaultPrevented], [true, false, false]);
  await tick();
  assert.equal(key({ key: 'Enter', metaKey: true }).defaultPrevented, true);
  await tick();
  assert.deepEqual([asked.length, outside, lines()], [3, 0, ['local.profile.x is in: choose it beside the dial.']]);
});

test('a refusal says where, what and what helps', async () => {
  const refused = async (e) => { fails = Object.assign(new Error('no'), e); await click($('profile-put')); assert.equal(good(), false); return lines(); };
  assert.deepEqual(await refused({}), ['(no)']);
  assert.deepEqual(await refused({ line: 4, refusals: [] }), ['Line 4: (no)']);
  assert.match((await refused({ status: 401 }))[0], /admin key/);
  assert.deepEqual(await refused({ refusals: [{ field: 'id', message: 'taken', remedy: 'choose another' }, { message: 'too big' }] }), ['id: (taken) (choose another)', '(too big)']);
});

test('a package with expressions of its own is shown with them, and taken at the second press', async () => {
  const rules = { squelch: 'usual && tone_hz == 88.5', other: '1' };
  const carries = () => Object.assign(new Error('no'), { refusals: [{ code: 'carries_rules', value: rules }] });
  const press = async (text) => { $('profile-source').value = text; await click($('profile-put')); return asked.at(-1); };
  [fails, asked.length] = [carries(), 0];
  assert.deepEqual([await press('mine'), good()], [['install', 'mine'], false]);
  assert.deepEqual([lines().length, lines()[1], $('profile-put').textContent], [3, 'Squelch: usual && tone_hz == 88.5', 'Add it with these expressions']);
  // another text is another package: it is asked about again
  $('profile-source').value = 'mine, changed';
  $('profile-source').dispatchEvent(new window.Event('input'));
  assert.deepEqual([lines(), $('profile-put').textContent], [[], 'Check and add']);
  $('profile-source').dispatchEvent(new window.Event('input'));
  assert.equal((await press('mine, changed')).length, 2);
  fails = null;
  assert.equal((await press('mine, changed'))[2], true);
  assert.deepEqual([good(), $('profile-put').textContent], [true, 'Check and add']);
});

test('what is there is listed as text, edited and removed', async () => {
  own = [{ id: 'local.profile.a', label: '<b>A', source: 'its source' }, { id: 'local.profile.b', broken: 'too old' }];
  await click($('btn-profiles'));
  const [a, b] = $('profile-list').children;
  assert.deepEqual([a.querySelector('b'), a.textContent.includes('<b>A'), b.textContent.includes('(too old)'), b.querySelector('[data-edit]')], [null, true, true, null]);
  await click(a); // beside the buttons
  assert.deepEqual([asked, $('profile-source').value], [[], 'an example']);
  await click(a.querySelector('[data-edit]'));
  assert.deepEqual([$('profile-source').value, document.activeElement.id], ['its source', 'profile-source']);
  fails = new Error('in use');
  await click(b.querySelector('[data-remove]'));
  assert.deepEqual([good(), lines()], [false, ['(in use)']]);
  [fails, own] = [null, []];
  await click($('profile-list').querySelector('[data-remove]'));
  assert.deepEqual([asked.at(-1), good(), lines(), $('profile-list').children.length], [['remove', 'local.profile.a'], true, ['Removed.'], 1]);
});

test('a file is read into the text, and the same one again', async () => {
  let files = [{ text: async () => 'from a file' }];
  Object.defineProperty($('profile-file'), 'files', { configurable: true, get: () => files });
  const chosen = async () => { $('profile-file').dispatchEvent(new window.Event('change')); await tick(); };
  await chosen();
  assert.equal($('profile-source').value, 'from a file');
  files = [];
  await chosen();
  assert.equal($('profile-source').value, 'from a file');
});

test('a server is asked with the admin key of this tab, and its refusal comes back whole', async () => {
  const sent = [];
  let answer = { ok: true, status: 200, json: async () => ({ id: 'local.profile.x' }) };
  globalThis.fetch = async (url, init) => { sent.push([init.method, url, init.headers, init.body]); return answer; };
  let told = 0;
  const server = window.WaveglassProfileEditor.onServer(async () => { told += 1; });
  assert.deepEqual(await server.install('text'), { id: 'local.profile.x' });
  await server.install('text', true);
  assert.equal(sent.pop()[3], '{"source":"text","accept_rules":true}');
  sessionStorage.setItem('waveglass.admin', 'key');
  await server.remove('local.profile.x/y');
  assert.deepEqual(sent, [['POST', 'api/profiles', { Authorization: 'Bearer ', 'Content-Type': 'application/json' }, '{"source":"text"}'],
    ['DELETE', 'api/profiles/local.profile.x%2Fy', { Authorization: 'Bearer key' }, undefined]]);
  answer = { ok: false, status: 400, statusText: 'Bad Request', json: async () => ({ error: 'no', refusals: [{ code: 'script' }] }) };
  await assert.rejects(server.install(''), { message: 'no', status: 400, refusals: [{ code: 'script' }] });
  answer = { ...answer, status: 502, json: async () => { throw new Error('no JSON'); } };
  await assert.rejects(server.install(''), { message: 'Bad Request', status: 502, refusals: [] });
  assert.equal(told, 3);
});

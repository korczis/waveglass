// Radios by their address (src/address.js) in jsdom: what an address means, the list of those kept, and
// what is said when one does not answer. In a real browser: test/radios.cjs.
// Run: node --test test/address.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/board.js';
import { guards } from './guards.mjs';

const { window } = new JSDOM('<form id="address-form"><input id="in-address"></form><p id="address-state"></p><ul id="address-list"></ul>', { url: 'https://site.example/app/' });
let place = { protocol: 'https:', origin: 'https://site.example' };
Object.assign(globalThis, { window, document: window.document });
Object.defineProperty(globalThis, 'location', { configurable: true, get: () => place });
let may; // what the browser says of the local network; null where it knows no such permission
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { permissions: { query: async () => { if (may === null) throw new TypeError('no such name'); return { state: may }; } } } });
await import('../src/radios.js');
window.WaveglassRadioRows = globalThis.WaveglassRadioRows;
await import('../src/address.js');

const { base } = window.WaveglassAddresses;
const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const text = (secure, port) => `${secure ? 'https' : 'http'}://attic.local${port === null ? '' : `:${port}`}`;

test('an address is a number, a name or a link; anything else is none', () => {
  for (const [typed, is] of [['192.0.2.20', 'http://192.0.2.20:8073'], [' attic.local:9000 ', 'http://attic.local:9000'], ['https://radio.example/app/?a=1', 'https://radio.example'],
    ['http://attic.local:80/app/', 'http://attic.local:80'], ['attic.local:080?x', 'http://attic.local:80'], ['attic.local/a:80', 'http://attic.local:8073'], ['[2001:db8::80]', 'http://[2001:db8::80]:8073'],
    ['HTTP://ATTIC.local', 'http://attic.local:8073'], ['', ''], ['  ', ''], ['no address at all', ''], ['http://', ''], ['a,b', '']]) assert.equal(base(typed), is, typed);
});
test('what is kept is what was typed, read again too: the proven cases', () => {
  for (const [[secure, port], kept, line] of guards('Address', 'base')) {
    assert.equal(base(text(secure, port)), text(secure, kept), line);
    assert.equal(base(base(text(secure, port))), base(text(secure, port)), line);
  }
});

/** The part over the page's own form; `answers(url)` is what the radio there says, or throws. */
function part({ answers = () => ({ station: 'Attic' }), kept = [], join } = {}) {
  for (const id of ['address-form', 'address-list']) $(id).replaceWith($(id).cloneNode(id === 'address-form'));
  $('address-list').replaceChildren();
  $('address-state').textContent = '';
  const board = globalThis.WaveglassBoard.create({ storage: { getItem: () => null, setItem() {}, removeItem() {} } });
  board.set('radios', kept);
  const w = { board, joined: [], error: false, shown: '', select: globalThis.WaveglassRadioChoice(), seen: [] };
  w.at = window.WaveglassAddresses({ $, board, say, heard: (t) => `heard: ${t}`, danger: (el, on) => { w.error = on; }, shown: () => w.shown, select: w.select,
    at: (url) => ({ url, status: async (signal) => { w.seen.push(signal); return answers(url); } }), join: async (s, status) => { w.joined.push(s.url); w.shown = s.url; if (join) await join(w, status); } });
  w.rows = () => [...$('address-list').querySelectorAll('li')].map((li) => [li.querySelector('[data-name]').textContent, li.querySelector('[data-about]').textContent, li.firstChild.getAttribute('aria-pressed')]);
  return w;
}
const settle = () => new Promise((r) => { setTimeout(r, 5); });
const send = async (typed) => { $('in-address').value = typed; $('address-form').dispatchEvent(new window.Event('submit', { cancelable: true })); await settle(); };
const no = (name, message = 'it said no') => () => { throw Object.assign(new Error(message), { name }); };
const lost = () => { throw new TypeError('fetch failed'); };

test('a radio is joined, kept with its name, chosen again and forgotten', async () => {
  may = 'granted';
  const w = part();
  await send('192.0.2.20');
  assert.deepEqual([w.joined, w.error, $('address-state').textContent, $('in-address').value], [['http://192.0.2.20:8073'], false, '', '']);
  assert.deepEqual(w.rows(), [['Attic', '192.0.2.20:8073', 'true']]);
  w.shown = '';
  w.at.paint();
  $('address-list').querySelector('button[data-address]').click();
  await settle();
  assert.equal(w.joined.length, 2);
  assert.equal(w.board.get('radios').length, 1, 'once in the list');
  const forget = $('address-list').querySelector('[aria-label]');
  assert.equal(forget.getAttribute('aria-label'), 'Forget 192.0.2.20:8073');
  forget.click();
  assert.deepEqual([w.rows(), w.board.get('radios'), document.activeElement.id], [[], [], 'in-address']);
});
test('a radio without a name is called by its address, and twenty are kept', async () => {
  const w = part({ answers: () => ({}), kept: Array.from({ length: 20 }, (_, i) => ({ url: `http://192.0.2.${i}:8073`, name: '' })) });
  assert.deepEqual(w.rows()[3], ['192.0.2.3:8073', '192.0.2.3:8073', 'false']);
  await send('192.0.2.99');
  assert.deepEqual([w.rows().length, w.rows().at(-1)[0], w.rows()[0][0]], [20, '192.0.2.99:8073', '192.0.2.1:8073']);
});
test('a radio kept before its port 80 was said is the same one when it is typed again', async () => {
  const w = part({ kept: [{ url: 'http://attic.local', name: 'Attic' }, { url: 'http://192.0.2.7:8073', name: 'Shed' }, { url: 'https://radio.example', name: 'Far' }] });
  assert.deepEqual(w.board.get('radios').map((r) => r.url), ['http://attic.local:80', 'http://192.0.2.7:8073', 'https://radio.example']);
  await send('attic.local:80');
  assert.deepEqual(w.board.get('radios').map((r) => r.url), ['http://192.0.2.7:8073', 'https://radio.example', 'http://attic.local:80']);
});
test('what is no address is said, and nothing is asked', async () => {
  const w = part();
  await send('no address at all');
  assert.match($('address-state').textContent, /^that is no address/);
  assert.deepEqual([w.error, w.joined], [true, []]);
});
test('the origin of a radio\'s own page leads back to it, and is opened only for a yes', async () => {
  for (const [[secure, port], kept, line] of guards('Address', 'offered')) {
    const w = part();
    w.at.offer(text(secure, port));
    assert.equal($('in-address').value, text(secure, kept), line);
    assert.deepEqual([w.joined, $('address-state').textContent], [[], 'A link brought this address. Connect opens it.']);
    await send($('in-address').value);
    assert.deepEqual(w.joined, [text(secure, kept)], line);
  }
  const w = part();
  w.at.offer('http://[2001:db8::1]/');
  assert.equal($('in-address').value, 'http://[2001:db8::1]:80');
  w.at.offer('no address at all');
  assert.deepEqual([$('in-address').value, w.joined], ['', []]);
});
test('a radio that does not answer says why, and the page keeps what it had', async () => {
  const said = async (answers, { state = 'granted', url = 'http://192.0.2.20:8073', served = true, from = 'https:' } = {}) => {
    may = state;
    place = { protocol: from, origin: 'https://site.example' };
    globalThis.fetch = async () => { if (!served) throw new TypeError('no'); return {}; };
    const w = part({ answers });
    assert.equal(await w.at.choose(url), false);
    assert.deepEqual([w.joined, w.error, w.board.get('radios')], [[], true, []]);
    return $('address-state').textContent;
  };
  assert.equal(await said(no('Error', 'the key is wrong')), 'heard: the key is wrong');
  assert.match(await said(lost, { state: null }), /^this browser lets no secure page reach/);
  assert.match(await said(lost, { state: 'denied' }), /^the browser keeps this page off your network/);
  assert.match(await said(lost, { url: 'http://attic:8073' }), /by its number, not by its name$/);
  assert.match(await said(no('TimeoutError'), { served: false }), /^nothing answers there/);
  assert.match(await said(lost, { url: 'http://attic.local:8073' }), /start the radio with --origins https:\/\/site\.example$/);
  assert.match(await said(lost, { from: 'http:', url: 'http://attic:8073', served: false }), /^nothing answers there/);
});
test('while the browser asks its owner, the page says so', async () => {
  [may, place] = ['prompt', { protocol: 'https:', origin: 'https://site.example' }];
  let seen;
  const w = part({ answers: () => { seen = $('address-state').textContent; return { station: 'Attic' }; } });
  await w.at.choose('http://192.0.2.20:8073');
  assert.match(seen, /^The browser asks/);
  assert.equal(await w.at.permission(), 'prompt');
  assert.deepEqual([w.at.remote('http://192.0.2.20'), w.at.remote('https://radio.example')], [true, false]);
});
test('of two radios chosen quickly the last one stays, whichever answers first', async () => {
  may = 'granted';
  const held = {};
  const w = part({ answers: (url) => new Promise((ok, fail) => { held[url] = { ok, fail }; }) });
  const slow = [w.at.choose('http://a.local:1'), w.at.choose('http://b.local:1')];
  await settle();
  const last = w.at.choose('http://c.local:1');
  await settle();
  held['http://b.local:1'].fail(new Error('late'));
  held['http://c.local:1'].ok({ station: 'C' });
  assert.deepEqual([await Promise.all(slow), await last, w.joined, $('address-state').textContent, w.error], [[false, false], true, ['http://c.local:1'], '', false]);
  assert.equal(held['http://a.local:1'], undefined, 'given up while the browser was asked: it is not called');
  assert.deepEqual(w.seen.map((signal) => signal.aborted), [true, false], 'the call given up is ended');
});
test('another choice on the page ends this one, at whatever it waits', async () => {
  const URL_ = 'http://192.0.2.20:8073';
  let answer;
  const held = () => new Promise((ok, fail) => { answer = { ok, fail }; });
  const given = async (w, finish) => {
    const called = w.at.choose(URL_);
    await settle();
    assert.equal($('address-state').textContent, 'connecting…');
    w.select();
    assert.equal($('address-state').textContent, '');
    finish();
    assert.equal(await called, false);
    assert.deepEqual([w.joined, w.board.get('radios'), $('address-state').textContent, w.error], [[], [], '', false]);
  };
  await given(part({ answers: held }), () => answer.ok({ station: 'Late' }));
  await given(part({ answers: held }), () => answer.fail(new TypeError('late')));
  // while it is found out why nothing came
  let asked;
  globalThis.fetch = () => new Promise((ok) => { asked = ok; });
  await given(part({ answers: lost }), () => asked({}));
  // while the page takes the radio in: it is kept, and what is said is the other choice's
  const w = part({ join: (own, status) => { assert.deepEqual(status, { station: 'Attic' }); own.select(); $('address-state').textContent = 'another is called'; } });
  assert.equal(await w.at.choose(URL_), true);
  assert.deepEqual([w.joined, $('address-state').textContent], [[URL_], 'another is called']);
});

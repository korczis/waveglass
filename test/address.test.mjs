// Radios by their address (src/address.js): what an address means, the list of those kept, and
// what is said when one does not answer. In a real browser: test/radios.cjs.
// Run: node --test test/address.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/board.js';
import { guards } from './guards.mjs';

globalThis.window = globalThis;
let place = { protocol: 'https:', origin: 'https://site.example' };
Object.defineProperty(globalThis, 'location', { configurable: true, get: () => place });
let may = 'granted'; // what the browser says of the local network; null where it knows no such permission
const query = async () => { if (may === null) throw new TypeError('no such name'); return { state: may }; };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { permissions: { query } } });
await import('../src/radios.js'); // the signal of a choice; the rows go to the list of devices, here to the test
let rows;
window.WaveglassRadioRows = (way) => (items) => { rows = { ...way, items }; };
await import('../src/address.js');

const { base } = window.WaveglassAddresses;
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

/** The part; `answers(url)` is what the radio there says, or throws, and `join` whether the page took it. */
function part({ answers = () => ({ station: 'Attic' }), kept = [], join = () => true } = {}) {
  const board = globalThis.WaveglassBoard.create({ storage: { getItem: () => null, setItem() {}, removeItem() {} } });
  board.set('radios', kept);
  const w = { board, joined: [], said: '', error: false, select: globalThis.WaveglassRadioChoice(), seen: [], called: [], failed: [] };
  w.at = window.WaveglassAddresses({ board, say, heard: (t) => `heard: ${t}`, tell: (t, bad = false) => { w.said = t; w.error = bad; }, select: w.select,
    calling: (url) => w.called.push(url), failed: (url, why) => w.failed.push([url, why]),
    at: (url) => ({ url, status: async (signal) => { w.seen.push(signal); return answers(url); } }), join: async (s, status) => { w.joined.push(s.url); return join(w, status); } });
  w.rows = () => rows.items.map((r) => [r.name, r.about]);
  return w;
}
const settle = () => new Promise((r) => { setTimeout(r, 5); });
const no = (name, message = 'it said no') => () => { throw Object.assign(new Error(message), { name }); };
const lost = () => { throw new TypeError('fetch failed'); };

test('a radio is joined, kept with its name, chosen again and forgotten', async () => {
  may = 'granted';
  const w = part();
  assert.equal(await w.at.open('192.0.2.20'), true);
  assert.deepEqual([w.joined, w.called, w.failed, w.error, w.said], [['http://192.0.2.20:8073'], ['http://192.0.2.20:8073'], [], false, '']);
  assert.deepEqual(w.rows(), [['Attic', '192.0.2.20:8073']]);
  await rows.onChoose('http://192.0.2.20:8073');
  assert.equal(w.joined.length, 2);
  assert.equal(w.board.get('radios').length, 1, 'once in the list');
  const [forget] = rows.acts({ id: 'address:http://192.0.2.20:8073' });
  assert.equal(forget.label, 'Forget');
  forget.run('http://192.0.2.20:8073');
  assert.deepEqual([w.rows(), w.board.get('radios'), rows.acts({ id: 'address:http://192.0.2.20:8073' })], [[], [], []]);
});
test('a radio without a name is called by its address, and twenty are kept', async () => {
  const w = part({ answers: () => ({}), kept: Array.from({ length: 20 }, (_, i) => ({ url: `http://192.0.2.${i}:8073`, name: '' })) });
  assert.deepEqual(w.rows()[3], ['192.0.2.3:8073', '192.0.2.3:8073']);
  await w.at.open('192.0.2.99');
  assert.deepEqual([w.rows().length, w.rows().at(-1)[0], w.rows()[0][0]], [20, '192.0.2.99:8073', '192.0.2.1:8073']);
});
test('a radio kept before its port 80 was said is the same one when it is typed again', async () => {
  const w = part({ kept: [{ url: 'http://attic.local', name: 'Attic' }, { url: 'http://192.0.2.7:8073', name: 'Shed' }, { url: 'https://radio.example', name: 'Far' }] });
  assert.deepEqual(w.board.get('radios').map((r) => r.url), ['http://attic.local:80', 'http://192.0.2.7:8073', 'https://radio.example']);
  await w.at.open('attic.local:80');
  assert.deepEqual(w.board.get('radios').map((r) => r.url), ['http://192.0.2.7:8073', 'https://radio.example', 'http://attic.local:80']);
});
test('what is no address is said, and nothing is asked', async () => {
  const w = part();
  assert.equal(await w.at.open('no address at all'), false);
  assert.match(w.said, /^that is no address/);
  assert.deepEqual([w.error, w.joined], [true, []]);
});
test('the origin of a radio\'s own page leads back to it, and nothing is asked before a yes', async () => {
  for (const [[secure, port], kept, line] of guards('Address', 'offered')) {
    const w = part();
    assert.equal(w.at.page(text(secure, port)), text(secure, kept), line);
    assert.deepEqual(w.joined, []);
    await w.at.open(w.at.page(text(secure, port))); // as the form of an address hands it over
    assert.deepEqual(w.joined, [text(secure, kept)], line);
  }
  assert.deepEqual([part().at.page('http://[2001:db8::1]/'), part().at.page('no address at all')], ['http://[2001:db8::1]:80', '']);
});
test('it is the page\'s radio only when the page took it and nobody chose another meanwhile', async () => {
  // what is set with the choice goes to the radio only then, and one setting may put a voltage on an antenna
  const waits = new Map();
  const w = part({ join: (own) => new Promise((done) => { waits.set(own.joined.at(-1), done); }) });
  const slow = w.at.open('192.0.2.20');
  await settle();
  const next = w.at.open('192.0.2.21');
  await settle();
  waits.get('http://192.0.2.20:8073')(true); // the slow one is joined after the second was chosen
  assert.equal(await slow, false, 'what was set for it reaches no other radio');
  waits.get('http://192.0.2.21:8073')(true);
  assert.deepEqual([await next, w.said], [true, '']);
  assert.equal(await part({ join: () => false }).at.open('192.0.2.20'), false, 'the page did not take it');
});
test('a server on this computer is looked for by a click, and put in the list', async () => {
  [may, place] = ['prompt', { protocol: 'https:', origin: 'https://site.example' }];
  const words = [];
  const w = part();
  await w.at.find((t, bad = false) => words.push([t, bad]));
  assert.match(words[0][0], /^The browser asks/);
  assert.deepEqual(words[1], ['Attic answers on this computer: it is in the list above. Choose it to open it.', false]);
  assert.deepEqual([w.rows(), w.board.get('radios'), w.joined], [[['Attic', '127.0.0.1:8073']], [], []]);
  await w.at.choose(w.at.HERE);
  assert.equal(w.rows().length, 1, 'kept now, it stands there once');
  // without a name it is called by its address; one that fails says why
  place = { protocol: 'http:', origin: 'http://127.0.0.1:1' };
  const plain = part({ answers: () => ({}) });
  await plain.at.find((t) => words.push([t]));
  assert.deepEqual([words.at(-2)[0], plain.rows()], ['looking on this computer…', [['127.0.0.1:8073', '127.0.0.1:8073']]]);
  assert.match(words.at(-1)[0], /^127\.0\.0\.1:8073 answers/);
  globalThis.fetch = async () => { throw new TypeError('no'); };
  for (const [answers, is] of [[lost, /^No waveglass server answers on this computer/], [no('TimeoutError'), /^No waveglass server/], [no('Error', 'the key is wrong'), /^Heard: the key is wrong$/]]) {
    const gone = part({ answers });
    await gone.at.find((t, bad) => words.push([t, bad]));
    assert.match(words.at(-1)[0], is);
    assert.deepEqual([words.at(-1)[1], gone.rows()], [true, []]);
  }
});
test('this computer has a permission of its own in a newer browser, and the network\'s in an older one', async () => {
  const asked = [];
  const knows = new Set(['loopback-network', 'local-network-access']);
  navigator.permissions.query = async ({ name }) => { asked.push(name); if (!knows.has(name)) throw new TypeError(name); return { state: 'granted' }; };
  const { at } = part();
  assert.equal(await at.permission('http://127.0.0.1:8073'), 'granted');
  knows.delete('loopback-network');
  assert.equal(await at.permission('http://localhost:8073'), 'granted');
  assert.equal(await at.permission('http://192.0.2.1:8073'), 'granted');
  assert.deepEqual(asked, ['loopback-network', 'loopback-network', 'local-network-access', 'local-network-access']);
  navigator.permissions.query = query;
});
test('a radio that does not answer says why, and the page keeps what it had', async () => {
  const said = async (answers, { state = 'granted', url = 'http://192.0.2.20:8073', served = true, from = 'https:' } = {}) => {
    may = state;
    place = { protocol: from, origin: 'https://site.example' };
    globalThis.fetch = async () => { if (!served) throw new TypeError('no'); return {}; };
    const w = part({ answers });
    assert.equal(await w.at.choose(url), false);
    assert.deepEqual([w.joined, w.error, w.board.get('radios')], [[], true, []]);
    return w.said;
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
  const w = part({ answers: () => { seen = w.said; return { station: 'Attic' }; } });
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
  assert.deepEqual([await Promise.all(slow), await last, w.joined, w.said, w.error], [[false, false], true, ['http://c.local:1'], '', false]);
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
    assert.equal(w.said, 'connecting…');
    w.select();
    assert.equal(w.said, '');
    finish();
    assert.equal(await called, false);
    assert.deepEqual([w.joined, w.board.get('radios'), w.said, w.error], [[], [], '', false]);
  };
  await given(part({ answers: held }), () => answer.ok({ station: 'Late' }));
  await given(part({ answers: held }), () => answer.fail(new TypeError('late')));
  // while it is found out why nothing came
  let asked;
  globalThis.fetch = () => new Promise((ok) => { asked = ok; });
  await given(part({ answers: lost }), () => asked({}));
  // while the page takes the radio in: it is kept, and what is said is the other choice's
  const w = part({ join: (own, status) => { assert.deepEqual(status, { station: 'Attic' }); own.select(); own.said = 'another is called'; return true; } });
  assert.equal(await w.at.choose(URL_), false, 'the page is of the other choice');
  assert.deepEqual([w.joined, w.said], [[URL_], 'another is called']);
});
test('the page hears whether its reader asked for a radio, or it comes back to the last one by itself', async () => {
  const asked = [];
  const { a } = bench(async (source, status, by) => { asked.push([source.url, by]); return true; });
  await a.open('192.0.2.20');
  await a.choose('http://192.0.2.20:8073', false);
  assert.deepEqual(asked, [['http://192.0.2.20:8073', true], ['http://192.0.2.20:8073', false]]);
});

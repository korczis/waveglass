// "Add a radio": the types derived from their records (src/gear/types.js), the reader's own drivers
// (src/gear/own.js) and the view of both (src/gear/add.js) over the page's own HTML in jsdom, every line
// and branch. The same in a real browser, with invented devices: test/devices.cjs.
// Run: node --test test/add-radio.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const at = (f) => new URL(`../${f}`, import.meta.url);
const shipped = Object.fromEntries(readdirSync(at('drivers')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(at(`drivers/${f}`), 'utf8'))]));
const { window } = new JSDOM(readFileSync(at('src/index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' });
Object.assign(globalThis, { window, document: window.document });
for (const f of ['gear/params', 'gear/types', 'gear/own', 'board']) await import(`../src/${f}.js`);
for (const k of ['WaveglassParams', 'WaveglassTypes', 'WaveglassBoard']) window[k] = window[k] || globalThis[k];
await import('../src/front-end.js');
await import('../src/gear/add.js');
const { WaveglassTypes: T, WaveglassOwnDrivers: Own } = globalThis;

const CODES = [{ code: 'hackrf', api: 'usb', may: undefined }, { code: 'flipper', api: 'serial', may: ['screen'], back: true }];
const ALL = { usb: true, serial: true };
const shed = { ...shipped.rtlsdr, label: 'Shed' };
delete shed.note;
const type = (id, sources = { shipped }) => T.all(sources).find((t) => t.id === id);
const why = (list) => list.map((w) => `${w.api}${w.why && ` ${w.why}`}`).join(', ');

// ---- the types
test('a type is its record: its name, what it is for, and whose it is', () => {
  const all = T.all({ shipped, server: { shed, hackrf: { ...shipped.hackrf, label: 'not this one' } }, own: { shed: { ...shed, label: 'nor this' }, mine: shed } });
  assert.deepEqual(all.map((t) => [t.id, t.from]), [...Object.keys(shipped).map((id) => [id, 'shipped']), ['shed', 'server'], ['mine', 'own']]);
  assert.deepEqual(all.slice(0, Object.keys(shipped).length).map((t) => t.label), Object.values(shipped).map((r) => r.label));
  const hackrf = all.find((t) => t.id === 'hackrf');
  assert.deepEqual([hackrf.about, hackrf.kind, hackrf.tested], ['1–6000 MHz', 'radio', shipped.hackrf.tested]);
  assert.deepEqual([type('flipper').kind, type('flipper').about], ['device', shipped.flipper.about]);
  assert.deepEqual(T.all({}), []);
  assert.equal(T.all({ own: { x: { label: 'X' } } })[0].about, '');
});
test('every type names each way it could be connected, and why one cannot be used here', () => {
  const on = (id, more, sources) => why(T.ways(type(id, sources), { codes: CODES, browser: ALL, served: null, ...more }));
  assert.equal(on('hackrf'), 'usb, server server, address');
  assert.equal(on('hackrf', { browser: {}, served: ['hackrf'] }), 'usb browser, server, address');
  assert.equal(on('hackrf', { codes: [] }), 'usb code, server server, address');
  assert.equal(on('rtlsdr', { served: ['rtlsdr'] }), 'server, address');
  assert.equal(on('sim'), 'page, server server, address');
  assert.equal(on('flipper'), 'serial');
  assert.equal(on('mine', { served: ['hackrf'] }, { own: { mine: shed } }), 'server unknown, address');
  assert.equal(why(T.ways(T.any('Any', 'x'), { codes: CODES, browser: ALL, served: null })), 'address');
  assert.equal(T.first(T.ways(type('hackrf'), { codes: CODES, browser: {}, served: null })).api, 'address');
  assert.equal(T.first(T.ways(type('flipper'), { codes: CODES, browser: {}, served: null })), null);
});
test('what is asked is what the record says, and what connects it', () => {
  const here = { codes: CODES, browser: ALL, served: Object.keys(shipped) };
  const asks = (id, api) => T.settings(type(id), T.ways(type(id), here).find((w) => w.api === api));
  for (const id of ['hackrf', 'rtlsdr', 'sim']) {
    const r = shipped[id];
    const server = asks(id, 'server');
    const of = (key) => server.find((d) => d.key === key);
    assert.deepEqual(server.map((d) => d.key), ['radio-name', 'device-serial', 'start-rate', ...r.gains.map((g) => g.id), ...r.switches.map((s) => s.id)]);
    assert.deepEqual([of('start-rate').options.map((o) => o.value), of('start-rate').default, of('radio-name').default], [r.rates, r.default_rate, r.label]);
    for (const g of r.gains) assert.deepEqual([of(g.id).min, of(g.id).max, of(g.id).step, of(g.id).default], [g.min, g.max, g.step, g.default]);
    for (const s of r.switches) { assert.equal(!!of(s.id).powers, !!s.powers_antenna); if (s.powers_antenna) assert.equal(of(s.id).default, false); }
  }
  assert.deepEqual(asks('hackrf', 'usb')[0].options.map((o) => o.value), shipped.hackrf.browser[0].rates, 'the rates this way carries');
  assert.deepEqual(asks('rtlsdr', 'address').map((d) => d.key), ['radio-address', 'start-rate', 'tuner', 'biastee']);
  assert.deepEqual(T.settings(T.any('Any', 'x'), { api: 'address' }).map((d) => d.key), ['radio-address'], 'nobody knows what it has');
  assert.deepEqual(asks('flipper', 'serial'), []);
  const slow = { ...shipped.hackrf, default_rate: 20e6 };
  assert.equal(T.settings(type('slow', { own: { slow } }), { api: 'usb', entry: slow.browser[0] })[0].default, 2e6, 'a default this way does not carry gives way to one it does');
});
test('a driver of the browser is a record and the code it names', () => {
  const twin = { ...shipped.hackrf, label: 'Twin', browser: [{ ...shipped.hackrf.browser[0], rates: [2e6] }] };
  const list = T.drivers(T.all({ shipped, own: { twin, alien: { ...twin, browser: [{ ...twin.browser[0], code: 'nobody' }] } } }), CODES);
  assert.deepEqual(list.map((d) => [d.id, d.api, d.name, d.kind]), [['flipper', 'serial', shipped.flipper.label, 'device'], ['hackrf', 'usb', shipped.hackrf.label, 'radio'], ['twin', 'usb', 'Twin', 'radio']]);
  assert.deepEqual(list[0].filters, [{ usbVendorId: 1155, usbProductId: 22336 }]);
  assert.deepEqual(list[1].filters, [{ vendorId: 7504, productId: 24713 }]);
  assert.deepEqual([list[0].limits, list[0].back, list[0].code], [null, true, CODES[1]]);
  assert.deepEqual([list[2].limits.rates, list[2].limits.freq, Object.keys(list[2].limits.gains[0]).includes('element')], [[2e6], [1e6, 6e9], false]);
});

// ---- the reader's own drivers, with an interpreter that says what the test wants
const BOARD = () => globalThis.WaveglassBoard.create({ storage: { kept: {}, getItem(k) { return this.kept[k] ?? null; }, setItem(k, v) { this.kept[k] = v; }, removeItem(k) { delete this.kept[k]; } } });
const asked = [];
const rhai = async () => ({ call(q) {
  asked.push(q);
  return /broken/.test(q.source) ? { error: { message: 'Expecting ]', line: 3, column: 7 } } : { ok: { ...shed, label: q.source } };
} });
test('a driver of one\'s own is checked, kept, read again and removed', async () => {
  const board = BOARD();
  const own = Own({ board, shipped, rhai });
  await own.read();
  assert.deepEqual([asked.length, own.records(), own.list()], [0, {}, []], 'nothing is loaded for nobody');
  assert.equal((await own.put('attic.rhai', 'Attic')).label, 'Attic');
  assert.deepEqual([asked[0].op, asked[0].file, JSON.parse(asked[0].shipped.hackrf).label, asked[0].own], ['driver', 'attic.rhai', shipped.hackrf.label, { attic: 'Attic' }]);
  await assert.rejects(own.put('b.rhai', 'broken'), (e) => e.message === 'Expecting ]' && e.line === 3 && e.column === 7);
  assert.deepEqual(own.list().map((d) => d.id), ['attic'], 'what is wrong is not kept');
  await own.put('attic.json', 'Attic 2'); // the same name: it takes its place
  assert.deepEqual(board.get('drivers'), [{ file: 'attic.json', source: 'Attic 2' }]);
  const later = Own({ board, shipped, rhai });
  board.set('drivers', [...board.get('drivers'), { file: 'old.rhai', source: 'broken' }]);
  await later.read();
  assert.deepEqual(Object.keys(later.records()), ['attic']);
  assert.deepEqual(later.list().map((d) => [d.id, d.label, d.wrong && d.wrong.line]), [['attic', 'Attic 2', null], ['old', 'old', 3]]);
  await later.remove('old');
  await later.remove('attic');
  assert.deepEqual([board.get('drivers'), later.list()], [[], []]);
  board.set('drivers', Array.from({ length: 20 }, (_, i) => ({ file: `d${i}.rhai`, source: 'x' })));
  await assert.rejects(own.put('more.rhai', 'x'), /twenty drivers are kept here at most/);
});

// ---- the view
const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const tick = () => new Promise((r) => { setImmediate(() => setImmediate(r)); });
window.HTMLElement.prototype.scrollIntoView = () => {};
const blank = $('add-device').cloneNode(true);
async function view(options = {}) {
  $('add-device').replaceWith(blank.cloneNode(true));
  const board = options.board || BOARD();
  const own = options.own || Own({ board, shipped, rhai });
  const here = { codes: CODES, browser: ALL, served: null, keyed: false, ...options.here };
  const log = [];
  const says = options.says || {};
  const connect = Object.fromEntries(['usb', 'serial', 'page', 'server', 'address'].map((api) => [api, async (t, settings, more) => { log.push([api, t.id, settings, more]); if (says[api] instanceof Error) throw says[api]; if (says[api] instanceof Function) return says[api](); return { on: !says[api], said: says[api] || '' }; }]));
  const add = window.WaveglassAddRadio({ $, esc, word: String, say, heard: String, danger: (e, on) => { e.dataset.bad = String(!!on); }, own, connect, changed: () => log.push('changed'),
    any: { label: 'Any radio', about: 'its address is enough' }, sources: () => ({ shipped, server: here.server, own: own.records() }), here: () => here });
  await tick();
  return { add, own, here, log, board };
}
const row = (id) => document.querySelector(`[data-type="${id}"]`);
const check = (i) => { i.checked = true; i.dispatchEvent(new window.Event('change', { bubbles: true })); };
const pick = (id) => check(row(id).querySelector('input'));
const go = (api) => check(document.querySelector(`[name="add-way"][value="${api}"]`));
const params = () => [...document.querySelectorAll('#add-params [data-param]')].map((e) => e.dataset.param);
const submit = () => $('add-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
const send = async () => { submit(); await tick(); };
const set = (id, v) => { $(id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; $(id).dispatchEvent(new window.Event('change', { bubbles: true })); };
const file = async (name, text) => {
  Object.defineProperty($('own-file'), 'files', { configurable: true, value: name ? [{ name, text: async () => text }] : [] });
  Object.defineProperty($('own-file'), 'value', { configurable: true, writable: true, value: 'x' });
  $('own-file').dispatchEvent(new window.Event('change'));
  await tick();
};

test('one list of types; the one that is chosen brings its ways and its settings, and no other', async () => {
  await view();
  assert.deepEqual([...$('add-types').children].map((e) => e.dataset.type), [...Object.keys(shipped), T.ANY]);
  assert.equal(document.querySelectorAll('#add-device button').length, 1, 'one Connect, and no button for a product');
  assert.ok($('add-form').classList.contains('hidden'));
  await send(); // nothing is chosen: nothing happens
  for (const [id, r] of Object.entries(shipped).filter(([, x]) => x.match)) {
    pick(id);
    assert.equal($('add-form').parentElement, row(id), 'they stand under it');
    assert.deepEqual(params().filter((k) => !k.includes('-')), [...r.gains, ...r.switches].map((x) => x.id), id);
    if (id !== 'rtlsdr') continue;
    assert.match($('add-ways').textContent, /No code of this page speaks to it over USB/);
    assert.deepEqual([$('add-note').textContent, $('add-about').textContent, $('add-record').open], ['', r.note, false], 'what is long is folded away');
    assert.match($('add-asks').textContent, /^Its listeners share it/);
  }
  pick('flipper');
  assert.deepEqual([params(), $('add-asks').textContent], [[], 'Its controls stand in the pane Device once it answers.']);
  pick(T.ANY);
  assert.deepEqual(params(), ['radio-address']);
});
test('the server\'s list that comes late leaves the way and what was written, while that way can be used', async () => {
  const { add, here } = await view();
  pick('hackrf');
  go('address');
  $('add-radio-address').value = 'attic.local';
  here.served = Object.keys(shipped);
  add.paint();
  assert.deepEqual([document.querySelector('[name="add-way"]:checked').value, $('add-radio-address').value], ['address', 'attic.local']);
  go('server');
  here.served = null; // it can be used no more: the first that can
  add.paint();
  assert.equal(document.querySelector('[name="add-way"]:checked').value, 'usb');
});
test('the server\'s list that comes late takes neither the focus nor the caret from who is writing', async () => {
  const { add, here } = await view();
  pick('hackrf');
  go('address');
  const field = $('add-radio-address');
  field.focus();
  field.value = 'attic.local';
  field.setSelectionRange(2, 5, 'backward');
  $('add-record').open = true;
  here.served = [...Object.keys(shipped), 'shed'];
  here.server = { shed };
  add.paint();
  assert.deepEqual([...$('add-types').children].map((e) => e.dataset.type), [...Object.keys(shipped), 'shed', T.ANY], 'the new type has its place');
  assert.equal(document.activeElement, field);
  assert.deepEqual([field.selectionStart, field.selectionEnd, field.selectionDirection, field.value, $('add-record').open], [2, 5, 'backward', 'attic.local', true]);
  assert.equal(document.querySelector('[name="add-way"][value="server"]').disabled, false, 'and what the server can is said');
  // a choice of the list or of a way is drawn anew when its words change, and has the focus still
  for (const [box, value] of [['add-ways', 'address'], ['add-types', 'hackrf']]) {
    const at = () => $(box).querySelector(`input[value="${value}"]`);
    const old = at();
    old.focus();
    here.served = here.served ? null : Object.keys(shipped);
    here.browser = here.served ? ALL : {};
    here.codes = here.served ? CODES : [];
    if (box === 'add-types') here.server = { ...here.server, hackrf: shipped.hackrf };
    add.paint();
    assert.equal(document.activeElement, at(), box);
    assert.equal(at().checked, true, box);
  }
  here.server = null; // a type that is there no more takes nothing with it
  add.paint();
  assert.deepEqual([row('shed'), row('hackrf').contains($('add-form'))], [null, true]);
});
test('the way that has the focus can be used no more: the focus goes to the way chosen then, or to the type when there is none', async () => {
  const { add, here } = await view();
  const way = (v) => document.querySelector(`[name="add-way"][value="${v}"]`);
  here.served = Object.keys(shipped);
  pick('hackrf');
  go('server');
  way('server').focus();
  here.served = null;
  add.paint();
  assert.deepEqual([way('server').disabled, way('usb').checked], [true, true]);
  assert.equal(document.activeElement, way('usb'));
  pick('flipper');
  way('serial').focus();
  here.browser = {};
  add.paint();
  assert.equal(way('serial').disabled, true);
  assert.equal(document.activeElement, row('flipper').querySelector('[name="add-type"]'));
  // who is elsewhere on the page is left there
  document.activeElement.blur();
  here.browser = ALL;
  add.paint();
  assert.equal(document.activeElement, document.body);
});
test('a record that does not say whether its radio has a spike at the centre leaves the page\'s own answer', () => {
  const { dc_spike: spike, ...silent } = shipped.hackrf;
  assert.deepEqual([T.limits(shipped.hackrf).dc_spike, T.limits(shipped.rtlsdr).dc_spike, 'dc_spike' in T.limits(silent)], [spike, false, false]);
});
test('a type that cannot be used here stays in the list and says why', async () => {
  await view({ here: { browser: {} } });
  assert.match(row('flipper').textContent, /not here: this browser has no Web Serial/);
  pick('flipper');
  assert.ok($('add-connect').disabled && document.querySelector('[name="add-way"]').disabled);
  await send();
  pick('hackrf');
  assert.match($('add-ways').textContent, /this browser has no WebUSB/);
  assert.equal(document.querySelector('[name="add-way"]:checked').value, 'address');
  await view({ here: { codes: [] } });
  assert.match(row('flipper').textContent, /no code that speaks its protocol/);
});
test('Connect hands over what was set, once, and says what went wrong', async () => {
  const { log, add, here } = await view({ says: { serial: 'no device chosen', page: new Error('odd') } });
  pick('hackrf');
  $('add-lna').value = '16';
  $('add-start-rate').value = '4000000';
  pick('hackrf'); // chosen again: what was written stays
  submit();
  assert.equal(add.sending(), true);
  await send(); // while it is at work a second press is nothing
  assert.deepEqual(log, [['usb', 'hackrf', { rate: 4e6, gains: { lna: 16, vga: 20 }, switches: { amp: false } }, { 'start-rate': 4e6 }]]);
  assert.deepEqual([add.sending(), $('add-connect').disabled, $('add-state').textContent], [false, false, '']);
  pick('flipper');
  await send();
  assert.deepEqual([log.at(-1), $('add-state').textContent, $('add-state').dataset.bad], [['serial', 'flipper', {}, {}], 'no device chosen', 'false']);
  pick('sim');
  assert.equal($('add-state').textContent, '');
  await send();
  assert.deepEqual([$('add-state').textContent, $('add-state').dataset.bad], ['odd', 'true']);
  go('address');
  await send();
  assert.deepEqual([$('add-state').textContent, document.activeElement.id], ['Address is needed.', 'add-radio-address']);
  assert.equal(add.choose('none-such'), false); // a link may name anything
  assert.ok(row('sim').contains($('add-form')));
  assert.equal(add.choose('flipper'), true);
  assert.ok(row('flipper').contains($('add-form')));
  add.offer('http://192.0.2.20:8073');
  assert.deepEqual([$('add-radio-address').value, row(T.ANY).contains($('add-form')), $('add-state').textContent], ['http://192.0.2.20:8073', true, 'A link brought this address. Connect opens it.']);
  await send();
  assert.deepEqual(log.at(-1), ['address', T.ANY, {}, { 'radio-address': 'http://192.0.2.20:8073' }]);
  // of a radio that others may hear, only what was changed is set
  pick('rtlsdr');
  const [stage] = shipped.rtlsdr.gains;
  set('add-radio-address', 'attic.local');
  await send();
  assert.deepEqual(log.at(-1).slice(0, 3), ['address', 'rtlsdr', {}]);
  set('add-radio-address', 'attic.local');
  set(`add-${stage.id}`, String(stage.max));
  set('add-start-rate', String(shipped.rtlsdr.rates[0]));
  await send();
  assert.deepEqual(log.at(-1)[2], { rate: shipped.rtlsdr.rates[0], gains: { [stage.id]: stage.max } });
  set('add-radio-address', 'attic.local');
  set(`add-${stage.id}`, String(stage.max));
  $('add-defaults').click();
  await send();
  assert.deepEqual(log.at(-1).slice(2), [{}, { 'radio-address': 'attic.local', 'start-rate': shipped.rtlsdr.default_rate }]);
  // this page's server: its key first, once
  here.served = Object.keys(shipped);
  add.paint();
  pick('rtlsdr');
  assert.deepEqual(params().slice(0, 4), ['admin-key', 'radio-name', 'device-serial', 'start-rate']);
  const power = shipped.rtlsdr.switches.find((s) => s.powers_antenna).id;
  assert.equal($('add-admin-key').type, 'password');
  assert.match(document.querySelector(`[data-param="${power}"]`).textContent, /voltage on the antenna/);
  assert.equal($(`add-${power}`).checked, false);
  $('add-admin-key').value = 'k';
  here.keyed = true; // as the set-up says once the key was taken
  go('server');
  here.keyed = false;
  go('server');
  $('add-admin-key').value = 'k';
  await send();
  assert.deepEqual([log.at(-1)[0], log.at(-1)[3]['admin-key'], log.at(-1)[3]['radio-name'], log.at(-1)[2].switches[power]], ['server', 'k', 'RTL-SDR', false]);
  here.keyed = true;
  $('add-admin-key').value = 'k';
  await send();
  assert.equal(params()[0], 'radio-name', 'the key is held now');
});
test('what was set for one radio reaches no other: not the next address, not the next type, not the next on this server', async () => {
  const { log, here, add } = await view({ here: { served: Object.keys(shipped), keyed: true } });
  const { gains: [stage], rates: [slow], default_rate: rate } = shipped.rtlsdr;
  const dirty = () => { set(`add-${stage.id}`, String(stage.max)); set('add-start-rate', String(slow)); set('add-biastee', true); };
  const clean = () => assert.deepEqual([$(`add-${stage.id}`).value, $('add-start-rate').value, $('add-biastee').checked], [String(stage.default), String(rate), false]);
  pick('rtlsdr');
  go('address');
  dirty(); // before its address is written: for the radio that is about to be named
  set('add-radio-address', 'a.local');
  await send();
  assert.deepEqual(log.at(-1)[2], { rate: slow, gains: { [stage.id]: stage.max }, switches: { biastee: true } });
  clean();
  assert.equal($('add-radio-address').value, '');
  set('add-radio-address', 'b.local');
  await send();
  assert.deepEqual(log.at(-1).slice(2), [{}, { 'radio-address': 'b.local', 'start-rate': rate }]);
  // another address before Connect was pressed; the same one written again is the same radio
  set('add-radio-address', 'a.local');
  dirty();
  set('add-radio-address', 'a.local ');
  assert.equal($('add-biastee').checked, true);
  set('add-radio-address', 'b.local');
  clean();
  await send();
  assert.deepEqual(log.at(-1).slice(2), [{}, { 'radio-address': 'b.local', 'start-rate': rate }]);
  // this page's server keeps what a radio starts with
  go('server');
  dirty();
  await send();
  assert.equal(log.at(-1)[2].switches.biastee, true);
  clean();
  await send();
  assert.deepEqual(log.at(-1)[2], { rate, gains: { [stage.id]: stage.default }, switches: { biastee: false } });
  // another type with the very same controls
  here.server = { twin: { ...shipped.rtlsdr, label: shipped.rtlsdr.label } };
  add.paint();
  pick('rtlsdr');
  go('address');
  dirty();
  const { firstElementChild: drawn } = $('add-params');
  pick('twin');
  assert.deepEqual([document.querySelector('[name="add-way"]:checked').value, drawn.isConnected], ['address', true], 'they were not drawn anew');
  clean();
});
test('a Connect that failed keeps what was written, and no voltage waits in it', async () => {
  let answer = { on: false, said: '' };
  const { log, here } = await view({ here: { served: Object.keys(shipped) }, says: { address: () => answer, server: () => { here.keyed = true; throw new Error('its name is taken'); } } });
  const { gains: [stage] } = shipped.rtlsdr;
  const stands = () => [$(`add-${stage.id}`).value, $('add-biastee').checked];
  pick('rtlsdr');
  go('address');
  set('add-radio-address', 'a.local');
  set(`add-${stage.id}`, String(stage.max));
  set('add-biastee', true);
  await send();
  assert.deepEqual([log.at(-1)[2].switches, stands(), $('add-radio-address').value], [{ biastee: true }, [String(stage.max), false], 'a.local']);
  await send();
  assert.deepEqual(log.at(-1)[2], { gains: { [stage.id]: stage.max } }, 'nor is it told to be off: nobody said so');
  // another type chosen before this one fails: what is written there now is left alone
  let fail;
  answer = new Promise((done) => { fail = () => done({ on: false, said: '' }); });
  submit();
  pick('hackrf');
  go('address');
  set('add-lna', '16');
  fail();
  await tick();
  assert.deepEqual([$('add-lna').value, $('add-connect').disabled], ['16', false]);
  // the server took the key and refused the radio: the form is drawn anew without the key, and holds the rest
  pick('rtlsdr');
  go('server');
  $('add-admin-key').value = 'k';
  set('add-radio-name', 'Attic');
  set(`add-${stage.id}`, String(stage.max));
  set('add-biastee', true);
  await send();
  assert.deepEqual([params()[0], $('add-radio-name').value, stands(), $('add-state').textContent], ['radio-name', 'Attic', [String(stage.max), false], 'its name is taken']);
});
test('a driver of one\'s own joins the list, and a broken one says its line and column', async () => {
  const v = await view();
  assert.match($('own-limits').textContent, /speaks to Flipper Zero, HackRF, and any other radio needs/);
  await file('');
  await file('attic.rhai', '<b>Attic</b>');
  assert.deepEqual([v.log, row('attic').contains($('add-form'))], [['changed'], true]);
  assert.match(row('attic').textContent, /<b>Attic<\/b>[\s\S]*your own/);
  assert.equal($('own-state').textContent, '<b>Attic</b> is in the list above, and chosen.');
  assert.equal($('own-file').value, '');
  await file('b.rhai', 'broken');
  assert.deepEqual([$('own-state').textContent, $('own-state').dataset.bad], ['b.rhai, line 3, column 7: Expecting ]', 'true']);
  // it is there on the next visit; one that is wrong now is listed with why
  v.board.set('drivers', [...v.board.get('drivers'), { file: 'old.rhai', source: 'broken' }]);
  const again = await view({ board: v.board });
  assert.ok(row('attic'));
  assert.match($('own-list').textContent, /old\.rhai, line 3, column 7/);
  $('own-list').click(); // beside a button
  document.querySelector('[data-own="attic"]').click();
  await tick();
  assert.deepEqual([row('attic'), $('own-state').textContent, document.activeElement.id, again.log.at(-1)], [null, 'attic.rhai is removed.', 'own-file', 'changed']);
  const none = async () => { throw new Error('no wasm'); };
  await view({ own: { list: () => [], records: () => ({}), read: none, put: none } });
  assert.equal($('own-state').textContent, 'The interpreter did not load: no wasm');
  await file('c.rhai', 'x');
  assert.equal($('own-state').textContent, 'c.rhai: no wasm');
  const other = await view({ here: { server: { shed: { ...shed, tested: false, switches: [] } }, served: ['shed'] } });
  await file('mine.rhai', 'Mine');
  assert.match($('add-ways').textContent, /the server does not know this driver/);
  assert.match(row('shed').textContent, /the server's own/);
  pick('shed');
  assert.equal($('add-note').textContent, 'This record was not tried on the hardware.');
  go('address');
  $('add-radio-address').value = 'attic.local';
  await send();
  assert.deepEqual(other.log.at(-1).slice(0, 3), ['address', 'shed', {}]);
});

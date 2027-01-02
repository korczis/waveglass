// The two sides of a shared device as the page shows them (src/gear/share.js), over the real room, store and
// face, with a gate of a few lines. Two browsers do the same in test/share.cjs. Run: node --test test/share.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after as finished, test } from 'node:test';
import '../src/gear/state.js';
import '../src/gear/face.js';
import '../src/gear/room.js';
import '../src/gear/share.js';
import { page } from './fake-dom.mjs';

const { WaveglassGear: Gear, WaveglassFace: Face, WaveglassShare: Share, WaveglassRoom: Room } = globalThis;
// a room calls its gate for as long as its page is open; after the last test the gate answers no more, or the
// process would never end
let over = false;
finished(() => { over = true; });
// That many turns of this process, never only that much time: on a busy machine the time passes while the other side has
// not had a turn.
const later = async (turns = 0) => { for (let i = 0; i < Math.max(1, turns); i++) await new Promise((r) => { setTimeout(() => { if (!over) r(); }, Math.min(1, turns)); }); };
const until = async (is, what) => { const end = Date.now() + 20_000; while (Date.now() < end) { if (is()) return; await later(3); } throw new Error(`never: ${what}`); };
const store = () => { const { next } = store; store.next = null; if (next) return next; const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), size: () => m.size }; };
globalThis.WaveglassPatience = { nap: () => later(1), pause: () => 1, chance: () => 0 };
const beats = [];
let ahead = 0;
const clock = () => Date.now() + ahead;
globalThis.addEventListener = () => {}; // another tab's changes: one test hears them
globalThis.setInterval = (fn) => beats.push(fn); // the clock goes when the test says
globalThis.clearInterval = (n) => { beats[n - 1] = () => {}; };
const beat = async () => { for (const b of beats) b(); await later(10); };

/** The gate: a guest finds nobody in a room without its host. */
function place() {
  const rooms = new Map();
  const at = { rooms, fails: false, async post(id, side, { after, say }) {
    if (at.fails && side === 'guest' && say.length) throw new Error('lost');
    if (!rooms.has(id)) { if (side === 'guest') throw Object.assign(new Error('nobody'), { status: 404 }); rooms.set(id, { host: [], guest: [] }); }
    const r = rooms.get(id);
    if (side === 'guest' && r.loses && say.length) { r.loses = false; say = say.slice(1); }
    r[side].push(...say);
    const other = r[side === 'host' ? 'guest' : 'host'];
    for (let i = 0; after !== null && other.length === after && i < 5; i++) await later(1);
    return { at: other.length, heard: after === null ? [] : other.slice(after) };
  } };
  return at;
}
const KEYS = [{ key: 'ok', label: 'OK', on: 'Enter', at: 5 }];
/** One page: its elements, its store of devices, its face and its sharing. */
function side(post, now = clock, name = '', more = {}) {
  const dom = page();
  globalThis.document = dom.document;
  globalThis.localStorage = store();
  globalThis.sessionStorage = store();
  if (name) globalThis.localStorage.setItem('waveglass.name', name);
  const kept = [globalThis.localStorage, globalThis.sessionStorage];
  const gear = Gear.create();
  const at = { opened: [], failed: [], bad: {}, whose: () => 'guest', is: new Map() };
  const say = (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]);
  const face = Face({ $: dom.$, say, name: (id) => id, open: () => (Gear.opened(gear.get()) || {}).id, failed: (e) => at.failed.push(e.message) });
  gear.on(() => face.follow());
  const share = Share({ $: dom.$, say, heard: (t) => t, danger(el, on) { el.bad = on; }, gear, face, post, now, ...more, identity: (id) => at.is.get(id) || null, link: (key, radio) => `page#${key}${radio ? ` ${radio.remote} ${radio.key}` : ''}`, whose: async (...of) => at.whose(...of), opened: (id) => at.opened.push(id),
    put: (found) => gear.send({ type: 'seen', way: 'room', devices: found.map((d) => ({ ...d, id: `room:${d.id}`, reach: d.here, can: ['screen', 'buttons', 'asks'] })) }) });
  return { ...dom, gear, face, share, at, kept, text: (id) => dom.$(id).textContent, hidden: (id) => dom.$(id).classList.contains('hidden'),
    click: (id) => dom.$(id).fire('click'), device: (n = 0) => gear.get().devices[n] };
}
/** The owner's: a device with a screen on this computer, and more of them when asked. */
function owner(post, now, kept, more) {
  if (kept) store.next = kept;
  const o = side(post, now, '', { preset: 'confirm', ...more }); // most tests are of the way that asks the owner
  o.pressed = [];
  o.wait = () => { ahead += 1001; for (const b of beats) b(); };
  o.names = [];
  o.add = (n = 1, name = 'Thing', is = `number ${n}`, keys = null) => {
    const id = `local:${n}`;
    o.at.is.set(id, is);
    if (!o.names.some(([x]) => x === id)) o.names.push([id, name]);
    o.gear.send({ type: 'seen', way: 'local', devices: o.names.map(([x, y]) => ({ id: x, name: y, about: 'full', can: ['screen', 'buttons'] })) });
    o.gear.send({ type: 'open', id });
    const own = o.face.put(id, { width: 128, height: 64, keys: keys || KEYS, press: async (k, long, still) => { if (!still()) return false; o.pressed.push([n, k, long]); return true; } });
    o.gear.send({ type: 'opened', id, note: 'ready' });
    o.gear.send({ type: 'inspect', id });
    own.draw(new Uint8Array(1024).fill(n));
    return own;
  };
  o.own = o.add();
  /** The bar shows a wish of `said`; a second later it can be confirmed. */
  o.asked = async (said) => { await until(() => !o.hidden('share-bar') && said.test(o.text('share-said')), `the bar: ${said}`); o.wait(); };
  /** The owner's own click: what it stores is this browser's. */
  o.does = async (id, type = 'click') => { globalThis.localStorage = o.kept[0]; await o.$(id).fire(type); };
  return o;
}
const key = (o) => o.$('share-link').value.slice(5).split(' ')[0];

test('a link is made, a friend sees the screen and wishes a button, and the owner presses it once or drops it', async () => {
  const gate = place();
  const start = Date.now();
  const o = owner(gate.post, () => start + ahead); // 'not at once' is judged by this clock: on a busy machine the second would be over
  assert.deepEqual([o.hidden('share-on'), o.hidden('share-bar'), gate.rooms.size], [true, true, 0]);
  await o.does('btn-share');
  assert.deepEqual([o.hidden('share-on'), o.$('share-link').selected, Room.good(key(o))], [false, true, true]);
  await until(() => o.text('share-who') === 'Nobody says that they watch now.', 'the gate answers');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'the screen is there');
  assert.deepEqual([f.device().name, f.device().about, f.at.opened.length], ['Thing', 'full', 1]);
  assert.match(f.text('unit-word'), /^Press a button, and its owner/);
  await until(() => o.text('share-who') .startsWith('At least these watch now: A guest ('), 'the owner sees who watches');
  f.$('in-unit-name').value = ' Petr ';
  f.$('in-unit-name').fire('change');
  await f.button('ok').fire('click');
  assert.deepEqual([f.button('ok').disabled, f.text('unit-word')], [true, 'You wish OK. Its owner sees it, and decides.'], 'one wish at a time');
  await until(() => o.text('share-said') === `Petr (${f.text('unit-sign')}) wishes the button OK on Thing`, 'the owner is asked, with the sign the friend sees');
  assert.match(f.text('unit-sign'), /^\w{4}-\w{4}$/);
  assert.match(o.text('share-left'), /^(1:00|0:5\d)$/);
  assert.deepEqual([o.$('btn-share-press').disabled, o.$('share-screen').painted.length, o.hidden('btn-share-looked'), o.text('share-moved')], [true, 128 * 64 * 4, true, ''], 'the live picture stands beside it, and it cannot be pressed before it was seen');
  o.click('btn-share-press');
  await later(20);
  o.wait();
  assert.equal(o.$('btn-share-press').disabled, false);
  assert.deepEqual(o.pressed, [], 'nothing by itself');
  o.click('btn-share-drop');
  await until(() => /did not press OK/.test(f.text('unit-word')), 'dropped');
  assert.deepEqual([o.hidden('share-bar'), f.button('ok').disabled, o.pressed], [true, false, []]);
  f.button('ok').fire('pointerdown', { timeStamp: 1 });
  await f.button('ok').fire('click', { timeStamp: 900 });
  await later(20);
  assert.equal(o.hidden('share-bar'), true, 'not at once: a hand may still be on its way to the last one');
  o.wait();
  await o.asked(/wishes the button OK, held, on Thing$/);
  await o.click('btn-share-press');
  assert.deepEqual([o.pressed, o.hidden('share-bar')], [[[1, 'ok', true]], true]);
  await until(() => /^The owner pressed OK/.test(f.text('unit-word')), 'the friend is told');
  // the device's own words change on the way
  o.gear.send({ type: 'seen', way: 'local', devices: [{ id: 'local:1', name: 'Thing', about: 'half' }] });
  await until(() => f.device().about === 'half', 'the friend reads it too');
  o.gear.send({ type: 'named', id: 'local:1', title: 'My own' });
  o.wait();
  await f.button('ok').fire('click');
  await o.asked(/on My own$/);
  await beat();
});
test('a picture that changes under a wish holds it back until the owner says that they have looked', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  await f.button('ok').fire('click');
  await o.asked(/^A guest/);
  assert.equal(o.$('btn-share-press').disabled, false);
  const drawn = o.$('share-screen').painted;
  o.own.draw(new Uint8Array(1024).fill(9));
  assert.deepEqual([o.$('btn-share-press').disabled, o.hidden('btn-share-looked'), /^The screen has changed/.test(o.text('share-moved'))], [true, false, true]);
  assert.notDeepEqual(o.$('share-screen').painted, drawn, 'the bar shows what is there now');
  await o.click('btn-share-press');
  assert.deepEqual(o.pressed, []);
  o.click('btn-share-looked');
  assert.deepEqual([o.$('btn-share-press').disabled, o.hidden('btn-share-looked'), o.text('share-moved')], [false, true, '']);
  await o.click('btn-share-press');
  assert.deepEqual(o.pressed, [[1, 'ok', false]]);
});
test('the link comes back with the device and with the page, and ends when it is revoked', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const first = key(o);
  const f = side(gate.post);
  await f.share.join(first);
  await until(() => f.device().phase === 'on', 'here');
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own.end();
  await until(() => f.device().phase === 'lost', 'its owner left');
  assert.match(f.device().why, /does not share it now/);
  await beat();
  assert.equal(f.text('unit-word'), '');
  o.own = o.add();
  assert.equal(key(o), first, 'the same link');
  await until(() => f.device().phase === 'on', 'back');
  o.gear.send({ type: 'closed', id: 'local:1' });
  const again = owner(gate.post, clock, o.kept[0]);
  assert.equal(key(again), first, 'and after the page was loaded again');
  await until(() => f.device().phase === 'on', 'the friend has it again');
  await again.does('btn-share-revoke');
  assert.deepEqual([again.hidden('share-on'), again.kept[0].size(), again.text('share-revoked')], [true, 0, 'The link opens nothing any more.']);
  await until(() => f.device().phase === 'lost', 'ended');
  await again.does('btn-share');
  assert.notEqual(key(again), first);
  assert.equal(again.text('share-revoked'), '');
  const broken = store();
  for (const what of ['{', 'null', '{"key":"short"}']) {
    broken.setItem('waveglass.share', what);
    assert.equal(owner(gate.post, clock, broken).hidden('share-standing'), true, 'a link that cannot be read is none');
  }
});
test('a second link that comes while the first is being opened is opened alone', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const f = side(gate.post);
  await Promise.all([f.share.join((await Room.create()).key), f.share.join(key(o))]);
  await until(() => f.device() && f.device().phase === 'on', 'here');
  assert.deepEqual([f.at.opened.length, f.gear.get().devices.length], [1, 1]);
});
test('one link opens every device added to it: each is asked for alone, and one is taken out alone', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const link = key(o);
  assert.equal(o.text('share-opens'), 'It opens: Thing');
  o.add(2, 'Other');
  assert.deepEqual([o.hidden('share-on'), o.text('btn-share')], [true, 'Add it to your link'], 'a second device is not shared by itself');
  await o.does('btn-share');
  assert.deepEqual([key(o), o.text('share-opens')], [link, 'It opens: Thing, Other']);
  const f = side(gate.post);
  await f.share.join(link);
  await until(() => f.device(1) && f.device(0).phase === 'on' && f.device(1).phase === 'on', 'both are in the list');
  assert.deepEqual(f.gear.get().devices.map((d) => d.name).sort(), ['Other', 'Thing']);
  const [thing, other] = ['Thing', 'Other'].map((n) => f.gear.get().devices.find((d) => d.name === n).id);
  f.share.choose(other.slice(5));
  assert.equal(Gear.opened(f.gear.get()).id, other);
  await until(() => f.$('unit-screen').painted, 'its screen');
  await f.button('ok').fire('click');
  await o.asked(/on Other$/);
  await o.click('btn-share-press');
  assert.deepEqual(o.pressed, [[2, 'ok', false]], 'the one he looks at');
  await until(() => !f.button('ok').disabled, 'told');
  o.wait();
  await f.button('ok').fire('click');
  await o.asked(/on Other$/);
  f.share.choose(thing.slice(5));
  assert.deepEqual([f.button('ok').disabled, /^One wish at a time/.test(f.text('unit-word'))], [true, true]);
  await o.does('btn-share-end');
  assert.equal(o.hidden('share-bar'), true, 'a device taken out is pressed by nobody');

  await until(() => f.gear.get().devices.find((d) => d.id === other).phase === 'lost', 'it is away');
  assert.equal(f.gear.get().devices.find((d) => d.id === thing).phase, 'on');
  await beat();
  o.gear.send({ type: 'inspect', id: 'local:1' });
  assert.deepEqual([key(o), o.text('share-opens')], [link, 'It opens: Thing'], 'and the link is the one it was');
  // the page is loaded again with one of the two unplugged
  o.gear.send({ type: 'inspect', id: 'local:2' });
  await o.does('btn-share');
  const again = owner(place().post, clock, o.kept[0]);
  assert.equal(again.text('share-opens'), 'It opens: Thing, Other (not here now)');
  again.gear.send({ type: 'lost', id: 'local:1' });
  assert.deepEqual([again.hidden('share-standing'), again.text('share-standing-opens'), again.text('share-standing-who')], [false, 'It opens: Thing (not here now), Other (not here now)', 'None of its devices is connected in this page, so it shows none now.'], 'the link stands while its devices are away');
  globalThis.document = f.document;
  f.share.acts(f.device())[0].run();
  assert.deepEqual(f.gear.get().devices.map((d) => d.phase), ['idle', 'idle'], 'left at once, for it is one link');
});
test('the friend is given the buttons the device has, and new ones when those change', async () => {
  const gate = place();
  const o = owner(gate.post);
  o.own.end();
  o.own = o.add(1, 'Thing', 'number 1', [{ key: 'rec', label: 'Record', on: 'r', at: 1 }]);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.button('rec'), 'the button');
  assert.deepEqual(f.$('unit-keys').kids.map((b) => [b.textContent, b.style.gridArea, b.disabled]), [['Record', '1 / 1', false]]);
  o.own.end();
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own = o.add();
  await until(() => f.button('ok'), 'another button');
  assert.equal(f.button('rec'), undefined);
});
test('a link revoked in another tab of the owner opens nothing here either', async () => {
  const heard = [];
  globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
  const gate = place();
  const o = owner(gate.post);
  globalThis.addEventListener = () => {};
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  const changed = (what) => { globalThis.localStorage = o.kept[0]; for (const [type, fn] of heard) if (type === 'storage') fn({ key: what }); };
  o.kept[0].removeItem('waveglass.share');
  changed('waveglass.name');
  assert.equal(o.hidden('share-on'), false);
  changed('waveglass.share');
  assert.equal(o.hidden('share-on'), true);
  await until(() => f.device().phase === 'lost', 'its guests are let go');
  // another link took its place there in one step: the friends of the old one do not stay with the device
  await o.does('btn-share');
  const old = side(gate.post);
  await old.share.join(key(o));
  await until(() => old.device().phase === 'on', 'here');
  o.kept[0].setItem('waveglass.share', JSON.stringify({ ...JSON.parse(o.kept[0].getItem('waveglass.share')), ...await Room.create() }));
  changed('waveglass.share');
  await until(() => old.device().phase === 'lost', 'and those neither');
  changed(null);
});
test('a radio is in the same link by a guest\'s key, and never by its main one', async () => {
  const o = owner(place().post);
  await o.does('btn-share');
  const link = key(o);
  const asked = [];
  let answer = 'guest';
  o.at.whose = (...of) => { asked.push(of); if (answer instanceof Error) throw answer; return answer; };
  const give = async (text) => { o.$('in-share-radio').value = text; await o.does('share-radio-form', 'submit'); return o.text('share-radio-state'); };
  for (const bad of ['', 'attic', 'https://x.example/app/?remote=attic', 'https://x.example/app/#key=abc', 'https://x.example/app/?remote=At%20tic#key=abc']) assert.match(await give(bad), /^that is no link to a radio/, bad);
  assert.deepEqual([asked, o.$('share-radio-state').bad], [[], true]);
  const good = ' https://x.example/app/?remote=attic#key=abc ';
  answer = 'main';
  assert.match(await give(good), /main key: it never goes into a link/);
  answer = undefined;
  assert.match(await give(good), /does not say/);
  answer = new Error('nobody is there');
  assert.equal(await give(good), 'the radio could not be asked: nobody is there');
  assert.equal(o.$('share-link').value, `page#${link}`, 'nothing of it came into the link');
  answer = 'guest';
  assert.equal(await give(good), 'the link opens the radio attic too: send it again');
  assert.deepEqual([asked.at(-1), o.$('share-link').value, o.text('share-opens'), o.$('in-share-radio').value, o.hidden('share-radio-form'), o.hidden('btn-share-radio-out')],
    [['attic', 'abc'], `page#${link} attic abc`, 'It opens: Thing, attic', '', true, false]);
  await o.does('btn-share-radio-out');
  assert.equal(o.$('share-link').value, `page#${link}`);
  assert.match(o.text('share-radio-state'), /until you revoke its key at the radio/);
  await give(good);
  await o.does('btn-share-revoke');
  assert.match(o.text('share-revoked'), /key of the radio attic is good until you revoke it there/);
  // the link is revoked while the radio is asked
  await o.does('btn-share');
  let say;
  o.at.whose = () => new Promise((r) => { say = r; });
  const waiting = give(good);
  await until(() => say, 'the question');
  assert.equal(o.$('btn-share-radio').disabled, true);
  await o.does('btn-share-revoke');
  say('guest');
  await waiting;
  assert.equal(o.kept[0].size(), 0);
});
test('the link is copied, or left selected where the browser forbids it', async () => {
  const o = owner(place().post);
  const copied = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t) => { if (copied.length) throw new Error('no'); copied.push(t); } } } });
  await o.does('btn-share');
  await o.click('btn-share-copy');
  assert.deepEqual([copied, o.text('share-copied')], [[o.$('share-link').value], 'link copied']);
  await o.click('btn-share-copy');
  assert.match(o.text('share-copied'), /yourself/);
});
test('a link nobody answers says so, is left, and is forgotten; a wrong one is no device', async () => {
  const gate = place();
  const f = side(gate.post, Date.now, 'Eva');
  assert.equal(f.$('in-unit-name').value, 'Eva', 'the name given before');
  await f.share.join('short');
  assert.match(f.text('local-state'), /not whole/);
  await f.share.join(null);
  assert.equal(f.device(), undefined);
  const { key: k } = await Room.create();
  await f.share.join(k);
  assert.equal(f.device().phase, 'opening');
  await beat();
  await until(() => f.device().phase === 'lost', 'nobody is there');
  await f.share.join(null); // the page loads again: this tab keeps its key
  assert.equal(f.share.acts(f.device())[0].act, 'disconnect');
  f.share.choose();
  assert.equal(f.at.opened.length, 3, 'a second press looks at it');
  f.share.acts(f.device())[0].run();
  assert.equal(f.device().phase, 'idle');
  f.share.choose();
  await later(5);
  f.share.acts(f.device())[0].run();
  const forget = f.share.acts(f.device())[0];
  assert.equal(forget.act, 'forget');
  forget.run();
  assert.deepEqual([f.device(), f.kept[1].size()], [undefined, 0]);
});
test('one that is left while its screen comes does not speak again, and a device without a name keeps the page\'s', async () => {
  const gate = place();
  const f = side(gate.post);
  const link = await Room.create();
  const k = link.key;
  const room = Room.host({ ...link, post: gate.post, press: async () => {}, nap: () => later(1), pause: () => 1, timer: (fn) => setTimeout(fn, 1) });
  const h = room.unit('thing');
  h.facts({ about: 'plain', width: 128, height: 64 });
  h.frame(new Uint8Array(1024));
  await f.share.join(k);
  await until(() => f.device().phase === 'on', 'here');
  assert.equal(f.device().name, 'A shared device');
  f.$('unit-screen').painted = null;
  h.frame(new Uint8Array(1024).fill(1));
  await until(() => f.$('unit-screen').painted, 'the next frame');
  assert.equal(f.device().name, 'A shared device', 'and keeps it');
  h.frame(new Uint8Array(1024).fill(2));
  f.share.acts(f.device())[0].run();
  await later(20);
  assert.equal(f.device().phase, 'idle');
});
test('the wish of a guest who leaves goes with them, and one nobody answers is over; a device pulled out for good is shared no more', async () => {
  const gate = place();
  let ms = Date.now();
  const o = owner(gate.post, () => ms);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  await f.button('ok').fire('click');
  await until(() => !o.hidden('share-bar'), 'asked');
  assert.match(o.text('share-said'), /^A guest \(\S+\) wishes/);
  f.share.acts(f.device())[0].run();
  await later(20);
  ms += Room.GONE_MS + 1;
  await beat();
  assert.equal(o.text('share-who'), 'Nobody says that they watch now.');
  assert.equal(o.hidden('share-bar'), true);
  o.gear.send({ type: 'seen', way: 'local', devices: [] });
  o.gear.send({ type: 'closed', id: 'local:1' });
  assert.deepEqual([o.gear.get().devices.length, o.hidden('share-on')], [0, true]);
});
test('the friend reads how a wish ended, also when nobody answered or the device failed', async () => {
  const gate = place();
  let ms = Date.now();
  const o = owner(gate.post, () => ms);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  await f.button('ok').fire('click');
  await until(() => !o.hidden('share-bar'), 'asked');
  // the friend says that they are here before the clock goes on: one not heard for 40 s would be gone
  const [room] = gate.rooms.values();
  const passes = async (by) => { const n = room.host.length; ms += by; await beat(); await until(() => room.host.length > n, 'the friend is heard'); };
  for (let i = 0; i < 4; i++) await passes(Room.HERE_MS + 1);
  await until(() => /^Nobody answered in a minute, so OK/.test(f.text('unit-word')), 'too late');
  assert.deepEqual([o.hidden('share-bar'), o.pressed], [true, []]);
  o.own.end();
  o.own = o.face.put('local:1', { width: 128, height: 64, keys: KEYS, press: async () => { throw new Error('unplugged'); } });
  o.gear.send({ type: 'closed', id: 'local:1' });
  await until(() => f.device().phase !== 'on', 'the friend hears that it is gone');
  o.gear.send({ type: 'open', id: 'local:1' });
  o.gear.send({ type: 'opened', id: 'local:1' });
  o.own.draw(new Uint8Array(1024));
  await until(() => f.device().phase === 'on' && !f.button('ok').disabled, 'back');
  ms += 1001;
  await beat();
  await f.button('ok').fire('click');
  await until(() => !o.hidden('share-bar'), 'asked again');
  ms += 1001;
  await beat();
  await o.click('btn-share-press');
  await until(() => /device did not take OK/.test(f.text('unit-word')), 'told so');
});
test('a page with no meeting place shares nothing, and says so', async () => {
  const o = owner(null);
  assert.deepEqual([o.$('btn-share').disabled, o.hidden('share-none')], [true, false]);
  await o.share.join((await Room.create()).key);
  assert.equal(o.gear.get().devices.length, 1);
});
test('the owner answers the wish on the screen, not whichever comes just before the click', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const [eva, petr] = [side(gate.post, clock, 'Eva'), side(gate.post, clock, 'Petr')];
  await eva.share.join(key(o)); // she is first in the list
  await until(() => eva.device().phase === 'on', 'Eva');
  await petr.share.join(key(o));
  await until(() => petr.device().phase === 'on', 'Petr');
  await petr.button('ok').fire('click');
  await until(() => o.text('share-said').startsWith('Petr ('), 'Petr wishes');
  await eva.button('ok').fire('click');
  await until(() => o.text('share-more') === 'Wishes that wait behind this one: 1', 'she wishes too');
  assert.match(o.text('share-said'), /^Petr \(/, 'his stays');
  o.wait();
  await o.click('btn-share-press');
  assert.deepEqual([o.pressed.length, o.hidden('share-bar')], [1, true], 'one word, one press; the next one comes a moment later');
  o.wait();
  assert.match(o.text('share-said'), /^Eva \(/);
  assert.equal(o.$('btn-share-press').disabled, true);
  // the one who asked goes, and the next one is not in the same place at once
  await until(() => !petr.button('ok').disabled, 'he is told');
  await petr.button('ok').fire('click');
  await until(() => o.text('share-more'), 'Petr again');
  assert.match(o.text('share-said'), /^Eva \(/);
  o.click('btn-share-drop');
  assert.equal(o.hidden('share-bar'), true);
  o.wait();
  assert.match(o.text('share-said'), /^Petr \(/);
  assert.equal(o.text('share-more'), '');
  await o.does('btn-share-revoke');
  assert.equal(o.hidden('share-bar'), true, 'a link that is revoked takes its wishes along');
});
test('two guests of one name are shown with their signs, and the owner is warned', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const two = [side(gate.post, clock, 'Petr'), side(gate.post, clock, ' petr')];
  for (const f of two) { await f.share.join(key(o)); await until(() => f.device().phase === 'on', 'here'); }
  assert.equal(o.text('share-who'), `At least these watch now: Petr (${two[0].text('unit-sign')}), petr (${two[1].text('unit-sign')})`);
  await two[1].button('ok').fire('click');
  await until(() => !o.hidden('share-bar'), 'asked');
  assert.match(o.text('share-twin'), /same name/);
});
test('a link is seen and revoked without its device, and after the last one was taken out', async () => {
  const gate = place();
  const o = owner(gate.post);
  assert.equal(o.hidden('share-standing'), true);
  await o.does('btn-share');
  await o.does('btn-share-end');
  assert.deepEqual([o.hidden('share-on'), o.hidden('share-standing'), o.text('share-standing-opens')], [true, false, 'It opens nothing now, and stays good until you revoke it.']);
  await o.does('btn-share');
  o.own.end();
  o.gear.send({ type: 'seen', way: 'local', devices: [] });
  o.gear.send({ type: 'closed', id: 'local:1' });
  assert.deepEqual([o.gear.get().devices.length, o.hidden('share-standing')], [0, false]);
  await o.does('btn-share-standing-revoke');
  assert.deepEqual([o.kept[0].size(), o.hidden('share-standing'), o.text('share-standing-ended'), o.$('radio-panel').focused], [0, true, 'The link opens nothing any more.', true]);
});
test('a link opens the device it was made for, and no other in its row, on its port or of its name', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  // another of the kind is connected under the same id, after a loss
  o.gear.send({ type: 'failed', id: 'local:1', why: 'pulled out' });
  o.own.end();
  o.own = o.add(1, 'Thing', 'number 9');
  await until(() => f.device().phase === 'lost', 'it is not the one that was shared');
  assert.deepEqual([o.hidden('share-on'), o.text('share-standing-opens')], [true, 'It opens: Thing (not here now)']);
  // and after the page was loaded again, where ids are counted anew
  o.gear.send({ type: 'closed', id: 'local:1' });
  const again = owner(gate.post, clock, o.kept[0]);
  again.gear.send({ type: 'closed', id: 'local:1' });
  again.own.end();
  again.add(1, 'Thing', 'number 9');
  await later(20);
  assert.deepEqual([again.hidden('share-on'), f.device().phase], [true, 'lost']);
  again.add(2, 'Thing', 'number 1');
  await until(() => f.device().phase === 'on', 'the right one, whatever its row is');
  assert.equal(again.hidden('share-on'), false);
  const passed = JSON.stringify([...gate.rooms.values()]);
  assert.ok(!passed.includes('number 1'), 'which one it is stays in this browser');
  const { on } = JSON.parse(o.kept[0].getItem('waveglass.share'));
  assert.ok(!on[0].d.includes('number') && on[0].d.length === 8);
});
test('a device that does not say which one it is is shared by a click, for as long as it stays connected', async () => {
  const gate = place();
  const o = owner(gate.post);
  o.own.end();
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own = o.add(1, 'Thing', '');
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  o.gear.send({ type: 'failed', id: 'local:1', why: 'pulled out' });
  o.own.end();
  o.own = o.add(1, 'Thing', '');
  await until(() => f.device().phase === 'lost', 'it may be another');
  assert.equal(o.hidden('share-on'), true);
  await o.does('btn-share');
  assert.equal(o.text('share-opens'), 'It opens: Thing', 'the old entry is gone');
  await until(() => f.gear.get().devices.some((d) => d.phase === 'on'), 'after a click');
});
test('while the owner uses the device for something else, the guest reads it and presses nothing', async () => {
  const gate = place();
  const o = owner(gate.post);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  await f.button('ok').fire('click');
  await until(() => !o.hidden('share-bar'), 'asked');
  o.own.rest(true);
  assert.equal(o.hidden('share-bar'), true, 'the wish is over: its picture is gone');
  await until(() => /uses it for something else/.test(f.text('unit-word')), 'it waits');
  assert.equal(f.button('ok').disabled, true);
  o.own.rest(false);
  await until(() => !f.button('ok').disabled, 'and goes on');
});
test('each side reads why nobody is there', async () => {
  const gate = place();
  let status = 0;
  const post = async (...a) => { if (status !== 0) throw Object.assign(new Error('no'), { status }); return gate.post(...a); };
  const o = owner(post);
  await o.does('btn-share');
  assert.equal(o.text('share-who'), 'Opening the meeting place…');
  const f = side(post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  status = undefined;
  await until(() => /^This page does not reach/.test(o.text('share-who')) && /is it online/.test(f.device().why), 'the network is away');
  status = 429;
  await until(() => /no free place at the meeting place now.*tries again/.test(o.text('share-who')) && /^there is no free place now/.test(f.device().why), 'it is full');
  status = 404;
  await until(() => /^Sharing is not available now: the meeting place this page uses has no rooms/.test(o.text('share-who')), 'an older gate');
  assert.equal(o.text('share-standing-who'), o.text('share-who'), 'the list of devices says it too');
  status = 0;
  await until(() => f.device().phase === 'on' && /^At least/.test(o.text('share-who')), 'and back');
});
test('the radio\'s key is named when the link is revoked, also when the radio was taken out before', async () => {
  const o = owner(place().post);
  await o.does('btn-share');
  o.$('in-share-radio').value = 'https://x.example/app/?remote=attic#key=abc';
  await o.does('share-radio-form', 'submit');
  await o.does('btn-share-radio-out');
  await o.does('btn-share-revoke');
  assert.match(o.text('share-revoked'), /key of the radio attic is good until/);
});
test('of two tabs of the owner one answers for the link; the other says so and takes over', async () => {
  // the browser's locks, as far as they are asked for
  let held = null;
  const line = [];
  const locks = { async request(name, how, fn = how) {
    if (held && how.ifAvailable) return fn(null);
    while (held) await new Promise((r) => { line.push(r); });
    held = name;
    try { return await fn({ name }); } finally { held = null; line.splice(0).forEach((r) => r()); }
  } };
  const gate = place();
  const one = owner(gate.post, clock, null, { locks });
  await one.does('btn-share');
  await until(() => one.text('share-who') === 'Nobody says that they watch now.', 'the first tab');
  const two = owner(gate.post, clock, one.kept[0], { locks });
  await until(() => /^Another tab/.test(two.text('share-who')), 'the second waits');
  assert.equal(two.text('share-standing-who'), two.text('share-who'));
  const f = side(gate.post);
  await f.share.join(key(one));
  await until(() => f.device().phase === 'on', 'here');
  assert.match(one.text('share-who'), /^At least/);
  one.gear.send({ type: 'closed', id: 'local:1' });
  globalThis.localStorage = two.kept[0]; // it reads the link again as it takes over
  one.own.end();
  await until(() => /^At least/.test(two.text('share-who')), 'the second takes over');
  await until(() => f.device().phase === 'on', 'the friend goes on');
  // nothing left to answer for: the turn is given back
  two.gear.send({ type: 'closed', id: 'local:1' });
  two.own.end();
  await until(() => held === null, 'free');
  two.own = two.add();
  await until(() => held, 'and taken again');
});

// ---- presses that go to the device at once ----------------------------------------------------------------------
/** An owner who confirms nothing, and a friend who has the screen. */
async function letting(more = {}, kept) {
  const gate = place();
  const o = owner(gate.post, clock, kept, { preset: undefined, ...more });
  await o.does('btn-share');
  const f = side(gate.post, clock, 'Petr');
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && !f.button('ok').disabled && !o.hidden('share-on'), 'here');
  await until(() => /Petr/.test(o.text('share-who')), 'the owner sees the friend');
  return { gate, o, f, sign: f.text('unit-sign') };
}
/** The owner's own choice in the pane. */
const confirms = (o, on) => { o.$('share-confirm').checked = on; return o.does('share-confirm', 'change'); };

test('a friend presses at once, the owner reads who pressed what, and one control stops it and lets it go on', async () => {
  const { o, f, sign } = await letting();
  o.wait(); // the clock of the ages is ahead of the one on the wall by now, as after that one was set back
  const began = Math.floor(Date.now() / 1000);
  assert.deepEqual([o.$('share-confirm').checked, o.text('share-from')], [false, 'A press goes to the device at once. It is so until you choose.']);
  assert.equal(o.text('share-reach'), 'Whoever has this link can press everything on this device.');
  assert.deepEqual([o.hidden('share-live'), f.text('unit-word'), f.text('unit-may')], [true, 'Press a button.', 'A button you press here is pressed on the device at once.']);
  const pressed = f.button('ok').fire('click');
  assert.equal(f.text('unit-word'), 'On its way: OK');
  assert.equal(f.button('ok').disabled, false, 'the next one need not wait');
  await pressed;
  await until(() => o.text('share-live-said') === `Petr (${sign}) pressed OK on Thing`, 'the owner reads it');
  assert.deepEqual([o.pressed, o.hidden('share-live'), o.hidden('share-bar')], [[[1, 'ok', false]], false, true]);
  await until(() => f.text('unit-word') === 'OK was pressed.', 'and the friend');
  f.button('ok').fire('pointerdown', { timeStamp: 1 });
  await f.button('ok').fire('click', { timeStamp: 900 });
  await until(() => o.text('share-live-said') === `Petr (${sign}) pressed OK, held, on Thing`, 'held');
  assert.deepEqual([o.hidden('share-live-list'), o.$('share-live-list').kids.length], [false, 2], 'each press has its line');
  assert.match(o.$('share-live-list').kids[1].textContent, new RegExp(`^\\d.* · Petr .${sign}. pressed OK on Thing$`));
  const seconds = Array.from({ length: Math.floor(Date.now() / 1000) - began + 1 }, (_, i) => new Date((began + i) * 1000).toLocaleTimeString());
  assert.ok(seconds.includes(o.$('share-live-list').kids[1].textContent.split(' · ')[0]), 'and the time on the wall');
  // a double click on it stops, and nothing else
  await o.does('btn-share-live-stop');
  assert.equal(o.$('btn-share-live-stop').disabled, true);
  await o.does('btn-share-live-stop');
  await o.does('btn-share-stop');
  assert.deepEqual([o.$('btn-share-stop').disabled, o.hidden('btn-share-resume'), o.$('btn-share-resume').disabled], [true, false, true]);
  await o.does('btn-share-resume');
  assert.match(o.text('share-live-said'), /^Guests cannot press anything now/);
  await until(() => f.button('ok').disabled && f.text('unit-may') === 'The owner lets nobody press anything now.', 'the friend sees it');
  assert.equal(JSON.parse(o.kept[0].getItem('waveglass.share')).stopped, true, 'and it stays so over a reload');
  o.wait();
  assert.equal(o.$('btn-share-resume').disabled, false);
  await o.does('btn-share-resume');
  assert.deepEqual([o.hidden('btn-share-resume'), o.$('btn-share-stop').disabled], [true, false]);
  await until(() => !f.button('ok').disabled, 'again');
  await f.button('ok').fire('click');
  await until(() => o.pressed.length === 3, 'pressed');
  f.share.acts({ phase: 'on' })[0].run();
  for (let i = 0; i < 2; i++) { ahead += Room.GONE_MS + 1; await beat(); }
  await until(() => o.text('share-who') === 'Nobody says that they watch now.', 'the friend has left');
  assert.deepEqual([o.hidden('share-live'), o.$('share-live-list').kids.length], [false, 3], 'what they did stays to be read');
  o.click('btn-share-live-hide');
  assert.equal(o.hidden('share-live'), true);
  await o.does('btn-share-live-stop');
  assert.deepEqual([o.hidden('share-live'), o.hidden('share-live-list')], [false, false]);
  await o.does('btn-share-revoke');
  assert.deepEqual([o.hidden('share-live'), o.hidden('btn-share-live-stop'), o.$('share-live-list').kids.length], [false, true, 3], 'also when the link is gone');
});

test('a device that fails a press is told to both, and a button the face does not name by its word', async () => {
  const { o, f, sign } = await letting();
  o.own.end();
  o.own = o.face.put('local:1', { width: 128, height: 64, keys: KEYS, reach: 'It can call for help.', press: async () => { throw new Error('unplugged'); } });
  o.gear.send({ type: 'closed', id: 'local:1' });
  await until(() => f.device().phase !== 'on', 'gone');
  o.gear.send({ type: 'open', id: 'local:1' });
  o.gear.send({ type: 'opened', id: 'local:1' });
  o.gear.send({ type: 'inspect', id: 'local:1' });
  assert.equal(o.text('share-reach'), 'It can call for help.', 'what its driver says of it');
  o.own.draw(new Uint8Array(1024));
  await until(() => f.device().phase === 'on' && !f.button('ok').disabled, 'back');
  await f.button('ok').fire('click');
  await until(() => /^The device did not take OK/.test(f.text('unit-word')), 'told');
  assert.equal(o.text('share-live-said'), `Petr (${sign}) pressed OK on Thing, and that went wrong: unplugged`);
  o.own.end();
  o.own = o.face.put('local:1', { width: 128, height: 64, keys: [], press: async () => {} });
  o.gear.send({ type: 'closed', id: 'local:1' });
  await until(() => f.device().phase !== 'on', 'gone');
  o.gear.send({ type: 'open', id: 'local:1' });
  o.gear.send({ type: 'opened', id: 'local:1' });
  o.own.draw(new Uint8Array(1024));
  await until(() => f.device().phase === 'on' && /^The device did not take ok/.test(f.text('unit-word')), 'back, without that button');
});

test('whether a press is confirmed: the pane goes over the program, the program over the default, and an unknown word asks', async () => {
  const says = (o) => [o.$('share-confirm').checked, o.text('share-from')];
  const now = 'A press goes to the device at once.';
  const waits = 'Each press waits for you.';
  assert.deepEqual(says(owner(place().post, clock, null, { preset: undefined })), [false, `${now} It is so until you choose.`]);
  assert.deepEqual(says(owner(place().post, clock, null, { preset: 'at-once' })), [false, `${now} The program that serves this page is set so.`]);
  const o = owner(place().post, clock, null, { preset: 'confirm' });
  assert.deepEqual(says(o), [true, `${waits} The program that serves this page is set so.`]);
  await confirms(o, false);
  assert.deepEqual(says(o), [false, `${now} You chose that in this browser.`]);
  assert.deepEqual(says(owner(place().post, clock, o.kept[0], { preset: 'confirm' })), [false, `${now} You chose that in this browser.`], 'after a reload too');
  await confirms(o, true);
  assert.deepEqual(says(owner(place().post, clock, o.kept[0], { preset: 'at-once' })), [true, `${waits} You chose that in this browser.`]);
  assert.equal(says(owner(place().post, clock, null, { preset: 'something newer' }))[0], true);
  o.kept[0].setItem('waveglass.presses', 'rubbish');
  assert.deepEqual(says(owner(place().post, clock, o.kept[0], { preset: 'at-once' })), [true, `${waits} You chose that in this browser.`]);
});

test('the choice changes while a friend is here: a wish that waits is dropped, not pressed', async () => {
  const { o, f } = await letting();
  await confirms(o, true);
  await until(() => /is a wish/.test(f.text('unit-may')), 'the friend reads it');
  await f.button('ok').fire('click');
  await o.asked(/wishes the button OK/);
  await confirms(o, false);
  assert.equal(o.hidden('share-bar'), true);
  await until(() => /did not press OK/.test(f.text('unit-word')) && /at once/.test(f.text('unit-may')), 'dropped');
  await later(30);
  assert.deepEqual(o.pressed, []);
  await f.button('ok').fire('click');
  await until(() => o.pressed.length === 1, 'the next one goes at once');
});

test('a friend who presses too fast, too late or into a stop reads which press was the first not made', async () => {
  const { o, f, gate } = await letting();
  let go = null;
  o.own.end();
  o.gear.send({ type: 'closed', id: 'local:1' });
  await until(() => f.device().phase !== 'on', 'gone');
  o.own = o.face.put('local:1', { width: 128, height: 64, keys: KEYS, press: () => new Promise((r) => { go = r; }) });
  o.gear.send({ type: 'open', id: 'local:1' });
  o.gear.send({ type: 'opened', id: 'local:1' });
  o.own.draw(new Uint8Array(1024));
  await until(() => f.device().phase === 'on' && !f.button('ok').disabled, 'back');
  for (let i = 0; i < 9; i++) f.button('ok').fire('click');
  await until(() => /^That was too fast: OK was not pressed/.test(f.text('unit-word')), 'too fast');
  await until(() => go, 'the first is being made');
  go(); go = null;
  await later(30);
  assert.match(f.text('unit-word'), /^That was too fast: OK was not pressed/, 'the first one was made, and hides nothing');
  for (let i = 1; i < Room.WAITING; i++) { await until(() => go, 'those before the one too many are made'); go(); go = null; }
  await until(() => o.text('share-live-list') !== null && o.$('share-live-list').kids.length === Room.WAITING, 'all of them');
  f.button('ok').fire('click'); f.button('ok').fire('click');
  await until(() => go, 'being made');
  await later(20);
  ahead += Room.LATE_MS + 1;
  go(); go = null;
  await until(() => /^OK came too late/.test(f.text('unit-word')), 'too late');
  // the gate loses the next thing the friend says
  const [room] = gate.rooms.values();
  await later(30);
  room.loses = true;
  await f.button('ok').fire('click');
  await until(() => !room.loses, 'lost');
  await f.button('ok').fire('click');
  await until(() => /^A press before OK got lost on the way/.test(f.text('unit-word')), 'told');
  f.button('ok').fire('click'); f.button('ok').fire('click');
  await until(() => go, 'being made');
  await later(20);
  await o.does('btn-share-live-stop');
  go(); go = null;
  await until(() => f.text('unit-word') === 'OK was not pressed: the owner has stopped it.', 'stopped');
  // a refusal stays to be read while the next ones are made, for some seconds
  o.wait();
  await o.does('btn-share-resume');
  await until(() => !f.button('ok').disabled, 'again');
  f.button('ok').fire('click');
  await until(() => go, 'being made');
  go();
  await until(() => f.text('unit-word') === 'OK was not pressed: the owner has stopped it. OK was pressed.', 'both');
  ahead += 10_000;
  await beat();
  await until(() => /pressed.$/.test(f.text('unit-word')) && !/stopped/.test(f.text('unit-word')), 'then the last alone');
});
test('a press that did not reach the meeting place is said to be not made', async () => {
  const { gate, o, f } = await letting();
  await later(50);
  gate.fails = true;
  await f.button('ok').fire('click');
  await until(() => f.text('unit-word') === 'OK did not reach the meeting place, so it was not pressed.', 'told');
  gate.fails = false;
  await f.button('ok').fire('click');
  await until(() => o.pressed.length === 1, 'and the next one is pressed');
  // stopped before anything was pressed: who is there to be stopped sees to it that it is shown
  const q = await letting();
  await q.o.does('btn-share-stop');
  assert.deepEqual([q.o.hidden('share-live'), q.o.hidden('share-live-list')], [false, true]);
  const alone = owner(place().post, clock, null, { preset: undefined });
  await alone.does('btn-share');
  await alone.does('btn-share-stop');
  assert.equal(alone.hidden('share-live'), true);
});
test('there are words for every way a press or a wish can end, and none breaks the page', async () => {
  const gate = place();
  const f = side(gate.post);
  const link = await Room.create();
  const [r, me] = [await Room.room(link.key), await Room.voice(link.secret)];
  await gate.post(r.id, 'host', { after: null, say: [] });
  await f.share.join(link.key);
  let ans = [];
  const guest = async () => { for (const i of [...gate.rooms.get(r.id).guest].reverse()) { const { from, what } = await r.open('guest', i); if (what.c) return { from, c: what.c }; } return null; };
  let n = 0;
  const say = async (more) => { n += 1; await gate.post(r.id, 'host', { after: null, say: [await r.close('host', { do: 'is', me: 'x', n, ans, k: 'word', may: 'press', has: ['a'], d: 'a', about: { name: 'Thing', keys: 'ok|OK|Enter|5' }, ...more }, me)] }); };
  await until(() => gate.rooms.get(r.id).guest.length, 'the friend calls');
  const { from, c } = await guest();
  ans = [c];
  await say({});
  await until(() => f.device().phase === 'on', 'here');
  for (const may of ['press', 'ask']) {
    for (const [i, how] of Room.ENDS.entries()) {
      await say({ may, ended: [] });
      await until(() => (may === 'ask') === /is a wish/.test(f.text('unit-may')) && !f.button('ok').disabled, may);
      const before = n;
      await f.button('ok').fire('click');
      const its = (await r.open('guest', gate.rooms.get(r.id).guest.at(-1))).what;
      await say({ may, ended: [[from.slice(0, 16), its.n, how, 0]] });
      await until(() => /OK/.test(f.text('unit-word')) && !/^(On its way|You wish)/.test(f.text('unit-word')), `${may} ${how} ${before} ${i}`);
      assert.ok(!/undefined/.test(f.text('unit-word')));
    }
  }
  assert.equal(f.device().phase, 'on');
});
test('a device pulled out while a friend\'s press runs breaks nothing: it is said, and the other one is pressed as before', async () => {
  const { o, f, sign } = await letting();
  o.add(2, 'Other');
  await o.does('btn-share');
  await until(() => f.device(1) && f.device(1).phase === 'on', 'both');
  const id = (name) => f.gear.get().devices.find((d) => d.name === name).id.slice(5);
  let fail = null;
  o.own.end();
  o.own = o.face.put('local:1', { width: 128, height: 64, keys: KEYS, press: () => new Promise((_, no) => { fail = no; }) });
  await later(20);
  f.share.choose(id('Thing'));
  f.button('ok').fire('click');
  await until(() => fail, 'the press runs');
  o.own.end(); // its pane is gone first, and the list of devices hears of it later
  for (const b of beats) b();
  fail(new Error('the Flipper was unplugged'));
  await until(() => o.text('share-live-said') === `Petr (${sign}) pressed OK on Thing, and that went wrong: the Flipper was unplugged`, 'told');
  await until(() => /^The device did not take/.test(f.text('unit-word')), 'and the friend');
  o.gear.send({ type: 'closed', id: 'local:1' });
  f.$('unit-screen').painted = null;
  f.share.choose(id('Other'));
  await until(() => !f.button('ok').disabled && f.$('unit-screen').painted, 'the other one');
  await f.button('ok').fire('click');
  await until(() => o.pressed.some(([n]) => n === 2), 'has its turn');
  // its pane goes, and a press comes before anybody has said so
  o.gear.send({ type: 'inspect', id: 'local:2' });
  o.face.put('local:2', { width: 128, height: 64, keys: KEYS, press() {} }).end();
  await f.button('ok').fire('click');
  await until(() => o.text('share-live-said') === `Petr (${sign}) pressed ok on Other, and that went wrong: the device is not connected any more`, 'no press to a dead connection');
});
/** The browser's locks, one for each name. */
function manyLocks() {
  const lines = new Map();
  const log = [];
  return { log, async request(name, how, fn = how) {
    const line = lines.get(name) || Promise.resolve();
    if (how.ifAvailable && lines.has(name)) return fn(null);
    log.push(name);
    const turn = line.catch(() => {}).then(() => fn({ name })).finally(() => { if (lines.get(name) === turn) lines.delete(name); });
    lines.set(name, turn);
    return turn;
  } };
}
test('a tab that has not heard yet neither brings a revoked key back nor undoes what another tab changed', async () => {
  const gate = place();
  const locks = manyLocks();
  const one = owner(gate.post, clock, null, { locks });
  await one.does('btn-share');
  const first = key(one);
  const kept = () => JSON.parse(one.kept[0].getItem('waveglass.share'));
  const tab = () => { const it = owner(gate.post, clock, one.kept[0], { locks }); it.gear.send({ type: 'inspect', id: 'local:1' }); return it; }; // no change of the others is heard there
  const tabs = [tab(), tab(), tab(), tab()];
  one.add(2, 'Other');
  await one.does('btn-share');
  await tabs[0].does('btn-share-stop');
  assert.deepEqual([kept().stopped, kept().on.map((e) => e.name)], [true, ['Thing', 'Other']], 'the device another tab added is still in it');
  await one.does('btn-share-revoke');
  assert.equal(kept(), null);
  tabs[0].wait();
  for (const [i, id] of ['btn-share-resume', 'btn-share-end', 'btn-share-revoke'].entries()) {
    assert.equal(tabs[i].hidden('share-on'), false, 'this tab does not know');
    await tabs[i].does(id);
    assert.deepEqual([kept(), tabs[i].hidden('share-standing')], [null, true], id);
  }
  // another link stands there now: neither is it changed by a tab that means the old one, nor shown under its key
  const last = tabs[3];
  last.add(2, 'Other');
  await one.does('btn-share');
  const now = kept();
  assert.notEqual(now.key, first);
  await last.does('btn-share');
  assert.deepEqual(kept(), now);
  await until(() => gate.rooms.size === 2, 'the new one has a room of its own');
  // two tabs without a link make one at the same time: it is one link
  await one.does('btn-share-revoke');
  const [x, y] = [tab(), tab()];
  await Promise.all([x.does('btn-share'), y.does('btn-share')]);
  assert.equal(key(x), key(y));
  assert.ok(locks.log.includes('waveglass.share.write'), 'read, changed and written under one lock');
});
/** What the tabs of a browser say to each other: every one hears it but the one that said it. */
function talking() {
  const all = [];
  return () => { const tab = { onmessage: null, postMessage(data) { for (const x of all) if (x !== tab) setTimeout(() => x.onmessage({ data })); } }; all.push(tab); return tab; };
}
const SAID = ['share-revoked', 'share-copied', 'share-standing-ended'];
const stands = (o) => JSON.parse(o.kept[0].getItem('waveglass.share'));
/** An owner whose link opens one device and a friend who sees it, and the lock under which the link is written. */
async function shared(more = {}) {
  const gate = place();
  const locks = manyLocks();
  const o = owner(gate.post, clock, null, { locks, ...more });
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  const { request } = locks;
  return { gate, locks, o, f,
    /** Another tab has the lock until the function given back is called. */
    async slow() { let done = null; const busy = request('waveglass.share.write', () => new Promise((r) => { done = r; })); await until(() => done, 'it has the lock'); return () => { done(); return busy; }; },
    fails(on = true) { locks.request = on ? async (name, ...of) => { if (name === 'waveglass.share.write') throw new Error('no lock'); return request(name, ...of); } : request; } };
}
test('a link is said to be revoked when that is stored, and not before', async () => {
  const { o, f, slow } = await shared({ preset: 'at-once' });
  const go = await slow();
  const revoked = o.does('btn-share-revoke');
  await until(() => f.$('unit-keys').kids.every((b) => b.disabled), 'its friend can press nothing, at once');
  assert.equal(o.text('share-live-said'), 'The link is being revoked. Keep this page open until it says that this is done.');
  assert.ok(stands(o), 'not stored yet: a page opened now would open it again');
  for (const id of SAID) assert.equal(o.text(id), 'The link is being revoked. Keep this page open until it says that this is done.', id);
  await go();
  await revoked;
  assert.equal(stands(o), null);
  await until(() => f.device().phase === 'lost', 'and its room ends');
  assert.ok(o.$('btn-share').focused);
  for (const id of SAID) assert.equal(o.text(id), 'The link opens nothing any more.', id);
  await o.does('btn-share');
  for (const id of SAID) assert.equal(o.text(id), '', 'words about the last link are no words about this one');
});
test('a revoked link is nowhere to be seen or copied until the next one is stored', async () => {
  const { o, slow, fails } = await shared();
  const first = key(o);
  await o.does('btn-share-revoke');
  assert.equal(o.hidden('share-on'), true);
  fails();
  await o.does('btn-share');
  assert.equal(o.hidden('share-on'), true, 'nor where the next one could not be stored');
  fails(false);
  const go = await slow();
  const made = o.does('btn-share');
  await later(20);
  assert.equal(o.hidden('share-on'), true, 'not while it is being stored');
  await go();
  await made;
  assert.deepEqual([o.hidden('share-on'), key(o) === first, key(o)], [false, false, stands(o).key]);
});
test('a link that could not be revoked is said to be good, nobody presses anything by it here, and the next click revokes it', async () => {
  const { locks, o, f, fails } = await shared({ preset: 'at-once' });
  const no = () => f.$('unit-keys').kids.every((b) => b.disabled);
  const first = key(o);
  const said = 'Nobody can press anything here for as long as this page is open. The link itself is still good: this browser did not store that it is revoked. Revoke it again.';
  const turns = () => locks.log.filter((name) => name === 'waveglass.share').length;
  const before = turns();
  fails();
  await o.does('btn-share-standing-revoke');
  for (const id of [...SAID, 'share-live-said']) assert.equal(o.text(id), said, id);
  assert.deepEqual([o.hidden('share-on'), key(o), stands(o).key, o.$('btn-share-standing-revoke').focused], [false, first, first, true]);
  await until(no, 'its friend can press nothing');
  o.add(2, 'Other');
  await later(30);
  assert.deepEqual([no(), f.device().phase, turns()], [true, 'on', before], 'and it holds: the room and the turn of this tab stay');
  assert.deepEqual([o.$('btn-share-live-stop').disabled, o.$('btn-share-resume').disabled], [false, true], 'the hand that revoked it may click twice');
  // a Stop is the smaller wish, and a stored one lets nobody press either
  await o.does('btn-share-live-stop');
  assert.match(o.text('share-live-said'), /^Guests cannot press anything for as long as/);
  assert.ok(no());
  await o.does('btn-share-revoke');
  assert.deepEqual([stands(o).key, o.$('btn-share-revoke').focused], [first, true], 'the keyboard is where the link is revoked');
  fails(false);
  await o.does('btn-share-revoke');
  assert.deepEqual([stands(o), o.text('share-revoked')], [null, 'The link opens nothing any more.']);
});
test('a revoke of a page that shows no device holds when the device comes', async () => {
  const { o, f, fails } = await shared({ preset: 'at-once' });
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own.end();
  await until(() => f.device().phase === 'lost', 'gone');
  fails();
  await o.does('btn-share-standing-revoke');
  assert.deepEqual([o.text('share-standing-ended'), o.hidden('btn-share-resume')], ['The link is still good: this browser did not store that it is revoked. Revoke it again.', true], 'it stops nobody now, so it says nothing of that');
  await o.does('btn-share-stop'); // nor does a Stop that was not stored either take it back
  assert.equal(o.text('share-standing-ended'), 'This browser did not store the change, so nothing has changed.');
  o.own = o.add();
  await until(() => f.device().phase === 'on', 'here again');
  assert.match(o.text('share-revoked'), /^Nobody can press anything here/, 'it answers the guests again');
  await until(() => /^Nobody can press anything here/.test(o.text('share-live-said')), 'the owner reads it');
  assert.ok(f.$('unit-keys').kids.every((b) => b.disabled));
});
test('what is not stored holds only while the page answers the guests, and it says so when that ends', async () => {
  const goes = async (o) => { o.gear.send({ type: 'closed', id: 'local:1' }); o.own.end(); await later(30); };
  const nothing = 'This browser did not store the change, so nothing has changed.';
  const a = await shared({ preset: 'at-once' });
  a.fails();
  await a.o.does('btn-share-revoke');
  assert.match(a.o.text('share-revoked'), /^Nobody can press/);
  const b = owner(a.gate.post, clock, a.o.kept[0], { locks: a.locks, preset: 'at-once' });
  await until(() => /^Another tab/.test(b.text('share-who')), 'another tab waits');
  globalThis.localStorage = b.kept[0];
  await goes(a.o);
  await until(() => /^At least/.test(b.text('share-who')), 'it takes over, and its guests press');
  for (const id of SAID) assert.equal(a.o.text(id), 'The link is still good: this browser did not store that it is revoked. Revoke it again.', id);
  const c = await shared({ preset: 'at-once' });
  c.fails();
  await c.o.does('btn-share-stop');
  await goes(c.o);
  assert.equal(c.o.text('share-copied'), nothing);
  const d = await shared({ preset: 'at-once' });
  const { setItem } = d.o.kept[0];
  d.o.kept[0].setItem = () => { throw new Error('full'); };
  d.o.$('share-confirm').checked = true;
  await d.o.does('share-confirm', 'change');
  await goes(d.o);
  assert.deepEqual([d.o.text('share-copied'), d.o.$('share-confirm').checked, d.o.text('share-from')], [nothing, false, 'A press goes to the device at once. The program that serves this page is set so.']);
  d.o.own = d.o.add();
  await until(() => d.o.$('share-confirm').checked, 'each press waits again');
  assert.match(d.o.text('share-copied'), /^Each press waits for you for as long as/);
  await d.o.does('btn-share-stop'); // it fails under the lock, and the next one has its turn all the same
  assert.equal(stands(d.o).stopped, undefined);
  d.o.kept[0].setItem = setItem;
  await d.o.does('btn-share-stop');
  assert.equal(stands(d.o).stopped, true);
});
test('a Stop that fails after the page stopped answering says that nothing has changed', async () => {
  const { locks, o } = await shared({ preset: 'at-once' });
  const { request } = locks;
  let fail = null;
  locks.request = (name, ...of) => (name === 'waveglass.share.write' ? new Promise((_, no) => { fail = no; }) : request(name, ...of));
  const stopped = o.does('btn-share-stop');
  await until(() => fail, 'being stored');
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own.end();
  await later(20);
  fail(new Error('no lock'));
  await stopped;
  assert.equal(o.text('share-copied'), 'This browser did not store the change, so nothing has changed.');
});
test('a click in a tab that waits is done at once by the one that answers the guests, before anything is stored', async () => {
  const tabs = talking();
  for (const [id, is] of [['btn-share-revoke', 'none'], ['btn-share-stop', 'none'], ['share-confirm', 'ask'], ['btn-share-end', 'out']]) {
    const { gate, locks, o, f, slow } = await shared({ preset: 'at-once', tabs: tabs() });
    const b = owner(gate.post, clock, o.kept[0], { locks, preset: 'at-once', tabs: tabs() });
    await until(() => /^Another tab/.test(b.text('share-who')), 'it waits');
    assert.ok(!f.button('ok').disabled);
    const go = await slow();
    if (is === 'ask') b.$(id).checked = true;
    const done = b.does(id, is === 'ask' ? 'change' : 'click');
    await until(() => (is === 'ask' ? /is a wish/.test(f.text('unit-may')) : is === 'out' ? f.device().phase === 'lost' : f.button('ok').disabled), `${id}: its friend knows`);
    if (is !== 'ask') assert.deepEqual([!!stands(o).stopped, stands(o).on.length], [false, 1], 'and nothing is stored yet');
    await go();
    await done;
    await until(() => ({ 'btn-share-revoke': !stands(o), 'btn-share-stop': stands(o) && stands(o).stopped, 'btn-share-end': stands(o) && !stands(o).on.length, 'share-confirm': true })[id], 'stored');
  }
  // what is said of a device that is not in the link, or of another link, is for nobody
  const { o, f } = await shared({ preset: 'at-once', tabs: tabs() });
  const other = tabs();
  const [{ d: before }] = stands(o).on;
  await o.does('btn-share-end');
  await until(() => f.device().phase === 'lost', 'out');
  await o.does('btn-share');
  await until(() => (f.device(1) || {}).phase === 'on', 'shared again by the same link');
  for (const said of [{ what: 'out', d: before, key: key(o) }, { what: 'stop', key: 'another' }, { what: 'explode', key: key(o) }, { what: 'toString', key: key(o) }, { key: key(o) }, null]) other.postMessage(said);
  await later(30);
  assert.deepEqual([f.device(1).phase, stands(o).on.length, o.hidden('btn-share-resume'), stands(o).stopped], ['on', 1, true, undefined]);
});
test('a tab that waits says that it was not stored, and that the one that answers may hold it', async () => {
  const tabs = talking();
  const said = 'This browser did not store the change. The tab that answers your guests may hold to it for as long as it is open.';
  const { gate, locks, o, f, fails } = await shared({ preset: 'at-once', tabs: tabs() });
  const b = owner(gate.post, clock, o.kept[0], { locks, preset: 'at-once', tabs: tabs() });
  await until(() => /^Another tab/.test(b.text('share-who')), 'it waits');
  fails();
  o.kept[0].setItem = () => { throw new Error('full'); };
  b.$('share-confirm').checked = true;
  await b.does('share-confirm', 'change');
  assert.deepEqual([b.text('share-copied'), b.$('share-confirm').checked], [said, false]);
  await until(() => /is a wish/.test(f.text('unit-may')), 'the other one holds it');
  b.$('share-confirm').checked = false;
  await b.does('share-confirm', 'change');
  assert.equal(b.text('share-copied'), 'This browser did not store the change, so nothing has changed.', 'the other one is not told of this');
  await b.does('btn-share-stop');
  assert.equal(b.text('share-copied'), said);
  await until(() => f.button('ok').disabled, 'the other one holds it');
  await b.does('btn-share-end');
  assert.equal(b.text('share-copied'), said);
  await until(() => f.device().phase === 'lost', 'the other one holds it');
  await until(() => o.text('share-who') === 'This page shows your guests no device now. Other tabs of this browser wait for as long as it is open, or until the change is stored.', 'and says that it shows none');
});
test('the page starts in a browser that has no locks and no channel between tabs, and uses them where they are', () => {
  const [line] = /window\.WaveglassShare\(\{.*?\n    whose: .*?\}\);/s.exec(readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'));
  const names = ['window', 'navigator', 'BroadcastChannel', '$', 'say', 'heard', 'danger', 'gear', 'face', 'nearby', 'MEET', 'putShared', 'radios', 'rail', 'remotes'];
  const run = (window, navigator) => {
    let given = null;
    const missing = window.BroadcastChannel || function none() { throw new ReferenceError('BroadcastChannel is not defined'); };
    new Function(...names, line)({ WaveglassShare: (all) => { given = all; }, ...window }, navigator, missing, () => ({ textContent: '{}' }));
    return given;
  };
  const bare = run({}, {});
  assert.deepEqual([bare.locks, bare.tabs, bare.post], [null, null, null]);
  const locks = {};
  const full = run({ BroadcastChannel: class { constructor(name) { this.name = name; } } }, { locks });
  assert.deepEqual([full.locks === locks, full.tabs.name], [true, 'waveglass.share']);
});
test('a device is taken out by a click in a tab that has not heard that it was shared again', async () => {
  const { gate, locks, o } = await shared();
  const tab = owner(gate.post, clock, o.kept[0], { locks }); // no change of the other one is heard there
  await until(() => /^Another tab/.test(tab.text('share-who')), 'it waits');
  await o.does('btn-share-end');
  await o.does('btn-share');
  assert.equal(stands(o).on.length, 1);
  await tab.does('btn-share-end');
  assert.deepEqual([stands(o).on.length, tab.text('share-copied')], [0, 'The link does not open Thing any more.']);
});
test('a late word that a device is out leaves the one that was shared again, also where the tab that answers has not heard of it', async () => {
  const tabs = talking();
  const { gate, locks, o, f } = await shared({ tabs: tabs() });
  const tab = owner(gate.post, clock, o.kept[0], { locks });
  await until(() => /^Another tab/.test(tab.text('share-who')), 'it waits');
  const [{ d: before }] = stands(o).on;
  await tab.does('btn-share-end');
  await tab.does('btn-share');
  const { on } = stands(o);
  assert.notEqual(on[0].d, before);
  tabs().postMessage({ what: 'out', d: before, key: key(o) });
  await until(() => f.device().phase === 'lost', 'the old one is out');
  await until(() => (f.device(1) || {}).phase === 'on', 'and the new one is there');
  assert.deepEqual(stands(o).on, on);
});
test('a revoke that is being stored is not undone by letting the guests press again', async () => {
  const { o, slow } = await shared({ preset: 'at-once' });
  o.kept[0].setItem('waveglass.share', JSON.stringify({ ...stands(o), ever: ['attic'] }));
  await o.does('btn-share-stop'); // reads what is stored
  const go = await slow();
  const revoked = o.does('btn-share-revoke');
  o.wait();
  assert.equal(o.$('btn-share-resume').disabled, true);
  const again = o.does('btn-share-resume');
  await go();
  await Promise.all([revoked, again]);
  assert.match(o.text('share-revoked'), /key of the radio attic is good until you revoke it there/);
});
test('a tab that waits never opens the room of a link that another one revoked, also before it has heard of that', async () => {
  const { gate, locks, o, slow } = await shared();
  const tab = owner(gate.post, clock, o.kept[0], { locks }); // no change of the other one is heard there
  await until(() => /^Another tab/.test(tab.text('share-who')), 'it waits');
  const go = await slow();
  const revoked = o.does('btn-share-revoke');
  await later(30);
  assert.match(tab.text('share-who'), /^Another tab/, 'not stored yet, so the turn is not given on');
  await go();
  await revoked;
  await until(() => tab.hidden('share-standing'), 'it has the turn, and reads that there is no link');
  assert.ok(!/watch now/.test(tab.text('share-who')));
});
test('a device is said to be out of the link when that is stored; one that could not be taken out is in it', async () => {
  const { locks, o, f, slow, fails } = await shared();
  const turns = () => locks.log.filter((name) => name === 'waveglass.share').length;
  const before = turns();
  fails();
  await o.does('btn-share-end');
  for (const id of SAID) assert.equal(o.text(id), 'Guests do not see Thing for as long as this page is open. The link still opens it: this browser did not store that it is out. Take it out again.', id);
  assert.deepEqual([o.hidden('share-on'), stands(o).on.length, o.$('btn-share-end').focused], [false, 1, true]);
  await until(() => f.device().phase === 'lost', 'its friend sees it no more');
  o.add(2, 'Other');
  await later(30);
  assert.deepEqual([f.device().phase, turns()], ['lost', before], 'and it stays out; the turn of this tab stays, or another one would show it');
  // the page ends to answer the guests, and begins again
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own.end();
  await until(() => o.text('share-standing-ended') === 'This browser did not store the change, so nothing has changed.', 'another tab may show it now');
  o.own = o.add();
  await until(() => /^Guests do not see Thing/.test(o.text('share-standing-ended')), 'here again');
  await later(30);
  assert.equal(f.device().phase, 'lost');
  fails(false);
  const go = await slow();
  const out = o.does('btn-share-end');
  await later(30);
  for (const id of SAID) assert.equal(o.text(id), '', 'nothing is said yet');
  await go();
  await out;
  for (const id of SAID) assert.equal(o.text(id), 'The link does not open Thing any more.', id);
  assert.equal(stands(o).on.length, 0);
  // and one that could not be put in is not in it
  fails();
  await o.does('btn-share');
  assert.deepEqual([o.text('share-revoked'), o.hidden('share-on'), stands(o).on.length], ['This browser did not store the change, so nothing has changed.', true, 0]);
});
test('what is said of a radio in the link is what is stored', async () => {
  const { o, slow, fails } = await shared();
  const state = () => o.text('share-radio-state');
  const give = () => { o.$('in-share-radio').value = 'https://x.example/app/?remote=attic#key=abc'; return o.does('share-radio-form', 'submit'); };
  fails();
  await give();
  assert.deepEqual([state(), o.$('share-radio-state').bad, stands(o).radio, o.$('btn-share-radio').disabled], ['This browser did not store the change, so nothing has changed.', true, null, false]);
  assert.match(o.$('in-share-radio').value, /attic/, 'what was typed is still there for another try');
  fails(false);
  await give();
  assert.deepEqual([state(), o.$('in-share-radio').value], ['the link opens the radio attic too: send it again', '']);
  const go = await slow();
  const out = o.does('btn-share-radio-out');
  assert.equal(state(), '', 'nothing is said yet');
  await go();
  await out;
  assert.match(state(), /opens no radio/);
  assert.equal(stands(o).radio, null);
  await give();
  fails();
  await o.does('btn-share-radio-out');
  assert.deepEqual([state(), stands(o).radio.remote, o.$('share-radio-state').bad], ['This browser did not store the change, so nothing has changed.', 'attic', true]);
  // another tab revokes the link while the radio is asked: its key went nowhere
  fails(false);
  o.at.whose = async () => { o.kept[0].removeItem('waveglass.share'); return 'guest'; };
  await give();
  assert.deepEqual([state(), stands(o)], ['the link was revoked meanwhile, so it does not open the radio attic', null]);
});
test('a Stop that could not be stored holds in the page that answers the guests, and says for how long', async () => {
  const { gate, locks, o, f, slow, fails } = await shared({ preset: 'at-once' });
  const no = () => f.$('unit-keys').kids.every((b) => b.disabled);
  fails();
  await o.does('btn-share-live-stop');
  await until(no, 'its friend can press nothing');
  assert.equal(o.text('share-live-said'), 'Guests cannot press anything for as long as this page is open. This browser did not store it, so after that they can again: stop them once more, or revoke the link.');
  assert.deepEqual([stands(o).stopped, o.$('btn-share-live-stop').disabled, o.hidden('btn-share-resume')], [undefined, false, false]);
  fails(false);
  o.add(2, 'Other');
  await o.does('btn-share'); // what is read again from the store says nothing of the Stop
  await later(30);
  assert.ok(no(), 'and it holds still');
  await o.does('btn-share-stop');
  assert.deepEqual([stands(o).stopped, o.text('share-live-said'), o.$('btn-share-stop').disabled], [true, 'Guests cannot press anything now. You let them press again where you share the device.', true]);
  o.wait();
  fails();
  await o.does('btn-share-resume');
  await later(30);
  assert.deepEqual([no(), stands(o).stopped, o.text('share-copied')], [true, true, 'This browser did not store the change, so nothing has changed.'], 'nor do they press again by a click that was not stored');
  fails(false);
  await o.does('btn-share-resume');
  await until(() => !no(), 'they press again');
  // a Stop pressed while the last word to go on is still being stored is the later one
  const go = await slow();
  o.wait();
  const on = o.does('btn-share-resume');
  const off = o.does('btn-share-stop');
  await go();
  await Promise.all([on, off]);
  assert.deepEqual([stands(o).stopped, o.$('btn-share-stop').disabled], [true, true]);
  await until(no, 'its friend can press nothing');
  o.wait();
  await o.does('btn-share-resume');
  // another tab does not answer for the link: a Stop there stops nobody until it is stored
  const tab = owner(gate.post, clock, o.kept[0], { locks, preset: 'at-once' });
  fails();
  await tab.does('btn-share-stop');
  assert.deepEqual([tab.$('btn-share-stop').disabled, tab.hidden('btn-share-resume'), tab.text('share-copied')], [false, true, 'This browser did not store the change, so nothing has changed.']);
});
test('that each press waits holds in the page also when it could not be stored; that none does holds once it is', async () => {
  const { gate, locks, o, f } = await shared({ preset: 'at-once' });
  const { setItem } = o.kept[0];
  const full = () => { throw new Error('full'); };
  const choose = (tab, on) => { tab.$('share-confirm').checked = on; return tab.does('share-confirm', 'change'); };
  o.kept[0].setItem = full;
  await choose(o, true);
  assert.deepEqual([o.$('share-confirm').checked, o.text('share-copied')], [true, 'Each press waits for you for as long as this page is open. This browser did not store it, so after that it is as it was before.']);
  assert.equal(o.text('share-from'), 'Each press waits for you. It is so for as long as this page is open.');
  await until(() => /is a wish/.test(f.text('unit-may')), 'its friend reads it');
  await f.button('ok').fire('click');
  await until(() => !o.hidden('share-bar'), 'and the press waits');
  await choose(o, false);
  assert.deepEqual([o.$('share-confirm').checked, o.text('share-copied')], [true, 'This browser did not store the change, so nothing has changed.']);
  // a tab that does not answer the guests holds nothing by itself
  const tab = owner(gate.post, clock, o.kept[0], { locks, preset: 'at-once' });
  await until(() => /^Another tab/.test(tab.text('share-who')), 'it waits');
  await choose(tab, true);
  assert.deepEqual([tab.$('share-confirm').checked, tab.text('share-copied')], [false, 'This browser did not store the change, so nothing has changed.']);
  o.kept[0].setItem = setItem;
  await choose(o, false);
  assert.deepEqual([o.$('share-confirm').checked, o.text('share-copied'), o.text('share-from')], [false, '', 'A press goes to the device at once. You chose that in this browser.']);
  // before there is a link there is nobody it holds against
  const none = owner(place().post, clock, null, { preset: 'at-once' });
  none.kept[0].setItem = full;
  await choose(none, true);
  assert.deepEqual([none.$('share-confirm').checked, none.text('share-copied')], [false, 'This browser did not store the change, so nothing has changed.']);
});
test('the choice whether a press waits shows what holds when it could not be stored', async () => {
  const { o } = await shared();
  const { setItem } = o.kept[0];
  o.$('share-confirm').checked = false;
  o.kept[0].setItem = () => { throw new Error('full'); };
  await o.does('share-confirm', 'change');
  assert.deepEqual([o.$('share-confirm').checked, o.text('share-copied')], [true, 'This browser did not store the change, so nothing has changed.']);
  o.kept[0].setItem = setItem;
  o.$('share-confirm').checked = false;
  await o.does('share-confirm', 'change');
  assert.deepEqual([o.$('share-confirm').checked, o.text('share-copied')], [false, '']);
});
test('Stop holds at once, whatever keeps this page from storing it', async () => {
  const gate = place();
  const locks = manyLocks();
  const o = owner(gate.post, clock, null, { locks, preset: 'at-once' });
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  let done = null;
  const busy = locks.request('waveglass.share.write', () => new Promise((r) => { done = r; })); // another tab writes, and is slow
  await until(() => done, 'it has the lock');
  const stored = o.does('btn-share-stop');
  assert.equal(o.$('btn-share-stop').disabled, true);
  await until(() => f.$('unit-keys').kids.every((b) => b.disabled), 'its friend can press nothing any more');
  assert.equal(JSON.parse(o.kept[0].getItem('waveglass.share')).stopped, undefined, 'though it is not stored yet');
  done();
  await Promise.all([busy, stored]);
  assert.equal(JSON.parse(o.kept[0].getItem('waveglass.share')).stopped, true);
});
/** An owner with two tabs, the first of which answers, and their friend. What the store tells a tab, and what the tabs tell each other, comes when the test says. */
async function twoTabs() {
  const gate = place();
  const locks = manyLocks();
  const all = [];
  const posts = [];
  const tabs = () => { const tab = { onmessage: null, postMessage(data) { for (const x of all) if (x !== tab) posts.push(() => x.onmessage({ data })); } }; all.push(tab); return tab; };
  const tab = (kept) => {
    const heard = [];
    globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
    const it = owner(gate.post, clock, kept, { locks, tabs: tabs(), preset: 'at-once' });
    globalThis.addEventListener = () => {};
    it.hears = () => { globalThis.localStorage = it.kept[0]; for (const [type, fn] of heard) if (type === 'storage') fn({ key: 'waveglass.share' }); };
    return it;
  };
  const o = tab(null);
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  const b = tab(o.kept[0]);
  await until(() => /^Another tab/.test(b.text('share-who')), 'it waits');
  return { gate, locks, o, b, f, tab, arrives() { globalThis.localStorage = o.kept[0]; return Promise.all(posts.splice(0).map((go) => go())); } };
}
test('a Stop that the other tab hears of after the Resume stops nobody again, and the press made then is made', async () => {
  const { o, b, f, arrives } = await twoTabs();
  await b.does('btn-share-stop');
  o.hears();
  await until(() => f.button('ok').disabled, 'the friend can press nothing');
  b.wait();
  await b.does('btn-share-resume');
  o.hears();
  await until(() => !f.button('ok').disabled, 'and may again');
  const at = f.button('ok').fire('click');
  await arrives(); // the word of the Stop
  await at;
  await until(() => /pressed/.test(f.text('unit-word')), 'they read how it ended');
  assert.deepEqual([f.text('unit-word'), o.pressed.length, f.button('ok').disabled, !!stands(o).stopped, o.hidden('btn-share-resume')], ['OK was pressed.', 1, false, false, true]);
  // the next Stop is another one
  b.wait();
  const stopped = b.does('btn-share-stop');
  await arrives();
  await stopped;
  await until(() => f.button('ok').disabled, 'it holds');
  assert.equal(stands(o).stopped, true);
});
test('a tab that hears of a Stop before it hears of the Resume stops nobody once the Resume is stored', async () => {
  const { locks, o, b, f, arrives } = await twoTabs();
  await b.does('btn-share-stop');
  b.wait();
  const resume = async () => {
    let done = null;
    const busy = locks.request('waveglass.share.write', () => new Promise((r) => { done = r; }));
    await until(() => done, 'another tab writes, and is slow');
    const resumed = b.does('btn-share-resume');
    return () => { globalThis.localStorage = o.kept[0]; done(); return Promise.all([busy, resumed]); };
  };
  const stored = await resume();
  const stopped = arrives();
  await until(() => f.button('ok').disabled, 'it holds until then');
  await stored();
  await stopped;
  assert.deepEqual([stands(o).stopped, o.hidden('btn-share-resume')], [false, true]);
  await until(() => !f.button('ok').disabled, 'the friend can press');
  // stored before the word comes: the friend's press is not even refused as made before a change
  b.wait();
  await b.does('btn-share-stop');
  b.wait();
  await b.does('btn-share-resume');
  await arrives();
  await f.button('ok').fire('click');
  await until(() => o.pressed.length === 1, 'and it is made');
});
test('a Resume lifts a Stop that this page alone holds, and one that a page of another version stored', async () => {
  const { o, f, fails } = await shared({ preset: 'at-once' });
  const again = () => until(() => !f.button('ok').disabled, 'the friend can press');
  fails();
  await o.does('btn-share-stop');
  await until(() => f.button('ok').disabled, 'it holds here');
  fails(false);
  o.wait();
  await o.does('btn-share-resume');
  await again();
  const { stops, lifted, ...old } = stands(o); // no marks were kept then
  assert.deepEqual([stops, lifted.length], [[], 1]);
  const page_ = owner(place().post, clock, null, { preset: 'at-once' });
  page_.kept[0].setItem('waveglass.share', JSON.stringify({ ...old, stopped: true }));
  const later_ = owner(place().post, clock, page_.kept[0], { preset: 'at-once' });
  assert.equal(later_.hidden('btn-share-resume'), false);
  await later_.does('btn-share-resume');
  assert.deepEqual([stands(later_).stopped, later_.hidden('btn-share-resume')], [false, true]);
});
test('a Resume lifts the Stops its tab has shown, and one stored since holds', async () => {
  const { o, b, f } = await twoTabs();
  await o.does('btn-share-stop');
  b.hears();
  await o.does('btn-share-live-stop'); // another one, of which the second tab does not know
  b.wait();
  await b.does('btn-share-resume');
  o.hears();
  assert.deepEqual([stands(o).stopped, b.hidden('btn-share-resume')], [true, false]);
  await until(() => f.button('ok').disabled, 'the friend can press nothing');
  await b.does('btn-share-resume');
  o.hears();
  await until(() => !f.button('ok').disabled, 'both are lifted');
});
test('a Stop holds from the click where the page does not answer yet, and where no tab does', async () => {
  for (const which of ['the same tab', 'another tab', 'a revoke']) {
    const { gate, locks, o, b, arrives } = await twoTabs();
    for (const x of [o, b]) x.gear.send({ type: 'closed', id: 'local:1' });
    await until(() => /^None of its/.test(o.text('share-standing-who')) && /^None of its/.test(b.text('share-standing-who')), 'nobody answers');
    const link = JSON.parse(o.kept[0].getItem('waveglass.share')).key;
    let done = null;
    const busy = locks.request('waveglass.share.write', () => new Promise((r) => { done = r; }));
    await until(() => done, 'another tab writes, and is slow');
    const stored = (which === 'the same tab' ? o : b).does(which === 'a revoke' ? 'btn-share-standing-revoke' : 'btn-share-stop');
    const there = arrives();
    globalThis.localStorage = o.kept[0];
    o.own = o.add();
    await until(() => !/^(None|Opening)/.test(o.text('share-standing-who')), 'it answers now');
    const f = side(gate.post);
    await f.share.join(link);
    await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
    assert.deepEqual([f.button('ok').disabled, !!stands(o).stopped], [true, false], which);
    globalThis.localStorage = o.kept[0];
    done();
    await Promise.all([busy, stored, there]);
    assert.equal(which === 'a revoke' ? stands(o) : stands(o).stopped, which === 'a revoke' ? null : true, which);
  }
});
test('a Stop that is not stored holds nobody where the page answers nobody', async () => {
  const { o, locks } = await twoTabs();
  o.gear.send({ type: 'closed', id: 'local:1' });
  await until(() => /^None of its/.test(o.text('share-standing-who')), 'no room');
  const { request } = locks;
  locks.request = async (name, ...of) => { if (name === 'waveglass.share.write') throw new Error('no lock'); return request(name, ...of); };
  await o.does('btn-share-stop');
  locks.request = request;
  assert.match(o.text('share-copied'), /^This browser did not store the change/);
  assert.deepEqual([stands(o).stopped, o.hidden('btn-share-resume')], [undefined, true]);
});
test('of two Stops the second is stored and the first is not: a Resume in the other tab lifts what holds', async () => {
  for (const late of [false, true]) {
    const { locks, o, b, f } = await twoTabs();
    const { request } = locks;
    let fail = null;
    locks.request = (name, ...of) => { if (name !== 'waveglass.share.write' || fail) return request(name, ...of); return new Promise((_, no) => { fail = () => no(new Error('no lock')); }); };
    const first = o.does('btn-share-stop');
    const second = o.does('btn-share-live-stop');
    if (!late) { fail(); await first; }
    await second;
    if (late) { fail(); await first; }
    assert.equal(stands(o).stopped, true);
    b.hears();
    b.wait();
    await b.does('btn-share-resume');
    o.hears();
    await until(() => !f.button('ok').disabled, `the friend can press (${late})`);
    assert.equal(o.hidden('btn-share-resume'), true);
  }
});
test('a friend reads that no word came back about their press', async () => {
  const { gate, o, f } = await twoTabs();
  const { post } = gate;
  let lost = 0;
  gate.post = post;
  const [room] = gate.rooms.values();
  room.host.push = () => { lost += 1; return 0; }; // nothing the owner says arrives any more
  await f.button('ok').fire('click');
  await until(() => o.pressed.length === 1 && lost, 'it was made');
  assert.equal(f.text('unit-word'), 'On its way: OK');
  ahead += 10_001;
  for (const x of beats) x();
  assert.equal(f.text('unit-word'), 'No word came back about OK: it may not have been pressed.');
});
test('two presses on their way into a Stop: the friend reads that neither was made, and of the next one only what became of it', async () => {
  const gate = place();
  const o = owner(gate.post, clock, null, { preset: 'at-once' });
  o.own.end();
  o.own = o.add(1, 'Thing', 'number 1', [...KEYS, { key: 'left', label: 'Left', on: 'ArrowLeft', at: 4 }]);
  await o.does('btn-share');
  let go = null;
  let slow = null;
  const f = side(async (id, who, what) => { if (slow && what.say.length) await slow; return gate.post(id, who, what); });
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  slow = new Promise((r) => { go = r; });
  f.button('ok').fire('click');
  f.button('left').fire('click');
  await o.does('btn-share-stop');
  await until(() => f.button('left').disabled, 'the friend hears of the Stop');
  go();
  await until(() => f.text('unit-word') === 'OK was not pressed: the owner has stopped it. What you pressed after it was not pressed either.', 'both are told');
  slow = null;
  o.wait();
  await o.does('btn-share-resume');
  await until(() => !f.button('left').disabled, 'again');
  await f.button('left').fire('click');
  await until(() => o.pressed.length === 1, 'made');
  await until(() => /Left was pressed\.$/.test(f.text('unit-word')), 'told');
});
test('guests may press again once another tab lets them, also where this page hears only then that its Stop is stored', async () => {
  const gate = place();
  const locks = manyLocks();
  const told = [];
  let slow = false;
  const late = { async request(...ask) { const is = await locks.request(...ask); if (slow) await new Promise((r) => { told.push(r); }); return is; } };
  const heard = [];
  globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
  const o = owner(gate.post, clock, null, { locks: late, preset: 'at-once' });
  globalThis.addEventListener = () => {};
  await o.does('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  slow = true;
  const stopped = o.does('btn-share-stop');
  await until(() => told.length === 1 && f.button('ok').disabled, 'it is stored, and this page has no word of that yet');
  const resumes = () => {
    o.kept[0].setItem('waveglass.share', JSON.stringify({ ...stands(o), stopped: false })); // the other tab
    globalThis.localStorage = o.kept[0];
    for (const [type, fn] of heard) if (type === 'storage') fn({ key: 'waveglass.share' });
  };
  // a second Stop holds until this page hears that this one is stored, whatever becomes known of the first
  const again = o.does('btn-share-live-stop');
  await until(() => told.length === 2, 'the second one too');
  resumes();
  told[0]();
  await stopped;
  assert.deepEqual([o.$('btn-share-live-stop').disabled, o.hidden('btn-share-resume')], [true, false], 'the second one holds');
  told[1]();
  await again;
  assert.equal(o.hidden('btn-share-resume'), true, 'the page says that they may');
  await until(() => !f.button('ok').disabled, 'its friend can press');
  await f.button('ok').fire('click');
  await until(() => o.pressed.length === 1, 'and the press is made');
});
test('a press made right after Resume, before the friend heard that the one before it was refused, is not made and their page says so', async () => {
  const gate = place();
  const o = owner(gate.post, clock, null, { preset: 'at-once' });
  o.own.end();
  o.own = o.add(1, 'Thing', 'number 1', [...KEYS, { key: 'left', label: 'Left', on: 'ArrowLeft', at: 4 }]);
  await o.does('btn-share');
  let go = null;
  const slow = new Promise((r) => { go = r; });
  let holds = false;
  const f = side(async (id, who, what) => { if (holds && what.say.length) { holds = false; await slow; } return gate.post(id, who, what); });
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  holds = true;
  f.button('ok').fire('click'); // it is on its way while the owner stops them, and lets them press again
  await o.does('btn-share-stop');
  await until(() => f.button('left').disabled, 'the friend hears of the Stop');
  o.wait();
  await o.does('btn-share-resume');
  await until(() => !f.button('left').disabled, 'and may press again');
  f.button('left').fire('click');
  assert.match(f.text('unit-word'), /On its way: Left$/);
  go();
  await until(() => /^OK was not pressed: the owner had just changed what a press does\. What you pressed after it was not pressed either\.$/.test(f.text('unit-word')), 'both are said not to be pressed');
  assert.deepEqual(o.pressed, []);
  await f.button('left').fire('click');
  await until(() => o.pressed.length === 1, 'the next one is made');
  assert.deepEqual(o.pressed, [[1, 'left', false]]);
});
test('a Stop that is stored leaves a revoke that is not: no Resume in another tab lifts that one', async () => {
  const { locks, o, b, f } = await twoTabs();
  const { request } = locks;
  locks.request = async (name, ...of) => { if (name === 'waveglass.share.write') throw new Error('no lock'); return request(name, ...of); };
  await o.does('btn-share-revoke');
  const said = 'Nobody can press anything here for as long as this page is open. The link itself is still good: this browser did not store that it is revoked. Revoke it again.';
  assert.equal(o.text('share-live-said'), said);
  locks.request = request;
  o.wait();
  await o.does('btn-share-live-stop');
  b.hears();
  b.wait();
  await b.does('btn-share-resume');
  o.hears();
  assert.deepEqual([stands(o).stopped, o.text('share-live-said')], [false, said]);
  await later(60);
  await f.button('ok').fire('click');
  await later(60);
  assert.deepEqual([f.button('ok').disabled, o.pressed.length], [true, 0]);
  // in its own tab the owner has read what it lifts
  o.wait();
  await o.does('btn-share-resume');
  await until(() => !f.button('ok').disabled, 'the friend can press');
});
test('a Stop or a revoke of the tab that answers holds in the one that takes over before it is stored', async () => {
  for (const id of ['btn-share-stop', 'btn-share-revoke']) {
    const { locks, o, b, f, arrives } = await twoTabs();
    let done = null;
    const busy = locks.request('waveglass.share.write', () => new Promise((r) => { done = r; }));
    await until(() => done, 'another tab writes, and is slow');
    const stored = o.does(id);
    const told = arrives();
    o.gear.send({ type: 'closed', id: 'local:1' });
    globalThis.localStorage = b.kept[0];
    await until(() => b.gear && /^(At least|Nobody says)/.test(b.text('share-who')), 'the other one answers');
    await until(() => f.device().phase === 'on', 'the friend is there again');
    await later(60);
    await f.button('ok').fire('click');
    await later(60);
    assert.deepEqual([f.button('ok').disabled, b.pressed.length, o.pressed.length, !!stands(b).stopped], [true, 0, 0, false], id);
    globalThis.localStorage = b.kept[0];
    done();
    await Promise.all([busy, stored, told]);
    assert.equal(id === 'btn-share-stop' ? stands(b).stopped : stands(b), id === 'btn-share-stop' ? true : null, id);
  }
});
test('what became of a press or a wish is read also by a friend whose page lost its way meanwhile', async () => {
  for (const [preset, said, unknown] of [['at-once', 'OK was pressed.', 'No word came back about OK: it may not have been pressed.'], ['confirm', 'The owner did not press OK.', 'No word came back about OK: it may not have been pressed.']]) {
    for (const forgotten of [false, true]) {
      const gate = place();
      const o = owner(gate.post, clock, null, { preset });
      await o.does('btn-share');
      let cut = false;
      const f = side(async (...of) => { if (cut) throw new Error('away'); const is = await gate.post(...of); if (cut) throw new Error('away'); return is; });
      await f.share.join(key(o));
      await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
      await f.button('ok').fire('click');
      cut = true; // the owner's page has it, and the friend does not hear that
      await until(() => f.device().phase === 'lost', 'the friend is away');
      if (preset === 'confirm') { await o.asked(/wishes the button OK/); await o.does('btn-share-drop'); } else await until(() => o.pressed.length === 1, 'made');
      if (forgotten) { ahead += Room.GONE_MS + 1; await beat(); await until(() => /^Nobody says/.test(o.text('share-who')), 'and forgotten'); }
      cut = false;
      await until(() => f.device().phase === 'on', 'back');
      await until(() => f.text('unit-word') === (forgotten ? unknown : said), `${preset} ${forgotten}: ${f.text('unit-word')}`);
      await until(() => !f.button('ok').disabled, 'and may press again');
      await f.button('ok').fire('click');
      if (preset === 'confirm') { await until(() => o.$('share-bar') && f.text('unit-word').startsWith('You wish'), 'wished'); await later(20); o.wait(); await o.asked(/wishes the button OK/); await o.does('btn-share-press'); await until(() => f.text('unit-word') === 'The owner pressed OK.', 'the next one'); } else await until(() => o.pressed.length === 2 && f.text('unit-word') === 'OK was pressed.', 'the next one');
    }
  }
});
test('a friend reads that a press was not made which was turned away while those before it failed', async () => {
  const gate = place();
  const o = owner(gate.post, clock, null, { preset: 'at-once' });
  await o.does('btn-share');
  const still = clock(); // the owner's last word stays fresh: where it is old, a press asks for a new one first
  const fails = [];
  let cut = false;
  const f = side((id, who, what) => (cut && what.say.length ? new Promise((_, no) => { fails.push(() => no(new Error('lost'))); }) : gate.post(id, who, what)), () => still);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'here');
  await later(100); // a greeting is through
  cut = true;
  for (let i = 0; i < 5; i++) f.button('ok').fire('click');
  await until(() => fails.length === 1, 'the first is on its way');
  fails[0]();
  await until(() => /did not reach the meeting place, so it was not pressed\.$/.test(f.text('unit-word')), 'told');
  f.button('ok').fire('click');
  assert.match(f.text('unit-word'), /^OK did not reach the meeting place, so it was not pressed\. What you pressed after it was not pressed either\./);
  cut = false;
  fails.at(-1)();
});

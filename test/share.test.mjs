// The two sides of a shared device as the page shows them (src/gear/share.js), over the real room, store and
// face, with a gate of a few lines. Two browsers do the same in test/share.cjs. Run: node --test test/share.test.mjs
import assert from 'node:assert/strict';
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
const later = (ms = 0) => new Promise((r) => { setTimeout(() => { if (!over) r(); }, ms); });
const until = async (is, what) => { for (let i = 0; i < 400; i++) { if (is()) return; await later(3); } throw new Error(`never: ${what}`); };
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), size: () => m.size }; };
globalThis.WaveglassPatience = { nap: () => later(1), pause: () => 1, chance: () => 0 };
const beats = [];
globalThis.setInterval = (fn) => beats.push(fn); // the clock goes when the test says
globalThis.clearInterval = (n) => { beats[n - 1] = () => {}; };
const beat = async () => { for (const b of beats) b(); await later(10); };

/** The gate: a guest finds nobody in a room without its host. */
function place() {
  const rooms = new Map();
  return { rooms, async post(id, side, { after, say }) {
    if (!rooms.has(id)) { if (side === 'guest') throw Object.assign(new Error('nobody'), { status: 404 }); rooms.set(id, { host: [], guest: [] }); }
    const r = rooms.get(id);
    r[side].push(...say);
    const other = r[side === 'host' ? 'guest' : 'host'];
    for (let i = 0; after !== null && other.length === after && i < 5; i++) await later(1);
    return { at: other.length, heard: after === null ? [] : other.slice(after) };
  } };
}
/** One page: its elements, its store of devices, its face and its sharing. */
function side(post, now, name) {
  const dom = page(['ok']);
  globalThis.document = dom.document;
  globalThis.localStorage = store();
  globalThis.sessionStorage = store();
  if (name) globalThis.localStorage.setItem('waveglass.name', name);
  const kept = [globalThis.localStorage, globalThis.sessionStorage];
  const gear = Gear.create();
  const at = { opened: [], failed: [] };
  const face = Face({ $: dom.$, open: () => (Gear.opened(gear.get()) || {}).id, failed: (e) => at.failed.push(e.message) });
  const say = (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]);
  const share = Share({ $: dom.$, say, danger() {}, gear, face, post, now, link: (key) => `page#${key}`, opened: (id) => at.opened.push(id),
    put: (found) => gear.send({ type: 'seen', way: 'room', devices: found.map((d) => ({ ...d, id: `room:${d.id}`, reach: d.here, can: ['screen', 'buttons', 'asks'] })) }) });
  return { ...dom, gear, face, share, at, kept, text: (id) => dom.$(id).textContent, hidden: (id) => dom.$(id).classList.contains('hidden'),
    click: (id) => dom.$(id).fire('click'), device: () => gear.get().devices[0] };
}
/** The owner's: a device with a screen on this computer. */
function owner(post, now) {
  const o = side(post, now);
  o.pressed = [];
  o.add = () => {
    o.gear.send({ type: 'seen', way: 'local', devices: [{ id: 'local:1', name: 'Thing', about: 'full', can: ['screen', 'buttons'] }] });
    o.gear.send({ type: 'open', id: 'local:1' });
    o.own = o.face.put('local:1', { width: 128, height: 64, press: async (...k) => { o.pressed.push(k); } });
    o.gear.send({ type: 'opened', id: 'local:1', note: 'ready' });
    o.gear.send({ type: 'inspect', id: 'local:1' });
    o.own.draw(new Uint8Array(1024).fill(1));
  };
  o.add();
  return o;
}
const key = (o) => o.$('share-link').value.slice(5);

test('a link is made, a friend sees the screen, asks, is allowed, presses, and is stopped', async () => {
  const gate = place();
  const o = owner(gate.post);
  assert.deepEqual([o.hidden('share-on'), o.hidden('share-bar'), gate.rooms.size], [true, true, 0]);
  o.click('btn-share');
  assert.deepEqual([o.hidden('share-on'), o.$('share-link').selected, Room.good(key(o))], [false, true, true]);
  assert.equal(o.text('share-who'), 'Nobody has opened it now.');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on' && f.$('unit-screen').painted, 'the screen is there');
  assert.deepEqual([f.device().name, f.device().about, f.at.opened.length], ['Thing', 'full', 1]);
  assert.equal(f.buttons[0].disabled, true);
  await until(() => o.text('share-who') === 'Watching now: A guest', 'the owner sees who watches');
  f.$('in-unit-name').value = ' Petr ';
  f.$('in-unit-name').fire('change');
  f.$('unit-ask-form').fire('submit');
  await until(() => o.text('share-said') === 'Petr asks to press the buttons of Thing', 'the owner is asked');
  await until(() => /^Asked/.test(f.text('unit-word')), 'the friend waits');
  o.click('btn-share-no');
  await until(() => /^You see/.test(f.text('unit-word')), 'refused');
  f.$('unit-ask-form').fire('submit');
  await until(() => !o.hidden('share-bar'), 'asked again');
  o.click('btn-share-yes');
  assert.deepEqual([o.text('share-left'), o.hidden('btn-share-stop'), o.hidden('btn-share-yes')], ['10:00', false, true]);
  await until(() => !f.buttons[0].disabled, 'the buttons are free');
  assert.deepEqual([f.hidden('unit-ask-form'), /^(10:00|9:59)$/.test(f.text('unit-left'))], [true, true]);
  await f.buttons[0].fire('click');
  await until(() => o.pressed.length === 1, 'the button is pressed');
  // the device's own words change on the way
  o.gear.send({ type: 'seen', way: 'local', devices: [{ id: 'local:1', name: 'Thing', about: 'half' }] });
  await until(() => f.device().about === 'half', 'the friend reads it too');
  o.gear.send({ type: 'named', id: 'local:1', title: '' });
  o.click('btn-share-stop');
  await until(() => f.buttons[0].disabled, 'stopped');
  assert.equal(o.hidden('share-bar'), true);
  await beat();
});
test('one link, one device: it ends with its key, and comes back with the device', async () => {
  const gate = place();
  const o = owner(gate.post);
  o.click('btn-share');
  const first = key(o);
  const f = side(gate.post);
  await f.share.join(first);
  await until(() => f.device().phase === 'on', 'here');
  globalThis.localStorage = o.kept[0];
  o.gear.send({ type: 'closed', id: 'local:1' });
  o.own.end();
  await until(() => f.device().phase === 'lost', 'its owner left');
  assert.match(f.device().why, /does not share it now/);
  await beat();
  assert.equal(f.text('unit-word'), '');
  o.add();
  assert.equal(key(o), first, 'the same link');
  await until(() => f.device().phase === 'on', 'back');
  o.click('btn-share-end');
  assert.deepEqual([o.hidden('share-on'), o.kept[0].size()], [true, 0]);
  await until(() => f.device().phase === 'lost', 'ended');
  o.click('btn-share');
  assert.notEqual(key(o), first);
});
test('the link is copied, or left selected where the browser forbids it', async () => {
  const o = owner(place().post);
  const copied = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t) => { if (copied.length) throw new Error('no'); copied.push(t); } } } });
  o.click('btn-share');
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
  await f.share.join(null);
  assert.equal(f.device(), undefined);
  const k = Room.key();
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
  const k = Room.key();
  const h = Room.host({ key: k, post: gate.post, press: async () => {}, nap: () => later(1), pause: () => 1, timer: (fn) => setTimeout(fn, 1) });
  h.facts({ about: 'plain', width: 128, height: 64 });
  h.frame(new Uint8Array(1024));
  await f.share.join(k);
  await until(() => f.device().phase === 'on', 'here');
  assert.equal(f.device().name, 'A shared device');
  h.frame(new Uint8Array(1024).fill(2));
  f.share.acts(f.device())[0].run();
  await later(20);
  assert.equal(f.device().phase, 'idle');
});
test('a guest who may press and leaves may press no more; a device pulled out for good is shared no more', async () => {
  const gate = place();
  let ms = Date.now();
  const o = owner(gate.post, () => ms);
  o.click('btn-share');
  const f = side(gate.post);
  await f.share.join(key(o));
  await until(() => f.device().phase === 'on', 'here');
  f.$('unit-ask-form').fire('submit');
  await until(() => !o.hidden('share-bar'), 'asked');
  o.click('btn-share-yes');
  assert.match(o.text('share-said'), /^A guest may press/);
  f.share.acts(f.device())[0].run();
  await later(20);
  ms += Room.GONE_MS + 1;
  await beat();
  assert.equal(o.text('share-who'), 'Nobody has opened it now.');
  assert.equal(o.hidden('share-bar'), true);
  o.gear.send({ type: 'seen', way: 'local', devices: [] });
  o.gear.send({ type: 'closed', id: 'local:1' });
  assert.deepEqual([o.gear.get().devices.length, o.hidden('share-on')], [0, true]);
});
test('a page with no meeting place shares nothing, and says so', async () => {
  const o = owner(null);
  assert.deepEqual([o.$('btn-share').disabled, o.hidden('share-none')], [true, false]);
  await o.share.join(Room.key());
  assert.equal(o.gear.get().devices.length, 1);
});

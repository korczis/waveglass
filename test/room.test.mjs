// Devices shown on another computer (src/gear/room.js), through a gate made of a few lines here; the
// real one is held to it by native/server/tests/rooms.rs and test/share.cjs. Run: node --test test/room.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/gear/room.js';

const S = globalThis.WaveglassRoom;
const later = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
const until = async (is, what) => { for (let i = 0; i < 400; i++) { if (is()) return; await later(3); } throw new Error(`never: ${what}`); };

/** The gate: two lists for each room. `down` makes it fail; `items` is all that passed, as it saw it. */
function place() {
  const rooms = new Map();
  const at = { down: false, kept: null, items: [], async post(id, side, { after, say }) {
    if (at.down) throw Object.assign(new Error('away'), { status: 0 });
    if (!rooms.has(id)) { if (side === 'guest') throw Object.assign(new Error('nobody shares a device here now'), { status: 404 }); rooms.set(id, { host: [], guest: [] }); }
    const r = rooms.get(id);
    if (at.kept && side === 'guest') { at.kept.push(...say.map((item) => ({ id, item }))); say = []; }
    r[side].push(...say);
    at.items.push(...say.map((item) => ({ id, side, item })));
    const other = r[side === 'host' ? 'guest' : 'host'];
    for (let i = 0; after !== null && other.length === after && i < 5; i++) await later(1);
    return { at: other.length, heard: after === null ? [] : other.slice(after) };
  } };
  return at;
}
function clock() {
  const t = { ms: 1000, beats: [], now: () => t.ms, every: (fn) => { t.beats.push(fn); return 0; }, async pass(ms) { t.ms += ms; for (const b of t.beats) b(); await later(12); } };
  return t;
}
const ends = [];
test.afterEach(() => { for (const e of ends.splice(0)) e.close(); });
const KEYS = [{ key: 'up', label: 'Up', on: 'ArrowUp', at: 2 }, { key: 'ok', label: 'OK', on: 'Enter', at: 5 }, { key: 'back', label: 'Back', on: 'Backspace', at: 9 }];
const calm = { nap: () => later(1), pause: () => 1 };
/** A host with one device, 'a', unless the test asks for none. */
async function sharing(at, t, made = null, first = 'a', facts = { keys: KEYS }, more = {}) {
  const link = made || await S.create();
  const pressed = [];
  const h = S.host({ ...link, post: at.post, press: async (...how) => { pressed.push(how); }, now: t.now, every: t.every, timer: (fn) => setTimeout(fn, 1), ...calm, ...more });
  ends.push(h);
  const a = first && h.unit(first, facts);
  if (a) a.frame(new Uint8Array(1024));
  return { h, pressed, link, k: link.key, a };
}
/** The wish that stands first, shown to the owner. */
const next = async (h, what = 'a wish') => { await until(() => h.wishes().length, what); const [w] = h.wishes(); h.show(w.id); return w; };
/** A minute goes by while both pages are open. */
const minute = async (t, seen) => { for (let i = 0; i <= S.WISH_MS / S.HERE_MS; i++) { const n = seen.told; await t.pass(S.HERE_MS); await until(() => seen.told > n, 'the host is heard'); } };
const yes = async (h) => { const w = await next(h); return h.confirm(w.id); };
async function visiting(at, t, k, name) {
  const seen = { told: 0, frames: [], state: { units: new Map() }, ended: () => (seen.state.ended || {}).how, of: (d = 'a') => seen.state.units.get(d) || {} };
  const g = S.guest({ key: k, post: at.post, name, now: t.now, every: t.every, onFrame: (d, f) => seen.frames.push([d, f]), onState: (s) => { seen.state = s; seen.told += 1; }, ...calm });
  ends.push(g);
  return { g, seen, id: await g.id };
}

test('a guest sees the screen and what the device is; the gate sees neither', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k, link } = await sharing(at, t);
  a.facts({ name: 'Thing', about: 'Testing · battery 87 %' });
  a.frame(Uint8Array.from({ length: 1024 }, (_, i) => i % 251));
  const { seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.frames.length && h.guests().length, 'a frame, and the guest in the list');
  const [d, frame] = seen.frames[0];
  assert.deepEqual([d, frame.length, frame[250], seen.state.here, seen.of().facts.about, seen.state.wish], ['a', 1024, 250, true, 'Testing · battery 87 %', null]);
  assert.deepEqual(h.guests().map((g) => [g.name, g.twin]), [['Petr', false]]);
  const passed = JSON.stringify(at.items);
  assert.ok(!passed.includes('Petr') && !passed.includes('Testing') && !passed.includes(k) && !passed.includes(link.secret));
});

test('an item fits the gate when all is as long as it may be', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k } = await sharing(at, t, null, 'x'.repeat(40));
  const keys = Array.from({ length: 9 }, (_, i) => ({ key: `${'k'.repeat(11)}${i}`, label: 'W'.repeat(16), on: 'ArrowRight', at: i + 1 }));
  a.facts({ name: 'ž'.repeat(40), about: 'ř'.repeat(200), width: 128, height: 64, keys });
  a.frame(new Uint8Array(1024));
  const all = await Promise.all(Array.from({ length: 8 }, () => visiting(at, t, k, 'č'.repeat(40))));
  await until(() => h.guests().length === 8 && all.every((v) => v.seen.state.here), 'eight guests');
  for (const v of all) await v.g.wish('x'.repeat(40), keys[8].key, true);
  await until(() => h.wishes().length === 8, 'all wish');
  await until(() => all.every((v) => v.seen.state.wish), 'and all are told');
  for (const w of h.wishes().slice(4)) h.drop(w.id);
  await until(() => all.filter((v) => v.seen.ended() === 'dropped').length === 4, 'four are dropped');
  await later(20);
  assert.equal(all[0].seen.of('x'.repeat(40)).facts.keys.length, 9);
  const longest = Math.max(...at.items.map(({ item }) => item.length));
  assert.ok(longest > 2000 && longest <= 4096, `${longest} bytes`);
});

test('one link shows all its devices, each with its own screen; one is taken out and the others stay', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k, pressed } = await sharing(at, t);
  const b = h.unit('b');
  a.facts({ name: 'First', keys: KEYS }); b.facts({ name: 'Second', keys: KEYS });
  a.frame(new Uint8Array(1024).fill(1)); b.frame(new Uint8Array(1024).fill(2));
  const { g, seen, id } = await visiting(at, t, k, 'Petr');
  await until(() => ['a', 'b'].every((d) => seen.frames.some(([x]) => x === d)), 'both screens');
  assert.deepEqual([[...seen.state.units].map(([d, u]) => [d, u.facts.name]), new Set(seen.frames.map(([d, f]) => d + f[0]))], [[['a', 'First'], ['b', 'Second']], new Set(['a1', 'b2'])]);
  assert.equal(g.wish('nothing of the kind', 'ok'), null);
  await g.wish('b', 'ok');
  assert.equal(await yes(h), true);
  assert.deepEqual(pressed, [['b', 'ok', false]], 'on the device it was wished for');
  await until(() => seen.ended() === 'pressed', 'the friend is told');
  await g.wish('b', 'up');
  await until(() => h.wishes().length, 'another');
  assert.deepEqual(h.wishes().map((w) => [w.guest, w.d, w.key]), [[id, 'b', 'up']]);
  b.end();
  await until(() => !seen.state.units.has('b'), 'it is taken out');
  assert.deepEqual([seen.state.here, h.wishes(), [...seen.state.units.keys()], seen.state.wish, seen.ended()], [true, [], ['a'], null, 'dropped']);
  a.end();
  await until(() => !seen.state.here, 'nothing is left');
});

test('a press of a guest is a wish: it is pressed once when the owner confirms it, and else never', async () => {
  const [at, t] = [place(), clock()];
  const { h, pressed, k } = await sharing(at, t);
  const [a, b] = [await visiting(at, t, k, 'Petr'), await visiting(at, t, k, 'Eva')];
  await until(() => a.seen.state.here && b.seen.state.here && h.guests().length === 2, 'both are here');
  await a.g.wish('a', 'ok', true);
  assert.deepEqual(a.seen.state.wish.key, 'ok');
  assert.equal(a.g.wish('a', 'up'), null, 'one at a time');
  const w = await next(h);
  await b.g.wish('a', 'up');
  await until(() => h.wishes().length === 2, 'both wish');
  await later(20);
  assert.deepEqual(pressed, [], 'nothing by itself');
  assert.deepEqual([w.guest, w.d, w.key, w.long, w.moved], [a.id, 'a', 'ok', true, false]);
  assert.equal(await h.confirm(w.id), true);
  assert.equal(await h.confirm(w.id), false, 'the same word again finds nothing');
  assert.deepEqual([pressed, h.wishes().map((x) => x.guest)], [[['a', 'ok', true]], [b.id]], 'one word is one press, and the other wish waits for its own');
  await until(() => a.seen.ended() === 'pressed', 'the friend is told');
  const [other] = h.wishes();
  assert.equal(await h.confirm(other.id), false, 'it has not stood before the owner yet');
  h.show(other.id);
  h.drop(other.id);
  await until(() => b.seen.ended() === 'dropped', 'told too');
  assert.equal(await h.confirm(other.id), false);
  assert.equal(pressed.length, 1);
  await b.g.wish('a', 'down');
  await later(20);
  assert.equal(h.wishes().length, 0, 'a button the device does not have');
  h.drop(99); h.show(99); h.looked(99);
  await a.g.wish('a', 'back');
  await next(h);
  assert.deepEqual([b.seen.state.ended, a.seen.state.wish], [null, { d: 'a', key: 'back', n: a.seen.state.wish.n, until: a.seen.state.wish.until }]);
});

test('a wish over a picture that has changed waits until the owner has looked, and an old one is not confirmed', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, pressed, k } = await sharing(at, t);
  const { g, seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && seen.frames.length && h.guests().length, 'here');
  const show = (n) => a.frame(new Uint8Array(1024).fill(n));
  await g.wish('a', 'ok');
  const w = await next(h);
  show(1);
  assert.deepEqual([h.wishes()[0].moved, await h.confirm(w.id), pressed], [true, false, []]);
  show(0);
  assert.equal(h.wishes()[0].moved, false, 'the picture it was made over is back');
  show(2);
  show(3);
  h.looked(w.id);
  assert.equal(h.wishes()[0].moved, false);
  show(2);
  assert.equal(h.wishes()[0].moved, false, 'a screen that moves in a circle was looked at whole');
  show(4);
  assert.deepEqual([h.wishes()[0].moved, await h.confirm(w.id)], [true, false], 'a new one was not');
  h.looked(w.id);
  assert.deepEqual([await h.confirm(w.id), pressed.length], [true, 1]);
  await until(() => seen.ended() === 'pressed', 'told');
  // one that is old by the owner's clock, though nobody took it away yet
  await g.wish('a', 'ok');
  const late = await next(h);
  const before = t.ms;
  t.ms = late.until;
  assert.equal(await h.confirm(late.id), false);
  t.ms = before;
  await minute(t, seen);
  await until(() => seen.ended() === 'old', 'the friend is told that nobody answered');
  assert.deepEqual([h.wishes(), pressed.length], [[], 1]);
  // a wish made before the picture that is there now
  const at_ = at.kept = [];
  await g.wish('a', 'ok');
  show(5);
  at.kept = null;
  await at.post(at_[0].id, 'guest', { after: null, say: at_.map((x) => x.item) });
  const over = await next(h);
  assert.equal(over.moved, true);
  assert.equal(await h.confirm(over.id), false);
});

test('a device that rests, or whose button is gone, drops the wish; more pictures than are kept are new ones', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k } = await sharing(at, t);
  const { g, seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && seen.frames.length && h.guests().length, 'here');
  await g.wish('a', 'ok');
  const w = await next(h);
  for (let i = 1; i < 70; i++) a.frame(new Uint8Array(1024).fill(i));
  a.frame(new Uint8Array(1024).fill(69));
  a.frame(new Uint8Array(1024));
  assert.equal(h.wishes()[0].moved, true, 'the first is forgotten: the owner looks once more');
  h.looked(w.id);
  assert.equal(h.wishes()[0].moved, false);
  a.facts({ keys: KEYS, rest: true });
  await until(() => seen.ended() === 'dropped' && seen.of().facts.rest, 'it listens now');
  await g.wish('a', 'ok');
  await later(20);
  assert.deepEqual(h.wishes(), []);
  await minute(t, seen);
  await until(() => seen.ended() === 'old', 'a wish nobody took ends at the friend\'s too');
  a.facts({ keys: KEYS });
  await until(() => !seen.of().facts.rest, 'back');
  await g.wish('a', 'up');
  await next(h);
  a.facts({ keys: KEYS.slice(1) });
  await until(() => seen.ended() === 'dropped', 'no such button any more');
});

test('who has the link can pass for no other guest and not for the host', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, pressed, k } = await sharing(at, t);
  a.facts({ name: 'Thing', keys: KEYS });
  const petr = await visiting(at, t, k, 'Petr');
  await until(() => petr.seen.state.here && h.guests().length, 'here');
  await petr.g.wish('a', 'ok');
  assert.equal(await yes(h), true);
  // the other one holds the same link: the seal is known to both, a voice is not
  const r = await S.room(k);
  const [eva, first] = [await S.voice(), at.items.find((i) => i.side === 'host')];
  const { me } = (await r.open('host', first.item)).what;
  const say = async (side, what, who) => at.post(first.id, side, { after: null, say: [await r.close(side, what, who)] });
  const press = { do: 'wish', id: petr.id, guest: petr.id, d: 'a', key: 'ok', to: me, n: 1e6, over: petr.seen.of().p, t: t.now(), s: 0, miss: 0, turn: 1 };
  await say('guest', press, eva); // under her own name
  const his = (await opened(k, at.items.find((i) => i.side === 'guest').item))[0];
  await say('guest', press, { ...eva, open: his }); // his public key over her signature
  await later(30);
  assert.deepEqual([h.wishes(), pressed.length], [[], 1], 'she never said that she is here, and he said nothing');
  await say('guest', { ...press, do: 'here' }, eva);
  await say('guest', { ...press, n: 1e6 + 1 }, eva);
  await until(() => h.wishes().length, 'then it is a wish');
  assert.equal(h.wishes()[0].guest, eva.id, 'of her own');
  await say('host', { do: 'is', me: 'x', n: 1, has: ['a'], d: 'a', about: { name: 'Not the thing' } }, eva);
  await later(30);
  assert.equal(petr.seen.of().facts.name, 'Thing', 'nor is anybody else the host');
});

test('nothing a guest can say stops the host or the others', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = await sharing(at, t);
  const petr = await visiting(at, t, k, 'Petr');
  await until(() => petr.seen.state.here && h.guests().length, 'here');
  const r = await S.room(k);
  const [bad, first] = [await S.voice(), at.items.find((i) => i.side === 'host')];
  const { me } = (await r.open('host', first.item)).what;
  const odd = JSON.parse('{"toString":1,"valueOf":1}');
  for (const what of [null, 7, 'text', [], {}, { do: 'here', name: odd }, { do: 'wish', d: odd, to: me, n: odd }, { do: 'wish', d: '__proto__', to: me, n: 1 }, { do: 'wish', key: odd, d: 'a', to: me, n: 2, t: 1 },
    { do: 'wish', key: 'ok', d: 'a', to: me, n: 1.5, t: 1 }, { do: 'wish', key: 'ok', d: 'a', to: me, n: 3, t: 1e12 }, { do: 'wish', key: 'ok', d: 'a', to: me, n: 4, t: 'now' }, { do: 'press', key: 'ok', d: 'a', to: me, n: 5, t: 1 }]) {
    await at.post(first.id, 'guest', { after: null, say: [await r.close('guest', what, bad)] });
  }
  await until(() => h.guests().length === 2, 'it is a guest without a name');
  await later(20);
  assert.deepEqual([h.guests().map((g) => g.name), h.wishes()], [['Petr', ''], []]);
  // a picture nobody showed, and a time long gone: the first is held back, the second is over at once
  const wish = { do: 'wish', key: 'ok', d: 'a', to: me, s: 0, miss: 0, turn: 1 };
  await at.post(first.id, 'guest', { after: null, say: [await r.close('guest', { ...wish, n: 6, t: t.now(), over: { odd } }, bad)] });
  assert.equal(await yes(h), false);
  h.drop(h.wishes()[0].id);
  await at.post(first.id, 'guest', { after: null, say: [await r.close('guest', { ...wish, n: 7, t: t.now() - S.WISH_MS, over: 1 }, bad)] });
  await later(20);
  assert.deepEqual(h.wishes(), []);
  await petr.g.wish('a', 'ok');
  await until(() => h.wishes().length, 'the others are heard as before');
  await at.post(first.id, 'guest', { after: null, say: [await r.close('guest', { do: 'here', name: '\u202eadmin\n\u200b' }, bad)] });
  await until(() => h.guests()[1].name === 'admin', 'a name has nothing that turns or hides text');
});

test('what was said once is not taken twice, and nothing said to an earlier run or without the key', async () => {
  const [at, t] = [place(), clock()];
  const { h, pressed, k, link } = await sharing(at, t);
  const { g, seen, id } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && h.guests().length, 'here');
  await g.wish('a', 'ok');
  const old = at.items.filter((i) => i.side === 'guest').at(-1);
  assert.equal(await yes(h), true);
  await until(() => seen.ended() === 'pressed', 'told');
  await at.post(old.id, 'guest', { after: null, say: [old.item, 'rubbish', '', at.items.find((i) => i.side === 'host').item] });
  // the gate gives the guest something again: it is where it was
  await later(30);
  const states = seen.state;
  await at.post(old.id, 'host', { after: null, say: [at.items.filter((i) => i.side === 'host').at(-1).item] });
  await later(30);
  assert.deepEqual([pressed.length, h.wishes(), seen.state], [1, [], states]);
  await h.close();
  await until(() => !seen.state.here, 'the guest sees that it is over');
  const again = await sharing(at, t, link);
  await until(() => seen.state.here && again.h.guests().length, 'the same link works again');
  await at.post(old.id, 'guest', { after: null, say: [old.item] });
  await later(30);
  assert.deepEqual(again.h.wishes(), [], 'a wish said to the earlier run');
  await g.wish('a', 'ok');
  assert.equal((await next(again.h, 'a new one is taken')).guest, id);
});

test('who leaves is forgotten with their wish; a gate or a host that is away is found again', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = await sharing(at, t);
  const { g, seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && h.guests().length, 'here');
  await g.wish('a', 'ok');
  await next(h);
  g.close();
  await t.pass(S.GONE_MS + 1);
  assert.deepEqual([h.guests(), h.wishes()], [[], []]);
  // the gate gives all he said once more: his name comes back, his wish does not
  const old = at.items.filter((i) => i.side === 'guest');
  await at.post(old[0].id, 'guest', { after: null, say: old.map((i) => i.item) });
  await until(() => h.guests().length, 'an old greeting');
  await later(20);
  assert.deepEqual(h.wishes(), []);
  await t.pass(S.GONE_MS + 1);
  const other = await visiting(at, t, k, 'Eva');
  await until(() => other.seen.state.here, 'another');
  await other.g.wish('a', 'ok');
  const w = await next(h);
  at.down = true;
  await until(() => !other.seen.state.here, 'the gate is away');
  assert.deepEqual([other.seen.state.wish, other.seen.of().facts.keys.length, other.g.wish('a', 'ok')], [null, 3, null], 'what was shown is kept, and nothing may be wished');
  at.down = false;
  await until(() => other.seen.state.here && other.seen.state.wish, 'and back: the wish still stands');
  assert.equal(await h.confirm(w.id), true);
  await until(() => other.seen.ended() === 'pressed', 'told');
});

test('no more guests than the pane can show, and a host that fails to press stays', async () => {
  const [at, t] = [place(), clock()];
  const link = await S.create();
  let tries = 0;
  const h = S.host({ ...link, post: at.post, press: async () => { tries += 1; throw new Error('unplugged'); }, now: t.now, every: t.every, timer: (fn) => setTimeout(fn, 1), ...calm });
  ends.push(h);
  h.unit('a', { keys: KEYS }).frame(new Uint8Array(1024));
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => visiting(at, t, link.key, 'x'.repeat(100) + i)));
  await until(() => h.guests().length === 8, 'eight');
  await later(30);
  assert.deepEqual([h.guests().length, h.guests()[0].name.length], [8, 40]);
  const { id } = h.guests()[0];
  const one = all.find((v) => v.id === id);
  await until(() => one.seen.state.here, 'it knows the run');
  await one.g.wish('a', 'ok');
  assert.deepEqual([await yes(h), tries], [false, 1]);
  await until(() => one.seen.ended() === 'failed', 'told so');
  assert.equal(h.guests().length, 8);
});

test('a key is long and plain, and one of another link opens nothing', async () => {
  const [{ key: k, secret }, { key: other }] = [await S.create(), await S.create()];
  assert.ok(S.good(k) && k !== other && !S.good(k.slice(1)) && !S.good(`${k}x`));
  assert.equal((await S.voice(secret)).id, k, 'the link names the voice of its owner');
  const [a, b, me] = [await S.room(k), await S.room(other), await S.voice(secret)];
  assert.match(a.id, /^[0-9a-f]{32}$/);
  assert.notEqual(a.id, b.id);
  const item = await a.close('host', { do: 'is' }, me);
  assert.deepEqual(await a.open('host', item), { from: k, what: { do: 'is' } });
  assert.deepEqual([await a.open('guest', item), await b.open('host', item)], [null, null]);
});

test('a request to the gate says what it was refused for', async () => {
  const asked = [];
  const post = S.gate('https://gate.example', async (url, how) => { asked.push([url, how.method, JSON.parse(how.body)]); return { ok: asked.length === 1, status: 429, json: async () => ({ at: 1, error: 'too many' }) }; });
  assert.deepEqual(await post('ab', 'host', { say: [] }), { at: 1, error: 'too many' });
  await assert.rejects(post('ab', 'host', { say: [] }), { message: 'too many', status: 429 });
  assert.deepEqual(asked[0], ['https://gate.example/rooms/ab/host', 'POST', { say: [] }]);
});

/** What stands under the seal of a guest's item, as anybody with the link can read it. */
async function opened(k, item) {
  const enc = new TextEncoder();
  const bytes = Uint8Array.from(Buffer.from(item, 'base64url'));
  const base = await crypto.subtle.importKey('raw', enc.encode(k), 'HKDF', false, ['deriveKey']);
  const seal = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('waveglass seal') }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode('guest') }, seal, bytes.slice(12))));
}

/** A small generator of its own: a failure names the seed that brings it back. */
const random = (seed) => { let s = seed; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); }; };

test('property: whatever comes in whatever order, a button is pressed by one word about a wish that was looked at', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const pick = random(seed);
    const desk = S.desk('ask');
    const [shows, met, spent] = [[0, 0], new Map(), new Set()]; // the model beside the code: what each device shows, and what the owner saw with each wish
    for (const d of [0, 1]) desk.show(d, 0);
    for (let at = 0; at < 80; at++) {
      const id = 1 + pick(6);
      const w = desk.all().find((x) => x.id === id);
      const what = pick(6);
      if (what === 0) { const over = pick(4); const now = desk.add({ guest: pick(3), d: pick(2), key: 'k', until: at + pick(30), over }); if (now) met.set(now.id, { good: [over], seen: null }); }
      else if (what === 1) { const [d, p] = [pick(2), pick(4)]; shows[d] = p; desk.show(d, p); for (const x of desk.all()) if (x.d === d && met.get(x.id).seen) met.get(x.id).seen.push(p); }
      else if (what === 2) { desk.stand(id); if (w && !met.get(id).seen) met.get(id).seen = [shows[w.d]]; }
      else if (what === 3) { desk.look(id); if (w) met.get(id).good.push(...met.get(id).seen || []); }
      else if (what === 4) {
        const m = met.get(id);
        const right = !!w && !!m.seen && at < w.until && m.good.includes(shows[w.d]);
        assert.equal(desk.take(id, at) === w && !!w, right, `seed ${seed}`);
        if (right) { assert.ok(!spent.has(id), `seed ${seed}: twice`); spent.add(id); }
      } else if (pick(4) === 0) desk.out((x) => x.id === id);
      const guests = desk.all().map((x) => x.guest);
      assert.equal(new Set(guests).size, guests.length, `seed ${seed}: a guest has two`);
    }
  }
});

test('property: every item is opened as it was sealed, and one changed in any place by nobody', async () => {
  const me = await S.voice();
  const r = await S.room(me.id);
  for (let seed = 1; seed <= 120; seed++) {
    const pick = random(seed);
    const what = { do: 'is', about: Array.from({ length: pick(40) }, () => String.fromCodePoint(32 + pick(5000))).join(''), n: pick(1e9) };
    const item = await r.close('host', what, me);
    assert.deepEqual((await r.open('host', item)).what, what, `seed ${seed}`);
    const i = pick(item.length - 1); // the last character may carry bits that say nothing
    const other = item[i] === 'A' ? 'B' : 'A';
    assert.equal(await r.open('host', item.slice(0, i) + other + item.slice(i + 1)), null, `seed ${seed}, place ${i}`);
  }
});

test('a screen that does not change for minutes does not look like a device that is gone', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k } = await sharing(at, t);
  a.frame(new Uint8Array(1024));
  const { seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && h.guests().length, 'here');
  for (let i = 0; i < 20; i++) { const n = seen.told; await t.pass(S.HERE_MS); await until(() => seen.told > n, 'the host is heard'); assert.ok(seen.state.here, `after ${(i + 1) * S.HERE_MS} ms`); }
  assert.equal(h.guests().length, 1);
});

test('what a device says of itself is held to what a page can show, and a guest may change their name', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k } = await sharing(at, t);
  a.facts({ name: 'N'.repeat(500), about: 7, width: 1e9, height: -1 });
  let name = '';
  const { seen } = await visiting(at, t, k, () => name);
  await until(() => seen.of().facts && seen.of().facts.name && h.guests().length, 'here');
  assert.deepEqual(seen.of().facts, { name: 'N'.repeat(40), about: '', width: 128, height: 64, keys: [], rest: false });
  assert.equal(h.guests()[0].name, '');
  a.facts({ width: 200, height: 1.5 });
  await until(() => seen.of().facts.width === 200, 'a wider one');
  assert.equal(seen.of().facts.height, 64);
  name = 'Eva';
  await t.pass(S.HERE_MS);
  await until(() => h.guests()[0].name === 'Eva', 'the new name');
});
test('a guest is given the buttons of the device, and no other can be wished', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k, pressed } = await sharing(at, t, null, 'a', { keys: [...KEYS, { key: 'menu', label: 'Menu', on: 'Tab', at: 1 }, { key: 'far', label: 'Far', on: 'f', at: 10 }, { key: 'ok', label: 'Twice', on: 't', at: 3 }] });
  const { g, seen, id } = await visiting(at, t, k, 'Petr');
  await until(() => seen.of().facts && h.guests().length, 'here');
  assert.deepEqual(seen.of().facts.keys, [...KEYS, { key: 'menu', label: 'Menu', on: '', at: 1 }], 'Tab leaves the screen: it works no button');
  for (const key of ['far', 'left', 'constructor', '', null]) {
    await g.wish('a', key);
    await later(10);
    assert.deepEqual(h.wishes(), [], `${key}`);
    await t.pass(S.WISH_MS);
    await until(() => seen.state.here && h.guests().length && !seen.state.wish, 'the next one may be asked');
  }
  await g.wish('a', 'menu');
  assert.equal((await next(h)).guest, id);
  assert.equal(await yes(h), true);
  assert.deepEqual(pressed, [['a', 'menu', false]]);
});
test('a host is held to what a page can show, whatever it says', async () => {
  const [at, t] = [place(), clock()];
  const link = await S.create();
  const [r, me] = [await S.room(link.key), await S.voice(link.secret)];
  const { seen, id } = await visiting(at, t, link.key, 'Petr');
  const say = async (what) => at.post(r.id, 'host', { after: null, say: [await r.close('host', what, me)] });
  await say({});
  /** The challenge the guest sent last. */
  const c = async () => { for (const i of at.items.filter((x) => x.side === 'guest').reverse()) { const m = (await r.open('guest', i.item)).what; if (m.c) return m.c; } return null; };
  await until(() => at.items.some((i) => i.side === 'guest'), 'the guest found the room');
  await say({ me: 'x', n: 'one', has: ['a'] });
  await say({ me: 'x', n: 1, has: ['a'], d: 'a', ans: 'all' });
  await later(20);
  assert.notEqual(seen.state.here, true, 'an answer without the challenge is none');
  const ans = [await c()];
  await say({ me: 'x', n: 1, ans, has: ['a', '<b>', 7, ...Array.from({ length: 20 }, (_, i) => `u${i}`)], d: 'a', about: 3, wishes: 'all', ended: [7, [id]], screen: 9 });
  await until(() => seen.state.here, 'it is taken as far as it goes');
  assert.deepEqual([[...seen.state.units.keys()], seen.state.wish, seen.state.ended, seen.frames.length], [['a'], null, null, 0]);
  assert.deepEqual(seen.of().facts.keys, [], 'no word of its buttons is none');
  const long = 'x'.repeat(17);
  await say({ me: 'x', n: 2, has: ['a'], d: 'a', about: { keys: ['ok|<b>|x|1', 'a b|A||2', 'k|\u202eA||3', `k|${long}||3`, 'k| ||3', 'k|A|Tab|3', 'k|A||0', 'k|A||10', 'good|Fine|f|4', 'late|Late||5'].join() } });
  await until(() => seen.of().facts.keys.length, 'some buttons');
  assert.deepEqual(seen.of().facts.keys, [{ key: 'ok', label: '<b>', on: 'x', at: 1 }, { key: 'good', label: 'Fine', on: 'f', at: 4 }], 'plain signs only, which the page writes as text, and nine at most');
  for (const [n, keys] of [['ok|OK||5'], { length: 3 }, 7].entries()) await say({ me: 'x', n: n + 3, has: ['a'], d: 'a', about: { keys } });
  await until(() => !seen.of().facts.keys.length, 'anything else is no button');
  await say({ me: 'x', n: 9, has: 'a' });
  await until(() => !seen.state.here, 'no list is an empty one');
});
test('a guest is told that nobody is there, and one that closed says nothing more', async () => {
  const [at, t] = [place(), clock()];
  const { key } = await S.create();
  const { g, seen } = await visiting(at, t, key, 'Petr');
  await t.pass(S.GONE_MS);
  await until(() => seen.state.here === false, 'nobody');
  // closed while the first question is on the way: one is answered after that, one fails
  const closed = async (answer) => {
    let asked = false;
    let reply;
    const v = await visiting({ post: () => new Promise((yes, no) => { asked = true; reply = () => answer(yes, no); }) }, t, key, 'Eva');
    await until(() => asked, 'the question');
    v.g.close();
    reply();
    return v;
  };
  const deaf = await closed((yes) => yes({ at: 0, heard: [] }));
  const lost = await closed((_, no) => no(new Error('away')));
  g.close();
  await later(10);
  assert.deepEqual([deaf.seen.state.here, lost.seen.state.here], [undefined, undefined]);
});
test('a guest that leaves is off the list, and the others stay', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = await sharing(at, t);
  const [a, b] = [await visiting(at, t, k, 'Petr'), await visiting(at, t, k, 'Eva')];
  await until(() => h.guests().length === 2, 'both');
  a.g.close();
  t.beats.splice(1, 1); // it calls no more
  await later(30); // what he said last has arrived
  for (let i = 0; i < 12 && h.guests().length > 1; i++) { const n = at.items.length; await t.pass(S.HERE_MS); await until(() => at.items.slice(n).some((x) => x.side === 'host'), 'she is heard'); }
  assert.deepEqual([h.guests().map((x) => x.name), h.guests()[0].id], [['Eva'], b.id]);
});
test('a picture and an answer of an earlier run are not believed after the page is loaded again, whoever gives them', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k } = await sharing(at, t);
  a.facts({ name: 'Thing', keys: KEYS });
  a.frame(new Uint8Array(1024).fill(7));
  const first = await visiting(at, t, k, 'Petr');
  await until(() => first.seen.frames.length && h.guests().length, 'here');
  await first.g.wish('a', 'ok');
  await yes(h);
  await until(() => first.seen.ended(), 'told');
  const old = at.items.filter((i) => i.side === 'host');
  await h.close();
  await until(() => !first.seen.state.here, 'revoked');
  const second = await visiting(at, t, k, 'Petr');
  await at.post(old[0].id, 'guest', { after: null, say: [] });
  await later(20);
  await at.post(old[0].id, 'host', { after: null, say: old.map((i) => i.item) }); // the gate gives all of it again
  await later(40);
  assert.deepEqual([second.seen.state.here || false, second.seen.frames.length, first.seen.state.here, second.seen.ended()], [false, 0, false, undefined]);
});
test('a wish the gate kept back is as old as the picture it answers', async () => {
  const [at, t] = [place(), clock()];
  const { h, pressed, k } = await sharing(at, t);
  const { g, seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && seen.of().p && h.guests().length, 'here');
  at.kept = [];
  await g.wish('a', 'ok');
  const { kept } = at;
  at.kept = null;
  t.ms += S.WISH_MS;
  await at.post(kept[0].id, 'guest', { after: null, say: kept.map((x) => x.item) });
  await until(() => seen.ended() === 'old', 'it is over as it comes');
  assert.deepEqual([h.wishes(), pressed], [[], []]);
});
test('who comes when all places are taken is told so, sees nothing, and is let in when one leaves', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k } = await sharing(at, t);
  a.frame(new Uint8Array(1024));
  const eight = await Promise.all(Array.from({ length: 8 }, () => visiting(at, t, k, 'Petr')));
  await until(() => h.guests().length === 8 && eight.every((v) => v.seen.state.here), 'eight');
  const [x, y] = [await visiting(at, t, k, 'Eva'), await visiting(at, t, k, 'Jan')];
  await until(() => x.seen.state.why === 'full' && y.seen.state.why === 'full', 'both are told');
  assert.deepEqual([x.seen.state.here, x.seen.frames.length, h.guests().length], [false, 0, 8]);
  y.g.close();
  eight[0].g.close();
  const beats = t.beats.splice(1, 1); // the first of the eight calls no more
  assert.equal(beats.length, 1);
  for (let i = 0; i < 8 && !x.seen.state.here; i++) { const n = at.items.length; await t.pass(S.HERE_MS); await until(() => at.items.slice(n).some((m) => m.side === 'host'), 'the host answers'); await later(20); }
  assert.deepEqual([x.seen.state.here, x.seen.state.why, x.seen.frames.length > 0], [true, '', true]);
});
test('each side says why it is alone: the gate has nobody, has no place, has no rooms at all, or is not reached', async () => {
  const [at, t] = [place(), clock()];
  const link = await S.create();
  const { seen } = await visiting(at, t, link.key, 'Petr');
  await until(() => seen.state.why === 'nobody', 'nobody is there');
  let status = 429;
  const busy = { post: async () => { throw Object.assign(new Error('no'), { status }); } };
  const { h } = await sharing(busy, t, link);
  assert.equal(h.gate(), 'asking');
  await until(() => h.gate() === 'full', 'full');
  const other = await visiting(busy, t, link.key, 'Eva');
  await until(() => other.seen.state.why === 'full', 'full for a guest too');
  status = 404;
  await until(() => h.gate() === 'none' && other.seen.state.why === 'nobody', 'an older gate knows no rooms: a host is told so, a guest finds nobody');
  status = undefined;
  await until(() => h.gate() === 'away' && other.seen.state.why === 'away', 'not reached');
  const { h: up } = await sharing(at, t, link);
  await until(() => up.gate() === 'up' && seen.state.here, 'reached');
});
test('the name the owner is asked about stays while they are asked, two of one name are told apart, and each has a sign', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = await sharing(at, t);
  let name = 'Petr';
  const [a, b] = [await visiting(at, t, k, () => name), await visiting(at, t, k, 'Eva')];
  await until(() => a.seen.state.here && b.seen.state.here && h.guests().length === 2, 'both');
  const of = (v) => h.guests().find((x) => x.id === v.id);
  assert.deepEqual([of(a).twin, of(b).twin], [false, false]);
  await a.g.wish('a', 'ok');
  const w = await next(h);
  name = ' EVA ';
  await t.pass(S.HERE_MS);
  await later(20);
  assert.equal(of(a).name, 'Petr', 'while the wish stands');
  h.drop(w.id);
  await t.pass(S.HERE_MS);
  await until(() => of(a).name === ' EVA ', 'then it is the new one');
  assert.deepEqual([of(a).twin, of(b).twin], [true, true]);
  assert.match(S.sign(a.id), /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.notEqual(S.sign(a.id), S.sign(b.id));
  assert.equal(S.sign('A'.repeat(43)), '0000-0000');
  assert.equal(S.sign('_'.repeat(8) + 'A'.repeat(35)), 'ZZZZ-ZZZZ');
});

// ---- presses that go to the device at once, where its owner lets them ------------------------------------------
/** A host that lets guests press, and one guest who sees the device. `press` may hold the device up. */
async function letting(press, how = 'press') {
  const [at, t] = [place(), clock()];
  const pressed = [];
  const s = await sharing(at, t, null, 'a', { keys: KEYS }, { how, press: async (d, key, long) => { if (press) await press(key); pressed.push([d, key, long]); } });
  const v = await visiting(at, t, s.k, 'Petr');
  await until(() => v.seen.state.here && v.seen.of().p && s.h.guests().length, 'here');
  return { at, t, ...s, ...v, pressed };
}
const keysOf = (pressed) => pressed.map(([, key]) => key).join(' ');

test('where the owner lets them, a guest presses at once, in order, and the owner sees who it was', async () => {
  const { h, g, seen, id, pressed } = await letting();
  assert.deepEqual([seen.state.may, h.last()], ['press', null]);
  for (const [key, long] of [['up', false], ['up', false], ['ok', true]]) assert.ok(g.wish('a', key, long), 'one does not wait for the other');
  assert.equal(seen.state.sent.key, 'ok');
  await until(() => pressed.length === 3, 'all of them');
  assert.deepEqual(pressed, [['a', 'up', false], ['a', 'up', false], ['a', 'ok', true]]);
  await until(() => seen.ended() === 'pressed', 'told');
  assert.deepEqual([seen.state.ended, seen.state.sent, seen.state.wish, h.wishes()], [{ d: 'a', key: 'ok', how: 'pressed', direct: true }, null, null, []]);
  assert.deepEqual(h.last(), { id, name: 'Petr', d: 'a', key: 'ok', long: true, how: 'pressed' });
});

test('a flood is not worked off: a few wait, one too many is refused, and nothing after it is pressed', async () => {
  let go;
  const { h, g, seen, pressed } = await letting(() => new Promise((r) => { go = r; }));
  for (let i = 0; i < 40; i++) g.wish('a', i % 2 ? 'ok' : 'up');
  await until(() => seen.ended() === 'many', 'told');
  assert.deepEqual([pressed, seen.state.ended.key], [[], 'ok']); // the one being made, four that wait, and the sixth was one too many
  for (let i = 0; i < 5; i++) { await until(() => go, 'the next one is being made'); const next = go; go = null; next(); }
  await until(() => pressed.length === 5, 'those that waited');
  await later(40);
  assert.equal(keysOf(pressed), 'up ok up ok up', 'none of the other thirty-five');
  g.wish('a', 'back');
  await until(() => go, 'heard again');
  go();
  await until(() => pressed.length === 6, 'pressed again once the guest knows');
  assert.deepEqual([pressed.at(-1)[1], h.guests().length], ['back', 1]);
});

test('a press the gate kept back is not pressed, nor what was sent after it; one lost on the way neither', async () => {
  const { at, t, h, g, seen, pressed } = await letting();
  const give = async (some) => { for (const { id, item } of some) await at.post(id, 'guest', { after: null, say: [item] }); };
  at.kept = [];
  await g.wish('a', 'up');
  await g.wish('a', 'ok');
  const kept = at.kept;
  at.kept = null;
  t.ms += S.LATE_MS + 1;
  await give(kept);
  await until(() => seen.ended() === 'late', 'told');
  assert.deepEqual([pressed, seen.state.ended.key], [[], 'up']);
  // the gate drops one: the next was meant for the screen after it
  at.kept = [];
  await g.wish('a', 'up');
  at.kept = null;
  await g.wish('a', 'ok');
  await until(() => seen.ended() === 'lost', 'told');
  assert.deepEqual([pressed, seen.state.ended.key], [[], 'ok']);
  await g.wish('a', 'back');
  await until(() => pressed.length === 1, 'and from there it goes on');
  await give(kept);
  await later(30);
  assert.deepEqual([keysOf(pressed), h.last().key], ['back', 'back'], 'an old item is nothing');
});

test('a press that waited too long behind others is not made, and one that fails takes the ones after it along', async () => {
  let go = null;
  const { t, g, seen, pressed } = await letting((key) => new Promise((done, fail) => { go = () => (key === 'back' ? fail(new Error('unplugged')) : done()); }));
  g.wish('a', 'up'); g.wish('a', 'ok');
  await until(() => go, 'the first is being made');
  await later(20);
  t.ms += S.LATE_MS + 1;
  go(); go = null;
  await until(() => seen.ended() === 'late', 'the second waited too long');
  assert.equal(keysOf(pressed), 'up');
  g.wish('a', 'back'); g.wish('a', 'ok');
  await until(() => go, 'being made');
  await later(20);
  go(); go = null;
  await until(() => seen.ended() === 'failed', 'told');
  await later(30);
  assert.deepEqual([keysOf(pressed), go], ['up', null]);
});

test('the owner stops all presses at once, turns to confirming and back, and none of it presses anything', async () => {
  let go = null;
  const { h, g, seen, pressed } = await letting(() => new Promise((r) => { go = r; }));
  g.wish('a', 'up'); g.wish('a', 'ok'); g.wish('a', 'ok');
  await until(() => go, 'the first is being made');
  await later(20);
  h.choose('none');
  h.choose('none');
  go(); go = null;
  await until(() => seen.state.may === 'none' && seen.ended() === 'stopped', 'told');
  assert.equal(g.wish('a', 'ok'), null, 'the page sends none');
  await later(30);
  assert.deepEqual([keysOf(pressed), go], ['up', null], 'what waited is let go');
  h.choose('ask');
  await until(() => seen.state.may === 'ask', 'told');
  g.wish('a', 'back');
  await next(h);
  h.choose('press');
  await until(() => seen.ended() === 'dropped' && seen.state.may === 'press', 'a wish that waited is not pressed by that');
  await later(30);
  assert.deepEqual([keysOf(pressed), go, h.wishes()], ['up', null, []]);
  g.wish('a', 'ok');
  await until(() => go, 'and the next one is pressed at once');
  go();
  await until(() => pressed.length === 2, 'pressed');
});

test('a press sent while the owner changes the way is held to the new one', async () => {
  const { h, at, g, seen, pressed } = await letting();
  const between = async (way, key) => {
    at.kept = [];
    await g.wish('a', key);
    const all = at.kept;
    at.kept = null;
    h.choose(way);
    for (const { id, item } of all) await at.post(id, 'guest', { after: null, say: [item] });
  };
  await between('ask', 'up');
  assert.deepEqual([(await next(h)).key, pressed], ['up', []], 'it asks');
  await until(() => seen.state.wish, 'and its guest knows');
  h.drop(h.wishes()[0].id);
  await until(() => seen.ended() === 'dropped' && !seen.state.wish, 'dropped');
  await between('press', 'ok'); // sent as a wish, and by now none is needed
  await until(() => pressed.length === 1 && seen.ended() === 'pressed', 'pressed');
  await between('none', 'ok');
  await until(() => seen.ended() === 'stopped', 'told');
  assert.equal(pressed.length, 1);
});

test('presses that find the owner asked by now: the first asks, the others are refused, and nothing is left behind', async () => {
  const { h, at, g, seen, pressed } = await letting();
  at.kept = [];
  await g.wish('a', 'up'); await g.wish('a', 'ok'); await g.wish('a', 'ok');
  const all = at.kept;
  at.kept = null;
  h.choose('ask');
  for (const { id, item } of all) await at.post(id, 'guest', { after: null, say: [item] });
  await until(() => h.wishes().length, 'the first');
  await until(() => seen.state.wish && seen.ended() === 'many', 'the second is one too many');
  assert.deepEqual([h.wishes().map((w) => w.key), seen.state.sent, pressed], [['up'], null, []]);
  h.choose('press');
  await until(() => !seen.state.wish && seen.state.may === 'press', 'the wish is dropped');
  await g.wish('a', 'back');
  await until(() => pressed.length, 'pressed');
  assert.equal(keysOf(pressed), 'back');
});

test('nothing but its owner says how presses go: a guest or the gate claims it in vain', async () => {
  const { at, h, g, seen, k, pressed } = await letting(null, 'ask');
  const r = await S.room(k);
  const [bad, first] = [await S.voice(), at.items.find((i) => i.side === 'host')];
  const { me } = (await r.open('host', first.item)).what;
  const say = async (side, what) => at.post(first.id, side, { after: null, say: [await r.close(side, what, bad)] });
  await say('host', { do: 'is', me, n: 1e6, may: 'press', has: ['a'] });
  await say('guest', { do: 'here' });
  for (const [n, what] of [{ do: 'choose', how: 'press' }, { do: 'press', d: 'a', key: 'ok', may: 'press' }, { do: 'wish', d: 'a', key: 'ok', may: 'press', how: 'press', to: me, t: 1, s: 0, miss: 0, turn: 1, over: 1 }].entries()) await say('guest', { n: 10 + n, ...what });
  await until(() => h.wishes().length, 'the last of them is a wish');
  await later(30);
  assert.deepEqual([seen.state.may, pressed], ['ask', []]);
  g.wish('a', 'ok');
  await until(() => h.wishes().length === 2, 'and so is his');
  assert.equal(S.HOW.length, 3);
});

test('a guest who is lost has nothing pressed for them, and counts on when found again', async () => {
  let go = null;
  const { at, t, h, a, g, seen, pressed } = await letting(() => new Promise((r) => { go = r; }));
  g.wish('a', 'up'); g.wish('a', 'ok');
  await until(() => go, 'the first is being made');
  await later(20);
  at.down = true;
  await until(() => !seen.state.here, 'lost');
  t.ms += S.GONE_MS + 1;
  for (const b of t.beats) b();
  go(); go = null;
  await later(20);
  assert.deepEqual([keysOf(pressed), h.guests()], ['up', []], 'the one being made is whole, and the other is let go');
  assert.equal(h.last().name, 'Petr');
  at.down = false;
  await until(() => seen.state.here && h.guests().length, 'found again');
  g.wish('a', 'back');
  await until(() => go, 'and heard');
  go(); go = null;
  await until(() => pressed.length === 2, 'pressed');
  // the device goes while presses wait for it, and another one stays
  const b = h.unit('b', { keys: KEYS });
  b.frame(new Uint8Array(1024));
  await until(() => seen.of('b').p, 'a second device');
  g.wish('a', 'up'); g.wish('a', 'ok');
  await until(() => go, 'being made');
  await later(20);
  a.end();
  go(); go = null;
  await until(() => !seen.state.units.has('a'), 'it is gone');
  await until(() => { if (!go) g.wish('b', 'ok'); return go; }, 'the other one is pressed as before');
  go();
  await until(() => pressed.at(-1)[0] === 'b', 'pressed');
  assert.ok(!pressed.some(([d, key], i) => d === 'a' && key === 'ok' && i > 1), 'what waited for the first is not');
});

test('a button that is gone, or a device that rests, is no press, and its guest is told', async () => {
  const { a, g, seen, pressed } = await letting();
  a.facts({ keys: KEYS, rest: true });
  g.wish('a', 'ok');
  await until(() => seen.ended() === 'dropped' || seen.ended() === 'lost', 'told');
  a.facts({ keys: KEYS });
  await until(() => !seen.of().facts.rest, 'it is there again');
  await g.wish('a', 'ok');
  await until(() => pressed.length === 1, 'and pressed');
});

test('property: whatever comes in whatever order, each press is made once at most, in order, and none after a missing one', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const pick = random(seed);
    const desk = S.desk('press');
    const [miss, turn] = [[0, 0, 0], [0, 1, 2].map(() => ({ miss: 0, n: 0 }))]; // what each guest counts: some forget to
    const made = [];
    let n = 0;
    for (let at = 0; at < 120; at++) {
      const guest = pick(3);
      const what = pick(12);
      if (what < 6) {
        if (pick(3)) miss[guest] = desk.misses(guest);
        if (miss[guest] !== turn[guest].miss) turn[guest] = { miss: miss[guest], n: 0 };
        turn[guest].n += pick(8) ? 1 : 2; // now and then one is lost
        n += 1;
        const w = { guest, d: 'a', key: 'k', n, at: (at - pick(9)) * 1000, miss: miss[guest], turn: turn[guest].n, until: 1e9, over: 0 };
        const how = desk.how();
        const is = desk.sent(w, at * 1000);
        if (is === 'waits') assert.ok(how === 'press' && w.miss === desk.misses(guest) && w.at >= (at * 1000) - S.LATE_MS, `seed ${seed}`);
        if (how === 'none') assert.ok(is === null || is === 'stopped');
      } else if (what < 10) {
        const x = desk.next(at * 1000);
        if (x && !x.how) { assert.equal(desk.how(), 'press', `seed ${seed}`); made.push(x.w); }
      } else if (what === 10) desk.cut((w) => w.guest === guest, pick(2) ? guest : null);
      else if (pick(3) === 0) { desk.choose(S.HOW[pick(3)]); assert.equal(desk.next(at * 1000), null, `seed ${seed}`); }
    }
    for (const guest of [0, 1, 2]) {
      const his = made.filter((w) => w.guest === guest);
      for (let i = 1; i < his.length; i++) {
        assert.ok(his[i].n > his[i - 1].n, `seed ${seed}: twice or out of order`);
        if (his[i].miss === his[i - 1].miss) assert.equal(his[i].turn, his[i - 1].turn + 1, `seed ${seed}: after a missing one`);
      }
    }
  }
});

test('a guest remembers the last presses alone, and an ending it does not know is none', async () => {
  const { at, g, seen, k, link } = await letting(() => new Promise(() => {}));
  at.kept = [];
  for (let i = 0; i < 300; i++) g.wish('a', i % 2 ? 'ok' : 'up');
  assert.equal(seen.state.sent.key, 'ok');
  // the host itself, of a version to come: it signs with the link's secret
  const r = await S.room(k);
  const first = at.items.find((i) => i.side === 'host');
  const { me } = (await r.open('host', first.item)).what;
  const [who, short] = [await S.voice(link.secret), (await g.id).slice(0, 16)];
  const says = async (n, ended) => at.post(first.id, 'host', { after: null, say: [await r.close('host', { me, n, has: ['a'], d: 'a', about: seen.of().facts, p: 1, t: 1, may: 'press', ended }, who)] });
  await says(1e6, [[short, seen.state.sent.n, 'melted', 1]]);
  await says(1e6 + 1, [[short, 1, 'late', 1]]);
  await until(() => !seen.state.sent, 'refused, though this page no longer knows which it was');
  assert.equal(seen.state.ended, null);
});

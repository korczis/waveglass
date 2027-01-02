// Devices shown on another computer (src/gear/room.js), through a gate made of a few lines here; the
// real one is held to it by native/server/tests/rooms.rs and test/share.cjs. Run: node --test test/room.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/gear/room.js';

const S = globalThis.WaveglassRoom;
// That many turns of this process, never only that much time: on a busy machine the time passes while the other side has
// not had a turn.
const later = async (turns = 0) => { for (let i = 0; i < Math.max(1, turns); i++) await new Promise((r) => { setTimeout(r, Math.min(1, turns)); }); };
const until = async (is, what) => { const end = Date.now() + 20_000; while (Date.now() < end) { if (await is()) return; await later(3); } throw new Error(`never: ${what}`); };

/** The gate: two lists for each room. `down` makes it fail; `fails` a request of a guest, and `slow` what that waits for; `held` is a promise that what the host says waits for; `items` is all that passed, as it saw it. */
function place() {
  const rooms = new Map();
  const at = { down: false, kept: null, items: [], wire: null, post: (...of) => (at.wire || at.gate)(...of), async gate(id, side, { after, say }) {
    if (at.down) throw Object.assign(new Error('away'), { status: 0 });
    if (at.held && side === 'host' && say.length) await at.held;
    const fails = side === 'guest' && at.fails && at.fails(say);
    if (fails && !at.swallows) throw new Error('lost');
    if (!rooms.has(id)) { if (side === 'guest') throw Object.assign(new Error('nobody shares a device here now'), { status: 404 }); rooms.set(id, { host: [], guest: [] }); }
    const r = rooms.get(id);
    if (at.kept && side === 'guest') { at.kept.push(...say.map((item) => ({ id, item }))); say = []; }
    r[side].push(...say);
    at.items.push(...say.map((item) => ({ id, side, item })));
    if (fails) { if (at.slow) await at.slow(); throw new Error('its answer is lost'); }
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
  const [pressed, made_] = [[], []];
  const h = S.host({ ...link, post: at.post, onPress: (p) => made_.push(p), press: async (d, key, long) => { pressed.push([d, key, long]); }, now: t.now, every: t.every, timer: (fn) => setTimeout(fn, 1), ...calm, ...more });
  ends.push(h);
  const a = first && h.unit(first, facts);
  if (a) a.frame(new Uint8Array(1024));
  return { h, pressed, link, k: link.key, a, made: made_ };
}
/** The wish that stands first, shown to the owner. */
const next = async (h, what = 'a wish') => { await until(() => h.wishes().length, what); const [w] = h.wishes(); h.show(w.id); return w; };
/** A minute goes by while both pages are open. */
const minute = async (t, seen) => { for (let i = 0; i <= S.WISH_MS / S.HERE_MS; i++) { const n = seen.told; await t.pass(S.HERE_MS); await until(() => seen.told > n, 'the host is heard'); } };
const yes = async (h) => { const w = await next(h); return h.confirm(w.id); };
async function visiting(at, t, k, name) {
  const seen = { told: 0, frames: [], state: { units: new Map() }, ended: () => (seen.state.ended || {}).how, of: (d = 'a') => seen.state.units.get(d) || {} };
  const g = S.guest({ key: k, post: at.post, name, now: t.now, every: t.every, onFrame: (d, f) => seen.frames.push([d, f]), onState: (s) => { seen.state = s; seen.told += 1; if (seen.on) seen.on(s); }, ...calm });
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
  await until(() => b.seen.ended() === 'dropped' && b.seen.state.ended.key === 'down', 'and its guest is told at once');
  h.drop(99); h.show(99); h.looked(99);
  await a.g.wish('a', 'back');
  await next(h);
  assert.deepEqual([b.seen.state.wish, a.seen.state.wish], [null, { d: 'a', key: 'back', n: a.seen.state.wish.n, until: a.seen.state.wish.until, miss: 0 }]);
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
  await until(() => seen.ended() === 'dropped' && !seen.state.wish, 'told at once');
  assert.deepEqual(h.wishes(), []);
  at.kept = []; // the gate loses this one
  await g.wish('a', 'ok');
  at.kept = null;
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
  const { k: word } = (await r.open('host', at.items.filter((i) => i.side === 'host').at(-1).item)).what;
  const say = async (side, what, who) => at.post(first.id, side, { after: null, say: [await r.close(side, what, who)] });
  const press = { do: 'wish', id: petr.id, guest: petr.id, d: 'a', key: 'ok', to: me, n: 1e6, over: petr.seen.of().p, k: word, s: 0, miss: 0, turn: 1 };
  await say('guest', press, eva); // under her own name
  const his = (await opened(k, at.items.find((i) => i.side === 'guest').item))[0];
  await say('guest', press, { ...eva, open: his }); // his public key over her signature
  await later(30);
  assert.deepEqual([h.wishes(), pressed.length], [[], 1], 'she never said that she is here, and he said nothing');
  await say('guest', { ...press, do: 'here' }, eva);
  await until(() => h.guests().length === 2, 'she is');
  await later(20); // and is shown the picture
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
  // a picture nobody showed, a word nobody gave, and one that waited for ever: none is a wish
  const k_ = (await r.open('host', at.items.filter((i) => i.side === 'host').at(-1).item)).what.k;
  const wish = { do: 'wish', key: 'ok', d: 'a', to: me, s: 0, turn: 1 };
  await at.post(first.id, 'guest', { after: null, say: [await r.close('guest', { ...wish, n: 6, miss: 0, k: k_, over: { odd } }, bad)] });
  await at.post(first.id, 'guest', { after: null, say: [await r.close('guest', { ...wish, n: 7, miss: 1, k: 'made up', over: 1 }, bad), await r.close('guest', { ...wish, n: 8, miss: 1, k: k_, s: S.WISH_MS, over: 1 }, bad)] });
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
  await assert.rejects(post('ab', 'host', { say: [], hold: true }), { message: 'too many', status: 429 });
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
  for (let i = 0; i < 40 && !(x.seen.state.here && x.seen.frames.length); i++) { const n = at.items.length; await t.pass(S.HERE_MS); await until(() => at.items.slice(n).some((m) => m.side === 'host'), 'the host answers'); await later(20); }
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
/** One more press while another is being made, and the host has it in its line: it came under a new name of its guest,
 *  which the host shows. `who` is what the guest's name is read from. */
const lined = async (h, g, who, key) => { who.n = (who.n || 0) + 1; who.name = `Petr, press ${who.n}`; g.wish('a', key); await until(() => h.guests()[0].name === who.name, 'it stands in the line'); };
/** A host that lets guests press, and one guest who sees the device. `press` may hold the device up. */
async function letting(press, how = 'press', name = 'Petr') {
  const [at, t] = [place(), clock()];
  const pressed = [];
  const s = await sharing(at, t, null, 'a', { keys: KEYS }, { how, press: async (d, key, long, still) => { if (press) await press(key, still); pressed.push([d, key, long]); } });
  const v = await visiting(at, t, s.k, name);
  await until(() => v.seen.state.here && v.seen.of().p && s.h.guests().length, 'here');
  return { at, t, ...s, ...v, pressed };
}
const keysOf = (pressed) => pressed.map(([, key]) => key).join(' ');

test('where the owner lets them, a guest presses at once, in order, and the owner sees who it was', async () => {
  const { t, h, g, seen, id, pressed, made } = await letting();
  assert.deepEqual([seen.state.may, made], ['press', []]);
  for (const [key, long] of [['up', false], ['up', false], ['ok', true]]) assert.ok(g.wish('a', key, long), 'one does not wait for the other');
  assert.equal(seen.state.sent.key, 'ok');
  await until(() => pressed.length === 3, 'all of them');
  assert.deepEqual(pressed, [['a', 'up', false], ['a', 'up', false], ['a', 'ok', true]]);
  await until(() => seen.ended() === 'pressed', 'told');
  assert.deepEqual([seen.state.ended, seen.state.sent, seen.state.wish, h.wishes()], [{ d: 'a', key: 'ok', how: 'pressed', direct: true }, null, null, []]);
  assert.deepEqual(made.map((p) => p.key), ['up', 'up', 'ok'], 'each of them, not the last one alone');
  assert.deepEqual(made[2], { id, name: 'Petr', d: 'a', key: 'ok', long: true, how: 'pressed' });
});

test('a flood is not worked off: one too many, and those that wait are let go too; the guest reads which was the first not made', async () => {
  let go;
  const { h, g, seen, pressed } = await letting(() => new Promise((r) => { go = r; }));
  for (let i = 0; i < 6; i++) await g.wish('a', i % 2 ? 'ok' : 'up'); // each reaches the gate before the next is made
  await until(() => seen.ended() === 'many', 'told');
  assert.deepEqual([pressed, seen.state.ended.key], [[], 'ok']); // the one being made, four that waited, and the sixth was one too many: the second is the first not made
  await until(() => go, 'the first is being made');
  go(); go = null;
  await until(() => pressed.length === 1, 'the first');
  await later(40);
  assert.equal(keysOf(pressed), 'up', 'none of the other five');
  assert.deepEqual([seen.ended(), seen.state.refused.how, seen.state.refused.key], ['many', 'many', 'ok'], 'and that the first one was made afterwards hides nothing');
  g.wish('a', 'back');
  await until(() => go, 'heard again');
  go();
  await until(() => pressed.length === 2 && seen.ended() === 'pressed', 'pressed again once the guest knows');
  assert.deepEqual([pressed.at(-1)[1], h.guests().length, seen.state.refused.how], ['back', 1, 'many']);
});

/** Every request in which a guest says something takes `ms`, as on a line of their own; the clock goes with it. */
const slowly = (at, t, ms) => { const post = at.gate; at.wire = async (id, side, body) => { if (side === 'guest' && body.say.length) { t.ms += ms; await later(3); } return post(id, side, body); }; };
test('forty presses at once on a slow line: some are made, the friend reads that it was too fast, and none gets old on its way', async () => {
  const { at, t, g, seen, pressed } = await letting();
  slowly(at, t, 150); // more than the host needs for a press, so its line never fills
  const said = [];
  seen.on = (s) => { if (s.refused) said.push(s.refused.how); };
  for (let i = 0; i < 40; i++) g.wish('a', i < S.WAITING ? 'up' : 'ok');
  assert.deepEqual([seen.state.refused.how, seen.state.refused.key], ['many', 'ok'], 'read at once: the fifth is the first not made');
  const { at: first } = seen.state.refused;
  t.ms += 1000;
  g.wish('a', 'back');
  assert.deepEqual([seen.state.refused.key, seen.state.refused.at - first], ['ok', 1000], 'it says so for as long as they press');
  await until(() => pressed.length === S.WAITING && seen.ended() === 'pressed', 'those before it');
  await later(150);
  assert.deepEqual([keysOf(pressed), [...new Set(said)]], ['up up up up', ['many']]);
  // what is pressed after the first one refused is not made while those before it are still on their way
  for (let i = 0; i <= S.WAITING; i++) g.wish('a', 'up');
  await until(() => pressed.length > S.WAITING, 'there is room for one again');
  g.wish('a', 'ok');
  await until(() => pressed.length === 2 * S.WAITING && seen.ended() === 'pressed', 'those before it');
  await later(50);
  assert.ok(!keysOf(pressed).includes('ok'));
  await g.wish('a', 'back');
  await until(() => pressed.at(-1)[1] === 'back', 'and then it goes on');
});
test('property: whatever went wrong before, in whatever order, a friend can press again', async () => {
  let seed = 7;
  const some = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let order = 0; order < 24; order++) {
    let [calm_, breaks] = [false, false];
    const { at, t, h, g, seen, pressed } = await letting(async () => { if (breaks) { await later(some(8)); throw new Error('unplugged'); } const is = calm_ ? 9 : some(5); if (is < 2) await later(some(8)); if (is === 2) throw new Error('unplugged'); return is !== 3; });
    const done = [];
    for (let i = 0; i < 10; i++) {
      const what = some(8);
      if (what < 4) for (let n = some(9); n >= 0; n--) done.push(g.wish('a', 'up'));
      else if (what === 4) at.fails = (say) => say.length > 0 && some(3) === 0; // some of what is said is lost, or only the gate's word that it came
      else if (what === 5) { at.swallows = some(2) === 0; t.ms += some(S.LATE_MS + 1000); }
      else if (what === 6) h.choose(S.HOW[some(3)]);
      else if (some(2)) await Promise.all(done.splice(0));
      await later(some(6));
    }
    if (order % 2 === 0) { // what seldom comes by itself: a press goes wrong as the owner turns to asking, and a wish is on its way before the friend hears of it
      await Promise.all(done.splice(0));
      at.fails = null;
      h.choose('press');
      await until(() => seen.state.here && seen.state.may === 'press' && !seen.state.wish, `order ${order}: presses go at once`);
      breaks = true;
      g.wish('a', 'up');
      h.choose('ask');
      for (let n = 0; n < 60 && !(seen.state.may === 'ask' && g.wish('a', 'ok')); n++) await later(1);
    }
    [calm_, breaks] = [true, false];
    at.fails = null;
    h.choose('press');
    await until(() => seen.state.here && seen.state.may === 'press', `order ${order}: the friend is there`);
    const made = () => pressed.some(([, key]) => key === 'back');
    // what went wrong is told to the first ones, and then one is made
    for (let tries = 0; tries < 6 && !made(); tries++) {
      let sent = null; // while those before it are on their way it is not taken
      await until(() => { sent = g.wish('a', 'back'); return !!sent; }, `order ${order}: there is room for a press again`);
      await sent;
      await until(() => made() || seen.state.ended, `order ${order}: a press is made or refused`);
    }
    assert.ok(made(), `order ${order}: ${JSON.stringify(seen.state.refused)}`);
    h.close(); g.close();
  }
});
test('a hand that is quick, and no more, is told nothing: six in a second on a line of a tenth of one', async () => {
  const { at, t, g, seen, pressed } = await letting();
  slowly(at, t, 100);
  const sent = [];
  for (let i = 0; i < 6; i++) { sent.push(g.wish('a', 'up')); if (i > 1) await sent[i - 2]; } // up to three are on their way at a time, however slow this computer is
  await until(() => pressed.length === 6, 'all of them');
  assert.equal(seen.state.refused, null);
});
test('presses that wait for a new word of the host are counted too, and when none of them got there it goes on', async () => {
  const { at, t, g, seen, pressed } = await letting();
  let speaks = null;
  at.held = new Promise((r) => { speaks = r; }); // the host says nothing new meanwhile
  await later(60);
  t.ms += S.FRESH_MS + 1;
  at.fails = (say) => say.length > 0;
  for (let i = 0; i < 9; i++) g.wish('a', i < S.WAITING ? 'up' : 'ok');
  assert.deepEqual([seen.state.refused.how, seen.state.refused.key], ['many', 'ok']);
  await until(() => seen.ended() === 'unsent', 'told');
  assert.equal(seen.state.refused.key, 'up', 'the first of all that were not made');
  at.fails = null;
  at.held = null;
  speaks();
  await until(() => !!g.wish('a', 'back'), 'none of them is on its way any more');
  await until(() => keysOf(pressed) === 'back', 'pressed');
});

test('a press the gate kept back is not pressed, nor what was sent after it; one lost on the way neither', async () => {
  const { at, t, g, seen, pressed, made } = await letting();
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
  assert.deepEqual([keysOf(pressed), made.map((p) => p.key)], ['back', ['back']], 'an old item is nothing');
});

test('a press that waited too long behind others is not made, and one that fails takes the ones after it along', async () => {
  let go = null;
  const who = { name: 'Petr' };
  const { t, h, g, seen, pressed } = await letting((key) => new Promise((done, fail) => { go = () => (key === 'back' ? fail(new Error('unplugged')) : done()); }), 'press', () => who.name);
  g.wish('a', 'up'); g.wish('a', 'ok');
  await until(() => go, 'the first is being made');
  await later(20);
  t.ms += S.LATE_MS + 1;
  go(); go = null;
  await until(() => seen.ended() === 'late', 'the second waited too long');
  assert.equal(keysOf(pressed), 'up');
  g.wish('a', 'back');
  await until(() => go, 'being made');
  await lined(h, g, who, 'ok');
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

test('what was sent before the owner changed the way is not made, whatever the way was and is, and its guest is told', async () => {
  const { h, at, g, seen, pressed } = await letting();
  const between = async (way, key) => {
    at.kept = [];
    await g.wish('a', key);
    const all = at.kept;
    at.kept = null;
    h.choose(way);
    for (const { id, item } of all) await at.post(id, 'guest', { after: null, say: [item] });
  };
  const heard = async (way, how) => { await until(() => seen.ended() === how && seen.state.may === way && !seen.state.wish && !seen.state.sent, `${way}: ${how}`); await later(20); };
  await between('ask', 'up');
  await heard('ask', 'changed');
  assert.deepEqual([h.wishes(), pressed], [[], []]);
  await between('press', 'ok'); // sent as a wish: turning the confirming off presses none
  await heard('press', 'changed');
  assert.deepEqual(pressed, []);
  await between('none', 'ok');
  await heard('none', 'stopped');
  h.choose('press');
  await until(() => seen.state.may === 'press', 'they may again');
  // stopped, and let go on before the press arrives
  at.kept = [];
  await g.wish('a', 'up');
  const all = at.kept;
  at.kept = null;
  h.choose('none');
  h.choose('press');
  for (const { id, item } of all) await at.post(id, 'guest', { after: null, say: [item] });
  await heard('press', 'changed');
  assert.deepEqual(pressed, []);
  await g.wish('a', 'back');
  await until(() => pressed.length === 1, 'and the next one is made');
});

test('a wish that comes while one stands is refused, that one stays, and nothing is left behind', async () => {
  const { h, at, g, seen, id, k, pressed } = await letting(null, 'ask');
  await g.wish('a', 'up');
  await until(() => h.wishes().length, 'the first');
  await until(() => seen.state.wish, 'it knows');
  // another page of his own would send one more; a page of ours does not
  const r = await S.room(k);
  const last = (await r.open('host', at.items.filter((i) => i.side === 'host').at(-1).item)).what;
  const bad = await S.voice();
  const say = async (what) => at.post(r.id, 'guest', { after: null, say: [await r.close('guest', what, bad)] });
  await say({ do: 'here', name: 'Jan' });
  await until(() => h.guests().length === 2, 'another');
  await later(20);
  const wish = { do: 'wish', to: last.me, d: 'a', key: 'ok', k: last.k, s: 0, miss: 0, over: last.p };
  await say({ ...wish, n: 5, turn: 1 });
  await until(() => h.wishes().length === 2, 'his wish');
  await say({ ...wish, n: 6, turn: 2 });
  await later(20);
  assert.deepEqual([h.wishes().map((w) => [w.guest === id, w.key]), pressed], [[[true, 'up'], [false, 'ok']], []]);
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
  const last = (await r.open('host', at.items.filter((i) => i.side === 'host').at(-1).item)).what;
  const say = async (side, what) => at.post(first.id, side, { after: null, say: [await r.close(side, what, bad)] });
  await say('host', { do: 'is', me, n: 1e6, may: 'press', has: ['a'] });
  await say('guest', { do: 'here' });
  await until(() => h.guests().length === 2, 'he says that he is here');
  await later(20);
  for (const [n, what] of [{ do: 'choose', how: 'press' }, { do: 'press', d: 'a', key: 'ok', may: 'press' }, { do: 'wish', d: 'a', key: 'ok', may: 'press', how: 'press', to: me, k: last.k, s: 0, miss: 0, turn: 1, over: last.p }].entries()) await say('guest', { n: 10 + n, ...what });
  await until(() => h.wishes().length, 'the last of them is a wish');
  await later(30);
  assert.deepEqual([seen.state.may, pressed], ['ask', []]);
  g.wish('a', 'ok');
  await until(() => h.wishes().length === 2, 'and so is his');
  assert.equal(S.HOW.length, 3);
});

test('a guest who is lost has nothing pressed for them, and counts on when found again', async () => {
  let go = null;
  const who = { name: 'Petr' };
  const { at, t, h, a, g, seen, pressed, made } = await letting(() => new Promise((r) => { go = r; }), 'press', () => who.name);
  g.wish('a', 'up');
  await until(() => go, 'the first is being made');
  await lined(h, g, who, 'ok');
  at.down = true;
  await until(() => !seen.state.here, 'lost');
  t.ms += S.GONE_MS + 1;
  for (const b of t.beats) b();
  go(); go = null;
  await later(20);
  assert.deepEqual([keysOf(pressed), h.guests()], ['up', []], 'the one being made is whole, and the other is let go');
  assert.deepEqual(made.map((p) => p.name), ['Petr'], 'it is told of all the same');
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
  g.wish('a', 'up');
  await until(() => go, 'being made');
  await lined(h, g, who, 'ok');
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
        const w = { guest, d: 'a', key: 'k', n, at: (at - pick(9)) * 1000, miss: miss[guest], turn: turn[guest].n, until: 1e9, over: 0, era: desk.era() - (pick(9) ? 0 : 1) };
        const how = desk.how();
        const is = desk.sent(w, at * 1000);
        if (is === 'waits') assert.ok(how === 'press' && w.miss === desk.misses(guest) && w.at >= (at * 1000) - S.LATE_MS && w.era === desk.era(), `seed ${seed}`);
        if (how === 'none') assert.ok(is === null || is.how === 'stopped');
        if (is && is.how) assert.deepEqual([desk.cut((x) => x.guest === guest), is.w.guest], [[], guest], `seed ${seed}: what waited is let go too`);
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

// ---- what the owner's page judges by what it knows itself ---------------------------------------------------------
/** A page of another make: it says what it likes, under its own voice. */
async function stranger(at, k, h) {
  const r = await S.room(k);
  const who = await S.voice();
  const last = async (is = () => true) => { for (const i of at.items.filter((x) => x.side === 'host').reverse()) { const m = (await r.open('host', i.item)).what; if (is(m)) return m; } return null; };
  let n = 0;
  const say = async (what) => { n += 1; const item = await r.close('guest', { n, name: 'Jan', to: (await last()).me, ...what }, who); await at.post(r.id, 'guest', { after: null, say: [item] }); };
  const all = h.guests().length;
  await say({ do: 'here' });
  await until(() => h.guests().length === all + 1, 'he is in the list');
  await later(20);
  return { say, last, id: who.id };
}
test('a guest cannot make an old press fresh: its age is that of the last word of the host it carries', async () => {
  const { at, t, h, k, pressed, made } = await letting();
  const jan = await stranger(at, k, h);
  const m = await jan.last((x) => x.p);
  const press = { do: 'wish', d: 'a', key: 'ok', over: m.p, k: m.k, miss: 0, turn: 1, s: 0 };
  t.ms += S.LATE_MS + 1; // the gate had it for so long
  await jan.say({ ...press, t: t.now() }); // and he says that it was made just now
  await later(20);
  assert.deepEqual(pressed, []);
  const told = async () => ((await jan.last((x) => x.ended && x.ended.length)) || { ended: [] }).ended.find(([, , how]) => how === 'late');
  await until(() => at.items.at(-1).side === 'host', 'answered');
  assert.equal((await told())[3], 1);
  const fresh = await jan.last();
  await jan.say({ ...press, k: fresh.k, miss: 1 });
  await until(() => pressed.length === 1, 'one with the word of now is pressed');
  await jan.say({ ...press, k: 'guessed', miss: 1, turn: 2 });
  await later(20);
  assert.deepEqual([pressed.length, made.map((p) => p.name)], [1, ['Jan']], 'a word nobody gave is none');
});
test('a guest whose last word is old asks for a new one first, and its press is as old as it waited', async () => {
  const { at, t, h, g, seen, pressed } = await letting();
  t.ms += S.FRESH_MS + 1; // a screen that stands still
  g.wish('a', 'up'); g.wish('a', 'ok');
  assert.equal(seen.state.sent.key, 'ok', 'on its way');
  await until(() => pressed.length === 2 && seen.ended() === 'pressed', 'both, in order');
  assert.equal(keysOf(pressed), 'up ok');
  // the word comes too late for it
  t.ms += S.FRESH_MS + 1;
  at.kept = [];
  await g.wish('a', 'back');
  const kept = at.kept;
  at.kept = null;
  t.ms += S.LATE_MS + 1;
  for (const { id, item } of [...kept, ...kept]) await at.post(id, 'guest', { after: null, say: [item] });
  await until(() => seen.ended() === 'late', 'told');
  assert.equal(pressed.length, 2);
  // its owner stops while it waits for the word
  t.ms += S.FRESH_MS + 1;
  at.kept = [];
  await g.wish('a', 'back');
  h.choose('none');
  at.kept = null;
  await until(() => seen.ended() === 'changed' && seen.state.may === 'none', 'told');
  assert.deepEqual([pressed.length, seen.state.sent], [2, null]);
});
test('a press over a picture its guest was not shown lets go what waits of theirs, and that is the first not made', async () => {
  let go = null;
  const { at, h, k, pressed } = await letting(() => new Promise((r) => { go = r; }));
  const jan = await stranger(at, k, h);
  const m = await jan.last((x) => x.p);
  const press = { do: 'wish', d: 'a', key: 'ok', over: m.p, k: m.k, miss: 0, s: 0 };
  for (const more of [{ turn: 1 }, { turn: 2 }, { turn: 3, over: 99 }]) await jan.say({ ...press, ...more });
  await until(() => go, 'being made');
  let told = null;
  await until(async () => { told = await jan.last((x) => x.ended && x.ended.length); return told; }, 'told');
  const [, n, how] = told.ended[0];
  assert.deepEqual([n, how], [3, 'dropped'], 'the second of the three');
  go(); go = null;
  await later(30);
  assert.deepEqual([pressed.length, go], [1, null]);
});
test('where the press before a refused one fails after it, that is the first not made', async () => {
  let go = null;
  const { at, h, k } = await letting(() => new Promise((_, r) => { go = r; }));
  const jan = await stranger(at, k, h);
  const m = await jan.last((x) => x.p);
  const press = { do: 'wish', d: 'a', key: 'ok', over: m.p, k: m.k, miss: 0, s: 0 };
  await jan.say({ ...press, turn: 1 });
  await until(() => go, 'being made');
  await jan.say({ ...press, turn: 2, over: 99 });
  const how = async (is) => { let told = []; await until(async () => { const x = await jan.last((y) => y.ended && y.ended.length); told = x ? x.ended[0] : []; return told[2] === is; }, is); return told; };
  const [, second] = await how('dropped');
  go(new Error('unplugged'));
  const [, first, is] = await how('failed');
  assert.deepEqual([first < second, is], [true, 'failed']);
});
test('who asks for a new word while one is on its way is given another, one for all of them', async () => {
  const { at, h, k } = await letting();
  const jan = await stranger(at, k, h);
  let go = null;
  at.held = new Promise((r) => { go = r; });
  await jan.say({ do: 'time' });
  await jan.say({ do: 'time' });
  await jan.say({ do: 'time', name: 'Jan again' });
  await until(() => h.guests().some((x) => x.name === 'Jan again'), 'the host has heard all three');
  const before = at.items.length;
  at.held = null;
  go();
  const r = await S.room(k);
  const said = async () => Promise.all(at.items.slice(before).filter((i) => i.side === 'host').map(async (i) => (await r.open('host', i.item)).what.d));
  const answers = async () => (await said()).filter((d) => d === undefined).length; // an answer names no device
  await until(async () => await answers() === 2, 'the one on its way, and one more');
  await later(30);
  assert.equal(await answers(), 2);
});
test('a press the device could not take yet is judged once more right before the button goes down', async () => {
  for (const [what, how] of [['stopped', (s) => s.h.choose('none')], ['changed', (s) => { s.h.choose('none'); s.h.choose('press'); }], ['late', (s) => { s.t.ms += S.LATE_MS + 1; }], ['dropped', (s) => s.a.facts({ keys: KEYS, rest: true })], ['dropped', (s) => s.a.facts({ keys: KEYS.slice(0, 1) })]]) {
    let go = null;
    const down = [];
    const [at, t] = [place(), clock()];
    const s = await sharing(at, t, null, 'a', { keys: KEYS }, { how: 'press', press: async (d, key, long, still) => { await new Promise((r) => { go = r; }); if (!still()) return false; down.push(key); return true; } });
    const { g, seen } = await visiting(at, t, s.k, 'Petr');
    await until(() => seen.state.here && seen.of().p && s.h.guests().length, 'here');
    await g.wish('a', 'ok');
    await until(() => go, 'the device is busy with something of its owner');
    how({ ...s, t });
    go(); go = null;
    await until(() => seen.ended() === what, what);
    assert.deepEqual([down, s.made], [[], []], what);
  }
});
test('a wish its owner has confirmed is judged once more too', async () => {
  for (const [what, how] of [['stopped', (s) => s.h.choose('none')], ['changed', (s) => { s.h.choose('press'); s.h.choose('ask'); }], ['old', (s, w) => { s.t.ms = w.until; }], ['dropped', (s) => s.a.frame(new Uint8Array(1024).fill(9))], ['pressed', () => {}]]) {
    let go = null;
    const down = [];
    const [at, t] = [place(), clock()];
    const s = await sharing(at, t, null, 'a', { keys: KEYS }, { press: async (d, key, long, still) => { await new Promise((r) => { go = r; }); if (!still()) return false; down.push(key); return true; } });
    const { g, seen } = await visiting(at, t, s.k, 'Petr');
    await until(() => seen.state.here && seen.of().p && s.h.guests().length, 'here');
    await g.wish('a', 'ok');
    const w = await next(s.h);
    const said = s.h.confirm(w.id);
    await until(() => go, 'the device is busy');
    how({ ...s, t }, w);
    go();
    assert.equal(await said, what === 'pressed', what);
    await until(() => seen.ended() === what, what);
    assert.equal(down.length, what === 'pressed' ? 1 : 0, what);
  }
});
test('a guest cannot name a picture that is still to come, nor one that others were shown', async () => {
  const [at, t] = [place(), clock()];
  const { h, a, k, pressed } = await sharing(at, t);
  const petr = await visiting(at, t, k, 'Petr');
  await until(() => petr.seen.of().p, 'he is shown the first');
  a.frame(new Uint8Array(1024).fill(1));
  await until(() => petr.seen.of().p === 2, 'and the second');
  const jan = await stranger(at, k, h);
  const m = await jan.last((x) => x.p);
  for (const [i, over] of [m.p + 1, 1, 0, -1, null, '2'].entries()) await jan.say({ do: 'wish', d: 'a', key: 'ok', k: m.k, s: 0, miss: i, turn: 1, over });
  await later(20);
  assert.deepEqual(h.wishes(), []);
  await jan.say({ do: 'wish', d: 'a', key: 'ok', k: m.k, s: 0, miss: 0, turn: 1, over: m.p }); // before he heard of a refusal
  await later(20);
  assert.deepEqual(h.wishes(), []);
  await jan.say({ do: 'wish', d: 'a', key: 'ok', k: m.k, s: 0, miss: 6, turn: 1, over: m.p });
  await until(() => h.wishes().length, 'the one he was shown');
  a.frame(new Uint8Array(1024).fill(2));
  assert.equal(h.wishes()[0].moved, true);
  await jan.say({ do: 'wish', d: 'a', key: 'ok', k: m.k, s: 0, miss: 0, turn: 1, over: 999 });
  await later(20);
  assert.deepEqual([h.wishes().length, pressed], [1, []], 'and no word is lost on what he sent before he heard');
  // one shown long ago, with very many after it, is as good as never shown
  h.drop(h.wishes()[0].id);
  for (let i = 3; i < 70; i++) { const p = petr.seen.of().p; a.frame(new Uint8Array(1024).fill(i)); await until(() => petr.seen.of().p > p, `picture ${i}`); }
  await jan.say({ do: 'wish', d: 'a', key: 'ok', k: (await jan.last()).k, s: 0, miss: 6, turn: 1, over: m.p });
  await later(20);
  assert.deepEqual(h.wishes(), []);
});
test('one device that breaks holds up no other', async () => {
  const [at, t] = [place(), clock()];
  let breaks = true;
  const said = [];
  const { error } = console;
  console.error = (e) => said.push(e.message);
  const s = await sharing(at, t, null, 'a', { keys: KEYS }, { how: 'press', onChange: () => { if (breaks && s_.pressed && s_.pressed.length) { breaks = false; throw new Error('the pane of a device that is gone'); } } });
  s_.pressed = s.pressed;
  const { g, seen } = await visiting(at, t, s.k, 'Petr');
  await until(() => seen.state.here && seen.of().p && s.h.guests().length, 'here');
  g.wish('a', 'up'); g.wish('a', 'ok');
  await until(() => s.pressed.length === 2, 'the next one has its turn');
  console.error = error;
  assert.deepEqual([keysOf(s.pressed), said], ['up ok', ['the pane of a device that is gone']]);
});
const s_ = {};
test('a press that does not reach the gate is said to be not made, and the next one is taken', async () => {
  const { at, t, h, g, seen, pressed } = await letting();
  const without = async (what, does) => { for (let n = -1; n < at.items.length;) { n = at.items.length; await later(60); } let n = 0; // nobody greets now
     at.fails = (say) => say.length > 0 && (n += 1) === 1; at.swallows = what; await does(); await until(() => n > 0, 'it failed'); at.fails = null; };
  await without(false, () => g.wish('a', 'up'));
  await until(() => seen.ended() === 'unsent', 'told');
  assert.deepEqual([seen.state.sent, seen.state.refused.key, pressed], [null, 'up', []]);
  await g.wish('a', 'ok');
  await until(() => pressed.length === 1 && seen.ended() === 'pressed', 'the next one is no press after a lost one');
  // the gate took it, and only its answer was lost
  await without(true, () => g.wish('a', 'back'));
  await until(() => seen.ended() === 'pressed' && seen.state.ended.key === 'back', 'the host says how it was');
  assert.deepEqual([pressed.length, seen.state.refused], [2, null]);
  await g.wish('a', 'back');
  await until(() => pressed.length === 3, 'and the count goes on from there');
  // here the host was quicker than the failure
  at.slow = () => until(() => pressed.length === 4 && !seen.state.sent, 'the host has answered');
  await without(true, () => g.wish('a', 'back'));
  at.slow = null;
  assert.deepEqual([seen.ended(), seen.state.refused], ['pressed', null]);
  await g.wish('a', 'back');
  await until(() => pressed.length === 5, 'and from there too');
  // two on their way, and the first is lost
  await without(false, () => { g.wish('a', 'up'); return g.wish('a', 'ok'); });
  await until(() => seen.ended() === 'lost', 'the second came without the first');
  assert.deepEqual([seen.state.refused.key, seen.state.refused.how, pressed.length], ['up', 'unsent', 5], 'and the first not made is the first');
  // the question for a new word is lost
  t.ms += S.FRESH_MS + 1;
  await without(false, () => { g.wish('a', 'back'); return g.wish('a', 'ok'); });
  await until(() => seen.ended() === 'unsent' && seen.state.ended.key === 'back', 'told of the question');
  await later(20);
  assert.equal(pressed.length, 5);
  // or it is there, and the failure comes after the answer
  t.ms += S.FRESH_MS + 1;
  at.slow = () => until(() => pressed.length === 6, 'the host gave a word, and has the press');
  await without(true, () => g.wish('a', 'up'));
  await until(() => seen.ended() === 'pressed' && pressed.length === 6, 'made');
  at.slow = null;
  h.choose('ask');
  await until(() => seen.state.may === 'ask', 'asks');
  await without(false, () => g.wish('a', 'ok'));
  await until(() => seen.ended() === 'unsent' && !seen.state.wish, 'a wish too');
});
test('the sign is all that stands in brackets: a name has none, and nothing that looks like one', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = await sharing(at, t);
  const names = { 'Eva (ABCD-EFGH)': 'Eva ABCD EFGH', '（ZFJV–PSBD） ❨x❩ [y]': 'ZFJV PSBD x y', 'Jana-Lena': 'Jana Lena', 'Anna-Marie': 'Anna-Marie', 'O’Neil': 'O’Neil', 'ABCD-EFGH-JKMN': 'ABCD EFGH JKMN' };
  let name = 'Petr';
  await visiting(at, t, k, () => name);
  for (const [given, is] of Object.entries(names)) {
    name = given;
    for (const b of t.beats) b();
    await until(() => h.guests().length && h.guests()[0].name === is, `${given} is ${is}`);
  }
});

test('a wish made before its guest heard of a refusal is over when the host has none of theirs, and the buttons are free again', async () => {
  const { at, g, seen, k, link } = await letting(null, 'ask');
  at.kept = []; // what the guest says goes no further
  await g.wish('a', 'up');
  const { n } = seen.state.wish;
  const r = await S.room(k);
  const first = at.items.find((i) => i.side === 'host');
  const { me } = (await r.open('host', first.item)).what;
  const [who, short] = [await S.voice(link.secret), (await g.id).slice(0, 16)];
  const says = async (no, more) => { await at.post(first.id, 'host', { after: null, say: [await r.close('host', { me, n: no, has: ['a', 'b'], d: 'a', about: seen.of().facts, p: no, k: 'word', may: 'ask', ...more }, who)] }); await until(() => seen.of(more.d).p === no, 'this very one is heard'); };
  await says(1e6, { wishes: [] });
  assert.equal(seen.state.wish.n, n, 'it may still be on its way');
  await says(1e6 + 1, { wishes: [[short, n, 'up']], ended: [[short, 1, 'late', 1]] });
  assert.equal(seen.state.wish.n, n, 'one that stands there stays, whatever else was refused');
  await says(1e6 + 2, { d: 'b', wishes: [] });
  assert.equal(seen.state.wish.n, n, 'what is said of another device says nothing of it');
  await says(1e6 + 3, { wishes: [], ended: [[short, 1, 'late', 1]] });
  assert.equal(seen.state.wish.n, n, 'one that stood there is being pressed: its end will be told');
  await says(1e6 + 4, { wishes: [], ended: [[short, n, 'pressed', 1]] });
  assert.deepEqual([seen.state.wish, seen.state.ended.how], [null, 'pressed']);
  await g.wish('a', 'ok');
  await says(1e6 + 5, { wishes: [], ended: [[short, 1, 'late', 2]] });
  assert.equal(seen.state.wish, null, 'one that never stood there is over');
  // the page lost its way, and hears of its wish and of a refusal in one message
  await says(1e6 + 6, { wishes: [[short, n + 9, 'back']], ended: [[short, 1, 'late', 3]] });
  assert.deepEqual([seen.state.wish.key, seen.state.wish.n], ['back', n + 9]);
  await says(1e6 + 7, { wishes: [], ended: [[short, 1, 'late', 3]] });
  assert.equal(seen.state.wish.n, n + 9, 'the host presses it now');
  await says(1e6 + 8, { wishes: [], ended: [[short, n + 9, 'pressed', 3]] });
  assert.equal(seen.state.wish, null);
  assert.ok(g.wish('a', 'ok'), 'another one can be made');
});
test('a guest remembers the last presses alone, and an ending it does not know is none', async () => {
  const { at, g, seen, k, link } = await letting(() => new Promise(() => {}));
  at.kept = [];
  for (let i = 0; i < 300; i++) await g.wish('a', i % 2 ? 'ok' : 'up');
  assert.deepEqual([seen.state.sent.key, at.kept.length >= 300], ['ok', true]);
  // the host itself, of a version to come: it signs with the link's secret
  const r = await S.room(k);
  const first = at.items.find((i) => i.side === 'host');
  const { me } = (await r.open('host', first.item)).what;
  const [who, short] = [await S.voice(link.secret), (await g.id).slice(0, 16)];
  const says = async (n, ended) => at.post(first.id, 'host', { after: null, say: [await r.close('host', { me, n, has: ['a'], d: 'a', about: seen.of().facts, p: 1, k: 'word', may: 'press', ended }, who)] });
  await says(1e6, [[short, seen.state.sent.n, 'melted', 1]]);
  await says(1e6 + 1, [[short, 1, 'late', 1]]);
  await until(() => !seen.state.sent, 'refused, though this page no longer knows which it was');
  assert.deepEqual([seen.state.ended.key, seen.state.ended.how, seen.state.refused.how], ['ok', 'lost', 'lost'], 'the press on its way was made before this page knew, so it is not made either, and that is said');
  await says(1e6 + 2, [[short, 1, 'late', 2]]);
  await until(() => !seen.state.ended, 'none was on its way');
});
test('the time a press gets old by never goes back, and counts the sleep of the computer', () => {
  let [date, run] = [50_000, 7];
  const t = S.steady(() => date, () => run);
  const from = t();
  const pass = (d, r = d) => { date += d; run += r; return t() - from; };
  assert.deepEqual([from, pass(400)], [50_000, 400]);
  assert.equal(pass(-61_000, 60_000), 60_400, 'the clock was set back meanwhile');
  assert.equal(pass(30_000, 0), 90_400, 'it slept, and only the clock went on');
  assert.equal(pass(1000), 91_400);
  assert.ok(Math.abs(S.steady()() - Date.now()) < 5000);
});
test('a device that makes no press of its own accord says so to the guest', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = await sharing(at, t, null, 'a', { keys: KEYS }, { how: 'press', press: async () => false });
  const { g, seen } = await visiting(at, t, k, 'Eva');
  await until(() => seen.state.here && seen.state.may === 'press', 'here');
  await g.wish('a', 'ok');
  await until(() => seen.ended() === 'dropped', 'told');
  assert.equal(h.guests().length > 0, true);
});
test('a wish that stands is dropped as its owner turns confirming off, and stopped as they stop all', async () => {
  for (const [way, is] of [['press', 'dropped'], ['none', 'stopped']]) {
    const { h, g, seen, pressed } = await letting(null, 'ask');
    await g.wish('a', 'ok');
    await until(() => h.wishes().length, 'it stands');
    h.choose(way);
    await until(() => seen.ended() === is && seen.state.may === way, is);
    assert.deepEqual([h.wishes(), pressed], [[], []]);
  }
});
test('a press said to another run of the host is none', async () => {
  const { at, h, k, pressed } = await letting();
  const jan = await stranger(at, k, h);
  const m = await jan.last((x) => x.p);
  const press = { do: 'wish', d: 'a', key: 'ok', over: m.p, k: m.k, miss: 0, turn: 1, s: 0 };
  await jan.say({ ...press, key: 'up', to: 'another' });
  await jan.say(press);
  await until(() => pressed.length, 'the one said to this run is'); // they are taken in order
  assert.deepEqual(pressed.map(([, key]) => key), ['ok']);
});
test('a wish that got old is not raised again by what the host said before, so the next one can be made', async () => {
  const [at, t] = [place(), clock()];
  const { post } = at;
  let hold = null;
  at.post = async (id, side, what) => { if (hold && side === 'host' && what.say.length) await hold; return post(id, side, what); };
  const { h, a, k } = await sharing(at, t);
  const { g, seen } = await visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && seen.frames.length && h.guests().length, 'here');
  await g.wish('a', 'ok');
  await next(h);
  for (let i = 0; i < 3; i++) { const n = seen.told; await t.pass(S.HERE_MS); await until(() => seen.told > n, 'the host is heard'); }
  let go = null;
  hold = new Promise((r) => { go = r; });
  a.frame(new Uint8Array(1024).fill(9)); // said while the wish stands, and slow on its way
  await later(30);
  await t.pass(S.HERE_MS);
  assert.deepEqual([seen.ended(), seen.state.wish], ['old', null]);
  const raised = [];
  const was = at.items.length;
  seen.on = (s) => raised.push(s.wish);
  hold = null;
  go();
  await until(() => at.items.slice(was).some((x) => x.side === 'host') && raised.length > 1, 'what was held back is heard');
  assert.deepEqual(raised.filter(Boolean), []);
  assert.notEqual(g.wish('a', 'ok'), null, 'the next one is taken');
  await next(h);
});
test('a guest whose host has forgotten them reads that nothing is known of the press they made', async () => {
  const { at, t, k, h, pressed } = await letting();
  const { g, seen } = await visiting(at, t, k, 'Petr');
  await until(() => h.guests().some((x) => x.name === 'Petr') && seen.of().p, 'here');
  await g.wish('a', 'up'); // what a guest says goes out one by one, so the greetings before this are out
  await until(() => seen.ended() === 'pressed', 'one is made while they are known');
  let failed = 0;
  at.fails = (say) => { failed += say.length; return say.length > 0; }; // nothing the guest says arrives, and they still hear
  const petr = () => h.guests().some((x) => x.name === 'Petr');
  for (let i = 0; i < 4 || petr(); i++) {
    const [was, { told }] = [failed, seen];
    await t.pass(S.HERE_MS);
    h.unit('b', {});
    // their greeting has failed before the next one: a late one would arrive below, and the press be made
    await until(() => failed > was && seen.told > told, 'greeted in vain, and heard');
  }
  at.fails = null;
  assert.equal(seen.state.here, true, 'they were told nothing of that');
  await g.wish('a', 'ok');
  await later(30);
  assert.deepEqual([pressed.length, seen.state.sent && seen.state.sent.key, !!seen.state.sent.quiet], [1, 'ok', false]);
  const quiet = [];
  seen.on = ({ sent }) => quiet.push([sent && sent.key, !!sent && !!sent.quiet]);
  await t.pass(10_001);
  assert.deepEqual(quiet[0], ['ok', true]); // their greeting arrives now, and may bring another word
});
test('a guest who loses the gate before the word of the host reads it when they are back, or that none came', async () => {
  for (const how of ['press', 'ask']) {
    for (const forgotten of [false, true]) {
      const { at, t, h, g, seen, pressed } = await letting(null, how);
      const { gate } = at;
      let cut = false;
      at.wire = async (id, side, what) => { const lost = () => { if (cut && side === 'guest') throw Object.assign(new Error('away'), { status: 0 }); }; lost(); const is = await gate(id, side, what); lost(); return is; };
      let go;
      if (how === 'press') at.held = new Promise((r) => { go = r; }); // else the guest may hear of the press before they are lost
      await g.wish('a', 'ok');
      cut = true;
      await until(() => !seen.state.here, 'away');
      if (go) { at.held = null; go(); }
      if (how === 'press') await until(() => pressed.length === 1, 'made'); else { await yes(h); assert.equal(pressed.length, 1); }
      if (forgotten) { await t.pass(S.GONE_MS + 1); await until(() => !h.guests().length, 'forgotten'); }
      cut = false;
      await until(() => seen.state.here && seen.of().p, 'back');
      const { sent, ended, wish } = seen.state;
      if (forgotten) assert.deepEqual([sent.key, sent.quiet, ended, wish], ['ok', true, null, null], how);
      else assert.deepEqual([sent, ended.key, ended.how, wish], [null, 'ok', 'pressed', null], how);
      // and the next one goes on
      await g.wish('a', 'up');
      if (how === 'ask') { assert.equal(seen.state.sent, null); await yes(h); }
      await until(() => pressed.length === 2 && seen.ended() === 'pressed', 'the next one');
    }
  }
});
test('a wish that still stands when its guest is back stands for them too', async () => {
  const { at, h, g, seen, pressed } = await letting(null, 'ask');
  const { gate } = at;
  let cut = false;
  at.wire = async (id, side, what) => { if (cut && side === 'guest') throw Object.assign(new Error('away'), { status: 0 }); return gate(id, side, what); };
  await g.wish('a', 'ok');
  await until(() => h.wishes().length === 1, 'it stands');
  cut = true;
  await until(() => !seen.state.here, 'away');
  cut = false;
  await until(() => seen.state.here && seen.state.wish, 'back');
  assert.deepEqual([seen.state.wish.key, seen.state.sent], ['ok', null]);
  await yes(h);
  await until(() => seen.ended() === 'pressed', 'told');
  assert.equal(pressed.length, 1);
});
test('a press turned away while those before it fail is told with the first of them', async () => {
  const { at, g, seen, pressed } = await letting();
  const { gate } = at;
  const fails = [];
  await later(100); // a greeting is through
  at.wire = (id, side, what) => (side === 'guest' && what.say.length ? new Promise((_, no) => { fails.push(() => no(new Error('lost'))); }) : gate(id, side, what));
  for (let i = 0; i <= S.WAITING; i++) g.wish('a', 'up');
  await until(() => fails.length === 1, 'the first is on its way');
  fails[0]();
  await until(() => seen.ended() === 'unsent', 'and gets nowhere');
  assert.equal(seen.state.refused.later, undefined);
  assert.equal(g.wish('a', 'ok'), null);
  assert.deepEqual([seen.state.refused.key, seen.state.refused.how, seen.state.refused.later, pressed], ['up', 'unsent', true, []]);
  at.wire = null;
  for (let i = 1; i < S.WAITING; i++) { fails.at(-1)(); await later(5); }
});
test('a press that did not go out is still told as such after the friend was lost for long', async () => {
  const { at, t, h, g, seen, pressed } = await letting();
  const { gate } = at;
  let cut = true;
  at.wire = async (id, side, what) => { if (cut && side === 'guest') { if (!what.say.length) await until(() => seen.ended() === 'unsent' || !cut, 'told'); throw Object.assign(new Error('away'), { status: 0 }); } return gate(id, side, what); };
  h.unit('b', { keys: KEYS }); // what the friend was waiting for is heard, and the next question is cut
  g.wish('a', 'ok');
  await until(() => !seen.state.here && seen.ended() === 'unsent', 'away');
  t.ms += 12_000;
  cut = false;
  h.unit('c', { keys: KEYS });
  await until(() => seen.state.here, 'back');
  assert.deepEqual([seen.state.ended.key, seen.state.ended.how, pressed], ['ok', 'unsent', []]);
});
test('a wish of which nothing is known stays told so where an earlier press was refused', async () => {
  const { at, t, h, g, seen, pressed } = await letting();
  const { gate } = at;
  let cut = false;
  at.wire = async (id, side, what) => { const lost = () => { if (cut && side === 'guest') throw Object.assign(new Error('away'), { status: 0 }); }; lost(); const is = await gate(id, side, what); lost(); return is; };
  h.choose('none');
  await g.wish('a', 'up');
  await until(() => seen.state.refused, 'one is refused');
  h.choose('ask');
  await until(() => seen.state.may === 'ask', 'each is asked for');
  await g.wish('a', 'ok');
  cut = true;
  await until(() => !seen.state.here, 'away');
  await t.pass(S.GONE_MS + 1);
  await until(() => !h.guests().length, 'forgotten');
  cut = false;
  await until(() => seen.state.here && seen.of().p, 'back');
  const { told } = seen;
  h.unit('b', { keys: KEYS });
  await t.pass(S.HERE_MS);
  await until(() => seen.told > told + 1, 'and hears more');
  assert.deepEqual([seen.state.sent && seen.state.sent.key, seen.state.sent && seen.state.sent.quiet, pressed], ['ok', true, []]);
});

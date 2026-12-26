// A Flipper shown on another computer (src/gear/room.js), through a gate made of a few lines here; the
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
  const at = { down: false, items: [], async post(id, side, { after, say }) {
    if (at.down) throw Object.assign(new Error('away'), { status: 0 });
    if (!rooms.has(id)) { if (side === 'guest') throw Object.assign(new Error('nobody shares a device here now'), { status: 404 }); rooms.set(id, { host: [], guest: [] }); }
    const r = rooms.get(id);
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
const calm = { nap: () => later(1), pause: () => 1 };
function sharing(at, t, k = S.key()) {
  const pressed = [];
  const h = S.host({ key: k, post: at.post, press: async (...how) => { pressed.push(how); }, now: t.now, every: t.every, timer: (fn) => setTimeout(fn, 1), ...calm });
  ends.push(h);
  return { h, pressed, k };
}
function visiting(at, t, k, name) {
  const seen = { frames: [], state: {} };
  const g = S.guest({ key: k, post: at.post, name, now: t.now, every: t.every, onFrame: (f) => seen.frames.push(f), onState: (s) => { seen.state = s; }, ...calm });
  ends.push(g);
  return { g, seen };
}

test('a guest sees the screen and what the device is; the gate sees neither', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = sharing(at, t);
  h.facts({ name: 'Thing', about: 'Testing · battery 87 %' });
  h.frame(Uint8Array.from({ length: 1024 }, (_, i) => i % 251));
  const { seen } = visiting(at, t, k, 'Petr');
  await until(() => seen.frames.length && h.guests().length, 'a frame, and the guest in the list');
  assert.deepEqual([seen.frames[0].length, seen.frames[0][250], seen.state.here, seen.state.facts.about, seen.state.until], [1024, 250, true, 'Testing · battery 87 %', 0]);
  assert.deepEqual(h.guests().map((g) => [g.name, g.asks]), [['Petr', false]]);
  const passed = JSON.stringify(at.items);
  assert.ok(!passed.includes('Petr') && !passed.includes('Testing') && !passed.includes(k));
  assert.ok(at.items.every(({ item }) => item.length <= 4096), 'an item fits the gate');
});

test('a button is pressed for the guest its owner allowed, for so long, and for nobody else', async () => {
  const [at, t] = [place(), clock()];
  const { h, pressed, k } = sharing(at, t);
  const [a, b] = [visiting(at, t, k, 'Petr'), visiting(at, t, k, 'Eva')];
  await until(() => a.seen.state.here && b.seen.state.here && h.guests().length === 2, 'both are here');
  await a.g.press('ok');
  await a.g.ask();
  await until(() => h.guests().find((g) => g.id === a.g.id).asks, 'one asks');
  assert.deepEqual(pressed, [], 'nobody was allowed yet');
  h.allow(a.g.id, 60000);
  await until(() => a.seen.state.until > 0, 'it is told');
  assert.equal(b.seen.state.until, 0);
  await a.g.press('ok', true);
  await until(() => pressed.length === 1, 'the button');
  await t.pass(100);
  await b.g.press('left');
  await a.g.press('reboot');
  await a.g.press('up');
  await until(() => pressed.length === 2, 'the next one');
  await a.g.press('down'); // sooner than a hand can
  await later(20);
  assert.deepEqual(pressed, [['ok', true], ['up', false]]);
  await t.pass(60000);
  await until(() => a.seen.state.until === 0, 'its time is over');
  await a.g.press('ok');
  await later(20);
  assert.equal(pressed.length, 2);
  h.allow(a.g.id, 60000);
  h.stop();
  await a.g.press('ok');
  await later(20);
  assert.equal(pressed.length, 2, 'the owner took the word back');
  h.refuse(a.g.id); h.refuse('nobody'); h.allow('nobody', 1000);
  assert.equal(h.word(), null);
});

test('what was said once is not taken twice, and nothing said to an earlier run or without the key', async () => {
  const [at, t] = [place(), clock()];
  const { h, pressed, k } = sharing(at, t);
  const { g, seen } = visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && h.guests().length, 'here');
  h.allow(g.id, 60000);
  await g.press('ok');
  await until(() => pressed.length === 1, 'the button');
  const old = at.items.filter((i) => i.side === 'guest').at(-1);
  await t.pass(100);
  await at.post(old.id, 'guest', { after: null, say: [old.item, 'rubbish', '', at.items.find((i) => i.side === 'host').item] });
  await later(30);
  assert.equal(pressed.length, 1);
  await h.close();
  await until(() => !seen.state.here, 'the guest sees that it is over');
  const next = sharing(at, t, k);
  await until(() => seen.state.here && next.h.guests().length, 'the same link works again');
  next.h.allow(g.id, 60000);
  await at.post(old.id, 'guest', { after: null, say: [old.item] });
  await later(30);
  assert.equal(next.pressed.length, 0, 'a press said to the earlier run');
  await g.press('ok');
  await until(() => next.pressed.length === 1, 'a new one is taken');
});

test('who leaves is forgotten and loses the word; a gate or a host that is away is found again', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = sharing(at, t);
  const { g, seen } = visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && h.guests().length, 'here');
  h.allow(g.id, 10 * S.GONE_MS);
  await later(30); // what it said last has arrived
  g.close();
  await t.pass(S.GONE_MS + 1);
  assert.deepEqual([h.guests(), h.word()], [[], null]);
  const other = visiting(at, t, k, 'Eva');
  await until(() => other.seen.state.here, 'another');
  at.down = true;
  await until(() => !other.seen.state.here, 'the gate is away');
  at.down = false;
  await until(() => other.seen.state.here, 'and back');
});

test('no more guests than the pane can show, and a host that fails to press stays', async () => {
  const [at, t] = [place(), clock()];
  const k = S.key();
  let tries = 0;
  const h = S.host({ key: k, post: at.post, press: async () => { tries += 1; throw new Error('unplugged'); }, now: t.now, every: t.every, timer: (fn) => setTimeout(fn, 1), ...calm });
  ends.push(h);
  const all = Array.from({ length: 10 }, (_, i) => visiting(at, t, k, 'x'.repeat(100) + i));
  await until(() => h.guests().length === 8, 'eight');
  await later(30);
  assert.deepEqual([h.guests().length, h.guests()[0].name.length], [8, 40]);
  const { id } = h.guests()[0];
  h.allow(id, 1000);
  await all.find((v) => v.g.id === id).g.press('ok');
  await until(() => tries === 1, 'a try');
  assert.equal(h.guests().length, 8);
});

test('a key is long and plain, and one of another link opens nothing', async () => {
  const [k, other] = [S.key(), S.key()];
  assert.ok(S.good(k) && k !== other && !S.good('short') && !S.good(`${k}x`));
  const [a, b] = [await S.room(k), await S.room(other)];
  assert.match(a.id, /^[0-9a-f]{32}$/);
  assert.notEqual(a.id, b.id);
  const item = await a.close('host', { do: 'is' });
  assert.deepEqual(await a.open('host', item), { do: 'is' });
  assert.deepEqual([await a.open('guest', item), await b.open('host', item)], [null, null]);
});

test('a request to the gate says what it was refused for', async () => {
  const asked = [];
  const post = S.gate('https://gate.example', async (url, how) => { asked.push([url, how.method, JSON.parse(how.body)]); return { ok: asked.length === 1, status: 429, json: async () => ({ at: 1, error: 'too many' }) }; });
  assert.deepEqual(await post('ab', 'host', { say: [] }), { at: 1, error: 'too many' });
  await assert.rejects(post('ab', 'host', { say: [] }), { message: 'too many', status: 429 });
  assert.deepEqual(asked[0], ['https://gate.example/rooms/ab/host', 'POST', { say: [] }]);
});

/** A small generator of its own: a failure names the seed that brings it back. */
const random = (seed) => { let s = seed; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); }; };

test('property: whatever comes in whatever order, a button is pressed only inside the word given', () => {
  // the model beside the code: the word as the owner gave it last, and when a button was last pressed
  for (let seed = 1; seed <= 500; seed++) {
    const pick = random(seed);
    let [word, last, at] = [null, -1e9, 0];
    const pressedAt = [];
    for (let i = 0; i < 60; i++) {
      at += pick(200);
      const guest = `g${pick(3)}`;
      const what = pick(6);
      if (what === 0) word = { guest, until: at + pick(3000) };
      else if (what === 1) word = null;
      else if (S.may(word, guest, at, last)) {
        assert.ok(word && word.guest === guest && at < word.until, `seed ${seed}`);
        pressedAt.push(at);
        last = at;
      } else assert.ok(!word || word.guest !== guest || at >= word.until || at - last < S.PRESS_MS, `seed ${seed}: refused without a reason`);
    }
    for (let i = 1; i < pressedAt.length; i++) assert.ok(pressedAt[i] - pressedAt[i - 1] >= S.PRESS_MS, `seed ${seed}`);
  }
});

test('property: every item is opened as it was sealed, and one changed in any place by nobody', async () => {
  const r = await S.room(S.key());
  for (let seed = 1; seed <= 120; seed++) {
    const pick = random(seed);
    const what = { do: 'is', about: Array.from({ length: pick(40) }, () => String.fromCodePoint(32 + pick(5000))).join(''), n: pick(1e9) };
    const item = await r.close('host', what);
    assert.deepEqual(await r.open('host', item), what, `seed ${seed}`);
    const i = pick(item.length - 1); // the last character may carry bits that say nothing
    const other = item[i] === 'A' ? 'B' : 'A';
    assert.equal(await r.open('host', item.slice(0, i) + other + item.slice(i + 1)), null, `seed ${seed}, place ${i}`);
  }
});

test('a screen that does not change for minutes does not look like a device that is gone', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = sharing(at, t);
  h.frame(new Uint8Array(1024));
  const { seen } = visiting(at, t, k, 'Petr');
  await until(() => seen.state.here && h.guests().length, 'here');
  for (let i = 0; i < 20; i++) { const n = at.items.length; await t.pass(S.HERE_MS); await until(() => at.items.slice(n).some((x) => x.side === 'host'), 'the host answers'); assert.ok(seen.state.here, `after ${(i + 1) * S.HERE_MS} ms`); }
  assert.equal(h.guests().length, 1);
});

test('what a device says of itself is held to what a page can show, and a guest may change their name', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = sharing(at, t);
  h.facts({ name: 'N'.repeat(500), about: 7, width: 1e9, height: -1 });
  let name = '';
  const { seen } = visiting(at, t, k, () => name);
  await until(() => seen.state.here && h.guests().length, 'here');
  const { name: n, about, width, height } = seen.state.facts;
  assert.deepEqual([n.length < 500, about, width, height], [true, '7', 128, 64]);
  assert.equal(h.guests()[0].name, '');
  h.facts({ width: 200, height: 1.5 });
  await until(() => seen.state.facts.width === 200, 'a wider one');
  assert.equal(seen.state.facts.height, 64);
  name = 'Eva';
  await t.pass(S.HERE_MS);
  await until(() => h.guests()[0].name === 'Eva', 'the new name');
});
test('a guest is told that nobody is there, and one that closed says nothing more', async () => {
  const [at, t] = [place(), clock()];
  const { g, seen } = visiting(at, t, S.key(), 'Petr');
  await t.pass(S.GONE_MS);
  await until(() => seen.state.here === false, 'nobody');
  // closed while the first question is on the way: one is answered after that, one fails
  const closed = async (answer) => {
    let asked = false;
    let reply;
    const v = visiting({ post: () => new Promise((yes, no) => { asked = true; reply = () => answer(yes, no); }) }, t, S.key(), 'Eva');
    await until(() => asked, 'the question');
    v.g.close();
    reply();
    return v;
  };
  const deaf = await closed((yes) => yes({ at: 0, heard: [] }));
  const lost = await closed((_, no) => no(new Error('away')));
  g.close();
  await later(10);
  assert.deepEqual([deaf.seen.state, lost.seen.state], [{}, {}]);
});
test('a guest that leaves is off the list, and the others stay', async () => {
  const [at, t] = [place(), clock()];
  const { h, k } = sharing(at, t);
  const [a, b] = [visiting(at, t, k, 'Petr'), visiting(at, t, k, 'Eva')];
  await until(() => h.guests().length === 2, 'both');
  h.allow(b.g.id, 1e9);
  a.g.close();
  t.beats.splice(1, 1); // it calls no more
  for (let i = 0; i < 12 && h.guests().length > 1; i++) await t.pass(S.HERE_MS);
  assert.deepEqual([h.guests().map((x) => x.name), h.word().guest], [['Eva'], b.g.id]);
});

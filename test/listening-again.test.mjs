// What becomes of a listener's sound when somebody else retunes the shared radio (src/listening-again.js), and the
// part of src/app.js that carries it out, with a player and a page made up here. And the start of the page whose own
// simulated radio does not load, or hangs while it loads: the radio of a link is called all the same.
// Run: node --test test/listening-again.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/board.js';
import '../src/listening-again.js';
import '../src/sound-delay.js';
import '../src/typed.js';

const { comes, next } = globalThis.WaveglassListeningAgain;
const [HIS, OTHER] = [99.1e6, 97.7e6];
const nothing = { waits: 0, act: '', told: '' };
/** A tuning by somebody else, of a page that waits for nothing and does not play, but for what `more` says. */
const at = (more) => next({ waits: 0, plays: false, own: false, moved: true, was: 0, now: 0, hears: false, ...more });

test('somebody else takes the radio to where nothing is heard: the sound stops, is waited for, and the reason is told', () => {
  assert.deepEqual(at({ plays: true, was: HIS }), { waits: HIS, act: 'stop', told: 'gone' });
  assert.deepEqual(at({ plays: true, was: HIS, now: HIS, moved: false }), { waits: HIS, act: 'stop', told: 'gone' }, 'another receiver, without sound');
  assert.deepEqual(at({ waits: HIS }), { waits: HIS, act: '', told: 'gone' }, 'and to another silent place');
});
test('it begins again at the same frequency, and only where that is something to hear', () => {
  assert.deepEqual(at({ waits: HIS, now: HIS, hears: true }), { waits: HIS, act: 'start', told: '' });
  assert.deepEqual(at({ waits: HIS, now: HIS, hears: true, own: true }), { waits: HIS, act: 'start', told: '' }, 'brought back by the listener');
  assert.deepEqual(at({ waits: HIS, now: HIS }), { waits: HIS, act: '', told: 'gone' });
  assert.deepEqual([comes({ waits: 0, now: 0, hears: true }), comes({ waits: HIS, now: HIS, hears: true })], [false, true]);
});
test('at another frequency nothing begins: the listener is told where the radio is', () => {
  assert.deepEqual(at({ waits: HIS, now: OTHER, hears: true }), { waits: HIS, act: '', told: 'elsewhere' });
});
test('a page that waits for nothing, just loaded or told to stop, never begins by itself', () => {
  for (const now of [0, HIS, OTHER]) for (const hears of [false, true]) for (const own of [false, true]) assert.deepEqual(at({ now, hears, own, was: HIS }), nothing);
});
test('what the listener does themselves is no reason to wait', () => {
  assert.deepEqual(at({ plays: true, own: true, was: HIS }), { waits: 0, act: 'stop', told: '' });
  assert.deepEqual(at({ waits: HIS, own: true }), nothing, 'they took the radio elsewhere');
  assert.deepEqual(at({ waits: HIS, own: true, now: OTHER, hears: true }), nothing);
  assert.deepEqual(at({ waits: HIS, own: true, moved: false }), { waits: HIS, act: '', told: 'gone' }, 'a gain is no other place');
});
test('a player over a retune to another station plays on, and one that never had a station waits for none', () => {
  assert.deepEqual(at({ plays: true, was: HIS, now: OTHER, hears: true }), nothing);
  assert.deepEqual(at({ plays: true }), { waits: 0, act: 'stop', told: '' });
});

// ---- the page --------------------------------------------------------------------------------------
const APP = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const part = (from, to) => { const a = APP.indexOf(from); const b = APP.indexOf(to, a); assert.ok(a > 0 && b > a, `src/app.js has no part from ${from}`); return APP.slice(a, b); };
const SOUND = part('  async function togglePlay()', '  // ---- clips:') + part('  function paintPlay()', '  // ---- where the receiver runs');
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => { setImmediate(r); }); };

/** The page's sound around a radio: `tuned` is what a status brings, `make` how a player comes to be. */
function page({ listen = HIS, make = async () => {}, leave = async () => {} } = {}) {
  const el = {};
  const $ = (id) => (el[id] ??= { textContent: '', classList: { toggle() {} }, setAttribute() {} });
  const seen = { made: 0, stopped: 0, said: '', pressed: [], depths: [] };
  const board = globalThis.WaveglassBoard.create({ storage: { getItem: () => null, setItem() {}, removeItem() {} } });
  const document = { querySelectorAll: () => [] };
  const state = { params: { freq: 98e6, listen, mode: 'wfm' }, player: null, waits: 0, src: { audioSource: () => 'api/audio' }, rxWhere: 'server' };
  const window = { ...globalThis, WaveglassAudio: { async createPlayer(source, said, { pressed, depth }) {
    seen.made += 1;
    seen.pressed.push(pressed);
    seen.depths.push(depth);
    const stats = { engine: 'worklet', running: true, buffered: 0.6 };
    seen.ends = (how) => { Object.assign(stats, { running: false }, how); said(stats); };
    await make(seen);
    return { keep(d) { seen.depths[seen.depths.length - 1] = d; }, stats, async stop() { seen.stopped += 1; await leave(); } };
  } } };
  const none = () => {};
  const hears = (m) => m !== 'spectrum';
  const its = new Function('$', 'state', 'window', 'say', 'heard', 'typed', 'kinds', 'mode', 'nothingToHear', 'silent', 'sounds', 'locked', 'works', 'takeOwn', 'clip', 'profile',
    'applyVolume', 'drawScope', 'paintReceiverCost', 'serverRadio', 'board', 'document', `${SOUND}; return { togglePlay, heedSound, giveUp, startAudio };`)(
    $, state, window, (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), String, globalThis.WaveglassTyped, { draws: (m) => !hears(m), hears }, () => state.params.mode,
    () => !hears(state.params.mode), (s) => { seen.said = s; }, () => { seen.said = ''; }, () => false, () => false, async () => {}, { paint: none, finish: none }, () => ({ short: 'WFM' }), none, none, none, () => true, board, document);
  return { ...its, state, seen, board,
    tuned(to, own = false) {
      const { listen: was, freq } = state.params;
      state.params = { ...state.params, ...to };
      its.heedSound({ own, was, moved: was !== state.params.listen || freq !== state.params.freq });
    },
    shows: () => [$('play-label').textContent, $('btn-play').disabled, $('radio-state').textContent] };
}
const [GONE, BACK] = [{ freq: 105e6, listen: 0 }, { freq: 98e6, listen: HIS }];
const playing = async (how) => { const p = page(how); await p.togglePlay(); assert.ok(p.state.player); return p; };

test('the page stops, says why, offers Stop, and plays again when the station is back', async () => {
  const p = await playing();
  p.tuned(GONE);
  await settle();
  assert.deepEqual([!!p.state.player, p.state.waits, p.shows()], [false, HIS, ['Stop', false, 'waiting']]);
  assert.equal(p.seen.said, 'The sound stopped because somebody else changed this radio: at 105.000 MHz there is nothing to hear now. It begins again when 99.100 MHz can be heard. Stop ends the waiting.');
  p.tuned({ freq: 98e6, listen: OTHER });
  await settle();
  assert.equal(p.state.player, null);
  assert.equal(p.seen.said, 'This radio is at 97.700 MHz now and you listened to 99.100 MHz, so the sound does not begin by itself here. It begins when 99.100 MHz can be heard. Stop ends the waiting.');
  p.tuned(BACK);
  await settle();
  assert.deepEqual([!!p.state.player, p.state.waits, p.seen.said, p.shows()], [true, 0, '', ['Stop', false, 'playing WFM']]);
  assert.deepEqual([p.seen.made, p.seen.stopped, p.seen.pressed], [2, 1, [true, false]]);
});
test('the choice of the delay stands over the radio that goes and comes, and one made meanwhile is the next player\'s', async () => {
  const { auto, short, steady } = globalThis.WaveglassDelays;
  let go = null;
  const p = await playing({ make: (seen) => (seen.made === 3 ? new Promise((r) => { go = r; }) : null) });
  assert.deepEqual(p.seen.depths, [auto]);
  p.board.set('delay', 'short');
  assert.deepEqual(p.seen.depths, [short], 'the one that plays');
  p.tuned(GONE);
  await settle();
  p.tuned(BACK);
  await settle();
  assert.deepEqual(p.seen.depths, [short, short], 'the one that comes back');
  p.tuned(GONE);
  await settle();
  p.tuned(BACK);
  await settle();
  p.board.set('delay', 'steady'); // while its player is made
  go();
  await settle();
  assert.deepEqual([!!p.state.player, p.seen.depths], [true, [short, short, steady]]);
  p.tuned({ freq: 98e6, listen: OTHER });
  await settle();
  assert.deepEqual([p.seen.made, p.seen.depths.at(-1)], [3, steady], 'and another station is heard by the same player');
});
test('a sound whose source ends is over, and the page says so: it never says that it plays and is silent', async () => {
  const ENDED = 'The sound ended: the server closed its stream. Press Listen to hear it again.';
  const p = await playing();
  p.seen.ends(); // the server closed /api/audio, and nothing failed
  await settle();
  assert.deepEqual([p.state.player, p.seen.stopped, p.seen.said, p.shows()], [null, 1, ENDED, ['Listen', false, 'stopped']]);
  await p.togglePlay();
  assert.deepEqual([!!p.state.player, p.seen.said, p.shows()], [true, '', ['Stop', false, 'playing WFM']]);
  p.seen.ends({ error: 'network error' });
  await settle();
  assert.deepEqual([p.state.player, p.seen.said], [null, 'audio stopped: network error']);
  // it ended while the player was still made
  const early = page({ make: async (seen) => { seen.ends(); } });
  await early.togglePlay();
  await settle();
  assert.deepEqual([early.state.player, early.seen.said, early.shows()], [null, ENDED, ['Listen', false, 'stopped']]);
  // the listener's own Stop ends the source too, and is no news
  const own = await playing();
  await own.togglePlay();
  own.seen.ends();
  assert.equal(own.seen.said, '');
});
test('Stop ends the waiting, also while the player is being made, and a receiver of points leaves it in reach', async () => {
  const p = await playing();
  p.tuned({ mode: 'spectrum' });
  await settle();
  assert.deepEqual(p.shows(), ['Stop', false, 'waiting']);
  await p.togglePlay();
  assert.deepEqual([p.state.waits, p.seen.said, p.shows()], [0, '', ['Listen', true, 'stopped']]);
  p.tuned({ mode: 'wfm' });
  await settle();
  assert.equal(p.state.player, null);
  let release = null;
  const slow = await playing({ make: (seen) => (seen.made > 1 ? new Promise((r) => { release = r; }) : null) });
  slow.tuned(GONE);
  await settle();
  slow.tuned(BACK);
  await settle();
  assert.ok(release, 'its player is being made');
  await slow.togglePlay();
  release();
  await settle();
  assert.deepEqual([slow.state.player, slow.seen.made, slow.seen.stopped, slow.shows()], [null, 2, 2, ['Listen', false, 'stopped']]);
});
test('however fast the radio goes and comes, there is one player, and it is where the radio ends', async () => {
  for (const [ends, plays] of [[BACK, true], [GONE, false]]) {
    const p = await playing({ make: () => new Promise((r) => { setTimeout(r, 5); }) });
    for (let i = 0; i < 40; i++) {
      p.tuned(i % 2 ? BACK : GONE);
      if (i % 5 === 0) await new Promise((r) => { setTimeout(r, 3); });
      assert.ok(p.seen.made - p.seen.stopped <= 2, 'one that goes and one that is made, at most');
    }
    p.tuned(ends);
    await new Promise((r) => { setTimeout(r, 60); });
    assert.deepEqual([!!p.state.player, p.seen.made - p.seen.stopped], [plays, Number(plays)]);
    const { made } = p.seen;
    for (let i = 0; i < 20; i++) p.tuned(ends); // the same status again
    await new Promise((r) => { setTimeout(r, 30); });
    assert.equal(p.seen.made, made, 'nothing starts anew');
  }
});
test('the player before is let go of whole before the next one is made', async () => {
  let gone = null;
  const p = await playing({ leave: () => new Promise((r) => { gone = r; }) });
  p.tuned(GONE);
  p.tuned(BACK);
  await settle();
  assert.deepEqual([p.seen.made, p.seen.stopped], [1, 1]);
  gone();
  await settle();
  assert.deepEqual([p.seen.made, p.shows()], [2, ['Stop', false, 'playing WFM']], 'and what the first one says at its end does not stand');
});
test('a browser that wants a press is asked once, and Listen is offered', async () => {
  const p = await playing({ make: async (seen) => { if (seen.made === 2) throw Object.assign(new Error('no'), { needsPress: true }); } });
  p.tuned(GONE);
  await settle();
  p.tuned(BACK);
  await settle();
  assert.deepEqual([p.seen.said, p.state.waits, p.shows()], ['This browser starts sound only after a press. Press Listen.', 0, ['Listen', false, 'stopped']]);
  p.tuned({ ...BACK, gain: 1 });
  await settle();
  assert.equal(p.seen.made, 2, 'not tried again');
  await p.togglePlay();
  assert.ok(p.state.player);
});
test('a player that fails while the radio is gone again says nothing, and the waiting goes on', async () => {
  let fail = null;
  const p = await playing({ make: (seen) => (seen.made === 2 ? new Promise((_, no) => { fail = no; }) : null) });
  p.tuned(GONE);
  await settle();
  p.tuned(BACK);
  await settle();
  p.tuned(GONE);
  fail(new Error('gone'));
  await settle();
  assert.deepEqual([p.state.waits, p.seen.said.slice(0, 17)], [HIS, 'The sound stopped']);
  p.tuned(BACK);
  await settle();
  assert.ok(p.state.player);
});
test('another connection to the same radio while the player is made gets a player of its own', async () => {
  let go = null;
  const p = await playing({ make: (seen) => (seen.made === 2 ? new Promise((r) => { go = r; }) : null) });
  p.tuned(GONE);
  await settle();
  p.tuned(BACK);
  await settle();
  p.state.src = { audioSource: () => 'the new connection' };
  go();
  await settle();
  assert.deepEqual([!!p.state.player, p.seen.made, p.seen.stopped], [true, 3, 2]);
});
test('a press of Listen elsewhere in the page ends the waiting and plays what the radio gives', async () => {
  const p = await playing();
  p.tuned(GONE);
  await settle();
  p.tuned({ freq: 98e6, listen: OTHER });
  await p.startAudio();
  assert.deepEqual([!!p.state.player, p.state.waits, p.seen.said], [true, 0, '']);
});
test('a page that was just loaded, and one whose listener went elsewhere, stay silent', async () => {
  const p = page({ listen: 0 });
  p.tuned(BACK);
  p.tuned(GONE);
  p.tuned(BACK);
  await settle();
  assert.equal(p.seen.made, 0);
  const own = await playing();
  own.tuned(GONE, true);
  await settle();
  assert.deepEqual([own.state.waits, own.seen.said, own.shows()], [0, '', ['Listen', false, 'stopped']]);
  own.tuned(BACK);
  await settle();
  assert.equal(own.state.player, null);
});

// ---- the start of the page -------------------------------------------------------------------------
const START = part('  function unloaded(why)', '  // ---- theme tokens') + part('  async function goHome()', '  function paintRadios()') + part('  const PATIENCE_MS', '  window.WaveglassApp =');
const TAKE = part('  async function take(src', '  // What the page began with');
const FILE = part('  const STILL_MS', '  let interpreter = null;');
/** src/app.js's start with a page made up around it: what is not named here does nothing and answers nothing. */
function starts({ url, demo, link = {}, take = false }) {
  let choice = null; // as src/radios.js: another choice ends the one before
  const choose = () => { choice?.abort(); choice = new AbortController(); return choice.signal; };
  const seen = { said: '', hidden: {}, called: [], took: [], gear: [], begun: 0, timers: [] };
  const state = { params: null, src: null, paused: false };
  const nothing = () => new Proxy(() => {}, { get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : nothing()), apply: () => undefined, set: () => true });
  const env = { state, say: (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), heard: String, demoSource: demo, live: {}, fetch: async () => ({ status: 404, headers: { get: () => 'text/html' } }), AbortSignal, clearTimeout() {},
    silent: (s) => { env.unheard = seen.said = s; }, sounds: () => { env.unheard = seen.said = ''; }, unheard: '', begin: () => { seen.begun += 1; }, ready: null, selectRadio: choose, takeKey: () => 'k',
    readUrl: () => ({ tune: {}, ...url }), $: (id) => ({ classList: { toggle(_, on) { seen.hidden[id] = on; }, add() {}, remove() {} }, addEventListener() {} }),
    refreshStatus: () => state.src.status().catch(() => null), profile: () => ({ presentation: { step: 1 } }), SHIPPED: [], idOf: () => 'home:sim', gear: { get: () => ({}), send: (e) => { seen.gear.push(e.type); } }, gone: (s) => { if (seen.said === s) seen.said = ''; }, sourceVersion: 0,
    connect: () => { state.src.connect(null, (why, over) => seen.gear.push([why, over])); }, openRemote: async (...a) => { seen.called.push(a); }, remotes: { wanted: () => '' },
    take: async (src) => { seen.took.push(src); state.src = src; return !src.unloaded; }, ownViews: async () => {}, initWebmcp: async () => {}, setInterval() {}, setTimeout: (f, ms) => { if (ms === 30) f(); else seen.timers.push([ms, f]); },
    window: { WaveglassDemo: { LIMITS: {} }, WaveglassOffer: { asked: () => link }, addEventListener() {} }, location: { search: '', hash: '' }, performance: { getEntriesByType: () => [] },
    Promise, Object, Error, URLSearchParams, String };
  const its = new Function('env', `with (env) { ${START}; ${take ? TAKE : ''}; return { boot, goHome, take }; }`)(new Proxy(env, { has: (_, k) => k !== 'env' && typeof k === 'string', get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : (o[k] = nothing())) }));
  return { ...its, state, seen, choose, env };
}
const OUT = 'WebAssembly.instantiate(): Out of memory: Cannot allocate Wasm memory for new instance';
const SAID = `The simulated radio of this page did not start: ${OUT}`;
test('a link to a real radio is called though the simulated radio of the page does not load, and the page says what failed', async () => {
  const p = starts({ url: { remote: 'attic' }, demo: async () => { throw new RangeError(OUT); } });
  await p.boot();
  assert.deepEqual(p.seen.called, [['attic', 'k']]);
  assert.deepEqual([p.seen.said, p.seen.begun, p.seen.hidden['demo-banner']], [SAID, 1, true], 'and no banner speaks of a simulation');
  assert.deepEqual(p.seen.gear, ['lost', [SAID, true]]);
  for (const ask of ['status', 'tune', 'plan']) await assert.rejects(p.state.src[ask](), { message: SAID });
  await assert.rejects(p.state.src.audioSource()(), { message: SAID });
});
test('without a link the page begins too, and whoever comes back to its simulated radio has it asked for again', async () => {
  let fails = true;
  const good = { simulated: true, status: async () => ({ limits: {}, params: { mode: 'wfm' } }), connect: () => () => {} };
  const p = starts({ url: {}, demo: async () => { if (fails) throw new Error(OUT); return good; } });
  await p.boot();
  assert.deepEqual([p.seen.called, p.seen.said, p.seen.begun], [[], SAID, 1]);
  await p.goHome();
  assert.deepEqual([p.seen.took.at(-1).unloaded, p.seen.said], [SAID, SAID], 'it fails again');
  fails = false;
  await p.goHome();
  assert.deepEqual([p.seen.took.at(-1) === good, p.state.home === good, p.seen.said], [true, true, '']);
  await p.goHome();
  assert.equal(p.seen.took.length, 5, 'one that is there is asked for once');
});
test('a radio chosen while the page starts wins over the link, and one chosen while the simulated radio is asked for again stays', async () => {
  let fail;
  const p = starts({ url: { remote: 'attic' }, demo: () => new Promise((_, reject) => { fail = () => reject(new Error(OUT)); }) });
  const begins = p.boot();
  await settle();
  p.choose();
  fail();
  await begins;
  assert.deepEqual([p.seen.called, p.seen.begun], [[], 1], 'the link calls nothing, and the page begins for the radio that was chosen');
  p.seen.said = '';
  const back = p.goHome();
  await settle();
  p.choose();
  fail();
  await back;
  assert.deepEqual([p.seen.took.map((s) => s.unloaded), p.seen.said], [[SAID], ''], 'the radio that was left is let go of, and nothing takes the place of the one chosen');
});
test('a page whose simulated radio loads begins as before, with a link and without one', async () => {
  const good = { simulated: true, status: async () => ({ limits: {}, params: { mode: 'wfm' } }), connect: () => () => {} };
  for (const url of [{}, { remote: 'attic' }]) {
    const p = starts({ url, demo: async () => good });
    await p.boot();
    assert.deepEqual([p.state.src === good, p.seen.said, p.seen.begun, p.seen.called.length, p.seen.hidden['demo-banner']], [true, '', 1, url.remote ? 1 : 0, false]);
  }
});
/** The time a link gives this page's own simulated radio is over. */
const late = (p) => { const due = p.seen.timers.filter(([ms]) => ms === 3000); assert.ok(due.length, 'nothing ends the waiting'); for (const [, f] of due) f(); return settle(); };
const STILL = 'The simulated radio of this page was still loading, so the other radio is called without it. "Simulated radio" in the list of radios shows it once it has loaded.';
test('a simulated radio that hangs while it loads holds up neither the link\'s radio nor one chosen by hand, and is there when it has loaded', async () => {
  const good = { simulated: true, status: async () => ({ limits: {}, params: { mode: 'wfm' } }), connect: () => () => {} };
  let load;
  const loading = new Promise((r) => { load = r; });
  const linked = starts({ url: { remote: 'attic' }, demo: () => loading });
  linked.boot();
  await settle();
  assert.deepEqual(linked.seen.called, [], 'it is given a moment');
  await late(linked);
  assert.deepEqual([linked.seen.called, linked.seen.begun, linked.seen.said, linked.seen.hidden['demo-banner']], [[['attic', 'k']], 1, STILL, true]);
  const byHand = starts({ url: {}, demo: () => loading });
  byHand.boot();
  await settle();
  assert.deepEqual([byHand.seen.begun, byHand.seen.timers.filter(([ms]) => ms === 3000)], [0, []], 'who came for the simulated radio waits for it');
  byHand.choose();
  await settle();
  assert.deepEqual([byHand.seen.begun, byHand.state.src.unloaded], [1, STILL]);
  const back = linked.goHome();
  load(good);
  await back;
  assert.deepEqual([linked.state.src === good, linked.state.home === good, linked.seen.said], [true, true, '']);
});
test('one that fails after the link went on is said to have failed, unless the link\'s radio plays by then', async () => {
  for (const plays of [false, true]) {
    let fail;
    const p = starts({ url: { remote: 'attic' }, demo: () => new Promise((_, no) => { fail = no; }), take: true });
    p.boot();
    await settle();
    await late(p);
    assert.equal(p.seen.said, STILL);
    if (plays) await p.take({ remote: 'attic', status: async () => ({ limits: {}, params: { mode: 'wfm' } }), connect: () => () => {} });
    fail(new Error(OUT));
    await settle();
    assert.deepEqual([p.seen.said, p.state.home.unloaded], [plays ? '' : SAID, SAID]);
  }
});
test('modules of one\'s own whose interpreter hangs hold up no link either', async () => {
  const p = starts({ url: { remote: 'attic' }, demo: async () => ({ simulated: true, status: async () => ({ limits: {}, params: {} }), connect() {} }) });
  p.env.ownViews = () => new Promise(() => {});
  p.boot();
  await settle();
  assert.deepEqual(p.seen.called, []);
  await late(p);
  assert.deepEqual(p.seen.called, [['attic', 'k']]);
});
test('what became of the simulated radio is no news once another one answers, and stands as long as none does', async () => {
  for (const demo of [async () => { throw new Error(OUT); }, () => new Promise(() => {})]) {
    const p = starts({ url: { remote: 'attic' }, demo, take: true });
    p.boot();
    await settle();
    if (p.seen.timers.some(([ms]) => ms === 3000) && !p.seen.said) await late(p);
    const { said } = p.seen;
    assert.ok([SAID, STILL].includes(said), said);
    await p.take({ remote: 'cellar', status: async () => { throw new Error('away'); }, connect: () => () => {} });
    assert.equal(p.seen.said, said, 'that one does not answer');
    await p.take({ remote: 'attic', status: async () => ({ limits: {}, params: { mode: 'wfm' } }), connect: () => () => {} });
    assert.equal(p.seen.said, '');
  }
});

// ---- a file of the page ------------------------------------------------------------------------------
test('a file of the page may take as long as it moves; one from which nothing comes is asked for again, and then it is said', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const asked = [];
  const answers = (file, { signal } = {}) => new Promise((done, fail) => {
    signal?.addEventListener('abort', () => fail(signal.reason), { once: true });
    asked.push({ signal, comes: () => { let out; const body = new ReadableStream({ start(c) { out = c; } }); signal?.addEventListener('abort', () => out.error(signal.reason), { once: true }); done(new Response(body)); return out; } });
  });
  const partOf = new Function('fetch', 'say', `${FILE}; return partOf;`)(answers, (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i - 1]));
  const pass = async (ms) => { t.mock.timers.tick(ms); await settle(); };
  // ten minutes for two answers' worth of bytes, one every ten seconds
  const slow = partOf('rhai.wasm');
  const body = asked[0].comes();
  for (let i = 0; i < 60; i++) { await settle(); body.enqueue(Uint8Array.of(i)); await settle(); await pass(10000); }
  body.close();
  assert.deepEqual([...new Uint8Array(await slow)], Array.from({ length: 60 }, (_, i) => i));
  assert.equal(asked.length, 1);
  await pass(60000);
  assert.equal(asked[0].signal.aborted, false, 'and its limit went with it');
  // one that never answers, one that stops in the middle, one that never answers
  const hangs = partOf('profile.wasm').then(() => 'it came', (e) => e.message);
  await settle();
  await pass(15000);
  await pass(300);
  assert.equal(asked.length, 3);
  asked[2].comes().enqueue(Uint8Array.of(1));
  await settle();
  await pass(14999);
  assert.equal(asked[2].signal.aborted, false);
  await pass(1);
  await pass(1500);
  assert.equal(asked.length, 4);
  await pass(15000);
  assert.equal(await hangs, 'a part of this page did not load (profile.wasm: nothing came for 15 s): load the page again');
});

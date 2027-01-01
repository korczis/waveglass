// What becomes of a listener's sound when somebody else retunes the shared radio (src/listening-again.js), and the
// part of src/app.js that carries it out, with a player and a page made up here. And the start of the page whose own
// simulated radio does not load, or hangs while it loads: the radio of a link is called all the same.
// Run: node --test test/listening-again.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/board.js';
import '../src/gear/state.js';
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
function page({ listen = HIS, make = async () => {}, leave = async () => {}, settled = async () => {} } = {}) {
  const el = {};
  const $ = (id) => (el[id] ??= { textContent: '', classList: { toggle() {} }, setAttribute() {} });
  const seen = { made: 0, stopped: 0, silent: [], said: '', pressed: [], depths: [] };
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
    return { keep(d) { seen.depths[seen.depths.length - 1] = d; }, stats, setVolume(v) { seen.silent.push(v); }, async stop() { seen.stopped += 1; await leave(); } };
  } } };
  const none = () => {};
  const hears = (m) => m !== 'spectrum';
  const its = new Function('noRadio', '$', 'state', 'window', 'say', 'heard', 'typed', 'kinds', 'mode', 'nothingToHear', 'silent', 'sounds', 'locked', 'works', 'takeOwn', 'clip', 'profile',
    'applyVolume', 'drawScope', 'paintReceiverCost', 'serverRadio', 'board', 'document', `${SOUND}; return { togglePlay, heedSound, giveUp, startAudio };`)(
    {}, $, state, window, (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), String, globalThis.WaveglassTyped, { draws: (m) => !hears(m), hears }, () => state.params.mode,
    () => !hears(state.params.mode), (s) => { seen.said = s; }, () => { seen.said = ''; }, () => false, () => false, async () => {}, { paint: none, finish: none, settled }, () => ({ short: 'WFM' }), none, none, none, () => true, board, document);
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
test('a recording that still waits keeps the sound, unheard, for five seconds at the most', async () => {
  let given = null; let has;
  const p = await playing({ settled: (ms) => { given = ms; return new Promise((r) => { has = r; }); } });
  p.togglePlay();
  await settle();
  assert.deepEqual([p.seen.silent, given, p.seen.stopped, p.shows()[0]], [[0], 5000, 0, 'Listen']);
  p.togglePlay(); // and the next player waits for it
  await settle();
  assert.equal(p.seen.made, 1);
  has();
  await settle();
  assert.deepEqual([p.seen.stopped, p.seen.made], [1, 2]);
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
const START = [['  // The simulated radio of this page may', '  // ---- theme tokens'], ['  /** The module a link names, if', '  /** What a link to this page'], ['  async function take(src', '  function paintRadios()'], ['  async function startListening()', '  // ---- a shared radio that somebody'],
  ['  /** What a link asks of a radio far away', '  function offerLinked('], ['  async function simulated(tuning)', '  const addresses = '], ['  /** What the page opens by itself once', '  /** The key a link carries'],
  ['  const PATIENCE_MS', '  window.WaveglassApp =']].map(([from, to]) => part(from, to)).join('\n');
const answering = (more) => ({ status: async () => ({ limits: {}, params: { mode: 'wfm', listen: HIS } }), connect: () => () => {}, ...more });
/** src/app.js's start with a page made up around it: what is not named here does nothing and answers nothing.
 *  `last` is what this browser kept, `server` what the page's own server answers (nothing: there is none). */
function starts({ url = {}, last = {}, hash = '', views = async () => {}, server = async () => ({ status: 404, headers: { get: () => 'text/html' } }) } = {}) {
  let choice = null; // as src/radios.js: another choice ends the one before
  const choose = () => { choice?.abort(); choice = new AbortController(); return choice.signal; };
  const gear = globalThis.WaveglassGear.create();
  const met = (id) => gear.send({ type: 'met', id, way: id.split(':')[0], name: id, can: ['spectrum'] });
  const seen = { said: '', hidden: {}, called: [], tuned: [], loads: [], offered: [], shown: [], asked: 0, timers: [], from: [], parts: [], again: 0, shared: 0, on: {} };
  const state = { params: null, src: null, paused: false };
  let wanted = '';
  let ask = null;
  let begin = null;
  const bands = [];
  const nothing = () => new Proxy(() => {}, { get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : nothing()), apply: () => undefined, set: () => true });
  const env = { state, gear, say: (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), heard: String, live: answering(), fetch: async (...a) => { seen.asked += 1; return server(...a); }, AbortSignal, clearTimeout() {},
    demoSource: () => new Promise((load, fail) => { seen.loads.push({ load, fail }); }),
    silent: (s) => { env.unheard = seen.said = s; }, sounds: () => { env.unheard = seen.said = ''; }, notice: (s) => { seen.notice = s; }, unheard: '', ready: new Promise((r) => { begin = r; }), begin: () => begin(), selectRadio: choose, takeKey: () => 'k',
    readUrl: () => ({ tune: {}, bare: !Object.keys(url).length, ...url }), $: (id) => ({ classList: { toggle(_, on) { seen.hidden[id] = on; }, add() {}, remove() {} }, addEventListener() {} }),
    refreshStatus: (known) => (known ? Promise.resolve(known) : state.src.status()).catch(() => null), profile: () => ({ presentation: { step: 1 } }), SHIPPED: [], VIEWS: bands,
    idOf: (src) => (src.remote ? `remote:${src.remote}` : src.address ? `address:${src.address}` : src.simulated ? 'home:sim' : 'home:server'), sourceVersion: 0,
    // the sound of a radio that has none ends as src/app.js says it (playerSaid)
    startAudio: async () => { env.sounds(); if (state.src.unloaded) env.silent(`audio stopped: ${state.src.unloaded}`); },
    writeUrl: () => { seen.again += 1; }, // take() of the radio that is shown already
    shown: (s) => { env.unheard = seen.said = s; }, gone: (s) => { if (seen.said === s) seen.said = ''; }, localStorage: { getItem: () => (last.modules ? '{}' : null) }, partOf: async (file) => { seen.parts.push([file, seen.asked]); },
    connect: () => { seen.from.push(state.src.unloaded ? 'none' : idOf(state.src)); state.src.connect(null, (why, over) => gear.send({ type: over ? 'failed' : 'lost', id: gear.get().current, why })); }, board: { get: (k) => ({ tuning: null, radio: '', ...last })[k], set() {} },
    // the radio of a link is called until it answers, another one is chosen, or it is let go of
    openRemote: async (id) => { seen.called.push(id); const signal = choose(); wanted = id; met(`remote:${id}`); gear.send({ type: 'open', id: `remote:${id}` }); signal.addEventListener('abort', () => { wanted = ''; gear.send({ type: 'closed', id: `remote:${id}` }); }); },
    remotes: { wanted: () => wanted || (state.src && state.src.remote) || '', dropped() { wanted = ''; }, waiting: async () => [] },
    offer: { asks: (its) => { ask = its; }, open: () => ask, of: (id) => (ask && ask.id === id ? ask : null), end: () => { ask = null; } }, askedOf: (id) => { seen.shown.push(ask); return { its: env.offer.of(id) }; }, offerLinked() {},
    tune: async (t) => { seen.tuned.push([state.src.unloaded ? 'none' : idOf(state.src), t]); return !state.src.unloaded; }, ownViews: () => views(bands), initWebmcp: async () => {}, setInterval() {}, setTimeout: (f, ms) => { if (ms === 30) f(); else seen.timers.push([ms, f]); },
    addresses: { page: (x) => x, remote: () => false, choose: async (at) => { p.calls(at); } }, adding: { offer: (at) => seen.offered.push(at) }, initLocal: async () => {},
    window: { WaveglassGear: globalThis.WaveglassGear, WaveglassDemo: { LIMITS: {} }, WaveglassOffer: { asked: (id, { module, tune }, band) => (tune.freq ? { id, module, tune } : band ? { id, band } : null) }, addEventListener(type, fn) { (seen.on[type] ||= []).push(fn); } }, location: { search: '', hash }, openShared: () => { seen.shared += 1; }, performance: { getEntriesByType: () => [] },
    Promise, Object, Error, URLSearchParams, String, Set };
  const { idOf } = env;
  met('home:sim');
  met('home:server');
  const its = new Function('env', `with (env) { ${START}; return { boot, goHome, take, simulated, startListening, sim, noRadio }; }`)(new Proxy(env, { has: (_, k) => k !== 'env' && typeof k === 'string', get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : (o[k] = nothing())) }));
  const good = answering({ simulated: true });
  const p = { ...its, state, seen, env, good, gear, choose,
    calls(at) { const signal = choose(); met(`address:${at}`); gear.send({ type: 'open', id: `address:${at}` }); return signal; },
    phase: () => gear.get().devices.find((d) => d.id === 'home:sim'),
    // what may happen to the page, one word each; 'a & b' at once
    async does(what) {
      await Promise.all(what.split(' & ').map((one) => p.act(...one.split(' '))));
      await settle();
    },
    act(act, at) {
      return { pastes: () => { env.location.hash = at; seen.on.hashchange.forEach((fn) => fn()); }, starts: () => { p.over = p.boot(); }, link: () => { env.openRemote(at); }, plays: () => { p.startListening(); }, expires: () => { for (let i = 0; i < globalThis.WaveglassGear.LIMIT; i++) gear.send({ type: 'tick' }); }, loads: () => seen.loads.at(-1).load(good), fails: () => seen.loads.at(-1).fail(new Error(OUT)), soon: () => { for (const [ms, f] of seen.timers.splice(0)) if (ms === 3000) f(); else seen.timers.push([ms, f]); },
        calls: () => p.calls(at), awaits: () => { gear.send({ type: 'met', id: `room:${at}`, way: 'room', name: at, can: ['screen'] }); gear.send({ type: 'open', id: `room:${at}` }); }, silent: () => gear.send({ type: 'failed', id: `address:${at}`, why: 'no answer' }), leaves: () => { p.goHome(); }, wants: () => { p.simulated(last.tuning || null); },
        answers: () => env.ready.then(() => p.take(answering(at === 'cellar' ? { address: at } : { remote: at }))) }[act]();
    },
    shows: () => (!state.src ? 'nothing' : state.src.unloaded ? 'none' : idOf(state.src)) };
  return p;
}
const OUT = 'WebAssembly.instantiate(): Out of memory: Cannot allocate Wasm memory for new instance';
const FAILED = `The simulated radio of this page did not start: ${OUT}`;
const LOADING = 'The simulated radio of this page is still loading.';
const LOADED = 'The simulated radio of this page has loaded. "Simulated radio" in the list of radios shows it.';
const LINK = { url: { remote: 'attic' } };
const BARE = {};
const KEPT = { last: { radio: 'at:cellar' } };
const [SIM, ATTIC, BARN, CELLAR] = ['home:sim', 'remote:attic', 'remote:barn', 'address:cellar'];

// What happens to a page, in order, and after each: the radio it shows and what it says over the page. Every order in
// which the simulated radio, another one and the reader can come.
const ORDERS = [
  ['it loads at once', BARE, ['starts', 'nothing', ''], ['loads', SIM, '']],
  ['it loads at once, with a link', LINK, ['starts', 'nothing', ''], ['loads', SIM, ''], ['answers attic', ATTIC, '']],
  ['it fails at once, and is asked for again', BARE, ['starts', 'nothing', ''], ['fails', 'none', FAILED], ['wants', 'none', LOADING], ['fails', 'none', FAILED], ['wants', 'none', LOADING], ['loads', SIM, '']],
  ['it fails at once, with a link', LINK, ['starts', 'nothing', ''], ['fails', 'none', FAILED], ['answers attic', ATTIC, ''], ['leaves', 'none', LOADING], ['loads', SIM, '']],
  ['it is late', BARE, ['starts', 'nothing', ''], ['soon', 'nothing', LOADING], ['loads', SIM, '']],
  ['it fails late', BARE, ['starts', 'nothing', ''], ['soon', 'nothing', LOADING], ['fails', 'none', FAILED]],
  ['the link\'s radio is away and it is late', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['loads', 'none', LOADED], ['answers attic', ATTIC, '']],
  ['the link\'s radio is away, it is late, and the link is left', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['loads', 'none', LOADED], ['leaves', SIM, '']],
  ['the link\'s radio is away, it is late, and it is asked for', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['loads', 'none', LOADED], ['wants', SIM, '']],
  ['the link\'s radio is away and it fails late', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['fails', 'none', FAILED], ['answers attic', ATTIC, '']],
  ['the link\'s radio answers first', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['answers attic', ATTIC, ''], ['loads', ATTIC, ''], ['leaves', SIM, '']],
  ['the link\'s radio answers first and it fails', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['answers attic', ATTIC, ''], ['fails', ATTIC, ''], ['leaves', 'none', LOADING], ['loads', SIM, '']],
  ['Disconnect while it hangs', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['answers attic', ATTIC, ''], ['leaves', 'none', LOADING], ['fails', 'none', FAILED]],
  ['one chosen while it loads does not answer', BARE, ['starts', 'nothing', ''], ['calls cellar', 'none', LOADING], ['silent cellar', 'none', LOADING], ['loads', SIM, '']],
  ['one chosen while it loads does not answer, after it has come', BARE, ['starts', 'nothing', ''], ['calls cellar', 'none', LOADING], ['loads', 'none', LOADED], ['silent cellar', SIM, '']],
  ['one chosen while it loads answers', BARE, ['starts', 'nothing', ''], ['calls cellar', 'none', LOADING], ['answers cellar', CELLAR, ''], ['loads', CELLAR, '']],
  ['one chosen while it loads answers after it has come', BARE, ['starts', 'nothing', ''], ['calls cellar', 'none', LOADING], ['loads', 'none', LOADED], ['answers cellar', CELLAR, '']],
  ['it is pressed while it loads', BARE, ['starts', 'nothing', ''], ['wants', 'none', LOADING], ['loads', SIM, '']],
  ['it is pressed while it loads, and another one after it', BARE, ['starts', 'nothing', ''], ['wants', 'none', LOADING], ['calls cellar', 'none', LOADING], ['loads', 'none', LOADED], ['silent cellar', SIM, '']],
  ['another one is chosen over a link', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['calls cellar', 'none', LOADING], ['answers cellar', CELLAR, ''], ['loads', CELLAR, '']],
  ['the last radio is called though it hangs', KEPT, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['answers cellar', CELLAR, ''], ['fails', CELLAR, '']],
  ['the last radio is away and it is late', KEPT, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['silent cellar', 'none', LOADING], ['loads', SIM, '']],
  ['a second link while the first is called, and it is late', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['link barn', 'none', LOADING], ['loads', 'none', LOADED], ['answers barn', BARN, ''], ['leaves', SIM, '']],
  ['it is late, and then a second link while the first is called', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['loads', 'none', LOADED], ['link barn', 'none', LOADED], ['leaves', SIM, '']],
  ['Disconnect twice while it hangs', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['answers attic', ATTIC, ''], ['leaves', 'none', LOADING], ['leaves', 'none', LOADING], ['loads', SIM, '']],
  ['Disconnect twice after it has come', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['loads', 'none', LOADED], ['leaves & leaves', SIM, ''], ['leaves', SIM, '']],
  ['Listen after Disconnect while it hangs', LINK, ['starts', 'nothing', ''], ['soon', 'none', LOADING], ['answers attic', ATTIC, ''], ['leaves', 'none', LOADING], ['plays', 'none', LOADING], ['loads', SIM, ''], ['plays', SIM, '']],
  ['the opening of one chosen while it loads runs out of time', BARE, ['starts', 'nothing', ''], ['calls cellar', 'none', LOADING], ['loads', 'none', LOADED], ['expires', SIM, '']],
  ['a friend\'s device that gives no band is waited for', BARE, ['starts', 'nothing', ''], ['calls cellar', 'none', LOADING], ['awaits handheld', 'none', LOADING], ['silent cellar', 'none', LOADING], ['loads', SIM, '']],
  ['it comes as the time is over', BARE, ['starts', 'nothing', ''], ['loads & soon', SIM, '']],
  ['the time is over as it comes', BARE, ['starts', 'nothing', ''], ['soon & loads', SIM, '']],
  ['it comes as the time of a link is over', LINK, ['starts', 'nothing', ''], ['loads & soon', SIM, ''], ['answers attic', ATTIC, '']],
  ['the time of a link is over as it comes', LINK, ['starts', 'nothing', ''], ['soon & loads', SIM, ''], ['answers attic', ATTIC, '']],
];
for (const [name, how, ...steps] of ORDERS) {
  test(`the start of the page: ${name}`, async () => {
    const p = starts(how);
    const loads = [];
    for (const [i, [what, src, said]] of steps.entries()) {
      await p.does(what);
      assert.deepEqual([p.shows(), p.seen.said], [src, said], `after ${steps.slice(0, i + 1).map((s) => s[0]).join(', ')}`);
      if (p.shows() === 'none') { // it answers every wish with what the page says
        for (const ask of ['status', 'tune', 'plan']) await assert.rejects(p.state.src[ask](), { message: p.sim.said });
        await assert.rejects(p.state.src.audioSource()(), { message: p.sim.said });
        assert.equal(p.seen.hidden['demo-banner'], true, 'and no banner speaks of a simulation');
        if (p.phase().phase === 'failed') assert.equal(p.phase().why, p.sim.said, 'in the list of radios too');
      }
      loads.push(...what.split(' & ').filter((one) => ['fails', 'loads'].includes(one)));
    }
    assert.equal(p.seen.loads.length, loads.length + (loads.length ? 0 : 1), 'it is loaded once at a time');
    assert.deepEqual(p.seen.called, [...(how.url && how.url.remote ? ['attic'] : []), ...steps.filter(([what]) => what === 'link barn').map(() => 'barn')]);
    const from = p.seen.from.filter((id) => id === SIM).length;
    const shown = steps.filter(([, src], i) => src === SIM && (!i || steps[i - 1][1] !== SIM)).length;
    assert.equal(from, shown, 'it is opened once each time it is shown');
  });
}
test('whoever leaves another radio for the simulated one that has come sees that one at once, and nothing in its place', async () => {
  const p = starts(LINK);
  for (const what of ['starts', 'soon', 'loads', 'answers attic', 'leaves']) await p.does(what);
  assert.deepEqual(p.seen.from, ['none', ATTIC, SIM]);
  // the call that ends with it finds the page without a radio, and one of the two that look then shows it
  const called = starts(LINK);
  for (const what of ['starts', 'soon', 'loads', 'leaves']) await called.does(what);
  assert.deepEqual([called.seen.from, called.seen.again], [['none', SIM], 0]);
});
test('a page opened plainly has its simulated radio where it was last, also when that comes late', async () => {
  const tuning = { freq: 105e6, mode: 'wfm', hand: true };
  const want = [[SIM, { freq: 105e6, mode: 'wfm' }]];
  for (const steps of [['starts', 'loads'], ['starts', 'soon', 'loads'], ['starts', 'calls cellar', 'silent cellar', 'loads']]) {
    const p = starts({ last: { tuning } });
    for (const what of steps) await p.does(what);
    assert.deepEqual([p.seen.tuned, p.state.hand], [want, true], steps.join());
  }
});
test('a link pasted into the page is opened at once, and once, though the page still waits for its radio', async () => {
  // a friend's device: the simulated radio hangs, and is the page's as it comes
  const p = starts();
  await p.does('starts');
  assert.deepEqual([p.seen.shared, p.shows()], [1, 'nothing']);
  await p.does('pastes #shared=k');
  assert.deepEqual([p.seen.shared, p.shows()], [2, 'nothing']);
  for (const what of ['soon', 'loads']) await p.does(what);
  assert.deepEqual([p.seen.shared, p.seen.called, p.shows()], [2, [], SIM]);
  // the key of the radio the link names: it is called with it, and not once more as the page has started
  const far = starts(LINK);
  for (const what of ['starts', 'pastes #key=k']) await far.does(what);
  assert.deepEqual(far.seen.called, ['attic']);
  for (const what of ['soon', 'loads', 'answers attic']) await far.does(what);
  assert.deepEqual([far.seen.called, far.seen.shared, far.shows()], [['attic'], 1, ATTIC]);
});
test('the radio of a #radio= link is offered though the simulated one hangs, and once', async () => {
  const p = starts({ hash: '#radio=http://192.0.2.7:8787' });
  await p.does('starts');
  assert.deepEqual(p.seen.offered, []);
  await p.does('soon');
  assert.deepEqual(p.seen.offered, ['http://192.0.2.7:8787']);
  await p.does('loads');
  assert.equal(p.seen.offered.length, 1);
});
test('a link waits for the server and the simulated radio at once, not for one after the other', async () => {
  let gives;
  const p = starts({ ...LINK, server: () => new Promise((_, no) => { gives = no; }) });
  await p.does('starts');
  assert.equal(p.seen.loads.length, 0);
  await p.does('soon');
  assert.equal(p.seen.loads.length, 1, 'it loads while the server is silent');
  gives(Object.assign(new Error('late'), { name: 'TimeoutError' }));
  await settle();
  assert.deepEqual([p.seen.called, p.shows(), p.seen.loads.length], [['attic'], 'none', 1]);
  // a server that answers in time has nothing loaded beside it
  const own = starts({ ...LINK, server: async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => ({ limits: {}, params: { mode: 'wfm' } }) }) });
  await own.does('starts');
  await own.does('soon');
  assert.deepEqual([own.shows(), own.seen.loads.length, own.seen.called], ['home:server', 0, ['attic']]);
  // there the simulated radio is asked for by hand, and the server's plays until it has come
  await own.does('calls cellar');
  await own.does('wants');
  assert.deepEqual([own.shows(), own.seen.said], ['home:server', LOADING]);
  await own.does('fails');
  assert.deepEqual([own.shows(), own.seen.said], ['home:server', FAILED]);
  await own.does('wants');
  await own.does('loads');
  assert.deepEqual([own.shows(), own.seen.said, own.state.home === own.env.live], [SIM, '', true]);
});
test('a link that names a module of one\'s own goes on without it, and is asked anew when it is there', async () => {
  const mine = { id: 'own-mine', label: 'Mine' };
  for (const [tune, first] of [[{}, null], [{ freq: 300e6 }, { id: 'attic', module: 'own-mine', tune: { freq: 300e6 } }]]) {
    for (const there of [true, false]) {
      let read;
      const p = starts({ url: { remote: 'attic', module: 'own-mine', tune }, views: (all) => new Promise((r) => { read = () => { if (there) all.push(mine); r(); }; }) });
      await p.does('starts');
      await p.does('loads');
      assert.deepEqual(p.seen.called, [], 'it is given a moment');
      await p.does('soon');
      assert.deepEqual([p.seen.called, p.env.offer.open(), p.seen.notice], [['attic'], first, undefined], 'nobody is told that it is missing');
      if (!there) await p.does('answers attic');
      read();
      await settle();
      const asks = tune.freq ? first : there ? { id: 'attic', band: mine } : null;
      assert.deepEqual(p.env.offer.open(), asks);
      assert.equal(p.seen.notice, there ? undefined : 'This page has no module own-mine: the frequency chooses the view.');
      assert.deepEqual(p.seen.shown, asks && !there ? [asks] : [], 'said again where the radio plays');
    }
  }
});
test('modules of one\'s own that hang hold up no page, but for a link to one the page does not know, and that is said', async () => {
  const OWN = 'Your own modules are still loading, and the link names a module that may be one of them.';
  const tune = { freq: 98e6 };
  for (const [url, begins] of [[{}, true], [{ tune }, true], [{ tune, module: 'known' }, true], [{ tune, module: 'own-mine' }, false]]) {
    let read;
    const p = starts({ url, views: (all) => { all.push({ id: 'known' }); return new Promise((r) => { read = () => { all.push({ id: 'own-mine' }); r(); }; }); } });
    let over = false;
    await p.does('starts');
    await p.does('loads');
    p.over.then(() => { over = true; });
    assert.equal(over, false);
    await p.does('soon');
    assert.deepEqual([over, p.seen.said, p.seen.timers.some(([ms]) => ms === 3000)], [begins, begins ? '' : OWN, false], JSON.stringify(url));
    read();
    await settle();
    assert.deepEqual([over, p.seen.said, p.seen.notice], [true, '', undefined]);
  }
  // another radio chosen meanwhile needs none of them
  const p = starts({ url: { tune, module: 'own-mine' }, views: () => new Promise(() => {}) });
  for (const what of ['starts', 'loads', 'soon']) await p.does(what);
  assert.equal(p.seen.said, OWN);
  await p.does('calls cellar');
  assert.equal(p.seen.said, '');
  await p.does('answers cellar');
  assert.equal(p.shows(), CELLAR);
});
test('a plain start has one clock, and the interpreter of one\'s own modules is asked for before anything is waited for', async () => {
  const p = starts({ last: { modules: true }, views: () => new Promise(() => {}) });
  let over = false;
  await p.does('starts');
  assert.deepEqual(p.seen.parts, [['rhai.wasm', 0]]);
  p.over.then(() => { over = true; });
  await p.does('soon');
  await p.does('loads');
  assert.deepEqual([over, p.shows()], [true, SIM], 'not three seconds more');
});

// ---- a file of the page ------------------------------------------------------------------------------
const FILE = part('  const STILL_MS', '  let interpreter = null;');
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

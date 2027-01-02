// A radio over the internet (src/remote.js) with a rendezvous, a radio and a browser's WebRTC made up here:
// no server is asked and no network is used. The keys are invented, and the radio's side checks a proof
// with node's own cryptography. Whose answer an answer is and what becomes of a key answer the cases of
// proofs/Waveglass/Remote.lean. With a real connection: test/remote.cjs. Run: node --test test/remote.test.mjs
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/cushion.js';
import '../src/sound-delay.js';
import '../src/patience.js';
import '../src/remote-keys.js';
import '../src/whole.js';
import { guards } from './guards.mjs';
import { raw } from './numbered.mjs';

const PAGE = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const { window } = new JSDOM(PAGE, { url: 'https://radio.example/app/', pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, { window, document, addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window) });
for (const k of ['localStorage', 'sessionStorage', 'location']) Object.defineProperty(globalThis, k, { configurable: true, value: window[k] });
for (const k of ['WaveglassPatience', 'WaveglassCushion', 'WaveglassDelays', 'WaveglassRemoteKeys', 'WaveglassWhole']) window[k] = globalThis[k];
window.isSecureContext = true;
Object.defineProperty(document.getElementById('remote'), 'offsetParent', { get: () => (looking ? document.body : null) });
let looking = false;
await import('../src/panels/kit.js');
await import('../src/radios.js'); // the signal of a choice; the rows go to the list of devices, here to the test
let way;
window.WaveglassRadioRows = (told) => { way = { ...told, items: [] }; return (items) => { way.items = items; }; };
await import('../src/audio.js');
await import('../src/remote.js');

const CONFIG = { rendezvous: 'https://meet.example', stun: ['stun:stun.example:3478'] };
const RADIO = { id: 'attic', name: 'Attic', device: 'HackRF', covers: [1, 6000], listen: 'all', simulated: false };
const CELLAR = { id: 'cellar', name: 'Cellar', device: 'Cellar', covers: [24, 1766], listen: 'key', simulated: true };
const KEY = 'an invented key';
const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const OFFER = ['v=0', 'a=fingerprint:sha-256 BB', ' a=fingerprint:sha-256 AA ', 'a=candidate:1 typ host'].join('\r\n');
const ANSWER = 'v=0\na=fingerprint:sha-256 CC';
const proof = (key, side, prints) => createHmac('sha256', key).update(`waveglass ${side}\n${prints.map((p) => `a=fingerprint:sha-256 ${p}`).join('\n')}`).digest('hex');

/** The world outside the page, and what was asked of it. A test changes what it needs. */
let world;
let pcs;
let now;
class Channel {
  constructor(pc, kind, options) { Object.assign(this, { pc, kind, options, readyState: pc.up ? 'open' : 'connecting' }); }
  send(text) { const q = JSON.parse(text); this.pc.asked.push(q); setImmediate(() => { const said = world.radio(q, this.pc); if (said) this.say({ n: q.n, ...said }); }); }
  say(m) { this.onmessage({ data: typeof m === 'object' && !(m instanceof ArrayBuffer) ? JSON.stringify(m) : m }); }
  close() { this.closed = true; }
}
globalThis.RTCPeerConnection = class {
  constructor(config) { Object.assign(this, { config, channels: [], asked: [], connectionState: 'new', iceGatheringState: 'new', closed: 0 }); pcs.push(this); }
  createDataChannel(kind, options) { const c = new Channel(this, kind, options); this.channels.push(c); return c; }
  async createOffer() { return { type: 'offer', sdp: OFFER }; }
  async setLocalDescription(d) {
    this.localDescription = { ...d };
    if (world.gathers) setImmediate(() => { this.onicegatheringstatechange(); this.localDescription.sdp += '\r\na=candidate:2 typ srflx'; this.iceGatheringState = 'complete'; this.onicegatheringstatechange(); });
  }
  async setRemoteDescription(d) { this.remote = d; if (world.opens) setImmediate(() => { this.up = true; this.channels[0].readyState = 'open'; this.channels[0].onopen(); }); }
  async getStats() { return new Map(Object.entries(world.stats())); }
  close() { this.closed += 1; }
  /** The connection is gone, as the browser says it. */
  end(state = 'failed') { this.connectionState = state; this.onconnectionstatechange(); }
};
const PAIR = (type = 'srflx') => ({ a: { id: 'a', type: 'candidate-pair', nominated: true, state: 'succeeded', remoteCandidateId: 'b', currentRoundTripTime: 0.0214, bytesReceived: 9 }, b: { id: 'b', type: 'remote-candidate', candidateType: type } });
const answer = (body, { ok = true, status = 200 } = {}) => ({ ok, status, json: async () => body });

beforeEach(() => {
  pcs = [];
  now = 1000;
  looking = false;
  localStorage.clear();
  sessionStorage.clear();
  $('in-remote-key').value = '';
  $('in-remote-key').disabled = false;
  $('remote-fit').checked = false;
  $('remote-fit').disabled = false;
  delete $('remote-state').dataset.away;
  world = { gathers: true, opens: true, listed: [RADIO], calls: [], lists: [], stats: PAIR, key: KEY,
    list: () => answer({ radios: world.listed }),
    call: (id, body) => answer({ sdp: ANSWER, ...(body.proof === proof(world.key, 'page', ['AA', 'BB']) && { proof: proof(world.key, 'radio', ['CC']) }) }),
    /** Whether the last caller may tune: it proved the key. */
    takes: () => world.calls.at(-1).proof === proof(world.key, 'page', ['AA', 'BB']),
    radio: (q) => ({ ok: q.do === 'hello' ? { radio: RADIO, tune: world.takes() } : { do: q.do, tune_needs_token: true, ...(q.update && { update: q.update }) } }) };
  mock.method(globalThis, 'fetch', async (url, o) => {
    const at = new URL(url);
    assert.equal(at.origin, CONFIG.rendezvous);
    assert.ok(o.signal instanceof AbortSignal);
    if (o.method === 'POST') { const body = JSON.parse(o.body); world.calls.push(body); return world.call(at.pathname.split('/')[2], body); }
    world.lists.push(at.search);
    return world.list();
  });
  mock.method(performance, 'now', () => now);
  mock.method(Math, 'random', () => 0);
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
});
const turns = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => { setImmediate(r); }); };
// a radio still called as a test ends is called no more: it would stop a clock of the next test
afterEach(async () => {
  world.call = () => new Promise(() => {});
  window.dispatchEvent(new window.Event('online'));
  await turns();
  mock.timers.reset();
  mock.restoreAll();
});

const until = async (what, why = 'it never came') => { for (let i = 0; i < 3000; i++) { if (what()) return; await turns(1); } assert.fail(`${why}: ${$('remote-state').textContent}`); };
const pass = async (ms) => { now += ms; mock.timers.tick(ms); await turns(); };
const state = () => $('remote-state').textContent;
const says = (re) => until(() => re.test(state()), String(re));
const press = (id) => $(id).dispatchEvent(new window.Event('click'));
const LISTENS = /^connected directly · 21 ms · listening only: tuning needs its key$/;
const TUNES = /^connected directly · 21 ms · you may tune it$/;

/** The pane, over a page that keeps what it is told. */
function pane({ config = CONFIG, wants = () => null, join = async () => {}, closed } = {}) {
  const page = { sources: [], left: 0, changed: 0, danger: false, select: globalThis.WaveglassRadioChoice() };
  for (const id of ['btn-remote-leave', 'btn-remote-forget', 'remote-fit', 'remote-key-form', 'btn-remote-share']) $(id).replaceWith($(id).cloneNode(true)); // without the listeners of the pane before
  page.remotes = window.WaveglassRemotes({ $, closed, config, say, word: (t) => t.toUpperCase(), heard: (t) => t, danger: (el, on) => { page.danger = on; }, wants, select: page.select,
    join: async (s) => { page.sources.push(s); await join(s); }, leave: async () => { page.select(); page.left += 1; }, changed: () => { page.changed += 1; } });
  return Object.assign(page, page.remotes);
}
/** One that is connected: its source and its connection. */
async function connected(key, more) {
  const p = pane(more);
  assert.equal(await run(p.choose('attic', key)), true);
  return { p, s: p.sources[0], pc: pcs.at(-1) };
}
/** What a promise becomes while the event loop turns. */
async function run(promise) { let done; promise.then((v) => { done = [v]; }, (e) => { done = [e]; }); await until(() => done); return done[0]; }

test('a page with no meeting place asks nobody and says so', async () => {
  const p = pane({ config: { ...CONFIG, rendezvous: '' } });
  assert.match($('remote-none').textContent, /no public meeting place yet/);
  assert.equal($('remote-fit').disabled, true);
  assert.equal(await p.choose('attic'), false);
  assert.match(state(), /no rendezvous/);
  p.dropped();
  p.focusCurrent(); // the selector asks for it as it opens
  assert.deepEqual([p.wanted(), p.chosen(), world.lists, pcs], ['', '', [], []]);
});
test('a key needs a secure page', () => {
  window.isSecureContext = false;
  pane();
  window.isSecureContext = true;
  assert.equal($('in-remote-key').disabled, true);
  assert.match($('remote-key-help').textContent, /secure page/);
});
test('a radio that says no more than its name in public is listed by it, and with its key', async () => {
  pane();
  world.listed = [{ id: 'attic', name: 'Attic', listen: 'key', tune: 'key' }];
  looking = true;
  for (let i = 0; i < 20; i++) await pass(1000);
  assert.deepEqual(way.items.map((r) => [r.name, r.about]), [['ATTIC', 'only with its key']]);
});
test('the page of a private radio asks the meeting place for nothing until the reader does', async () => {
  pane({ closed: () => true });
  world.listed = [RADIO];
  looking = true;
  for (let i = 0; i < 20; i++) await pass(1000);
  assert.deepEqual(world.lists, []);
  assert.match($('remote-none').textContent, /^The radio of this page is private/);
  $('remote-fit').dispatchEvent(new window.Event('change'));
  await turns();
  await pass(1000);
  assert.deepEqual([world.lists, $('remote-none').classList.contains('hidden')], [['?private=1'], true]);
});
test('the list is read while it is looked at, every 15 s, for what is tuned if so asked', async () => {
  let wanted = null;
  const p = pane({ wants: () => wanted });
  world.listed = [RADIO, CELLAR];
  await pass(1000);
  assert.deepEqual(world.lists, [], 'nobody looks');
  looking = true;
  await pass(1000);
  assert.deepEqual(world.lists, ['?private=1']);
  assert.deepEqual(way.items.map((r) => r.about), ['HACKRF · 1–6000 MHz · everyone listens', 'simulated · 24–1766 MHz · only with its key']);
  assert.equal($('remote-none').classList.contains('hidden'), true);
  for (let i = 0; i < 15; i++) await pass(1000);
  assert.equal(world.lists.length, 1);
  await pass(1000);
  assert.equal(world.lists.length, 2);
  $('remote-fit').checked = true;
  $('remote-fit').dispatchEvent(new window.Event('change'));
  wanted = { covers: '98', mode: 'wfm' };
  $('remote-fit').dispatchEvent(new window.Event('change'));
  await turns();
  assert.deepEqual(world.lists.slice(2), ['?private=1', '?covers=98&mode=wfm&private=1']);
  // a meeting place that does not answer is said, and no longer once it does
  for (const gone of [async () => { throw new Error('offline'); }, async () => ({ ok: true, json: async () => { throw new Error('not JSON'); } }), async () => answer({ error: 'busy' }, { ok: false, status: 503 })]) {
    world.list = gone;
    for (let i = 0; i < 16; i++) await pass(1000);
    assert.deepEqual([state(), p.danger], ['the list of radios cannot be read now', true]);
  }
  world.list = () => answer({ radios: [] });
  for (let i = 0; i < 16; i++) await pass(1000);
  assert.equal(state(), '');
  assert.equal($('remote-none').classList.contains('hidden'), false);
});
test('the real radios this reader may hear are asked for once, by nobody\'s click, and no answer is no news', async () => {
  world.listed = [RADIO, CELLAR, { ...CELLAR, id: 'shed', simulated: false }, { ...CELLAR, id: 'loft', simulated: false }];
  localStorage.setItem('waveglass.remote-key.loft', KEY);
  const p = pane();
  assert.deepEqual((await run(p.waiting())).map((r) => r.id), ['attic', 'loft'], 'not a made-up one, nor one whose key is not here');
  assert.equal(way.items.length, 4, 'and the list shows them all');
  world.listed = [RADIO];
  assert.deepEqual([(await run(p.waiting())).length, way.items.length], [1, 4], 'a list that is shown stays');
  world.list = () => { throw new TypeError('away'); };
  assert.deepEqual(await run(p.waiting()), []);
  assert.deepEqual(await pane({ config: { stun: [] } }).waiting(), [], 'no meeting place');
});
test('a radio is reached without a key and listened to', async () => {
  const { p, s, pc } = await connected();
  assert.deepEqual(pc.config, { iceServers: [{ urls: CONFIG.stun }] });
  assert.equal(world.calls[0].proof, undefined);
  assert.match(world.calls[0].sdp, /typ srflx/, 'the offer names the way in from outside');
  assert.deepEqual(pc.remote, { type: 'answer', sdp: ANSWER });
  assert.match(state(), LISTENS);
  assert.deepEqual([p.chosen(), p.wanted(), s.remote, s.simulated, s.mayTune, s.radio.name], ['attic', 'attic', 'attic', false, false, 'Attic']);
  assert.equal($('remote-share').classList.contains('hidden'), true);
  assert.equal($('btn-remote-leave').classList.contains('hidden'), false);
  assert.deepEqual(await run(s.status()), { do: 'status', tune_needs_token: false });
  assert.equal((await run(s.readings())).do, 'readings');
  assert.deepEqual(await run(s.tune({ freq: 1 })), { do: 'tune', tune_needs_token: true, update: { freq: 1 } });
  assert.deepEqual([await run(s.plan()), await run(s.plan({ mode: 'am' }))].map((q) => [q.do, q.update]), [['plan', undefined], ['plan', { mode: 'am' }]]);
  world.radio = () => ({ error: 'this radio needs its key' });
  assert.match((await run(s.tune({ freq: 1 }))).message, /needs its key/);
  // the way is read again while it is looked at, and one through a relay is called that
  looking = true;
  world.stats = () => PAIR('relay');
  await pass(1000);
  await says(/^connected through a relay · 21 ms/);
  assert.deepEqual(await s.way(), { rtt: 21.4, received: 9, type: 'relay' });
  world.stats = () => ({ a: PAIR().a });
  assert.equal((await s.way()).type, '', 'a far end the browser does not name');
  press('btn-remote-leave');
  await until(() => p.left === 1);
  assert.deepEqual([p.chosen(), state(), pc.closed], ['', 'disconnected', 1]);
});
test('whose key it is says the radio, and the page asks no more of it', async () => {
  const p = pane();
  const { radio } = world;
  for (const says of ['guest', 'main', undefined]) {
    world.radio = (q) => (q.do === 'hello' ? { ok: { radio: RADIO, tune: true, key: says } } : radio(q));
    assert.equal(await run(p.whose('attic', KEY)), says);
    assert.equal(pcs.at(-1).closed, 1, 'the connection is left');
  }
  world.call = () => answer({ error: 'no such radio here' }, { ok: false, status: 404 });
  assert.match((await run(p.whose('attic', KEY))).message, /./, 'or why it could not be asked');
  assert.deepEqual([p.sources, p.chosen()], [[], ''], 'none of it is a choice');
});
test('no STUN server, an offer with no way in from outside: it is waited for longer, and sent as it is', async () => {
  world.gathers = false;
  const p = pane({ config: { ...CONFIG, stun: [] } });
  const called = p.choose('attic');
  await turns();
  await pass(3000);
  assert.equal(world.calls.length, 0);
  await pass(5000);
  assert.equal(await run(called), true);
  assert.deepEqual(pcs[0].config, { iceServers: [] });
  p.dropped();
  p.dropped(); // there is none to let go of
  assert.deepEqual([p.chosen(), state(), $('btn-remote-leave').classList.contains('hidden')], ['', '', true]);
});
test('what the browser takes a moment to name is waited for, unless something else is said meanwhile', async () => {
  const p = pane();
  let named = false;
  world.stats = () => (named ? PAIR() : {});
  const called = p.choose('attic');
  await until(() => p.sources.length);
  await turns();
  await pass(100);
  assert.equal(state(), 'connecting…');
  named = true;
  await pass(100);
  assert.equal(await run(called), true);
  assert.match(state(), LISTENS);
  named = false;
  looking = true;
  await pass(1000);
  pcs[0].end();
  await says(/^reconnecting$/);
  named = true;
  await pass(100);
  assert.equal(state(), 'reconnecting', 'a figure read before is late');
});
test('the key is proved, never sent, and the radio proves it too', async () => {
  const { p, s } = await connected(KEY);
  assert.equal(world.calls[0].proof, proof(KEY, 'page', ['AA', 'BB']));
  assert.ok(!JSON.stringify([world.calls, pcs[0].asked]).includes(KEY));
  assert.match(state(), TUNES);
  assert.equal(s.mayTune, true);
  assert.deepEqual([$('in-remote-key').value, localStorage.getItem('waveglass.remote-key.attic'), $('remote-key-status').textContent], ['', KEY, 'Key saved for attic']);
  assert.equal($('remote-share').classList.contains('hidden'), false);
  // whoever stands between the two cannot: the page turns away, and does not call again
  p.dropped();
  world.call = () => answer({ sdp: ANSWER, proof: proof('another key', 'radio', ['CC']) });
  assert.equal(await run(p.choose('attic')), false);
  assert.equal(state(), 'could not connect: that is not the radio this key belongs to');
  assert.equal(pcs.at(-1).closed, 1);
  assert.equal(pcs.length, 2);
});
const mine = (id) => localStorage.getItem(`waveglass.remote-key.${id}`);
const name = (n) => (n === null ? '' : `invented key ${n}`);
/** The attic called with a key of a link, one kept for it and one the cellar, in use, took. */
async function lent([link, own, inUse], { clicked = true, taken = true } = {}) {
  localStorage.clear();
  const p = pane();
  world.listed = [RADIO, CELLAR];
  if (inUse) {
    world.key = name(inUse);
    assert.equal(await run(p.choose('cellar', name(inUse))), true);
    await until(() => way.items.length === 2);
  }
  if (own) localStorage.setItem('waveglass.remote-key.attic', name(own));
  world.calls = [];
  const used = [link, own, clicked ? inUse : null].find((k) => k !== null) ?? null;
  world.key = taken ? name(used) : 'the radio has another one';
  if (link === null && clicked && inUse) way.onChoose('attic');
  else p.choose('attic', link === null ? undefined : name(link));
  await until(() => p.chosen() === 'attic' && !/connecting/.test(state()));
  return { p, used };
}
test('a key of a link is kept once the radio takes it, and a wrong one costs no other, as proven', async () => {
  for (const [[link, own, inUse, taken], keeps, line] of guards('Remote', 'kept')) {
    const { p, used } = await lent([link, own, inUse], { taken });
    assert.equal(world.calls[0].proof, used === null ? undefined : proof(name(used), 'page', ['AA', 'BB']), line);
    assert.equal(mine('attic'), keeps && name(keeps), line);
    assert.equal(mine('cellar'), inUse && name(inUse), line);
    assert.equal(sessionStorage.length, 0, line);
    if (!taken && (link || own)) assert.match(state(), /does not know this key: listening only/, line);
    else assert.match(state(), taken ? TUNES : LISTENS, line);
    p.dropped();
  }
});
test('the key in use is lent to a row that is clicked, never to an address, as proven', async () => {
  for (const [[clicked, link, own, inUse], is, line] of guards('Remote', 'asked')) {
    const { p } = await lent([link, own, inUse], { clicked });
    assert.equal(world.calls[0].proof, is === null ? undefined : proof(name(is), 'page', ['AA', 'BB']), line);
    p.dropped();
  }
});
test('an answer goes to the question it belongs to, once, and nobody is left waiting, as proven', async () => {
  for (const [[events], outcomes, line] of guards('Remote', 'settled')) {
    const { p, s, pc } = await connected();
    const first = pc.asked.length;
    world.radio = () => null; // the test answers
    const got = [];
    let k = 0;
    for (const e of events) {
      if (e) pc.channels[0].say({ n: first + e, ok: e });
      else { k += 1; const mine = k; s.tune({ freq: mine }).then((v) => got.push([v, true]), () => got.push([mine, false])); }
      await turns(2);
    }
    pc.channels[0].onclose();
    await turns(2);
    assert.deepEqual(got, outcomes, line);
    pc.channels[0].readyState = 'closed';
    assert.match((await run(s.tune({}))).message, /the connection ended/);
    s.close();
    p.dropped();
    world.radio = (q) => ({ ok: q.do === 'hello' ? { radio: RADIO, tune: false } : {} });
  }
});
test('a question that nobody answered in time leaves nothing behind', async () => {
  const { p, s } = await connected();
  const hello = world.radio;
  world.radio = () => null;
  const kept = new Set();
  const { set } = Map.prototype;
  Map.prototype.set = function put(k, v) { if (v && v.yes && v.no) kept.add(this); return Reflect.apply(set, this, [k, v]); };
  const asked = run(s.status());
  await turns();
  Map.prototype.set = set;
  assert.equal(kept.size, 1);
  assert.deepEqual([...kept].map((m) => m.size), [1]);
  await pass(15000);
  assert.match((await asked).message, /did not answer/);
  await turns();
  assert.deepEqual([...kept].map((m) => m.size), [0]);
  world.radio = hello;
  s.close(); p.dropped();
});
test('a radio that is not there is called again until it answers, or something else is chosen', async () => {
  const p = pane();
  world.call = () => answer({ error: 'that radio is not waiting' }, { ok: false, status: 404 });
  const called = p.choose('attic');
  await says(/^could not connect yet: that radio is not waiting\. It is called again until it answers\.$/);
  assert.equal(p.wanted(), 'attic');
  assert.equal(await p.choose('attic'), false, 'it is being called already');
  await pass(1250);
  await until(() => world.calls.length === 2);
  await turns();
  world.call = (id, body) => answer({ sdp: ANSWER });
  window.dispatchEvent(new window.Event('online')); // the network is back: no need to wait
  assert.equal(await run(called), true);
  p.dropped();
  // a list that cannot be read says nothing while a radio is called
  world.call = () => answer({ error: 'that radio is not waiting' }, { ok: false, status: 404 });
  world.list = async () => { throw new Error('offline'); };
  const other = p.choose('attic');
  await says(/called again/);
  looking = true;
  now += 20000;
  await pass(1000);
  assert.match(state(), /called again/);
  press('btn-remote-leave');
  await says(/^disconnected$|cannot be read/);
  await pass(2500);
  assert.equal(await run(other), false);
  // a refusal that no further call changes
  world.call = () => answer({ error: 'bad call' }, { ok: false, status: 400 });
  assert.equal(await run(p.choose('attic')), false);
  assert.equal(state(), 'could not connect: bad call');
});
test('a radio that is not there does not take the place of the one that plays, and is not called again', async () => {
  const { p, pc } = await connected();
  world.call = () => answer({ error: 'that radio is not waiting' }, { ok: false, status: 404 });
  assert.equal(await run(p.choose('cellar')), false);
  assert.equal(state(), 'could not connect: that radio is not waiting');
  assert.deepEqual([pc.closed, p.left, p.sources.length], [0, 0, 1], 'the attic plays on');
});
test('one chosen meanwhile is the one that counts, whether the first answers or fails', async () => {
  const p = pane();
  const hold = [];
  world.call = () => new Promise((yes) => { hold.push(yes); });
  const first = p.choose('attic');
  await until(() => hold.length === 1);
  const second = p.choose('cellar');
  await until(() => hold.length === 2);
  hold[0](answer({ sdp: ANSWER }));
  assert.equal(await run(first), false);
  assert.equal(pcs[0].closed, 1);
  const third = p.choose('attic');
  await until(() => hold.length === 3);
  hold[1](answer({ error: 'gone' }, { ok: false, status: 404 }));
  assert.equal(await run(second), false);
  assert.equal(state(), 'connecting…');
  hold[2](answer({ sdp: ANSWER }));
  assert.equal(await run(third), true);
  assert.equal(p.sources.length, 1);
});
test('two networks that keep the way closed, and a radio that does not answer, are given up in time', async () => {
  const p = pane();
  world.opens = false;
  p.choose('attic');
  await until(() => pcs[0] && pcs[0].remote);
  await turns();
  await pass(12000);
  await says(/could not connect yet: no direct way to that radio: both networks keep it closed/);
  assert.equal(pcs[0].closed, 1);
  // the browser may know it sooner
  await pass(1250);
  await until(() => pcs[1] && pcs[1].remote);
  await turns();
  pcs[1].end();
  await until(() => pcs[1].closed === 1);
  await turns();
  await says(/both networks keep it closed/);
  world.opens = true;
  world.radio = () => null;
  await pass(2500);
  await until(() => pcs[2] && pcs[2].asked.length === 2);
  await pass(15000);
  await says(/the radio did not answer/);
  assert.equal(pcs[2].closed, 1);
  p.dropped();
});
test('a way that was found is not blamed when nothing comes of it: the radio did not answer', async () => {
  const p = pane();
  world.opens = false;
  p.choose('attic');
  await until(() => pcs[0] && pcs[0].remote);
  for (const how of ['checking', 'connected', 'disconnected']) { pcs[0].iceConnectionState = how; pcs[0].oniceconnectionstatechange(); }
  await pass(11999);
  assert.equal(state(), 'connecting…');
  await pass(1);
  await says(/^could not connect yet: the radio did not answer\. It is called again until it answers\.$/);
  assert.equal(pcs[0].closed, 1);
  p.dropped();
});
test('a connection the browser calls lost has five seconds to return; then the radio is asked for again', async () => {
  const { p, s } = await connected();
  pcs[0].end('disconnected');
  pcs[0].end('connected');
  await pass(6000);
  assert.equal(pcs[0].closed, 0);
  const frames = []; const said = [];
  const off = s.connect((f) => frames.push(f), (how) => said.push(how));
  const [, stream] = pcs[0].channels;
  assert.deepEqual([stream.kind, stream.options, stream.binaryType], ['frames', { ordered: true, maxPacketLifeTime: 1000 }, 'arraybuffer']);
  stream.say({ seq: 1 });
  world.call = () => answer({ error: 'that radio is not waiting' }, { ok: false, status: 404 });
  pcs[0].end('disconnected');
  await pass(5000);
  assert.deepEqual([pcs[0].closed, said, state()], [1, ['reconnecting'], 'reconnecting']);
  s.connect(() => assert.fail('nobody looks any more'))(); // and one given up meanwhile is not opened
  // the stream asked for while it is away is opened when it is back
  const sound = [];
  const stop = new AbortController();
  const played = s.audioSource()((x) => sound.push([...x]), stop.signal);
  for (const ms of [1250, 2500, 5000, 10000]) await pass(ms);
  await says(/does not answer now: it is called until it does/);
  world.call = () => answer({ sdp: ANSWER });
  await pass(15000);
  await says(LISTENS);
  const kinds = pcs.at(-1).channels.map((c) => c.kind);
  assert.deepEqual(kinds, ['api', 'frames', 'audio']);
  pcs.at(-1).channels[1].say({ seq: 2 });
  assert.deepEqual(frames, [{ seq: 1 }, { seq: 2 }]);
  pcs.at(-1).channels[2].say(Uint8Array.of(0, 64, 0, 192).buffer);
  assert.deepEqual(sound, [[0.5, -0.5]]);
  stop.abort();
  await played;
  assert.equal(pcs.at(-1).channels[2].closed, true);
  off();
  assert.equal(pcs.at(-1).channels[1].closed, true);
  // refused for good now: the page gets back what it had, and hears why
  world.call = () => answer({ error: 'this radio needs its key' }, { ok: false, status: 429 });
  pcs.at(-1).end();
  await turns();
  await pass(1250);
  await until(() => p.left === 1);
  assert.deepEqual([state(), p.danger, p.chosen()], ['this radio needs its key', true, '']);
});
test('a radio that numbers its sound gives a lost piece again, on a channel that drops nothing', async () => {
  const hello = world.radio;
  world.radio = (q) => (q.do === 'hello' ? { ok: { ...hello(q).ok, sound: 1 } } : q.do ? hello(q) : null);
  const { p, s, pc } = await connected();
  const got = [];
  const source = s.audioSource();
  source((x, head) => got.push([[...x], head]), new AbortController().signal);
  const of = (kind) => pc.channels.filter((c) => c.kind === kind);
  const head = { run: 7, count: 1, first: 40, at: 9 };
  const block = raw(head, [0, 64, 0, 192]);
  of('sound')[0].say(block.buffer);
  const { stream } = got[0][1]; // which connection brought it
  head.stream = stream;
  assert.deepEqual([got, of('sound')[0].options, of('audio').length, of('again').length], [[[[0.5, -0.5], head]], { ordered: true, maxPacketLifeTime: 1000 }, 0, 0]);
  const piece = { run: 7, first: 30, count: 10 };
  const stands = { run: 7, first: 900, at: 11 };
  const end = (n) => ({ n, now: stands });
  // two ask at once, the recorder and a tool of the page: the answers come in the order of the questions
  assert.deepEqual(source.again.from(), head, 'nothing is given from before the first block of this connection');
  const other = { run: 7, first: 60, count: 1 };
  const [first, also] = [source.again(piece), source.again(other)];
  const [ch] = of('again');
  assert.deepEqual([of('again').length, ch.options], [1, { ordered: true }]);
  const [one, two] = pc.asked.slice(-2);
  assert.deepEqual([{ ...one, n: 0 }, { ...two, n: 0 }, one.n === two.n], [{ n: 0, ...piece }, { n: 0, ...other }, false]);
  ch.say(raw({ ...head, first: 33 }, [0, 0, 0, 0]).buffer);
  ch.say(end(one.n - 1)); // the end of an answer nobody waits for any more: what came before it is nobody's
  for (const m of [block.buffer, end(one.n), raw({ ...head, first: 60 }, [0, 0, 0, 0]).buffer, end(two.n)]) ch.say(m);
  assert.deepEqual((await first).map((b) => b.head).map(({ stream: _, ...h }) => h), [{ run: 7, count: 1, first: 40, at: 9 }, { count: 0, ...stands }]);
  assert.deepEqual((await also).map((b) => b.head.first), [60, 900]);
  // a radio that says more than anybody asks for fills no memory: the page listens again after the end of the answer
  const flood = raw({ ...head, count: 48000 }, new Uint8Array(4 * 48000)).buffer;
  const much = source.again(piece);
  for (let i = 0; i < 20; i++) ch.say(flood);
  ch.say(end(pc.asked.at(-1).n));
  assert.equal((await much).filter((b) => b.head.count).length, 1);
  const after = source.again(piece);
  ch.say(block.buffer);
  ch.say(end(pc.asked.at(-1).n));
  assert.equal((await after).length, 2);
  // the first is asked as the channel opens, and one that ends is opened anew
  ch.readyState = 'connecting';
  const second = source.again(piece);
  const early = pc.asked.length;
  ch.readyState = 'open';
  ch.onopen();
  assert.equal(pc.asked.length, early + 1);
  ch.onclose();
  assert.match((await run(second)).message, /the connection ended/);
  const third = run(source.again(piece));
  assert.equal(of('again').length, 2);
  await pass(15000);
  assert.match((await third).message, /did not answer/);
  const last = run(source.again(piece));
  pc.end();
  assert.match((await last).message, /the connection ended/);
  assert.equal(source.again.from(), null, 'another connection begins anew');
  p.dropped();
});
test('two who listen share the one channel of sound there may be, and the last of them closes it', async () => {
  const hello = world.radio;
  world.radio = (q) => (q.do === 'hello' ? { ok: { ...hello(q).ok, sound: 1 } } : q.do ? hello(q) : null);
  const { p, s, pc } = await connected();
  const of = (kind) => pc.channels.filter((c) => c.kind === kind);
  const ends = [new AbortController(), new AbortController()];
  const got = [[], []];
  const over = ends.map((e, i) => s.audioSource()((x) => { got[i].push([...x]); x.fill(0); }, e.signal)); // a player mutes what it is given
  const block = raw({ run: 7, count: 1, first: 40, at: 9 }, [0, 64, 0, 192]).buffer;
  assert.equal(of('sound').length, 1);
  of('sound')[0].say(block);
  ends[0].abort(); await over[0];
  of('sound')[0].say(block);
  assert.deepEqual(got, [[[0.5, -0.5]], [[0.5, -0.5], [0.5, -0.5]]]);
  ends[1].abort(); await over[1];
  s.audioSource()(() => {}, new AbortController().signal);
  assert.equal(of('sound').length, 2, 'whoever listens next opens it anew');
  p.dropped();
});
test('questions about lost pieces are few at a time, and one that is called off is not sent any more', async () => {
  const hello = world.radio;
  world.radio = (q) => (q.do === 'hello' ? { ok: { ...hello(q).ok, sound: 1 } } : q.do ? hello(q) : null);
  const { p, s, pc } = await connected();
  const { again } = s.audioSource();
  const piece = { run: 7, first: 30, count: 10 };
  const first = run(again(piece));
  const ch = pc.channels.find((c) => c.kind === 'again');
  ch.readyState = 'connecting';
  const off = new AbortController();
  const calledOff = run(again(piece, { signal: off.signal }));
  const more = [run(again(piece)), run(again(piece))];
  assert.match((await run(again(piece))).message, /^four questions are under way$/);
  off.abort();
  assert.match((await calledOff).message, /^nobody waits for it$/);
  const sent = pc.asked.length;
  ch.readyState = 'open';
  ch.onopen();
  assert.equal(pc.asked.length, sent + 2);
  await pass(15000);
  for (const q of [first, ...more]) assert.match((await q).message, /did not answer/);
  // a radio that answers none of them keeps none of them: the channel ends with the last, and the next one opens another
  const next = run(again(piece));
  assert.equal(pc.channels.filter((c) => c.kind === 'again').length, 2);
  await pass(15000); await next;
  // one that is given up is still answered: whoever asks next waits behind it, however many they are
  const before = pc.asked.length;
  const two = [];
  for (let i = 0; i < 24; i++) { // two who take turns, each giving up as the other begins
    const mine = new AbortController();
    two.push([mine, run(again(piece, { signal: mine.signal }))]);
    if (i) two[i - 1][0].abort();
    await turns();
  }
  assert.ok(pc.asked.length - before <= 4 * (pc.channels.filter((c) => c.kind === 'again').length - 2), `${pc.asked.length - before} questions`);
  two.at(-1)[0].abort();
  for (const [, q] of two) assert.ok((await q).message);
  const open = pc.channels.filter((c) => c.kind === 'again').at(-1);
  const answered = run(again(piece));
  const now = pc.channels.filter((c) => c.kind === 'again').at(-1);
  assert.notEqual(now, open, 'and with the last of them the channel ended');
  now.say({ n: pc.asked.at(-1).n, now: { run: 7, first: 40, at: 1 } });
  assert.equal((await answered).length, 1);
  // an answer has one end: what says it again, or ends what nobody asked, makes no room for more than four
  const held = [1, 2, 3, 4].map(() => { const mine = new AbortController(); return [mine, run(again(piece, { signal: mine.signal }))]; });
  await turns();
  const alive = pc.channels.filter((c) => c.kind === 'again').at(-1);
  const done = pc.asked.at(-4).n;
  for (let i = 0; i < 6; i++) alive.say({ n: done, now: { run: 7, first: 40, at: 1 } });
  alive.say({ n: 99999, now: { run: 7, first: 40, at: 1 } });
  const fifth = run(again(piece)); await turns();
  assert.match((await run(again(piece))).message, /^four questions are under way$/, 'one was answered, and one came instead');
  for (const [mine] of held) mine.abort();
  alive.say({ n: pc.asked.at(-1).n, now: { run: 7, first: 40, at: 1 } });
  assert.equal((await fifth).length, 1);
  for (const [, q] of held) await q;
  p.dropped();
});
test('a stream the radio ends while the connection stands is asked for anew, less and less often', async () => {
  const { s } = await connected();
  const pc = pcs[0];
  const streams = () => pc.channels.filter((c) => c.kind === 'frames');
  const said = [];
  const off = s.connect(() => {}, (how) => said.push(how));
  streams()[0].onclose();
  await pass(1250);
  assert.deepEqual([streams().length, said], [2, ['reconnecting']]);
  streams()[1].onclose();
  await pass(1250);
  assert.equal(streams().length, 2, 'twice as long now');
  await pass(1250);
  assert.equal(streams().length, 3);
  streams()[2].say({ seq: 3 });
  streams()[2].onclose();
  await pass(1250);
  assert.equal(streams().length, 4, 'one that brought something begins anew');
  streams()[3].onclose();
  off();
  await pass(5000);
  assert.equal(streams().length, 4, 'nobody listens');
  // sound says nothing of it, and neither does a stream of a connection that is gone
  s.audioSource()(() => {}, new AbortController().signal);
  const sound = pc.channels.at(-1);
  sound.onclose();
  await pass(1250);
  assert.equal(pc.channels.length, 7);
  const last = pc.channels.at(-1);
  s.connect(() => {});
  pc.end();
  await turns();
  last.onclose();
  await pass(1250);
  await until(() => pcs[1] && pcs[1].channels.length === 3);
  last.onclose();
  await pass(5000);
  assert.equal(pcs[1].channels.length, 3);
});
test('one that is let go while it is called again stays gone', async () => {
  const waiting = await connected();
  pcs[0].end();
  await turns();
  waiting.s.close();
  await pass(1250);
  assert.equal(pcs.length, 1);
  const calling = await connected();
  const n = pcs.length;
  let yes;
  world.call = () => new Promise((r) => { yes = r; });
  pcs.at(-1).end();
  await turns();
  await pass(1250);
  await until(() => yes);
  calling.s.close();
  yes(answer({ sdp: ANSWER }));
  await until(() => pcs[n].closed === 1);
  // a page that is left says so to the radio
  world.call = () => answer({ sdp: ANSWER });
  await connected();
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(pcs.at(-1).closed, 1);
});
test('a page that cannot take the radio says so and does not call again', async () => {
  const p = pane({ join: async () => { throw new Error('no sound here'); } });
  assert.equal(await run(p.choose('attic')), false);
  assert.equal(state(), 'could not connect: no sound here');
  // and a choice made while the page takes the first one stands
  let let_;
  const q = pane({ join: () => new Promise((r) => { let_ = r; }) });
  const first = q.choose('attic');
  await until(() => let_);
  world.call = () => new Promise(() => {});
  q.choose('cellar');
  let_();
  assert.equal(await run(first), false);
  assert.equal(q.wanted(), 'cellar');
});
const submit = (key) => { $('in-remote-key').value = key; $('remote-key-form').dispatchEvent(new window.Event('submit', { cancelable: true })); };
const hidden = (id) => $(id).classList.contains('hidden');
test('the form keeps a key for the radio in use, or for the only one there is, and Forget forgets it', async () => {
  const p = pane();
  submit(KEY);
  assert.match(state(), /choose the radio first/);
  looking = true;
  await pass(1000);
  assert.deepEqual([$('remote-key-status').textContent, hidden('btn-remote-forget'), hidden('remote-key-form')], ['No key saved for attic', true, false]);
  submit(` ${KEY} `);
  await says(TUNES);
  assert.deepEqual([mine('attic'), $('in-remote-key').value, $('remote-key-status').textContent, hidden('btn-remote-forget')], [KEY, '', 'Key saved for attic', false]);
  const calls = world.calls.length;
  submit('  ');
  assert.equal(world.calls.length, calls, 'no key is no question');
  press('btn-remote-forget');
  await until(() => world.calls.length > calls && !/connecting|disconnected/.test(state()) && state());
  assert.deepEqual([mine('attic'), p.left, world.calls.at(-1).proof], [null, 1, undefined]);
  await says(LISTENS);
  // the one in use stays in the list though it waits for no other caller, and a row is a choice
  world.listed = [CELLAR];
  $('remote-fit').dispatchEvent(new window.Event('change'));
  await turns();
  assert.deepEqual(way.items.map((r) => [r.id, r.current]), [['cellar', false], ['attic', true]]);
  way.onChoose('cellar');
  await until(() => p.chosen() === 'cellar');
});
test('a private link may stand in the form, for this radio alone', async () => {
  const { p } = await connected();
  for (const text of ['https://', 'https://radio.example/app/', 'https://radio.example/app/?remote=cellar#key=x', 'https://radio.example/app/?remote=attic']) {
    submit(text);
    assert.deepEqual([state(), p.danger, world.calls.length, $('in-remote-key').value], ['Paste a private link for this radio.', true, 1, ''], text);
  }
  for (const link of ['#key=', '&key=']) {
    localStorage.clear();
    submit(`https://radio.example/app/?remote=attic${link}${encodeURIComponent(KEY)}`);
    await until(() => mine('attic') === KEY, link);
    await says(TUNES);
  }
});
test('a browser that keeps nothing still tunes in this tab, and says what it could not forget', async () => {
  const Storage = Object.getPrototypeOf(localStorage);
  const refuses = () => { throw new Error('storage is off'); };
  mock.method(Storage, 'getItem', refuses);
  mock.method(Storage, 'setItem', refuses);
  const { p } = await connected(KEY);
  assert.match(state(), TUNES);
  assert.deepEqual([$('remote-key-status').textContent, hidden('btn-remote-forget'), hidden('remote-share')], ['Key for attic works in this tab only', false, false]);
  mock.restoreAll();
  localStorage.setItem('waveglass.remote-key.attic', KEY);
  mock.method(Storage, 'removeItem', refuses);
  press('btn-remote-forget');
  assert.deepEqual([state(), p.danger, p.chosen()], ['The browser could not forget this key. Check site storage.', true, 'attic']);
});
test('forgetting the key of a radio nobody may only listen to calls it no more', async () => {
  looking = true;
  world.listed = [CELLAR];
  const p = pane();
  await pass(1000);
  localStorage.setItem('waveglass.remote-key.cellar', KEY);
  p.focusCurrent();
  assert.equal($('remote-key-status').textContent, 'Key saved for cellar');
  press('btn-remote-forget');
  await turns();
  assert.deepEqual([mine('cellar'), world.calls, p.left, $('remote-key-status').textContent], [null, [], 0, 'No key saved for cellar']);
});
test('a choice elsewhere on the page ends the call, and its key is not kept', async () => {
  const p = pane();
  let yes;
  world.call = (id, body) => new Promise((r) => { yes = () => r(answer({ sdp: ANSWER, proof: proof(KEY, 'radio', ['CC']) })); });
  const called = p.choose('attic', KEY);
  await until(() => yes);
  assert.equal(p.wanted(), 'attic');
  p.select();
  assert.deepEqual([p.wanted(), state(), hidden('btn-remote-leave')], ['', '', true]);
  yes();
  assert.equal(await run(called), false);
  assert.deepEqual([p.sources, mine('attic'), pcs[0].closed], [[], null, 1]);
});
test('a link carries the key behind the #, and the browser may refuse the clipboard', async () => {
  await connected(KEY);
  const copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copied.push(t); } } });
  press('btn-remote-share');
  await says(/^link copied/);
  const link = new URL(copied[0]);
  assert.deepEqual([link.origin + link.pathname, link.search, new URLSearchParams(link.hash.slice(1)).get('key')], ['https://radio.example/app/', '?remote=attic', KEY]);
  // what was said stays for a while, then the figures return
  looking = true;
  await pass(7000);
  assert.match(state(), /^link copied/);
  await pass(2000);
  await says(TUNES);
  navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  press('btn-remote-share');
  await says(/did not let the link be copied/);
});

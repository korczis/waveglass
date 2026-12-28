// How a call to a radio over the internet comes to stand (src/remote.js), with a connection played here: the browser
// may open the channel, or find every way there is, before the page is told that its own step is done.
// Run: node --test test/remote-open.test.mjs
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { readFileSync } from 'node:fs';

const net = new EventTarget();
const page = { addEventListener: net.addEventListener.bind(net), removeEventListener: net.removeEventListener.bind(net), isSecureContext: true };
globalThis.window = page;
globalThis.document = { hidden: true };
globalThis.addEventListener ??= page.addEventListener;
globalThis.removeEventListener ??= page.removeEventListener;
await import('../src/patience.js');
Object.assign(page, { WaveglassPatience: globalThis.WaveglassPatience, WaveglassRemoteKeys: { after: () => '' }, WaveglassRadioRows: () => () => {} });
await import('../src/remote.js');

/** An element of the page: what stands in it, and nothing else. */
const elements = {};
const $ = (id) => (elements[id] ??= { textContent: '', value: '', checked: false, dataset: {}, classList: { toggle() {} }, addEventListener() {} });
const SDP = 'v=0\r\na=fingerprint:sha-256 AA\r\na=candidate:1 1 udp 1 192.0.2.1 9 typ srflx\r\n';

/** The browser's connection; `how` says what it does and when. */
function peer(how, asked) {
  return class {
    constructor() { Object.assign(this, { connectionState: 'new', iceConnectionState: 'new', iceGatheringState: 'new' }); }
    createDataChannel() {
      const ch = { readyState: 'connecting', close() {}, send(text) {
        const { n, do: what } = JSON.parse(text);
        asked.push(what);
        if (!how.dumb) queueMicrotask(() => ch.onmessage({ data: JSON.stringify({ n, ok: what === 'hello' ? { radio: { id: 'attic' }, tune: true } : {} }) }));
      } };
      this.api = ch;
      return ch;
    }
    createOffer() { return Promise.resolve({}); }
    async setLocalDescription() {
      this.localDescription = { sdp: how.nameless ? SDP.replace('srflx', 'host') : SDP };
      if (how.gathers === 'at once') this.gathered();
      else setTimeout(() => this.gathered(), how.gathers ?? 10);
    }
    gathered() { this.iceGatheringState = 'complete'; this.onicegatheringstatechange?.(); }
    async setRemoteDescription() {
      if (how.opens === 'at once') this.opens();
      else if (how.opens) setTimeout(() => this.opens(), how.opens);
      else if (how.stands) setTimeout(() => this.stands(), 50);
      if (how.fails) setTimeout(() => { this.connectionState = 'failed'; this.onconnectionstatechange(); }, how.fails);
    }
    stands() {
      this.iceConnectionState = 'connected';
      this.oniceconnectionstatechange?.();
      this.connectionState = 'connected';
      this.onconnectionstatechange();
    }
    opens() { this.stands(); this.api.readyState = 'open'; this.api.onopen?.(); }
    getStats() { return Promise.resolve(new Map([[1, { type: 'candidate-pair', nominated: true, state: 'succeeded', currentRoundTripTime: 0 }]])); }
    close() { this.api.readyState = 'closed'; }
  };
}

/** A call to the radio `attic` over such a connection, while another radio plays: what the page says of it, what the
 *  radio was asked, and how long it took in ms. */
async function call(how) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  $('remote-state').textContent = '';
  const asked = [];
  const joined = [];
  globalThis.RTCPeerConnection = peer(how, asked);
  globalThis.localStorage = { getItem: () => '' };
  globalThis.fetch = async (url) => ({ ok: true, json: async () => (/\/call$/.test(url) ? { sdp: SDP } : { radios: [] }) });
  AbortSignal.timeout = () => undefined;
  const remotes = page.WaveglassRemotes({ $, config: { rendezvous: 'http://meeting.test', stun: ['stun:x'] }, say: (text, ...more) => text.replace(/\{(\d)\}/g, (_, i) => more[i - 1]),
    word: (w) => w, heard: (w) => w, danger() {}, select: () => new AbortController().signal, join: async (s) => { joined.push(s.remote); }, leave: async () => {}, wants: () => null, changed() {} });
  let over = false;
  const done = remotes.choose('attic').then((ok) => { over = true; return ok; });
  // a first call that fails is made again after a pause: only the first is of interest here
  let ms = 0;
  for (; !over && ms < 40000 && !/^could not/.test($('remote-state').textContent); ms += 10) {
    for (let i = 0; i < 30; i++) await Promise.resolve();
    await new Promise((r) => { setImmediate(r); });
    mock.timers.tick(10);
  }
  mock.timers.reset();
  return { ok: over && await done, joined, asked, ms, said: $('remote-state').textContent };
}

const NO_WAY = 'no direct way to that radio: both networks keep it closed';
const SILENT = 'the radio did not answer';

test('a channel that opens after the page took the answer is asked at once', async () => {
  const got = await call({ opens: 200 });
  assert.deepEqual([got.ok, got.joined, got.asked], [true, ['attic'], ['hello', 'status']]);
  assert.ok(got.ms < 1000, `${got.ms} ms`);
});
test('a channel that is open before the page is told its answer was taken is asked as well', async () => {
  const got = await call({ opens: 'at once' });
  assert.deepEqual([got.ok, got.joined, got.asked], [true, ['attic'], ['hello', 'status']], got.said);
  assert.ok(got.ms < 1000, `${got.ms} ms`);
});
test('ways that are all found before the page is told its offer stands are not waited for', async () => {
  const got = await call({ opens: 200, nameless: true, gathers: 'at once' });
  assert.equal(got.ok, true);
  assert.ok(got.ms < 1000, `${got.ms} ms`);
});
test('two networks that let nothing through are named only when no connection stood', async () => {
  for (const how of [{}, { fails: 500 }]) assert.match((await call(how)).said, new RegExp(`: ${NO_WAY}`));
});
test('a connection that stands without its channel, or a radio that is asked and silent, is named as that', async () => {
  for (const how of [{ stands: true }, { stands: true, fails: 500 }, { opens: 200, dumb: true }]) {
    const { said } = await call(how);
    assert.match(said, new RegExp(`: ${SILENT}`), JSON.stringify(how));
    assert.doesNotMatch(said, /network/);
  }
});
test('each of these reasons stands in both languages', () => {
  const cs = JSON.parse(readFileSync(new URL('../i18n/cs.json', import.meta.url), 'utf8')).messages;
  for (const why of [NO_WAY, SILENT]) assert.ok(cs[why], why);
});

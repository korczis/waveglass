// What a link asked of a radio far away and the card that says it (src/offer.js), every line and branch, over the
// page's own HTML in jsdom. The same card on a real radio in a real browser: test/remote.cjs.
// Run: node --test test/offer.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''));
globalThis.window = window;
await import('../src/offer.js');
const { asked, place, stands, otherwise, address } = window.WaveglassOffer;
const $ = (id) => window.document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const seen = () => !$('offer').classList.contains('hidden');
const shown = (hz) => `${(hz / 1e6).toFixed(3)} MHz`;
const ASK = { id: 'attic', query: 'remote=attic&f=100.5', tune: { freq: 100.5e6 } };
const HERE = { freq: 98e6, rate: 8e6, listen: 99.1e6, mode: 'wfm' };
const THERE = { ...HERE, listen: 99.5e6 };
const SCAN = { kind: 'scan' };
let went;
let takes;
let ended;
let others;
let after;
let at;
let offer;
beforeEach(() => {
  for (const id of ['offer-yes', 'offer-no']) $(id).replaceWith($(id).cloneNode(true));
  [went, takes, ended, others] = [[], async () => true, 0, []];
  [after, at] = [[], true];
  offer = window.WaveglassOffer({ $, say, shown, there: () => at, arrived: (ask) => after.push(['arrived', ask]), again: (ask) => after.push(['again', ask]), go: (ask) => { went.push(ask); return takes(); }, ended: (passed) => { ended += 1; others.push(passed); } });
  offer.hide();
});
const press = async () => { $('offer-yes').click(); await new Promise(setImmediate); };

// the radio shown, with four of the page's modules in little
const FM = { id: 'fm', label: 'FM broadcast', audible: true, from: 87.5e6, to: 108e6, at: { freq: 98e6, listen: 0 }, mode: 'wfm' };
const AIR = { id: 'air', label: 'Airband', audible: true, from: 118e6, to: 137e6, at: { freq: 127e6, listen: 121.5e6 }, mode: 'am' };
const ISM = { id: 'ism', label: 'Devices', audible: false, from: 433.05e6, to: 434.79e6, at: { freq: 433.92e6, listen: 0 }, mode: 'nfm' };
const FAR = { id: 'far', label: 'Too high', audible: true, from: 9e9, to: 9.1e9, at: null, mode: 'am' };
const BANDS = [FM, AIR, ISM, FAR];
const ON = { range: [1e6, 6e9], opens: (b) => b.at, edges: ({ from, to }) => ({ from, to }), its: (b) => b.mode, word: (s) => s, shown,
  bandAt: (hz, module) => BANDS.find((b) => b.id === module) || BANDS.find((b) => b.from <= hz && hz <= b.to), brief: (m) => (m === undefined || m === 'qpsk' ? '' : m.toUpperCase()) };
const link = (tune, more = {}) => ({ module: '', hand: false, step: null, tune, ...more });
const placed = (tune, more) => place(asked('attic', link(tune, more), undefined, ''), ON);

test('a link asks for a frequency with its receiver, else for a module, else for nothing', () => {
  assert.deepEqual(asked('attic', link({ freq: 98e6, rate: 8e6, listen: 100.5e6, mode: 'nfm', width: 0 }, { module: 'fm', hand: true, step: 5000 }), FM, 'q'),
    { id: 'attic', query: 'q', module: 'fm', hand: true, step: 5000, tune: { freq: 98e6, listen: 100.5e6, mode: 'nfm' } }, 'its rate and its gains are left to who listens there');
  assert.deepEqual(asked('attic', link({ mode: 'am' }), AIR, 'q'), { id: 'attic', query: 'q', band: AIR });
  assert.equal(asked('attic', link({ mode: 'am' }), undefined, 'q'), null);
});

test('what the card names is what the radio is asked for', () => {
  // the frequency wins over the middle of the module beside it, with the module's receiver
  for (const tune of [{ freq: 100.5e6 }, { listen: 100.5e6 }, { freq: 98e6, listen: 100.5e6, mode: 'am', width: 8000 }]) {
    assert.deepEqual(placed(tune, { module: 'fm' }), { hz: 100.5e6, mode: 'wfm', band: FM, name: '100.500 MHz, WFM', tuning: { listen: 100.5e6 }, receiver: {} });
  }
  assert.deepEqual(placed({ freq: 100.5e6, mode: 'nfm', width: 12500 }, { hand: true }).receiver, { mode: 'nfm', width: 12500 }, 'a receiver picked by hand is taken');
  assert.deepEqual(placed({ freq: 100.5e6, mode: 'wfm', width: 150e3 }).receiver, { mode: 'wfm', width: 150e3 }, 'and so is the width of the band\'s own');
  const looked = placed({ freq: 433.5e6 });
  assert.deepEqual([looked.tuning, looked.name], [{ freq: 433.5e6, listen: 0 }, '433.500 MHz, NFM']);
  assert.deepEqual(placed({ listen: 433.5e6 }).tuning, { listen: 433.5e6 });
  const nowhere = placed({ freq: 300e6, mode: 'qpsk' });
  assert.deepEqual([nowhere.band, nowhere.mode, nowhere.name, nowhere.receiver], [null, 'qpsk', '300.000 MHz', { mode: 'qpsk' }]);
  assert.deepEqual([placed({ freq: 5e5 }), placed({ freq: 7e9 })], [{ hz: 0 }, { hz: 0 }]);
  const module = (band) => place({ id: 'attic', band }, ON);
  assert.deepEqual(module(AIR), { hz: 121.5e6, mode: 'am', band: AIR, name: 'Airband', from: 118e6, to: 137e6 });
  assert.equal(module(ISM).hz, 433.92e6);
  assert.deepEqual(module(FAR), { hz: 0 });
});

test('a radio that is there already has nothing to be asked', () => {
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const now = { freq: 98e6, listen: 100.5e6, mode: 'wfm' };
  assert.deepEqual([{ hz: 100.5e6, mode: 'WFM' }, { hz: 100.5e6 }, { hz: 100.5e6, mode: 'nfm' }, { hz: 98e6, mode: 'wfm' }].map((its) => stands(its, now, same)), [true, true, false, false]);
  const air = place({ id: 'attic', band: AIR }, ON);
  assert.deepEqual([{ freq: 124e6, listen: 125.2e6, mode: 'am' }, { freq: 124e6, listen: 0, mode: 'am' }, { freq: 124e6, listen: 125.2e6, mode: 'nfm' }, HERE, { freq: 138e6, listen: 0, mode: 'am' }]
    .map((n) => stands(air, n, same)), [true, true, false, false, false], 'a module is anywhere in its band');
});

test('a person tunes a radio otherwise, its own job does not', () => {
  const [mode, centre, rate] = [{ ...HERE, mode: 'nfm' }, { ...HERE, freq: 90e6 }, { ...HERE, rate: 2e6 }];
  const by = (job) => [HERE, THERE, mode, centre, rate].map((now) => otherwise(HERE, now, job));
  assert.deepEqual(by(null), [false, true, true, true, true]);
  assert.deepEqual(by(SCAN), [false, false, false, false, false]);
  assert.deepEqual(by({ kind: 'watch' }), [false, true, true, false, false], 'only the job moves the centre of a radio at work');
});

test('what a link asked is said, and one press goes there once', async () => {
  offer.asks(ASK);
  assert.deepEqual([seen(), offer.of('attic'), offer.of('cellar'), offer.open()], [false, ASK, null, ASK], 'it waits for its radio, and is no other one\'s');
  offer.show('100.500 MHz, WFM', HERE, null);
  assert.equal($('offer-text').textContent, 'The link asked for 100.500 MHz, WFM. This radio stays at 99.100 MHz until you press: others may be listening to it.');
  assert.deepEqual([$('offer-yes').textContent, $('offer-no').textContent, seen(), went, ended], ['Tune to 100.500 MHz, WFM', 'Leave it', true, [], 0], 'showing it tunes nothing');
  await press();
  assert.deepEqual([went, seen(), offer.of('attic'), ended], [[ASK], false, null, 1]);
  offer.show('100.500 MHz, WFM', HERE, null);
  offer.end();
  assert.deepEqual([seen(), ended], [false, 1], 'answered once, it is not asked again');
});

test('a radio that did not take it can be asked again', async () => {
  offer.asks(ASK);
  offer.show('it', HERE, null);
  let answer;
  takes = () => new Promise((yes) => { answer = yes; });
  $('offer-yes').click();
  assert.deepEqual([$('offer-yes').disabled, seen()], [true, true], 'one press, one tuning');
  answer(false); // its connection is just renewed
  await new Promise(setImmediate);
  assert.deepEqual([$('offer-yes').disabled, seen(), offer.of('attic')], [false, true, ASK]);
  // tuned by it, the page has ended the card before the answer comes here, and another link's stays
  takes = async () => { offer.end(); offer.asks({ ...ASK, id: 'cellar' }); return true; };
  await press();
  assert.equal(offer.of('cellar').id, 'cellar');
});

test('while another card asks about it, it waits: refused there it comes back, and is never lost', async () => {
  offer.asks(ASK);
  offer.show('it', HERE, null);
  assert.equal(offer.passed(), null);
  takes = async () => 'asks';
  await press();
  assert.deepEqual([seen(), offer.passed(), offer.open(), ended], [false, ASK, ASK, 0]);
  offer.show('it', HERE, null); // the take-over failed
  assert.deepEqual([seen(), offer.passed()], [true, null]);
  await press();
  offer.moved({ ...HERE, freq: 88e6 }, SCAN);
  assert.equal(offer.passed(), ASK, 'its job goes on');
  offer.moved(THERE, null); // somebody else took the radio over
  assert.deepEqual([offer.passed(), ended, others], [null, 1, [true]], 'the other card is told to go as well');
  offer.asks(ASK);
  offer.pass(HERE); // asked for with the key, before any card
  offer.moved(THERE, null);
  assert.deepEqual([offer.open(), ended], [null, 2]);
});

test('a take-over that goes through brings what the link asked with it, though its own tuning ends the question', async () => {
  const ask = () => { offer.asks(ASK); offer.show('it', HERE, SCAN); offer.pass(); };
  const tunes = async () => { offer.moved(THERE, null); return true; }; // as src/app.js tells it, before the answer is here
  ask();
  assert.equal(await offer.through(tunes), true);
  assert.deepEqual([after, offer.open(), ended], [[['arrived', ASK]], null, 1]);
  ask();
  await offer.through(async () => true); // it stood there already
  assert.deepEqual([after.length, offer.open()], [2, null]);
  [after, at] = [[], false];
  ask();
  await offer.through(tunes);
  assert.deepEqual(after, [], 'the reader dialled elsewhere meanwhile: the module is not for that place');
  ask();
  assert.equal(await offer.through(async () => false), false);
  assert.deepEqual([after, offer.passed()], [[['again', ASK]], ASK]);
  after = [];
  await offer.through(async () => { offer.moved(THERE, null); return false; });
  assert.deepEqual([after, offer.open()], [[], null], 'somebody else tuned while it failed');
  offer.asks(ASK);
  offer.show('it', HERE, SCAN);
  await offer.through(async () => true);
  assert.deepEqual([after, offer.open()], [[], ASK], 'the other card asked about something else');
});

test('what is read aloud is written once, however often a scan moves on', async () => {
  offer.asks(ASK);
  offer.show('it', HERE, SCAN);
  let written = 0;
  const watch = new window.MutationObserver((all) => { written += all.length; });
  watch.observe($('offer-text'), { childList: true, characterData: true, subtree: true });
  for (const freq of [90e6, 98e6, 106e6]) offer.moved({ ...HERE, freq }, SCAN);
  await new Promise(setImmediate);
  watch.disconnect();
  assert.equal(written, 0);
});

test('dismissed, nothing is tuned', () => {
  offer.asks(ASK);
  offer.show('it', HERE, null);
  $('offer-no').click();
  assert.deepEqual([went, seen(), offer.of('attic'), ended], [[], false, null, 1]);
});

test('it ends when somebody tunes the radio otherwise, and not by anything else', () => {
  offer.asks(ASK);
  offer.moved(THERE, null);
  assert.equal(offer.of('attic'), ASK, 'before it was offered, the radio may go where it likes');
  offer.show('it', HERE, null);
  offer.moved({ ...HERE, gains: { lna: 8 } }, null);
  assert.equal(seen(), true, 'a gain is no other tuning');
  offer.moved(THERE, null);
  assert.deepEqual([seen(), offer.of('attic')], [false, null]);
});

test('a scan goes on under it, until somebody takes the radio from its job', () => {
  offer.asks(ASK);
  offer.show('it', HERE, SCAN);
  assert.equal($('offer-text').textContent, 'The link asked for it. This radio scans for its job, and goes there only when you press.');
  for (const freq of [106e6, 88e6]) offer.moved({ ...HERE, freq, listen: 0 }, SCAN);
  assert.equal(seen(), true);
  offer.moved({ ...HERE, freq: 88e6, listen: 0 }, null);
  assert.match($('offer-text').textContent, /stays at 88\.000 MHz until/, 'its job waits, and nobody has tuned yet');
  offer.moved(HERE, null);
  assert.equal(seen(), false);
});

test('without the key it waits, and a radio that came back elsewhere is not asked again', () => {
  offer.asks(ASK);
  offer.show('it', HERE, null);
  offer.hide();
  assert.deepEqual([seen(), offer.of('attic')], [false, ASK]);
  offer.show('it', HERE, null);
  assert.equal(seen(), true);
  offer.show('it', THERE, null);
  assert.deepEqual([seen(), offer.of('attic')], [false, null]);
});

test('the address says what the link asked until it is answered, with the page\'s own views as they are now', () => {
  const page = new URLSearchParams('remote=attic&f=98&listen=99.1&m=wfm&sr=8&module=fm&max=1&lang=cs');
  const query = new URLSearchParams('remote=attic&f=100.5&hand=1&m=nfm&explain=1&p.squelch=20');
  assert.equal(String(address(page, { ...ASK, query })), 'remote=attic&f=100.5&hand=1&m=nfm&p.squelch=20&lang=cs&max=1');
  // while the radio is still called, the page shows its own and names no radio far away: the question is still about that one
  assert.equal(address(new URLSearchParams('f=98&m=wfm'), { ...ASK, query }).get('remote'), 'attic');
});

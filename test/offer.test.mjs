// The card that says what a link asked of a radio far away (src/offer.js), every line and branch, over the page's own
// HTML in jsdom. The same card on a real radio in a real browser: test/remote.cjs. Run: node --test test/offer.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''));
globalThis.window = window;
await import('../src/offer.js');
const $ = (id) => window.document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const seen = () => !$('offer').classList.contains('hidden');
const ASK = { id: 'attic', tune: { freq: 100.5e6 } };
const CARD = { name: '100.500 MHz, WFM', at: '99.100', tuning: 'as it stood' };
let went;
let offer;
beforeEach(() => {
  for (const id of ['offer-yes', 'offer-no']) $(id).replaceWith($(id).cloneNode(true));
  went = [];
  offer = window.WaveglassOffer({ $, say, go: (ask) => went.push(ask) });
  offer.end();
});

test('what a link asked is said, and one press goes there once', () => {
  offer.asks(ASK);
  assert.deepEqual([seen(), offer.of('attic'), offer.of('cellar')], [false, ASK, null], 'it waits for its radio, and is no other one\'s');
  offer.show(CARD);
  assert.equal($('offer-text').textContent, 'The link asked for 100.500 MHz, WFM. This radio stays at 99.100 MHz until you press: others may be listening to it.');
  assert.deepEqual([$('offer-yes').textContent, $('offer-no').textContent, seen(), went], ['Tune to 100.500 MHz, WFM', 'Leave it', true, []], 'showing it tunes nothing');
  $('offer-yes').click();
  assert.deepEqual([went, seen(), offer.of('attic')], [[ASK], false, null]);
  offer.show(CARD);
  assert.equal(seen(), false, 'answered once, it is not asked again');
});

test('dismissed, nothing is tuned', () => {
  offer.asks(ASK);
  offer.show(CARD);
  $('offer-no').click();
  assert.deepEqual([went, seen(), offer.of('attic')], [[], false, null]);
});

test('it ends when the radio is tuned otherwise, and not by anything else', () => {
  offer.asks(ASK);
  offer.moved('elsewhere');
  assert.equal(offer.of('attic'), ASK, 'before it was offered, the radio may go where it likes');
  offer.show(CARD);
  offer.moved(CARD.tuning);
  assert.equal(seen(), true, 'a gain is no other tuning');
  offer.moved('elsewhere');
  assert.deepEqual([seen(), offer.of('attic')], [false, null]);
});

test('without the key it waits, and a radio that came back elsewhere is not asked again', () => {
  offer.asks(ASK);
  offer.show(CARD);
  offer.hide();
  assert.deepEqual([seen(), offer.of('attic')], [false, ASK]);
  offer.show(CARD);
  assert.equal(seen(), true);
  offer.show({ ...CARD, tuning: 'elsewhere' });
  assert.deepEqual([seen(), offer.of('attic')], [false, null]);
});

test('a radio that is there already has nothing to be asked', () => {
  const { stands } = window.WaveglassOffer;
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const now = { hz: 100.5e6, mode: 'wfm' };
  assert.deepEqual([{ hz: 100.5e6, mode: 'WFM' }, { hz: 100.5e6 }, { hz: 100.5e6, mode: 'nfm' }, { hz: 99e6, mode: 'wfm' }].map((its) => stands(its, now, same)), [true, true, false, false]);
});

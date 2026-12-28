// The way from the frequency to the view (src/band-path.js): its words, and its steps in a page.
// Run: node --test test/band-path.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/band-path.js';

const { steps, create } = globalThis.WaveglassBandPath;
const say = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[i - 1]);
const WORDS = { say, word: (t) => t };
const AIR = { hz: 121.5e6, by: 'channel', name: 'Emergency', band: { label: 'Airband', about: 'Pilots.' }, receiver: 'AM', own: '', hears: true, decoders: [], panels: ['Activity', 'Log'], open: 'Activity' };
const of = (more) => Object.fromEntries(steps({ ...AIR, ...more }, WORDS).map((s) => [s.key, s]));

test('five steps say what the frequency led to', () => {
  assert.deepEqual(steps(AIR, WORDS).map((s) => [s.title, s.value, !!s.off]), [['Frequency, MHz', '121.500 · Emergency', false], ['Module', 'Airband', false],
    ['Receiver', 'AM', true], ['Decoder', 'not needed', true], ['View', 'Activity', false]]);
});
test('a dial between two kilohertz is shown whole', () => {
  assert.deepEqual([14285500, 7100050, 3699999, 100e6].map((hz) => of({ hz, by: 'part' }).frequency.value), ['14.2855', '7.10005', '3.699999', '100.000']);
});
test('the module says why it was chosen, each way in its own words', () => {
  const said = ['named', 'opened', 'channel', 'part', 'range', 'view', ''].map((by) => of({ by }).module.says);
  assert.equal(new Set(said).size, 7);
  assert.match(said[2], /channel Emergency/);
  const none = of({ by: '', name: '', band: undefined });
  assert.deepEqual([none.module.value, none.module.off, none.frequency.value], ['general', undefined, '121.500']);
});
test('another receiver than the module uses is shown and can be put right', () => {
  const { receiver } = of({ receiver: 'NFM', own: 'AM' });
  assert.deepEqual([receiver.value, receiver.warn, receiver.off], ['NFM → AM', true, undefined]);
  const look = of({ hears: false, receiver: 'Look' }).receiver;
  assert.deepEqual([look.value, look.off], ['spectrum', true]);
  assert.match(look.says, /^Nothing is made into sound/);
  const points = of({ hears: false, draws: true, receiver: 'QPSK' }).receiver;
  assert.deepEqual([points.value, points.says], ['QPSK', 'It turns the signal into points, in QPSK, and there is nothing to hear.']);
  assert.equal(of({ hears: false, receiver: 'Look', own: 'AM' }).receiver.value, 'spectrum → AM');
});
test('one decoder is named, more are counted, and the sentence names them', () => {
  assert.equal(of({ decoders: ['Mode S'] }).decoder.value, 'Mode S');
  const two = of({ decoders: ['EV1527', 'Nexus-TH'] }).decoder;
  assert.equal(two.value, '2 protocols');
  assert.match(two.says, /EV1527, Nexus-TH/);
  const names = Array.from({ length: 9 }, (_, i) => `D${i}`);
  assert.match(of({ decoders: names.slice(1) }).decoder.says, /: D1, D2, D3, D4, D5, D6, D7, D8\./);
  assert.match(of({ decoders: names }).decoder.says, /: D0, D1, D2, D3 and 5 more\./, 'of many a few are named');
  assert.equal(of({ panels: ['Log'] }).view.off, true);
});
test('a step explains itself while pointed at or focused, and acts when there is something to do', () => {
  const { document, Event } = new JSDOM('<ol></ol><p></p>').window;
  const did = [];
  const act = Object.fromEntries(['frequency', 'module', 'receiver', 'decoder', 'view'].map((k) => [k, () => did.push(k)]));
  const about = document.querySelector('p');
  const path = create({ root: document.querySelector('ol'), about, ...WORDS, act });
  path.paint(AIR);
  const chip = (k) => document.querySelector(`[data-step="${k}"]`);
  const on = (k, type) => chip(k).dispatchEvent(new Event(type));
  assert.equal(about.textContent, 'Pilots.');
  on('module', 'mouseenter');
  assert.match(about.textContent, /channel Emergency/);
  path.paint({ ...AIR, by: 'opened' });
  assert.match(about.textContent, /You opened/, 'it follows what changes meanwhile');
  on('module', 'mouseleave');
  assert.equal(about.textContent, 'Pilots.');
  on('decoder', 'focus');
  assert.match(about.textContent, /Nothing sent here/);
  on('decoder', 'blur');
  for (const k of Object.keys(act)) on(k, 'click');
  assert.deepEqual(did, ['frequency', 'module', 'view']);
  const before = chip('module');
  path.paint({ ...AIR, band: undefined, by: '', receiver: 'NFM', own: 'AM' });
  assert.equal(chip('module'), before, 'a repaint keeps the focus');
  assert.deepEqual([chip('receiver').dataset.warn, chip('module').getAttribute('aria-disabled')], ['true', 'false']);
  assert.match(about.textContent, /general one/);
});

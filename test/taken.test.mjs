// The card for a radio that works for its job (src/taken.js), every line and branch, over the page's own HTML in jsdom.
// The same card on a real server and in a real browser: test/many.cjs. Run: node --test test/taken.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';

const at = (f) => new URL(`../${f}`, import.meta.url);
const { states } = JSON.parse(readFileSync(at('test/job-states.json'), 'utf8'));
const { window } = new JSDOM(readFileSync(at('src/index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''));
globalThis.window = window;
await import('../src/taken.js');
const $ = (id) => window.document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const REFUSED = 'this radio works for its job watch: take it over first, with take';
const { held } = states.paused;
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: (held.until - 3600) * 1000 });

const seen = () => !$('taken').classList.contains('hidden');
const text = () => $('taken-text').textContent;
const offers = () => ['taken-yes', 'taken-no'].filter((id) => !$(id).classList.contains('hidden')).map((id) => $(id).textContent);
let did;
let picked;
let card;
beforeEach(() => {
  for (const id of ['taken-yes', 'taken-no']) $(id).replaceWith($(id).cloneNode(true));
  did = [];
  picked = [];
  card = window.WaveglassTaken({ $, say, word: String, tune: (u, hand) => { did.push(['tune', u]); picked.push(hand); }, give: () => did.push(['give']), ask: () => did.push(['ask']), left: () => did.push(['left']),
    harmless: ({ volts, ...rest }) => rest });
  card.leave();
});

test('a tuning the job stands in the way of is offered again, as a take-over', () => {
  assert.equal(card.refused('freq must be within 1..2 Hz', { freq: 3 }), false);
  assert.equal(seen(), false);
  assert.equal(card.refused(REFUSED, { freq: 98e6 }, true), true);
  assert.match(text(), /works for its job watch\. Take it over\?/);
  assert.deepEqual(offers(), ['Take over', 'Leave it']);
  $('taken-yes').click();
  assert.deepEqual([did, seen()], [[['tune', { freq: 98e6, take: 'page' }]], false]);
  assert.deepEqual(picked, [true], 'a receiver picked by hand is so after the take-over too');
  card.refused('this radio works for its job later-kind: take it over first, with take', { freq: 98e6, volts: true });
  assert.match(text(), /works for its job later-kind\./, 'a kind this page does not know');
  $('taken-yes').click();
  assert.deepEqual(did.at(-1), ['tune', { freq: 98e6, take: 'page' }], 'an old voltage is not sent again');
  card.refused(REFUSED, { freq: 98e6 });
  $('taken-no').click();
  assert.deepEqual([did.length, did.at(-1), seen()], [3, ['left'], false], 'left alone, nothing is sent');
  const alone = window.WaveglassTaken({ $, say, word: String, tune() {}, give() {}, ask() {}, harmless: (u) => u });
  alone.refused(REFUSED, { freq: 98e6 });
  $('taken-no').click();
  assert.equal(seen(), false, 'and nobody has to be told');
  card.refused(REFUSED, { freq: 98e6 });
  card.drop();
  assert.equal(seen(), false, 'settled otherwise, the question goes');
  card.show(states.paused);
  card.drop();
  assert.equal(seen(), true, 'who has the radio stays said');
  card.leave();
});

test('a job keeps the band and the gain only while it is what the radio does', () => {
  const { works } = window.WaveglassTaken;
  assert.deepEqual(Object.entries(states).filter(([, job]) => works(job)).map(([state]) => state).sort(), ['running', 'starting']);
  assert.deepEqual([works(null), works(undefined)], [false, false]);
});

test('each kind of job the server has is said in the words of the page, not by its id', () => {
  const kinds = readFileSync(at('native/server/jobs.rs'), 'utf8').match(/static KINDS[^;]*;/)[0].matchAll(/&(\w+)::KIND/g);
  const strange = [];
  const other = window.WaveglassTaken({ $, say, word: (id) => { strange.push(id); return id; }, tune() {}, give() {}, ask() {}, harmless: (u) => u });
  const said = [...kinds].map(([, kind]) => { other.refused(`this radio works for its job ${kind}: `, {}); return kind; });
  assert.deepEqual([said, strange], [['watch', 'decode', 'scan', 'listen'], []]);
});

test('who has the radio and for how long is said, looked at again, kept or given back', () => {
  card.show(states.running);
  assert.equal(seen(), false);
  card.show(states.paused);
  assert.equal(text(), 'Somebody at a page of this server has this radio; its job watch waits. It goes back in 60 min, or when nobody listens.');
  assert.deepEqual(offers(), ['Keep it', 'Give back']);
  assert.equal($('taken').classList.contains('border-warning'), false);
  mock.timers.tick(10_000);
  assert.deepEqual(did, [['ask']]);
  mock.timers.tick(10_000);
  assert.deepEqual(did, [['ask'], ['ask']], 'also when the first answer never came');
  card.show({ ...states.paused, held: { by: 'a later word', until: Date.now() / 1000 + 290 } });
  assert.match(text(), /^a later word has this radio.* in 5 min/);
  assert.ok($('taken').classList.contains('border-warning'), 'the last minutes are told apart');
  // the server's clock is an hour ahead of this one: the minutes are counted by the server's
  card.show({ ...states.paused, held: { by: 'agent', until: Date.now() / 1000 + 3600 + 600 } }, Date.now() / 1000 + 3600);
  assert.match(text(), /^An agent has this radio.* in 10 min/);
  card.show({ ...states.paused, held: { by: 'a later word', until: Date.now() / 1000 + 290 } });
  $('taken-yes').click();
  assert.deepEqual(did.at(-1), ['tune', { take: 'page' }]);
  card.show(states.paused);
  $('taken-no').click();
  assert.deepEqual([did.at(-1), seen()], [['give'], false]);
  card.show(states.starting);
  assert.equal(text(), 'The radio went back to its job watch.');
  assert.deepEqual(offers(), ['Close']);
  $('taken-no').click();
  assert.deepEqual([did.at(-1), seen()], [['give'], false], 'closing gives nothing back twice');
  assert.equal(did.filter(([what]) => what === 'give').length, 1);
});

test('a job that is gone, a question that stands, and another radio', () => {
  card.show(states.paused);
  card.show(undefined);
  assert.equal(text(), 'This radio has no job any more.');
  card.show(states.paused);
  card.refused(REFUSED, { freq: 1 });
  card.show(states.paused);
  assert.match(text(), /Take it over\?/, 'a look at the radio does not take the question away');
  card.show(states.running);
  assert.match(text(), /Take it over\?/);
  card.show(states.paused);
  card.leave();
  assert.equal(seen(), false);
  mock.timers.tick(60_000);
  assert.deepEqual(did, [], 'the radio before is not asked any more');
  assert.equal(window.WaveglassTaken.minutes(10, 20), 0);
  assert.deepEqual(['this radio works for its job scan: take it over', 'the connection ended', ''].map(window.WaveglassTaken.atWork), [true, false, false]);
});

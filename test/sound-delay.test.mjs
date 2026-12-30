// How far the sound runs behind, as the listener chooses (src/sound-delay.js), every line and branch, over the
// page's own HTML in jsdom. With real sound: test/e2e.cjs. Run: node --test test/sound-delay.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/sound-delay.js';
import '../src/board.js';

const { WaveglassDelays: DELAYS, WaveglassSoundDelay: soundDelay, WaveglassBoard } = globalThis;
const at = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = at('src/index.html').replace(/<script[\s\S]*?<\/script>/g, '');
const kept = new Map();
const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };

/** The page loaded: its rows, its board over what the browser keeps, and the player of the moment. */
function load() {
  const { document } = new JSDOM(html).window;
  const rows = document.querySelectorAll('input[name="sound-delay"]');
  const page = { document, rows, player: null, board: WaveglassBoard.create({ storage }) };
  page.delay = soundDelay({ rows, board: page.board, player: () => page.player });
  page.chosen = () => [...rows].filter((r) => r.checked).map((r) => r.value);
  page.player_ = () => { const told = []; page.player = { told, keep: (d) => told.push(d) }; return page.player; };
  return page;
}

test('the page offers every delay once, each with the seconds it begins with', () => {
  const { document, rows } = load();
  assert.deepEqual([...rows].map((r) => r.value), Object.keys(DELAYS));
  for (const r of rows) assert.ok(document.querySelector(`label[for="${r.id}"]`).textContent.includes(`(${DELAYS[r.value].least} s, `), r.value);
});
test('what is proven of the depths holds for the rooms the page has', () => { // the bounds proofs/Waveglass/Cushion.lean names
  for (const [name, { least, most, room }] of Object.entries(DELAYS)) assert.ok(least <= most && room > 0 && most + room < 4, name);
  assert.ok(DELAYS.short.room <= 0.15);
});
test('nothing chosen is Auto, and a player that starts is made with it', () => {
  const { chosen, delay } = load();
  assert.deepEqual([chosen(), delay.depth()], [['auto'], DELAYS.auto]);
});
test('a choice reaches the player that plays, the next one, and the page after a reload', () => {
  const page = load();
  const first = page.player_();
  page.document.getElementById('delay-short').click();
  assert.deepEqual([page.chosen(), first.told, page.delay.depth()], [['short'], [DELAYS.short], DELAYS.short]);
  // the radio was taken elsewhere: that player is gone, and the choice is made while none plays
  page.player = null;
  page.document.getElementById('delay-steady').click();
  assert.deepEqual([first.told.length, page.delay.depth()], [1, DELAYS.steady]);
  const again = load();
  assert.deepEqual([again.chosen(), again.delay.depth()], [['steady'], DELAYS.steady]);
});
test('what the page is told to forget goes back to Auto, in the row and in the sound', () => {
  const page = load();
  const plays = page.player_();
  page.board.forget();
  assert.deepEqual([page.chosen(), plays.told], [['auto'], [DELAYS.auto]]);
});
test('a delay nobody offers is not kept', () => {
  const { board, delay } = load();
  for (const v of ['long', 'toString', '', null, 3, ['short']]) assert.equal(board.set('delay', v), false, String(v));
  assert.equal(delay.depth(), DELAYS.auto);
});

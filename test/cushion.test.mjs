// How much audio the player keeps in hand (src/cushion.js). Run: node --test test/cushion.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/cushion.js';

const RATE = 48000;
const make = () => globalThis.WaveglassCushion(RATE);

test('it plays once the target is in hand, and then until it is dry', () => {
  const c = make();
  assert.equal(c.target(), 28800);
  assert.equal(c.ready(28799), false);
  assert.equal(c.ready(28800), true);
  assert.equal(c.ready(0), true, 'what is in hand is played out');
  c.dry();
  assert.equal(c.ready(28800), false, 'deeper now');
  assert.equal(c.ready(43200), true);
});
test('it deepens by half to its bound, and a calm minute lets it shrink to its start', () => {
  const c = make();
  for (let i = 0; i < 9; i++) c.dry();
  assert.equal(c.target(), 72000);
  c.played(RATE * 59);
  assert.equal(c.target(), 72000);
  c.played(RATE);
  assert.equal(c.target(), 64800);
  for (let i = 0; i < 40; i++) c.played(RATE * 60);
  assert.equal(c.target(), 28800);
});
test('a dry spell starts the calm minute again', () => {
  const c = make();
  c.played(RATE * 59);
  c.dry();
  c.played(RATE * 59);
  assert.equal(c.target(), 43200);
});
test('what is missing of the target is as deep as the target is now, and nothing of it is dropped again', () => {
  const c = make();
  assert.deepEqual([c.lack(0), c.lack(3840), c.lack(28800), c.lack(50000)], [28800, 24960, 0, 0]);
  c.dry();
  assert.equal(c.lack(28800), 14400);
  assert.equal(c.excess(3840 + c.lack(3840)), 0);
});
test('what is over the target and its room is dropped down to the target', () => {
  const c = make();
  assert.equal(c.excess(28800 + 24000), 0);
  assert.equal(c.excess(28800 + 24001), 24001);
});

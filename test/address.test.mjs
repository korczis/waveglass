// A radio at an address (src/address.js): what `choose` answers decides where the settings go that were
// chosen with it, one of which may put a voltage on an antenna. In a real browser: test/radios.cjs.
// Run: node --test test/address.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.window = globalThis;
globalThis.location = { protocol: 'http:', origin: 'http://page.example' };
window.WaveglassRadioRows = () => () => {};
await import('../src/address.js');

function bench(join) {
  let pending;
  const said = [];
  const kept = { radios: [] };
  const a = window.WaveglassAddresses({ say: (t) => t, heard: (t) => t, tell: (t) => said.push(t), calling() {}, failed() {},
    board: { get: (k) => kept[k], set: (k, v) => { kept[k] = v; }, on() {} },
    at: (url) => ({ url, status: async () => ({ station: url }) }),
    select: () => { if (pending) pending.abort(); pending = new AbortController(); return pending.signal; }, join });
  return { a, said };
}

test('it is the page\'s radio only when the page took it and nobody chose another meanwhile', async () => {
  const waits = new Map();
  const { a, said } = bench((source) => new Promise((done) => { waits.set(source.url, done); }));
  const slow = a.open('192.0.2.20');
  await new Promise(setImmediate);
  const next = a.open('192.0.2.21');
  await new Promise(setImmediate);
  waits.get('http://192.0.2.20:8073')(true); // the slow one is joined after the second was chosen
  assert.equal(await slow, false, 'what was set for it reaches no other radio');
  waits.get('http://192.0.2.21:8073')(true);
  assert.equal(await next, true);
  assert.equal(said.at(-1), '');
});
test('a radio the page did not take is not the page\'s', async () => {
  assert.equal(await bench(async () => false).a.open('192.0.2.20'), false);
  assert.equal(await bench(async () => true).a.open('no address at all'), false);
});
test('the page hears whether its reader asked for a radio, or it comes back to the last one by itself', async () => {
  const asked = [];
  const { a } = bench(async (source, status, by) => { asked.push([source.url, by]); return true; });
  await a.open('192.0.2.20');
  await a.choose('http://192.0.2.20:8073', false);
  assert.deepEqual(asked, [['http://192.0.2.20:8073', true], ['http://192.0.2.20:8073', false]]);
});

// How the page waits for a radio it cannot reach now (src/patience.js). Run: node --test test/patience.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/patience.js';

const { pause, final, nap, chance, NOT_IT, LONG } = globalThis.WaveglassPatience;

test('the pauses double to a quarter of a minute and stay there, however long it takes', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 5000].map((n) => pause(n, 0)), [1250, 2500, 5000, 10000, 15000, 15000, 15000]);
  assert.equal(pause(LONG, 0), pause(LONG + 1, 0));
});
test('chance takes a fifth off at most, so a radio that returns is not called by every page at once', () => {
  assert.deepEqual([pause(0, 999), pause(4, 999)], [1001, 12003]);
  for (let i = 0; i < 1000; i++) assert.ok(chance() >= 0 && chance() <= 999 && Number.isInteger(chance()));
});
test('a wrong key or a wrong call is not repeated; a radio that is away, full or busy is', () => {
  for (const e of [{ status: 400 }, { status: 401 }, { status: 403 }, { status: 429, message: 'this radio needs its key' }, new Error(NOT_IT)]) assert.equal(final(e), true, JSON.stringify(e));
  for (const e of [{ status: 503, message: 'that radio is not here now' }, { status: 429, message: 'as many listeners as this radio takes: try again later' }, { status: 502 }, new TypeError('Failed to fetch')]) assert.equal(final(e), false, JSON.stringify(e));
});
test('a pause ends when its time is up, or when the network is back', async () => {
  const net = new EventTarget();
  await nap(1, net);
  const t = performance.now();
  const waits = nap(60000, net);
  net.dispatchEvent(new Event('online'));
  await waits;
  assert.ok(performance.now() - t < 1000);
});
test('in the page, the network is the window', async () => {
  const net = new EventTarget();
  globalThis.addEventListener = net.addEventListener.bind(net);
  globalThis.removeEventListener = net.removeEventListener.bind(net);
  await nap(1);
});

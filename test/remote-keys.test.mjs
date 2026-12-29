// Which key for a radio over the internet the page keeps (src/remote-keys.js): a new one only once the radio
// confirmed it, and never the answer to an older question. Run: node --test test/remote-keys.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/remote-keys.js';

const { after } = globalThis.WaveglassRemoteKeys;
const current = { latest: 2, ticket: 2, candidate: 'B', verified: true, forget: false };

test('only a verified non-empty candidate changes a stored key', () => {
  for (const previous of ['', 'A']) {
    assert.equal(after(previous, current), 'B');
    assert.equal(after(previous, { ...current, verified: false }), previous);
    assert.equal(after(previous, { ...current, candidate: '' }), previous);
  }
});

test('a late reply cannot replace or resurrect a credential', () => {
  const stale = { ...current, ticket: 1 };
  const removed = after('A', { ...current, forget: true });
  assert.equal(removed, '');
  assert.equal(after(removed, stale), '');
  assert.equal(after('A', stale), 'A');
  assert.equal(after('A', { ...stale, forget: true }), 'A');
});

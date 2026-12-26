// The parts of the receiver are shown once the last of them is in the page. Run: node --test test/arrived.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('it shows the page and nothing else', async () => {
  const done = [];
  globalThis.document = { getElementById: (id) => ({ classList: { remove: (name) => done.push([id, name]) } }) };
  await import('../src/arrived.js');
  assert.deepEqual(done, [['main-content', 'max-lg:invisible']]);
});

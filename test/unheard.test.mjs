// What runs a receiver nobody hears (src/unheard.js), over sources the test holds. Its case in a page that
// has one: test/profiles.cjs. Run: node --test test/unheard.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.window = globalThis;
await import('../src/unheard.js');

/** A source of the page: it runs until it is told to end, or until the test ends it. */
function source() {
  const s = { started: 0, ended: false };
  s.make = () => (push, signal) => new Promise((resolve, reject) => {
    s.started += 1;
    s.push = push;
    s.fail = (e) => reject(e);
    s.end = resolve;
    signal.addEventListener('abort', () => { s.ended = true; reject(new Error('aborted')); });
  });
  return s;
}
const settled = () => new Promise((r) => { setImmediate(r); });

test('one source runs while its key is wanted, and ends when another or none is', async () => {
  const errors = [];
  const quiet = window.WaveglassUnheard((e) => errors.push(e.message));
  assert.equal(quiet.on, false);
  quiet.want(null, () => assert.fail('nothing is wanted'));
  const [a, b] = [source(), source()];
  quiet.want('a', a.make);
  quiet.want('a', () => assert.fail('it runs already'));
  assert.equal(a.push(new Float32Array(2)), undefined, 'a block of sound goes nowhere');
  assert.deepEqual([quiet.on, a.started], [true, 1]);
  quiet.want('b', b.make);
  await settled();
  assert.deepEqual([a.ended, quiet.on, b.started, errors], [true, true, 1, []], 'the first ended because it was told to');
  quiet.want(null);
  await settled();
  assert.deepEqual([b.ended, quiet.on, errors], [true, false, []]);
});
test('one that fails is said once and not begun again under its key', async () => {
  const errors = [];
  const quiet = window.WaveglassUnheard((e) => errors.push(e.message));
  const a = source();
  quiet.want('a', a.make);
  a.fail(new Error('the radio is gone'));
  await settled();
  quiet.want('a', a.make);
  assert.deepEqual([quiet.on, a.started, errors], [false, 1, ['the radio is gone']]);
  const b = source();
  quiet.want('b', b.make);
  b.end();
  await settled();
  assert.deepEqual([quiet.on, errors.length], [false, 1], 'one that ends by itself is no failure');
});

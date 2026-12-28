// The recorder of the browser suites (test/browser-coverage.cjs) beside a page of its own making.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';

const { record, join } = createRequire(import.meta.url)('./browser-coverage.cjs');

/** A page whose Workers answer as `answer` says; null is no answer at all. */
function fakePage(answer) {
  const cdp = new EventEmitter();
  const asked = [];
  cdp.send = async (method, { sessionId, message } = {}) => {
    if (method !== 'Target.sendMessageToTarget') return;
    const { id, method: what } = JSON.parse(message);
    asked.push(what);
    const said = answer(what);
    if (said) setImmediate(() => cdp.emit('Target.receivedMessageFromTarget', { sessionId, message: JSON.stringify({ id, ...said }) }));
  };
  const browser = { newContext() {} };
  const context = { browser: () => browser, exposeBinding() {}, addInitScript() {}, newCDPSession: async () => cdp };
  const page = { context: () => context, coverage: { startJSCoverage() {}, stopJSCoverage: async () => [] }, goto: async (url) => url, reload: async () => 'again' };
  return { page, cdp, asked };
}
const worker = { sessionId: 'w1', targetInfo: { type: 'worker' } };

test('a Worker that ends while it is asked holds up no navigation', { timeout: 10000 }, async () => {
  const { page, cdp, asked } = fakePage((what) => (what === 'Profiler.takePreciseCoverage' ? null : {}));
  const recorder = await record(page);
  cdp.emit('Target.attachedToTarget', worker);
  const arrived = page.goto('next');
  assert.ok(asked.includes('Profiler.takePreciseCoverage'), 'the Worker was asked');
  cdp.emit('Target.detachedFromTarget', { sessionId: 'another' });
  cdp.emit('Target.detachedFromTarget', { sessionId: 'w1' });
  assert.equal(await arrived, 'next');
  assert.deepEqual(await recorder.stop(), {});
});

test('a Worker that answers is waited for', { timeout: 10000 }, async () => {
  const { page, cdp } = fakePage((what) => (what === 'Profiler.takePreciseCoverage' ? { result: { result: [] } } : {}));
  const recorder = await record(page);
  cdp.emit('Target.attachedToTarget', worker);
  assert.equal(await page.reload(), 'again');
  await recorder.stop();
});

test('a line that ran in one page ran, and no line of any page is lost', () => {
  const one = { 'src/a.js': { covered: [1, 10], uncovered: [2, 3] }, 'src/b.js': { covered: [1], uncovered: [] } };
  const two = { 'src/a.js': { covered: [2], uncovered: [1, 4] }, 'src/c.js': { covered: [], uncovered: [7] } };
  assert.deepEqual(join([one, two]), { 'src/a.js': { covered: [1, 2, 10], uncovered: [3, 4] }, 'src/b.js': { covered: [1], uncovered: [] }, 'src/c.js': { covered: [], uncovered: [7] } });
  assert.deepEqual(join([one]), one);
});

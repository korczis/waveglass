// The recorder of the browser suites (test/browser-coverage.cjs) beside a page of its own making.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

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
  // the page's side: what is put into each document runs here, beside the browser's own Worker
  const window = createContext({ setTimeout, Worker: class extends EventTarget {
    told = [];
    postMessage(what) { this.told.push(what); }
    terminate() { cdp.emit('Target.detachedFromTarget', { sessionId: 'w1' }); }
  } });
  window.window = window;
  const page = { context: () => context, window, exposeBinding: async (name, f) => { assert.ok(!(name in window), 'a name is bound once'); window[name] = async () => f({ page }); },
    addInitScript: async (f, arg) => { runInContext(`(${f})(${JSON.stringify(arg)})`, window); }, coverage: { startJSCoverage() {}, stopJSCoverage: async () => [] }, goto: async (url) => url, reload: async () => 'again' };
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

const FREE = 'free() { this.x.wg_symbols_free(this.h); }';
/** A Worker that has run the line of src/dsp.js since it was last asked. */
const ranOnce = () => {
  const source = `const sender = { ${FREE} };`;
  const at = source.indexOf(FREE);
  let ran = 1;
  return (what) => {
    if (what === 'Debugger.getScriptSource') return { result: { scriptSource: source } };
    if (what !== 'Profiler.takePreciseCoverage') return {};
    const functions = [{ functionName: '', isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset: source.length, count: 1 }] },
      { functionName: 'free', isBlockCoverage: true, ranges: [{ startOffset: at, endOffset: at + FREE.length, count: ran }] }];
    ran = 0;
    return { result: { result: [{ url: 'blob:x', scriptId: '1', functions }] } };
  };
};
const LINE = readFileSync(new URL('../src/dsp.js', import.meta.url), 'utf8').split('\n').findIndex((l) => l.includes(FREE)) + 1;

test('what a Worker ran right before the page ends it is counted, though nobody had read it yet', { timeout: 10000 }, async (t) => {
  const { page, cdp, asked } = fakePage(ranOnce());
  const recorder = await record(page);
  t.after(() => recorder.stop()); // a test that fails leaves no clock behind
  const own = new page.window.Worker('blob:x');
  cdp.emit('Target.attachedToTarget', worker);
  const heard = [];
  own.addEventListener('message', () => heard.push('message'));
  own.dispatchEvent(new Event('message'));
  own.postMessage('before');
  const ended = new Promise((r) => { cdp.on('Target.detachedFromTarget', r); });
  own.terminate();
  // to the page it has ended already
  own.terminate();
  own.dispatchEvent(new Event('message'));
  own.postMessage('after');
  assert.deepEqual([heard, own.told], [['message'], ['before']]);
  await ended;
  assert.equal(asked.filter((a) => a === 'Profiler.takePreciseCoverage').length, 1, 'read once, long before the poll came round');
  assert.deepEqual((await recorder.stop())['src/dsp.js'].covered, [LINE]);
});

test('a reading under way is heard out before a Worker ends', { timeout: 10000 }, async (t) => {
  const { page, cdp, asked } = fakePage(ranOnce());
  const recorder = await record(page);
  t.after(() => recorder.stop()); // a test that fails leaves no clock behind
  const own = new page.window.Worker('blob:x');
  cdp.emit('Target.attachedToTarget', worker);
  while (!asked.includes('Profiler.takePreciseCoverage')) await new Promise((r) => { setTimeout(r, 1); });
  const ended = new Promise((r) => { cdp.on('Target.detachedFromTarget', r); });
  own.terminate();
  await ended;
  assert.deepEqual((await recorder.stop())['src/dsp.js'].covered, [LINE]);
});

test('a Worker that answers nothing ends all the same, and a page nobody records any more ends its own at once', { timeout: 10000 }, async (t) => {
  const { page, cdp } = fakePage((what) => (what === 'Profiler.takePreciseCoverage' ? null : {}));
  const recorder = await record(page);
  t.after(() => recorder.stop()); // a test that fails leaves no clock behind
  const again = await record(page); // a second reader of the same page binds nothing twice
  t.after(() => again.stop());
  const own = new page.window.Worker('blob:x');
  cdp.emit('Target.attachedToTarget', worker);
  const began = Date.now();
  const ended = new Promise((r) => { cdp.on('Target.detachedFromTarget', () => r(Date.now() - began)); });
  own.terminate();
  const took = await ended;
  assert.ok(took >= 900 && took < 5000, `${took} ms`);
  await recorder.stop();
  await again.stop();
  let gone = 0;
  cdp.on('Target.detachedFromTarget', () => { gone += 1; });
  new page.window.Worker('blob:y').terminate();
  await new Promise((r) => { setTimeout(r, 50); });
  assert.equal(gone, 1);
  // nor does one live on in a page without the binding
  delete page.window.__wgLast;
  new page.window.Worker('blob:z').terminate();
  await new Promise((r) => { setTimeout(r, 50); });
  assert.equal(gone, 2);
});

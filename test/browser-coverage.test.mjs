// The recorder of the browser suites (test/browser-coverage.cjs) beside a page of its own making.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
    if (method === 'Memory.getDOMCounters') return { documents: 1 };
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
    addInitScript: async (f, arg) => { runInContext(`(${f})(${JSON.stringify(arg)})`, window); }, coverage: { startJSCoverage() {}, stopJSCoverage: async () => [] }, requestGC: async () => {}, goto: async (url) => url, reload: async () => 'again' };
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

/** V8 itself under the recorder, in a process of its own: each load is a context with a Wasm memory, as each load of the
 *  app is a document with one. What the browser does for `page.coverage` and `page.requestGC` is asked of V8 with the
 *  same words. `gc` false is a page that collects nothing. Says how many memories stood after each load, why
 *  it was refused, and the lines. */
function loadsUnderV8(loads, gc) {
  const run = async (n, collects) => {
    const { Session } = await import('node:inspector/promises');
    const { createRequire: from } = await import('node:module');
    const vm = await import('node:vm');
    const fs = await import('node:fs');
    const { record: rec } = from(`${process.cwd()}/`)('./test/browser-coverage.cjs');
    const v8 = new Session();
    v8.connect();
    const sources = new Map();
    v8.on('Debugger.scriptParsed', ({ params }) => { if (params.url === 'app') sources.set(params.scriptId, null); });
    const memories = [];
    const alive = () => memories.filter((m) => m.deref()).length;
    const app = fs.readFileSync('src/keep-up.js', 'utf8');
    let now = null;
    const load = async () => {
      now = vm.createContext({ WebAssembly });
      vm.runInContext('const memory = new WebAssembly.Memory({ initial: 1 }); const lit = (i) => ({ a: [i], b: { i } }); for (let i = 0; i < 9; i += 1) lit(i); globalThis.memory = memory;', now);
      vm.runInContext(app, now, { filename: 'app' });
      memories.push(new WeakRef(now.memory));
    };
    const browser = { newContext() {} };
    const page = {
      context: () => ({ browser: () => browser, exposeBinding() {}, addInitScript() {}, newCDPSession: async () => ({ on() {}, send: async (what) => (what === 'Memory.getDOMCounters' ? { documents: alive() } : {}) }) }),
      exposeBinding: async () => {}, addInitScript: async () => {}, goto: load, reload: load,
      requestGC: async () => {
        await new Promise((r) => { setTimeout(r, 1); }); // what `alive` asked is held until the turn ends
        if (collects) await v8.post('HeapProfiler.collectGarbage');
      },
      coverage: { // as playwright-core does it
        async startJSCoverage() {
          await v8.post('Profiler.enable');
          await v8.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
          await v8.post('Debugger.enable');
          for (const [id] of sources) sources.set(id, (await v8.post('Debugger.getScriptSource', { scriptId: id })).scriptSource);
        },
        async stopJSCoverage() {
          for (const [id, text] of sources) if (text === null) sources.set(id, (await v8.post('Debugger.getScriptSource', { scriptId: id })).scriptSource);
          const { result } = await v8.post('Profiler.takePreciseCoverage');
          await v8.post('Profiler.stopPreciseCoverage');
          await v8.post('Profiler.disable');
          await v8.post('Debugger.disable');
          const read = result.filter((s) => sources.has(s.scriptId)).map((s) => ({ ...s, source: sources.get(s.scriptId) }));
          sources.clear();
          return read;
        },
      },
    };
    const stood = [];
    let refused = '';
    const recorder = await rec(page);
    try {
      for (let i = 0; i < n; i += 1) { await page[i % 2 ? 'reload' : 'goto'](); stood.push(alive()); }
    } catch (e) { refused = e.message; }
    const lines = await recorder.stop();
    process.stdout.write(JSON.stringify({ stood, refused, lines: lines['src/keep-up.js'] }));
    process.exit(0);
  };
  // V8 counts for one asker at a time: the coverage of this test's own process is not kept in there
  const { NODE_V8_COVERAGE: _, ...env } = process.env;
  const said = spawnSync(process.execPath, ['--input-type=module', '-e', `await (${run})(${loads}, ${gc});`], { cwd: new URL('..', import.meta.url), env, encoding: 'utf8' });
  assert.equal(said.status, 0, said.stderr);
  return JSON.parse(said.stdout);
}

test('a page that is left goes while its lines are counted, and the lines are the same after one load and after forty', { timeout: 120000 }, () => {
  const many = loadsUnderV8(40, true);
  assert.equal(many.refused, '');
  // two are the rule; the asker is on the stack here, which V8 searches too, so one may outlive a collection or a few
  assert.ok(Math.max(...many.stood) < 15, `memories that stood after each load: ${many.stood}`);
  assert.ok(many.lines.covered.length > 5);
  assert.deepEqual(many.lines, loadsUnderV8(1, true).lines);
});

test('a page that keeps what it left is refused by name, long before the renderer breaks', { timeout: 120000 }, () => {
  const kept = loadsUnderV8(40, false);
  assert.equal(kept.stood.length, 30, 'refused before the load after the thirtieth');
  assert.match(kept.refused, /^the page keeps what it left: 30 documents stand after 30 loads/);
});

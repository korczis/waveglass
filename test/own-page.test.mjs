// A page of its own for a step of a browser suite (test/own-page.cjs), beside a browser of the test's own making; what a console error says of its request, and the answer every suite gives for the public gate (test/panes.cjs).
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { own, awaited, shared, said } = createRequire(import.meta.url)('./own-page.cjs');
const { nobodyWaits, MEETING } = createRequire(import.meta.url)('./panes.cjs');
const SOURCE = readFileSync(new URL('../src/keep-up.js', import.meta.url), 'utf8');

function fakeBrowser(more = {}) {
  const log = [];
  const cdp = Object.assign(new EventEmitter(), { send: async (what) => (what === 'Memory.getDOMCounters' ? { documents: 1 } : undefined) });
  const browser = { newContext() {}, async newPage(options) {
    log.push(`open ${options.viewport.width}`);
    const page = Object.assign(new EventEmitter(), {
      context: () => ({ browser: () => browser, exposeBinding() {}, addInitScript() {}, newCDPSession: async () => cdp }),
      exposeBinding: async () => {}, addInitScript: async () => {},
      coverage: { startJSCoverage() {}, stopJSCoverage: async () => [{ source: SOURCE, functions: [{ ranges: [{ startOffset: 0, endOffset: SOURCE.length, count: 1 }] }] }] },
      goto: async (url) => { log.push(`goto ${url}`); }, reload() {}, requestGC: async () => {},
      evaluate: async () => ({ note: '8 lines' }), async close() { log.push('close'); }, ...more,
    });
    return page;
  } };
  return { browser, log };
}
const with_ = (o) => ({ viewport: { width: 1280, height: 800 }, errors: [], there: () => {}, patience: 50, ...o });

test('it is prepared, used, read and closed, and its lines and console errors count', async () => {
  const { browser, log } = fakeBrowser();
  const [errors, readings] = [[], []];
  await own(browser, with_({ errors, readings, prepare: async () => { log.push('prepare'); } }), async (page) => {
    await page.goto('a');
    page.emit('console', { type: () => 'error', text: () => 'planted' });
    page.emit('console', { type: () => 'log', text: () => 'said' });
    page.emit('pageerror', new Error('thrown'));
  });
  assert.deepEqual([log, errors], [['open 1280', 'prepare', 'goto a', 'close'], ['planted', 'thrown']]);
  assert.ok(readings[0]['src/keep-up.js'].covered.length > 5);
});
test('the first fault is told, with what stood on the page and its console errors, and the page is closed', async () => {
  const { browser, log } = fakeBrowser({ coverage: { startJSCoverage() {}, stopJSCoverage: async () => { throw new Error('and no lines'); } }, close: async () => { log.push('close'); throw new Error('nor closed'); } });
  const errors = [];
  await assert.rejects(own(browser, with_({ errors, readings: [] }), async (page) => {
    page.emit('pageerror', new Error('Out of memory'));
    throw new Error('waited in vain');
  }), { message: '{"note":"8 lines"}, console errors ["Out of memory"]: waited in vain' });
  assert.deepEqual([errors, log.at(-1)], [['Out of memory'], 'close']);
});
test('a page that answers nothing any more holds nobody up, and lost lines are a fault', { timeout: 10000 }, async () => {
  const never = () => new Promise(() => {});
  const dumb = fakeBrowser({ evaluate: never });
  await assert.rejects(own(dumb.browser, with_({}), async () => { throw new Error('first'); }), { message: '{"gone":"an answer of the page did not come within 0.05 s"}: first' });
  const lost = fakeBrowser({ coverage: { startJSCoverage() {}, stopJSCoverage: never } });
  await assert.rejects(own(lost.browser, with_({ readings: [] }), async () => {}), /^Error: the lines the page ran did not come within/);
  assert.equal(lost.log.at(-1), 'close');
});
test('a wait that ran out says which one it was and what the page showed, and one that is met gives its answer', async () => {
  const page = { evaluate: async (there) => there() };
  const there = () => ({ dial: 98 });
  assert.equal(await awaited(page, 'the radio stands at 433.92 MHz', there, Promise.resolve(7)), 7);
  const late = () => Promise.reject(new Error('Timeout 25000ms exceeded.'));
  await assert.rejects(awaited(page, 'the radio stands at 433.92 MHz', there, late()), { message: 'the radio stands at 433.92 MHz, {"dial":98}: Timeout 25000ms exceeded.' });
  await assert.rejects(awaited({ evaluate: async () => { throw new Error('Target closed\nmore'); } }, 'its sound', there, late()), { message: 'its sound, {"gone":"Target closed"}: Timeout 25000ms exceeded.' });
  await assert.rejects(awaited({ evaluate: () => new Promise(() => {}) }, 'its sound', there, late(), 20), { message: 'its sound, {"gone":"an answer of the page did not come within 0.02 s"}: Timeout 25000ms exceeded.' });
});

// a context whose pages remember where they are; `more` is of the first page alone
function fakeContext(more = {}) {
  const log = [];
  const context = { exposeBinding() {}, addInitScript() {}, newCDPSession: async () => Object.assign(new EventEmitter(), { send: async (what) => (what === 'Memory.getDOMCounters' ? { documents: 1 } : undefined) }), browser: () => browser };
  const browser = { newContext() {}, newPage() {} };
  let n = 0;
  context.newPage = async () => {
    const id = n += 1;
    let [address, size] = ['about:blank', { width: 1600, height: 1000 }];
    return Object.assign(new EventEmitter(), {
      id, context: () => context, mouse: { async down() {}, async up() {} }, url: () => address, viewportSize: () => size,
      async setViewportSize(s) { size = s; },
      exposeBinding: async () => {}, addInitScript: async () => {},
      coverage: { startJSCoverage() {}, stopJSCoverage: async () => [{ source: SOURCE, functions: [{ ranges: [{ startOffset: 0, endOffset: SOURCE.length, count: 1 }] }] }] },
      async goto(url) { address = url; log.push(`${id} goto ${url}`); this.emit('domcontentloaded'); }, reload() {}, requestGC: async () => {}, async close() { log.push(`${id} close`); }, ...(id === 1 && more),
    });
  };
  return { context, log };
}
test('the page of a suite goes on in a new one at its address, with its size, and the lines of both count', async () => {
  const { context, log } = fakeContext();
  const readings = [];
  const suite = shared(context, { most: 2, readings, prepare: async (p) => { log.push(`${p.id} prepare`); } });
  const first = await suite.open();
  await first.goto('a');
  await first.goto('b');
  await first.setViewportSize({ width: 390, height: 844 });
  await suite.keep();
  const { page, fault } = await suite.afresh();
  assert.deepEqual([page.id, page.url(), page.viewportSize(), fault], [2, 'b', { width: 390, height: 844 }, null]);
  assert.deepEqual(log, ['1 prepare', '1 goto a', '1 goto b', '1 close', '2 prepare', '2 goto b']);
  await suite.read();
  await suite.read(); // once is enough
  assert.deepEqual([suite.loads, readings.length, readings.every((r) => r['src/keep-up.js'].covered.length > 5)], [[2, 1], 2, true]);
  suite.bounded();
  await page.goto('c');
  await page.goto('d');
  assert.throws(() => suite.bounded(), /^Error: a page of the suite was loaded 3 times and 2 is the most \(2, 3\): open it afresh between two steps$/);
});
const inside = (window) => async (fn, arg) => new Function('window', 'document', 'arg', `return (${fn})(arg)`)(window, window.document, arg);
test('after a step the mouse is released where it is, its click reaches nobody, and a paused picture runs', async () => {
  const held = new Set();
  const log = [];
  const { window } = new JSDOM('<button id="btn-pause"></button><p>the chart</p>');
  const sdr = window.__sdr = { paused: false };
  const chart = window.document.querySelector('p');
  chart.addEventListener('click', () => log.push('click'));
  window.document.getElementById('btn-pause').addEventListener('click', () => { log.push('btn-pause'); sdr.paused = !sdr.paused; });
  const context = fakeContext({
    mouse: {
      async down({ button = 'left' } = {}) { held.add(button); },
      async up({ button = 'left' } = {}) { held.delete(button); log.push(`${button} up`); chart.click(); }, // as in a browser
    },
    evaluate: inside(window),
  }).context;
  const suite = shared(context, { most: 1 });
  const page = await suite.open();
  let left;
  const step = async (fn) => { await fn().catch(() => {}); log.push('rest'); left = await suite.rest(); return log.splice(0); };
  assert.deepEqual(await suite.rest(), []);
  assert.deepEqual(log, [], 'a page at rest is left as it is');
  assert.deepEqual(await step(async () => { await page.mouse.down(); await page.mouse.up(); }), ['left up', 'click', 'rest'], 'a step\'s own click is heard');
  const failed = async () => { await page.mouse.down(); await page.mouse.down({ button: 'right' }); sdr.paused = true; throw new Error('the line never moved'); };
  assert.deepEqual(await step(failed), ['rest', 'left up', 'right up', 'btn-pause']);
  assert.deepEqual([held.size, sdr.paused, left], [0, false, ['the left button down', 'the right button down', 'the picture paused']], 'and it says what it found');
  assert.deepEqual(await step(async () => { await page.mouse.down(); await page.mouse.up(); }), ['left up', 'click', 'rest'], 'and the next one\'s too');
  assert.deepEqual(left, []);
  delete window.__sdr; // another page than the radio
  assert.deepEqual(await step(async () => {}), ['rest']);
});
test('a release that fails is told and tried again, the picture runs all the same, and no later click is lost', async () => {
  const { window } = new JSDOM('<button id="btn-pause"></button><p>the chart</p>');
  window.__sdr = { paused: true };
  window.document.getElementById('btn-pause').addEventListener('click', () => { window.__sdr.paused = false; });
  const chart = window.document.querySelector('p');
  let clicks = 0;
  chart.addEventListener('click', () => { clicks += 1; });
  const refusals = [new Error('refused'), new Error('refused again')];
  const suite = shared(fakeContext({ evaluate: inside(window), mouse: { async down() {}, async up() { if (refusals.length) throw refusals.shift(); chart.click(); } } }).context, { most: 1 });
  const page = await suite.open();
  await page.mouse.down();
  await assert.rejects(suite.rest(), { message: 'refused' });
  assert.equal(window.__sdr.paused, false);
  chart.click();
  await assert.rejects(suite.rest(), { message: 'refused again' });
  chart.click();
  assert.deepEqual(await suite.rest(), ['the left button down']);
  chart.click();
  assert.equal(clicks, 3, 'each click of a reader, and none that a release made');
  assert.deepEqual(Object.keys(window).filter((k) => k.startsWith('restless')), []);
});
test('past its time limit it does nothing more to the page, and gives the clicks back', { timeout: 10000 }, async () => {
  const { window } = new JSDOM('<button id="btn-pause"></button><p>the chart</p>');
  window.__sdr = { paused: true };
  window.document.getElementById('btn-pause').addEventListener('click', () => { window.__sdr.paused = false; });
  const chart = window.document.querySelector('p');
  let clicks = 0;
  chart.addEventListener('click', () => { clicks += 1; });
  const released = [];
  let answer;
  const mouse = { async down() {}, up: ({ button }) => { released.push(button); return new Promise((done) => { answer = done; }); } };
  const suite = shared(fakeContext({ evaluate: inside(window), mouse }).context, { most: 1, patience: 50 });
  const page = await suite.open();
  await page.mouse.down();
  await page.mouse.down({ button: 'right' });
  await assert.rejects(suite.rest(), { message: 'a page at rest did not come within 0.05 s' });
  await new Promise(setImmediate);
  chart.click();
  assert.equal(clicks, 1, 'the next step\'s click is its own, though the release never answered');
  answer();
  await new Promise(setImmediate);
  assert.deepEqual([released, window.__sdr.paused], [['left'], true], 'a late answer sets nothing going');
});
test('a page that answers nothing is not waited for after a step either', { timeout: 10000 }, async () => {
  const suite = shared(fakeContext({ evaluate: () => new Promise(() => {}) }).context, { most: 1, patience: 50 });
  await suite.open();
  await assert.rejects(suite.rest(), { message: 'a page at rest did not come within 0.05 s' });
});
test('a page without memory is left all the same, and its fault is told', { timeout: 10000 }, async () => {
  const { context } = fakeContext({ viewportSize: () => null, close: () => new Promise(() => {}) });
  const uncounted = shared(context, { most: 1, patience: 50 });
  await uncounted.open();
  await uncounted.keep();
  const { page, fault } = await uncounted.afresh();
  assert.deepEqual([page.id, fault.message], [2, 'the end of the page did not come within 0.05 s']);
  const lost = fakeContext({ url: () => 'chrome-error://' });
  const { newPage } = lost.context;
  lost.context.newPage = async () => Object.assign(await newPage(), { goto: async () => { throw new Error('no such address'); } });
  const off = shared(lost.context, { most: 1 });
  await off.open();
  const next = await off.afresh();
  assert.deepEqual([next.page.id, next.fault.message], [2, 'no such address']);
  const dumb = fakeContext({ coverage: { startJSCoverage() {}, stopJSCoverage: () => new Promise(() => {}) } });
  const suite = shared(dumb.context, { most: 1, readings: [], patience: 50 });
  await suite.open();
  assert.match((await suite.afresh()).fault.message, /^the lines the page ran did not come/);
  await suite.read();
});

test('an error of a request says what was asked, and never the name or the side of a room', () => {
  const told = (text, url) => said({ text: () => text, location: () => ({ url }) });
  const lost = 'Failed to load resource: net::ERR_NAME_NOT_RESOLVED';
  assert.equal(told(lost, 'https://gate.example/rooms/SECRET-room/SIDE?k=1#shared=KEY'), `${lost} (gate.example/rooms)`);
  assert.equal(told(lost, 'https://gate.example/'), `${lost} (gate.example/)`);
  assert.equal(told(lost, ''), lost, 'a browser that names no address');
  assert.match(told('Failed to load resource: the server responded with a status of 429 (Too Many Requests)', 'http://localhost:1/api/tune'), /status of 429 .*\(localhost:1\/api\)$/);
  assert.equal(told("Access to fetch at 'https://gate.example/rooms/SECRET-room/SIDE' from origin 'http://localhost:1' has been blocked", 'http://localhost:1/app/'),
    "Access to fetch at 'https://gate.example/rooms' from origin 'http://localhost:1' has been blocked");
  assert.equal(told('planted', 'http://localhost:1/app/'), 'planted', 'what a script said stands as it is');
});

test('the public gate is answered for every page: no radio waits, and a room is empty and slow to say so', async () => {
  let answer = null;
  await nobodyWaits({ route: async (url, run) => { assert.equal(url, `${MEETING}/**`); answer = run; } }, [{ id: 'attic' }]);
  const ask = async (path, fulfill) => { const from = performance.now(); await answer({ request: () => ({ url: () => `${MEETING}${path}` }), fulfill }); return performance.now() - from; };
  const got = [];
  await ask('/radios', async (a) => { got.push(a.json); });
  // a page that listens asks again at once, so an answer without a wait would have it ask without end
  assert.ok(await ask('/rooms/some/side', async (a) => { got.push(a.json); }) > 150);
  assert.deepEqual(got, [{ radios: [{ id: 'attic' }] }, { at: 0, heard: [] }]);
  await ask('/rooms/some/side', async () => { throw new Error('the page was closed'); });
});

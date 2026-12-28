// A page of its own for a step of a browser suite (test/own-page.cjs), beside a browser of the test's own making.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const { own } = createRequire(import.meta.url)('./own-page.cjs');
const SOURCE = readFileSync(new URL('../src/keep-up.js', import.meta.url), 'utf8');

function fakeBrowser(more = {}) {
  const log = [];
  const cdp = Object.assign(new EventEmitter(), { send: async () => {} });
  const browser = { newContext() {}, async newPage(options) {
    log.push(`open ${options.viewport.width}`);
    const page = Object.assign(new EventEmitter(), {
      context: () => ({ browser: () => browser, exposeBinding() {}, addInitScript() {}, newCDPSession: async () => cdp }),
      coverage: { startJSCoverage() {}, stopJSCoverage: async () => [{ source: SOURCE, functions: [{ ranges: [{ startOffset: 0, endOffset: SOURCE.length, count: 1 }] }] }] },
      goto: async (url) => { log.push(`goto ${url}`); }, reload() {},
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

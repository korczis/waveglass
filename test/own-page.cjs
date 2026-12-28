// A page of its own for a few loads of a step of a browser suite: what it leaves behind goes with it, so the steps
// after it find the suite's page as they left it. Its lines and its console errors count with the suite's.
'use strict';
const { record, join } = require('./browser-coverage.cjs');

const PATIENCE = 60000; // a page without memory may answer nothing at all
const within = (promise, what, ms) => {
  let timer = null;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} did not come within ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(timer));
};

/** Waits for `wait`; one that fails says `what` was waited for, and what `there()` said of the page (it runs in it). */
async function awaited(page, what, there, wait, patience = PATIENCE) {
  try { return await wait; } catch (e) {
    const stood = await within(page.evaluate(there), 'an answer of the page', patience).catch((x) => ({ gone: x.message.split('\n')[0] }));
    throw new Error(`${what}, ${JSON.stringify(stood)}: ${e.message}`);
  }
}

/** Runs `run(page)` in a new page and closes it. The first fault is the one thrown, with what `there()` said of that
 *  page (it runs in the page) and the page's own console errors.
 *    errors     the suite's console errors: this page's are added
 *    readings   where the lines it ran are put; null counts none
 *    prepare    async (page) => {}, before the first load */
async function own(browser, { viewport, errors, readings = null, prepare = async () => {}, there, patience = PATIENCE }, run) {
  const page = await browser.newPage({ viewport });
  const mine = [];
  const heard = (text) => { mine.push(text); errors.push(text); };
  page.on('console', (m) => { if (m.type() === 'error') heard(m.text()); });
  page.on('pageerror', (e) => heard(e.message));
  let reader = null;
  let fault = null;
  try {
    if (readings) reader = await record(page);
    await prepare(page);
    await run(page);
  } catch (e) {
    const stood = await within(page.evaluate(there), 'an answer of the page', patience).catch((x) => ({ gone: x.message.split('\n')[0] }));
    e.message = `${JSON.stringify(stood)}${mine.length ? `, console errors ${JSON.stringify(mine)}` : ''}: ${e.message}`;
    fault = e;
  }
  try {
    if (reader) readings.push(await within(reader.stop(), 'the lines the page ran', patience));
  } catch (e) { fault ??= e; }
  await within(page.close(), 'the end of the page', patience).catch((e) => { fault ??= e; });
  if (fault) throw fault;
}

module.exports = { own, awaited, join };

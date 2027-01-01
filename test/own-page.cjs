// A page of its own for a few loads of a step of a browser suite: what it leaves behind goes with it, so the steps
// after it find the suite's page as they left it. Its lines and its console errors count with the suite's.
'use strict';
const { record, join } = require('./browser-coverage.cjs');

const PATIENCE = 60000; // a page without memory may answer nothing at all
const within = (promise, what, ms) => {
  let timer = null;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} did not come within ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(timer));
};

/** What a console error says. One of a request names what was asked, by the host and the first part of its path: the
 *  browser's own words do not, and what follows may be the name of a room or a key, which no log may hold. */
function said(m) {
  const text = m.text().replace(/(\/rooms)\/[^\s'")]+/g, '$1');
  const url = /^Failed to load resource/.test(text) && m.location().url;
  if (!url) return text;
  const { host, pathname } = new URL(url);
  return `${text} (${host}/${pathname.split('/')[1]})`;
}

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
  page.on('console', (m) => { if (m.type() === 'error') heard(said(m)); });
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

/** Remembers in `down` which buttons of this page's mouse are pressed: Playwright does not say. */
function watched(mouse, down) {
  const [press, release] = [mouse.down.bind(mouse), mouse.up.bind(mouse)];
  mouse.down = (o = {}) => { down.add(o.button || 'left'); return press(o); };
  mouse.up = async (o = {}) => { await release(o); down.delete(o.button || 'left'); };
}

/** The page most steps of a suite share, and never the same one for long: what loads and steps leave in it ends with it.
 *  (The recorder lets the memory of earlier loads go since 2026-12-30, test/browser-coverage.cjs.) `afresh()` closes it and
 *  opens another at its address, with its size, in the same context: what the browser keeps is there again, and what
 *  a tab keeps is not, as after a link opened in a new tab. Call it between two steps.
 *    most       loads one page may have; `bounded()` refuses more
 *    readings   where the lines each page ran are put; null counts none
 *    prepare    async (page) => {}, before the first load of each page */
function shared(context, { most, readings = null, prepare = async () => {}, patience = PATIENCE }) {
  const loads = []; // of each page so far
  let page = null;
  let reader = null;
  let rests = 0;
  let down = null; // the buttons of its mouse a step pressed and did not release
  const open = async () => {
    page = await context.newPage();
    watched(page.mouse, down = new Set());
    const n = loads.push(0) - 1;
    page.on('domcontentloaded', () => { loads[n] += 1; });
    await prepare(page);
    reader = readings && await record(page);
    return page;
  };
  /** Puts the lines of the page of now with the others. */
  const read = async () => {
    const of = reader;
    reader = null;
    if (of) readings.push(await within(of.stop(), 'the lines the page ran', patience));
  };
  return {
    loads, open, read,
    /** Before a click that leaves the page: what it ran until now counts. */
    keep: async () => { if (reader) await reader.keep(); },
    /** After every step, also one that failed: the mouse is released and the picture runs. Returns what was not so.
     *  A button is released where it is, and the click this makes reaches nobody: a move would drag the band, the
     *  click would tune. One that is not released is tried again after the next step; past the time limit nothing
     *  more is done to the page, which may be in the next step by then. */
    async rest() {
      const [of, held, mine] = [page, down, `restless${rests += 1}`];
      const left = [];
      let [fault, over] = [null, false];
      const deafen = (key) => {
        window[key] = (ev) => { ev.stopImmediatePropagation(); ev.preventDefault(); };
        window.addEventListener('click', window[key], { capture: true });
      };
      const hear = () => of.evaluate((key) => { window.removeEventListener('click', window[key], { capture: true }); delete window[key]; }, mine);
      const clean = async () => {
        if (held.size) {
          try {
            await of.evaluate(deafen, mine);
            for (const button of [...held]) {
              if (over) return;
              left.push(`the ${button} button down`);
              await of.mouse.up({ button }).catch((e) => { fault ??= e; });
            }
          } finally { await hear(); }
        }
        if (over) return;
        if (await of.evaluate(() => { const still = !!window.__sdr?.paused; if (still) document.getElementById('btn-pause').click(); return still; })) left.push('the picture paused');
      };
      try { await within(clean(), 'a page at rest', patience); } catch (e) {
        over = true;
        if (held.size) hear().catch(() => {}); // a release may never answer: the clicks of the steps to come are theirs
        throw e;
      }
      if (fault) throw fault;
      return left;
    },
    async afresh() {
      const [address, size] = [page.url(), page.viewportSize()];
      let fault = null;
      await read().catch((e) => { fault = e; });
      await within(page.close(), 'the end of the page', patience).catch((e) => { fault ??= e; });
      await open();
      if (size) await page.setViewportSize(size);
      await page.goto(address).catch((e) => { fault ??= e; }); // the new page is the suite's in any case
      return { page, fault };
    },
    bounded() {
      const over = loads.filter((n) => n > most);
      if (over.length) throw new Error(`a page of the suite was loaded ${Math.max(...over)} times and ${most} is the most (${loads.join(', ')}): open it afresh between two steps`);
    },
  };
}

module.exports = { said, own, awaited, shared, join };

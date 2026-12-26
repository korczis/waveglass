// The sidebar shows one pane at a time (src/rail.js), and the list of devices folds away what is asked
// for rarely: a test that reaches into one opens it first, by its own button, as a reader would.
'use strict';
exports.pane = async (page, kind) => {
  if (!(await page.isVisible(`#pane-${kind}`))) await page.click(`#rail [data-pane-open="${kind}"]`);
  await page.waitForSelector(`#pane-${kind}`);
};
/** Opens the list of devices in the top bar (src/radios.js), with the ways to one more and the key's field. */
exports.radios = async (page) => {
  if (!(await page.isVisible('#radio-panel'))) await page.click('#btn-radio');
  await page.waitForSelector('#radio-panel');
  if (!(await page.isVisible('#add-device'))) await page.click('#btn-add');
  const key = await page.$('#remote-key:not([open]) > summary');
  if (key) await key.click();
};
/** The row of a device of one driver, in the open list: its state, and what is said of it. */
exports.row = (page, id) => page.evaluate((k) => {
  const b = document.querySelector(`#radio-panel [data-local^="${k}-"]`);
  if (!b) return null;
  const li = b.closest('li');
  const t = (q) => li.querySelector(q).textContent;
  return { name: t('[data-name]'), word: t('[data-word]'), about: t('[data-about]'), why: t('[data-why]'), pressed: b.getAttribute('aria-pressed'), acts: [...li.querySelectorAll('[data-act]')].map((x) => x.dataset.act) };
}, id);
/** Presses a device's row, or one of its actions. */
exports.press = async (page, id, act) => {
  await exports.radios(page);
  await page.click(act ? `#radio-panel li:has([data-local^="${id}-"]) [data-act="${act}"]` : `#radio-panel [data-local^="${id}-"]`);
};
/** Every place that names the device on the page says the same of it: the top bar, its row (the only one that is
 *  pressed), and the pane when it is the one open there. `word` is its state's. */
exports.agree = async (page, name, word) => {
  await page.waitForFunction(([n, w]) => {
    const text = (e) => (e ? e.textContent.trim() : '');
    const dot = (e) => [...e.classList].filter((c) => /^(bg-|border-|rounded-)/.test(c)).sort().join(' ');
    const rows = [...document.querySelectorAll('#radio-panel [aria-pressed="true"]')];
    const [row] = rows;
    const seen = { rows: rows.length, name: text(row?.querySelector('[data-name]')), word: text(row?.querySelector('[data-word]')), top: text(document.getElementById('radio-name')),
      dots: !!row && dot(row.firstElementChild.matches('template') ? row.children[1] : row.firstElementChild) === dot(document.getElementById('radio-dot')),
      pane: text(document.getElementById('device-name')) !== n || text(document.getElementById('device-state')) === w };
    window.__agree = seen;
    return seen.rows === 1 && seen.name === n && seen.top === n && seen.word === w && seen.dots && seen.pane;
  }, [name, word], { timeout: 10000 }).catch(async () => { throw new Error(`not one story of ${name}, ${word}: ${JSON.stringify(await page.evaluate(() => window.__agree))}`); });
};

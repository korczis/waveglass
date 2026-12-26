// The sidebar shows one pane at a time (src/rail.js): a test that reaches into one opens it first,
// by its button on the rail, as a reader would.
'use strict';
exports.pane = async (page, kind) => {
  if (!(await page.isVisible(`#pane-${kind}`))) await page.click(`#rail [data-pane-open="${kind}"]`);
  await page.waitForSelector(`#pane-${kind}`);
};
/** Opens the selector in the top bar (src/radios.js), where every way to another radio is. */
exports.radios = async (page) => {
  if (!(await page.isVisible('#radio-panel'))) await page.click('#btn-radio');
  await page.waitForSelector('#radio-panel');
};
/** Chooses a band by its id: the branches of the tree that hold it are opened first, as a person opens them. */
exports.chooseBand = async (page, id) => {
  const row = page.locator(`#bands-list button[data-band="${id}"]`);
  for (const branch of await row.locator('xpath=ancestor::details').all()) {
    if (!(await branch.evaluate((d) => d.open))) await branch.locator('> summary').click();
  }
  await row.click();
};

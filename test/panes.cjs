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

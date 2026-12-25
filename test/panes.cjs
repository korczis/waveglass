// The sidebar shows one pane at a time (src/rail.js): a test that reaches into one opens it first,
// by its button on the rail, as a reader would.
'use strict';
exports.pane = async (page, kind) => {
  if (!(await page.isVisible(`#pane-${kind}`))) await page.click(`#rail [data-pane-open="${kind}"]`);
  await page.waitForSelector(`#pane-${kind}`);
};

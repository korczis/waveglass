// The sidebar shows one pane at a time (src/rail.js): a test that reaches into one opens it first,
// by its button on the rail, as a reader would.
'use strict';
exports.pane = async (page, kind) => {
  if (!(await page.isVisible(`#pane-${kind}`))) await page.click(`#rail [data-pane-open="${kind}"]`);
  await page.waitForSelector(`#pane-${kind}`);
};
/** Sets controls of the radio's pane as a reader does, { id: value }, and sends the form. */
exports.tuneForm = async (page, fill) => {
  await exports.pane(page, 'radio');
  for (const [id, v] of Object.entries(fill)) {
    const el = page.locator(`#${id}`);
    if (typeof v === 'boolean') { if (await el.isChecked() !== v) await page.click(`label:has(#${id}), label[for="${id}"]`); }
    else if (await el.evaluate((e) => e.localName) === 'select') await el.selectOption(String(v));
    else await el.fill(String(v));
  }
  await page.click('#tune-form button[type="submit"]');
};
/** Opens the selector in the top bar (src/radios.js), where every way to another radio is. */
exports.radios = async (page) => {
  if (!(await page.isVisible('#radio-panel'))) await page.click('#btn-radio');
  await page.waitForSelector('#radio-panel');
};

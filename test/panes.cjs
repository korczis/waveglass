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
/** The list of radios over the internet comes from the public gate, and behind it from a machine at home. While that
 *  is off the page says so and the browser logs a 503: the outage's, and no error of this build. So in a suite that
 *  judges the console nobody waits there. The real way is judged by scripts/gate-check.cjs, the list by test/remote.cjs. */
exports.nobodyWaits = (context) => context.route(`${require('../server/remote.json').rendezvous}/**`, (route) => route.fulfill({
  status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"radios":[]}',
}));
/** A click on a link arrives where the link says, in a tab of its own or in this one; that page itself is tested elsewhere. */
exports.arrives = async (page, link) => {
  const want = await link.evaluate((a) => a.href);
  const there = (u) => u.href === want.split('#')[0];
  await page.context().route(there, (r) => r.fulfill({ contentType: 'text/html', body: '<title>arrived</title>' }));
  const own = await link.evaluate((a) => a.target === '_blank');
  const [tab] = await Promise.all([own ? page.waitForEvent('popup') : page, link.click()]);
  await tab.waitForURL(want);
  if (own) await tab.close(); else await page.goBack();
  await page.context().unroute(there);
};
/** A summary opens what it stands on, and closes it again. */
exports.unfolds = async (page, box) => {
  const more = page.locator(`${box} details`);
  await more.locator('summary').click();
  await more.locator(':scope > :not(summary)').first().waitFor();
  await more.locator('summary').click();
  await more.locator(':scope > :not(summary)').first().waitFor({ state: 'hidden' });
};
/** Opens the selector in the top bar (src/radios.js), where every way to another radio is. */
exports.radios = async (page) => {
  if (!(await page.isVisible('#radio-panel'))) await page.click('#btn-radio');
  await page.waitForSelector('#radio-panel');
};
/** Chooses a band by its id: the branches of the tree that hold it are opened first, as a person opens them. */
exports.chooseBand = async (page, id) => {
  await showBand(page, id);
  await page.locator(`#bands-list button[data-band="${id}"]`).click();
};
/** Opens the branches that hold a band, and closes none that an earlier step opened. */
const showBand = exports.showBand = async (page, id) => {
  const row = page.locator(`#bands-list button[data-band="${id}"]`);
  for (const branch of await row.locator('xpath=ancestor::details').all()) {
    if (!(await branch.evaluate((d) => d.open))) await branch.locator('> summary').click();
  }
};
/** Waits until a chosen band stands at the centre it should have on this radio, and gives that centre in Hz:
 *  worked out from the band's record, the protocols' records and what the radio offers (src/carrier.js). */
exports.centred = async (page, id) => {
  const centre = await page.evaluate((i) => {
    const read = (el) => JSON.parse(document.getElementById(el).textContent);
    const band = read('bands-data').find((b) => b.id === i);
    const { limits } = window.__sdr;
    const rate = Math.max(...limits.rates.filter((r) => r <= band.rate), Math.min(...limits.rates));
    const at = window.WaveglassBandList.opens(band, limits.freq);
    return window.WaveglassCarrier.place(at, band, read('protocols-data').protocols.map((x) => x.radio), { ...limits, rate }).freq;
  }, id);
  await page.waitForFunction((hz) => window.__sdr.params.freq === hz && window.__sdr.last.freq === hz, centre, { timeout: 15000 });
  return centre;
};

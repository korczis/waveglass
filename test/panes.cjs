// The sidebar shows one pane at a time (src/rail.js), and the list of devices folds away what is asked
// for rarely: a test that reaches into one opens it first, by its own button, as a reader would.
'use strict';
exports.pane = async (page, kind) => {
  if (!(await page.isVisible(`#pane-${kind}`))) await page.click(`#rail [data-pane-open="${kind}"]`);
  await page.waitForSelector(`#pane-${kind}`);
};
/** Takes the stations kept at these frequencies out of the browser's memory: what a step that failed left there. */
exports.forget = (page, ...hz) => page.evaluate((all) => {
  const kept = JSON.parse(localStorage.getItem('waveglass.memories') || '[]');
  localStorage.setItem('waveglass.memories', JSON.stringify(kept.filter((m) => !all.includes(m.hz))));
}, hz);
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
/**
 * Fills every field of a radio's job form as a reader does, by the keyboard and the mouse, each with a value that is
 * not its default, and returns the job that this is. The fields are the form's own descriptors (src/job-model.js).
 *   prefix, kind      the form's ids begin with it; what the radio is to do
 *   record            the driver's record, as GET /api/radios has it
 *   mhz(place)        where in the spectrum, for a field that asks: 'tuning.freq', 'from', …
 *   chosen            for the fields that take one of many or many: { place: value }
 */
exports.fillJob = async (page, { prefix, kind, record, mhz, chosen = {} }) => {
  await page.selectOption(`#${prefix}-kind`, kind);
  const fields = await page.evaluate(([id, driver]) => {
    const held = (of) => JSON.parse(document.getElementById(of).textContent);
    const spec = held('jobs-data');
    return window.WaveglassJobModel.fields(spec.kinds.find((k) => k.id === id), { spec, record: driver,
      profiles: held('profiles-spec').profiles, protocols: held('protocols-data').protocols.map((p) => ({ id: p.id, title: p.id })) });
  }, [kind, record]);
  const more = page.locator(`#${prefix}-advanced`);
  if (await more.count() && !(await more.evaluate((e) => e.open))) await more.locator('summary').click();
  const job = { kind };
  for (const d of fields) {
    const id = `#${prefix}-${d.key}`;
    const box = page.locator(`fieldset:has(${id})`);
    if (!(await box.isVisible())) { // it is another receiver's
      if (!d.needs) throw new Error(`${id} does not stand in the form`);
      continue;
    }
    let value = chosen[d.at];
    if (d.kind === 'range') {
      value = d.default === d.max ? d.max - d.step : d.max;
      await page.press(id, 'Home');
      if (Number(await page.inputValue(`${id}-number`)) !== d.min) throw new Error(`${id} does not move its number`);
      await page.fill(`${id}-number`, String(value));
      await page.press(`${id}-number`, 'Tab');
      if (Number(await page.inputValue(id)) !== value) throw new Error(`${id} does not follow its number`);
    } else if (d.kind === 'number') {
      value = d.of === 'freq' ? mhz(d.at) * d.scale : d.max;
      await page.fill(id, String(value / (d.scale || 1)));
    } else if (d.kind === 'choice') {
      value = value || d.options.map((o) => o.value).filter((v) => v !== d.default).pop();
      await page.selectOption(id, String(value));
    } else if (d.kind === 'switch') {
      value = !d.default;
      if (await page.isChecked(id) !== value) await box.locator('label').click();
    } else if (d.kind === 'many') {
      for (const o of d.options) await box.locator(`[value="${o.value}"]`).setChecked(value.includes(o.value));
    } else throw new Error(`${id}: nobody fills a ${d.kind} here`);
    const way = d.at.split('.');
    const last = way.pop();
    way.reduce((into, k) => (into[k] = into[k] || {}), job)[last] = value;
  }
  return job;
};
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
  const more = page.locator(`details${box}, ${box} details`);
  await more.locator('summary').click();
  await more.locator(':scope > :not(summary)').first().waitFor();
  await more.locator('summary').click();
  await more.locator(':scope > :not(summary)').first().waitFor({ state: 'hidden' });
};
/** Opens the list of devices in the top bar (src/radios.js), with the ways to one more and the key's field. */
exports.radios = async (page) => {
  if (!(await page.isVisible('#radio-panel'))) await page.click('#btn-radio');
  await page.waitForSelector('#radio-panel');
  if (!(await page.isVisible('#add-device'))) await page.click('#btn-add');
  const key = await page.$('#remote-key:not([open]) > summary');
  if (key) await key.click();
};
/** Chrome's arguments and an answer for the meeting place of radios over the internet (server/remote.json): a
 *  test's page never asks the public one, whose radios are real. */
const MEETING = require('../server/remote.json').rendezvous;
exports.APART = [`--host-resolver-rules=MAP ${new URL(MEETING).host} ~NOTFOUND`];
exports.MEETING = MEETING;
// While the machine at home is off the public list answers 503: the outage's, and no error of the build under test.
// A room for sharing is empty, and says so after a while, since a page that listens asks again at once. It is answered
// here, for as long as the context lives, and by no route of a step: page.unroute sends a request that is still held to
// the network, past every other route.
exports.nobodyWaits = (context, radios = []) => context.route(`${MEETING}/**`, async (r) => {
  const headers = { 'access-control-allow-origin': '*' };
  if (!new URL(r.request().url()).pathname.includes('/rooms/')) return r.fulfill({ headers, json: { radios } });
  await new Promise((done) => { setTimeout(done, 200); });
  return r.fulfill({ headers, json: { at: 0, heard: [] } }).catch(() => {}); // the page may be closed by now
});
/** Chooses a type of radio, and how it is connected when it is said, in the open list. */
exports.kind = async (page, type, way) => {
  await exports.radios(page);
  await page.check(`[data-type="${type}"] > label input`);
  if (way) await page.check(`[name="add-way"][value="${way}"]`);
};
/** Adds a radio of a type as a reader does: the type, its settings { id: value }, Connect. */
exports.add = async (page, type, { way, fill = {} } = {}) => {
  await exports.kind(page, type, way);
  for (const [id, v] of Object.entries(fill)) await page.fill(`#add-${id}`, v);
  await page.click('#add-connect');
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

// Run against the built site before deployment and against Pages afterwards.
// A new Chrome profile has no serial grants. Observe the actual browser request,
// then drive failures and hot-plug with a device at the Web Serial boundary.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { radios, row, press, kind, add } = require('./panes.cjs');

const root = new URL(process.argv[2] || 'http://127.0.0.1:8076/');
const out = path.join(__dirname, '.out');
const coverage = process.env.WG_COVERAGE;
async function step(name, run) {
  await run();
  console.log('ok  ', name);
}

const FLIPPER = '[data-local^="flipper-"]';

async function firstClick(browser, phone) {
  const page = await browser.newPage({
    viewport: { width: phone ? 390 : 1512, height: 844 }, colorScheme: 'dark',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((u) => u.host !== root.host, (r) => r.abort()); // the meeting place of real radios is not asked
  let release;
  const stalled = new Promise((resolve) => { release = resolve; });
  const status = page.waitForRequest('**/api/status*');
  await page.route('**/api/status*', () => stalled);
  await page.addInitScript(() => {
    const original = Serial.prototype.requestPort;
    Serial.prototype.requestPort = function (options) {
      const gesture = navigator.userActivation.isActive;
      const result = original.call(this, options);
      window.picker = { filters: options.filters, gesture };
      return result;
    };
  });
  try {
    await page.goto(new URL(phone ? 'app/' : 'cs/app/', root).href, {
      waitUntil: 'domcontentloaded',
    });
    await status;
    await kind(page, 'flipper');
    if (phone) assert.ok(await page.evaluate(() => {
      const type = document.querySelector('[data-type="flipper"]').getBoundingClientRect();
      const head = document.querySelector('#radio-panel > :first-child').getBoundingClientRect();
      return type.top >= head.bottom - 1 && document.getElementById('add-connect').getBoundingClientRect().bottom <= innerHeight;
    }), 'the type, its way and Connect are visible below the sticky header on a phone');
    await page.click('#add-connect');
    await page.waitForFunction(() => window.picker);
    assert.deepEqual(await page.evaluate(() => window.picker), {
      filters: [{ usbVendorId: 0x0483, usbProductId: 0x5740 }], gesture: true,
    });
    assert.match(await page.textContent('#add-state'), phone ? /choose the device/ : /vyberte zařízení/);
    assert.ok(await page.isDisabled('#add-connect'));
    assert.deepEqual(errors, []);
  } finally {
    release();
    await page.close();
  }
}

// A HackRF can already be streaming when a new receiver starts. Load the
// application's actual worker script in a fresh worker after attaching the
// profiler. Chrome can otherwise run its entry point before Playwright attaches.
async function usbStartup(page, coverage) {
  const [program] = await Promise.all([
    page.waitForEvent('worker'),
    page.evaluate(() => { window.program = window.WaveglassDsp.air(); }),
  ]);
  const [receiver] = await Promise.all([
    page.waitForEvent('worker'),
    page.evaluate(() => {
      const empty = new Blob([''], { type: 'text/javascript' });
      window.receiver = new Worker(URL.createObjectURL(empty));
    }),
  ]);
  if (coverage) await coverage.keep();
  await receiver.evaluate((url) => importScripts(url), program.url());
  await page.evaluate(async () => {
    const w = window.receiver;
    w.onmessage = ({ data }) => { window.firstBlock = data; };
    w.postMessage({ iq: new Int8Array(262144) });
    const how = { block: 'waveglass.block.receiver.fm-broadcast',
      values: { width: 220000, deemph: 50, stereo: true, blend: true } };
    const plan = { feed: true, rate: 2e6, listen: 98e6, how };
    w.postMessage({ plan, module: await window.WaveglassDsp.module() });
  });
  await page.waitForFunction(() => !!window.firstBlock);
  assert.ok(await page.evaluate(() => {
    const { quality, frames } = window.firstBlock;
    return quality?.listen === 98e6 && frames.length > 0 && frames.every(Number.isFinite);
  }), 'the buffered block produced audio for the selected station');
}

async function recovery(browser) {
  const page = await browser.newPage({ viewport: { width: 1512, height: 844 }, colorScheme: 'dark' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((u) => u.host !== root.host, (r) => r.abort()); // the meeting place of real radios is not asked
  const cov = coverage && await require('./browser-coverage.cjs').record(page);
  await page.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') });
  await page.addInitScript({ path: path.join(__dirname, 'fake-hackrf.js') });
  const set = (k) => page.evaluate((x) => window.__flipper.set(x), k);
  const opens = () => page.evaluate(() => window.__flipper.opens);
  const reads = (id, re) => page.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source]);
  /** The row says that it stopped, and why. */
  const stopped = (re) => page.waitForFunction(([q, r]) => {
    const li = document.querySelector(q)?.closest('li');
    return li && li.querySelector('[data-word]').textContent === 'zastaveno' && new RegExp(r).test(li.querySelector('[data-why]').textContent);
  }, [FLIPPER, re.source]);
  const ready = () => reads('device-about', /Testing/);
  const shot = (selector, name) => page.locator(selector).screenshot({
    path: path.join(out, 'flipper-' + name + '.png'),
  });
  await page.goto(new URL('cs/app/', root).href);
  await page.waitForFunction(() => window.__sdr?.frames > 1);
  await page.click('#btn-play');
  await page.waitForFunction(() => window.__sdr.audioRms > 0.01);
  await page.evaluate(() => {
    const { src, dial, player, frames } = window.__sdr;
    window.initial = { src, dial, player, frames };
  });
  await set({ held: 3 });
  await add(page, 'flipper');
  await stopped(/NetworkError/);
  assert.equal(await opens(), 3, 'a port held by another program is tried three times');
  assert.match(await page.textContent('#add-state'), /NetworkError/, 'it is said where it was asked for too');
  await shot('#radio-panel', 'busy');
  // its row works by keys, and so does the way to forget it
  await page.focus(FLIPPER);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate((q) => document.activeElement.matches(q), FLIPPER), true);
  await set({ openError: 'SecurityError' });
  await page.keyboard.press('Enter');
  await stopped(/nesmí/);
  assert.equal(await opens(), 4, 'a refused permission is asked for once');
  await page.evaluate(() => window.__flipper.plug());
  assert.equal(await opens(), 4, 'and plugging it in again gives none');
  await press(page, 'flipper', 'forget');
  await reads('local-state', /^zapomenuto/);
  await set({ openError: '', cancel: true });
  await add(page, 'flipper');
  await reads('add-state', /vyberte|zvolen/);
  assert.equal(await opens(), 4);
  console.log('ok   keyboard, busy port, explicit chooser, cancellation and permission denial');

  await set({ cancel: false, silent: true });
  await page.click('#add-connect');
  await page.waitForFunction(() => window.__flipper.port.readable?.locked);
  await page.evaluate(() => window.__flipper.unplug());
  await stopped(/odpojen/);
  assert.equal(await page.evaluate(() => window.__flipper.port.readable), null);
  await page.evaluate(() => {
    window.__flipper.set({ silent: false, drop: window.WaveglassFlipperWire.KIND.list });
    window.__flipper.plug();
  });
  await page.waitForFunction(() => window.__flipper.opens === 6);
  await stopped(/odpojen/);
  assert.equal(await page.isVisible('#unit-screen'), false);
  await page.evaluate(() => {
    const list = window.WaveglassFlipperWire.KIND.list;
    window.__flipper.set({ drop: 0, refuse: { [list]: 5 }, held: 3 });
    window.__flipper.plug();
    window.__flipper.plug(); // returned during the pending open
  });
  await ready();
  assert.equal(await opens(), 10);
  await reads('unit-path', /není karta/);
  await page.waitForSelector('#unit-screen');
  await page.focus('#unit-screen');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => window.__flipper.log.includes('key 1 1'));
  await shot('#pane-radio', 'recovered');
  await press(page, 'flipper', 'disconnect');
  await reads('local-state', /^odpojeno$/);
  await page.evaluate(() => window.__flipper.plug());
  assert.equal(await opens(), 10, 'one that was let go of stays so');
  await set({ refuse: {} });
  await press(page, 'flipper');
  await ready();
  await page.evaluate(() => {
    window.__flipper.port.forget = async () => { throw new Error('forget failed'); };
  });
  await press(page, 'flipper', 'disconnect');
  await press(page, 'flipper', 'forget');
  await reads('local-state', /forget failed/);
  await press(page, 'flipper');
  await ready();
  assert.ok(await page.evaluate(() => {
    const { src, dial, player, frames, audioRms } = window.__sdr;
    const start = window.initial;
    return player && src === start.src && player === start.player && dial === start.dial &&
      frames > start.frames && audioRms > 0;
  }), 'the same radio is still playing on the same station');
  console.log('ok   lost prompt, lost card request, replug, keys without a card and continuous audio');

  await step('a device in its pane stays connected through a switch to a radio on USB and back', async () => {
    await press(page, 'hackrf');
    await page.waitForFunction(() => window.__sdr.src.usb && window.__fakeHackrf.radio.mode === 1);
    await radios(page);
    assert.equal((await row(page, 'hackrf')).pressed, 'true');
    assert.deepEqual((await row(page, 'flipper')).acts, ['disconnect']);
    await press(page, 'hackrf', 'disconnect');
    await page.waitForFunction(() => window.__sdr.demo && window.__fakeHackrf.radio.mode === 0);
    await press(page, 'flipper'); // it is connected: its pane is shown
    await page.click('[data-unit-key="back"]');
    await page.waitForFunction(() => window.__flipper.log.includes('key 5 1'));
    assert.equal(await opens(), 12);
  });
  await step('a radio on USB chosen while the browser asks for the other device stays, whatever is answered', async () => {
    await press(page, 'flipper', 'disconnect');
    await set({ known: false });
    await page.evaluate(() => { window.__flipper.port.forget = async () => {}; });
    await press(page, 'flipper', 'forget');
    for (const cancel of [true, false]) {
      await set({ choosing: true, known: false, cancel });
      await add(page, 'flipper');
      await reads('add-state', /okně prohlížeče/);
      await press(page, 'hackrf');
      await page.waitForFunction(() => window.__sdr.src.usb && window.__fakeHackrf.radio.mode === 1);
      await page.evaluate(() => window.__flipper.choose());
      if (cancel) await reads('add-state', /nevybr/); else await ready();
      assert.equal(await opens(), cancel ? 12 : 13);
      assert.ok(await page.evaluate(() => window.__sdr.src.usb && window.__fakeHackrf.radio.mode === 1));
      assert.equal((await row(page, 'hackrf')).pressed, 'true');
      await press(page, 'hackrf', 'disconnect');
      await page.waitForFunction(() => window.__sdr.demo && window.__fakeHackrf.radio.mode === 0);
    }
  });
  await step('a USB receiver processes the block that arrived before its module',
    () => usbStartup(page, cov));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.waitForFunction(() => window.__flipper.port.readable === null);
  assert.deepEqual(errors, []);
  if (cov) fs.writeFileSync(coverage, JSON.stringify(await cov.stop()));
  await page.close();
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  });
  try {
    await step('the list of types reaches Web Serial on a phone before a server answers',
      () => firstClick(browser, true));
    await step('the Czech list of types reaches Web Serial before a server answers',
      () => firstClick(browser, false));
    await step('a Flipper recovers while the same radio keeps playing', () => recovery(browser));
  } finally {
    await browser.close();
  }
})();

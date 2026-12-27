// Run against the built site before deployment and against Pages afterwards.
// A new Chrome profile has no serial grants. Observe the actual browser request,
// then drive failures and hot-plug with a device at the Web Serial boundary.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { radios, pane } = require('./panes.cjs');
const { ours } = require('./request.cjs');

const root = new URL(process.argv[2] || 'http://127.0.0.1:8076/');
const out = path.join(__dirname, '.out');
const coverage = process.env.WG_COVERAGE;
async function step(name, run) {
  await run();
  console.log('ok  ', name);
}

async function firstClick(browser, fromMenu) {
  const page = await browser.newPage({
    viewport: { width: fromMenu ? 390 : 1512, height: 844 }, colorScheme: 'dark',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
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
    await page.goto(new URL(fromMenu ? 'app/' : 'cs/app/', root).href, {
      waitUntil: 'domcontentloaded',
    });
    await status;
    assert.equal(await page.textContent('#btn-usb [data-name]'), 'HackRF One');
    if (fromMenu) {
      await radios(page);
      await page.click('#radio-usb-shortcut');
      assert.ok(await page.evaluate(() => {
        const row = document.getElementById('btn-radio-flipper').getBoundingClientRect();
        const head = document.getElementById('radio-usb-shortcut').getBoundingClientRect();
        return row.top >= head.bottom && row.bottom <= innerHeight;
      }), 'the Flipper row is visible below the sticky header on a phone');
    }
    else await pane(page, 'flipper');
    const id = fromMenu ? '#btn-radio-flipper' : '#btn-flipper';
    await page.click(id);
    await page.waitForFunction(() => window.picker);
    assert.deepEqual(await page.evaluate(() => window.picker), {
      filters: [{ usbVendorId: 0x0483, usbProductId: 0x5740 }], gesture: true,
    });
    const text = await page.textContent('#flipper-state');
    assert.equal(text, await page.textContent('#radio-flipper-state'));
    assert.match(text, fromMenu ? /choose the Flipper/ : /vyberte Flipper/);
    assert.ok(await page.isDisabled('#btn-flipper'));
    assert.ok(await page.isDisabled('#btn-radio-flipper'));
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

async function unavailable(browser) {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'serial', { value: undefined });
    Object.defineProperty(navigator, 'usb', { value: undefined });
  });
  await page.goto(new URL('app/?pane=radios', root).href);
  await page.waitForFunction(() => window.__sdr?.frames > 1);
  await page.click('#radio-usb-shortcut');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'usb');
  assert.ok(await page.isDisabled('#btn-radio-flipper'));
  assert.ok(await page.isDisabled('#btn-usb'));
  assert.match(await page.textContent('#radio-flipper-state'), /no Web Serial/);
  assert.match(await page.textContent('#usb-state'), /no WebUSB/);
  assert.equal((await call(page, 'status')).page.flipper.supported, false);
  await page.close();
}

async function call(page, name, args = {}) {
  const reply = await page.webmcp.callTool(name, args);
  assert.ok(!reply.isError, name);
  return JSON.parse(reply.content[0].text);
}

async function catalogue(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [id, target, control] of [
    ['radio-selector', 'radios', '#radio-panel'],
    ['flipper-zero', 'flipper', '#btn-flipper'],
  ]) {
    const response = await page.request.get(new URL(`api/features/${id}.json`, root).href);
    assert.ok(response.ok());
    const feature = await response.json();
    const query = new URL(feature.app).search;
    assert.equal(query, '?pane=' + target);
    await page.goto(new URL('app/' + query, root).href);
    await page.waitForSelector(control);
    await page.waitForFunction(() => window.__sdr?.webmcp?.offered);
    const record = await call(page, 'entity', { kind: 'feature', id });
    assert.deepEqual(record.facts, feature.facts);
    assert.equal(record.app, feature.app);
    for (const [kind, related] of Object.entries(feature.relations)) {
      assert.deepEqual(record.relations[kind], related.map((e) => e.id));
    }
    assert.equal(record.facts.connection.role, target === 'radios' ? 'selector' : 'companion');
    assert.deepEqual((await call(page, 'status')).page.flipper,
      { supported: true, busy: false, connected: false, listening: false });
    assert.equal(await page.evaluate(() => window.__flipper.opens), 0);
  }
  await page.setViewportSize({ width: 1512, height: 844 });
  await page.goto(new URL('app/?f=434&m=nfm', root).href);
  await page.waitForFunction(() => window.__sdr?.frames > 1);
  await page.click('#btn-band-edit');
  assert.equal(await page.textContent('#band-file'), 'bands/433-mhz-ism.rhai');
  const script = path.join(__dirname, '../examples/bands/433-mhz-ism.rhai');
  await page.fill('#band-script', fs.readFileSync(script, 'utf8'));
  await page.click('#band-apply');
  await page.waitForSelector('#panel-density');
  assert.equal(await page.locator('#tab-devices').count(), 0);
  await page.click('#band-reset');
  await page.waitForSelector('#tab-devices', { state: 'attached' });
  assert.equal(await page.evaluate(() => window.__flipper.opens), 0);
}

async function recovery(browser) {
  const page = await browser.newPage({ viewport: { width: 1512, height: 844 }, colorScheme: 'dark' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cov = coverage && await require('./browser-coverage.cjs').record(page);
  await page.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') });
  await page.addInitScript({ path: path.join(__dirname, 'fake-hackrf.js') });
  await step('the API, WebMCP and the Rhai example open the right controls without USB access',
    () => catalogue(page));
  const set = (k) => page.evaluate((x) => window.__flipper.set(x), k);
  const opens = () => page.evaluate(() => window.__flipper.opens);
  const ready = (re) => page.waitForFunction((pattern) =>
    !document.getElementById('btn-flipper').disabled &&
    new RegExp(pattern).test(document.getElementById('flipper-state').textContent), re.source);
  const shot = (selector, name) => page.locator(selector).screenshot({
    path: path.join(out, 'flipper-' + name + '.png'),
  });
  await page.goto(new URL('cs/app/', root).href);
  await page.waitForFunction(() => window.__sdr?.frames > 1);
  // with no address the page is back where the catalogue left it: narrow FM at 434 MHz, where nobody speaks
  await page.click('#btn-play');
  await page.click('#btn-unsquelch'); // it says that it is silent, and opens
  await page.waitForFunction(() => window.__sdr.audioRms > 0.01);
  await page.evaluate(() => {
    const { src, dial, player, frames } = window.__sdr;
    window.initial = { src, dial, player, frames };
  });
  await radios(page);
  await page.locator('#radio-usb-shortcut').press('Enter');
  const focus = () => page.evaluate(() => document.activeElement.id);
  assert.equal(await focus(), 'btn-radio-flipper');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focus(), 'btn-usb');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Home');
  const first = await focus();
  await page.keyboard.press('End');
  assert.notEqual(await focus(), first);
  await page.keyboard.press('ArrowDown');
  assert.equal(await focus(), first);
  await page.click('#radio-usb-shortcut');
  assert.equal(await focus(), 'btn-radio-flipper');
  await set({ known: true, held: 3 });
  await page.keyboard.press('Enter');
  await ready(/NetworkError/);
  assert.equal((await call(page, 'status')).page.flipper.connected, false);
  assert.equal(await opens(), 3);
  assert.ok(await page.isVisible('#btn-radio-flipper-pick'));
  await shot('#radio-panel', 'busy');
  await page.keyboard.press('Escape');
  await pane(page, 'flipper');
  await set({ cancel: true });
  await page.click('#btn-flipper-pick');
  await ready(/vybr|zvolen/);
  assert.equal(await opens(), 3);
  await set({ cancel: false, openError: 'SecurityError' });
  await page.click('#btn-flipper');
  await ready(/nesmí/);
  assert.equal(await opens(), 4);
  console.log('ok   keyboard, busy port, explicit chooser, cancellation and permission denial');

  await set({ openError: '', silent: true });
  await page.click('#btn-flipper-pick');
  await page.waitForFunction(() => window.__flipper.port.readable?.locked);
  await page.evaluate(() => window.__flipper.unplug());
  await ready(/odpojen/);
  assert.equal(await page.evaluate(() => window.__flipper.port.readable), null);
  await page.evaluate(() => {
    window.__flipper.set({ silent: false, drop: window.WaveglassFlipperWire.KIND.list });
    window.__flipper.plug();
  });
  await page.waitForFunction(() => window.__flipper.opens === 6);
  await ready(/odpojen/);
  assert.equal(await page.isVisible('#flipper-screen'), false);
  await page.evaluate(() => {
    const list = window.WaveglassFlipperWire.KIND.list;
    window.__flipper.set({ drop: 0, refuse: { [list]: 5 }, held: 3 });
    window.__flipper.plug();
    window.__flipper.plug(); // returned during the pending open
  });
  await ready(/Testing/);
  assert.equal(await opens(), 10);
  assert.match(await page.textContent('#flipper-path'), /není karta/);
  await page.waitForSelector('#flipper-screen');
  assert.deepEqual((await call(page, 'status')).page.flipper,
    { supported: true, busy: false, connected: true, listening: false });
  await page.focus('#flipper-screen');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => window.__flipper.log.includes('key 1 1'));
  await shot('#pane-flipper', 'recovered');
  await radios(page);
  await page.click('#btn-radio-flipper-show');
  await page.click('#btn-flipper');
  await ready(/^odpojeno$/);
  assert.equal((await call(page, 'status')).page.flipper.connected, false);
  await page.evaluate(() => window.__flipper.plug());
  assert.equal(await opens(), 10);
  await set({ refuse: {} });
  await page.click('#btn-flipper');
  await ready(/Testing/);
  await page.evaluate(() => {
    window.__flipper.port.forget = async () => { throw new Error('forget failed'); };
  });
  await page.click('#btn-flipper-forget');
  await ready(/forget failed/);
  await page.click('#btn-flipper');
  await ready(/Testing/);
  assert.ok(await page.evaluate(() => {
    const { src, dial, player, frames, audioRms } = window.__sdr;
    const start = window.initial;
    return player && src === start.src && player === start.player && dial === start.dial &&
      frames > start.frames && audioRms > 0;
  }), 'the same radio is still playing on the same station');
  console.log('ok   lost prompt, lost card request, replug, keys without a card and continuous audio');

  await step('a Flipper stays connected through a switch to HackRF and back', async () => {
    await radios(page);
    await page.click('#btn-usb');
    await page.waitForFunction(() => window.__sdr.src.usb && window.__fakeHackrf.radio.mode === 1);
    await radios(page);
    assert.equal(await page.getAttribute('#btn-usb', 'aria-pressed'), 'true');
    assert.equal(await page.textContent('#btn-radio-flipper [data-action]'), 'Odpojit Flipper');
    await page.click('#btn-usb');
    await page.waitForFunction(() => window.__sdr.demo && window.__fakeHackrf.radio.mode === 0);
    await radios(page);
    await page.click('#btn-radio-flipper-show');
    await page.click('[data-flipper-key="back"]');
    await page.waitForFunction(() => window.__flipper.log.includes('key 5 1'));
    assert.equal(await opens(), 12);
  });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await ready(/^odpojeno$/);
  assert.equal(await page.evaluate(() => window.__flipper.port.readable), null);
  await step('a HackRF selected during the serial chooser survives cancel and accept', async () => {
    for (const cancel of [true, false]) {
      await set({ choosing: true, known: false, cancel });
      await radios(page);
      await page.click('#btn-radio-flipper');
      await page.waitForFunction(() =>
        /vyberte Flipper/.test(document.getElementById('radio-flipper-state').textContent));
      await page.click('#btn-usb');
      await page.waitForFunction(() => window.__sdr.src.usb && window.__fakeHackrf.radio.mode === 1);
      await page.evaluate(() => window.__flipper.choose());
      await ready(cancel ? /vybr|zvolen/ : /Testing/);
      assert.equal(await opens(), cancel ? 12 : 13);
      assert.equal(await page.getAttribute('#btn-usb', 'aria-pressed'), 'true');
      assert.ok(await page.evaluate(() => window.__sdr.src.usb && window.__fakeHackrf.radio.mode === 1));
      await radios(page);
      await page.click('#btn-usb');
      await page.waitForFunction(() => window.__sdr.demo && window.__fakeHackrf.radio.mode === 0);
    }
    await page.click('#btn-flipper');
    await ready(/^odpojeno$/);
  });
  await step('a USB receiver processes the block that arrived before its module',
    () => usbStartup(page, cov));
  assert.deepEqual(errors, []);
  if (cov) fs.writeFileSync(coverage, JSON.stringify(await cov.stop()));
  await page.close();
}

(async () => {
  await ours(root);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--enable-features=WebMCP'],
  });
  try {
    await step('the radio selector reaches Web Serial before a server answers',
      () => firstClick(browser, true));
    await step('the Czech Flipper pane reaches Web Serial before a server answers',
      () => firstClick(browser, false));
    await step('the USB shortcut focuses the explanation when neither API is available',
      () => unavailable(browser));
    await step('a Flipper recovers while the same radio keeps playing', () => recovery(browser));
  } finally {
    await browser.close();
  }
})();

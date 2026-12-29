// The page and a real Flipper Zero on this Mac's USB, through Chrome's own Web Serial: what the model of
// test/fake-flipper.js cannot show. Chrome's window for choosing a port is no page, so a test cannot
// answer it; the port is allowed beforehand in a profile made for this run and deleted after it, as
// Chrome itself keeps a choice. It reads, listens, and presses arrows and Back; it transmits nothing.
//
//   node scripts/build.mjs && WAVEGLASS_REAL_RADIO=yes node test/flipper-real.cjs [--headed] [--chrome <path>] [--out test/.out]
//
// Exit 0 pass, 1 fail, 12 no Flipper here (so CI, which has none, does not run it).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { press } = require('./panes.cjs');
const { meant } = require('./no-radio.cjs');

meant('this suite');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const CHROME = flag('--chrome', process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const pages = new Map(['/', '/cs/'].map((route) =>
  [route, fs.readFileSync(path.join(__dirname, '../dist', route, 'app/index.html'))]));

const found = process.platform === 'darwin' ? fs.readdirSync('/dev').map((n) => /^cu\.usbmodem(flip_\w+)\d$/.exec(n)).find(Boolean) : null;
if (!found) { console.log('no Flipper Zero on this computer (this test knows macOS)'); process.exit(12); }

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((q, r) => {
    const body = pages.get(new URL(q.url, 'http://x').pathname);
    if (!body) return r.writeHead(404).end();
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end(body);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-flipper-'));
  fs.mkdirSync(path.join(profile, 'Default'));
  const allowed = { name: 'Flipper', vendor_id: 0x0483, product_id: 0x5740, serial_number: found[1], usb_driver: 'com.apple.driver.usb.cdc.acm' };
  fs.writeFileSync(path.join(profile, 'Default/Preferences'), JSON.stringify({ profile: { content_settings: { exceptions: {
    serial_chooser_data: { [`${origin},*`]: { last_modified: '13400000000000000', setting: { 'chosen-objects': [allowed] } } } } } } }));
  const browser = await chromium.launchPersistentContext(profile, { executablePath: CHROME, headless: !argv.includes('--headed'), viewport: { width: 1280, height: 900 } });
  // Later steps rely on the session opened by the first one.
  const step = async (name, fn) => {
    console.log(`test ${name}`);
    await fn();
    console.log(`ok   ${name}`);
  };
  try {
    const page = browser.pages()[0];
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const reads = (id, re) => page.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source], { timeout: 15000 })
      .catch(async () => { throw new Error(`${id} says "${await page.textContent(`#${id}`)}"`); });
    const connect = async () => { await press(page, 'flipper'); await reads('device-about', / · firmware .+ · battery \d+ %$/); };
    const screen = () => page.evaluate(() => [...document.getElementById('unit-screen').getContext('2d').getImageData(0, 0, 128, 64).data].filter((_, i) => i % 4 === 0).join(''));
    const drawn = (before) => page.waitForFunction((was) => { const d = [...document.getElementById('unit-screen').getContext('2d').getImageData(0, 0, 128, 64).data].filter((_, i) => i % 4 === 0).join(''); return /^(?=.*255)/.test(d) && d !== was; }, before, { timeout: 3000 });
    await page.goto(`${origin}/`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
    await step('the list of radios connects it', connect);
    await step('its screen is drawn', () => drawn(''));
    await step('its card is listed', () => page.waitForSelector('#unit-files button'));
    await step('a button changes its screen, and Back goes back', async () => {
      const before = await screen();
      // an arrow only: which one does anything depends on where the device stands
      let moved = false;
      for (const key of ['down', 'right', 'up', 'left']) {
        await page.click(`[data-unit-key="${key}"]`);
        moved = await drawn(before).then(() => true, () => false);
        if (moved) break;
      }
      assert.ok(moved, 'no arrow changed the screen');
      await page.locator('#pane-radio').screenshot({ path: path.join(OUT, 'flipper-real.png') });
      await page.click('[data-unit-key="back"]');
    });
    await step('it listens on 433.92 MHz, and its screen comes back', async () => {
      await page.click('#btn-unit-listen');
      await reads('unit-ear', /^listening on 433\.92 MHz/);
      await page.waitForTimeout(Number(flag('--listen', '3')) * 1000);
      console.log(`     heard: ${(await page.$$eval('#unit-heard > li', (l) => l.map((x) => x.innerText.replace(/\n+/g, ' | ')))).join('\n            ') || 'nothing in that time'}`);
      await page.locator('#pane-radio').screenshot({ path: path.join(OUT, 'flipper-heard.png') });
      await page.click('#btn-unit-listen');
      await page.waitForSelector('#unit-screen');
      await drawn('');
    });
    await step('five times over: disconnected, connected', async () => {
      for (let i = 0; i < 5; i++) {
        await press(page, 'flipper', 'disconnect');
        await reads('local-state', /^disconnected$/);
        await connect();
      }
    });
    await step('a page loaded again while connected gets it back', async () => {
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await connect();
    });
    await step('a second tab can retry after the first tab releases the port', async () => {
      const other = await browser.newPage();
      other.on('pageerror', (e) => errors.push(e.message));
      await other.goto(`${origin}/cs/`);
      await press(other, 'flipper');
      await other.waitForFunction(() => /Port USB.*NetworkError/.test(document.querySelector('[data-local^="flipper-"]').closest('li').querySelector('[data-why]').textContent), null, { timeout: 15000 });
      await press(page, 'flipper', 'disconnect');
      await reads('local-state', /^disconnected$/);
      await press(other, 'flipper');
      await other.waitForSelector('#unit-screen');
      await other.waitForFunction(() => document.getElementById('unit-screen')
        .getContext('2d').getImageData(0, 0, 128, 64).data.some((n, i) => i % 4 === 3 && n));
      await press(other, 'flipper', 'disconnect');
      await other.waitForFunction(() => document.getElementById('local-state').textContent === 'odpojeno');
      await other.close();
      await connect();
    });
    await step('the port is free at the end, and the page had no error', async () => {
      await press(page, 'flipper', 'disconnect');
      await reads('local-state', /^disconnected$/);
      assert.deepEqual(errors, []);
    });
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})();

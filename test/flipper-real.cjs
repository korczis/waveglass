// The page and a real Flipper Zero on this Mac's USB, through Chrome's own Web Serial: what the model of
// test/fake-flipper.js cannot show. Chrome's window for choosing a port is no page, so a test cannot
// answer it; the port is allowed beforehand in a profile made for this run and deleted after it, as
// Chrome itself keeps a choice. It reads, listens, and presses arrows and Back; it transmits nothing.
//
//   node scripts/build.mjs && node test/flipper-real.cjs [--headed] [--chrome <path>] [--out test/.out]
//
// Exit 0 pass, 1 fail, 12 no Flipper here (so CI, which has none, does not run it).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { radios } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const CHROME = flag('--chrome', process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const PAGE = fs.readFileSync(path.join(__dirname, '../dist/app/index.html'));

const found = process.platform === 'darwin' ? fs.readdirSync('/dev').map((n) => /^cu\.usbmodem(flip_\w+)\d$/.exec(n)).find(Boolean) : null;
if (!found) { console.log('no Flipper Zero on this computer (this test knows macOS)'); process.exit(12); }

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((q, r) => { if (new URL(q.url, 'http://x').pathname === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGE); } else { r.writeHead(404); r.end(); } });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-flipper-'));
  fs.mkdirSync(path.join(profile, 'Default'));
  const allowed = { name: 'Flipper', vendor_id: 0x0483, product_id: 0x5740, serial_number: found[1], usb_driver: 'com.apple.driver.usb.cdc.acm' };
  fs.writeFileSync(path.join(profile, 'Default/Preferences'), JSON.stringify({ profile: { content_settings: { exceptions: {
    serial_chooser_data: { [`${origin},*`]: { last_modified: '13400000000000000', setting: { 'chosen-objects': [allowed] } } } } } } }));
  const browser = await chromium.launchPersistentContext(profile, { executablePath: CHROME, headless: !argv.includes('--headed'), viewport: { width: 1280, height: 900 } });
  let failed = 0;
  const step = async (name, fn) => { try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed += 1; console.log(`FAIL ${name}: ${e.message}`); } };
  try {
    const page = browser.pages()[0];
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const reads = (id, re) => page.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source], { timeout: 15000 })
      .catch(async () => { throw new Error(`${id} says "${await page.textContent(`#${id}`)}"`); });
    const connect = async () => { await radios(page); await page.click('#btn-radio-flipper'); await reads('flipper-state', / · firmware .+ · battery \d+ %$/); };
    const screen = () => page.evaluate(() => [...document.getElementById('flipper-screen').getContext('2d').getImageData(0, 0, 128, 64).data].filter((_, i) => i % 4 === 0).join(''));
    const drawn = (before) => page.waitForFunction((was) => { const d = [...document.getElementById('flipper-screen').getContext('2d').getImageData(0, 0, 128, 64).data].filter((_, i) => i % 4 === 0).join(''); return /^(?=.*255)/.test(d) && d !== was; }, before, { timeout: 3000 });
    await page.goto(`${origin}/`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
    await step('the list of radios connects it', connect);
    await step('its screen is drawn', () => drawn(''));
    await step('its card is listed', () => page.waitForSelector('#flipper-files button'));
    await step('a button changes its screen, and Back goes back', async () => {
      const before = await screen();
      // an arrow only: which one does anything depends on where the device stands
      let moved = false;
      for (const key of ['down', 'right', 'up', 'left']) {
        await page.click(`[data-flipper-key="${key}"]`);
        moved = await drawn(before).then(() => true, () => false);
        if (moved) break;
      }
      assert.ok(moved, 'no arrow changed the screen');
      await page.locator('#pane-flipper').screenshot({ path: path.join(OUT, 'flipper-real.png') });
      await page.click('[data-flipper-key="back"]');
    });
    await step('it listens on 433.92 MHz, and its screen comes back', async () => {
      await page.click('#btn-flipper-listen');
      await reads('flipper-ear', /^listening on 433\.92 MHz/);
      await page.waitForTimeout(Number(flag('--listen', '3')) * 1000);
      console.log(`     heard: ${(await page.$$eval('#flipper-heard > li', (l) => l.map((x) => x.innerText.replace(/\n+/g, ' | ')))).join('\n            ') || 'nothing in that time'}`);
      await page.locator('#pane-flipper').screenshot({ path: path.join(OUT, 'flipper-heard.png') });
      await page.click('#btn-flipper-listen');
      await page.waitForSelector('#flipper-screen');
      await drawn('');
    });
    await step('five times over: disconnected, connected', async () => {
      for (let i = 0; i < 5; i++) {
        await radios(page);
        await page.click('#btn-radio-flipper');
        await reads('flipper-state', /^disconnected$/);
        await connect();
      }
    });
    await step('a page loaded again while connected gets it back', async () => {
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await connect();
    });
    await step('a second page is told who holds it', async () => {
      const other = await browser.newPage();
      await other.goto(`${origin}/`);
      await other.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await radios(other);
      await other.click('#btn-radio-flipper');
      await other.waitForFunction(() => /another program or tab holds the Flipper/.test(document.getElementById('radio-flipper-state').textContent), null, { timeout: 15000 });
      await other.close();
    });
    await step('the port is free at the end, and the page had no error', async () => {
      await page.click('#btn-flipper');
      await reads('flipper-state', /^disconnected$/);
      assert.deepEqual(errors, []);
    });
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
  process.exitCode = failed ? 1 : 0;
})();

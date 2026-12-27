// Read-only acceptance check against the built site or a deployed radio. No key or recorded audio.
'use strict';
const assert = require('node:assert/strict');
const { ours } = require('./request.cjs');

async function observe(page) {
  await page.waitForSelector('#btn-unlock');
  const dial = () => page.evaluate(() => {
    const s = window.__sdr;
    return [s.dial, s.params.listen, s.params.freq, s.zoom, location.href];
  });
  const before = await dial();
  assert.equal(await page.evaluate(() => window.__sdr.src.mayTune), false);
  await page.click('#tune-up');
  await page.waitForSelector('#in-remote-key:focus');
  await page.waitForTimeout(450);
  assert.deepEqual(await dial(), before);
  assert.equal(await page.inputValue('#in-remote-key'), '');
  assert.equal(await page.isVisible('#tune-error'), false);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#radio-panel', { state: 'hidden' });
  assert.deepEqual(await dial(), before);
}
module.exports = { observe };

async function live() {
  const { chromium } = require('playwright-core');
  const site = new URL(process.argv[2]);
  assert.ok(!site.search && !site.hash && !site.username && !site.password);
  await ours(site).catch((e) => { console.error(e.message); throw e; });
  const remote = process.argv[3];
  assert.match(remote, /^[a-z0-9-]{1,32}$/);
  site.searchParams.set('remote', remote);
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.name));
    await page.goto(site.href);
    await page.waitForFunction(() => {
      const s = window.__sdr;
      return s?.src?.remote && !s.src.mayTune && s.last?.simulated === false &&
        s.last.listen === s.params.listen && s.last.freq === s.params.freq;
    }, null, { timeout: 60000 });
    const start = await page.evaluate(() => window.__sdr.frames);
    await observe(page);
    await page.waitForFunction((n) => window.__sdr.frames > n + 4, start);
    if (await page.evaluate(() => !!window.__sdr.params.listen)) {
      await page.click('#btn-play');
      await page.waitForFunction(() => window.__sdr.audio?.received > 2);
      await page.click('#btn-play');
    }
    assert.deepEqual(errors, []);
    console.log('Live frames and read-only tuning verified. No RF content retained.');
  } finally { await browser.close(); }
}

if (require.main === module) live().catch((e) => {
  console.error('Observation failed', e.name);
  process.exitCode = 1;
});

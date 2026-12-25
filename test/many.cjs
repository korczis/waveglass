// One server, many radios, in a real browser: the Rust server (native/server/front.rs) starts a process
// for each simulated radio, the page lists them, two readers hear different ones, and an operator changes
// one from the command line while the other plays.
//
//   scripts/native.sh && node test/many.cjs [--python python3] [--page dist/app/index.html] [--chrome <path>] [--out test/.out]
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { radios } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const PROGRAM = path.join(ROOT, 'server/native/waveglass');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-many-'));
const env = { ...process.env, WAVEGLASS_ROOT: ROOT, WAVEGLASS_STATE: state, WAVEGLASS_PORT: '0', WAVEGLASS_ADDR: '', WAVEGLASS_ONLY: '', WAVEGLASS_TOKEN: '',
  WAVEGLASS_PYTHON: flag('--python', process.env.WAVEGLASS_PYTHON || 'python3'), WAVEGLASS_PAGE: path.resolve(flag('--page', path.join(ROOT, 'dist/app/index.html'))) };

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 4).join(' ')}`); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  env.WAVEGLASS_ADMIN_KEY = execFileSync(PROGRAM, ['admin-key'], { env, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  const server = spawn(PROGRAM, ['serve'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise((ok, no) => {
    server.on('exit', (code) => no(new Error(`the server ended (${code})`)));
    server.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) ok(m[0]); });
  });
  const radio = (...args) => execFileSync(PROGRAM, ['radio', ...args], { env: { ...env, WAVEGLASS_URL: url } }).toString();
  const browser = await chromium.launch({ executablePath: flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome'), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const open = async (query, size = { width: 1600, height: 1000 }) => {
    const page = await browser.newPage({ viewport: size });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${url}/${query}`);
    return page;
  };
  const title = (page, t) => page.waitForFunction((x) => document.getElementById('page-title').textContent.endsWith(x), t, { timeout: 20000 });
  const frames = async (page) => {
    const n = await page.evaluate(() => (window.__sdr ? window.__sdr.frames : 0));
    await page.waitForFunction((k) => window.__sdr && window.__sdr.frames > k + 3, n, { timeout: 20000 });
  };
  const names = (page) => page.$$eval('#bridges-list button', (bs) => bs.map((b) => [b.dataset.bridge, b.querySelector('[data-name]').textContent, b.getAttribute('aria-pressed')]));
  try {
    for (const [id, name] of [['attic', 'Attic'], ['garden', 'Garden']]) {
      radio('add', id, 'sim', `name=${name}`);
      radio('on', id);
    }
    const one = await open('?f=98.000&sr=8&m=wfm');
    let two;

    await step('one server lists its radios, and a choice opens the other with its own tuning', async () => {
      await title(one, 'Attic');
      await frames(one);
      await radios(one);
      await one.waitForFunction(() => document.querySelectorAll('#bridges-list button').length === 2, null, { timeout: 20000 });
      assert.deepEqual(await names(one), [['attic', 'Attic', 'true'], ['garden', 'Garden', 'false']]);
      await one.screenshot({ path: path.join(OUT, 'many-radios.png') });
      two = await open('?bridge=garden&f=105.000&sr=8&m=wfm', { width: 390, height: 844 });
      await title(two, 'Garden');
      await two.waitForFunction(() => window.__sdr.params.freq === 105e6 && window.__sdr.last && window.__sdr.last.freq === 105e6, null, { timeout: 20000 });
      await one.waitForFunction(() => window.__sdr.params.freq === 98e6 && window.__sdr.last.freq === 98e6);
    });

    await step('a radio plays while another is switched off, and it comes back to its reader by itself', async () => {
      await one.keyboard.press('Escape');
      await one.evaluate(() => { window.__sdr.dial = 99.1e6; });
      await one.click('#btn-play');
      await one.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
      radio('off', 'garden');
      await two.waitForSelector('#no-radio:not(.hidden)', { timeout: 20000 });
      await frames(one);
      assert.ok(await one.evaluate(() => window.__sdr.audioRms > 0.01));
      radio('on', 'garden');
      await two.waitForFunction(() => document.getElementById('no-radio').classList.contains('hidden'), null, { timeout: 30000 });
      await frames(two);
    });

    await step('a page of another site neither tunes nor manages', async () => {
      const other = await browser.newPage();
      await other.route('http://stranger.example/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>stranger</title>' }));
      await other.goto('http://stranger.example/');
      await other.evaluate((u) => Promise.all([fetch(`${u}/api/tune?bridge=attic`, { method: 'POST', mode: 'no-cors', body: '{"freq": 433920000}' }),
        fetch(`${u}/api/radios`, { method: 'POST', mode: 'no-cors', body: '{}' })].map((p) => p.catch(() => 0))), url);
      assert.equal((await (await fetch(`${url}/api/params?bridge=attic`)).json()).freq, 98e6);
      assert.equal(radio('list').trim().split('\n').length, 2);
    });

    await step('no page errors', async () => assert.deepEqual(errors, []));
  } finally {
    await browser.close();
    server.removeAllListeners('exit');
    server.kill();
    fs.rmSync(state, { recursive: true, force: true });
  }
  console.log(failures ? `many radios: ${failures} failed` : 'many radios: all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

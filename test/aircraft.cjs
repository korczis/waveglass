// The ADS-B band on a radio of every sample rate ours offer, in a real browser: a click on the band puts
// the centre where aircraft are read, and every simulated aircraft is listed. Where a reader tunes away
// from there, the panel, the HTTP API, MCP and the page's agent say what is missing. One Rust server
// runs a simulated radio for each rate (a driver of one's own over the shipped record of the simulator).
//
//   scripts/native.sh && node test/aircraft.cjs [--page dist/app/index.html] [--chrome <path>] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { chooseBand, pane, tuneForm } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-aircraft-'));
const json = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const MODE_S = json('server/protocols.json').protocols.find((p) => p.id === 'mode-s');
/** The aircraft the simulator sends: bytes 2 to 4 of a frame name the aircraft. */
const SENT = new Set(MODE_S.example.frames.map((f) => f.slice(2, 8))).size;
const RTL = json('drivers/rtlsdr.json').rates;
/** Every rate the receiver of aircraft takes, of every radio there is a record for. */
const RATES = [...new Set(['rtlsdr', 'hackrf', 'sim'].flatMap((d) => json(`drivers/${d}.json`).rates))]
  .filter((r) => r >= 2e6 * MODE_S.radio.within && r <= 10e6).sort((a, b) => a - b);

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 4).join(' ')}`); }
}

/** A simulated radio that offers these rates alone. */
const radio = (id, rates) => {
  fs.writeFileSync(path.join(state, 'drivers', `${id}.rhai`), `compose([base("sim"), #{ label: "Simulated ${id}", rates: [${rates}], default_rate: ${rates.at(-1)} }])\n`);
  return { id, name: id, driver: id, enabled: true };
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(path.join(state, 'drivers'));
  const radios = [...RATES.map((r) => radio(`at-${r / 1e5}`, [r])), radio('dongle', RTL), radio('narrow', RTL.filter((r) => r < 2e6))];
  fs.writeFileSync(path.join(state, 'radios.json'), JSON.stringify({ schema: 'waveglass-radios/1', revision: 1, radios }));
  const env = { ...process.env, WAVEGLASS_ROOT: ROOT, WAVEGLASS_STATE: state, WAVEGLASS_PORT: '0', WAVEGLASS_ADDR: '', WAVEGLASS_ONLY: '', WAVEGLASS_TOKEN: '',
    WAVEGLASS_PAGE: path.resolve(flag('--page', path.join(ROOT, 'dist/app/index.html'))) };
  const server = spawn(path.join(ROOT, 'server/native/waveglass'), ['serve'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise((ok, no) => {
    server.on('exit', (code) => no(new Error(`the server ended (${code})`)));
    server.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) ok(m[0]); });
  });
  const browser = await chromium.launch({ executablePath: flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome'), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const open = async (id) => {
    await page.goto(`${url}/?bridge=${id}&f=98.000`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.params);
  };
  const adsb = async () => {
    await pane(page, 'tune');
    await chooseBand(page, 'ads-b');
    await page.waitForFunction(() => Math.abs(window.__sdr.last.freq - 1090e6) < 5e6);
    if (page.viewportSize().width < 1024) await page.click('#toggleSidebarMobile'); // on a phone the list of bands lies over the view
    await page.click('#tab-devices');
  };
  const listed = () => page.waitForFunction((n) => [...document.querySelectorAll('#panel-devices li a')].filter((a) => /^SIM\d/.test(a.textContent)).length === n, SENT, { timeout: 90000 });
  const at = () => page.evaluate(() => [window.__sdr.last.freq / 1e6, window.__sdr.last.rate / 1e6]);
  const says = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('panel-devices').innerText), re.source);
  const wide = async () => { // nothing of the panel is wider than the screen
    const [need, have] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(need <= have, `the page is ${need} px wide on ${have}`);
  };
  try {
    for (const rate of RATES) {
      await step(`at ${rate / 1e6} MS/s a click on ADS-B lists all ${SENT} aircraft sent`, async () => {
        await open(`at-${rate / 1e5}`);
        await adsb();
        await listed();
        assert.deepEqual(await at(), [1090 + Math.min(2, rate / 2e6 - MODE_S.radio.within), rate / 1e6]);
      });
    }
    await step('on a dongle at 390 px ADS-B lists the aircraft, and the page is as wide as the phone', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open('dongle');
      await adsb();
      await listed();
      assert.deepEqual(await at(), [1090.2, 2.4]);
      await wide();
      await page.locator('#panel-devices').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, 'aircraft-390.png') });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.locator('#panel-devices').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, 'aircraft-1280.png') });
    });
    const told = /1090 MHz is in view and cannot be read from this centre: tune between 1089\.8 and 1090\.2 MHz/;
    await step('tuned away from there, the panel, the agent, the HTTP API and MCP say where to tune', async () => {
      await tuneForm(page, { 'in-freq': '1091' });
      await page.waitForFunction(() => window.__sdr.last.freq === 1091e6);
      await says(told);
      await assert.rejects(page.evaluate(() => window.WaveglassApp.AGENT.devices()), told);
      const frame = await (await fetch(`${url}/api/spectrum?bridge=dongle`)).json();
      assert.deepEqual([frame.devices, frame.devices_need], [null, { hz: 1090e6, rates: [2e6, 10e6], centre: [1089.8e6, 1090.2e6] }]);
      const answer = await (await fetch(`${url}/mcp?bridge=dongle`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'devices', arguments: { seconds: 1 } } }) })).text();
      assert.match(answer, told);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await page.locator('#panel-devices').scrollIntoViewIfNeeded();
        await wide();
        await page.screenshot({ path: path.join(OUT, `aircraft-away-${width}.png`) });
      }
    });
    await step('a click on the band brings them back', async () => { await adsb(); await listed(); });
    await step('a link that names the band opens it where the aircraft are read, at the rate it names too', async () => {
      const visit = async (id, more) => {
        await page.goto(`${url}/?bridge=${id}&module=ads-b${more}`);
        await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.last.freq === window.__sdr.params.freq);
        return at();
      };
      assert.deepEqual(await visit('dongle', '&sr=2'), [1090, 2]);
      assert.deepEqual(await visit('dongle', ''), [1090.2, 2.4]);
      await page.click('#tab-devices');
      await listed();
    });
    await step('a radio too narrow for the receiver says which rates are read', async () => {
      await open('narrow');
      await adsb();
      await says(/cannot be read at this sample rate: choose one from 2 to 10 MS\/s/);
    });
    await step('no error on the page', async () => assert.deepEqual(errors, []));
    if (coverage) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(await coverage.stop()));
  } finally {
    await browser.close();
    server.removeAllListeners('exit');
    server.kill();
    await new Promise((r) => { server.once('exit', r); });
    fs.rmSync(state, { recursive: true, force: true });
  }
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

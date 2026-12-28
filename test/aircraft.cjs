// The ADS-B band on a radio of every sample rate ours offer, in a real browser: a click on the band puts
// the centre where aircraft are read, and every simulated aircraft is listed. Where a reader tunes away
// from there, the panel, the HTTP API, MCP and the page's agent say what is missing. A typed 1090, a memory
// and a link end there too, the band sets its gain and gives it back, and each reason has its words. One Rust server
// runs a simulated radio for each rate (a driver of one's own over the shipped record of the simulator).
//
//   scripts/native.sh && node test/aircraft.cjs [--page dist/app/index.html] [--chrome <path>] [--out test/.out]
//   --server <path>     another build of the program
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
const { alone } = require('./no-radio.cjs');
const { chooseBand, pane, tuneForm, kind } = require('./panes.cjs');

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
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 14).join(' ')}`); }
}

/** A simulated radio that offers these rates alone. */
const radio = (id, rates) => {
  fs.writeFileSync(path.join(state, 'drivers', `${id}.rhai`), `compose([base("sim"), #{ label: "Simulated ${id}", rates: [${rates}], default_rate: ${rates.at(-1)} }])\n`);
  return { id, name: id, driver: id, enabled: true };
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(path.join(state, 'drivers'));
  const own = Object.fromEntries([...RATES.map((r) => [`at-${r / 1e5}`, [r]]), ['dongle', RTL], ['narrow', RTL.filter((r) => r < 2e6)]]);
  const radios = Object.entries(own).map(([id, rates]) => radio(id, rates));
  fs.writeFileSync(path.join(state, 'radios.json'), JSON.stringify({ schema: 'waveglass-radios/1', revision: 1, radios }));
  const env = alone({ WAVEGLASS_ROOT: ROOT, WAVEGLASS_STATE: state, WAVEGLASS_PORT: '0', WAVEGLASS_ADDR: '', WAVEGLASS_ONLY: '', WAVEGLASS_TOKEN: '',
    WAVEGLASS_PAGE: path.resolve(flag('--page', path.join(ROOT, 'dist/app/index.html'))) });
  const server = spawn(flag('--server', path.join(ROOT, 'server/native/waveglass')), ['serve'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise((ok, no) => {
    server.on('exit', (code) => no(new Error(`the server ended (${code})`)));
    server.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) ok(m[0]); });
  });
  const browser = await chromium.launch({ executablePath: flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome'), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // a basemap of our own: what is drawn over it is tested, not the tiles of another server
  await page.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ json: { version: 8, sources: {}, layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#dddddd' } }] } }));
  // the radio's frames as another radio or a later minute would send them: window.__as changes each
  await page.addInitScript(() => {
    const { onmessage } = Object.getOwnPropertyDescriptors(EventSource.prototype);
    Object.defineProperty(EventSource.prototype, 'onmessage', { ...onmessage, set(f) {
      onmessage.set.call(this, (ev) => { if (!window.__as) { f(ev); return; } const frame = JSON.parse(ev.data); window.__as(frame); f({ data: JSON.stringify(frame) }); });
    } });
  });
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const open = async (id, query = 'f=98.000') => {
    await page.goto(`${url}/?bridge=${id}&${query}`);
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
    await step('the sensors of 433 MHz say where they are read as well, when their carrier stands at the edge of the span', async () => {
      await open('dongle', 'module=433-mhz-ism&f=435.03&sr=2.4');
      await page.click('#tab-devices');
      await says(/433\.92 MHz is in view and cannot be read from this centre: tune between/);
      await open('dongle');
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
      await says(/This radio cannot read aircraft: that takes 1090 MHz and a sample rate from 2 to 10 MS\/s/);
    });
    const reads = (freq, rate) => page.waitForFunction(([f, r]) => { const { last } = window.__sdr; return last.freq === f && last.rate === r && last.listen === 1090e6; }, [freq, rate]);
    const type = async (mhz) => { await page.fill('#goto', mhz); await page.press('#goto', 'Enter'); };
    const gains = () => page.evaluate(() => Object.fromEntries(['lna', 'vga', 'amp'].map((k) => [k, window.__sdr.params[k]])));
    await step('a typed 1090 ends where aircraft are read, with the gain of the band, and leaving gives the gain back', async () => {
      await open('dongle', 'f=98&sr=2.4&lna=16&vga=20');
      await page.waitForFunction(() => window.__sdr.params.lna === 16);
      await type('1090');
      await reads(1089.8e6, 2.4e6);
      assert.deepEqual(await gains(), { lna: 32, vga: 50, amp: false });
      await pane(page, 'radio');
      assert.deepEqual([await page.inputValue('#in-lna'), await page.inputValue('#in-vga')], ['32', '50'], 'the sliders show it');
      await page.click('#tab-devices');
      await listed();
      await type('98');
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      assert.deepEqual(await gains(), { lna: 16, vga: 20, amp: false });
    });
    // what the radio itself has, whatever the page shows
    const radio = async () => { const { params: p } = await (await fetch(`${url}/api/status?bridge=dongle`)).json(); return [p.listen, p.lna, p.vga]; };
    const kept = () => page.evaluate(() => (JSON.parse(localStorage.getItem('waveglass.state')).data.gained || {})['server.dongle'] || null); // each radio has its own: the narrow one, left within the band, keeps its
    /** Tunes with `first`; its answer is held back until `next` has been asked for. */
    const hurried = async (first, next) => {
      let go; let took;
      const later = new Promise((ok) => { go = ok; });
      const taken = new Promise((ok) => { took = ok; });
      await page.route('**/api/tune*', async (route) => { const response = await route.fetch(); took(); await later; await route.fulfill({ response }).catch(() => {}); }, { times: 1 });
      await type(first);
      await taken; // the radio has it, and the page does not know yet
      const second = page.waitForResponse((r) => r.url().includes('/api/tune') && r.request().postDataJSON().listen === Number(next) * 1e6);
      await type(next);
      await second;
      go();
      await page.waitForFunction((hz) => window.__sdr.params.listen === hz && window.__sdr.last.listen === hz, Number(next) * 1e6);
    };
    await step('who turns back before the radio has answered has the gain that stood before, both ways', async () => {
      await open('dongle', 'f=98&sr=2.4&lna=16&vga=20');
      await page.waitForFunction(() => window.__sdr.params.lna === 16);
      await hurried('1090', '98');
      assert.deepEqual([await radio(), await kept()], [[98e6, 16, 20], null]);
      await type('1090');
      await reads(1089.8e6, 2.4e6);
      await hurried('98', '1090');
      assert.deepEqual(await radio(), [1090e6, 32, 50]);
      await type('98');
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      assert.deepEqual([await radio(), await kept()], [[98e6, 16, 20], null]);
    });
    await step('a page loaded again within the band still gives the gain back, except to a slider moved by hand', async () => {
      const again = async () => { await page.reload(); await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.params); };
      await open('dongle', 'f=98&sr=2.4&lna=16&vga=20');
      await page.waitForFunction(() => window.__sdr.params.lna === 16);
      await type('1090');
      await reads(1089.8e6, 2.4e6);
      await again();
      assert.deepEqual([await radio(), await kept()], [[1090e6, 32, 50], { set: { lna: 32, vga: 50 }, was: { lna: 16, vga: 20 } }]);
      await type('98');
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      assert.deepEqual([await radio(), await kept()], [[98e6, 16, 20], null]);
      await type('1090');
      await reads(1089.8e6, 2.4e6);
      await tuneForm(page, { 'in-vga': '30' });
      await page.waitForFunction(() => window.__sdr.params.vga === 30);
      assert.deepEqual(await kept(), { set: { lna: 32 }, was: { lna: 16 } });
      await again();
      await type('98');
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      assert.deepEqual([await radio(), await kept()], [[98e6, 16, 30], null]);
    });
    await step('on a shared radio a page that looks changes nothing, and one that leaves the band another page opened leaves no gain behind', async () => {
      await open('dongle', 'f=98&sr=2.4&lna=16&vga=20');
      await page.waitForFunction(() => window.__sdr.params.lna === 16);
      await type('1090');
      await reads(1089.8e6, 2.4e6);
      const context = await browser.newContext(); // somebody else's browser: it knows nothing of what stood before
      try {
        const other = await context.newPage();
        await other.goto(`${url}/?bridge=dongle`);
        await other.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.params && window.__sdr.params.listen === 1090e6);
        await other.reload();
        await other.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.params);
        assert.deepEqual(await radio(), [1090e6, 32, 50]);
        await other.fill('#goto', '98');
        await other.press('#goto', 'Enter');
        await other.waitForFunction(() => window.__sdr.last.listen === 98e6);
        const start = json('drivers/sim.json').gains.map((s) => s.default);
        assert.deepEqual(await radio(), [98e6, ...start]);
      } finally { await context.close(); }
      // the first page follows, and gives nothing back over what the other one set
      await page.waitForFunction(() => window.__sdr.params.listen === 98e6);
      await type('99');
      await page.waitForFunction(() => window.__sdr.last.listen === 99e6);
      assert.deepEqual([await radio(), await kept()], [[99e6, ...json('drivers/sim.json').gains.map((s) => s.default)], null]);
      await open('dongle', 'f=98&sr=2.4&lna=16&vga=20');
      await page.waitForFunction(() => window.__sdr.params.lna === 16);
    });
    await step('a gain changed by hand stays when the band is left', async () => {
      await adsb();
      await tuneForm(page, { 'in-vga': '30' });
      await page.waitForFunction(() => window.__sdr.params.vga === 30);
      await type('98');
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      assert.deepEqual(await gains(), { lna: 16, vga: 30, amp: false });
    });
    await step('a memory of 1090 ends there from a rate that reads nothing', async () => {
      await type('1090');
      await reads(1089.8e6, 2.4e6);
      await page.click('#btn-remember');
      await tuneForm(page, { 'in-freq': '98', 'in-rate': '1200000' });
      await page.waitForFunction(() => window.__sdr.last.freq === 98e6 && window.__sdr.last.rate === 1.2e6);
      await pane(page, 'memories');
      await page.click('#memories-list button[data-recall="1090000000"]');
      await page.waitForFunction(() => window.WaveglassCarrier.reads({ mhz: 1090, within: 1 }, window.__sdr.last.rate, window.__sdr.last.freq) && window.__sdr.last.listen === 1090e6);
      await page.click('#btn-remember');
    });
    for (const [query, centre, rate] of [['f=1092&listen=1090', 1090.2, 2.4], ['f=1092&sr=2&listen=1090', 1090, 2], ['f=1092&sr=8&listen=1090', 1090.2, 2.4], ['listen=1090', 1089.8, 2.4], ['module=ads-b', 1090.2, 2.4]]) {
      await step(`the link ?${query} ends at ${centre} MHz and ${rate} MS/s on a dongle`, async () => {
        await open('dongle', 'f=98&sr=2.4');
        await page.waitForFunction(() => window.__sdr.last.freq === 98e6);
        await open('dongle', query);
        await reads(centre * 1e6, rate * 1e6);
        assert.equal((await gains()).vga, 50);
      });
    }
    await step('a gain in the link wins over the band\'s', async () => {
      await open('dongle', 'f=1090.2&sr=2.4&listen=1090&vga=26');
      await reads(1090.2e6, 2.4e6);
      assert.deepEqual(await gains(), { lna: 32, vga: 26, amp: false });
    });
    const why = (kind, tab) => page.waitForFunction(([k, t]) => { const w = document.querySelector(`#panel-${t} [data-why]`); return w && !w.classList.contains('hidden') && w.dataset.why === k; }, [kind, tab]);
    await step('Sky, Map and Devices say why there is no aircraft, and a button puts right what a tune can', async () => {
      await tuneForm(page, { 'in-freq': '1091' });
      await page.waitForFunction(() => window.__sdr.last.freq === 1091e6);
      for (const tab of ['devices', 'sky', 'map']) {
        await page.click(`#tab-${tab}`);
        await why('centre', tab);
        assert.match(await page.innerText(`#panel-${tab} [data-why]`), told);
      }
      for (const [width, name] of [[390, 'phone'], [1280, 'desktop']]) {
        await page.setViewportSize({ width, height: 844 });
        await page.locator('#panel-map').scrollIntoViewIfNeeded();
        await wide();
        assert.ok(await page.evaluate(() => { const [why, map] = ['[data-why]', '[data-map-max]'].map((s) => document.querySelector(`#panel-map ${s}`).getBoundingClientRect()); return why.bottom <= map.top; }), 'no control lies over the reason');
        await page.screenshot({ path: path.join(OUT, `aircraft-why-${name}.png`) });
      }
      for (const tab of ['map', 'sky', 'devices']) {
        await tuneForm(page, { 'in-freq': '1091' });
        await page.click(`#tab-${tab}`);
        await why('centre', tab);
        await page.click(`#panel-${tab} [data-mend]`);
        await page.waitForFunction(() => window.__sdr.last.freq === 1090.2e6);
        assert.equal((await gains()).vga, 26, 'the button moves the centre and no gain');
      }
      for (const [kind, as] of [['old', (f) => { delete f.devices; }], ['quiet', (f) => { if (f.devices) f.devices.devices = []; }],
        ['placeless', (f) => { if (f.devices) for (const d of f.devices.devices) delete d.values.latitude; }]]) {
        await page.evaluate((text) => { window.__as = new Function(`return ${text}`)(); }, String(as));
        for (const tab of ['sky', 'map']) { await page.click(`#tab-${tab}`); await why(kind, tab); }
      }
    });
    await step('on the map each aircraft has its name and its course, and a click opens all it said', async () => {
      await page.evaluate(() => { window.__as = null; });
      await page.click('#tab-map');
      await page.waitForFunction((n) => document.querySelectorAll('#panel-map .wg-plane').length === n, SENT);
      const { callsign, track, altitude, speed } = MODE_S.example.values;
      const plane = page.locator('#panel-map .wg-plane', { hasText: callsign });
      await plane.waitFor();
      await page.waitForFunction(([name, turn]) => [...document.querySelectorAll('#panel-map .wg-plane')].some((e) => e.textContent.includes(name) && e.querySelector('svg').style.transform === `rotate(${turn}deg)`), [callsign, track]);
      await plane.locator('svg').click();
      const popup = page.locator('#panel-map .maplibregl-popup');
      await popup.waitFor();
      const text = await popup.innerText();
      for (const part of [callsign, `${altitude.toLocaleString('en')} ft`, `${speed} kt`, `${track} °`, 'readings', 'ago']) assert.ok(text.includes(part), `${part} in ${text}`);
      assert.equal(await plane.getAttribute('aria-expanded'), 'true');
      const inside = () => page.waitForFunction(() => { // all of the reading stands inside the map
        const [map, one] = ['#panel-map canvas', '#panel-map .maplibregl-popup-content'].map((s) => document.querySelector(s).getBoundingClientRect());
        // and each part of it on a line of its own, under no button of the map
        const parts = [...document.querySelectorAll('#panel-map .maplibregl-popup-content :is(div, dt, dd)')];
        const seen = (e) => { const r = e.getBoundingClientRect(); return [r.left + 2, r.right - 2].every((x) => { const top = document.elementFromPoint(x, r.top + r.height / 2); return top && top.closest('.maplibregl-popup-content'); }); };
        const line = (e) => { const range = document.createRange(); range.selectNodeContents(e); return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size === 1; };
        return one.top >= map.top && one.left >= map.left && one.right <= map.right && one.bottom <= map.bottom && parts.every(seen) && parts.filter((e) => e.matches('dt, dd')).every(line);
      });
      await inside();
      await page.locator('#panel-map').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, 'aircraft-map-1280.png') });
      await plane.locator('svg').click();
      await popup.waitFor({ state: 'detached' });
      // on a phone a finger opens it, and all of it stands inside the lower map
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#panel-map').scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      await plane.locator('svg').click();
      await popup.waitFor();
      await inside();
      await wide();
      await page.screenshot({ path: path.join(OUT, 'aircraft-map-390.png') });
      await plane.locator('svg').click();
      await popup.waitFor({ state: 'detached' });
      await page.setViewportSize({ width: 1280, height: 844 });
    });
    const pictured = (n) => page.waitForFunction((k) => { // each with its middle in the picture, and not under its edge
      const map = document.querySelector('#panel-map canvas').getBoundingClientRect();
      const planes = [...document.querySelectorAll('#panel-map .wg-plane svg')].map((e) => e.getBoundingClientRect());
      return planes.length === k && planes.every((p) => p.left >= map.left && p.right <= map.right && p.top >= map.top && p.bottom <= map.bottom);
    }, n);
    await step('aircraft heard one after another all stand inside the map', async () => {
      await type('98'); // the band is left and opened again, and with it a new map
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      await page.evaluate(() => {
        window.__most = 1;
        window.__as = (f) => { if (f.devices) f.devices.devices = f.devices.devices.filter((d) => 'latitude' in d.values).sort((a, b) => a.device - b.device).slice(0, window.__most); };
      });
      await adsb();
      await page.click('#tab-map');
      for (const n of Array.from({ length: SENT }, (_, i) => i + 1)) {
        await page.evaluate((k) => { window.__most = k; }, n);
        await pictured(n);
        await page.waitForTimeout(600); // the map has come to rest before the next one is heard
      }
    });
    await step('over a loaded basemap the way of the chosen aircraft is drawn wider and in its own colour', async () => {
      await page.evaluate(() => {
        const { addSource } = maplibregl.Map.prototype;
        maplibregl.Map.prototype.addSource = function seen(...a) { window.__map = this; return addSource.apply(this, a); };
        // each has flown a tenth of a degree north
        window.__as = (f) => { if (f.devices) for (const { values, trend } of f.devices.devices) if ('latitude' in values) trend.push(...[0.1, 0].map((d) => ({ values: { latitude: values.latitude - d, longitude: values.longitude } }))); };
      });
      await type('98'); // the band is left and opened again, and with it a new map
      await page.waitForFunction(() => window.__sdr.last.listen === 98e6);
      await adsb();
      await page.click('#tab-map');
      await page.waitForFunction((n) => window.__map && document.querySelectorAll('#panel-map .wg-plane').length === n, SENT);
      const drawn = (on, least = 1) => page.waitForFunction(([n, lit]) => { // read from the picture, not from what was handed over
        const ways = window.__map.queryRenderedFeatures({ layers: ['wg-trails'] });
        return new Set(ways.map((w) => JSON.stringify(w.geometry.coordinates))).size >= n && ways.some((w) => w.properties.on) === lit;
      }, [least, on]);
      await drawn(false, SENT);
      const { callsign } = MODE_S.example.values;
      const plane = page.locator('#panel-map .wg-plane', { hasText: callsign });
      await plane.locator('svg').click();
      await drawn(true); // the map moves to it, so the others may leave the picture
      const seen = await page.evaluate(() => {
        const ways = window.__map.queryRenderedFeatures({ layers: ['wg-trails'] }).filter((w) => w.properties.on);
        return { ways: new Set(ways.map((w) => w.geometry.coordinates[0][0].toFixed(2))).size, width: ways[0].layer.paint['line-width'],
          color: window.__map.getPaintProperty('wg-trails', 'line-color') };
      });
      assert.deepEqual([seen.ways, seen.width], [1, 3], 'one way is lit, and it is the wide one');
      assert.notEqual(seen.color[2], seen.color[3], 'in its own colour');
      await page.screenshot({ path: path.join(OUT, 'aircraft-way-1280.png') });
      await plane.locator('svg').click();
      await drawn(false);
      await page.evaluate(() => { window.__as = null; });
    });
    await step('an aircraft silent for a minute leaves the list and the map', async () => {
      const silent = async (seconds) => page.evaluate((s) => { window.__as = (f) => { f.t += s; }; }, seconds);
      await silent(MODE_S.silent_s - 20);
      await page.waitForTimeout(1500);
      assert.equal(await page.locator('#panel-map .wg-plane').count(), SENT);
      await silent(MODE_S.silent_s + 20);
      await page.waitForFunction(() => document.querySelectorAll('#panel-map .wg-plane').length === 0);
      await why('quiet', 'map');
      await page.click('#tab-devices');
      await page.waitForFunction(() => document.querySelectorAll('#panel-devices li').length === 0);
    });
    await step('without a network, so without a basemap, all of them stand inside the map', async () => {
      await page.unroute('https://tiles.openfreemap.org/**');
      await page.route('https://tiles.openfreemap.org/**', (r) => r.abort());
      await open('dongle', 'module=ads-b');
      await page.click('#tab-map');
      await page.waitForSelector('#panel-map canvas');
      await pictured(SENT);
    });
    await step('a map whose library comes late, behind another tab, still shows all of them', async () => {
      let go;
      const held = new Promise((ok) => { go = ok; });
      await page.route('**/maplibre-gl.js', async (r) => { await held; await r.continue(); });
      await open('dongle', 'module=ads-b');
      await page.click('#tab-devices');
      await listed();
      await page.click('#tab-map');
      await page.waitForFunction((n) => document.querySelector('#panel-map') && window.__sdr.last.devices.devices.filter((d) => 'latitude' in d.values).length === n, SENT);
      await page.waitForTimeout(500); // the map has the frame, and waits
      await page.click('#tab-devices');
      go();
      await page.waitForFunction((n) => document.querySelectorAll('#panel-map .wg-plane').length === n, SENT);
      await page.waitForTimeout(1500);
      await page.click('#tab-map');
      await page.waitForTimeout(1500); // the map has learnt its size
      await pictured(SENT);
      await page.unroute('**/maplibre-gl.js');
    });
    await step('each record of the server is a type to add, under its name and with its own rates', async () => {
      await open('dongle');
      for (const [id, rates] of Object.entries(own)) {
        await kind(page, id, 'address');
        assert.ok((await page.textContent('#add-title')).includes(`Simulated ${id}`));
        assert.deepEqual(await page.$$eval('#add-start-rate option', (l) => l.map((o) => Number(o.value)).sort((a, b) => a - b)), [...rates].sort((a, b) => a - b), id);
      }
      await page.keyboard.press('Escape');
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

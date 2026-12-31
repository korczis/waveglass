// One server, many radios, in a real browser: the Rust server (native/server/front.rs) starts a process
// for each simulated radio, the page lists them, two readers hear different ones, and an operator changes
// one from the command line while the other plays. Then the set-up view (src/setup.js): its key, found
// devices, a radio's form, two operators, export and import, and the example on the static site.
//
//   scripts/native.sh && node test/many.cjs [--page dist/app/index.html] [--chrome <path>] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const { radios, kind, chooseBand, APART, arrives, fillJob, pane } = require('./panes.cjs');
const { awaited } = require('./own-page.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const PROGRAM = path.join(ROOT, 'server/native/waveglass');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-many-'));
const env = alone({ WAVEGLASS_ROOT: ROOT, WAVEGLASS_STATE: state, WAVEGLASS_PORT: '0', WAVEGLASS_ADDR: '', WAVEGLASS_ONLY: '', WAVEGLASS_TOKEN: '',
  WAVEGLASS_PAGE: path.resolve(flag('--page', path.join(ROOT, 'dist/app/index.html'))) });

let failures = 0;
const mine = new Set(); // the counted pages of the step that runs
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 12).join(' ')}`); }
  // a page a failed step left open draws on, and on a slow machine the next steps fail for it
  for (const page of [...mine]) await page.close().catch((e) => console.log(`a page did not close: ${e.message}`));
}

/** SoapySDR as the look for devices uses it: no radio is plugged in where this runs. */
env.WAVEGLASS_SOAPYSDR = path.join(state, 'soapy.so');
execFileSync('cc', ['-shared', '-fPIC', '-w', '-DMANY', '-o', env.WAVEGLASS_SOAPYSDR, path.join(ROOT, 'native/radio/tests/soapy.c'), '-lm']);

/** The static site as the public Pages serve it. */
function site() {
  const dist = path.resolve(path.dirname(env.WAVEGLASS_PAGE), '..');
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    const file = path.join(dist, p.endsWith('/') ? `${p}index.html` : p);
    if (!file.startsWith(dist) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  return new Promise((ok) => { server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })); });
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
  const browser = await chromium.launch({ executablePath: flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome'), headless: true, args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  let coverage;
  const others = []; // what ran in the pages that are read beside the first one
  const open = async (query, size = { width: 1600, height: 1000 }, count = false) => {
    const page = await browser.newPage({ viewport: size });
    page.on('pageerror', (e) => errors.push(e.message));
    if (coverage === undefined) coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
    else if (count && process.env.WG_COVERAGE) {
      const read = await require('./browser-coverage.cjs').record(page);
      const close = page.close.bind(page);
      mine.add(page);
      page.close = async () => { mine.delete(page); others.push(await read.stop()); await close(); };
    }
    await page.goto(`${url}/${query}`);
    return page;
  };
  /** The same, and its lines are counted too: they are read when it is closed. */
  const counted = (query) => open(query, undefined, true);
  const title = (page, t) => page.waitForFunction((x) => document.getElementById('page-title').textContent.endsWith(x), t, { timeout: 20000 });
  const frames = async (page) => {
    const n = await page.evaluate(() => (window.__sdr ? window.__sdr.frames : 0));
    await page.waitForFunction((k) => window.__sdr && window.__sdr.frames > k + 3, n, { timeout: 20000 });
  };
  const names = (page) => page.$$eval('#bridges-list button', (bs) => bs.map((b) => [b.dataset.bridge, b.querySelector('[data-name]').textContent, b.getAttribute('aria-pressed')]));
  try {
    // the first page is the one whose coverage is read, so it does the set-up
    const set = await open('?setup=1');
    set.setDefaultTimeout(12000);
    const card = (id) => set.locator(`#setup-list [data-radio="${id}"]`);
    const told = (re) => set.waitForFunction((s) => new RegExp(s).test(document.getElementById('setup-state').textContent), re.source, { timeout: 25000 });
    const about = (id, re) => set.waitForFunction(([i, s]) => new RegExp(s).test((document.querySelector(`[data-radio="${i}"] [data-about]`) || {}).textContent), [id, re.source], { timeout: 25000 });
    const configured = async () => (await (await fetch(`${url}/api/radios`, { headers: { Authorization: `Bearer ${env.WAVEGLASS_ADMIN_KEY}` } })).json());
    const manage = (method, id, body) => fetch(`${url}/api/radios/${id}`, { method, headers: { Authorization: `Bearer ${env.WAVEGLASS_ADMIN_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

    await step('a server of one radio says that its radios are not set up here', async () => {
      await set.route(/api\/radios/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"error": "not found"}' }));
      await set.goto(`${url}/?setup=1`);
      await told(/runs the one radio it was started with/);
      await set.unroute(/api\/radios/);
      await set.goto(`${url}/?setup=1`);
    });

    await step('the set-up view asks for the admin key, says a wrong one, and an empty server says how to begin', async () => {
      await set.waitForSelector('#setup-key:not(.hidden)');
      assert.equal(await set.isVisible('#setup-state'), false, 'nothing is wrong before a key was given');
      await set.fill('#in-admin-key', 'wrong');
      await set.click('#setup-key button');
      await told(/needs the admin key/);
      await set.fill('#in-admin-key', env.WAVEGLASS_ADMIN_KEY);
      await set.click('#setup-key button');
      await set.waitForFunction(() => /No radio yet/.test(document.getElementById('setup-side').textContent));
      assert.match(set.url(), /[?&]setup=1/);
      assert.deepEqual(await set.evaluate(() => [Object.values(localStorage).join().length < 1e4 && !Object.keys(localStorage).some((k) => /admin/.test(k)), document.getElementById('main-content').inert]), [true, true]);
    });

    await step('a found device becomes a radio: its form comes from its driver, a wrong frequency is refused, and it is saved', async () => {
      await set.click('#setup-find');
      await set.waitForSelector('[data-found]');
      assert.deepEqual(await set.$$eval('#setup-side li', (ls) => ls.map((l) => l.querySelector('p').textContent)), ['HackRF One', 'Dongle'], 'a microphone is no radio');
      await set.click('[data-found="1"]');
      const f = card('rtl-sdr').locator('form');
      await f.waitFor();
      assert.equal(await f.locator('[data-serial]').inputValue(), '77');
      assert.match(await f.innerText(), /Bias tee[\s\S]*puts a voltage on the antenna/);
      await f.locator('[data-name]').fill('Cellar');
      await f.locator('[data-serial]').fill('77');
      await f.locator('[data-switch="biastee"]').check();
      await f.locator('[data-switch="biastee"]').uncheck();
      await f.locator('[data-freq]').fill('9000');
      await f.locator('[type="submit"]').click();
      assert.match(await f.locator('[data-error]').textContent(), /from 24 to 1766 MHz/);
      await f.locator('[data-freq]').fill('433,92');
      await f.locator('[data-rate]').selectOption('2000000');
      await f.locator('[data-gain]').evaluate((el) => { el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.match(await f.innerText(), /20 dB/);
      await f.locator('[type="submit"]').click();
      await told(/^Cellar is saved\.$|Cellar is saved\. A running/);
      const [r] = (await configured()).radios;
      assert.deepEqual([r.name, r.device, r.enabled, r.start], ['Cellar', { serial: '77' }, false, { freq: 433920000, rate: 2000000, gains: { tuner: 20 } }]);
      await set.click('#setup-find');
      await set.waitForFunction(() => /set up as Cellar/.test(document.getElementById('setup-side').textContent));
      await set.click('#setup-side [data-do="aside-close"]');
    });

    await step('a radio added by hand is switched on, keeps the tuning it has, and opens from its card', async () => {
      await set.click('#setup-add');
      await set.click('#setup-new [data-do="aside-close"]');
      assert.equal(await set.isVisible('#setup-new'), false);
      await set.click('#setup-add');
      await set.click('#setup-new [type="submit"]');
      await told(/Give the radio a name/);
      await set.fill('#setup-new-name', 'Půda');
      await set.selectOption('#setup-new-driver', 'sim');
      await set.click('#setup-new [type="submit"]');
      await card('puda').locator('form').waitFor();
      for (const g of await card('puda').locator('[data-gain]').all()) {
        await g.focus();
        await set.keyboard.press('ArrowRight');
        assert.equal(await g.evaluate((e) => e.closest('div').querySelector('output').textContent), `${await g.inputValue()} dB`);
      }
      await card('puda').locator('[data-do="undo"]').click();
      await card('puda').locator('label:has([data-on])').click();
      await card('puda').locator('summary').click();
      assert.equal(await card('puda').locator('details').evaluate((d) => d.open && /bridge=puda/.test(d.textContent)), true);
      await about('puda', /runs/);
      assert.deepEqual([await card('rtl-sdr').locator('[data-do="open"]').isVisible(), await card('puda').locator('[data-do="open"]').isVisible()], [false, true], 'only a radio that runs is listened to');
      assert.equal((await fetch(`${url}/api/tune?bridge=puda`, { method: 'POST', body: '{"freq": 101500000, "listen": 101700000}' })).status, 200);
      await card('puda').locator('[data-do="edit"]').click();
      await card('puda').locator('[data-do="take"]').click();
      await set.waitForFunction(() => document.querySelector('[data-radio="puda"] [data-freq]').value === '101.5');
      await card('puda').locator('[type="submit"]').click();
      await told(/keeps its tuning; this one is for its next start/);
      const kept = (await configured()).radios[1];
      assert.deepEqual([kept.start.freq, kept.start.listen, kept.start.mode], [101500000, 101700000, 'wfm']);
      await set.screenshot({ path: path.join(OUT, 'setup-desktop.png') });
      await card('puda').locator('[data-do="open"]').click();
      await title(set, 'Půda');
      await frames(set);
      assert.equal(await set.isVisible('#setup'), false);
      assert.doesNotMatch(set.url(), /setup=/);
    });

    await step('two operators at one radio: both versions are shown, and nothing is lost unseen', async () => {
      await radios(set);
      await set.click('#btn-setup');
      await card('rtl-sdr').locator('[data-do="edit"]').click();
      const name = card('rtl-sdr').locator('[data-name]');
      await name.fill('Mine');
      const at = async () => (await configured()).radios[0].revision;
      assert.equal((await manage('PATCH', 'rtl-sdr', { revision: await at(), name: 'Theirs' })).status, 200);
      await card('rtl-sdr').locator('[data-theirs]:not(.hidden)').waitFor();
      assert.match(await card('rtl-sdr').locator('[data-theirs]').innerText(), /Name: Theirs/);
      assert.equal(await name.inputValue(), 'Mine');
      await card('rtl-sdr').locator('[data-do="mine"]').click();
      await told(/^Mine is saved/);
      await card('rtl-sdr').locator('[data-do="edit"]').click();
      await name.fill('Again');
      assert.equal((await manage('PATCH', 'rtl-sdr', { revision: await at(), name: 'Theirs', device: {}, enabled: true })).status, 200);
      await card('rtl-sdr').locator('[type="submit"]').click(); // before the view heard of it, or after
      await card('rtl-sdr').locator('[data-do="theirs"]').click();
      assert.equal(await name.inputValue(), 'Theirs');
      // a draft holds the view open once
      await name.fill('Lost');
      await set.keyboard.press('Escape');
      await told(/changes that are not saved/);
      await set.keyboard.press('Escape');
      assert.equal(await set.isVisible('#setup'), false);
      assert.equal((await configured()).radios[0].name, 'Theirs');
    });

    await step('an export comes back as an import, shown before it is done, and starts nothing new', async () => {
      await radios(set);
      await set.click('#btn-setup');
      await card('puda').waitFor();
      const [download] = await Promise.all([set.waitForEvent('download'), set.click('#setup-export')]);
      const file = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
      assert.deepEqual(file.radios.map((r) => [r.id, 'state' in r]), [['rtl-sdr', false], ['puda', false]]);
      const [chooser] = await Promise.all([set.waitForEvent('filechooser'), set.click('#setup-import')]);
      assert.equal(chooser.isMultiple(), false);
      const give = (name, text) => set.setInputFiles('#setup-file', { name, mimeType: 'application/json', buffer: Buffer.from(text) });
      await give('notes.json', '{"schema": "other"}');
      await told(/notes\.json is not an export of radios/);
      file.radios = [{ ...file.radios[1], name: 'Loft', start: { freq: 98e6 } }, { id: 'new', name: 'New', driver: 'rtlsdr', enabled: true, start: { switches: { biastee: true } } }];
      await give('radios.json', JSON.stringify(file));
      await set.waitForSelector('[data-do="import"]');
      const said = await set.innerText('#setup-side');
      for (const re of [/Půda changes: Name: Loft; It starts with: freq 98 MHz/, /New is added, switched off/, /Theirs is removed/]) assert.match(said, re);
      await set.click('[data-do="import"]');
      await told(/imported/);
      const now = (await configured()).radios;
      assert.deepEqual(now.map((r) => [r.name, r.enabled, JSON.stringify(r.start || {})]), [['Loft', true, '{"freq":98000000}'], ['New', false, '{"switches":{}}']]);
    });

    await step('a radio is removed when asked twice, and a server that is gone is said', async () => {
      await card('new').locator('[data-do="edit"]').click();
      const remove = card('new').locator('[data-do="remove"]');
      await remove.click();
      assert.match(await remove.textContent(), /Really remove New/);
      await card('new').locator('[data-name]').focus();
      assert.equal(await remove.textContent(), 'Remove');
      await remove.click();
      await remove.click();
      await told(/New is removed/);
      await card('puda').locator('label:has([data-on])').click();
      await about('puda', /switched off/);
      await set.route(/api\/radios/, (r) => r.fulfill({ status: 500, body: 'no' }));
      await told(/./);
      await set.unroute(/api\/radios/);
      await set.route(/api\/radios\/found/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error": "no SoapySDR"}' }));
      await set.click('#setup-find');
      await told(/no SoapySDR/);
      await set.unroute(/api\/radios\/found/);
      await set.click('#setup-close');
      radio('remove', 'puda');
    });

    await step('without a server the view is an example, on a phone too, in Czech too, light and dark', async () => {
      const pages = await site();
      const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
      p.on('pageerror', (e) => errors.push(e.message));
      const read = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(p) : null;
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      for (const [where, title, settings] of [['app/', 'Radios of this server', 'Settings'], ['cs/app/', 'Rádia tohoto serveru', 'Nastavení']]) {
        await p.goto(`${pages.url}/${where}?setup=1`);
        await p.waitForSelector('#setup-list [data-radio="garden"]');
        assert.equal(await p.textContent('#setup-title'), title);
        assert.ok(await p.isVisible('#setup-demo'));
        await p.locator('[data-radio="garden"] [data-do="edit"]').click();
        assert.match(await p.innerText('#setup-list'), new RegExp(settings));
        const small = await p.$$eval('#setup button, #setup input:not([type="checkbox"], [type="file"]), #setup select, #setup label:has(input)', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 90)));
        assert.deepEqual(small, []);
        assert.ok(await p.evaluate(() => document.getElementById('setup').scrollWidth <= innerWidth && document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the phone');
        for (const dark of [false, true]) {
          await p.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
          await p.evaluate(axe);
          const bad = await p.evaluate(() => window.axe.run('#setup', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)));
          assert.deepEqual(bad, [], dark ? 'dark' : 'light');
          await p.screenshot({ path: path.join(OUT, `setup-phone-${where.startsWith('cs') ? 'cs' : 'en'}${dark ? '-dark' : ''}.png`) });
        }
        await p.locator('[data-radio="garden"] [data-do="undo"]').click();
        await p.click('#setup-find');
        await p.click('[data-found="2"]');
        await p.locator('[data-radio^="rtl-sdr"] [data-do="remove"]').click();
        await p.locator('[data-radio^="rtl-sdr"] [data-do="remove"]').click();
        await p.waitForFunction(() => !document.querySelector('[data-radio^="rtl-sdr"]'));
        await p.locator('[data-radio="garden"] label:has([data-on])').click();
        await p.locator('[data-radio="garden"] [data-do="edit"]').click();
        await p.locator('[data-radio="garden"] [data-do="take"]').click();
        await p.setInputFiles('#setup-file', { name: 'r.json', mimeType: 'application/json', buffer: Buffer.from('{"schema": "waveglass-radios/1", "radios": [{"id": "x", "name": "X", "driver": "sim"}]}') });
        await p.click('[data-do="import"]');
        await p.waitForFunction(() => document.querySelectorAll('#setup-list > li').length === 1);
      }
      if (read) others.push(await read.stop());
      await p.close();
      pages.close();
    });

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

    await step('the correction of a crystal moves what is seen and never what is said, and stays with its radio', async () => {
      const page = await counted('?bridge=garden');
      const api = async (body) => {
        const res = await fetch(`${url}/api/${body ? 'tune' : 'params'}?bridge=garden`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        assert.equal(res.status, 200);
        return res.json();
      };
      await title(page, 'Garden');
      await api({ freq: 144500000, rate: 2000000 }); // a beacon stands at 144.8 MHz, and the simulated crystal is true
      const beacon = (off, ppm) => page.waitForFunction(([hz, k]) => {
        const { last, params } = window.__sdr;
        return params.ppm === k && params.freq === 144.5e6 && last && last.freq === 144.5e6 && last.peaks.some((p) => Math.abs(p.hz - hz) < 2000);
      }, [144.8e6 + off, ppm], { timeout: 40000 });
      await beacon(0, 0);
      await pane(page, 'radio');
      await page.fill('#in-ppm', '50');
      await page.press('#in-ppm', 'Enter');
      await beacon(-7240, 50);
      assert.equal((await page.inputValue('#in-freq')), '144.500', 'the centre is said as it was');
      assert.ok(!/ppm/.test(page.url()), 'and no link carries the correction');
      // what is no correction is said under the field, and the radio is not asked
      for (const wrong of ['201', 'much', '']) {
        await page.fill('#in-ppm', wrong);
        await page.press('#in-ppm', 'Tab');
        assert.equal(await page.textContent('#ppm-wrong'), 'A number from -200 to 200.');
        assert.equal((await api()).ppm, 50);
      }
      await page.fill('#in-ppm', '\u221262,5');
      await page.press('#in-ppm', 'Tab');
      await beacon(9050, -62.5);
      assert.deepEqual([await page.isVisible('#ppm-wrong'), await page.inputValue('#in-ppm')], [false, '-62.5']);
      // the other page at this radio sees it, on a phone
      await two.waitForFunction(() => window.__sdr.params.ppm === -62.5, null, { timeout: 40000 });
      await pane(two, 'radio');
      assert.equal(await two.inputValue('#in-ppm'), '-62.5');
      await two.locator('#in-ppm').scrollIntoViewIfNeeded();
      const box = () => two.locator('#in-ppm').boundingBox();
      // the pane has just opened: its place counts once it has come to rest
      await two.waitForFunction(() => { const { x, width, height } = document.getElementById('in-ppm').getBoundingClientRect(); return height >= 44 && x >= 0 && x + width <= 390; }, null, { timeout: 10000 })
        .catch(async () => { throw new Error(`the field stands at ${JSON.stringify(await box())} on a phone 390 wide`); });
      await two.screenshot({ path: path.join(OUT, 'crystal-390.png') });
      await two.keyboard.press('Escape');
      // another process of the radio has it again; the other radio of the server never had it
      radio('off', 'garden');
      for (const p of [page, two]) await p.waitForSelector('#no-radio:not(.hidden)', { timeout: 40000 });
      radio('on', 'garden');
      for (const p of [page, two]) await p.waitForFunction(() => document.getElementById('no-radio').classList.contains('hidden'), null, { timeout: 60000 });
      assert.equal((await api()).ppm, -62.5, 'the new process says it, not what the page remembers');
      await api({ freq: 144500000, rate: 2000000 });
      await beacon(9050, -62.5);
      assert.equal(await one.evaluate(() => window.__sdr.params.ppm), 0);
      await page.fill('#in-ppm', '0');
      await page.press('#in-ppm', 'Tab');
      await page.waitForFunction(() => window.__sdr.params.ppm === 0);
      await api({ freq: 105000000, rate: 8000000 });
      await page.close();
    });

    await step('a radio plays while another is switched off, and it comes back to its reader by itself', async () => {
      await one.keyboard.press('Escape');
      await one.evaluate(() => { window.__sdr.dial = 99.1e6; });
      await one.click('#btn-play');
      await one.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
      radio('off', 'garden');
      await two.waitForSelector('#no-radio:not(.hidden)', { timeout: 20000 });
      await frames(one);
      await one.waitForFunction(() => window.__sdr.audioRms > 0.01, null, { timeout: 20000 }); // as when it started: a gap on a busy machine is no silence
      radio('on', 'garden');
      await two.waitForFunction(() => document.getElementById('no-radio').classList.contains('hidden'), null, { timeout: 30000 });
      await frames(two);
    });

    await step('a page reads two radios and sound over one WebSocket', async () => {
      const tuned = await one.evaluate(async () => (await fetch('api/tune?bridge=garden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"freq": 99600000}' })).status);
      assert.equal(tuned, 200);
      const got = await one.evaluate(() => new Promise((resolve, reject) => {
        const ws = new WebSocket(new URL('api/ws', location.href).href.replace(/^http/, 'ws'), 'waveglass.v1');
        ws.binaryType = 'arraybuffer';
        const seen = { protocol: '', frames: {}, sound: 0, rate: 0 };
        setTimeout(() => reject(new Error(JSON.stringify(seen))), 20000);
        ws.onopen = () => { seen.protocol = ws.protocol; [['frames', 'attic'], ['frames', 'garden'], ['audio', 'attic']].forEach(([stream, bridge], id) => ws.send(JSON.stringify({ subscribe: { id, stream, bridge } }))); };
        ws.onmessage = ({ data }) => {
          if (typeof data === 'string') { const m = JSON.parse(data); if (m.frame) seen.frames[m.id] = m.frame.freq; } else { seen.sound += data.byteLength - 24; seen.rate = new DataView(data).getUint32(12, true); }
          if (Object.keys(seen.frames).length === 2 && seen.sound > 50000) { ws.onclose = (e) => resolve({ ...seen, clean: e.wasClean, code: e.code }); ws.close(1000); }
        };
      }));
      assert.deepEqual([got.protocol, got.rate, got.clean, got.code, got.frames[0]], ['waveglass.v1', 48000, true, 1000, 98e6]);
      assert.equal(got.frames[1], 99.6e6);
    });

    await step('a page of another site neither tunes nor manages', async () => {
      const other = await browser.newPage();
      await other.route('http://stranger.example/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>stranger</title>' }));
      await other.goto('http://stranger.example/');
      await other.evaluate((u) => Promise.all([fetch(`${u}/api/tune?bridge=attic`, { method: 'POST', mode: 'no-cors', body: '{"freq": 433920000}' }),
        fetch(`${u}/api/radios`, { method: 'POST', mode: 'no-cors', body: '{}' })].map((p) => p.catch(() => 0))), url);
      assert.equal((await (await fetch(`${url}/api/params?bridge=attic`)).json()).freq, 98e6);
      assert.equal(radio('list').trim().split('\n').length, 2);
      await other.close();
    });

    await step('a driver file in the server\'s folder is a type in the page at once, and Connect adds a radio of it to the server', async () => {
      await Promise.all([one, two].map((p) => p.close())); // their spectra are drawn for nobody from here on
      fs.mkdirSync(path.join(state, 'drivers'), { recursive: true });
      fs.writeFileSync(path.join(state, 'drivers', 'shed.rhai'), 'let r = base("sim");\nr.label = "Shed receiver";\nr.gains[0]["default"] = 8;\nr');
      fs.writeFileSync(path.join(state, 'drivers', 'wrong.rhai'), 'let r = base("sim");\nr.default_rate = 7;\nr');
      const said = async (headers) => (await (await fetch(`${url}/api/drivers`, { headers })).json());
      const all = await said({});
      assert.deepEqual([all.schema, all.drivers.shed.label, all.broken, 'wrong' in all.drivers], ['waveglass-drivers/1', 'Shed receiver', undefined, false], 'what is wrong is the owner\'s to know');
      assert.equal(all.drivers.shed.dc_spike, true, 'a page that opens it over USB knows of the spike at its centre');
      const { broken } = await said({ Authorization: `Bearer ${env.WAVEGLASS_ADMIN_KEY}` });
      assert.match(JSON.stringify(broken), /wrong[\s\S]*2:3/, 'with its line and column');
      await set.evaluate(() => sessionStorage.clear());
      await set.goto(`${url}/`);
      await frames(set);
      await kind(set, 'shed', 'server');
      assert.equal(await set.inputValue('#add-lna-number'), '8', 'its own default');
      const connect = async (key) => { await set.fill('#add-admin-key', key); await set.click('#add-connect'); };
      const answer = (re) => set.waitForFunction((x) => new RegExp(x).test(document.getElementById('add-state').textContent), re.source, { timeout: 25000 });
      await set.fill('#add-radio-name', 'Shed');
      await set.fill('#add-device-serial', '0007');
      await connect('wrong');
      await answer(/key/);
      await connect(env.WAVEGLASS_ADMIN_KEY);
      await answer(/^Shed is added to this server and switched on/);
      await title(set, 'Shed');
      await set.waitForFunction(() => window.__sdr.last && window.__sdr.last.gain.lna === 8, null, { timeout: 25000 });
      const { radios: now } = await configured();
      const its = now.find((r) => r.name === 'Shed');
      assert.deepEqual([its.driver, its.device, its.enabled, its.start.gains.lna], ['shed', { serial: '0007' }, true, 8]);
      await kind(set, 'shed', 'server');
      assert.equal(await set.$('#add-admin-key'), null, 'the key it took is not asked for twice');
    });

    await step('a radio does its job with no page open, waits for a page that listens, and is taken over and given back', async () => {
      // the first two radios have done their part: at 8 MS/s each took most of a core, and on the four of a runner a
      // page whose lines are counted then had no time for a click
      radio('off', 'garden');
      assert.equal((await fetch(`${url}/api/tune?bridge=attic`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"rate":2000000}' })).status, 200);
      const job = async () => ((await (await fetch(`${url}/api/bridges`)).json()).bridges.find((b) => b.id === 'cellar') || {}).job || {};
      const is = async (state) => {
        const end = Date.now() + 30000;
        let now = await job();
        while (now.state !== state && Date.now() < end) { await new Promise((ok) => { setTimeout(ok, 100); }); now = await job(); }
        assert.equal(now.state, state, JSON.stringify(now));
        return now;
      };
      const watch = (mhz) => radio('job', 'cellar', 'watch', `freq=${mhz * 1e6}`, 'rate=2000000');
      radio('add', 'cellar', 'sim', 'name=Cellar');
      radio('on', 'cellar');
      watch(433.92);
      const { last } = await is('running');
      assert.ok(last.at > 1.7e9 && last.floor_dbfs < 0, JSON.stringify(last));
      // a page that opens finds the band the job stands on, and moves it only when it is told to
      const page = await counted('?bridge=cellar');
      const at = (mhz) => page.waitForFunction((f) => window.__sdr.last && window.__sdr.last.freq === f, mhz * 1e6, { timeout: 25000 });
      await at(433.92);
      await is('running');
      // the page is somebody, the job is not
      await page.waitForFunction(() => /\b[01] viewer\(s\) · 1 job\(s\) · /.test(document.getElementById('station-list').textContent), null, { timeout: 25000 });
      // its band is left only by who takes the radio over: the page asks, and nothing moves before the answer
      const card = page.locator('#taken');
      const refused = (mhz) => page.evaluate((freq_mhz) => window.WaveglassApp.AGENT.tune({ freq_mhz }).then(() => '', (e) => e.message), mhz);
      assert.match(await refused(98), /works for its job watch/);
      await page.waitForFunction(() => /Take it over\?/.test(document.getElementById('taken-text').textContent));
      await page.click('#taken-no');
      assert.equal(await card.isVisible(), false);
      await is('running');
      await refused(98);
      await page.click('#taken-yes');
      await at(98);
      assert.equal((await is('paused')).held.by, 'page');
      await page.waitForFunction(() => /Somebody at a page of this server has this radio; its job watch waits/.test(document.getElementById('taken-text').textContent));
      assert.deepEqual(await page.$$eval('#taken button', (all) => all.map((b) => [b.textContent, b.getBoundingClientRect().height >= 44])), [['Keep it', true], ['Give back', true]]);
      await page.click('#taken-yes');
      await page.waitForFunction(() => /Give back/.test(document.getElementById('taken-no').textContent) && !document.getElementById('taken').classList.contains('hidden'));
      await page.click('#taken-no');
      await at(433.92);
      await is('running');
      await page.waitForFunction(() => /went back to its job watch/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      await page.click('#taken-no');
      // a band that is opened moves neither the radio nor its gain, and a receiver picked by hand stays, until it is taken over
      const now = async () => { const { params } = await (await fetch(`${url}/api/status?bridge=cellar`)).json(); return { freq: params.freq, gains: params.gains }; };
      const stood = await now();
      const auto = () => page.getAttribute('#btn-auto-receiver', 'aria-pressed');
      if (await auto() === 'true') await page.evaluate(() => window.WaveglassApp.AGENT.tune({ mode: 'am' }));
      await chooseBand(page, 'ads-b');
      await page.waitForFunction(() => /works for its job watch\. Take it over\?/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      assert.deepEqual([await now(), await auto()], [stood, 'false']);
      await is('running');
      await page.click('#taken-yes');
      await page.waitForFunction(() => Math.abs(window.__sdr.params.freq - 1090e6) < 5e6, null, { timeout: 25000 });
      assert.notDeepEqual((await now()).gains, stood.gains, 'the band brought its gain with the take-over');
      assert.equal(await auto(), 'true', 'and its receiver');
      await page.waitForFunction(() => document.getElementById('taken-no').textContent === 'Give back' && !document.getElementById('taken').classList.contains('hidden'), null, { timeout: 25000 });
      await page.click('#taken-no');
      await at(433.92);
      await is('running');
      assert.deepEqual((await now()).gains, stood.gains, 'the job goes on with its own');
      await page.waitForFunction(() => /went back to its job watch/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      await page.click('#taken-no');
      // the band of CB brings its own receiver and deviation, and only with the take-over: to a click and to an agent alike
      const receives = async () => { const { params: p } = await (await fetch(`${url}/api/status?bridge=cellar`)).json(); return [p.mode, (p.parameters || {}).deviation]; };
      const CB = ['waveglass.profile.analog.fm.citizens-band', 2500];
      const own = await receives();
      await chooseBand(page, 'cb-radio');
      await page.waitForFunction(() => /works for its job watch\. Take it over\?/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      assert.deepEqual(await receives(), own);
      await page.click('#taken-yes');
      await page.waitForFunction((mode) => window.__sdr.params.mode === mode, CB[0], { timeout: 25000 });
      assert.deepEqual(await receives(), CB);
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ give_back: true }));
      await is('running');
      await at(433.92);
      assert.deepEqual(await receives(), own, 'the job goes on without it');
      const cb = { freq_mhz: 26.985, listen_mhz: 26.965, mode: 'auto' };
      assert.match(await page.evaluate((x) => window.WaveglassApp.AGENT.tune(x).then(() => '', (e) => e.message), cb), /works for its job watch/);
      assert.deepEqual(await receives(), own);
      await page.evaluate((x) => window.WaveglassApp.AGENT.tune({ ...x, take_over: true }), cb);
      assert.deepEqual(await receives(), CB);
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ give_back: true }));
      await is('running');
      await at(433.92);
      // an agent in the page does the same with its tool; on a Czech phone the card is Czech and inside the screen
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, take_over: true }));
      assert.equal((await is('paused')).held.by, 'agent');
      const phone = await open('?bridge=cellar&lang=cs', { width: 390, height: 844 });
      await phone.waitForFunction(() => /má toto rádio/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      const box = await phone.locator('#taken').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844, JSON.stringify(box));
      await phone.close();
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ give_back: true }));
      await is('running');
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, take_over: true }));
      watch(446);
      assert.match((await is('starting')).why || 'somebody uses the radio', /somebody uses the radio/);
      await page.waitForTimeout(6000);
      await frames(page);
      assert.equal(await page.evaluate(() => window.__sdr.last.freq), 98e6, 'not taken from who looks at it');
      await is('starting');
      assert.match(radio('job', 'cellar', 'start'), /^watch 446\.0000 MHz: starting/);
      await at(446);
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, take_over: true }));
      await is('paused');
      watch(868);
      await page.close();
      await is('running');
      // it decodes with nobody there, and an agent in a page that comes later reads what it kept
      radio('job', 'cellar', 'decode', 'freq=434000000', 'rate=2000000', 'protocols=nexus-th,ev1527');
      for (const end = Date.now() + 60000; ((await job()).last || {}).devices !== 2 && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 200); });
      const later = await counted('?bridge=cellar');
      await later.waitForFunction(() => window.WaveglassApp && window.__sdr.last, null, { timeout: 25000 });
      const kept = await later.evaluate(() => window.WaveglassApp.AGENT.readings({ limit: 2 }));
      assert.equal(kept.readings.length, 2, JSON.stringify(kept));
      assert.ok(kept.readings.every((x) => x.device && !('id' in x.values)) && kept.devices.length, JSON.stringify(kept));
      await assert.rejects(later.evaluate(() => window.WaveglassApp.AGENT.readings({ count: 1 })), /unknown argument\(s\): count/);
      await later.close();
      radio('remove', 'cellar');
      assert.deepEqual(await job(), {});
    });

    await step('a kept station of a radio at work comes with the take-over, its settings and what is left to the hand with it', async () => {
      fs.writeFileSync(path.join(state, 'drivers', 'mast.rhai'), 'let r = base("sim");\nr.label = "Mast receiver";\nr.switches[0].powers_antenna = true;\nr');
      radio('add', 'mast', 'mast', 'name=Mast');
      try {
        radio('on', 'mast');
        radio('job', 'mast', 'watch', 'freq=433920000', 'rate=2000000');
        // a job takes no radio from who looks at it: a page that opened before it ran would keep it waiting for good
        const job = async () => ((await (await fetch(`${url}/api/bridges`)).json()).bridges.find((b) => b.id === 'mast') || {}).job || {};
        for (const end = Date.now() + 30000; (await job()).state !== 'running' && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 100); });
        const begun = await job();
        assert.equal(begun.state, 'running', JSON.stringify(begun));
        const page = await counted('?bridge=mast');
        const shows = async () => {
          const text = (id) => { const e = document.getElementById(id); return e && !e.classList.contains('hidden') ? e.textContent.trim() : null; };
          const { params, last } = window.__sdr || {};
          return { taken: text('taken') && text('taken-text'), says: text('tune-error'), frame: last && last.freq, params: params && [params.freq, params.listen, params.mode],
            job: await fetch('api/status?bridge=mast', { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).then((s) => s.job, (x) => x.message) };
        };
        const until = (what, holds, given = null) => awaited(page, what, shows, page.waitForFunction(holds, given, { timeout: 25000 }));
        const stands = (mhz, when) => until(`the radio stands at ${mhz} MHz ${when}`, (f) => window.__sdr && window.__sdr.last && window.__sdr.last.freq === f, mhz * 1e6);
        await stands(433.92, 'as the page opens');
        // kept while the switch was on; nothing here has turned it on
        const [powers, volts] = await page.evaluate(() => [window.__sdr.limits.switches.filter((x) => x.powers_antenna).map((x) => x.id), window.__sdr.params.switches]);
        assert.deepEqual([powers, volts], [['amp'], { amp: false }]);
        await page.evaluate((ids) => localStorage.setItem('waveglass.memories', JSON.stringify([
          { hz: 446006250, mode: 'nfm', step: 6250, name: '', hand: true, parameters: { squelch: 9, hang: 400 }, powers: ids }])), powers);
        await page.reload();
        await stands(433.92, 'after a reload');
        await pane(page, 'memories');
        await page.click('#memories-list [data-recall="446006250"]');
        await until('the card asks to take the radio over', () => /works for its job watch\. Take it over\?/.test(document.getElementById('taken-text').textContent));
        const note = () => page.textContent('#tune-error');
        assert.doesNotMatch(await note(), /was on when this station was kept/, 'nothing was recalled yet');
        await stands(433.92, 'while the card asks');
        await page.click('#taken-yes');
        await until('the kept station is received', () => window.__sdr.params.listen === 446006250 && window.__sdr.params.mode === 'nfm');
        await until('the switch that is off now is said', () => /was on when this station was kept, and is off now/.test(document.getElementById('tune-error').textContent));
        await until('the card offers to give the radio back', () => document.getElementById('taken-no').textContent === 'Give back' && !document.getElementById('taken').classList.contains('hidden'));
        for (const size of [{ width: 1600, height: 1000 }, { width: 390, height: 844 }]) {
          await page.setViewportSize(size);
          const [said, card] = [await page.locator('#tune-error').boundingBox(), await page.locator('#taken').boundingBox()];
          assert.ok(said.y >= card.y + card.height && said.x >= 0 && said.x + said.width <= size.width && said.y + said.height <= size.height, JSON.stringify([size, said, card]));
        }
        const { params } = await (await fetch(`${url}/api/status?bridge=mast`)).json();
        assert.deepEqual([params.parameters.squelch, params.parameters.hang, params.switches.amp], [9, 400, false], 'its settings came along, and no voltage');
        // a radio that is only a script on the server is a type to add, like any other
        await page.setViewportSize({ width: 1600, height: 1000 });
        await kind(page, 'mast');
        assert.match(await page.textContent('[data-type="mast"] > label'), /Mast receiver/);
        await page.close();
      } finally {
        radio('remove', 'mast'); // the next steps make one of this name
      }
    });

    await step('a radio scans a range with no page open; the page shows its finds, and one leads to its sound and to its band', async () => {
      radio('add', 'mast', 'sim', 'name=Mast');
      radio('on', 'mast');
      radio('job', 'mast', 'scan', 'rate=8000000', 'from=87500000', 'to=108000000', 'look_ms=300');
      const job = async () => ((await (await fetch(`${url}/api/bridges`)).json()).bridges.find((b) => b.id === 'mast') || {}).job || {};
      const until = async (what, holds) => {
        const end = Date.now() + 40000;
        let now = await job();
        while (!holds(now) && Date.now() < end) { await new Promise((ok) => { setTimeout(ok, 100); }); now = await job(); }
        assert.ok(holds(now), `${what}: ${JSON.stringify(now)}`);
        return now;
      };
      const { last } = await until('one pass', (j) => (j.last || {}).passes >= 1);
      assert.ok(last.seen > 0.95 && last.found >= 3, JSON.stringify(last));
      assert.match(radio('job', 'mast'), /^scan 87\.5000 MHz to 108\.0000 MHz: running, passes \d+, looked at \d+ %, found \d+/);
      const page = await counted('?bridge=mast');
      const rows = page.locator('#scan-found li');
      await rows.nth(2).waitFor({ timeout: 25000 });
      assert.match(await page.locator('#scan-title').innerText(), /^This radio scans 87\.5 to 108 MHz$/);
      assert.match(await page.locator('#scan-found').innerText(), /9\d % of the range looked at|100 % of the range looked at/);
      assert.equal(await page.locator('#band-tabs').isVisible(), false, 'one view at a time');
      assert.match(await rows.first().locator('[data-band]').getAttribute('href'), /bands\/fm-broadcast/);
      await rows.first().locator('[data-ask]').click();
      assert.match(await rows.first().innerText(), /Measured[\s\S]*Allocated/);
      // the list shows what is on the air, or what is gone, alone, and everything again
      const only = async (state, on) => {
        await page.click(`#scan-found [data-state="${state}"]`);
        assert.equal(await page.getAttribute(`#scan-found [data-state="${state}"]`, 'aria-pressed'), 'true');
        await page.waitForFunction((want) => [...document.querySelectorAll('#scan-found li [data-when]')].every((e) => (e.textContent === 'on air') === want), on, { timeout: 25000 });
      };
      await only('gone', false);
      await only('active', true);
      await page.click('#scan-found [data-state="any"]');
      await rows.nth(2).waitFor({ timeout: 25000 });
      await page.screenshot({ path: path.join(OUT, 'scan-desktop.png') });
      await page.click('#scan-switch [data-view="band"]');
      assert.deepEqual([await page.locator('#band-tabs').isVisible(), await page.locator('#scan-view').isVisible()], [true, false]);
      await page.click('#scan-switch [data-view="scan"]');
      // a find is listened to: the radio is the reader's, and what the scan found stays to go on with
      const at = Number(/\d+\.\d{3}/.exec(await rows.nth(1).innerText())[0]);
      await rows.nth(1).locator('button').first().click();
      await page.waitForFunction(() => /works for its job scan\. Take it over\?/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      await page.click('#taken-yes');
      await page.waitForFunction((m) => Math.abs(window.__sdr.params.listen - m * 1e6) <= 100000, at, { timeout: 25000 });
      await until('it is the reader\'s', (j) => j.state === 'paused' && j.held.by === 'page');
      await page.waitForFunction(() => /^The scan of 87\.5 to 108 MHz stands$/.test(document.getElementById('scan-title').textContent), null, { timeout: 25000 });
      assert.ok(await rows.count() >= 3);
      const { last: stood } = await job();
      await page.click('#taken-no');
      await until('it goes on from there when the radio is given back', (j) => j.state === 'running' && j.last.passes >= stood.passes && j.last.at > stood.at);
      await page.close();
      // a find leads to the page of its band: followed in a page of its own, as what ran before a link is not counted
      const leaves = await counted('?bridge=mast');
      await leaves.locator('#scan-found [data-band]').first().waitFor({ timeout: 25000 });
      await arrives(leaves, leaves.locator('#scan-found [data-band]').first());
      await leaves.close();
      // on a phone, in Czech, light and dark
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      const phone = await open('?bridge=mast&lang=cs', { width: 390, height: 844 });
      await phone.locator('#scan-found li').first().waitFor({ timeout: 25000 });
      const small = await phone.$$eval('#scan-switch button, #scan-found button, #scan-found a', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 90)));
      assert.deepEqual(small, []);
      const shown = await phone.$$eval('#scan-found li', (rows) => rows.map((li) => { const n = li.querySelector('[data-name]'); const [f, w] = [li.firstChild, li.querySelector('[data-ask]')].map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
        return [/\d+\.\d{3}$/.test(n.textContent) && n.scrollWidth <= n.clientWidth, Math.abs(f - w) < 2]; }));
      assert.ok(shown.length >= 3 && shown.flat().every(Boolean), `each find says its frequency whole, on one line with its question: ${JSON.stringify(shown)}`);
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the phone');
      for (const dark of [false, true]) {
        await phone.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
        await phone.evaluate(axe);
        const bad = await phone.evaluate(() => window.axe.run('#band-view', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)));
        assert.deepEqual(bad, [], dark ? 'dark' : 'light');
        await phone.locator('#band-view').screenshot({ path: path.join(OUT, `scan-phone-cs${dark ? '-dark' : ''}.png`) });
      }
      await phone.close();
      radio('remove', 'mast');
    });

    await step('under a scan the line of a file that was read keeps to its band, and leads there once the radio is taken over', async () => {
      radio('add', 'field', 'sim', 'name=Field');
      try {
        radio('on', 'field');
        radio('job', 'field', 'scan', 'rate=2000000', 'from=430000000', 'to=446000000', 'look_ms=300');
        // a job takes no radio from who looks at it: a page that opened before the scan ran would keep it waiting for good
        const job = async () => ((await (await fetch(`${url}/api/bridges`)).json()).bridges.find((b) => b.id === 'field') || {}).job || {};
        for (const end = Date.now() + 30000; (await job()).state !== 'running' && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 100); });
        const begun = await job();
        assert.equal(begun.state, 'running', JSON.stringify(begun));
        const p = await counted('?bridge=field');
        await p.locator('#scan-switch [data-view="band"]').click({ timeout: 25000 });
        // the file is given in the moment the radio passes 433 MHz: the panel goes with the band
        await p.waitForFunction(() => {
          const tab = document.getElementById('tab-devices');
          if (!tab || !/433/.test(document.getElementById('band-title').textContent)) return false;
          tab.click();
          const input = document.querySelector('#panel-devices details input[type="file"]');
          const given = new DataTransfer();
          given.items.add(new File(['Filetype: Flipper SubGhz RAW File\nVersion: 1\nFrequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: Princeton\nBit: 24\n'], 'gate.sub'));
          input.files = given.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }, null, { timeout: 60000 });
        await p.click('#scan-switch [data-view="scan"]');
        const notice = p.locator('#recording-notice');
        await notice.filter({ hasText: 'The recording gate.sub could not be read. The Devices tab of the band 433 MHz ISM says why.' }).waitFor({ timeout: 25000 });
        // one whole pass and more: neither the words nor the button come and go
        const seen = await p.evaluate(async () => {
          const [texts, buttons, bands] = [new Set(), new Set(), new Set()];
          for (const end = performance.now() + 8000; performance.now() < end;) {
            texts.add(document.querySelector('#recording-notice [data-text]').textContent);
            buttons.add(document.getElementById('recording-show').checkVisibility());
            bands.add(document.getElementById('band-title').textContent);
            await new Promise((r) => { setTimeout(r, 50); });
          }
          return { texts: texts.size, buttons: [...buttons], bands: bands.size };
        });
        assert.deepEqual([seen.texts, seen.buttons, seen.bands > 1], [1, [true], true], JSON.stringify(seen));
        await p.click('#recording-show');
        await p.waitForFunction(() => /works for its job scan\. Take it over\?/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
        await p.click('#taken-yes');
        await p.locator('#panel-devices [data-out][data-status="unsupported"]').waitFor({ timeout: 25000 });
        await notice.waitFor({ state: 'hidden' });
        await p.close();
      } finally { radio('remove', 'field'); }
    });

    await step('a job is set in the page with the fields of its radio, a refusal stands under its field, and what is decoded is listed', async () => {
      radio('add', 'loft', 'sim', 'name=Loft');
      radio('on', 'loft');
      const p = await counted('?bridge=loft');
      await p.waitForFunction(() => window.__sdr && window.__sdr.last, null, { timeout: 25000 });
      assert.equal(await p.locator('#scan-switch').isVisible(), false, 'without a job and without the key there is nothing to choose');
      await p.evaluate((key) => sessionStorage.setItem('waveglass.admin', key), env.WAVEGLASS_ADMIN_KEY);
      await p.locator('#scan-switch [data-view="job"]').click({ timeout: 25000 }).catch(async (e) => {
        // a wait that ran out says only that the button stayed away: say whose radio the page shows, and what its server says of it
        const there = await p.evaluate(async () => ({ demo: window.__sdr.demo, says: document.getElementById('radio-name').textContent, keyed: !!sessionStorage.getItem('waveglass.admin'),
          radios: await fetch('api/bridges?bridge=loft').then((r) => r.json()).then((j) => j.bridges.map((b) => [b.id, b.online, b.chosen]), (x) => x.message) })).catch((x) => x.message);
        throw new Error(`${JSON.stringify(there)}: ${e.message}`);
      });
      const form = p.locator('#job-set form');
      await form.waitFor({ timeout: 25000 });
      await p.selectOption('#job-here-kind', 'decode');
      assert.deepEqual(await form.locator('[data-param^="tuning-gains"]').count() > 0, true);
      assert.doesNotMatch(await form.innerText(), /voltage/);
      await p.fill('#job-here-tuning-freq', '9000');
      await form.locator('[type="submit"]').click();
      await p.waitForFunction(() => /no protocol known here sends in this band/.test(document.getElementById('job-here-tuning-freq-wrong').textContent), null, { timeout: 25000 });
      assert.equal(await p.evaluate(() => document.activeElement.id), 'job-here-tuning-freq');
      await p.fill('#job-here-tuning-freq', '434');
      await p.selectOption('#job-here-tuning-rate', '2000000');
      assert.equal(await p.locator('#job-here-tuning-freq-wrong').isVisible(), false);
      await form.locator('[type="submit"]').click();
      await p.waitForFunction(() => /is saved and starts/.test(document.getElementById('job-said').textContent), null, { timeout: 25000 });
      const row = p.locator('#job-readings li').first();
      await row.waitFor({ timeout: 60000 });
      assert.match(await row.locator('a').getAttribute('href'), /protocols\//);
      const times = await p.$$eval('#job-readings time', (all) => all.map((t) => t.dateTime));
      assert.deepEqual(times, [...times].sort().reverse(), 'the newest first');
      await p.screenshot({ path: path.join(OUT, 'job-desktop.png') });
      // a file read in the band's own view is told of in the job's too: it is stopped there, and its answer waits there
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-job-'));
      const [endless, short] = ['endless_433.92M_2000k.cf32', 'short.sub'].map((name) => path.join(folder, name));
      fs.closeSync(fs.openSync(endless, 'w'));
      fs.truncateSync(endless, 2 ** 32);
      fs.writeFileSync(short, 'Filetype: Flipper SubGhz RAW File\nVersion: 1\nFrequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: Princeton\nBit: 24\n');
      const notice = p.locator('#recording-notice');
      const file = p.locator('#panel-devices details input[type="file"]');
      await p.click('#scan-switch [data-view="band"]');
      await p.click('#tab-devices');
      await p.locator('#panel-devices details > summary').first().click();
      await file.setInputFiles(endless);
      assert.equal(await notice.isVisible(), false, 'the panel shows it');
      await p.click('#scan-switch [data-view="job"]');
      await notice.filter({ hasText: /endless_433\.92M_2000k\.cf32 is being read/ }).waitFor({ timeout: 25000 });
      await p.click('#recording-stop');
      await notice.waitFor({ state: 'hidden' });
      await file.setInputFiles(short); // the form is only out of view
      await p.click('#recording-show', { timeout: 25000 });
      await p.locator('#panel-devices [data-out][data-status="unsupported"]').waitFor({ timeout: 25000 });
      assert.equal(await p.locator('#job-view').isVisible(), false, 'it leads from the job to the band');
      await notice.waitFor({ state: 'hidden' });
      fs.rmSync(folder, { recursive: true });
      await p.click('#scan-switch [data-view="job"]');
      await p.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
      for (const width of [390, 320]) {
        await p.setViewportSize({ width, height: 844 });
        const small = await p.$$eval('#job-view :is(button, summary, select, #job-readings a, input:not([type="checkbox"], [type="range"]), label:has(input))', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 90)));
        assert.deepEqual(small, [], `${width}`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `nothing is wider than ${width}`);
        const bad = await p.evaluate(() => window.axe.run('#job-view', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)));
        assert.deepEqual(bad, []);
        await p.locator('#job-view').screenshot({ path: path.join(OUT, `job-view-phone-${width}.png`) });
      }
      await p.setViewportSize({ width: 1600, height: 1000 });
      const told = await p.evaluate(() => window.WaveglassApp.AGENT.jobs({}));
      assert.ok(told.kinds.length === 4 && told.radios.some((r) => r.bridge === 'loft' && r.job.kind === 'decode'), JSON.stringify(told.radios));
      await form.locator('[data-job-second]').click();
      await p.waitForFunction(() => /is stopped/.test(document.getElementById('job-said').textContent), null, { timeout: 25000 });
      // with a key that is no longer the one the state is still told, and the way to the key
      await p.evaluate(() => sessionStorage.setItem('waveglass.admin', 'old'));
      await p.locator('#job-key').click({ timeout: 25000 });
      await p.waitForSelector('#setup-key:not(.hidden)');
      await p.close();
      // a reading leads to the page of its device: followed in a page of its own, as what ran before a link is not counted,
      // and once the first page is closed, as two that draw at once leave a slow machine no time for a click
      const { revision, job } = (await configured()).radios.find((r) => r.id === 'loft');
      assert.equal(job.on, false);
      delete job.on;
      assert.equal((await manage('PATCH', 'loft', { revision, job })).status, 200);
      const leaves = await counted('?bridge=loft');
      await leaves.locator('#scan-switch [data-view="job"]').click({ timeout: 25000 });
      const link = leaves.locator('#job-readings a').first();
      await link.waitFor({ timeout: 60000 });
      await arrives(leaves, link);
      await leaves.close();
    });

    await step('a radio that listens is heard by whoever opens it, and keeps its station until it is taken over', async () => {
      radio('job', 'loft', 'listen', 'listen=99100000', 'profile=wfm');
      const job = async () => ((await (await fetch(`${url}/api/bridges`)).json()).bridges.find((b) => b.id === 'loft') || {}).job || {};
      for (const end = Date.now() + 40000; (await job()).state !== 'running' && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 200); });
      assert.equal((await job()).last.station.hz, 99100000);
      const p = await counted('?setup=1');
      await p.fill('#in-admin-key', env.WAVEGLASS_ADMIN_KEY);
      await p.click('#setup-key button');
      const its = p.locator('#setup-list [data-radio="loft"]');
      await p.waitForFunction(() => /Listen to a station · 99\.1 MHz · runs/.test(document.querySelector('[data-radio="loft"] [data-job-now]')?.textContent), null, { timeout: 25000 });
      // the same form stands on its card, and says a refusal there
      await its.locator('[data-do="job"]').click();
      await p.fill('#job-loft-tuning-listen', '9000');
      await its.locator('[data-job] [type="submit"]').click();
      await p.waitForFunction(() => document.getElementById('job-loft-tuning-listen-wrong').textContent, null, { timeout: 25000 });
      await its.locator('[data-do="job"]').click();
      assert.equal(await its.locator('[data-job]').isVisible(), false);
      assert.equal((await job()).last.station.hz, 99100000, 'a refused job changes nothing');
      assert.equal(await p.getAttribute('#btn-play', 'aria-pressed'), 'false', 'nothing sounds before it is asked for');
      await its.locator('[data-do="open"]').click();
      await p.waitForFunction(() => document.getElementById('btn-play').getAttribute('aria-pressed') === 'true' && window.__sdr.params.listen === 99.1e6, null, { timeout: 25000 });
      assert.equal((await job()).state, 'running', 'to hear it takes nothing');
      const tune = (body) => fetch(`${url}/api/tune?bridge=loft`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      assert.equal((await tune({ listen: 99.5e6 })).status, 409);
      assert.equal((await tune({ gains: { lna: 16 } })).status, 200);
      assert.equal((await tune({ listen: 99.5e6, take: true })).status, 200);
      assert.equal((await job()).state, 'paused');
      assert.equal((await tune({ give: true })).status, 200);
      for (const end = Date.now() + 40000; (await job()).state !== 'running' && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 200); });
      await p.waitForFunction(() => window.__sdr.params.listen === 99.1e6, null, { timeout: 25000 });
      await p.close();
      radio('remove', 'loft');
    });

    /** A radio's job form in the set-up view: radios that are switched off, so nothing is opened. */
    const jobForm = async (id, driver, has) => {
      radio('add', id, driver, `name=${id}`);
      if (has) assert.equal((await manage('PATCH', id, { revision: (await configured()).radios.find((r) => r.id === id).revision, ...has })).status, 200);
      const p = await counted('?setup=1');
      p.setDefaultTimeout(25000);
      await p.fill('#in-admin-key', env.WAVEGLASS_ADMIN_KEY);
      await p.click('#setup-key button');
      const its = p.locator(`#setup-list [data-radio="${id}"]`);
      await its.locator('[data-do="job"]').click();
      const its_job = its.locator('[data-job]');
      const kinds = await p.$$eval(`#job-${id}-kind option`, (all) => all.map((o) => o.value).filter(Boolean));
      const now = async () => { const all = await configured(); return { ...all.radios.find((r) => r.id === id), record: all.drivers[driver] }; };
      /** Presses a button of the form and waits for the server's answer. */
      const send = async (button) => {
        const [answer] = await Promise.all([p.waitForResponse((r) => r.request().method() === 'PATCH'), its_job.locator(button).click()]);
        await p.waitForFunction((i) => document.querySelector(`[data-radio="${i}"] [data-job] [type="submit"]`)?.disabled === false, id);
        return answer.status();
      };
      return { p, id: `job-${id}`, form: its_job, kinds, now, send, done: async () => { await p.close(); radio('remove', id); } };
    };

    await step('every field of every kind of job is filled as a reader does, and the server has the job with exactly those values', async () => {
      const places = { from: 430, to: 440, 'tuning.listen': 434.4, 'tuning.freq': 434 };
      for (const [id, driver] of [['shelf', 'sim'], ['drawer', 'rtlsdr']]) {
        const f = await jobForm(id, driver);
        assert.deepEqual(f.kinds, ['listen', 'watch', 'decode', 'scan']);
        const { record } = await f.now();
        const { heard, receivers } = await f.p.evaluate((mhz) => {
          const held = (of) => JSON.parse(document.getElementById(of).textContent);
          return { heard: held('protocols-data').protocols.filter((x) => Math.abs(x.radio.mhz - mhz) < 0.3).map((x) => x.id),
            receivers: held('profiles-spec').profiles.filter((x) => x.gives.includes('audio')).map((x) => x.id) };
        }, places['tuning.freq']);
        assert.ok(heard.length > 1 && receivers.length > 1);
        for (const [kind, profile] of f.kinds.flatMap((k) => (k === 'listen' ? receivers.map((r) => [k, r]) : [[k]]))) {
          const job = await fillJob(f.p, { prefix: f.id, kind, record, mhz: (at) => places[at], chosen: { 'tuning.profile': profile, protocols: [heard[0], heard.at(-1)] } });
          assert.equal(await f.send('[type="submit"]'), 200, `${kind} ${await f.form.innerText()}`);
          assert.deepEqual((await f.now()).job, job);
        }
        await f.done();
      }
    });

    await step('a job that names only its receiver stands in the form with the defaults of that receiver, not with what its radio is saved with', async () => {
      const nfm = 'waveglass.profile.analog.fm.voice';
      const f = await jobForm('niche', 'sim', { start: { profile: nfm, parameters: { width: 8000 } },
        job: { kind: 'listen', on: false, tuning: { listen: 446056250, profile: nfm } } });
      const { nth, width } = await f.p.evaluate((id) => {
        const heard = JSON.parse(document.getElementById('profiles-spec').textContent).profiles.filter((x) => x.gives.includes('audio'));
        const at = heard.findIndex((x) => x.id === id);
        return { nth: at, width: heard[at].parameters.width.default };
      }, nfm);
      assert.notEqual(width, 8000);
      assert.equal(Number(await f.p.inputValue(`#${f.id}-receiver-${nth}-width`)), width);
      await f.done();
    });

    await step('the advanced part folds, the defaults come back, a job is kept without starting, and one that somebody changed is said', async () => {
      const f = await jobForm('bench', 'sim');
      const { record } = await f.now();
      const job = await fillJob(f.p, { prefix: f.id, kind: 'watch', record, mhz: () => 434 });
      const fft = f.p.locator(`#${f.id}-tuning-fft`);
      await f.p.click(`#${f.id}-advanced > summary`);
      assert.equal(await fft.isVisible(), false);
      await f.p.click(`#${f.id}-advanced > summary`);
      assert.equal(await fft.isVisible(), true);
      const defaults = f.p.locator(`#${f.id}-defaults`);
      await defaults.click();
      assert.equal(await defaults.isDisabled(), true, 'nothing is left to put back');
      const plain = { kind: 'watch', tuning: { freq: job.tuning.freq, rate: record.default_rate, gains: Object.fromEntries(record.gains.map((g) => [g.id, g.default])),
        switches: Object.fromEntries(record.switches.map((s) => [s.id, s.default])), fft: 4096 } };
      assert.equal(await f.send('[data-job-second]'), 200);
      const kept = await f.now();
      assert.deepEqual(kept.job, { ...plain, on: false });
      await f.p.waitForFunction(() => /The job of bench is saved, and does not run/.test(document.getElementById('setup-state').textContent));
      // somebody else gives it another job while this one is changed: nothing is lost unseen, and saving again puts it there
      await f.p.fill(`#${f.id}-tuning-freq`, '446');
      assert.equal((await manage('PATCH', 'bench', { revision: kept.revision, job: { kind: 'watch', tuning: { freq: 145e6 } } })).status, 200);
      assert.equal(await f.send('[type="submit"]'), 409);
      assert.match(await f.form.locator('[data-job-error]').innerText(), /Somebody changed this radio meanwhile/);
      assert.equal(await f.form.locator('[data-job-error]').evaluate((e) => e === document.activeElement), true);
      assert.deepEqual((await f.now()).job.tuning.freq, 145e6);
      assert.equal(await f.send('[type="submit"]'), 200);
      assert.equal((await f.now()).job.tuning.freq, 446e6);
      await f.done();
    });

    await step('the form of a job on a phone, every kind of it, in Czech too', async () => {
      const pages = await site();
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      for (const width of [390, 320]) {
        const p = await browser.newPage({ viewport: { width, height: 844 } });
        p.on('pageerror', (e) => errors.push(e.message));
        const read = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(p) : null;
        for (const where of ['app/', 'cs/app/']) {
          await p.goto(`${pages.url}/${where}?setup=1`);
          await p.locator('[data-radio="garden"] [data-do="job"]').click();
          for (const kind of ['listen', 'watch', 'decode', 'scan']) {
            await p.selectOption('#job-garden-kind', kind);
            const more = p.locator('#job-garden-advanced > summary');
            if (await more.count() && !(await p.evaluate(() => document.getElementById('job-garden-advanced').open))) await more.click();
            const small = await p.$$eval('[data-radio="garden"] :is(button, summary, select, input:not([type="checkbox"], [type="range"]), label:has(input))', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 90)));
            assert.deepEqual(small, [], `${where} ${width} ${kind}`);
            assert.ok(await p.evaluate(() => document.getElementById('setup').scrollWidth <= innerWidth && document.documentElement.scrollWidth <= innerWidth), `${kind} is wider than ${width}`);
          }
          await p.evaluate(axe);
          for (const dark of [false, true]) {
            await p.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
            const bad = await p.evaluate(() => window.axe.run('#setup', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)));
            assert.deepEqual(bad, [], dark ? 'dark' : 'light');
          }
          await p.screenshot({ path: path.join(OUT, `job-phone-${width}-${where.startsWith('cs') ? 'cs' : 'en'}.png`) });
          // the example's radio is given its job and stopped, and an import says which job would change
          const garden = p.locator('[data-radio="garden"]');
          await p.fill('#job-garden-from', '87.5');
          await p.fill('#job-garden-to', '108');
          await garden.locator('[data-job] [type="submit"]').click();
          await garden.locator('[data-job-second]').click();
          await p.waitForFunction(() => /87\.5–108 MHz/.test(document.querySelector('[data-radio="garden"] [data-job-now]')?.textContent));
          const file = { schema: 'waveglass-radios/1', radios: [{ id: 'garden', name: 'Garden', driver: 'rtlsdr', job: { kind: 'watch', tuning: { freq: 446e6 } } }] };
          await p.setInputFiles('#setup-file', { name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
          await p.waitForFunction(() => /446 MHz/.test(document.getElementById('setup-side').textContent));
        }
        if (read) others.push(await read.stop());
        await p.close();
      }
      pages.close();
    });

    await step('no page errors', async () => assert.deepEqual(errors, []));
    if (coverage) {
      const lines = require('./browser-coverage.cjs').join([await coverage.stop(), ...others]);
      fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(lines));
    }
  } finally {
    await browser.close();
    server.removeAllListeners('exit');
    server.kill();
    fs.rmSync(state, { recursive: true, force: true });
  }
  console.log(failures ? `many radios: ${failures} failed` : 'many radios: all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

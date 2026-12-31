// The radio selector and the board in a real browser: a page of a public https site, a radio on this
// computer's own network, and the way from one to the other (src/radios.js, address.js, board.js).
// The page is served for https://waveglass.test by the test; the radio is a real server with the
// simulated radio on a free port. Chrome's own permission for the local network decides, as for a reader.
//
//   node test/radios.cjs [--page dist/app/index.html] [--chrome <path>] [--out test/.out]
//   --url https://korczis.github.io/waveglass/app/   the published page in place of the build's
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const { ours } = require('./request.cjs');
const { chooseBand, pane, radios, add, kind, press, row, arrives, MEETING, APART } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const WAVEGLASS = path.join(ROOT, 'server/native/waveglass'); // scripts/native.sh builds it
const PAGE = path.resolve(flag('--page', path.join(ROOT, 'dist/app/index.html')));
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
// the page on its own site: the one of the test, or with --url the published one, which a radio beside
// this browser is then opened from, as a reader opens theirs
const APP = flag('--url', 'https://waveglass.test/app/');
const SITE = new URL(APP).origin;

const results = [];
const say = (line) => { results.push(line); console.log(line); };
let failures = 0;
async function step(name, fn) {
  try { await fn(); say(`ok   ${name}`); }
  catch (e) { // a click that waits says why in its last lines, not in its first
    failures += 1;
    const lines = e.message.split('\n').filter((l) => l.trim());
    say(`FAIL ${name}: ${[...lines.slice(0, 4), ...lines.slice(4).slice(-8)].map((l) => l.trim().slice(0, 700)).join(' | ')}`);
  }
}
const children = new Set();
function serve(args, env = {}) {
  const child = spawn(WAVEGLASS, ['bridge', '--device', 'driver=sim', '--port', '0', ...args],
    { env: alone({ WAVEGLASS_ROOT: ROOT, ...env }), stdio: ['ignore', 'pipe', 'inherit'] });
  children.add(child);
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => { children.delete(child); reject(new Error(`the server ended (${code})`)); });
    child.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) resolve(m[0]); });
  });
}

(async () => {
  await ours(APP);
  fs.mkdirSync(OUT, { recursive: true });
  const [attic, barn, shut] = await Promise.all([
    serve(['--page', PAGE, '--origins', SITE], { WAVEGLASS_STATION: 'Attic', WAVEGLASS_TOKEN: 'opensesame' }),
    serve(['--origins', SITE], { WAVEGLASS_STATION: 'Barn' }),
    serve([], { WAVEGLASS_STATION: 'Shut' })]);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  if (!argv.includes('--url')) await context.route(`${SITE}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(PAGE) });
    if (/^\/app\/\w+\.wasm$/.test(pathname)) return route.fulfill({ contentType: 'application/wasm', body: fs.readFileSync(path.join(path.dirname(PAGE), path.basename(pathname))) });
    return route.fulfill({ status: 404, body: '' });
  });
  const page = await context.newPage();
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  // the theme may turn before the charts are made: on a slow machine it does
  await page.addInitScript(() => { const turn = setInterval(() => { document.dispatchEvent(new Event('dark-mode')); if (window.__sdr && window.__sdr.frames) clearInterval(turn); }, 1); });
  const allow = () => context.grantPermissions(['local-network-access'], { origin: SITE });
  const frames = (n = 3) => page.waitForFunction((k) => window.__sdr && window.__sdr.frames > k && window.__sdr.params, n, { timeout: 20000 });
  const name = (n) => page.waitForFunction((x) => document.getElementById('radio-name').textContent === x, n, { timeout: 20000 });
  // under Connect when it was asked for there, else over the lists
  const said = (re) => page.waitForFunction((x) => ['add-state', 'address-state'].some((id) => new RegExp(x).test(document.getElementById(id).textContent)), re.source, { timeout: 20000 });
  const connect = (text) => add(page, 'any', { fill: { 'radio-address': text } });
  const gone = () => page.waitForSelector('#radio-panel', { state: 'hidden' }); // it closes once the radio is the page's
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.state')).data);
  const params = async (url) => (await fetch(`${url}/api/params`)).json();

  await step('the top bar says which radio this is, and its panel is worked by keys alone', async () => {
    await page.goto(APP);
    await frames();
    await name('Simulated radio');
    await page.keyboard.press('c');
    await page.waitForSelector('#radio-panel');
    assert.equal(await page.getAttribute('#btn-radio', 'aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.home), 'sim', 'the radio in use has the focus');
    const dial = await page.evaluate(() => window.__sdr.dial);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => window.__sdr.dial), dial, 'the arrows do not move the dial in here');
    await page.keyboard.press('End');
    const last = await page.evaluate(() => document.activeElement.id || document.activeElement.dataset.home);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.home), 'sim', `round from ${last}`);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    await page.keyboard.press('x');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#radio-panel'), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-radio');
    await page.click('#btn-radio');
    await page.click('#spectrum-title');
    assert.equal(await page.isVisible('#radio-panel'), false, 'a click beside it closes it');
    await page.click('#btn-radio');
    await page.click('#btn-radio');
    await page.click('#btn-radio');
    await page.click('#radio-panel-close');
    assert.equal(await page.isVisible('#radio-panel'), false);
  });

  await step('the real radios that wait are told of once, and none is connected', async () => {
    const one = (id, more) => ({ id, name: id, device: 'RTL-SDR', covers: [24, 1766], listen: 'all', simulated: false, ...more });
    const all = [one('hill'), one('river'), one('play', { simulated: true }), one('private', { listen: 'key' })];
    let asked = 0;
    let answer = (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { radios: all } });
    await context.route(`${MEETING}/**`, (r) => { asked += 1; return answer(r); });
    const told = async (n, text) => {
      await page.goto('about:blank'); // the page before may have its list open, and asks by itself
      asked = 0;
      await page.goto(APP);
      await frames();
      await page.waitForFunction((t) => document.getElementById('btn-waiting').textContent === t, text);
      await page.waitForTimeout(1200); // the list is asked for by the second while it is looked at
      assert.deepEqual([asked, await page.isVisible('#radio-waiting'), await page.isVisible('#btn-waiting'), await page.textContent('#waiting-count')], [1, !!n, !!n, n]);
      await name('Simulated radio');
    };
    await told('2', '2 real radios can be heard: choose one');
    assert.equal(await page.textContent('#waiting-said'), '2 real radios can be heard: choose one');
    await page.click('#btn-waiting');
    await page.waitForSelector('#remote-list [data-remote="hill"]:focus');
    assert.equal(await page.locator('#remote-list button[data-remote]').count(), 4);
    assert.equal(await page.evaluate(() => window.__sdr.src.simulated), true, 'the list is open, and nothing is called');
    await page.evaluate(() => localStorage.setItem('waveglass.remote-key.private', 'its key'));
    await told('3', '3 real radios can be heard: choose one');
    await page.evaluate(() => localStorage.removeItem('waveglass.remote-key.private'));
    all.splice(1);
    await told('1', '1 real radio can be heard: choose it');
    for (const quiet of [(r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { radios: [] } }), (r) => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, json: { error: 'no' } }), (r) => r.abort()]) {
      answer = quiet;
      await told('', '');
      assert.equal(await page.textContent('#remote-state'), '', 'no answer is no news');
    }
    await context.unroute(`${MEETING}/**`);
  });

  await step('a radio on this computer is looked for by a click: none, refused, kept off and found are told apart', async () => {
    const HERE = 'http://127.0.0.1:8073';
    let to = '';
    let looked = 0;
    await context.route(`${HERE}/**`, (r) => { looked += 1; return to ? r.continue({ url: r.request().url().replace(HERE, to) }) : r.abort(); });
    await page.goto(APP);
    await frames();
    await allow();
    await page.click('#btn-radio');
    assert.equal(looked, 0, 'not before the click');
    const find = async (re) => {
      await page.click('#btn-find');
      await page.waitForFunction((x) => !document.getElementById('btn-find').disabled && new RegExp(x).test(document.getElementById('find-state').textContent), re.source, { timeout: 20000 })
        .catch(async () => { throw new Error(`asked for ${re}, it says: ${await page.textContent('#find-state')}`); });
    };
    await find(/^No waveglass server answers on this computer, at 127\.0\.0\.1:8073\. Start one with the command waveglass serve, /);
    to = shut;
    await find(/^A server answers, but lets no page of this site in/);
    const cdp = await context.newCDPSession(page);
    await context.clearPermissions();
    for (const name of ['loopback-network', 'local-network-access']) await cdp.send('Browser.setPermission', { origin: SITE, permission: { name }, setting: 'denied' }).catch(() => {}); // the first is unknown to an older Chrome
    await find(/^The browser keeps this page off your network/);
    await context.clearPermissions();
    await allow();
    to = attic;
    await find(/^Attic answers on this computer: it is in the list above/);
    assert.equal(await page.evaluate(() => window.__sdr.src.simulated), true, 'it is listed, not opened');
    await page.click(`[data-address="${HERE}"]`);
    await name('Attic');
    assert.deepEqual((await kept()).radios, [{ url: HERE, name: 'Attic' }]);
    await radios(page);
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    await radios(page);
    await page.click(`li:has([data-address="${HERE}"]) [data-act="forget"]`);
    await context.unroute(`${HERE}/**`);
  });

  await step('each reason a radio cannot be opened is said, and the page keeps the radio it had', async () => {
    await connect('no address at all');
    await said(/^that is no address/);
    await context.clearPermissions();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Browser.setPermission', { origin: SITE, permission: { name: 'local-network-access' }, setting: 'denied' });
    await connect(attic);
    await said(/keeps this page off your network/);
    await allow();
    await connect(shut);
    await said(/^a server answers, but lets no page of this site in: start the radio with --origins https:\/\/[\w.]+$/);
    await connect('127.0.0.1:9');
    await said(/^nothing answers there/);
    await connect('http://attic.example:8073');
    await said(/by its number, not by its name/);
    await page.evaluate(() => { window.query = navigator.permissions.query; navigator.permissions.query = () => Promise.reject(new TypeError('unknown')); });
    await connect('127.0.0.1:9');
    await said(/^this browser lets no secure page reach/);
    await page.evaluate(() => { delete navigator.permissions.query; });
    await name('Simulated radio');
    const n = await page.evaluate(() => window.__sdr.frames);
    await frames(n);
  });

  await step('a radio at an address: its spectrum, tuning with its key, sound and this browser\'s receiver', async () => {
    const before = await params(attic);
    await connect(attic);
    const asked = Date.now();
    await name('Attic');
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.schema === 'frame/1' && window.__sdr.src.address);
    const took = Date.now() - asked; // benchmark: from the click to the new radio's first spectrum
    say(`     the new radio's spectrum after ${took} ms`);
    assert.ok(took < 5000, `the switch took ${took} ms`);
    await page.waitForFunction(() => !document.getElementById('radio-panel').offsetParent);
    assert.deepEqual(await params(attic), before, 'choosing a radio does not tune it');
    assert.equal(new URL(page.url()).search.includes('127.0.0.1'), false, 'its address stays out of the page\'s');
    assert.equal(await page.isVisible('#demo-banner'), false);
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 99.1 }).catch(() => {}));
    assert.equal((await params(attic)).listen, before.listen, 'no key, no tuning');
    await radios(page);
    await page.fill('#in-token', 'opensesame');
    await page.click('#token-form button');
    await page.waitForFunction(() => /with the access token kept here/.test(document.getElementById('station-list').textContent));
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 99.1 }));
    assert.equal((await params(attic)).listen, 99.1e6);
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    await pane(page, 'sound');
    await page.check('#rx-browser');
    await page.waitForFunction(() => window.__sdr.local && window.__sdr.local.rds && /SIM FM 3/.test(window.__sdr.local.rds.ps || ''), null, { timeout: 25000 });
    await page.check('#rx-server');
    await page.click('#btn-play');
    await page.screenshot({ path: path.join(OUT, 'radios-1366.png') });
  });

  await step('a radio elsewhere takes its receivers from who runs it, and one older than profiles is read by its modes', async () => {
    await pane(page, 'sound');
    await page.click('#btn-profiles');
    assert.match(await page.textContent('#profile-where'), /stands elsewhere/);
    await page.click('#profile-put');
    await page.waitForFunction(() => /who runs it adds its receivers/.test(document.getElementById('profile-errors').textContent));
    await page.click('#profile-close');
    await page.route(`${attic}/api/status`, async (route) => {
      const res = await route.fetch();
      const { limits: { profiles, ...limits }, ...status } = await res.json();
      await route.fulfill({ response: res, json: { ...status, limits: { ...limits, modes: Object.fromEntries(profiles.filter((p) => ['wfm', 'nfm', 'am'].includes(p.aliases[0])).map((p) => [p.aliases[0],
        { bandwidth: p.parameters.width.default, min: p.parameters.width.min, max: p.parameters.width.max - p.parameters.width.step, step: p.parameters.width.step }])) } } });
    });
    await page.goto(APP);
    await name('Attic');
    await frames();
    assert.deepEqual(await page.$$eval('#mode-group [data-mode]', (all) => all.map((b) => b.textContent.trim())), ['WFM', 'NFM', 'AM']);
    // what its older program lacks stands there and says why, and the radio stays as it is
    assert.deepEqual(await page.$$eval('#mode-group [data-lacks][aria-disabled="true"]', (all) => all.map((b) => b.textContent.trim())), ['USB', 'LSB']);
    // beside a band of speech, as the view of an FM station has no row of receivers
    const { freq, listen, mode } = await params(attic);
    const tuned = (body) => fetch(`${attic}/api/tune`, { method: 'POST', headers: { Authorization: 'Bearer opensesame' }, body: JSON.stringify(body) });
    await tuned({ freq: 124.2e6, listen: 124.45e6, mode: 'am' });
    await page.waitForFunction(() => window.__sdr.params.mode === 'am' && document.querySelector('#mode-group').offsetParent);
    await page.click('#mode-group [data-lacks="usb"]', { force: true }); // aria-disabled, and it answers all the same
    assert.match(await page.textContent('#tune-error'), /program is older than the receiver USB: it goes on with .*update it/);
    await page.keyboard.press('5');
    assert.match(await page.textContent('#tune-error'), /program is older than the receiver LSB/);
    assert.equal(await page.getAttribute('#btn-auto-receiver', 'aria-pressed'), 'true', 'what the radio lacks was not picked');
    assert.equal((await params(attic)).mode, 'am');
    await tuned({ freq, listen, mode });
    await page.waitForFunction((m) => window.__sdr.params.mode === m, mode);
    assert.equal(Number(await page.getAttribute('#in-width', 'max')), 250000, 'its own limit');
    await page.unrouteAll({ behavior: 'wait' });
  });

  await step('the page remembers it: the same radio again, silent, and tuned as its listeners left it', async () => {
    assert.equal((await kept()).radio, `at:${attic}`);
    await fetch(`${attic}/api/tune`, { method: 'POST', headers: { Authorization: 'Bearer opensesame' }, body: JSON.stringify({ listen: 97.7e6 }) });
    await page.goto(APP);
    await name('Attic');
    await page.waitForFunction(() => window.__sdr.params.listen === 97.7e6 && window.__sdr.dial === 97.7e6);
    assert.equal(await page.evaluate(() => !!window.__sdr.player), false);
    assert.equal((await params(attic)).listen, 97.7e6);
    await page.goto(`${APP}?f=98.000&listen=99.1&m=wfm`); // a link says what it opens
    await name('Simulated radio');
    await context.clearPermissions();
    await page.goto(APP);
    await frames();
    await name('Simulated radio'); // the browser would have to ask: nobody asked for that yet
    await allow();
  });

  await step('back to the simulated radio as it was left, and a kept radio is forgotten by its button', async () => {
    await page.goto(APP);
    await name('Attic');
    await radios(page);
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    await page.waitForFunction(() => window.__sdr.params.listen === 99.1e6, null, { timeout: 10000 });
    await page.waitForFunction(() => document.getElementById('in-step').value === '100000'); // the step of WFM, with the tuning
    await gone();
    await radios(page);
    await page.click('#address-list button[data-address]');
    await name('Attic');
    await gone();
    await radios(page);
    await page.click('#address-list button[aria-label^="Forget"]');
    assert.deepEqual((await kept()).radios, []);
    await page.waitForFunction(() => document.querySelectorAll('#address-list li').length === 1 && !document.querySelector('#address-list [data-act]'), null, { timeout: 5000 }); // it is still the page's
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    await gone();
    await radios(page);
    assert.equal(await page.$$eval('#address-list li', (l) => l.length), 0, 'left, it is gone');
    await page.keyboard.press('Escape');
  });

  await step('a radio\'s own page leads to the public one, which asks before it opens the address', async () => {
    const own = await context.newPage();
    await own.goto(attic);
    await own.waitForFunction(() => window.__sdr && window.__sdr.frames > 2);
    await radios(own);
    const href = await own.getAttribute('#radio-public', 'href');
    assert.match(href, /^https:\/\/korczis\.github\.io\/waveglass\/app\/#radio=http%3A%2F%2F127\.0\.0\.1%3A\d+$/);
    await arrives(own, own.locator('#radio-public'));
    await own.keyboard.press('Escape');
    await arrives(own, own.locator('footer a[href$="openapi.json"]'));
    // loading a shared radio's page again tunes nothing
    const listen = (await params(attic)).listen;
    await own.goto(`${attic}/?f=98.000&listen=96.3&m=wfm`);
    await own.waitForFunction(() => window.__sdr && window.__sdr.frames > 2);
    await fetch(`${attic}/api/tune`, { method: 'POST', headers: { Authorization: 'Bearer opensesame' }, body: JSON.stringify({ listen: 101.5e6 }) });
    await own.reload();
    await own.waitForFunction(() => window.__sdr && window.__sdr.frames > 2 && window.__sdr.dial === 101.5e6);
    assert.equal((await params(attic)).listen, 101.5e6, `not ${listen}`);
    // the server's radio, the simulated one, and back
    await radios(own);
    await own.click('[data-home="sim"]');
    await own.waitForFunction(() => window.__sdr.demo);
    await radios(own);
    await own.click('[data-home="server"]');
    await own.waitForFunction(() => !window.__sdr.demo && document.getElementById('radio-name').textContent === 'Attic');
    await own.close();
    await page.goto('about:blank');
    await page.goto(APP + new URL(href).hash);
    await frames();
    await page.waitForSelector('#radio-panel');
    assert.equal(await page.inputValue('#add-radio-address'), attic);
    assert.equal(await page.evaluate(() => location.hash), '');
    await name('Simulated radio');
    assert.equal(await page.isChecked('[data-type="any"] > label input'), true, 'the type a link needs is chosen');
    await page.click('#add-connect');
    await name('Attic');
  });

  await step('what the page remembers is listed, survives a visit, and is forgotten on request', async () => {
    await pane(page, 'about');
    assert.match(await page.textContent('[data-key="radios"]'), /1$/);
    await pane(page, 'sound');
    await page.evaluate(() => { const v = document.getElementById('in-volume'); v.value = '0.4'; v.dispatchEvent(new Event('input')); });
    await pane(page, 'tune');
    await chooseBand(page, 'pmr446').catch(() => {});
    await page.goto(APP);
    await name('Attic');
    assert.equal(await page.inputValue('#in-volume'), '0.4');
    assert.equal(await page.isVisible('#pane-tune'), true);
    await pane(page, 'about');
    await page.click('#board-forget');
    assert.deepEqual(await kept(), {});
    assert.match(await page.textContent('[data-key="volume"]'), /not yet/);
    // the next visit opens a band, and nobody chose a panel there: none is noted
    await page.goto(APP);
    await frames();
    await page.waitForSelector('#band-tabs [aria-selected="true"]', { state: 'attached' });
    assert.equal('panels' in await kept(), false, 'what was forgotten came back by itself');
  });

  await step('on a phone it is a sheet over the page, every target 44 px, in Czech and in the dark', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(APP);
    await frames();
    await radios(page);
    const sizes = await page.$$eval('#radio-panel button, #radio-panel input:not([type=checkbox], [type=radio]), #radio-panel label:has([type=radio]), #radio-panel summary, #radio-panel a', (all) => all.filter((e) => e.offsetParent)
      .map((e) => [e.id || e.textContent.trim().slice(0, 30), Math.round(e.getBoundingClientRect().height)]));
    assert.deepEqual(sizes.filter(([, h]) => h < 44), []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: path.join(OUT, 'radios-390-dark.png') });
    await page.click('#radio-backdrop', { position: { x: 200, y: 20 } });
    assert.equal(await page.isVisible('#radio-panel'), false);
    const top = await page.evaluate(() => document.getElementById('chart-spectrum').getBoundingClientRect().top / innerHeight);
    assert.ok(top < 0.75, `the spectrum is on the first screen: ${top}`);
  });

  await step('a late network answer cannot replace a newer USB radio', async () => {
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.addInitScript({ path: path.join(__dirname, 'fake-hackrf.js') });
    await page.goto(APP);
    await frames();
    await allow();
    // Let the real status reach the browser. Delay delivery to the application
    // even after abort, as can happen while a body is being decoded.
    await page.evaluate((url) => {
      const fetch = window.fetch;
      window.fetch = async (target, options) => {
        const reply = await fetch(target, options);
        if (target !== url) return reply;
        window.fetch = fetch;
        const body = await reply.json();
        reply.json = () => new Promise((resolve) => {
          window.releaseStatus = () => {
            resolve(body);
            return options.signal.aborted;
          };
        });
        return reply;
      };
    }, attic + '/api/status');
    await connect(attic);
    await page.waitForFunction(() => window.releaseStatus);
    await press(page, 'hackrf');
    await name('HackRF');
    assert.ok(await page.evaluate(() => window.releaseStatus()));
    await said(/^$/);
    const n = await page.evaluate(() => window.__sdr.frames);
    await frames(n);
    assert.equal(await page.textContent('#radio-name'), 'HackRF');
    assert.equal(await page.evaluate(() => window.__fakeHackrf.radio.mode), 1);
    assert.deepEqual((await kept()).radios || [], []);
    await press(page, 'hackrf', 'disconnect');
    await name('Simulated radio');
  });

  await step('a failed or superseded HackRF open releases its handle', async () => {
    const word = (w) => page.waitForFunction((x) => document.querySelector('[data-local^="hackrf-"]').closest('li').querySelector('[data-word]').textContent === x, w);
    const open = () => page.evaluate(async () => (await navigator.usb.getDevices())[0].opened);
    await radios(page);
    await page.evaluate(() => window.__fakeHackrf.set({ noBulk: true }));
    await press(page, 'hackrf');
    await word('stopped');
    assert.match((await row(page, 'hackrf')).why, /could not open/);
    assert.equal(await open(), false);
    await page.evaluate(async () => {
      window.__fakeHackrf.set({ noBulk: false });
      const [device] = await navigator.usb.getDevices();
      const claim = device.claimInterface.bind(device);
      device.claimInterface = async (n) => {
        await claim(n);
        await new Promise((done) => { window.releaseClaim = done; });
      };
    });
    await press(page, 'hackrf');
    await page.waitForFunction(() => window.releaseClaim);
    assert.ok(await open());
    await connect(attic);
    await name('Attic');
    await page.evaluate(() => window.releaseClaim());
    await word('available');
    assert.equal(await open(), false);
    assert.equal(await page.evaluate(() => window.__fakeHackrf.radio.mode), 0);
    assert.equal(await page.textContent('#radio-name'), 'Attic');
    assert.equal((await kept()).radio, `at:${attic}`);
  });

  await step('late status and tuning replies stay with the radio that received them', async () => {
    await radios(page);
    await page.evaluate(() => {
      const { src } = window.__sdr;
      const delay = new Promise((resolve) => { window.resumeRadio = resolve; });
      const status = src.status;
      src.status = async () => {
        const answer = await status();
        window.statusReady = true;
        await delay;
        return answer;
      };
      const tune = src.tune;
      src.tune = async (update) => {
        const answer = await tune(update);
        window.tuneReady = true;
        await delay;
        return answer;
      };
    });
    await page.fill('#in-token', 'opensesame');
    await page.click('#token-form button');
    await page.evaluate(() => {
      window.tuned = window.WaveglassApp.AGENT.tune({ freq_mhz: 102, listen_mhz: 102.1 })
        .then(() => true, () => false);
    });
    await page.waitForFunction(() => window.statusReady && window.tuneReady);
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    await page.waitForFunction(() => !document.getElementById('radio-panel').offsetParent);
    const dial = await page.evaluate(() => window.__sdr.dial);
    assert.equal(await page.evaluate(() => {
      window.resumeRadio();
      return window.tuned;
    }), false);
    assert.equal(await page.evaluate(() => window.__sdr.dial), dial);
    assert.doesNotMatch(await page.textContent('#page-title'), /Attic/);
    assert.equal(await page.isVisible('#token-form'), false);
    assert.equal((await kept()).radio, 'sim');
  });

  await step('the radio that plays stays the page\'s while another is called', async () => {
    await connect(attic);
    await name('Attic');
    await gone();
    // from now on no radio that is called answers
    await page.evaluate(() => {
      const { fetch } = window;
      window.calls = [];
      window.answerAgain = () => { window.fetch = fetch; };
      window.fetch = (target, options) => (options && options.signal && /\/api\/status$/.test(target)
        ? new Promise((_, no) => {
          const call = { target, over: false };
          window.calls.push(call);
          options.signal.addEventListener('abort', () => { call.over = true; no(options.signal.reason); });
        })
        : fetch(target, options));
    });
    // the page asks the radio it shows by itself too, so only the calls to the other one are counted
    const called = (made, over) => page.waitForFunction(([u, m, o]) => {
      const its = window.calls.filter((c) => c.target.startsWith(u));
      return its.length === m && its.filter((c) => c.over).length === o;
    }, [shut, made, over]);
    const attics = () => page.evaluate((url) => {
      const row = document.querySelector(`[data-address="${url}"]`);
      return { top: document.getElementById('radio-name').textContent, word: row.closest('li').querySelector('[data-word]').textContent, pressed: row.getAttribute('aria-pressed') };
    }, attic);
    await connect(shut);
    await called(1, 0);
    assert.deepEqual(await attics(), { top: 'Attic', word: 'in use', pressed: 'true' });
    const n = await page.evaluate(() => window.__sdr.frames);
    await frames(n);
    assert.deepEqual(await attics(), { top: 'Attic', word: 'in use', pressed: 'true' });
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    await called(1, 1);
    await page.evaluate(() => window.answerAgain());
  });

  await step('chosen again while another takes its place, the radio that plays plays on', async () => {
    await radios(page);
    await page.click(`[data-address="${attic}"]`);
    await name('Attic');
    await gone();
    // on a station: where it stood before there is none, and beside the radio's own centre an empty channel is silent
    await fetch(`${attic}/api/tune`, { method: 'POST', headers: { Authorization: 'Bearer opensesame' }, body: JSON.stringify({ freq: 99.5e6, listen: 99.1e6, mode: 'wfm' }) });
    await page.waitForFunction(() => window.__sdr.params.listen === 99.1e6, null, { timeout: 20000 });
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 }).catch(async (e) => {
      // what the page and the radio said then is the failure's text
      throw new Error(`${e.message}\n${JSON.stringify([await page.evaluate(() => { const s = window.__sdr; return { player: !!s.player, stats: s.player && s.player.stats, rms: s.audioRms, frames: s.frames, params: s.params, says: document.getElementById('radio-state').textContent, play: document.getElementById('btn-play').disabled }; }), await params(attic)])}`);
    });
    await page.evaluate(() => { // the sound takes its time to stop
      const { player } = window.__sdr;
      const stop = player.stop.bind(player);
      player.stop = () => new Promise((done) => { window.stopNow = () => done(stop()); });
    });
    await radios(page);
    await page.click('[data-home="sim"]');
    await page.waitForFunction(() => !!window.stopNow);
    await page.click(`[data-address="${attic}"]`);
    await name('Attic');
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.src.address);
    await page.evaluate(() => window.stopNow());
    const n = await page.evaluate(() => window.__sdr.frames);
    await frames(n);
    const row = await page.evaluate((u) => { const b = document.querySelector(`[data-address="${u}"]`); return [b.closest('li').querySelector('[data-word]').textContent, b.getAttribute('aria-pressed'), window.__sdr.src.address]; }, attic);
    assert.deepEqual(row, ['in use', 'true', attic]);
  });

  await step('what is set with an address reaches the radio there', async () => {
    await radios(page);
    if (await page.isVisible('#in-token')) { await page.fill('#in-token', 'opensesame'); await page.click('#token-form button'); }
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    const before = await params(attic);
    await add(page, 'sim', { way: 'address', fill: { 'radio-address': attic, 'lna-number': before.lna === 8 ? '16' : '8' } });
    await name('Attic');
    await page.waitForFunction((was) => window.__sdr.params.lna !== was, before.lna, { timeout: 20000 });
    const lna = before.lna === 8 ? 16 : 8;
    assert.deepEqual(await params(attic), { ...before, lna, gains: { ...before.gains, lna } }, 'and nothing else is changed');
  });

  await step('what was set for a radio at one address, its bias tee too, is not sent to the next one', async () => {
    // what is sent is kept here and answered with the tuning as it was: the simulated radios have no such switch
    const sent = [];
    const tunes = async (route) => {
      const { origin } = new URL(route.request().url());
      sent.push([origin, JSON.parse(route.request().postData())]);
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: await params(origin) });
    };
    await page.route('**/api/tune', tunes);
    const stands = () => page.evaluate(() => ['add-radio-address', 'add-start-rate', 'add-tuner', 'add-biastee'].map((id) => { const e = document.getElementById(id); return e.type === 'checkbox' ? e.checked : e.value; }));
    const write = async (address) => {
      await kind(page, 'rtlsdr', 'address');
      await page.fill('#add-radio-address', address);
      await page.selectOption('#add-start-rate', '1200000');
      await page.fill('#add-tuner-number', '10');
      await page.click('label:has(#add-biastee)');
      assert.deepEqual(await stands(), [address, '1200000', '10', true]);
    };
    const reaches = async (n) => { for (let i = 0; i < 100 && sent.length < n; i += 1) await page.waitForTimeout(50); };
    // it does not answer: what was written stays, and no voltage waits in it
    await write(shut);
    await page.click('#add-connect');
    await said(/^a server answers, but lets no page of this site in/);
    await page.waitForFunction(() => !document.getElementById('add-connect').disabled);
    assert.deepEqual(await stands(), [shut, '1200000', '10', false]);
    // another address is another radio
    await page.fill('#add-radio-address', attic);
    await page.press('#add-radio-address', 'Tab');
    assert.deepEqual(await stands(), [attic, '2400000', '30', false]);
    await write(attic);
    await page.click('#add-connect');
    await name('Attic');
    await reaches(1);
    assert.deepEqual(sent, [[attic, { rate: 1200000, gains: { tuner: 10 }, switches: { biastee: true } }]]);
    await gone();
    await kind(page, 'rtlsdr', 'address');
    assert.deepEqual(await stands(), ['', '2400000', '30', false]);
    await page.fill('#add-radio-address', barn);
    await page.fill('#add-tuner-number', '20');
    await page.click('#add-connect');
    await name('Barn');
    await reaches(2);
    await page.waitForTimeout(300);
    assert.deepEqual(sent.slice(1), [[barn, { gains: { tuner: 20 } }]], 'no switch, and no rate');
    await gone();
    await page.unroute('**/api/tune', tunes);
  });

  await step('a HackRF on USB is added at a rate that does not reach the station, and is not set twice', async () => {
    await page.goto(APP); // an earlier step holds this page's device
    await frames();
    await radios(page);
    await page.click('[data-home="sim"]');
    await name('Simulated radio');
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 99.2 }));
    assert.deepEqual(await page.evaluate(() => [window.__sdr.params.freq, window.__sdr.params.listen]), [98e6, 99.2e6]);
    await kind(page, 'hackrf', 'usb');
    await page.selectOption('#add-start-rate', '2000000');
    await page.click('#add-connect');
    await name('HackRF').catch(async () => { throw new Error(await page.textContent('#add-state')); });
    await page.waitForFunction(() => window.__sdr.src.usb && window.__sdr.params.rate === 2e6);
    assert.deepEqual(await page.evaluate(() => { const { radio } = window.__fakeHackrf; return [radio.mode, radio.rate, radio.freq, window.__sdr.params.listen]; }), [1, 2e6, 98e6, 0]);
    // the only one is on: what is written for it is not taken for set
    const lna = await page.evaluate(() => window.__fakeHackrf.radio.lna);
    await kind(page, 'hackrf', 'usb');
    await page.fill('#add-lna-number', lna === 8 ? '16' : '8');
    await page.press('#add-lna-number', 'Tab');
    await page.click('#add-connect');
    await said(/^HackRF is in use already, and nothing was set: /);
    assert.deepEqual([await page.isVisible('#radio-panel'), await page.inputValue('#add-lna'), await page.evaluate(() => window.__fakeHackrf.radio.lna)], [true, lna === 8 ? '16' : '8', lna]);
    await press(page, 'hackrf', 'disconnect');
    await name('Simulated radio');
    await page.keyboard.press('Escape');
  });

  /** Every tuning the page sends to the radio in the attic from now on, until `all()` is asked for. */
  const tunings = () => {
    const sent = [];
    const note = (q) => { if (q.method() === 'POST' && q.url().startsWith(`${attic}/api/tune`)) sent.push(q.postData()); };
    page.on('request', note);
    return { async all() { await page.waitForTimeout(1000); page.off('request', note); return sent; } };
  };
  await step('a radio chosen while the page starts is not tuned by the link', async () => {
    const before = await params(attic);
    const sent = tunings();
    let answer;
    const held = new Promise((done) => { answer = done; });
    const slow = async (route) => { await held; await route.fulfill({ status: 404, body: '' }); };
    await page.route(`${APP}api/status`, slow);
    const holds = page.waitForRequest(`${APP}api/status`); // held before a radio is chosen: at an address the page never asks nothing would be
    await page.goto(`${APP}?f=105.000&listen=105.1&m=wfm`);
    await radios(page);
    await holds;
    const answered = page.waitForResponse(`${attic}/api/status`);
    await page.click(`[data-address="${attic}"]`);
    await (await answered).finished();
    await page.waitForTimeout(500); // the radio has answered and the page's own server has not: whoever does not wait has the page now
    answer();
    await name('Attic');
    await frames();
    assert.deepEqual(await sent.all(), []);
    assert.deepEqual(await params(attic), before);
    await page.unroute(`${APP}api/status`, slow);
  });

  await step('a radio chosen while modules of one\'s own are read is not tuned by the link', async () => {
    const before = await params(attic);
    const sent = tunings();
    let read;
    const held = new Promise((done) => { read = done; });
    const slow = async (route) => { await held; await route.fallback(); };
    await page.evaluate(() => localStorage.setItem('waveglass.bands', JSON.stringify({ 'own-mine': '#{ label: "Mine", mhz: 300.0, mode: "nfm", parts: [segment(299.9, 300.1, "Mine")] }' })));
    await page.route('**/rhai.wasm*', slow);
    const asked = page.waitForRequest('**/rhai.wasm*');
    await page.goto(`${APP}?f=105.000&listen=105.1&m=wfm`);
    await asked;
    await page.waitForFunction(() => window.__sdr?.src); // and its link is not tuned yet
    await radios(page);
    const answered = page.waitForResponse(`${attic}/api/status`).catch(() => null);
    await page.click(`[data-address="${attic}"]`);
    await page.waitForTimeout(500);
    read();
    await answered;
    await name('Attic');
    await frames();
    assert.deepEqual(await sent.all(), []);
    assert.deepEqual(await params(attic), before);
    await page.unroute('**/rhai.wasm*', slow);
    await page.evaluate(() => localStorage.removeItem('waveglass.bands'));
  });

  await step('a radio is chosen all the same when the page\'s own never answers, or its start fails', async () => {
    const status = await (await fetch(`${attic}/api/status`)).json();
    const ends = [];
    const never = (route) => new Promise((done) => { ends.push(() => route.abort().catch(() => {}).then(done)); });
    const choose = async (address, ...quiet) => { // each address in `quiet` is asked, and so held, before a radio is chosen
      const asked = Promise.all(quiet.map((at) => page.waitForRequest(at)));
      await page.goto(address);
      await radios(page);
      await asked;
      await page.click(`[data-address="${attic}"]`);
      await name('Attic');
      await frames();
    };
    // its server says what radio it has and goes quiet: the link's tuning gets no answer
    const says = (route) => route.fulfill({ json: status });
    await page.route(`${APP}api/status`, says);
    await page.route(`${APP}api/tune`, never);
    await choose(`${APP}?f=105.000&listen=105.1&m=wfm`, `${APP}api/tune`);
    // nor does the list of its radios, nor what reads the modules of one's own
    await page.route(`${APP}api/bridges*`, never);
    await page.route('**/rhai.wasm*', never);
    await page.evaluate(() => localStorage.setItem('waveglass.bands', JSON.stringify({ 'own-mine': '#{ label: "Mine", mhz: 300.0, mode: "nfm", parts: [segment(299.9, 300.1, "Mine")] }' })));
    await choose(`${APP}?f=105.000`, '**/rhai.wasm*', `${APP}api/bridges*`);
    await page.evaluate(() => localStorage.removeItem('waveglass.bands'));
    // it never says a word: the page gives it ten seconds
    await page.unroute(`${APP}api/status`, says);
    await page.route(`${APP}api/status`, never);
    await choose(APP, `${APP}api/status`);
    assert.deepEqual(await page.evaluate(() => [document.getElementById('slow-server').matches('.hidden'), document.querySelectorAll('[data-needs-radio][inert]').length]), [true, 0], 'the page waits for its own no more, and the chosen one can be used');
    await Promise.all(ends.map((end) => end()));
    for (const at of [`${APP}api/status`, `${APP}api/tune`, `${APP}api/bridges*`, '**/rhai.wasm*']) await page.unroute(at, never);
    // the start itself breaks
    await page.addInitScript(() => {
      if (new URLSearchParams(location.search).has('breaks')) performance.getEntriesByType = () => { throw new Error('the start broke here'); };
    });
    await choose(`${APP}?breaks=1`);
    assert.match(errors.pop(), /the start broke here/);
  });

  await step('the radio of last time comes back by itself, and the list opened meanwhile stays open', async () => {
    let answer;
    const held = new Promise((done) => { answer = done; });
    const waits = async (route) => { await held; await route.continue(); };
    assert.equal((await kept()).radio, `at:${attic}`);
    await page.route(`${attic}/api/status`, waits);
    await page.goto(APP);
    await radios(page);
    answer();
    await name('Attic');
    await page.waitForFunction((u) => document.querySelector(`[data-address="${u}"]`).getAttribute('aria-pressed') === 'true', attic);
    await page.unroute(`${attic}/api/status`, waits);
    assert.deepEqual([await page.isVisible('#radio-panel'), await page.isVisible('#add-device')], [true, true]);
    await page.keyboard.press('Escape');
    await gone();
  });

  await step('a radio chosen while the page starts is not replaced by the one of last time', async () => {
    await radios(page);
    await connect(barn);
    await name('Barn');
    await gone();
    assert.equal((await kept()).radio, `at:${barn}`);
    let answer;
    const held = new Promise((done) => { answer = done; });
    const slow = async (route) => { await held; await route.fulfill({ status: 404, body: '' }); };
    await page.route(`${APP}api/status`, slow);
    const holds = page.waitForRequest(`${APP}api/status`); // held before a radio is chosen: at an address the page never asks nothing would be
    const asked = [];
    const note = (q) => { if (q.url().startsWith(barn)) asked.push(q.url()); };
    await page.goto(APP);
    page.on('request', note);
    await radios(page);
    await holds;
    const answered = page.waitForResponse(`${attic}/api/status`);
    await page.click(`[data-address="${attic}"]`);
    await (await answered).finished();
    answer();
    await name('Attic');
    await frames();
    await page.waitForTimeout(1000); // the last one would be called by now
    page.off('request', note);
    assert.deepEqual([asked, await page.textContent('#radio-name'), (await kept()).radio], [[], 'Attic', `at:${attic}`]);
    await page.unroute(`${APP}api/status`, slow);
  });

  await step('a browser that refuses to list its devices starts the page all the same, and a link\'s key leaves the address first', async () => {
    await page.addInitScript(() => {
      if (!new URLSearchParams(location.search).has('refuses')) return;
      window.asked = [];
      navigator.usb.getDevices = async () => { window.asked.push(location.hash); throw new Error('no list today'); };
    });
    await page.goto(`${APP}?refuses=1&f=98.000&m=wfm#key=letmein`);
    await frames();
    assert.deepEqual(await page.evaluate(() => [[...new Set(window.asked)], location.hash]), [[''], '']);
    await page.click('[data-pane-open="radio"]');
    await page.waitForFunction(() => document.getElementById('local-state').textContent.includes('no list today'));
    // the device its reader chooses in the browser's own window is opened all the same
    await add(page, 'hackrf', { way: 'usb' });
    await name('HackRF').catch(async () => { throw new Error(await page.textContent('#add-state')); });
    await press(page, 'hackrf', 'disconnect');
    await name('Simulated radio');
    await page.keyboard.press('Escape');
  });

  await step('a link to an FM station, opened on a radio that stands elsewhere: the footer is in the sidebar', async () => {
    const tuned = await fetch(`${attic}/api/tune`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer opensesame' }, body: JSON.stringify({ freq: 433.92e6, mode: 'nfm' }) });
    assert.equal(tuned.status, 200, await tuned.text());
    await page.goto(`${attic}/?f=98.000&m=wfm`);
    await frames();
    assert.deepEqual(await page.evaluate(() => [document.documentElement.classList.contains('fm-desk'), document.querySelector('footer').parentElement.id]), [false, 'sidebar']);
    await page.goto(`${APP}?f=98.000&listen=99.1&m=wfm`);
    await frames();
    await page.waitForSelector('.fm-desk #sidebar footer'); // and in the FM view it stands beside the page too
  });

  await step('a server that names its drivers late takes neither the focus nor the caret from who fills in the form', async () => {
    const drivers = JSON.parse(await page.textContent('#drivers'));
    const focused = () => page.evaluate(() => { const e = document.activeElement; return [e.name, e.value, e.type === 'text' ? [e.selectionStart, e.selectionEnd] : e.checked]; });
    for (const at of ['#add-radio-address', '[name="add-way"][value="address"]']) {
      let answer;
      const held = new Promise((done) => { answer = done; });
      const late = async (route) => { await held; await route.fulfill({ json: { drivers } }); };
      await page.route(`${attic}/api/drivers`, late);
      await page.goto(attic);
      await frames();
      await kind(page, 'hackrf', 'address');
      await page.fill('#add-radio-address', 'attic.local');
      await page.focus(at);
      await page.evaluate(() => { const e = document.activeElement; if (e.type === 'text') e.setSelectionRange(2, 5); });
      const before = await focused();
      assert.equal(await page.isDisabled('[name="add-way"][value="server"]'), true, 'the server has said nothing yet');
      answer();
      await page.waitForFunction(() => !document.querySelector('[name="add-way"][value="server"]').disabled);
      assert.deepEqual([await focused(), await page.inputValue('#add-radio-address')], [before, 'attic.local']);
      await page.unroute(`${attic}/api/drivers`, late);
    }
    await page.keyboard.press('Escape');
  });

  await step('no script error', async () => assert.equal(errors.join('\n'), ''));

  if (coverage) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(await coverage.stop()));
  await browser.close();
  for (const c of children) c.kill();
  console.log(failures ? `radios: ${failures} failed` : `radios: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); for (const c of children) c.kill(); process.exit(1); });

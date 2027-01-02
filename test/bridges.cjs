// Radio bridges in a real browser: a web server without a radio, two bridges beside it, and the
// page's list of radios (src/bridges.js). Every process is this test's own, on a free port, with the
// simulated radio; one bridge is configured, the other is heard over UDP on the loopback.
//
//   node test/bridges.cjs [--page dist/app/index.html] [--chrome <path>] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const os = require('node:os');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const { chooseBand, pane, radios, press, agree, unfolds, APART } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const WAVEGLASS = path.join(ROOT, 'server/native/waveglass'); // scripts/native.sh builds it
const PAGE = path.resolve(flag('--page', path.join(ROOT, 'dist/app/index.html')));
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));

const results = [];
const say = (line) => { results.push(line); console.log(line); };
let failures = 0;
async function step(name, fn) {
  try { await fn(); say(`ok   ${name}`); }
  catch (e) { failures += 1; say(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 4).join(' ')}`); }
}

const children = new Set();
/** A server and the address it prints. */
function serve(args, env = {}) {
  const child = spawn(WAVEGLASS, args,
    { env: alone({ WAVEGLASS_ROOT: ROOT, ...env }), stdio: ['ignore', 'pipe', 'inherit'] });
  children.add(child);
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => { children.delete(child); reject(new Error(`the server ended (${code})`)); });
    child.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) resolve({ child, url: m[0] }); });
  });
}
/** The library made up for native/radio's tests, in place of SoapySDR: it proves what is asked of a device, and nothing of the device. */
const soapy = () => {
  const to = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-bridges-')), 'soapy.so');
  execFileSync('cc', ['-shared', '-fPIC', '-w', '-DSTEADY', '-o', to, path.join(ROOT, 'native/radio/tests/soapy.c'), '-lm']);
  return to;
};
const stop = (child) => new Promise((resolve) => { child.on('exit', resolve); child.kill(); });
const udpPort = () => new Promise((resolve) => {
  const s = dgram.createSocket('udp4');
  s.bind(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(String(port))); });
});
const tcpPort = () => new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(String(port))); });
});

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const udp = await udpPort();
  const atticPort = await tcpPort(); // it comes back where its web server's settings say it is
  const sim = ['bridge', '--device', 'driver=sim'];
  const attic = () => serve([...sim, '--port', atticPort, '--id', 'attic'], { WAVEGLASS_STATION: 'Attic', WAVEGLASS_TOKEN: 'opensesame' });
  const garden = () => serve([...sim, '--port', '0', '--discover', '--discovery-addr', '127.0.0.1', '--discovery-port', udp, '--id', 'garden'],
    { WAVEGLASS_STATION: 'Garden', WAVEGLASS_TOKEN: 'opensesame' });
  let first = await attic();
  const web = await serve(['web', '--port', '0', '--page', PAGE, '--discover', '--discovery-port', udp, '--bridges', first.url]);
  const URL = `${web.url}/`;
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.addInitScript({ path: path.join(__dirname, 'fake-hackrf.js') });
  const others = []; // what ran in the pages beside the first
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const frames = (n = 3) => page.waitForFunction((k) => window.__sdr && window.__sdr.frames > k && window.__sdr.params, n, { timeout: 20000 });
  const title = (t) => page.waitForFunction((x) => document.getElementById('page-title').textContent.endsWith(x), t, { timeout: 20000 });
  const rows = () => page.$$eval('#bridges-list button', (bs) => bs.map((b) => [b.dataset.bridge, b.querySelector('[data-name]').textContent,
    b.querySelector('[data-about]').textContent, b.getAttribute('aria-pressed')]));
  const listed = (n) => page.waitForFunction((k) => document.querySelectorAll('#bridges-list button').length === k
    && !document.getElementById('bridges').classList.contains('hidden'), n, { timeout: 20000 });
  let second;

  await step('one radio needs no choice, a second one shows the list, and nothing above it moves', async () => {
    await page.goto(`${URL}?f=98.000&sr=8&m=wfm`);
    await frames();
    await title('Attic');
    await radios(page);
    assert.equal(await page.isVisible('#bridges'), false);
    const top = await page.evaluate(() => document.getElementById('signals').getBoundingClientRect().top + document.getElementById('memories').getBoundingClientRect().top);
    second = await garden();
    await listed(2);
    const now = await page.evaluate(() => document.getElementById('signals').getBoundingClientRect().top + document.getElementById('memories').getBoundingClientRect().top);
    assert.equal(now, top);
    await unfolds(page, '#bridges');
    assert.deepEqual(await rows(), [['configured-1', 'Attic', 'simulated · Simulated radio', 'true'],
      ['garden', 'Garden', 'simulated · Simulated radio', 'false']]);
    assert.doesNotMatch(page.url(), /bridge=/);
  });

  await step('a choice switches the radio, keeps it in the address, and leaves the other radio as it was', async () => {
    await radios(page);
    await page.fill('#in-token', 'opensesame');
    await page.click('#token-form button');
    // no radio in the address: the request still names the one shown, so its token goes to no other
    const [sent] = await Promise.all([page.waitForRequest(/api\/tune/),
      page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98.5, listen_mhz: 99.1 }))]);
    assert.match(sent.url(), /api\/tune\?bridge=configured-1$/);
    // the same row stays under the pointer: kept, not drawn again
    await page.evaluate(() => { document.querySelector('[data-bridge="garden"]').dataset.kept = '1'; });
    await radios(page);
    // the list asked for before the choice answers after it: the choice stays marked all along
    let late;
    const held = new Promise((ok) => { late = ok; });
    await page.route(/api\/bridges/, async (r) => { const res = await r.fetch(); await held; await r.fulfill({ response: res }); });
    await page.waitForRequest(/api\/bridges(\?bridge=configured-1)?$/, { timeout: 15000 });
    await page.click('[data-bridge="garden"]');
    assert.deepEqual((await rows()).map((r) => r[3]), ['false', 'true'], 'marked at the click');
    await title('Garden');
    late();
    await page.waitForResponse(/api\/bridges\?bridge=garden$/);
    assert.deepEqual((await rows()).map((r) => r[3]), ['false', 'true'], 'a late answer marks nothing else');
    await page.unroute(/api\/bridges/);
    await page.waitForFunction(() => window.__sdr.params.freq === 98e6 && window.__sdr.last && window.__sdr.last.freq === 98e6);
    assert.match(page.url(), /[?&]bridge=garden/);
    assert.match(page.url(), /[?&]f=98\.000/);
    assert.deepEqual((await rows()).map((r) => r[3]), ['false', 'true']);
    assert.equal(await page.getAttribute('[data-bridge="garden"]', 'data-kept'), '1');
    const there = await (await fetch(`${URL}api/params?bridge=configured-1`)).json();
    assert.deepEqual([there.freq, there.listen], [98.5e6, 99.1e6]);
    // the radio already chosen: a click on it changes nothing
    const n = await page.evaluate(() => window.__sdr.frames);
    await radios(page);
    await page.click('[data-bridge="garden"]');
    await frames(n);
    await page.keyboard.press('Escape');
    await page.click('#btn-explain');
    assert.match(await page.textContent('#explain'), /Radio bridges and a web server/);
    await page.click('#explain-close');
  });

  await step('a radio only heard gets no access token, and says what to do; a configured one takes its own', async () => {
    const key = () => page.evaluate(() => Object.keys(localStorage).filter((k) => /token/.test(k)));
    assert.deepEqual(await key(), ['waveglass.token.configured-1']);
    assert.equal(await page.inputValue('#in-token'), '');
    await page.evaluate(() => { window.__sdr.dial = 99.1e6; });
    await page.click('#btn-play');
    await page.locator('#tune-error', { hasText: /^tuning Garden needs a token, .* add it to --bridges$/ }).waitFor();
    await radios(page);
    await page.click('[data-bridge="configured-1"]');
    await title('Attic');
    assert.equal(await page.inputValue('#in-token'), 'opensesame');
    await page.waitForFunction(() => window.__sdr.params.listen === 99.1e6);
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    // this browser's own receiver takes the channel through the gateway too
    await pane(page, 'sound');
    await page.check('#rx-browser');
    await page.waitForFunction(() => window.__sdr.local && window.__sdr.local.rds && /SIM FM 3/.test(window.__sdr.local.rds.ps || ''), null, { timeout: 25000 });
    await page.check('#rx-server');
    await radios(page);
    await page.click('[data-bridge="garden"]');
    await title('Garden');
    assert.equal(await page.evaluate(() => !!window.__sdr.player), false, 'the other radio\'s sound stopped');
  });

  await step('a radio on this computer is let go of when a bridge is chosen, and one way out leads back', async () => {
    await press(page, 'hackrf');
    await page.waitForFunction(() => window.__sdr.src.usb);
    await agree(page, 'HackRF', 'in use');
    await radios(page);
    assert.deepEqual((await rows()).map((r) => r[3]), ['false', 'false'], 'no bridge is the one shown');
    await page.click('[data-bridge="configured-1"]');
    await title('Attic');
    assert.match(page.url(), /bridge=configured-1/);
    assert.equal(await page.evaluate(() => !!window.__sdr.src.usb), false);
    await press(page, 'hackrf');
    await page.waitForFunction(() => window.__sdr.src.usb);
    await press(page, 'hackrf', 'disconnect');
    await title('Attic');
    await radios(page);
    await page.click('[data-bridge="garden"]');
    await title('Garden');
  });

  await step('a bridge that goes away is said, and comes back by itself', async () => {
    await stop(second.child);
    await page.waitForSelector('#no-radio:not(.hidden)', { timeout: 20000 });
    assert.match(await page.textContent('#no-radio-why'), /^the radio bridge Garden does not answer$|^no radio bridge garden is known here$/);
    assert.equal(await page.isVisible('#no-radio-check'), false, 'the cable is not at this server');
    await page.waitForFunction(() => /no longer heard/.test(document.querySelector('[data-bridge="garden"]').textContent), null, { timeout: 20000 });
    assert.equal((await rows()).length, 2, 'the chosen one keeps its place');
    await page.screenshot({ path: path.join(OUT, 'bridges-gone.png') });
    second = await garden();
    await page.waitForFunction(() => document.getElementById('no-radio').classList.contains('hidden')
      && !/no longer heard/.test(document.querySelector('[data-bridge="garden"]').textContent), null, { timeout: 20000 });
    const n = await page.evaluate(() => window.__sdr.frames);
    await frames(n);
  });

  await step('a bridge lost during selection keeps its place and recovers', async () => {
    await radios(page);
    await listed(2);
    await stop(first.child);
    await page.click('[data-bridge="configured-1"]');
    await page.waitForFunction(() =>
      /status unavailable/.test(document.getElementById('station-list').textContent));
    assert.match(page.url(), /bridge=configured-1/);
    assert.equal(await page.getAttribute('[data-bridge="configured-1"]', 'aria-pressed'), 'true');
    first = await attic();
    await title('Attic');
    const n = await page.evaluate(() => window.__sdr.frames);
    await frames(n);
    assert.doesNotMatch(await page.textContent('#station-list'), /status unavailable/);
  });

  await step('a page opened while its bridge is away waits for it', async () => {
    await stop(first.child);
    await page.goto(`${URL}?bridge=configured-1`);
    await page.waitForSelector('#no-radio:not(.hidden)', { timeout: 20000 });
    assert.equal(await page.isVisible('#demo-banner'), false, 'a server that cannot reach its radio is still a server');
    await page.waitForFunction(() => /does not answer/.test((document.querySelector('[data-bridge="configured-1"]') || {}).textContent || ''), null, { timeout: 20000 });
    await page.click('#btn-play'); // nothing to play yet, and nothing breaks
    first = await attic();
    await title('Attic');
    await frames();
    assert.equal(await page.isVisible('#no-radio'), false);
  });

  await step('the list in Czech, on a phone and on a wide screen, in light and dark', async () => {
    for (const [width, dark] of [[390, false], [1280, true]]) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
      await page.goto(`${URL}?bridge=garden&lang=cs`);
      await frames();
      await listed(2);
      await radios(page);
      await page.locator('#bridges-list').scrollIntoViewIfNeeded();
      assert.match(await page.textContent('section:has(> #bridges-list)'), /Rádia v této síti[\s\S]*simulované/);
      await page.click('#bridges summary');
      assert.ok(await page.isVisible('#bridges p'));
      for (const b of await page.$$('#bridges-list button')) {
        const box = await b.boundingBox();
        assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      }
      await page.screenshot({ path: path.join(OUT, `bridges-${width}${dark ? '-dark' : ''}.png`) });
    }
  });

  await step('another kind of radio brings its own controls, and takes none of the last one\'s', async () => {
    // one that may power the antenna has a token, and a token goes only to a bridge of the web server's own list
    const rtl = await serve(['bridge', '--device', 'driver=rtlsdr', '--antenna-power', '--port', '0', '--id', 'stick'],
      { WAVEGLASS_STATION: 'Stick', WAVEGLASS_SOAPYSDR: soapy(), WAVEGLASS_TOKEN: 'opensesame' });
    const two = await serve(['web', '--port', '0', '--page', PAGE, '--bridges', `${second.url},${rtl.url}`]);
    const there = `${two.url}/`;
    const controls = () => page.$$eval('#front-end [data-param]', (all) => all.map((i) => i.dataset.param));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto(`${there}?bridge=configured-1`);
    await frames();
    await listed(2);
    assert.deepEqual(await controls(), ['lna', 'vga', 'amp']);
    assert.match(page.url(), /[?&]lna=\d+/);
    await radios(page);
    await page.click('[data-bridge="configured-2"]');
    await title('Stick');
    // choosing it closed the list; a tune it refuses for want of its token opens it again, at the field the token goes into
    await page.waitForFunction(() => !document.getElementById('radio-panel').offsetParent && window.__sdr.last && window.__sdr.last.gain.tuner === 30, null, { timeout: 20000 });
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 99 }).catch(() => {}));
    await page.locator('#tune-error', { hasText: 'needs the bearer token' }).waitFor();
    await page.waitForFunction(() => document.activeElement.id === 'in-token');
    await page.fill('#in-token', 'opensesame');
    await page.click('#token-form button');
    await page.waitForFunction(() => /with the access token kept here/.test(document.getElementById('station-list').textContent));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.gain.tuner === 30, null, { timeout: 20000 });
    assert.deepEqual(await controls(), ['tuner', 'biastee']);
    assert.doesNotMatch(page.url(), /[?&](lna|vga|amp)=/, 'the last radio\'s gains left the address');
    assert.deepEqual(await page.$$eval('#in-rate option', (o) => o.map((x) => Number(x.value))), [1.2e6, 1.6e6, 2e6, 2.4e6]);
    await pane(page, 'radio');
    await page.focus('#in-tuner');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => window.__sdr.last.gain.tuner === 31);
    await page.fill('#in-tuner-number', '12');
    await page.press('#in-tuner-number', 'Tab');
    assert.equal(await page.inputValue('#in-tuner'), '12');
    await page.click('label:has(#in-biastee)');
    await page.waitForFunction(() => window.__sdr.last.gain.tuner === 12 && window.__sdr.last.gain.biastee === true
      && /TUNER 12 dB · BIASTEE/.test(document.getElementById('honesty').textContent));
    // a band wider than this radio: the widest span it has
    await pane(page, 'tune');
    await chooseBand(page, 'airband');
    await page.waitForFunction(() => window.__sdr.params.freq === 125e6 && window.__sdr.params.rate === 2.4e6);
    // out of its range: said before anybody presses it, in the list and in what is found
    await pane(page, 'tune');
    assert.equal(await page.getAttribute('[data-band="wi-fi-2-4-ghz"]', 'data-reach'), 'no', 'the list says it before a click');
    assert.match(await page.textContent('[data-band="wi-fi-2-4-ghz"]'), /out of range/);
    assert.equal(await page.getAttribute('[data-band="airband"]', 'data-reach'), 'all');
    await chooseBand(page, 'wi-fi-2-4-ghz');
    await page.waitForSelector('#tune-error:not(.hidden)');
    assert.match(await page.textContent('#tune-error'), /Wi-Fi 2\.4 GHz lies at 2400–2483\.5 MHz\. This radio receives [\d.]+ to 1766 MHz\./);
    assert.equal(await page.evaluate(() => window.__sdr.params.freq), 125e6, 'the radio stays where it was');
    // the voltage on the antenna is on since the form turned it on: a link neither turns it off nor carries it
    const linked = async (query, tuner, biastee) => {
      await page.goto(`${there}?bridge=configured-2&f=98.000&${query}`);
      await frames();
      await page.waitForFunction(([t, on]) => window.__sdr.last?.gain.tuner === t && window.__sdr.last.gain.biastee === on && !/biastee/.test(location.search), [tuner, biastee]);
    };
    const notice = () => page.textContent('#tune-error');
    await linked('tuner=21&biastee=0', 21, true);
    await pane(page, 'radio');
    await page.click('label:has(#in-biastee)');
    await page.waitForFunction(() => window.__sdr.last.gain.biastee === false);
    await linked('tuner=22&biastee=1', 22, false);
    assert.match(await notice(), /^Bias tee.* was left as it was: it puts a voltage on the antenna/);
    // what the link's own tune says stays beside it
    await page.goto(`${there}?bridge=configured-2&f=5000.000&biastee=1`);
    await frames();
    await page.waitForFunction(() => /was left as it was/.test(document.getElementById('tune-error').textContent));
    assert.match(await notice(), /^(?!Bias tee).+ Bias tee.* was left as it was/);
    // a link carries this radio's other controls
    await linked('tuner=20', 20, false);
    assert.equal(await page.inputValue('#in-tuner'), '20');
    await pane(page, 'radio');
    await page.locator('#settings').screenshot({ path: path.join(OUT, 'bridges-rtl.png') });
    await stop(two.child);
    await stop(rtl.child);
  });

  await step('a server older than its bridges: the page works, and shows no list', async () => {
    await page.route('**/api/bridges*', (route) => route.fulfill({ status: 404, json: { error: 'not found' } }));
    await page.goto(URL);
    await frames();
    await radios(page);
    assert.equal(await page.isVisible('#bridges'), false);
    assert.equal(await page.evaluate(() => window.WaveglassApp.AGENT.bridges().then(() => 'answered', () => 'refused')), 'refused');
    await page.unroute('**/api/bridges*');
  });

  await step('a private radio: the page enters with its key, listens, leaves, and is turned away', async () => {
    const state = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-private-'));
    const key = execFileSync(WAVEGLASS, ['listen-key', '--state', state], { env: alone({ WAVEGLASS_ROOT: ROOT }), stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const token = 'a tuning token of a good length';
    const cellar = await serve([...sim, '--port', '0', '--page', PAGE, '--state', state, '--listen', 'key'], { WAVEGLASS_STATION: 'Cellar', WAVEGLASS_TOKEN: token });
    // whoever runs it tuned it to a station: who only listens hears what is tuned
    const tuned = await fetch(`${cellar.url}/api/tune`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ freq: 98e6, listen: 99.1e6, mode: 'wfm' }) });
    assert.equal(tuned.status, 200, await tuned.text());
    // a browser of its own: no session, no token, no step before it
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const own = await context.newPage();
    const strangers = [];
    own.on('request', (r) => { if (!r.url().startsWith(cellar.url) && /^http/.test(r.url())) strangers.push(r.url()); });
    const read = coverage ? await require('./browser-coverage.cjs').record(own) : null;
    const asks = () => own.waitForSelector('#entrance:not(.hidden)', { timeout: 20000 });
    const plays = () => own.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.params, null, { timeout: 20000 });
    const enter = async (typed) => { await own.fill('#in-entrance', typed); await own.click('#btn-enter'); };
    const status = () => own.evaluate(() => fetch('api/status').then((r) => r.status));

    await own.goto(`${cellar.url}/?f=98.000`);
    await asks();
    assert.equal(await own.evaluate(() => document.activeElement.id), 'in-entrance', 'the reader is brought to the field');
    assert.equal(await own.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing stands past the screen');
    assert.equal(await own.isVisible('#entrance-plain'), false, 'what goes to this computer is read by nobody on the way');
    assert.doesNotMatch(await own.textContent('body'), /Cellar/, 'it is not said whose radio it is');
    await own.screenshot({ path: path.join(OUT, 'private-asks.png') });
    await enter('not the key');
    await own.locator('#entrance-state', { hasText: 'does not open this radio' }).waitFor();
    assert.deepEqual([await own.inputValue('#in-entrance'), await status()], ['', 401]);

    await enter(key);
    await plays();
    assert.equal(await own.isVisible('#entrance'), false);
    const [cookie] = await context.cookies();
    const kept = await own.evaluate(() => [document.cookie, JSON.stringify(localStorage), JSON.stringify(sessionStorage), location.href].join(' '));
    assert.ok(!kept.includes(key) && !kept.includes(cookie.value), 'no script finds the key or the session');
    assert.deepEqual([cookie.httpOnly, cookie.sameSite, cookie.secure], [true, 'Strict', false]);
    // the link named a frequency, and the key to listen tunes nothing: the page asks for the token, as with any radio that has one
    await own.waitForSelector('#radio-panel #in-token');
    await own.keyboard.press('Escape');
    await own.waitForSelector('#radio-panel', { state: 'hidden' });
    await own.click('#btn-play');
    await own.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    // it listens and does not tune
    assert.equal(await own.evaluate(() => fetch('api/tune', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"freq":101000000}' }).then((r) => r.status)), 401);
    // the token, kept as ever, shows who is connected
    await radios(own);
    await own.fill('#in-token', token);
    await own.click('#token-form button');
    await own.evaluate(() => window.WaveglassApp.AGENT.status());
    await own.waitForFunction(() => /See: 1, hear: 1/.test(document.getElementById('connected-sum').textContent), null, { timeout: 30000 });
    assert.match(await own.textContent('#station-list'), /only with a key/);
    // the page loaded again enters by its session
    await own.reload();
    await plays();
    assert.equal(await own.isVisible('#entrance'), false);

    await radios(own);
    await own.click('#btn-entrance-leave');
    await asks();
    assert.deepEqual([await status(), (await context.cookies()).length], [401, 0]);
    // a session that ends while the page is open: it is asked for its key again
    await enter(key);
    await plays();
    await own.evaluate(() => fetch('api/leave', { method: 'POST' }));
    await asks();
    await enter(key);
    await plays();
    assert.deepEqual(strangers, [], 'the page of a private radio asks nobody else for anything');
    await own.screenshot({ path: path.join(OUT, 'private-open.png') });
    if (read) others.push(await read.stop());
    await context.close();
    await stop(cellar.child);
    fs.rmSync(state, { recursive: true, force: true });
  });

  await step('no script error', async () => assert.deepEqual(errors, []));

  if (coverage) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(require('./browser-coverage.cjs').join([await coverage.stop(), ...others])));
  await browser.close();
  for (const c of children) c.kill();
  console.log(failures ? `bridges: ${failures} failed` : `bridges: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); for (const c of children) c.kill(); process.exit(1); });

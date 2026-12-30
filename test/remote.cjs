// A radio behind NAT in a real browser: the static page as GitHub Pages serves it, a rendezvous behind its
// public gate and uplink (native/server/gate.rs, built by scripts/native.sh), a simulated radio host and its remote side (native/server/remote.rs), and a real WebRTC connection between
// Chrome and the radio's side on this machine. The page asks the rendezvous of server/remote.json; the test
// builds one into the page and answers it with the gate it runs itself, and no STUN server is asked.
//
//   node test/remote.cjs [--chrome <path>] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const connections = require('./connections.cjs');
const { pane, radios, add, press, APART } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const WAVEGLASS = path.join(ROOT, 'server/native/waveglass'); // scripts/native.sh builds it
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const NAMED = fs.readFileSync(path.join(ROOT, 'server/remote.json'), 'utf8');
const CONFIG = { ...JSON.parse(NAMED), rendezvous: 'https://rendezvous.example' };
let spec = CONFIG; // what the served page says of its rendezvous
let turned = null; // what a provider answers in the gate's place: { status, type, body }
let before = ''; // a script the served page runs before its own
const SECRET = 's'.repeat(40);
const KEY = 'correct horse battery';

let failures = 0;
let seen = async () => ''; // what the page showed when a step failed, once there is a page
/** Runs a step; a failure names the lines of this file that waited, for ten waits of one step fail with the same words. */
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) {
    failures += 1;
    console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 4).join(' ')} | lines ${[...String(e.stack).matchAll(/remote\.cjs:(\d+)/g)].map((m) => m[1]).join(' < ')} | ${await seen().catch((why) => why.message)}`);
    for (const line of (await heard().catch(() => [])).concat(radioSaid.slice(-12))) console.log(`     ${line}`);
  }
}
let heard = async () => []; // what the page's connections went through, once there is a page
const radioSaid = []; // what the radios' sides said of their callers
const children = new Set();
/** A program and what `ready` finds in what it prints. */
function run(program, args, env, ready) {
  const child = spawn(program, args,
    { env: alone({ WAVEGLASS_ROOT: ROOT, ...env }), stdio: ['ignore', 'pipe', 'inherit'] });
  children.add(child);
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => { children.delete(child); reject(new Error(`${path.basename(program)} ${args.join(' ')} ended (${code})`)); });
    child.stdout.on('data', (d) => {
      radioSaid.push(...String(d).split('\n').filter((l) => /^remote: /.test(l)).map((l) => `${env.WAVEGLASS_REMOTE_ID} at ${new Date().toISOString().slice(11, 23)}: ${l}`));
      const m = ready.exec(String(d));
      if (m) resolve({ child, url: m[0] });
    });
  });
}
const stop = ({ child }) => new Promise((resolve) => { child.on('exit', resolve); child.kill(); });
/** dist/ under /waveglass/, as Pages serves it. */
const pages = () => new Promise((resolve) => {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.css': 'text/css' };
  const s = http.createServer((req, res) => {
    let f = path.join(ROOT, 'dist', decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/waveglass/, ''));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    if (!f.endsWith('.html')) { fs.createReadStream(f).pipe(res); return; }
    res.end(fs.readFileSync(f, 'utf8').replace('<head>', () => `<head>${before}`).replace(/(<script id="remote-spec"[^>]*>)[^<]*/, (_, tag) => tag + JSON.stringify(spec)));
  });
  s.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${s.address().port}/waveglass/`, close: () => s.close() }));
});

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const site = await pages();
  const radio = (port) => run(WAVEGLASS, ['bridge', '--port', port, '--device', 'driver=sim'], { WAVEGLASS_STATION: 'private-host' }, /http:\/\/[\d.]+:\d+/);
  let host = await radio('0');
  const desk = await run(WAVEGLASS, ['rendezvous'], { WAVEGLASS_ADDR: '127.0.0.1', PORT: '0',
    WAVEGLASS_RADIOS: ['attic', 'cellar', 'booth', CONFIG.radio].map((r) => `${r}:${createHash('sha256').update(SECRET).digest('hex')}`).join(',') }, /http:\/\/[\d.]+:\d+/);
  // what the page asks passes a gate, as in public; the radio waits at the rendezvous itself
  const door = await run(WAVEGLASS, ['gate'], { PORT: '0', WAVEGLASS_GATE_UPLINK: createHash('sha256').update(SECRET).digest('hex') }, /http:\/\/[\d.]+:\d+/);
  door.url = door.url.replace('0.0.0.0', '127.0.0.1');
  await run(WAVEGLASS, ['uplink'], { WAVEGLASS_GATE: door.url, WAVEGLASS_GATE_SECRET: SECRET, WAVEGLASS_GATE_HOME: desk.url }, /connected to/);
  const remote = (id, name, listen, more = {}) => run(WAVEGLASS, ['remote'], { WAVEGLASS_REMOTE_RADIO: host.url, WAVEGLASS_RENDEZVOUS: desk.url, WAVEGLASS_STUN: '',
    WAVEGLASS_REMOTE_ID: id, WAVEGLASS_REMOTE_NAME: name, WAVEGLASS_REMOTE_SECRET: SECRET, WAVEGLASS_REMOTE_KEY: KEY, WAVEGLASS_REMOTE_LISTEN: listen, ...more }, /waits for callers/);
  const APP = `${site.url}app/`;

  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required',
    // the page's own address in its offer, not an mDNS name: a CI runner's network carries no multicast
    '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  let away = false;
  let forge = (said) => said;
  await context.route(`${CONFIG.rendezvous}/**`, async (route) => {
    if (away) { await route.abort(); return; }
    if (turned && /\/call$/.test(route.request().url())) { await route.fulfill({ status: turned.status, contentType: turned.type, headers: { 'Access-Control-Allow-Origin': '*' }, body: turned.body }); return; }
    const req = route.request();
    const res = await fetch(req.url().replace(CONFIG.rendezvous, door.url), { method: req.method(), body: req.postData() || undefined,
      headers: { 'Content-Type': 'application/json' } }).catch(() => null);
    if (!res) { await route.abort().catch(() => {}); return; }
    await route.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(forge(await res.json())) }).catch(() => {}); // the page has left
  });
  await context.addInitScript(connections.record);
  await context.addInitScript(() => {
    window.__quickly = (fn) => { // the pauses between two attempts, a hundred times shorter
      const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms >= 1000 && ms <= 20000 ? ms / 100 : ms, ...a); fn(); };
  });
  await context.addInitScript(() => { // all the page said of its radio: a reason stands for seconds only
    window.__said = [];
    addEventListener('DOMContentLoaded', () => {
      const el = document.getElementById('remote-state');
      if (el) new MutationObserver(() => window.__said.push(`${(performance.now() / 1000).toFixed(1)} s ${el.textContent}`)).observe(el, { childList: true, characterData: true, subtree: true });
    });
  });
  const page = await context.newPage();
  const said = async () => (await page.evaluate(() => window.__said.slice(-12))).join(' / ');
  seen = async () => JSON.stringify(await page.evaluate(() => {
    const s = window.__sdr;
    return { said: window.__said?.slice(-6), src: s?.src?.remote, may: s?.src?.mayTune, listen: s?.params?.listen, freq: s?.params?.freq, frames: s?.frames, signals: s?.signals?.length, player: !!s?.player, rms: s?.audioRms, kept: Object.keys(localStorage) }; // names only: a key is never printed
  }));
  await page.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') });
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const state = (re, timeout = 25000, p = page) => p.waitForFunction((src) => new RegExp(src).test(document.getElementById('remote-state').textContent), re.source, { timeout })
    .catch(async (e) => { throw new Error(`remote-state reads "${await p.textContent('#remote-state')}", expected ${re}: ${e.message.split('\n')[0]} It said: ${await said()}`); });
  const rows = () => page.$$eval('#remote-list button', (bs) => bs.map((b) => [b.dataset.remote, b.querySelector('[data-name]').textContent,
    b.querySelector('[data-about]').textContent, b.getAttribute('aria-pressed')]));
  const listed = (n) => page.waitForFunction( // a radio that left is listed for up to a minute, and the list is read every 15
    (k) => document.querySelectorAll('#remote-list button').length === k, n, { timeout: 60000 })
    .catch(async () => { throw new Error(`the list holds ${JSON.stringify(await rows())}, expected ${n}; the pane ${await page.isVisible('#remote') ? 'shows' : 'is closed'}, ${await page.evaluate(() => document.visibilityState)}`); });
  const frames = (n = 3) => page.waitForFunction((k) => window.__sdr && window.__sdr.frames > k && window.__sdr.params, n, { timeout: 20000 });
  const useKey = async (key) => { await radios(page); await page.fill('#in-remote-key', key); await page.click('#remote-key-form [type=submit]'); };
  let attic;
  let cellar;
  /** What became of the page's connections, from the `from`th on. */
  const became = (from = 1) => page.evaluate((n) => window.__pcLog.filter((e) => e.n >= n), from);
  heard = async () => [`the page: ${connections.told(await became())}`];
  /** Runs `fn`; if it fails, its message says what became of every connection of the page. */
  const watched = (fn) => async () => {
    try { await fn(); } catch (e) {
      const log = await became().catch(() => []);
      throw new Error(`${e.message.split('\n')[0]} [connections, ms: ${connections.told(log)}]`);
    }
  };
  /** The connection looks lost to the page, for so long or until it is given up. The browser's own state stays. */
  const looksLost = (ms) => page.evaluate(async (wait) => {
    const pc = window.__pcs.at(-1);
    const turn = () => pc.dispatchEvent(new Event('connectionstatechange'));
    Object.defineProperty(pc, 'connectionState', { configurable: true, value: 'disconnected' });
    turn();
    if (!wait) return;
    await new Promise((r) => { setTimeout(r, wait); });
    delete pc.connectionState;
    if (pc.signalingState !== 'closed') turn();
  }, ms);
  /** The page opened anew on the radio, with a mark a reload would wipe out. Returns the number of the connection
   *  that stands: a step judges from there on, and only one step judges how many calls it took to open. */
  const opened = async () => {
    await page.goto(`${APP}?remote=attic`);
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    await frames();
    return page.evaluate(() => { document.__same = true; return window.__pcs.length; });
  };
  const same = () => page.evaluate(() => document.__same === true);

  await step('a page with no rendezvous asks nobody and says so', async () => {
    spec = { ...CONFIG, rendezvous: '' };
    let calls = 0;
    const count = (r) => { if (/\/radios/.test(r.url())) calls += 1; };
    page.on('request', count);
    await page.goto(`${APP}?remote=attic`);
    await frames();
    await state(/^this page has no rendezvous to call that radio at$/);
    assert.match(await page.textContent('#remote-none'), /no public meeting place yet/);
    assert.equal(await page.isDisabled('#remote-fit'), true);
    await page.waitForTimeout(1500);
    assert.equal(calls, 0);
    page.off('request', count);
    spec = CONFIG;
  });

  await step('the public page lists the radios that wait, and those that receive what is tuned', async () => {
    let calls = 0;
    page.on('request', (r) => { if (r.url().startsWith(CONFIG.rendezvous)) calls += 1; });
    await page.goto(`${APP}?f=98.000&sr=8&m=wfm`);
    await frames();
    await page.waitForTimeout(1500);
    assert.equal(calls, 1, 'asked once whether a real radio waits, and not again before the list is looked at');
    away = true;
    await radios(page);
    await state(/^the list of radios cannot be read now$/);
    away = false;
    [attic, cellar] = await Promise.all([remote('attic', 'Attic', 'all'), remote('cellar', '', 'key')]);
    await listed(2);
    await state(/^$/);
    assert.equal(await page.isVisible('#remote-none'), false);
    const all = Object.fromEntries((await rows()).map((r) => [r[0], r]));
    assert.deepEqual(all.attic, ['attic', 'Attic', 'simulated · Simulated radio · 1–6000 MHz · everyone listens', 'false']);
    assert.deepEqual(all.cellar, ['cellar', 'Simulated radio', 'simulated · 1–6000 MHz · only with its key', 'false']);
    const [asked] = await Promise.all([page.waitForRequest((r) => /\/radios\?/.test(r.url())), page.check('#remote-fit')]);
    assert.match(asked.url(), /\/radios\?covers=98&mode=wfm$/);
    // two radios and none chosen: a key would be kept for nobody
    await useKey(KEY);
    await state(/^choose the radio first/);
    // the call is refused, and the page keeps what it had
    await page.click('[data-remote="cellar"]');
    await state(/^could not connect: this radio needs its key$/);
    assert.equal(await page.evaluate(() => window.__sdr.src.simulated), true);
    await page.screenshot({ path: path.join(OUT, 'remote-list.png') });
  });

  await step('the outside check of the gate passes on a radio a visitor gets, and says what is missing', async () => {
    try {
      const check = (...args) => new Promise((resolve) => {
        execFile(process.execPath, [path.join(ROOT, 'scripts/gate-check.cjs'), '--gate', door.url, '--chrome', CHROME, '--named', '--local', ...args],
          (e, out) => resolve([e ? e.code : 0, out]));
      });
      const [code, out] = await check('--url', site.url, '--radio', 'attic', '--out', OUT);
      assert.equal(code, 0, out);
      assert.match(out, /home is connected\n.*waiting: .*Attic.*\n.*the page shows it: connected directly/);
      const [refused, why] = await check('--url', site.url, '--radio', 'cellar', '--within', '4000');
      assert.equal(refused, 1);
      assert.match(why, /FAIL the page did not get the radio's spectrum: could not connect: this radio needs its key/);
      // a radio that connects and sends no spectrum: the simulator's last frame on the page is not its own
      before = `<script>{ const real = RTCPeerConnection.prototype.createDataChannel;
        RTCPeerConnection.prototype.createDataChannel = function (kind, how) { return real.call(this, kind === 'frames' ? 'nothing' : kind, how); }; }</script>`;
      // a first call may get no answer on a busy machine: the page calls again by itself, and that is waited for
      const [silent, what] = await check('--url', site.url, '--radio', 'attic', '--within', '90000', '--spectrum', '8000');
      console.log(`     ${(what.match(/calls: \d+/) || ['no call seen'])[0]}`);
      assert.equal(silent, 1, what);
      assert.match(what, /FAIL the page did not get the radio's spectrum: connected directly/);
      const [absent, who] = await check('--radio', 'nobody', '--tries', '2', '--wait', '50');
      assert.equal(absent, 1);
      assert.match(who, /FAIL the radio nobody does not wait/);
    } finally { before = ''; await stop(cellar); } // the steps after this one count the radios
  });

  await step('anyone sees and hears a radio behind NAT, and only its key tunes it', async () => {
    await page.click('[data-remote="attic"]');
    await state(/^connected directly · \d+ ms · listening only: tuning needs its key$/);
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.schema === 'frame/1' && window.__sdr.src?.remote === 'attic');
    assert.match(page.url(), /[?&]remote=attic/);
    // a way that leads through a relay is not called direct: the figures come while the panel is open
    await radios(page);
    await page.evaluate(() => { for (const pc of window.__pcs) {
      const real = pc.getStats.bind(pc);
      pc.getStats = async () => new Map([...await real()].map(([k, s]) => [k, s.type === 'remote-candidate' ? { ...s, candidateType: 'relay' } : s])); } });
    await state(/^connected through a relay · \d+ ms · listening only/);
    await page.evaluate(() => { for (const pc of window.__pcs) delete pc.getStats; });
    await state(/^connected directly · \d+ ms · listening only/);
    assert.match(await page.textContent('#page-title'), /on Attic$/);
    assert.equal(await page.isVisible('#demo-banner'), false);
    assert.doesNotMatch(await page.evaluate(() => document.body.textContent), /private-host/);
    assert.match(await page.textContent('#station-list'), /on the radio's own computer[\s\S]*needs the key/);
    assert.equal(await page.isVisible('#token-form'), false);
    assert.equal(await page.isVisible('#rx-where-row'), false);
    // what a job of the radio kept is asked over the same connection; this one has no job
    assert.match(await page.evaluate(() => window.WaveglassApp.AGENT.readings({}).then(() => 'answered', (e) => e.message)), /^not found|no job that keeps readings/);
    assert.equal(await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 99 }).then(() => 'tuned', (e) => e.message)), 'tuning this radio needs its key');
    await page.click('#radio-panel-close');
    // in a band with nothing to hear Play would have to tune: it says so, asks for no key and starts nothing
    // the radio itself goes there: what a page is told of its radio, its next frame puts right again
    const stands = async () => { const { freq, rate, listen, mode } = await (await fetch(`${host.url}/api/params`)).json(); return { freq, rate, listen, mode }; };
    const goes = async (to) => {
      const res = await fetch(`${host.url}/api/tune`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(to) });
      assert.equal(res.status, 200, await res.text());
      assert.deepEqual(await stands(), to);
      await page.waitForFunction((want) => Object.entries(want).every(([k, v]) => window.__sdr.params[k] === v), to);
    };
    const was = await stands();
    const data = { freq: 202e6, rate: 8e6, listen: 204.6e6, mode: 'waveglass.profile.analysis.spectrum' };
    await goes(data);
    await page.click('#btn-play');
    await page.locator('#tune-error', { hasText: 'needs its key' }).waitFor(); // in sight, where there is no volume to stand beside
    assert.deepEqual(await page.evaluate(() => [!!window.__sdr.player, document.getElementById('btn-play').disabled]), [false, false]);
    assert.equal(await page.isVisible('#in-remote-key'), false);
    assert.deepEqual(await stands(), data, 'a guest changes nothing');
    await goes(was);
    await require('./observe.cjs').observe(page);
    await page.click('#btn-unlock');
    assert.ok(await page.locator('#in-remote-key').evaluate((el) => el === document.activeElement));
    await useKey(`${APP}?remote=another#key=example`);
    await state(/^Paste a private link for this radio/);
    assert.equal(await page.inputValue('#in-remote-key'), '');
    await page.click('#radio-panel-close');
    const dial = () => page.evaluate(() => [window.__sdr.dial, window.__sdr.params.listen, location.href]);
    const before = await dial();
    await page.click('#tune-up');
    await page.waitForSelector('#in-remote-key');
    assert.match(await page.textContent('#remote-key-form [type=submit]'), /Verify and tune to/);
    assert.deepEqual(await dial(), before);
    await page.keyboard.press('Escape');
    // The full radio controls use the same permission check as the FM desk.
    await pane(page, 'radio');
    await page.click('#tune-form button[type=submit]');
    await page.waitForSelector('#in-remote-key:focus');
    assert.deepEqual(await dial(), before);
    await page.keyboard.press('Escape');
    // a click in the spectrum moves nothing and leads to the key, for the place clicked, at every width
    const size = page.viewportSize();
    for (const [width, height] of [[390, 844], [1280, 800], [1440, 900], [1600, 1000]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => window.__sdr.last && document.querySelector('#chart-spectrum canvas'));
      await page.locator('#chart-spectrum').scrollIntoViewIfNeeded();
      const plot = await page.locator('#chart-spectrum').boundingBox();
      const stood = await dial();
      await page.mouse.click(plot.x + plot.width * 0.4, plot.y + plot.height * 0.6);
      await page.waitForSelector('#in-remote-key:focus');
      assert.match(await page.textContent('#remote-key-form [type=submit]'), /Verify and tune to [\d.,]+ MHz/);
      await page.screenshot({ path: path.join(OUT, `remote-refused-${width}.png`) });
      for (const id of ['#in-remote-key', '#remote-key-form [type=submit]', '#remote-key-help']) {
        const r = await page.locator(id).boundingBox();
        assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height, `${id} is whole on the screen at ${width}: ${JSON.stringify(r)}`);
      }
      await page.waitForTimeout(450);
      assert.deepEqual(await dial(), stood);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#radio-panel', { state: 'hidden' });
      assert.ok(await page.isVisible('#listen-only'));
    }
    await page.setViewportSize(size);
    // a key it does not know
    await useKey('another key altogether');
    await state(/^the radio does not know this key: listening only$/);
    await page.waitForTimeout(2500); // the figures come every second, and the reason is still there to read
    assert.equal(await page.textContent('#remote-state'), 'the radio does not know this key: listening only');
    await state(/^connected directly · \d+ ms · listening only/); // then they return
    assert.equal(await page.evaluate(() => window.__sdr.src.mayTune), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('waveglass.remote-key.attic')), null);
    await page.click('#radio-panel-close');
    await page.fill('#goto', '99.1');
    await page.press('#goto', 'Enter');
    await page.waitForSelector('#in-remote-key');
    await useKey(`${APP}?remote=attic#${new URLSearchParams({ key: KEY })}`);
    await state(/^connected directly · \d+ ms · you may tune it$/);
    assert.equal((await (await fetch(`${host.url}/api/params`)).json()).listen, 99.1e6);
    assert.equal(await page.inputValue('#in-remote-key'), '');
    assert.equal(await page.isVisible('#listen-only'), false);
    assert.match(await page.textContent('#remote-key-status'), /Key saved for attic/);
    assert.match(await page.textContent('#station-list'), /with the key kept here/);
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 99.1, mode: 'wfm' }));
    await page.waitForFunction(() => window.__sdr.params.listen === 99.1e6);
    const there = await (await fetch(`${host.url}/api/params`)).json();
    assert.deepEqual([there.freq, there.listen], [98e6, 99.1e6]);
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    await page.waitForFunction(() => window.__sdr.last.channel && window.__sdr.last.channel.rds && /SIM FM 3/.test(window.__sdr.last.channel.rds.ps || ''), null, { timeout: 25000 });
    // a recording over the connection says whether it is whole, and is as long as it says
    await page.keyboard.press('r');
    await page.waitForFunction(() => /^recording 0:0[2-9], .* of WAV · (whole so far|.* s asked for again)$/.test(document.getElementById('record-state').textContent), null, { timeout: 15000 });
    await page.keyboard.press('r');
    await page.waitForFunction(() => / · Exact: nothing was lost between the radio and this file$/.test(document.getElementById('record-state').textContent), null, { timeout: 30000 });
    // The local Flipper must not interrupt a radio playing over WebRTC.
    await page.evaluate(() => {
      const { player, src, frames } = window.__sdr;
      window.playing = { player, src, frames };
      window.__flipper.set({ known: true, held: 3 });
    });
    await add(page, 'flipper');
    await page.waitForFunction(() => /NetworkError/.test(document.getElementById('add-state').textContent), null, { timeout: 15000 });
    await press(page, 'flipper');
    await page.waitForSelector('#unit-screen');
    await press(page, 'flipper', 'disconnect');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__sdr.frames > window.playing.frames &&
      window.__sdr.audioRms > 0.01 && !window.__flipper.port.readable);
    assert.ok(await page.evaluate(() => window.playing.src === window.__sdr.src &&
      window.playing.player === window.__sdr.player && window.__sdr.params.listen === 99.1e6));
    await page.click('#btn-explain');
    assert.match(await page.textContent('#explain'), /A radio behind NAT/);
    await page.click('#explain-close');
    // the radio's own front end, over the connection
    await page.evaluate(() => { const i = document.getElementById('in-lna'); i.value = '24'; i.dispatchEvent(new Event('input')); });
    await pane(page, 'radio');
    await page.click('#tune-form button[type="submit"]');
    await page.waitForFunction(() => window.__sdr.last.gain.lna === 24);
    await radios(page);
    await page.click('[data-remote="attic"]'); // the one already chosen: nothing happens
    assert.equal(await page.evaluate(() => window.__sdr.src.remote), 'attic');
    await page.click('#btn-play');
    await page.waitForFunction(() => !window.__sdr.player);
    await page.screenshot({ path: path.join(OUT, 'remote-connected.png') });
  });

  await step('an answer that does not know the key it claims to is refused', async () => {
    forge = (said) => (said.proof ? { ...said, proof: '0'.repeat(64) } : said);
    await useKey(KEY);
    await state(/^could not connect: that is not the radio this key belongs to$/);
    forge = (said) => said;
    assert.equal(await page.evaluate(() => window.__sdr.src.remote), 'attic', 'the connection it had stays');
  });

  await step('a lost connection comes back by itself, however long the radio is away', async () => {
    await stop(attic);
    attic = await remote('attic', 'Attic', 'all');
    await state(/^reconnecting$/);
    await page.click('#btn-play'); // a sound asked for meanwhile comes with the connection, and stops when told to
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    await page.click('#btn-play');
    await page.waitForFunction(() => !window.__sdr.player);
    let n = await page.evaluate(() => window.__sdr.frames);
    await frames(n); // the spectrum runs on over the new connection
    n = await page.evaluate(() => { window.__quickly(() => {}); return window.__sdr.frames; });
    await stop(attic);
    await state(/^the radio does not answer now: it is called until it does$/, 60000);
    assert.equal(await page.evaluate(() => window.__sdr.src.remote), 'attic', 'no invented stations in its place');
    assert.match(page.url(), /[?&]remote=attic/);
    attic = await remote('attic', 'Attic', 'all');
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    await frames(n);
    // a radio that answers and refuses is not called again
    turned = { status: 401, type: 'application/json', body: '{"error":"this radio needs its key"}' };
    await page.evaluate(() => window.__pcs.at(-1).close());
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await state(/^this radio needs its key$/);
    turned = null;
    await page.waitForFunction(() => window.__sdr.src.simulated);
    assert.doesNotMatch(page.url(), /remote=/);
  });

  await step('the radio\'s own program starts again: the picture returns, and nobody is shown another one meanwhile', watched(async () => {
    const port = new URL(host.url).port;
    await opened();
    connections.opened(await became()); // however many calls the wait for "connected" would have forgiven
    await stop(host);
    await page.waitForFunction(() => document.getElementById('conn-badge').textContent.trim() !== 'live', null, { timeout: 30000 });
    host = await radio(port);
    await frames(await page.evaluate(() => window.__sdr.frames));
    assert.ok(await same(), 'with no reload');
    assert.equal(connections.verdict(await became()), 'kept', 'the restart costs no connection');
    // who comes while it is down is not shown the simulator as if it were that radio
    await stop(host);
    await page.goto(`${APP}?remote=attic`);
    await state(/^could not connect yet: .*It is called again until it answers\.$/, 60000);
    assert.equal(await page.evaluate(() => !!window.__sdr.src.remote), false);
    host = await radio(port);
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1');
  }));

  await step('a connection that wavers is kept, and one lost for five seconds is closed and replaced by one, with no reload', watched(async () => {
    const first = await opened();
    await looksLost(2000);
    await page.waitForTimeout(4000); // past the five seconds from when it began
    await frames(await page.evaluate(() => window.__sdr.frames));
    assert.equal(connections.verdict(await became(first)), 'kept');
    await looksLost(0);
    await page.waitForFunction((n) => window.__pcs.length > n, first, { timeout: 20000 });
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    await frames(await page.evaluate(() => window.__sdr.frames));
    assert.equal(connections.verdict(await became(first)), 'replaced');
    assert.ok(await same(), 'with no reload');
  }));

  await step('a page that calls a second time though its connection was not lost is found out', watched(async () => {
    // the page's own five seconds, made fifty milliseconds: it gives up a connection that only wavers
    before = '<script>{ const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 5000 ? 50 : ms, ...a); }</script>';
    let first;
    try { first = await opened(); } finally { before = ''; }
    await looksLost(1000);
    await page.waitForFunction((n) => window.__pcs.length > n, first, { timeout: 20000 });
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    const log = await became(first);
    assert.throws(() => connections.verdict(log), /2 connections, though none was lost/);
  }));

  await step('a link to a radio over the internet opens it though the server of the page never answers', async () => {
    await page.route('**/app/api/status*', () => new Promise(() => {}));
    try {
      await page.goto(`${APP}?remote=attic`);
      await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
      await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1');
      assert.equal(await page.isVisible('#slow-server'), false, 'the reader waits for that radio, not for this server');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('[data-needs-radio]')].filter((el) => el.inert).length), 0);
    } finally { await page.unroute('**/app/api/status*'); }
  });

  await step('a link opens its radio though the simulated one of the page does not load, and that one is asked for again', async () => {
    const gone = (route) => route.fulfill({ status: 503, body: '' });
    const FAILED = /^The simulated radio of this page did not start: .*\(profile\.wasm: 503\)/;
    const failed = (visible = true) => page.locator('#tune-error', { hasText: FAILED }).waitFor({ state: visible ? 'visible' : 'hidden', timeout: 25000 });
    // the link's radio takes the words away as it answers, at once on a fast machine: it answers after they were read
    await stop(attic);
    await page.route('**/profile.wasm', gone);
    try {
      await page.goto(`${APP}?remote=attic`);
      await failed();
      await state(/^could not connect yet/, 60000);
      await failed(); // for as long as no radio is there
      attic = await remote('attic', 'Attic', 'all');
      await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
      await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1');
      await failed(false); // a radio plays: what became of the simulated one is no news
      await radios(page);
      await page.click('#btn-remote-leave');
      await page.waitForFunction(() => window.__sdr.src?.unloaded);
      await failed();
      assert.equal(await page.isVisible('#demo-banner'), false, 'nothing is simulated');
    } finally { await page.unroute('**/profile.wasm', gone); }
    await radios(page);
    await page.click('[data-home="sim"]');
    await page.waitForFunction(() => window.__sdr.src?.simulated && !window.__sdr.src.unloaded && window.__sdr.last?.simulated);
    await failed(false);
  });

  /** What the page says of its simulated radio, or that it says that no more. */
  const ofSimulated = (what, visible = true) => page.locator('#tune-error', { hasText: new RegExp(`^The simulated radio of this page ${what}\\.`) }).waitFor({ state: visible ? 'visible' : 'hidden', timeout: 25000 });
  await step('a link opens its radio though the simulated one of the page hangs while it loads, and that one is asked for again', async () => {
    const asked = [];
    const hangs = () => { asked.push(Date.now()); };
    const loads = (visible) => ofSimulated('is still loading', visible);
    await stop(attic); // as above: it answers after the words were read
    await page.route('**/profile.wasm', hangs);
    try {
      await page.goto(`${APP}?remote=attic`);
      await loads(true);
      await state(/^could not connect yet/, 60000);
      attic = await remote('attic', 'Attic', 'all');
      await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
      await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1');
      await loads(false);
      const until = Date.now() + 40000;
      while (asked.length < 2 && Date.now() < until) await page.waitForTimeout(250);
      assert.ok(asked.length >= 2 && asked[1] - asked[0] >= 15000, `asked for at ${asked.map((at) => at - asked[0])} ms`);
    } finally { await page.unroute('**/profile.wasm', hangs); }
    await radios(page);
    await page.click('#btn-remote-leave');
    await page.waitForFunction(() => window.__sdr.src?.simulated && !window.__sdr.src.unloaded && window.__sdr.last?.simulated, null, { timeout: 60000 });
  });

  await step('the simulated radio that loads late is shown, but not while the radio of a link is still called', async () => {
    let come;
    const held = async (route) => { await new Promise((done) => { come = done; }); await route.continue().catch(() => {}); };
    const simulates = () => page.waitForFunction(() => window.__sdr.src?.simulated && !window.__sdr.src.unloaded && window.__sdr.last?.simulated, null, { timeout: 25000 });
    await stop(attic);
    await page.route('**/profile.wasm', held);
    try {
      await page.goto(`${APP}?remote=attic`);
      await ofSimulated('is still loading');
      await state(/^could not connect yet/, 60000);
      come();
      await ofSimulated('has loaded');
      assert.equal(await page.evaluate(() => !!window.__sdr.src.unloaded), true, 'the link\'s radio is still called');
      await page.click('#btn-remote-leave');
      await simulates();
      await ofSimulated('has loaded', false);
      // nobody asked for another one: it is shown as it comes, where it was last
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 105, listen_mhz: 105.1, mode: 'wfm' }));
      await page.goto('about:blank');
      await page.goto(APP);
      await ofSimulated('is still loading');
      come();
      await simulates();
      await ofSimulated('is still loading', false);
      assert.equal(await page.evaluate(() => window.__sdr.params.listen), 105.1e6);
    } finally { await page.unroute('**/profile.wasm', held); }
    attic = await remote('attic', 'Attic', 'all');
  });

  await step('a shared link calls a radio that is away until it answers, and lets go when told to', async () => {
    await stop(attic);
    await page.goto(`${APP}?remote=attic`);
    await state(/^could not connect yet: that radio is not here now\. It is called again until it answers\.$/, 60000);
    turned = { status: 429, type: 'text/html', body: '<h1>Too Many Requests</h1>' };
    await state(/^could not connect yet: the meeting place does not answer now\./, 60000);
    turned = null;
    away = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await state(/^could not connect yet: the meeting place does not answer now\./, 60000);
    away = false;
    // the link outlives a reload: tuning the simulator meanwhile does not take the radio out of it
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98.4 }));
    await page.waitForFunction(() => /f=98\.4/.test(location.search));
    assert.match(page.url(), /[?&]remote=attic/);
    await page.screenshot({ path: path.join(OUT, 'remote-calling.png') });
    await page.click('#btn-remote-leave');
    await state(/^disconnected$/);
    assert.equal(await page.isVisible('#btn-remote-leave'), false);
    assert.doesNotMatch(page.url(), /remote=/, 'loaded again, the page does not call the radio that was left');
    await page.evaluate(() => window.dispatchEvent(new Event('online'))); // and the call that was due is not made
    await page.waitForTimeout(500);
    assert.equal(await page.textContent('#remote-state'), 'disconnected');
    // another radio chosen ends the calls too
    await page.goto(`${APP}?remote=attic`);
    await state(/^could not connect yet/, 60000);
    await page.click('[data-home="sim"]');
    await state(/^$/);
    await page.goto(`${APP}?remote=attic`);
    await state(/^could not connect yet/, 60000);
    attic = await remote('attic', 'Attic', 'all');
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1');
    // a first answer that leads nowhere, and a second that connects
    let calls = 0;
    forge = (said) => { if (!said.sdp) return said; calls += 1; return calls > 1 ? said : { ...said, sdp: said.sdp.replace(/a=ice-pwd:.*/g, `a=ice-pwd:${'x'.repeat(24)}`) }; };
    await page.goto(`${APP}?remote=attic`);
    await state(/^could not connect yet: no direct way to that radio/, 60000);
    await state(/^connected directly · \d+ ms · you may tune it$/, 60000);
    assert.equal(calls, 2);
    forge = (said) => said;
    await stop(attic);
  });

  await step('a link opens the radio, on a phone and in Czech, and Disconnect gives the page back', async () => {
    attic = await remote('attic', 'Attic', 'all');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${site.url}cs/app/?remote=attic`);
    await state(/^připojeno přímo · \d+ ms · smíte ho ladit$/);
    await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1');
    await radios(page);
    await page.locator('#remote').scrollIntoViewIfNeeded();
    for (const b of await page.$$('#remote button:visible, #remote-fit')) {
      const box = await b.evaluate((el) => { const r = (el.closest('label') || el).getBoundingClientRect(); return [r.height, r.left, r.right]; });
      assert.ok(box[0] >= 44 && box[1] >= 0 && box[2] <= 390, JSON.stringify(box));
    }
    await page.screenshot({ path: path.join(OUT, 'remote-390.png') });
    await page.click('#btn-remote-leave');
    await state(/^odpojeno$/);
    await page.waitForFunction(() => window.__sdr.src.simulated);
    assert.equal(await page.isVisible('#btn-remote-leave'), false);
    // the key is forgotten with an empty field, for the one radio in the list
    await radios(page); // the list is asked for while it is looked at
    await listed(1);
    await radios(page);
    await page.click('#btn-remote-forget');
    await state(/jen poslech/);
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => /remote-key/.test(k))), []);
  });

  await step('a connection whose way the browser does not know yet is told as soon as it does', async () => {
    before = `<script>{ const real = Object.getPrototypeOf(new RTCPeerConnection()); const { getStats } = real; let early = true;
      real.getStats = function () { if (!early) return getStats.call(this); early = false; document.getElementById('remote').style.display = 'none'; return Promise.resolve(new Map()); }; }</script>`;
    // the open pane writes it anew each second, so it is out of sight here
    await page.goto('about:blank');
    await page.goto(`${APP}?remote=attic`);
    await state(/^connected directly · /);
    before = '';
  });

  await step('a channel that opens before the page hears that its answer was taken is asked, and one that never opens is named as that', async () => {
    // the browser's own order of the two is a matter of milliseconds, so it is made here
    await page.addInitScript(() => {
      if (window.origin === 'null') return; // an empty page keeps nothing, and later steps open some
      const how = sessionStorage.getItem('test.open');
      const Real = window.RTCPeerConnection;
      if (!how) return;
      window.RTCPeerConnection = function (config) {
        const pc = new Real(config);
        const channel = pc.createDataChannel.bind(pc);
        const take = pc.setRemoteDescription.bind(pc);
        let open;
        pc.createDataChannel = (label, ...more) => {
          const ch = channel(label, ...more);
          if (label !== 'api') return ch;
          open = new Promise((r) => { ch.addEventListener('open', () => setTimeout(r, 50)); });
          if (how === 'never') Object.defineProperty(ch, 'onopen', { set() {} }); // the page is not told
          return ch;
        };
        if (how === 'early') pc.setRemoteDescription = async (answer) => { await take(answer); await open; };
        return pc;
      };
    });
    const opens = (how) => page.evaluate((h) => h ? sessionStorage.setItem('test.open', h) : sessionStorage.removeItem('test.open'), how);
    try {
      await opens('early');
      await page.goto(`${APP}?remote=attic`);
      await state(/^connected directly/);
      assert.doesNotMatch(await said(), /could not connect/, 'the first call stands');
      await opens('never');
      await page.goto(`${APP}?remote=attic`);
      await state(/^could not connect yet: the radio did not answer\. It is called again until it answers\.$/, 40000);
      await page.click('#btn-remote-leave');
    } finally { await opens(''); }
  });

  await step('a link with the key lets whoever opens it tune, and the key goes to no server', async () => {
    const sent = [];
    const note = (r) => sent.push(`${r.url()} ${r.postData() || ''}`);
    page.on('request', note);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(() => localStorage.setItem('waveglass.remote-key.attic', 'the key this browser had'));
    const tunes = /^connected directly · \d+ ms · you may tune it$/;
    await page.goto(`${APP}?remote=attic#${new URLSearchParams({ key: KEY })}`);
    await state(tunes);
    assert.doesNotMatch(page.url(), /#|key/, 'the key has left the address bar');
    const inBrowser = () => page.evaluate(() => [localStorage, sessionStorage].map((s) => s.getItem('waveglass.remote-key.attic')));
    assert.deepEqual(await inBrowser(), [KEY, null], 'the key the radio took is kept, in the place of the old one');
    await page.goto('about:blank');
    await page.goto(`${APP}?remote=attic#key=not-the-key-of-this-radio`);
    await state(/^the radio does not know this key: listening only$/);
    assert.deepEqual(await inBrowser(), [KEY, null], 'a wrong key takes nobody\'s place');
    await page.goto('about:blank');
    await page.goto(`${APP}?remote=attic`); // the next visit, by the plain link
    await state(tunes);
    await page.reload();
    await state(tunes);
    assert.deepEqual(await inBrowser(), [KEY, null]);
    await useKey('incorrect-replacement');
    await state(/^the radio does not know this key/);
    assert.deepEqual(await inBrowser(), [KEY, null]);
    await page.reload();
    await state(tunes);
    // the link is copied, and opened by somebody who has nothing yet
    await radios(page);
    await page.click('#btn-remote-share');
    await state(/^link copied: whoever has it can tune this radio$/);
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(link, `${APP}?remote=attic#${new URLSearchParams({ key: KEY })}`);
    await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    await page.goto('about:blank');
    await page.goto(link);
    await state(tunes);
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 97.3, mode: 'wfm' }));
    await page.waitForFunction(() => window.__sdr.params.listen === 97.3e6);
    assert.equal((await (await fetch(`${host.url}/api/params`)).json()).listen, 97.3e6, 'the radio itself was tuned');
    await radios(page);
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
    await page.click('#btn-remote-share');
    await state(/^the browser did not let the link be copied$/);
    // without a key there is nothing to share; the link pasted into the same tab gives it back
    await radios(page);
    await page.click('#btn-remote-forget');
    await state(/listening only: tuning needs its key$/);
    assert.equal(await page.isVisible('#btn-remote-share'), false);
    await page.evaluate((k) => { location.hash = new URLSearchParams({ other: 'stays', key: k }).toString(); }, KEY);
    await state(tunes);
    assert.match(page.url(), /#other=stays$/, 'the key alone is taken out');
    await radios(page);
    await page.click('#btn-remote-forget');
    await state(/listening only: tuning needs its key$/);
    page.off('request', note);
    assert.ok(sent.some((r) => /\/call /.test(r)), 'the calls were seen');
    assert.deepEqual(sent.filter((r) => r.includes(KEY) || r.includes(encodeURIComponent(KEY)) || r.includes(KEY.replaceAll(' ', '+'))), []);
  });

  await step('the landing leads to the real radio, and a link to the root with the key lets a friend tune it', async () => {
    const home = await remote(CONFIG.radio, 'Home', 'all');
    await page.setViewportSize({ width: 390, height: 844 }); // where the list of radios covers the page
    await page.goto(site.url);
    await page.click('#live-radio');
    await state(/^connected directly · \d+ ms · listening only: tuning needs its key$/);
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.schema === 'frame/1');
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    await page.goto('about:blank');
    await page.goto(`${site.url}?remote=${CONFIG.radio}#${new URLSearchParams({ key: KEY })}`);
    await state(/^connected directly · \d+ ms · you may tune it$/);
    await page.waitForFunction(() => !document.getElementById('remote').offsetParent);
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 99.1, mode: 'wfm' }));
    await page.waitForFunction(() => window.__sdr.params.listen === 99.1e6);
    assert.equal((await (await fetch(`${host.url}/api/params`)).json()).listen, 99.1e6);
    await page.goto('about:blank');
    await page.goto(`${site.url}?remote=${CONFIG.radio}#key=not-the-key-of-this-radio`);
    await state(/^the radio does not know this key: listening only$/);
    assert.ok(await page.evaluate(() => !!document.getElementById('remote').offsetParent), 'the reason stays in sight');
    // the first list a visitor sees is the radios over the internet, and a key one radio took opens the next
    await page.goto('about:blank');
    await page.goto(`${site.url}?remote=${CONFIG.radio}#${new URLSearchParams({ key: KEY })}`);
    await state(/you may tune it$/);
    await radios(page);
    assert.ok(await page.evaluate(() => { const top = (id) => document.getElementById(id).getBoundingClientRect().top; return top('remote-list') < top('home-list') && top('remote-list') < top('btn-add'); }));
    await page.click('#remote-list [data-remote="attic"]');
    await page.waitForFunction(() => window.__sdr.src?.remote === 'attic' && window.__sdr.src.mayTune, null, { timeout: 30000 });
    await page.waitForFunction((key) => localStorage.getItem('waveglass.remote-key.attic') === key, KEY); // kept once the radio has answered
    // the key as a parameter works too, and is gone from the address before the radio is called
    await page.evaluate(() => localStorage.clear());
    assert.equal((await fetch(`${host.url}/api/tune`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"listen":0}' })).status, 200);
    await page.goto('about:blank');
    const appRequest = page.waitForRequest((req) => req.url().startsWith(APP));
    await page.goto(`${site.url}?${new URLSearchParams({ remote: CONFIG.radio, key: KEY })}`);
    const forwarded = await appRequest;
    assert.equal(new URL(forwarded.url()).searchParams.has('key'), false);
    assert.equal(forwarded.headers().referer, undefined);
    await state(/^connected directly · \d+ ms · you may tune it$/);
    assert.doesNotMatch(page.url(), /key/);
    // nothing is chosen on the radio: Listen takes its strongest signal
    await page.waitForFunction(() => window.__sdr.params.listen === 0 && window.__sdr.signals.length > 1);
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
    assert.ok(await page.evaluate(() => { const s = window.__sdr; const at = s.signals.find((x) => Math.abs(x.hz - s.params.listen) < 1e5); return at && at.db > Math.max(...s.signals.map((x) => x.db)) - 6; }), 'a strong signal is heard');
    await page.evaluate(() => localStorage.clear());
    await stop(home);
  });

  await step('a key whose call is lost is tried again while the radio plays on, and another radio is not', async () => {
    const lost = { status: 502, type: 'text/html', body: 'bad gateway' };
    cellar = await remote('cellar', '', 'key');
    try {
      await page.goto(`${APP}?remote=attic`);
      await state(/listening only: tuning needs its key$/);
      turned = lost;
      await useKey(KEY);
      await state(/^could not connect yet: the meeting place does not answer now\. It is called again until it answers\.$/);
      assert.equal(await page.evaluate(() => window.__sdr.src.remote), 'attic', 'what was heard is still heard');
      const n = await page.evaluate(() => window.__sdr.frames);
      await page.waitForFunction((k) => window.__sdr.frames > k, n);
      turned = null;
      await state(/you may tune it$/, 60000);
      await page.waitForFunction((key) => localStorage.getItem('waveglass.remote-key.attic') === key, KEY);
      turned = lost;
      await radios(page);
      await page.click('[data-remote="cellar"]');
      await state(/^could not connect: the meeting place does not answer now$/);
      assert.equal(await page.evaluate(() => window.__sdr.src.remote), 'attic', 'the radio on the page stays');
    } finally {
      turned = null;
      await page.evaluate(() => localStorage.clear());
      await stop(cellar);
    }
  });

  await step('storage failures never turn a temporary key into a saved one', async () => {
    await page.goto(`${APP}?remote=attic`);
    await state(/listening only: tuning needs its key$/);
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new Error('quota'); };
    });
    await useKey(KEY);
    await state(/you may tune it$/, 70000); // a call that was turned away is made again, a full minute's worth of calls later at the most
    if (/could not connect/.test(await said())) console.log(`note the call with the key was made again: ${await said()}`);
    assert.match(await page.textContent('#remote-key-status'), /this tab only/);
    await page.reload();
    await state(/listening only: tuning needs its key$/);
    await useKey(KEY);
    await state(/you may tune it$/, 70000); // a call that was turned away is made again, a full minute's worth of calls later at the most
    if (/could not connect/.test(await said())) console.log(`note the call with the key was made again: ${await said()}`);
    await page.evaluate(() => {
      Storage.prototype.removeItem = () => { throw new Error('locked'); };
    });
    await page.click('#btn-remote-forget');
    await state(/could not forget/);
    assert.equal(await page.evaluate(() => !!localStorage.getItem('waveglass.remote-key.attic')), true);
    await page.evaluate(() => localStorage.clear());
  });

  await step('a frequency asked for before a radio only its key tunes is named, and tuned once the key is there', async () => {
    const before = await (await fetch(`${host.url}/api/params`)).json();
    const dropped = (re) => page.waitForFunction((x) => new RegExp(x).test(document.getElementById('dropped').textContent), re.source);
    await page.goto(`${APP}?remote=attic`);
    await state(/listening only: tuning needs its key$/);
    await dropped(/^$/); // the link asked for none
    await page.goto(`${APP}?remote=attic&f=100.500&listen=100.5&sr=8&m=wfm`);
    await state(/listening only: tuning needs its key$/);
    await dropped(/^100\.500 MHz was asked for and is not tuned: this radio stays at \d+\.\d{3} MHz\. Its key allows tuning\.$/);
    await page.goto(`${APP}?f=100.500&listen=100.5&sr=8&m=wfm`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.params.listen === 100.5e6);
    await radios(page);
    await page.click('[data-remote="attic"]');
    await state(/listening only: tuning needs its key$/);
    await dropped(/^100\.500 MHz was asked for/);
    await page.click('#radio-panel-close');
    assert.ok(await page.isVisible('#dropped'));
    await page.click('#btn-unlock');
    assert.match(await page.textContent('#remote-key-form [type=submit]'), /100\.500 MHz/);
    await useKey(KEY);
    await state(/you may tune it$/);
    await page.waitForFunction(() => window.__sdr.params.listen === 100.5e6);
    await dropped(/^$/);
    assert.equal(await page.isVisible('#listen-only'), false);
    await page.evaluate((p) => window.__sdr.src.tune({ freq: p.freq, listen: p.listen }), before);
    await page.evaluate(() => localStorage.clear());
  });

  await step('a module asked for before a radio only its key tunes is named, and tuned whole once the key is there', async () => {
    const before = await (await fetch(`${host.url}/api/params`)).json();
    const narrow = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rate: 4e6 }) };
    assert.equal((await fetch(`${host.url}/api/tune`, narrow)).status, 200); // not the module's width
    await page.goto(`${APP}?remote=attic&module=airband`);
    await state(/listening only: tuning needs its key$/);
    await page.waitForFunction(() => /^Airband was asked for and is not tuned: this radio stays at \d+\.\d{3} MHz\. Its key allows tuning\.$/.test(document.getElementById('dropped').textContent));
    await page.click('#btn-unlock');
    await useKey(KEY);
    await state(/you may tune it$/);
    await page.waitForFunction(() => { const { params: p } = window.__sdr; return p.mode === 'am' && p.freq === 125e6; });
    const { freq, rate, mode } = await (await fetch(`${host.url}/api/params`)).json();
    assert.deepEqual({ freq, rate, mode }, { freq: 125e6, rate: 8e6, mode: 'am' }, 'the radio has the whole module, not the page alone');
    await page.evaluate((p) => window.__sdr.src.tune({ freq: p.freq, rate: p.rate, listen: p.listen, mode: p.mode, width: p.width }), before);
    await page.evaluate(() => localStorage.clear());
  });

  await step('a module of one\'s own that is read late is what the link asks for, and is not said to be missing', async () => {
    let come;
    const held = async (route) => { await new Promise((done) => { come = done; }); await route.continue().catch(() => {}); };
    await page.evaluate(() => localStorage.setItem('waveglass.bands', JSON.stringify({ 'own-mine': '#{ label: "Mine", mhz: 300.0, mode: "nfm", parts: [segment(299.9, 300.1, "Mine")] }' })));
    await page.route('**/rhai.wasm*', held);
    try {
      await page.goto(`${APP}?remote=attic&module=own-mine`);
      await state(/listening only: tuning needs its key$/, 60000);
      assert.doesNotMatch(await page.textContent('#tune-error'), /has no module/);
      come();
      await page.waitForFunction(() => /^Mine was asked for and is not tuned: /.test(document.getElementById('dropped').textContent), null, { timeout: 25000 });
      assert.doesNotMatch(await page.textContent('#tune-error'), /has no module/);
      // the page's own radio is tuned by it, so there the page says what it waits for
      const waits = page.locator('#tune-error', { hasText: /^Your own modules are still loading/ });
      await page.goto('about:blank');
      await page.goto(`${APP}?module=own-mine`);
      await waits.waitFor({ timeout: 25000 });
      come();
      await page.waitForFunction(() => window.__sdr.module === 'own-mine' && window.__sdr.last?.simulated, null, { timeout: 25000 });
      await waits.waitFor({ state: 'hidden' });
    } finally { await page.unroute('**/rhai.wasm*', held); }
    await page.evaluate(() => localStorage.clear());
  });

  // what a link asked of a radio others may listen to (src/offer.js): said, and tuned by a press only
  const MAY = /^connected directly · \d+ ms · you may tune it$/;
  const CALLED = 70000; // a call that was turned away is made again, a full minute's worth of calls later at the most
  const link = async (query, key = '', app = APP) => {
    await page.goto('about:blank'); // else an address that differs after the # only loads nothing
    await page.goto(`${app}?${query}${key && `#${new URLSearchParams({ key })}`}`);
  };
  const has = async (p) => assert.equal(await p.locator('#offer').count(), 1, 'the page has no card for what a link asks');
  const offer = async (re, p = page) => {
    await has(p);
    await p.waitForFunction((x) => !document.getElementById('offer').classList.contains('hidden') &&
      new RegExp(x).test(document.getElementById('offer-text').textContent), re.source, { timeout: 25000 })
      .catch(async () => { throw new Error(`the card ${await p.isVisible('#offer') ? 'reads' : 'is hidden and read'} "${await p.textContent('#offer-text')}", expected ${re}`); });
  };
  const noOffer = async () => { await has(page); await page.locator('#offer').waitFor({ state: 'hidden', timeout: 25000 }); };
  /** Some frames later the radio is where it was, and the page still asks nothing where `asks` is false. */
  const stays = async (where, why, asks = true, url = host.url) => {
    await frames(await page.evaluate(() => window.__sdr.frames) + 5);
    assert.deepEqual(await at(url), where, why);
    if (!asks) { await has(page); assert.equal(await page.isVisible('#offer'), false, `no link asks here: ${await page.textContent('#offer-text')}`); }
  };
  /** The page in the background of the history, or loaded again, says that the radio stood elsewhere than it does now. */
  const stale = async () => {
    const [was, is] = await page.evaluate(() => { const old = location.href; history.replaceState(history.state, '', old.replace(/listen=[\d.]+/, 'listen=101.7')); return [old, location.href]; });
    assert.notEqual(is, was, 'the address names no station to change');
  };
  const at = async (url = host.url) => { const { freq, listen, mode } = await (await fetch(`${url}/api/params`)).json(); return { freq, listen, mode }; };
  const comes = async (what, holds, url) => {
    let now = await at(url);
    for (const end = Date.now() + 25000; !holds(now) && Date.now() < end; now = await at(url)) await new Promise((ok) => { setTimeout(ok, 100); });
    assert.ok(holds(now), `${what}: the radio stands at ${JSON.stringify(now)}`);
  };
  const HELD = { freq: 98e6, listen: 99.1e6, mode: 'wfm' };
  const somebody = async (tuning) => {
    const res = await fetch(`${host.url}/api/tune`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tuning) });
    assert.equal(res.status, 200, await res.text());
  };
  const inAirband = ({ freq, mode }) => mode === 'am' && freq > 118e6 && freq < 137e6;

  await step('a link with the key offers its frequency and its module with one press, and opening it moves nothing', async () => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.evaluate(() => localStorage.clear());
    await somebody({ ...HELD, rate: 8e6 });
    await link('remote=attic&f=100.500&m=nfm', KEY);
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, NFM\. This radio stays at 99\.100 MHz until you press: others may be listening to it\.$/);
    assert.equal(await page.textContent('#offer-yes'), 'Tune to 100.500 MHz, NFM');
    await stays(HELD, 'opening the link tuned nothing');
    await page.click('#offer-yes');
    await noOffer();
    await comes('the frequency and the receiver of the link', ({ listen, mode }) => listen === 100.5e6 && mode === 'nfm');
    await page.waitForFunction(() => window.__sdr.params.listen === 100.5e6 && window.__sdr.params.mode === 'nfm');

    await somebody(HELD);
    await page.evaluate(() => localStorage.clear());
    await link('remote=attic&module=airband', KEY);
    await state(MAY, CALLED);
    await offer(/^The link asked for Airband\. This radio stays at 99\.100 MHz /);
    await page.click('#offer-no');
    await noOffer();
    await stays(HELD, 'left alone, the radio stays', false);
    await link('remote=attic&module=airband', KEY);
    await state(MAY, CALLED);
    await offer(/^The link asked for Airband\./);
    await stays(HELD, 'opened again, it tunes nothing either');
    await page.click('#offer-yes');
    await noOffer();
    await comes('the module of the link', inAirband);
  });

  await step('a link opened where the key is kept offers the same, until somebody tunes the radio otherwise', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('waveglass.remote-key.attic')), KEY, 'kept by the step before');
    await somebody(HELD);
    await link('remote=attic&f=100.500&listen=100.5&sr=8&m=wfm');
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, WFM\. This radio stays at 99\.100 MHz /);
    await stays(HELD, 'a kept key tunes nothing by itself');
    await somebody({ freq: 98e6, listen: 99.5e6 });
    await noOffer();
    assert.equal((await at()).listen, 99.5e6, 'theirs stays');
    await link('remote=attic&f=100.500&listen=100.5&sr=8&m=wfm');
    await state(MAY, CALLED);
    await offer(/ 100\.500 MHz, WFM\. This radio stays at 99\.500 MHz /);
    await page.click('#offer-yes');
    await comes('the frequency of the link', ({ listen, mode }) => listen === 100.5e6 && mode === 'wfm');
    await noOffer();
    // the radio is there already: nothing is left to ask
    await link('remote=attic&f=100.500&listen=100.5&sr=8&m=wfm');
    await state(MAY, CALLED);
    assert.equal(await page.isVisible('#offer'), false);
    // the module, on a phone and in Czech
    await somebody(HELD);
    await page.setViewportSize({ width: 390, height: 844 });
    await link('remote=attic&module=airband', '', `${site.url}cs/app/`);
    await state(/^připojeno přímo · \d+ ms · smíte ho ladit$/, CALLED);
    await offer(/^Odkaz žádá: .+\. Toto rádio zůstává na 99\.100 MHz, /);
    for (const b of await page.$$('#offer button')) {
      const { x, y, width, height } = await b.boundingBox();
      assert.ok(width >= 44 && height >= 44 && x >= 0 && x + width <= 390 && y >= 0 && y + height <= 844, JSON.stringify([x, y, width, height]));
    }
    await page.screenshot({ path: path.join(OUT, 'offer-390.png') });
    await stays(HELD, 'nor on a phone');
    await page.click('#offer-yes');
    await noOffer();
    await comes('the module of the link', inAirband);
  });

  await step('a link to a band that is looked at, to a place out of reach, and one whose key comes later', async () => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await somebody(HELD);
    await link('remote=attic&f=433.920');
    await state(MAY, CALLED);
    await offer(/^The link asked for 433\.920 MHz\. This radio stays at 99\.100 MHz /);
    await page.click('#offer-yes');
    await comes('the devices are looked at, and nothing is listened to', ({ freq, listen }) => listen === 0 && Math.abs(freq - 433.92e6) < 1e6);
    await somebody({ ...HELD, rate: 8e6 });
    await link('remote=attic&f=7000');
    await state(MAY, CALLED);
    await page.waitForFunction(() => /^The link asked for 7000\.000 MHz\. This radio receives [\d.]+ to [\d.]+ MHz\.$/.test(document.getElementById('tune-error').textContent));
    assert.equal(await page.isVisible('#offer'), false);
    await page.evaluate(() => localStorage.clear());
    await link('remote=attic&f=100.500&m=wfm');
    await state(/listening only: tuning needs its key$/, CALLED);
    assert.equal(await page.isVisible('#offer'), false, 'the strip says it, beside the way to the key');
    await useKey(KEY); // in the list of radios, not by the strip's button, which names the frequency and tunes to it
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, WFM\./);
    await stays(HELD, 'the key alone tunes nothing');
    // loaded again, the address says where the radio stands: no link asks for that
    await somebody({ freq: 98e6, listen: 99.5e6 });
    await noOffer();
    await page.waitForFunction(() => /listen=99\.5(&|$)/.test(location.search));
    await stale();
    await page.reload();
    await state(MAY, CALLED);
    await stays({ ...HELD, listen: 99.5e6 }, 'loaded again, the page tunes nothing', false);
  });

  await step('a link with a frequency and its module goes where its card says, and until it is answered it is the page\'s address', async () => {
    await somebody({ ...HELD, rate: 8e6 });
    await link('remote=attic&f=100.500&module=fm-broadcast', KEY); // within reach of the centre the radio has
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, WFM\. This radio stays at 99\.100 MHz /);
    await page.click('#offer-yes');
    await comes('the frequency on the button, not the middle of its module', ({ listen, mode }) => listen === 100.5e6 && mode === 'wfm');
    await noOffer();
    // the other language asks the same; left there, the address says where the radio stands
    await somebody(HELD);
    await link('remote=attic&f=100.500&module=fm-broadcast');
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, WFM\./);
    await page.click('#language button'); // it is in a menu
    await page.click('#lang-switch');
    await page.waitForURL(/\/cs\/app\//);
    await state(/^připojeno přímo · \d+ ms · smíte ho ladit$/, CALLED);
    await offer(/^Odkaz žádá: 100\.500 MHz, WFM\./);
    await page.click('#offer-no');
    await noOffer();
    await page.waitForFunction(() => /listen=99\.1(&|$)/.test(location.search));
    // somebody tuned elsewhere meanwhile: Back, and the language, bring the page and no wish of a link
    await stale();
    await page.goto('about:blank');
    await page.goBack();
    await state(/^připojeno přímo · \d+ ms · smíte ho ladit$/, CALLED);
    await stays(HELD, 'Back tunes nothing', false);
    const [was, is] = await page.evaluate(() => { const a = document.getElementById('lang-switch'); const old = a.href; a.href = old.replace(/listen=[\d.]+/, 'listen=101.7'); return [old, a.href]; });
    assert.notEqual(is, was, 'the link to the other language names no station to change');
    await page.click('#language button'); // it is in a menu
    await page.click('#lang-switch');
    await page.waitForURL(/waveglass\/app\//);
    await state(MAY, CALLED);
    await stays(HELD, 'nor does the other language', false);
    // a module taken with a place outside its band stays the page's over a reload, so Play keeps its receiver
    await link('remote=attic&f=100.500&module=airband');
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, AM\./);
    await page.click('#offer-yes');
    await comes('the frequency with the module\'s receiver', ({ listen, mode }) => listen === 100.5e6 && mode === 'am');
    await page.waitForFunction(() => /module=airband/.test(location.search) && /listen=100\.5(&|$)/.test(location.search) && /m=am/.test(location.search));
    await page.reload();
    await state(MAY, CALLED);
    await page.waitForFunction(() => /module=airband/.test(location.search));
    const there = await at();
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player, null, { timeout: 25000 });
    await stays(there, 'Play plays what the radio has', false);
    await page.click('#btn-play');
    await page.waitForFunction(() => !window.__sdr.player);
  });

  await step('nothing but the press takes from a link: not Play after it was left, and not a key that comes while the radio plays', async () => {
    const plays = () => page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 25000 });
    await somebody(HELD);
    await link('remote=attic&module=airband', KEY);
    await state(MAY, CALLED);
    await offer(/^The link asked for Airband\./);
    await page.click('#offer-no');
    await noOffer();
    await page.click('#btn-play');
    await plays();
    await stays(HELD, 'Play plays what the radio has');
    // the receiver somebody left on it is not the band's own, and nobody is there any more
    const NARROW = { ...HELD, mode: 'nfm' };
    await somebody(NARROW);
    await page.evaluate(() => localStorage.clear());
    await page.goto('about:blank');
    const there = async () => { const { radio: { viewers = 0, listeners = 0 } } = await (await fetch(`${host.url}/api/status`)).json(); return viewers + listeners; };
    for (const end = Date.now() + 25000; await there() && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 100); });
    assert.equal(await there(), 0, 'the page has left the radio');
    await link('remote=attic');
    await state(/listening only: tuning needs its key$/, CALLED);
    await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player, null, { timeout: 25000 });
    await useKey(KEY);
    await state(MAY, CALLED);
    await page.waitForFunction(() => window.__sdr.src?.mayTune && window.__sdr.player, null, { timeout: 25000 });
    await stays(NARROW, 'a key is no wish to tune');
    assert.doesNotMatch(await page.textContent('#tune-error'), /Another listener/, 'the page takes its own old connection for nobody else');
    await page.keyboard.press('Escape');
    await page.click('#btn-play');
    await page.waitForFunction(() => !window.__sdr.player);
    await somebody(HELD);
  });

  await step('a listener whose station somebody else left goes on waiting for it over a key, and hears it when it is back', async () => {
    const plays = () => page.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 25000 });
    await somebody(HELD);
    await page.evaluate(() => localStorage.clear());
    await link('remote=attic');
    await state(/listening only: tuning needs its key$/, CALLED);
    await page.click('#btn-play');
    await plays();
    await somebody({ freq: 105e6, listen: 0, mode: 'wfm' });
    await page.locator('#tune-error:visible', { hasText: /^The sound stopped because somebody else changed this radio: / }).waitFor({ timeout: 25000 });
    await useKey(KEY); // another connection to the same radio
    await state(MAY, CALLED);
    await page.waitForFunction(() => window.__sdr.src?.mayTune && window.__sdr.waits === 99.1e6 && !window.__sdr.player, null, { timeout: 25000 });
    await page.keyboard.press('Escape');
    await somebody(HELD);
    await plays();
    await page.click('#btn-play');
    await page.waitForFunction(() => !window.__sdr.player && window.__sdr.waits === 0);
  });

  await step('while its radio is still called, a link stays a link to that radio, and a press the connection lost can be repeated', async () => {
    const ASKED = /[?&]remote=attic&f=100\.5(00)?&m=wfm(&|$)/;
    const mine = () => page.evaluate(() => [window.__sdr.src?.remote || null, window.__sdr.params?.freq === 100.5e6 || window.__sdr.params?.listen === 100.5e6]);
    await somebody(HELD);
    away = true; // the meeting place does not answer, so the call stays open
    try {
      await link('remote=attic&f=100.500&m=wfm', KEY);
      await state(/^could not connect yet: /, CALLED);
      assert.match(page.url(), ASKED);
      assert.deepEqual(await mine(), [null, false], 'the page\'s own radio is not tuned to it');
      await page.click('#language button'); // it is in a menu
      await page.click('#lang-switch');
      await page.waitForURL(/\/cs\/app\/\?.*remote=attic/);
      await page.waitForFunction(() => window.__sdr?.params && document.getElementById('remote-state').textContent);
      assert.match(page.url(), ASKED);
      assert.deepEqual(await mine(), [null, false], 'nor in the other language');
      await page.goBack();
      await page.waitForURL(/waveglass\/app\/\?.*remote=attic/);
      await state(/^could not connect yet: /, CALLED);
      assert.match(page.url(), ASKED);
      assert.deepEqual(await mine(), [null, false], 'nor after Back');
    } finally { away = false; }
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await state(MAY, CALLED);
    await offer(/^The link asked for 100\.500 MHz, WFM\./);
    // pressed while the connection is away: the radio never heard it, and the card stays to be pressed again
    away = true;
    try {
      await page.evaluate(() => window.__pcs.at(-1).close());
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await state(/^reconnecting$/);
      await page.click('#offer-yes');
      await page.waitForFunction(() => /ended/.test(document.getElementById('tune-error').textContent) && !document.getElementById('offer-yes').disabled);
      await offer(/^The link asked for 100\.500 MHz, WFM\./);
    } finally { away = false; }
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await state(MAY, CALLED);
    assert.deepEqual(await at(), HELD);
    await page.click('#offer-yes');
    await comes('the frequency of the link', ({ listen }) => listen === 100.5e6);
    await noOffer();
    // anywhere in the module's band the radio is there already
    const AIR = { freq: 124e6, listen: 125.2e6, mode: 'am' };
    await somebody(AIR);
    await link('remote=attic&module=airband');
    await state(MAY, CALLED);
    await stays(AIR, 'it is in the airband already', false);
    await somebody(HELD);
  });

  await step('a radio that scans is asked about while it scans, and is taken from its job only when the reader says so', async () => {
    const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-scan-'));
    fs.writeFileSync(path.join(kept, 'radios.json'), JSON.stringify({ schema: 'waveglass-radios/1', revision: 1,
      radios: [{ id: 'mast', name: 'Mast', driver: 'sim', enabled: true, job: { kind: 'scan', tuning: { rate: 8e6 }, from: 87.5e6, to: 108e6, look_ms: 300 } }] }));
    const server = await run(WAVEGLASS, ['serve'], { WAVEGLASS_STATE: kept, WAVEGLASS_PORT: '0', WAVEGLASS_ADDR: '127.0.0.1' }, /http:\/\/[\d.]+:\d+/);
    let mast;
    try {
      const job = async () => ((await (await fetch(`${server.url}/api/status`)).json()).job || {}).state;
      for (const end = Date.now() + 40000; await job() !== 'running' && Date.now() < end;) await new Promise((ok) => { setTimeout(ok, 100); });
      assert.equal(await job(), 'running');
      mast = await remote('booth', 'Mast', 'all', { WAVEGLASS_REMOTE_RADIO: server.url });
      await link('remote=booth&f=98.500', KEY);
      await state(MAY, CALLED);
      const SCANS = /^The link asked for 98\.500 MHz, WFM\. This radio scans for its job, and goes there only when you press\.$/;
      await offer(SCANS);
      await page.waitForFunction(() => { window.__centres = (window.__centres || new Set()).add(window.__sdr.params.freq); return window.__centres.size > 2; }, null, { timeout: 40000 });
      await offer(SCANS);
      await page.click('#offer-yes');
      await page.waitForFunction(() => /works for its job scan\. Take it over\?/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      await noOffer();
      assert.equal(await job(), 'running', 'the question stops nothing');
      await page.click('#taken-yes');
      await comes('the frequency of the link', ({ listen, mode }) => listen === 98.5e6 && mode === 'wfm', server.url);
    } finally {
      await page.goto('about:blank');
      if (mast) await stop(mast);
      await stop(server);
      fs.rmSync(kept, { recursive: true, force: true });
    }
  });

  await step('a radio at work is taken over for what a link asked only when the reader says so, and the card of who has it stays free', async () => {
    const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-work-'));
    fs.writeFileSync(path.join(kept, 'radios.json'), JSON.stringify({ schema: 'waveglass-radios/1', revision: 1,
      radios: [{ id: 'shed', name: 'Shed', driver: 'sim', enabled: true, job: { kind: 'watch', tuning: { freq: 433.92e6, rate: 2e6 } } }] }));
    const server = await run(WAVEGLASS, ['serve'], { WAVEGLASS_STATE: kept, WAVEGLASS_PORT: '0', WAVEGLASS_ADDR: '127.0.0.1' }, /http:\/\/[\d.]+:\d+/);
    const job = async () => (await (await fetch(`${server.url}/api/status`)).json()).job || {};
    const is = async (wanted) => {
      let now = await job();
      for (const end = Date.now() + 40000; now.state !== wanted && Date.now() < end; now = await job()) await new Promise((ok) => { setTimeout(ok, 100); });
      assert.equal(now.state, wanted, JSON.stringify(now));
      return now;
    };
    let shed;
    let other;
    try {
      await is('running');
      shed = await remote('booth', 'Shed', 'all', { WAVEGLASS_REMOTE_RADIO: server.url });
      await link('remote=booth&f=98', KEY);
      await state(MAY, CALLED);
      await offer(/^The link asked for 98\.000 MHz, WFM\. This radio stays at 433\.920 MHz /);
      assert.equal(await page.isVisible('#taken'), false, 'nobody has it but its job');
      await page.click('#offer-yes');
      await page.waitForFunction(() => /works for its job watch\. Take it over\?/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      await noOffer();
      const asks = () => page.waitForFunction(() => /works for its job watch\. Take it over\?/.test(document.getElementById('taken-text').textContent) && !document.getElementById('taken').classList.contains('hidden'), null, { timeout: 25000 });
      await stays(await at(server.url), 'the question moves nothing', false, server.url);
      assert.equal((await at(server.url)).freq, 433.92e6);
      // left there, the link is answered
      await page.click('#taken-no');
      await page.waitForFunction(() => !/[?&]f=98(\.0+)?(&|$)/.test(location.search));
      await stays(await at(server.url), 'left alone, it works on', false, server.url);
      await is('running');
      // a take-over the connection lost brings the link's card back
      await link('remote=booth&f=98&module=airband');
      await state(MAY, CALLED);
      await offer(/^The link asked for 98\.000 MHz, AM\./);
      await page.click('#offer-yes');
      await asks();
      away = true;
      try {
        await page.evaluate(() => window.__pcs.at(-1).close());
        await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
        await state(/^reconnecting$/);
        await page.click('#taken-yes');
        await offer(/^The link asked for 98\.000 MHz, AM\./);
      } finally { away = false; }
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await state(MAY, CALLED);
      await is('running');
      await page.click('#offer-yes');
      await asks();
      await page.click('#taken-yes');
      await comes('the frequency of the link', ({ listen, mode }) => listen === 98e6 && mode === 'am', server.url);
      // the radio's own address, not the link's: it listens there, and the module the link named came along
      await page.waitForFunction(() => /[?&]listen=98(&|$)/.test(location.search) && /[?&]module=airband(&|$)/.test(location.search), null, { timeout: 25000 });
      assert.equal((await is('paused')).held.by, 'remote');
      // who comes by a link now sees both: what it asked for, and who has the radio
      other = await context.newPage();
      await other.goto(`${APP}?remote=booth&module=airband`);
      await state(MAY, CALLED, other);
      await offer(/^The link asked for Airband\./, other);
      await other.waitForFunction(() => /^Somebody far away has this radio/.test(document.getElementById('taken-text').textContent), null, { timeout: 25000 });
      for (const size of [{ width: 1600, height: 1000 }, { width: 390, height: 844 }]) {
        await other.setViewportSize(size);
        // what draws itself follows a new width a frame later
        await other.waitForFunction((w) => innerWidth === w && document.documentElement.scrollWidth <= w, size.width, { timeout: 10000 });
        await other.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
        const [asks, has] = [await other.locator('#offer').boundingBox(), await other.locator('#taken').boundingBox()];
        assert.ok(asks.y >= 0 && asks.y + asks.height <= has.y && has.y + has.height <= size.height, JSON.stringify([size, asks, has]));
        for (const id of ['offer-yes', 'offer-no', 'taken-yes', 'taken-no']) await other.click(`#${id}`, { trial: true }); // nothing lies over it
      }
    } finally {
      if (other) await other.close();
      if (shed) await stop(shed);
      await stop(server);
      fs.rmSync(kept, { recursive: true, force: true });
      await page.goto('about:blank');
      await page.goto(APP);
      await page.evaluate(() => localStorage.clear());
      await page.setViewportSize({ width: 390, height: 844 });
    }
  });

  await step('a listener who leaves makes room at once for the next one who waits', async () => {
    const booth = await remote('booth', 'Booth', 'all', { WAVEGLASS_REMOTE_CALLERS: '1' });
    const other = await context.newPage();
    await other.goto(`${APP}?remote=booth`);
    await other.waitForFunction(() => window.__sdr && window.__sdr.src?.remote === 'booth', null, { timeout: 30000 });
    await page.goto(`${APP}?remote=booth`);
    await state(/^could not connect yet: as many listeners as this radio takes: try again later\./, 60000);
    await other.close({ runBeforeUnload: true });
    const left = Date.now();
    await page.waitForFunction(() => window.__sdr.src?.remote === 'booth', null, { timeout: 25000 });
    assert.ok(Date.now() - left < 20000, `${Date.now() - left} ms`);
    // Choosing another source must release this listener's slot as well.
    await state(/^connected directly/);
    await radios(page);
    await page.click('[data-home="sim"]');
    await page.waitForFunction(() => window.__sdr.src.simulated &&
      window.__pcs.every((pc) => pc.signalingState === 'closed') &&
      !new URLSearchParams(location.search).has('remote'));
    await radios(page);
    await state(/^$/);
    assert.equal(await page.isVisible('#btn-remote-leave'), false);
    assert.equal(await page.getAttribute('[data-home="sim"]', 'aria-pressed'), 'true');
    await page.click('[data-remote="booth"]');
    await state(/^connected directly/);
    assert.equal(await page.evaluate(() => window.__sdr.src.remote), 'booth');
    await stop(booth);
  });

  assert.deepEqual(errors, [], 'errors on the page');
  if (coverage) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(await coverage.stop()));
  await browser.close();
  site.close();
  for (const c of children) c.kill();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); for (const c of children) c.kill(); process.exit(1); });

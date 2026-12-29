// A guest's link in a real browser, from the command that prints it to the radio that lets it in and out: the
// built page, a simulated radio, `waveglass rendezvous`, `waveglass remote` and `waveglass guest`, and
// WebRTC between Chrome and that program (native/server/guests.rs, ADR 0018).
//
//   node test/guest.cjs [--chrome <path>] [--waveglass server/native/waveglass] [--dist dist]
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const { APART } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const PROGRAM = path.resolve(flag('--waveglass', path.join(ROOT, 'server/native/waveglass')));
const DIST = path.resolve(flag('--dist', path.join(ROOT, 'dist')));
const MEET = 'https://rendezvous.example';
const SPEC = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'server/remote.json'), 'utf8')), rendezvous: MEET, stun: [] };
const SECRET = 's'.repeat(40);
const KEY = 'the key of the owner alone';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-guest-'));
const LIST = { WAVEGLASS_REMOTE_GUESTS: path.join(folder, 'guests.json') };

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 4).join(' ')}`); }
}
const children = [];
function run(program, args, env, ready) {
  const child = spawn(program, args, { env: alone({ WAVEGLASS_ROOT: ROOT, ...env }), stdio: ['ignore', 'pipe', 'inherit'] });
  children.push(child);
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => reject(new Error(`${path.basename(program)} ${args.join(' ')} ended (${code})`)));
    child.stdout.on('data', (d) => { const m = ready.exec(String(d)); if (m) resolve(m[0]); });
  });
}
const site = () => new Promise((resolve) => {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.css': 'text/css' };
  const s = http.createServer((req, res) => {
    let f = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/waveglass/, ''));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(f.endsWith('.html') ? fs.readFileSync(f, 'utf8').replace(/(<script id="remote-spec"[^>]*>)[^<]*/, (_, tag) => tag + JSON.stringify(SPEC)) : fs.readFileSync(f));
  });
  s.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${s.address().port}/waveglass/app/`));
});

(async () => {
  const page = await site();
  const radio = await run(PROGRAM, ['bridge', '--port', '0', '--device', 'driver=sim'], {}, /http:\/\/[\d.]+:\d+/);
  const desk = await run(PROGRAM, ['rendezvous'], { WAVEGLASS_ADDR: '127.0.0.1', PORT: '0', WAVEGLASS_RADIOS: `attic:${createHash('sha256').update(SECRET).digest('hex')}` }, /http:\/\/[\d.]+:\d+/);
  await run(PROGRAM, ['remote'], { ...LIST, WAVEGLASS_REMOTE_RADIO: radio, WAVEGLASS_RENDEZVOUS: desk, WAVEGLASS_STUN: '', WAVEGLASS_REMOTE_ID: 'attic', WAVEGLASS_REMOTE_NAME: 'Attic',
    WAVEGLASS_REMOTE_SECRET: SECRET, WAVEGLASS_REMOTE_KEY: KEY, WAVEGLASS_REMOTE_LISTEN: 'key' }, /waits for callers/);
  /** The owner's command, as typed. */
  const guest = (...args) => execFileSync(PROGRAM, ['guest', ...args], { encoding: 'utf8', env: alone({ ...LIST, WAVEGLASS_PAGE: page, WAVEGLASS_REMOTE_ID: 'attic' }) });
  const linkOf = (said) => /http:\S+/.exec(said)[0];

  const browser = await chromium.launch({ executablePath: CHROME, args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];
  const asked = [];
  /** A person with a browser of their own who opens a link. */
  async function visit(link, viewport = { width: 1280, height: 900 }) {
    const context = await browser.newContext({ viewport });
    await context.route(`${MEET}/**`, async (route) => {
      const req = route.request();
      const res = await fetch(req.url().replace(MEET, desk), { method: req.method(), body: req.postData() || undefined, headers: { 'Content-Type': 'application/json' } });
      const body = await res.text();
      asked.push(`${req.url()} ${req.postData()} ${body}`);
      await route.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body }).catch(() => {}); // the page has left
    });
    const p = await context.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(link);
    return p;
  }
  const state = (p, re) => p.waitForFunction((src) => new RegExp(src).test(document.getElementById('remote-state').textContent), re.source, { timeout: 25000 })
    .catch(async () => { throw new Error(`remote-state reads "${await p.textContent('#remote-state')}", expected ${re}`); });
  const live = (p) => p.waitForFunction(() => window.__sdr.src.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1', null, { timeout: 20000 });
  const tune = (p, mhz) => p.evaluate((f) => window.WaveglassApp.AGENT.tune({ freq_mhz: f, listen_mhz: f, mode: 'wfm' }).then(() => 'tuned', (e) => e.message), mhz);
  const MAY = /^connected directly · \d+ ms · you may tune it$/;
  let petr;
  let eva;
  let link;

  await step('the link the command prints opens the radio on a phone, and tunes it', async () => {
    link = linkOf(guest('add', 'petr'));
    assert.ok(!link.includes(KEY));
    petr = await visit(link, { width: 390, height: 844 });
    await state(petr, MAY);
    await live(petr);
    assert.equal(await tune(petr, 99.1), 'tuned');
    const heard = async () => (await (await fetch(`${radio}/api/params`)).json()).listen;
    for (let i = 0; i < 50 && await heard() !== 99.1e6; i++) await petr.waitForTimeout(100);
    assert.equal(await heard(), 99.1e6);
    assert.doesNotMatch(petr.url(), /key/);
  });
  await step('a guest who only listens sees the picture and tunes nothing', async () => {
    eva = await visit(linkOf(guest('add', 'eva', '--listen')));
    await state(eva, /^connected directly · \d+ ms · listening only/);
    await live(eva);
    assert.equal(await eva.evaluate(() => !!localStorage.getItem('waveglass.remote-key.attic')), true);
    await eva.reload();
    await state(eva, /^connected directly · \d+ ms · listening only/);
    await live(eva);
    assert.equal(await eva.isVisible('#btn-remote-share'), false);
    assert.equal(await tune(eva, 101), 'tuning this radio needs its key');
    // the band of aircraft would bring its gain: a guest who only listens moves neither it nor the dial
    const stands = async () => { const p = await (await fetch(`${radio}/api/params`)).json(); return [p.freq, p.rate, p.listen, p.lna, p.vga, p.amp]; };
    const before = await stands();
    await eva.fill('#goto', '1090');
    await eva.press('#goto', 'Enter');
    await eva.waitForTimeout(1000);
    await eva.evaluate(() => document.querySelector('button[data-band="ads-b"]').click());
    await eva.waitForTimeout(1000);
    assert.deepEqual(await stands(), before);
    assert.deepEqual(await eva.evaluate(() => (JSON.parse(localStorage.getItem('waveglass.state') || '{}').data || {}).gained || {}), {}, 'and the page keeps no gain it did not set');
  });
  await step('revoked, a guest is let go at once and the link opens nothing, and the other guest stays', async () => {
    guest('revoke', 'petr');
    const began = Date.now();
    await petr.waitForFunction(() => !/you may tune it/.test(document.getElementById('remote-state').textContent), null, { timeout: 15000 });
    console.log(`     let go after ${Date.now() - began} ms: "${await petr.textContent('#remote-state')}"`);
    const again = await visit(link);
    await again.waitForFunction(() => /key/.test(document.getElementById('remote-state').textContent), null, { timeout: 20000 });
    console.log(`     the link now says: "${await again.textContent('#remote-state')}"`);
    assert.notEqual(await again.evaluate(() => window.__sdr.src.remote), 'attic');
    await state(eva, /^connected directly/);
    assert.match(guest('list'), /eva/);
    assert.doesNotMatch(guest('list'), /petr/);
  });
  await step('no key went to the rendezvous, and no page has an error', async () => {
    const all = asked.join('\n');
    assert.ok(asked.length > 3 && !all.includes(KEY) && !all.includes(new URLSearchParams(new URL(link).hash.slice(1)).get('key')));
    assert.deepEqual(errors, []);
  });

  await browser.close();
  for (const c of children) { c.removeAllListeners('exit'); c.kill(); }
  fs.rmSync(folder, { recursive: true });
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { for (const c of children) c.kill(); console.error(e); process.exit(1); });

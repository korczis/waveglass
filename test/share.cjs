// A Flipper shared between two browsers that never meet but at the gate: two contexts of Chrome, each with
// a page of its own, the real gate (native/server, a program), and the simulated Flipper of
// test/fake-flipper.js behind the real session of src/flipper/link.js. What the guest sees and presses here is
// what a friend gets behind any network that lets HTTPS out.
//
//   node test/share.cjs [--chrome <path>] [--waveglass server/native/waveglass]
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const PROGRAM = path.resolve(flag('--waveglass', path.join(ROOT, 'server/native/waveglass')));
const FILES = ['src/flipper/wire.js', 'src/flipper/link.js', 'src/flipper/share.js', 'test/fake-flipper.js'];

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); }
}
const site = () => new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    const f = FILES.find((x) => req.url === `/${x}`);
    res.writeHead(200, { 'Content-Type': f ? 'text/javascript' : 'text/html' });
    res.end(f ? fs.readFileSync(path.join(ROOT, f)) : `<!doctype html><title>share</title>${FILES.map((x) => `<script src="/${x}"></script>`).join('')}`);
  });
  s.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }));
});
function gate(port = '0') {
  const child = spawn(PROGRAM, ['gate'], { env: { ...process.env, PORT: port, WAVEGLASS_GATE_UPLINK: '0'.repeat(64) }, stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => reject(new Error(`the gate ended (${code})`)));
    child.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:(\d+)/.exec(String(d)); if (m) resolve({ child, port: m[1], url: `http://127.0.0.1:${m[1]}` }); });
  });
}

(async () => {
  let door = await gate();
  const at = await site();
  const browser = await chromium.launch({ executablePath: CHROME });
  const errors = [];
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(at.url);
    return page;
  };
  const [owner, friend, stranger] = [await open(), await open(), await open()];
  const passed = [];
  for (const p of [owner, friend]) p.on('request', (r) => { if (r.method() === 'POST') passed.push(r.url() + r.postData()); });

  const key = await owner.evaluate(() => window.WaveglassFlipperShare.key());
  const calm = '{ nap: (ms) => new Promise((r) => setTimeout(r, ms)), pause: (n) => Math.min(100 * 2 ** n, 1000) }';
  await owner.evaluate(async ([k, base, how]) => {
    const S = window.WaveglassFlipperShare;
    window.device = window.fakeFlipper();
    await device.port.open({ baudRate: 230400 });
    window.link = await window.WaveglassFlipperLink(device.port, { onFrame: (f) => { if (window.shared) shared.frame(f); }, onGone: () => {} });
    window.shared = S.host({ key: k, post: S.gate(base), press: (name, long) => link.press(name, long), ...eval(`(${how})`) });
    shared.facts('Testing · battery 87 %');
    await link.watch();
  }, [key, door.url, calm]);
  const visit = (page, k, name) => page.evaluate(([kk, base, how, who]) => {
    const S = window.WaveglassFlipperShare;
    window.frames_ = [];
    window.visit = S.guest({ key: kk, post: S.gate(base), name: who, onFrame: (f) => frames_.push([...f]), onState: (s) => { window.state = s; }, ...eval(`(${how})`) });
  }, [k, door.url, calm, name]);
  await visit(friend, key, 'Petr');
  const presses = () => owner.evaluate(() => device.log.filter((l) => l.startsWith('key')).length);
  const lit = () => friend.evaluate(() => frames_.at(-1).indexOf(255) / 8);

  await step('a friend with the link sees the screen and what the device says of itself', async () => {
    await friend.waitForFunction(() => window.frames_.length && window.state.here, null, { timeout: 10000 });
    assert.equal(await friend.evaluate(() => state.about), 'Testing · battery 87 %');
    assert.equal(await friend.evaluate(() => frames_[0].length), 1024);
  });
  await step('a button does nothing before the owner allows it', async () => {
    await friend.evaluate(async () => { await visit.press('ok'); await visit.ask(); });
    await owner.waitForFunction(() => shared.guests().some((g) => g.asks && g.name === 'Petr'), null, { timeout: 5000 });
    assert.equal(await presses(), 0);
  });
  await step('once allowed, the button reaches the device and the new screen comes back', async () => {
    const before = await lit();
    await owner.evaluate(() => shared.allow(shared.guests()[0].id, 60000));
    await friend.waitForFunction(() => state.until > Date.now(), null, { timeout: 5000 });
    const began = Date.now();
    await friend.evaluate(() => visit.press('right'));
    await friend.waitForFunction((n) => frames_.at(-1).indexOf(255) / 8 !== n, before, { timeout: 5000 });
    console.log(`     from the button to the new screen: ${Date.now() - began} ms`);
    assert.deepEqual(await owner.evaluate(() => device.log.filter((l) => l.startsWith('key'))), ['key 2 0', 'key 2 2', 'key 2 1']);
  });
  await step('the owner takes it back at once', async () => {
    const before = await presses();
    await owner.evaluate(() => shared.stop());
    await friend.waitForFunction(() => state.until === 0, null, { timeout: 5000 });
    await friend.evaluate(() => visit.press('ok'));
    await friend.waitForTimeout(500);
    assert.equal(await presses(), before);
  });
  await step('another key finds nobody, and the gate is never shown the key, the name or the screen', async () => {
    await visit(stranger, await stranger.evaluate(() => window.WaveglassFlipperShare.key()), 'X');
    await stranger.waitForFunction(() => window.state && !state.here, null, { timeout: 5000 });
    const all = passed.join('\n');
    assert.ok(passed.length > 5 && ![key, 'Petr', 'Testing', 'press'].some((w) => all.includes(w)));
  });
  await step('a gate that starts again is found again by both, with the same link', async () => {
    const gone = new Promise((r) => { door.child.removeAllListeners('exit'); door.child.on('exit', r); });
    door.child.kill();
    await gone;
    await friend.waitForFunction(() => !state.here, null, { timeout: 10000 });
    door = await gate(door.port);
    await friend.waitForFunction(() => state.here, null, { timeout: 15000 });
    const n = await friend.evaluate(() => frames_.length);
    await owner.evaluate(() => link.press('ok'));
    await friend.waitForFunction((m) => frames_.length > m, n, { timeout: 5000 });
  });
  await step('closed by the owner, the link shows nothing any more', async () => {
    await owner.evaluate(() => shared.close());
    await friend.waitForFunction(() => !state.here, null, { timeout: 5000 });
  });
  await step('no error in any page', async () => assert.deepEqual(errors, []));

  await browser.close();
  at.close();
  door.child.removeAllListeners('exit');
  door.child.kill();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

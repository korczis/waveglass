// A device shared between two people, in the built page: the owner's browser has the modelled Flipper of
// test/fake-flipper.js on Web Serial, the friend's is a phone in Czech with nothing but the link, and between
// them stands the real gate (native/server, a program). All is done by clicks and keys, as they would.
//
//   node test/share.cjs [--chrome <path>] [--waveglass server/native/waveglass] [--dist dist] [--out test/.out]
//   WG_COVERAGE=<file>.json  also record which lines of src/*.js ran: the owner's there, the friend's in <file>-guest.json
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { pane, radios } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const PROGRAM = path.resolve(flag('--waveglass', path.join(ROOT, 'server/native/waveglass')));
const DIST = path.resolve(flag('--dist', path.join(ROOT, 'dist')));
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 5).join(' ')}`); }
}
/** The built page as Pages serves it, whose meeting place is the gate of this test. */
const site = (meet) => new Promise((resolve) => {
  const spec = JSON.stringify({ schema: 'waveglass-remote/1', rendezvous: meet, stun: [] });
  const s = http.createServer((req, res) => {
    const f = path.join(DIST, new URL(req.url, 'http://x').pathname, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(f, 'utf8').replace(/(<script id="remote-spec"[^>]*>)[^<]*/, (_, tag) => tag + spec));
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
  fs.mkdirSync(OUT, { recursive: true });
  let door = await gate();
  const at = await site(door.url);
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const errors = [];
  const passed = [];
  const open = async (who, options) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
    page.on('request', (r) => { if (r.url().startsWith(door.url)) passed.push(r.url() + r.postData()); });
    return page;
  };
  const owner = await open('owner', { viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await owner.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') });
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' };
  const friend = await open('friend', phone);
  // each side runs what the other never does
  const readings = [];
  if (process.env.WG_COVERAGE) for (const p of [owner, friend]) readings.push(await require('./browser-coverage.cjs').record(p));
  const ready = (p) => p.waitForFunction(() => window.__sdr && window.__sdr.frames > 1, null, { timeout: 20000 });
  const says = (p, id, re, timeout = 15000) => p.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source], { timeout })
    .catch(async () => { throw new Error(`${id} reads "${await p.textContent(`#${id}`)}", expected ${re}`); });
  const keys = () => owner.evaluate(() => window.__flipper.log.filter((l) => /^key \d 2/.test(l)));
  /** Which columns of the first line are dark: the model's cursor. */
  const dark = (p) => p.evaluate(() => { const c = document.getElementById('unit-screen'); const d = c.getContext('2d').getImageData(0, 0, c.width, 8).data; return Array.from({ length: c.width }, (_, x) => x).filter((x) => d[x * 4 + 3] === 255 && d[x * 4] === 0).join(); });
  const changes = (p, was) => p.waitForFunction((w) => { const c = document.getElementById('unit-screen'); const d = c.getContext('2d').getImageData(0, 0, c.width, 8).data; return Array.from({ length: c.width }, (_, x) => x).filter((x) => d[x * 4 + 3] === 255 && d[x * 4] === 0).join() !== w; }, was, { timeout: 8000 });
  const connect = async () => {
    await owner.goto(`${at.url}app/`);
    await ready(owner);
    await radios(owner);
    await owner.click('[data-add="serial"]');
    await owner.waitForSelector('#share', { timeout: 15000 });
  };
  const well = async (p, what, scope) => {
    const wide = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(wide[0] <= wide[1], `${what}: ${wide}`);
    if (!(await p.evaluate(() => !!window.axe))) await p.evaluate(AXE);
    assert.deepEqual(await p.evaluate((s) => window.axe.run(s, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then((r) => r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)), scope), [], what);
    const small = await p.$$eval(`${scope} :is(button, input)`, (l) => l.filter((e) => e.offsetParent).map((e) => [e.id, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
    assert.deepEqual(small, [], `${what}: a target too small`);
    await p.screenshot({ path: path.join(OUT, `share-${what}.png`) });
  };
  let link;
  const visit = (to) => friend.goto(`${at.url}cs/app/${new URL(to).hash}`);

  await step('the owner connects the device, makes a link and copies it', async () => {
    await connect();
    assert.equal(await owner.isVisible('#share-on'), false, 'nothing is shared by itself');
    assert.equal(passed.length, 0, 'and nobody is asked');
    await owner.click('#btn-share');
    link = await owner.inputValue('#share-link');
    assert.match(link, /^https:\/\/korczis\.github\.io\/waveglass\/app\/#shared=[\w-]{43}$/);
    await owner.click('#btn-share-copy');
    await says(owner, 'share-copied', /^link copied$/);
    assert.equal(await owner.evaluate(() => navigator.clipboard.readText()), link);
    await owner.locator('#share').scrollIntoViewIfNeeded();
    await well(owner, 'owner-link', '#share');
  });
  await step('a friend with the link has the device in their list and sees its screen, and presses nothing', async () => {
    await visit(link);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
    await changes(friend, '');
    assert.equal(await dark(friend), await dark(owner), 'the same picture');
    assert.doesNotMatch(friend.url(), /shared/, 'the key has left the address bar');
    await says(friend, 'device-name', /^Flipper Zero$/);
    await says(friend, 'device-about', /battery 87 %|baterie 87 %/);
    assert.ok(await friend.isDisabled('[data-unit-key="right"]'));
    assert.equal(await friend.isVisible('#share'), false, 'a guest does not share it further');
    assert.equal(await friend.isVisible('#unit-card'), false);
    await friend.focus('#unit-screen');
    await friend.keyboard.press('ArrowRight');
    await says(owner, 'share-who', /^Watching now: A guest$/);
    assert.deepEqual(await keys(), []);
  });
  await step('the friend asks; the owner is told in whatever pane they are, and may say no', async () => {
    await friend.fill('#in-unit-name', 'Petr');
    await friend.locator('#unit-ask').scrollIntoViewIfNeeded();
    await well(friend, 'guest-ask-390', '#unit-ask');
    await friend.click('#btn-unit-ask');
    await says(friend, 'unit-word', /^Žádost odeslána/);
    await pane(owner, 'sound');
    await owner.waitForSelector('#share-bar');
    await says(owner, 'share-said', /^Petr asks to press the buttons of Flipper Zero$/);
    assert.match(await owner.textContent('#share-risk'), /transmit, and type into this computer/);
    await well(owner, 'owner-asked', '#share-bar');
    await owner.click('#btn-share-no');
    await owner.waitForSelector('#share-bar', { state: 'hidden' });
    await says(friend, 'unit-word', /^Vidíte jeho obrazovku/);
    assert.deepEqual(await keys(), []);
  });
  await step('allowed, the friend\'s finger moves the device, and both see it', async () => {
    await friend.click('#btn-unit-ask');
    await owner.click('#btn-share-yes');
    await says(friend, 'unit-word', /^Smíte mačkat tlačítka/);
    assert.equal(await friend.isVisible('#unit-ask-form'), false, 'there is nothing to ask for now');
    assert.match(await friend.textContent('#unit-left'), /^(10:00|9:5\d)$/);
    assert.match(await owner.textContent('#share-left'), /^(10:00|9:5\d)$/);
    const was = await dark(friend);
    const began = Date.now();
    await friend.tap('[data-unit-key="right"]');
    await changes(friend, was);
    console.log(`     from the finger to the new screen: ${Date.now() - began} ms`);
    assert.deepEqual(await keys(), ['key 2 2']);
    await friend.focus('#unit-screen');
    await friend.keyboard.press('ArrowLeft');
    await owner.waitForFunction(() => window.__flipper.log.includes('key 3 2'));
    await friend.locator('#unit-device').scrollIntoViewIfNeeded();
    await well(friend, 'guest-may-390', '#unit-device');
    await well(owner, 'owner-allowed', '#share-bar');
  });
  await step('the owner stops it with one click', async () => {
    const n = (await keys()).length;
    await owner.click('#btn-share-stop');
    await owner.waitForSelector('#share-bar', { state: 'hidden' });
    await says(friend, 'unit-word', /^Vidíte jeho obrazovku/);
    assert.ok(await friend.isDisabled('[data-unit-key="ok"]'));
    assert.equal((await keys()).length, n);
  });
  await step('the friend loads the page again, and the owner too: the same link goes on', async () => {
    await friend.reload();
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
    await owner.goto(at.url); // the owner's page is gone; what the browser keeps for the site stays
    await friend.waitForFunction(() => document.getElementById('unit-screen').offsetParent === null, null, { timeout: 60000 });
    await says(friend, 'device-note', /^majitel ho teď nesdílí/);
    await connect();
    assert.equal(await owner.inputValue('#share-link'), link, 'it has no end by itself');
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 30000 });
  });
  await step('a gate that starts again is found again by both', async () => {
    const gone = new Promise((r) => { door.child.removeAllListeners('exit'); door.child.on('exit', r); });
    door.child.kill();
    await gone;
    await friend.waitForFunction(() => document.getElementById('unit-screen').offsetParent === null, null, { timeout: 15000 });
    door = await gate(door.port);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 40000 });
  });
  await step('ended by the owner, the link shows nothing any more, and the next one is another', async () => {
    await owner.click('#btn-share-end');
    await friend.waitForFunction(() => document.getElementById('unit-screen').offsetParent === null, null, { timeout: 15000 });
    await owner.click('#btn-share');
    const next = await owner.inputValue('#share-link');
    assert.notEqual(next, link);
    const late = await open('late', phone);
    await late.goto(`${at.url}app/${new URL(link).hash}`);
    await says(late, 'device-note', /^its owner does not share it now/, 25000);
    assert.equal(await late.isVisible('#unit-screen'), false);
    await visit(next);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
  });
  await step('one link carries a radio, its key and the device: each is taken, and none stays in the address', async () => {
    const both = await open('both', phone);
    const radioKey = 'r'.repeat(43);
    await both.goto(`${at.url}app/?remote=attic#${new URLSearchParams({ key: radioKey, shared: new URL(await owner.inputValue('#share-link')).hash.slice(8) })}`);
    await both.waitForSelector('#unit-screen', { state: 'visible', timeout: 25000 });
    await both.waitForFunction(() => location.hash === '' && new URLSearchParams(location.search).get('remote') === 'attic', null, { timeout: 15000 });
    await radios(both);
    assert.ok(await both.isVisible('#radio-panel [data-room]') && /attic/.test(await both.textContent('#radio-panel')), 'both stand in the list');
    assert.ok(!passed.join().includes(radioKey), 'the gate is not shown the radio\'s key');
    await both.context().close();
  });
  await step('the friend leaves it by the list, comes back, and forgets it', async () => {
    await radios(friend);
    await friend.click('#radio-panel li:has([data-room]) [data-act="disconnect"]');
    await friend.waitForSelector('#radio-panel li:has([data-room]) [data-act="forget"]');
    await friend.click('#radio-panel [data-room]');
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
    await radios(friend);
    await friend.click('#radio-panel li:has([data-room]) [data-act="disconnect"]');
    await friend.click('#radio-panel li:has([data-room]) [data-act="forget"]');
    await friend.waitForFunction(() => !document.querySelector('[data-room]'));
  });
  await step('the gate was shown no key, no name and no screen, and no page has an error', async () => {
    const all = passed.join('\n');
    assert.ok(passed.length > 10 && ![new URL(link).hash.slice(8), 'Petr', 'Testing', 'press', 'screen'].some((w) => all.includes(w)));
    assert.deepEqual(errors, []);
  });

  for (const [i, r] of readings.entries()) fs.writeFileSync(process.env.WG_COVERAGE.replace(/(\.json)?$/, i ? '-guest.json' : '.json'), JSON.stringify(await r.stop()));
  await browser.close();
  at.close();
  door.child.removeAllListeners('exit');
  door.child.kill();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

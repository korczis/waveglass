// Devices shared between two people, in the built page: the owner's browser has the modelled Flipper of
// test/fake-flipper.js on Web Serial and an invented device with a screen on USB, beside it a simulated radio waits
// (`waveglass remote`), the friend's browser is a phone in Czech with nothing but the link, and between them
// stands the real gate (native/server). First the friend's presses go to the device at once, then the owner turns
// Confirm each press on. All is done by clicks and keys, as they would. No device of this
// computer is opened (test/no-radio.cjs), and nothing here transmits.
//
//   node test/share.cjs [--chrome <path>] [--waveglass server/native/waveglass] [--dist dist] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran, on the owner's side or the friend's
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const { pane, radios, add, APART, nobodyWaits } = require('./panes.cjs');
const { awaited } = require('./own-page.cjs');
const { served } = require('./served-page.cjs');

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
const SECRET = 's'.repeat(40);
const KEY = 'the key of the owner alone';
const sha = (of) => createHash('sha256').update(of).digest('hex');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-share-'));
const LIST = { WAVEGLASS_REMOTE_GUESTS: path.join(folder, 'guests.json') };
const children = new Set();
/** A program of the owner's or of the public host, and the address it printed. */
function run(args, env, ready = /http:\/\/[\d.]+:(\d+)/) {
  const child = spawn(PROGRAM, args, { env: alone({ WAVEGLASS_ROOT: ROOT, ...env }), stdio: ['ignore', 'pipe', 'inherit'] });
  children.add(child);
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => { children.delete(child); reject(new Error(`waveglass ${args[0]} ended (${code})`)); });
    child.stdout.on('data', (d) => { const m = ready.exec(String(d)); if (m) resolve({ child, port: m[1], url: `http://127.0.0.1:${m[1]}` }); });
  });
}
const gate = (port = '0') => run(['gate'], { PORT: port, WAVEGLASS_GATE_UPLINK: sha(SECRET) });
/** An invented device with a screen and buttons, on USB: nothing in the page knows its name but this record. */
const PANEL = { schema: 'waveglass-driver/1', kind: 'device', label: 'Pocket Panel', about: 'an invented panel', tested: true, browser: [{ api: 'usb', code: 'panel', ids: [{ vendor: 0xfeed, product: 9 }] }] };
function panel() {
  const usb = { vendorId: 0xfeed, productId: 9, async forget() {} };
  let allowed = [];
  Object.defineProperty(navigator, 'usb', { value: { addEventListener() {}, getDevices: async () => allowed, requestDevice: async () => { allowed = [usb]; return usb; } } });
  window.__panel = [];
  const driver = { code: 'panel', api: 'usb', may: ['screen', 'buttons'],
    make: ({ face }) => ({ why: (e) => e.message, async open(_, { id }) {
      const own = face.put(id, { width: 128, height: 64, keys: [{ key: 'ok', label: 'Shine', on: 's', at: 5 }], press: async (key) => { window.__panel.push(key); own.draw(new Uint8Array(1024).fill(window.__panel.length)); } });
      own.draw(new Uint8Array(1024).fill(255));
      return { note: 'Pocket Panel', identity: 'panel 7', async close() { own.end(); } };
    } }) };
  let drivers;
  Object.defineProperty(window, 'WaveglassDrivers', { get: () => drivers, set(v) { v.push(driver); drivers = v; } });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let door = await gate();
  const at = await served(DIST, { remote: { schema: 'waveglass-remote/1', rendezvous: door.url, stun: [] }, drivers: { panel: PANEL } });
  const radio = await run(['bridge', '--port', '0', '--device', 'driver=sim'], {});
  const desk = await run(['rendezvous'], { WAVEGLASS_ADDR: '127.0.0.1', PORT: '0', WAVEGLASS_RADIOS: `attic:${sha(SECRET)}` });
  await run(['uplink'], { WAVEGLASS_GATE: door.url, WAVEGLASS_GATE_SECRET: SECRET, WAVEGLASS_GATE_HOME: desk.url }, /connected to/);
  await run(['remote'], { ...LIST, WAVEGLASS_REMOTE_RADIO: radio.url, WAVEGLASS_RENDEZVOUS: desk.url, WAVEGLASS_STUN: '', WAVEGLASS_REMOTE_ID: 'attic', WAVEGLASS_REMOTE_NAME: 'Attic',
    WAVEGLASS_REMOTE_SECRET: SECRET, WAVEGLASS_REMOTE_KEY: KEY, WAVEGLASS_REMOTE_LISTEN: 'key' }, /waits for callers/);
  /** The owner's command at the radio, as typed. */
  const command = (...args) => execFileSync(PROGRAM, ['guest', ...args], { encoding: 'utf8', env: alone({ ...LIST, WAVEGLASS_PAGE: `${at.url}app/`, WAVEGLASS_REMOTE_ID: 'attic' }) });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', ...APART] });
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
  await owner.addInitScript(panel);
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' };
  const friend = await open('friend', phone);
  // each side runs what the other never does
  const readings = [];
  if (process.env.WG_COVERAGE) for (const p of [owner, friend]) readings.push(await require('./browser-coverage.cjs').record(p));
  const there = () => ({ word: document.getElementById('unit-word')?.textContent, may: document.getElementById('unit-may')?.textContent, bar: document.getElementById('share-said')?.textContent, took: window.__flipper?.log.filter((l) => /^key \d 2/.test(l)).length });
  /** Waits until `is` holds in the page; a wait that ran out says what it was for and what stood there. */
  const saw = (p, what, is, timeout = 30000, arg = null) => awaited(p, what, there, p.waitForFunction(is, arg, { timeout }));
  const ready = (p) => saw(p, 'the page runs', () => window.__sdr && window.__sdr.frames > 1, 20000);
  const pressed = (n, more = '') => saw(owner, `the device took ${n} presses ${more}`, ([x, m]) => { const took = window.__flipper.log.filter((l) => /^key \d 2/.test(l)).length; return m ? took >= x : took === x; }, 30000, [n, more]);
  const says = (p, id, re, timeout = 15000) => p.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source], { timeout })
    .catch(async () => { throw new Error(`${id} reads "${await p.textContent(`#${id}`)}", expected ${re}`); });
  const keys = () => owner.evaluate(() => window.__flipper.log.filter((l) => /^key \d 2/.test(l)));
  /** Which columns of the first line are dark: the model's cursor. */
  const dark = (p) => p.evaluate(() => { const c = document.getElementById('unit-screen'); const d = c.getContext('2d').getImageData(0, 0, c.width, 8).data; return Array.from({ length: c.width }, (_, x) => x).filter((x) => d[x * 4 + 3] === 255 && d[x * 4] === 0).join(); });
  const changes = (p, was) => saw(p, `the screen shows something else than ${was || 'nothing'}`, (w) => { const c = document.getElementById('unit-screen'); const d = c.getContext('2d').getImageData(0, 0, c.width, 8).data; return Array.from({ length: c.width }, (_, x) => x).filter((x) => d[x * 4 + 3] === 255 && d[x * 4] === 0).join() !== w; }, 8000, was);
  const connect = async () => {
    await owner.goto(`${at.url}app/`);
    await ready(owner);
    await add(owner, 'flipper');
    await owner.waitForSelector('#share', { state: 'visible', timeout: 15000 });
  };
  const well = async (p, what, scope) => {
    const wide = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(wide[0] <= wide[1], `${what}: ${wide}`);
    if (!(await p.evaluate(() => !!window.axe))) await p.evaluate(AXE);
    assert.deepEqual(await p.evaluate((s) => window.axe.run(s, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then((r) => r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)), scope), [], what);
    const small = await p.$$eval(`${scope} :is(button, input)`, (l) => l.filter((e) => e.offsetParent).map((e) => [e.id, Math.round(((e.type === 'checkbox' && e.closest('label')) || e).getBoundingClientRect().height)]).filter(([, h]) => h < 44));
    assert.deepEqual(small, [], `${what}: a target too small`);
    await p.screenshot({ path: path.join(OUT, `share-${what}.png`) });
  };
  let link;
  /** The link the owner can copy, once it is the one that is stored: a click on Make a link comes back before that, and the
   *  field, hidden meanwhile, still has the last one. */
  const linkOf = async (p) => {
    await saw(p, 'the link that is stored is shown', () => { const [field, kept] = [document.getElementById('share-link'), JSON.parse(localStorage.getItem('waveglass.share'))]; return field.offsetParent !== null && !!kept && new URLSearchParams(new URL(field.value).hash.slice(1)).get('shared') === kept.key; });
    return p.inputValue('#share-link');
  };
  const pickOwn = async (name) => { await radios(owner); await owner.click(`#radio-panel button:has-text("${name}")`); await says(owner, 'device-name', new RegExp(`^${name}$`)); };
  const here = (to, lang = '') => `${at.url}${lang}app/${new URL(to).search}${new URL(to).hash}`;
  const visit = (to) => friend.goto(here(to, 'cs/'));
  const away = (p) => saw(p, 'the screen is gone', () => document.getElementById('unit-screen').offsetParent === null, 60000);
  /** One of the devices a guest has by the link, by its name. */
  const pick = async (p, name) => { await radios(p); await p.click(`#radio-panel [data-room]:has-text("${name}")`); await says(p, 'device-name', new RegExp(`^${name}$`)); };

  await step('the owner connects the device, makes a link and copies it', async () => {
    await connect();
    assert.equal(await owner.isVisible('#share-on'), false, 'nothing is shared by itself');
    assert.ok(!passed.some((x) => x.includes('/rooms/')), 'and no room is opened');
    await owner.click('#btn-share');
    link = await linkOf(owner);
    assert.match(link, /^https:\/\/korczis\.github\.io\/waveglass\/app\/#shared=[\w-]{43}$/);
    await owner.press('#share-link', 'End');
    assert.equal(await owner.inputValue('#share-link'), link, 'it is there to be copied by hand too');
    await owner.click('#btn-share-copy');
    await says(owner, 'share-copied', /^link copied$/);
    assert.equal(await owner.evaluate(() => navigator.clipboard.readText()), link);
    await owner.locator('#share').scrollIntoViewIfNeeded();
    await well(owner, 'owner-link', '#share');
  });
  await step('a friend with the link has the device in their list and sees its screen', async () => {
    await visit(link);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
    await changes(friend, '');
    assert.equal(await dark(friend), await dark(owner), 'the same picture');
    assert.doesNotMatch(friend.url(), /shared/, 'the key has left the address bar');
    await says(friend, 'device-name', /^Flipper Zero$/);
    await says(friend, 'device-about', /battery 87 %|baterie 87 %/);
    await says(friend, 'unit-word', /^Stiskněte tlačítko/);
    assert.equal(await friend.isVisible('#share'), false, 'a guest does not share it further');
    assert.equal(await friend.isVisible('#unit-card'), false);
    await says(owner, 'share-who', /^At least these watch now: A guest \(\S{4}-\S{4}\)$/);
    assert.deepEqual(await keys(), []);
  });
  /** The owner's own choice, in the pane where the link is. */
  const confirms = async (on) => { await pane(owner, 'radio'); await owner.setChecked('#share-confirm', on); };
  const downs = () => owner.evaluate(() => { const of = (type) => window.__flipper.log.filter((l) => new RegExp(`^key \\d ${type}$`).test(l)).length; return [of(0), of(1)]; });
  await step('a press of the friend goes to the device at once, and the owner reads who pressed what', async () => {
    await friend.fill('#in-unit-name', 'Petr');
    await friend.press('#in-unit-name', 'Tab');
    assert.equal(await owner.isChecked('#share-confirm'), false);
    await says(owner, 'share-from', /^A press goes to the device at once\. It is so until you choose\.$/);
    await says(owner, 'share-reach', /^Whoever has this link can press everything on the Flipper\. That includes sending on the air and typing into the computer it hangs on\.$/);
    assert.ok(await owner.isVisible('#share-reach'));
    await says(friend, 'unit-may', /^Tlačítko, které tu stisknete, se na zařízení stiskne hned\.$/);
    await pane(owner, 'sound');
    const was = await dark(friend);
    await friend.tap('[data-unit-key="right"]');
    await owner.waitForSelector('#share-live');
    await says(owner, 'share-live-said', /^Petr \(\S{4}-\S{4}\) pressed Right on Flipper Zero$/);
    assert.ok((await owner.textContent('#share-live-said')).includes(await friend.textContent('#unit-sign')), 'both see one sign');
    await changes(friend, was);
    await says(friend, 'unit-word', /bylo stisknuto\.$/);
    assert.deepEqual([await keys(), await owner.isVisible('#share-bar')], [['key 2 2'], false]);
    for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight']) { await friend.focus('#unit-screen'); await friend.keyboard.press(key); }
    await pressed(4);
    assert.deepEqual(await keys(), ['key 2 2', 'key 3 2', 'key 0 2', 'key 2 2'], 'in their order');
    const list = await owner.$$eval('#share-live-list li', (all) => all.map((li) => li.textContent));
    assert.deepEqual(list.map((x) => /pressed (\w+) on/.exec(x)[1]), ['Right', 'Up', 'Left', 'Right'], 'each press has its line, the last one first');
    await well(owner, 'owner-live', '#share-live');
    await well(friend, 'guest-direct-390', '#unit-ask');
  });
  await step('the owner stops the presses with one control, and lets them go on', async () => {
    const n = (await keys()).length;
    await owner.dblclick('#btn-share-live-stop'); // the second click of a hurried hand lets nobody press again
    await says(owner, 'share-live-said', /^Guests cannot press anything now\./);
    assert.ok(await owner.isDisabled('#btn-share-live-stop'));
    await saw(friend, 'the friend can press nothing', () => document.querySelector('[data-unit-key="ok"]').disabled);
    await says(friend, 'unit-may', /^Vlastník teď nikomu nedovoluje nic stisknout\.$/);
    await friend.focus('#unit-screen');
    await friend.keyboard.press('ArrowRight');
    await friend.waitForTimeout(500);
    assert.equal((await keys()).length, n);
    await pane(owner, 'radio');
    await owner.click('#btn-share-resume:enabled'); // a control of its own, where the link is
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    await friend.tap('[data-unit-key="right"]');
    await pressed(n + 1);
    // where the link is they are stopped as well
    await owner.click('#btn-share-stop');
    assert.ok(await owner.isDisabled('#btn-share-stop'));
    await saw(friend, 'the friend can press nothing', () => document.querySelector('[data-unit-key="ok"]').disabled);
    await owner.click('#btn-share-resume:enabled');
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    // what stands over the panes is put away until the next press
    await owner.click('#btn-share-live-hide');
    await owner.waitForSelector('#share-live', { state: 'hidden' });
    await friend.tap('[data-unit-key="right"]');
    await owner.waitForSelector('#share-live', { state: 'visible' });
    await pressed(n + 2);
  });
  await step('presses too fast or kept back are not made, and the friend reads why', async () => {
    let n = (await keys()).length;
    await friend.evaluate(() => { for (let i = 0; i < 40; i++) document.querySelector('[data-unit-key="right"]').click(); });
    await says(friend, 'unit-word', /^To bylo moc rychle/);
    await pressed(n + 4); // as many as may be on their way, however slow that is
    await friend.waitForTimeout(1500);
    const made = (await keys()).length - n;
    assert.equal(made, 4, `${made} of 40 were pressed`);
    n += made;
    // the way there holds what the friend says for longer than a press is good for
    const slow = `${door.url}/rooms/**`;
    let kept = 0;
    await friend.route(slow, async (r) => { if (JSON.parse(r.request().postData()).say.length) { kept += 1; await new Promise((go) => { setTimeout(go, 6000); }); kept -= 1; } await r.continue().catch(() => {}); });
    await friend.tap('[data-unit-key="right"]');
    await says(friend, 'unit-word', /přišlo pozdě/, 45000);
    await friend.unroute(slow);
    for (let i = 0; i < 100 && kept; i++) await friend.waitForTimeout(200); // a greeting may still be on its way, and the next press waits behind it
    assert.equal(kept, 0);
    assert.equal((await keys()).length, n);
    await friend.waitForTimeout(500);
    await friend.tap('[data-unit-key="right"]');
    await pressed(n + 1);
  });
  /** What passes between the friend's page and the gate goes through here until `end()`. `wish` has the request that carries a
   *  press or a wish, and no other: what is sealed looks alike, so the page says which it is, and it sends one after another.
   *  From `shut()` to `open()` the page hears nothing of what the gate answers, and while it is `broken` it does not reach it. */
  const between = async () => {
    const all = `${door.url}/rooms/**`;
    await friend.evaluate(() => {
      const was = JSON.stringify;
      JSON.stringify = (x, ...more) => { if (x && typeof x.do === 'string') window.__says = x.do; return was(x, ...more); };
      window.__plain = () => { JSON.stringify = was; };
    });
    let is;
    const heard = new Promise((r) => { is = r; });
    const at = { wish: null, ears: null, broken: false, open() {},
      shut() { at.ears = new Promise((r) => { at.open = r; }); },
      async end() { at.open(); await friend.unroute(all); await friend.evaluate(() => window.__plain()); } };
    await friend.route(all, async (r) => {
      const { hold, say } = JSON.parse(r.request().postData());
      try {
        if (hold) {
          is();
          if (at.broken) throw new Error('broken');
          const response = await r.fetch({ timeout: 40000 });
          await at.ears;
          if (at.broken) throw new Error('broken');
          await r.fulfill({ response });
        } else if (say.length && at.wish && await friend.evaluate(() => window.__says) === 'wish') await at.wish(r); else await r.continue();
      } catch (_) { await r.abort().catch(() => {}); } // the page gave that one up
    });
    await heard; // from here on nothing is heard past this
    return at;
  };
  await step('a press the gate did not take is said not to have been made, and is said to be made once that is known after all', async () => {
    const n = (await keys()).length;
    const way = await between();
    // the gate has it, and only its answer is lost; what the owner's page says of it is heard later
    way.wish = async (r) => { way.shut(); await r.fetch(); await r.abort(); };
    await friend.waitForSelector('[data-unit-key="right"]:enabled');
    await friend.tap('[data-unit-key="right"]');
    await says(friend, 'unit-word', /^Tlačítko Vpravo nedošlo na místo setkání, takže se nestisklo\./);
    await pressed(n + 1);
    way.open();
    await says(friend, 'unit-word', /^Tlačítko Vpravo bylo stisknuto\.$/); // and no word more: what was said before is taken back
    // this one goes nowhere, and the next one is not taken for one after a lost one
    way.wish = (r) => r.abort();
    await friend.tap('[data-unit-key="right"]');
    await says(friend, 'unit-word', /^Tlačítko Vpravo nedošlo na místo setkání, takže se nestisklo\./);
    way.wish = null;
    await friend.tap('[data-unit-key="left"]');
    await pressed(n + 2);
    assert.deepEqual((await keys()).slice(n), ['key 2 2', 'key 3 2']);
    await way.end();
  });
  await step('a press is made and the friend loses the gate before they hear of it: they read it when they are back', async () => {
    const n = (await keys()).length;
    const way = await between();
    await friend.waitForSelector('[data-unit-key="right"]:enabled');
    way.wish = async (r) => { way.shut(); await r.continue(); }; // not before: the page may ask for a new word first
    await friend.tap('[data-unit-key="right"]');
    await pressed(n + 1);
    way.wish = null;
    way.broken = true;
    way.open();
    await away(friend);
    way.broken = false;
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 40000 });
    await says(friend, 'unit-word', /^Tlačítko Vpravo bylo stisknuto\.$/);
    await way.end();
  });
  await step('a guest who is lost in the middle of a press leaves no button down', async () => {
    const n = (await keys()).length;
    const lost = await open('lost', phone);
    await lost.goto(here(link));
    await lost.waitForSelector('[data-unit-key="ok"]:enabled', { timeout: 20000 });
    await lost.evaluate(() => { for (let i = 0; i < 3; i++) document.querySelector('[data-unit-key="right"]').click(); });
    await pressed(n + 1, 'or more');
    await lost.context().close();
    await owner.waitForTimeout(1000);
    const [down, up] = await downs();
    assert.ok(down === up && down > 0, `${down} went down and ${up} up`);
  });
  await step('a button that may still be down is told in whatever pane the owner is, until they dismiss it', async () => {
    const n = (await keys()).length;
    await pane(owner, 'sound');
    await owner.evaluate(() => window.__flipper.set({ keysTaken: 2 })); // the down and the press, and no up
    await friend.waitForSelector('[data-unit-key="right"]:enabled');
    await friend.tap('[data-unit-key="right"]');
    await owner.waitForSelector('#unit-held', { state: 'visible' });
    await says(owner, 'unit-held-said', /^Right on Flipper Zero may still be down: .+ press the same button on the Flipper itself$/);
    await owner.evaluate(() => window.__flipper.set({ keysTaken: null }));
    await friend.waitForTimeout(500);
    await friend.tap('[data-unit-key="right"]');
    await pressed(n + 2);
    assert.ok(await owner.isVisible('#unit-held'), 'a good press since is no news against that');
    await well(owner, 'owner-held', '#unit-held');
    await owner.click('#btn-unit-held');
    await owner.waitForSelector('#unit-held', { state: 'hidden' });
  });
  await step('the program that serves the page says what a press does until its owner chooses', async () => {
    const program = await run(['web', '--port', '0', '--bridges', radio.url, '--page', path.join(DIST, 'app/index.html'), '--guest-presses', 'confirm'], {});
    const set = await open('set', {});
    await nobodyWaits(set.context());
    await set.goto(program.url);
    await says(set, 'share-from', /^Each press waits for you\. The program that serves this page is set so\.$/);
    assert.equal(await set.isChecked('#share-confirm'), true);
    await set.context().close();
    program.child.removeAllListeners('exit');
    program.child.kill();
    children.delete(program.child);
  });
  /** The page of the owner stores nothing of the sharing, nor takes it out, until the function given back is called. */
  const full = async (p = owner) => {
    await p.evaluate(() => {
      const { setItem, removeItem } = Storage.prototype;
      const but = (was) => function changes(key, ...more) { if (/^waveglass\.(share|presses)$/.test(key)) throw new DOMException('full', 'QuotaExceededError'); return was.call(this, key, ...more); };
      Object.assign(Storage.prototype, { setItem: but(setItem), removeItem: but(removeItem) });
      window.__room = () => { Object.assign(Storage.prototype, { setItem, removeItem }); };
    });
    return () => p.evaluate(() => window.__room());
  };
  await step('that each press waits holds in the page also when the browser cannot store it; that none does holds once it is stored', async () => {
    await pane(owner, 'radio');
    const room = await full();
    await owner.click('#share-confirm');
    await says(owner, 'share-copied', /^Each press waits for you for as long as this page is open\. This browser did not store it, so after that it is as it was before\.$/);
    await says(owner, 'share-from', /^Each press waits for you\. It is so for as long as this page is open\.$/);
    assert.equal(await owner.isChecked('#share-confirm'), true);
    await says(friend, 'unit-may', /je přání/);
    await owner.click('#share-confirm');
    await says(owner, 'share-copied', /^This browser did not store the change, so nothing has changed\.$/);
    assert.deepEqual([await owner.isChecked('#share-confirm'), await owner.evaluate(() => localStorage.getItem('waveglass.presses'))], [true, null], 'the box shows what holds');
    await room();
    await owner.click('#share-confirm');
    await says(owner, 'share-from', /^A press goes to the device at once\. You chose that in this browser\.$/);
    assert.equal(await owner.isChecked('#share-confirm'), false);
    await says(friend, 'unit-may', /^Tlačítko, které tu stisknete, se na zařízení stiskne hned\.$/);
  });
  await step('a Stop or a revoke that the browser does not store holds in the page, until it is lifted there', async () => {
    const n = (await keys()).length;
    const stopped = () => saw(friend, 'the friend can press nothing', () => document.querySelector('[data-unit-key="ok"]').disabled);
    for (const [button, where, said] of [['#btn-share-stop', 'share-live-said', /^Guests cannot press anything for as long as this page is open\. This browser did not store it/], ['#btn-share-revoke', 'share-revoked', /^Nobody can press anything here for as long as this page is open\. The link itself is still good/]]) {
      const room = await full();
      await owner.click(button);
      await says(owner, where, said);
      await stopped();
      await room();
      await owner.click('#btn-share-resume:enabled');
      await friend.waitForSelector('[data-unit-key="right"]:enabled');
    }
    assert.equal(await linkOf(owner), link, 'the link is still good');
    await friend.waitForTimeout(2500); // the last word of the owner's page is old by now: the friend's asks for a new one, and the press goes with it
    await friend.tap('[data-unit-key="right"]');
    await pressed(n + 1);
  });
  await step('Confirm each press is turned on while the friend is here, and the page keeps it', async () => {
    await confirms(true);
    await says(owner, 'share-from', /^Each press waits for you\. You chose that in this browser\.$/);
    await owner.locator('#share').scrollIntoViewIfNeeded();
    await well(owner, 'owner-confirm', '#share');
    await says(friend, 'unit-may', /je přání/);
    await owner.evaluate(() => { window.__flipper.log.length = 0; }); // what follows counts from here
  });
  /** The bar shows this wish, and has shown it for the second it takes before it can be confirmed. */
  const wished = async (re) => { await owner.waitForSelector('#share-bar'); await says(owner, 'share-said', re); await owner.waitForSelector('#btn-share-press:enabled'); };
  const gone = () => owner.waitForSelector('#share-bar', { state: 'hidden' });
  await step('a button of the friend is a wish: the owner sees it in whatever pane they are, and may drop it', async () => {
    await friend.fill('#in-unit-name', 'Petr');
    await friend.press('#in-unit-name', 'Tab');
    await friend.locator('#unit-ask').scrollIntoViewIfNeeded();
    await well(friend, 'guest-390', '#unit-ask');
    await pane(owner, 'sound');
    await friend.tap('[data-unit-key="right"]');
    await says(friend, 'unit-word', /^Přejete si .+\. Vlastník to vidí a rozhodne/);
    assert.ok(await friend.isDisabled('[data-unit-key="ok"]'), 'one wish at a time');
    await owner.waitForSelector('#share-bar');
    await says(owner, 'share-said', /^Petr \(\S{4}-\S{4}\) wishes the button Right on Flipper Zero$/);
    assert.ok((await owner.textContent('#share-said')).includes(await friend.textContent('#unit-sign')), 'both see one sign');
    assert.match(await owner.textContent('#share-left'), /^(1:00|0:\d\d)$/);
    assert.match(await owner.textContent('#share-bar'), /can transmit, or type into this computer/);
    assert.ok(await owner.$eval('#share-screen', (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((x) => x)), 'the live picture stands beside it');
    await wished(/Right/);
    await well(owner, 'owner-wish', '#share-bar');
    assert.deepEqual(await keys(), [], 'nothing by itself');
    await owner.click('#btn-share-drop');
    await gone();
    await says(friend, 'unit-word', /^Vlastník nestiskl/);
    assert.deepEqual(await keys(), []);
  });
  await step('a wish the gate did not take is over at once: the friend reads so, and the next one reaches the owner', async () => {
    const way = await between();
    way.wish = (r) => r.abort();
    await friend.waitForSelector('[data-unit-key="right"]:enabled');
    await friend.tap('[data-unit-key="right"]');
    await says(friend, 'unit-word', /^Tlačítko Vpravo nedošlo na místo setkání, takže se nestisklo\.$/);
    way.wish = null;
    await friend.waitForSelector('[data-unit-key="left"]:enabled');
    await friend.tap('[data-unit-key="left"]');
    await wished(/ wishes the button Left on Flipper Zero$/); // the first and only one that waits
    assert.equal(await owner.textContent('#share-more'), '');
    await owner.click('#btn-share-drop');
    await gone();
    await says(friend, 'unit-word', /^Vlastník nestiskl/);
    assert.deepEqual(await keys(), []);
    await way.end();
  });
  await step('confirmed, a wish is pressed once, and both see what it did', async () => {
    const was = await dark(friend);
    await friend.tap('[data-unit-key="right"]');
    await wished(/Right on Flipper Zero$/);
    const began = Date.now();
    await owner.click('#btn-share-press');
    await gone();
    await changes(friend, was);
    console.log(`     from the owner's click to the friend's new screen: ${Date.now() - began} ms`);
    assert.deepEqual(await keys(), ['key 2 2'], 'one word, one press');
    await says(friend, 'unit-word', /^Vlastník stiskl/);
    await friend.focus('#unit-screen');
    await friend.keyboard.press('ArrowLeft');
    await wished(/the button Left on/);
    assert.equal((await keys()).length, 1);
    await owner.click('#btn-share-press');
    await saw(owner, 'Left was pressed on the device', () => window.__flipper.log.includes('key 3 2'));
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    await friend.locator('#unit-device').scrollIntoViewIfNeeded();
    await well(friend, 'guest-device-390', '#unit-device');
  });
  await step('a picture that changed under a wish has to be looked at before the wish can be confirmed', async () => {
    await friend.tap('[data-unit-key="right"]');
    await wished(/Right/);
    const n = (await keys()).length;
    // the owner works the device themselves: the keyboard is theirs in any pane where its screen has the focus
    await pane(owner, 'radio');
    await owner.click('[data-unit-key="right"]');
    await says(owner, 'share-moved', /^The screen has changed since the wish was made/);
    assert.ok(await owner.isDisabled('#btn-share-press'));
    assert.equal((await keys()).length, n + 1, 'the owner\'s own press alone');
    await well(owner, 'owner-changed', '#share-bar');
    await owner.click('#btn-share-looked');
    await owner.waitForSelector('#btn-share-press:enabled');
    assert.equal(await owner.isVisible('#btn-share-looked'), false);
    await owner.click('#btn-share-press');
    await gone();
    await pressed(n + 2);
  });
  await step('a wish that nobody answers for a minute is over and cannot be confirmed any more', async () => {
    const n = (await keys()).length;
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    await friend.tap('[data-unit-key="ok"]');
    await wished(/the button OK on/);
    await owner.waitForSelector('#share-bar', { state: 'hidden', timeout: 65000 });
    await says(friend, 'unit-word', /^Do minuty nikdo neodpověděl/, 10000);
    assert.equal((await keys()).length, n);
  });
  await step('whether a press is confirmed changes while a friend is here, and a wish that waits is not pressed by that', async () => {
    const n = (await keys()).length;
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    await friend.tap('[data-unit-key="ok"]');
    await wished(/the button OK on/);
    await confirms(false);
    await gone();
    await says(friend, 'unit-word', /^Vlastník nestiskl/);
    await owner.waitForTimeout(1000);
    assert.equal((await keys()).length, n);
    await friend.tap('[data-unit-key="right"]');
    await pressed(n + 1);
    await confirms(true);
    await says(friend, 'unit-may', /je přání/);
  });
  await step('Full screen shows the friend the device\'s screen alone', async () => {
    await friend.click('#unit-large');
    await saw(friend, 'the screen is alone', () => document.fullscreenElement && document.fullscreenElement.id === 'unit-stage');
    await friend.evaluate(() => document.exitFullscreen());
  });
  await step('while the owner listens with the device, the friend reads that it waits', async () => {
    await pane(owner, 'radio');
    await owner.click('#btn-unit-listen');
    await says(friend, 'unit-word', /^Vlastník ho teď používá k něčemu jinému/);
    await owner.click('#btn-unit-listen');
    await says(friend, 'unit-word', /^(?!Vlastník ho teď)./);
  });
  await step('a wish made as the owner began to listen with the device is dropped, and its friend reads that', async () => {
    const n = (await keys()).length;
    const way = await between();
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    way.shut(); // the friend does not know yet
    await owner.click('#btn-unit-listen');
    await owner.waitForSelector('#unit-device', { state: 'hidden' });
    // what they say from here on comes with another name: the owner's page has the wish when it shows it
    await friend.evaluate(() => { const name = document.getElementById('in-unit-name'); name.value = 'Eva'; name.dispatchEvent(new Event('change')); document.querySelector('[data-unit-key="ok"]').click(); });
    await says(friend, 'unit-word', /^Přejete si OK\. Vlastník to vidí a rozhodne/);
    await says(owner, 'share-who', /^At least these watch now: Eva \(\S{4}-\S{4}\)$/);
    assert.equal(await owner.isVisible('#share-bar'), false, 'the owner is not asked about a device that takes none');
    way.open();
    await says(friend, 'unit-word', /^Vlastník ho teď používá k něčemu jinému/);
    await owner.click('#btn-unit-listen');
    await says(friend, 'unit-word', /^Vlastník nestiskl OK\.$/);
    assert.equal((await keys()).length, n);
    await friend.fill('#in-unit-name', 'Petr');
    await friend.press('#in-unit-name', 'Tab');
    await way.end();
  });
  await step('a second tab of the owner waits for the first, says so, and takes over', async () => {
    const tab = await owner.context().newPage();
    tab.on('pageerror', (e) => errors.push(`second tab: ${e.message}`));
    await tab.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') });
    const reading = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(tab) : null; // only this one waits its turn
    await tab.goto(`${at.url}app/`);
    await ready(tab);
    await add(tab, 'flipper');
    await says(tab, 'share-who', /^Another tab of this browser answers for this link now/);
    // a Stop that this one cannot store holds nothing here: the one that answers has heard of it, and stores it
    const room = await full(tab);
    await tab.click('#btn-share-stop');
    await says(tab, 'share-copied', /^This browser did not store the change\. The tab that answers your guests may hold to it/);
    await saw(owner, 'the other tab stores it', () => JSON.parse(localStorage.getItem('waveglass.share')).stopped === true);
    await room();
    await pane(owner, 'radio');
    await owner.click('#btn-share-resume:enabled');
    await saw(tab, 'it is lifted here too', () => JSON.parse(localStorage.getItem('waveglass.share')).stopped === false && document.getElementById('btn-share-resume').classList.contains('hidden'));
    await owner.goto(at.url);
    await says(tab, 'share-who', /^At least these watch now: Petr \(\S{4}-\S{4}\)$/, 40000);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 40000 });
    if (reading) { const ran = await reading.stop(); readings.push({ stop: async () => ran }); }
    await tab.close();
    await away(friend);
    await connect();
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 40000 });
  });
  await step('another Flipper on the same port is not what the link opens', async () => {
    await owner.evaluate(() => sessionStorage.setItem('flipper-uid', '01FA4E0000000002'));
    await connect();
    await away(friend);
    assert.equal(await owner.isVisible('#share-on'), false);
    await owner.waitForTimeout(1500);
    await says(friend, 'device-note', /^vlastník ho teď nesdílí/);
    await radios(owner);
    await says(owner, 'share-standing-opens', /^It opens: Flipper Zero \(not here now\)$/);
    await well(owner, 'owner-standing', '#share-standing');
    await owner.evaluate(() => sessionStorage.removeItem('flipper-uid'));
    await connect();
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 40000 });
    assert.equal(await linkOf(owner), link);
  });
  await step('the friend loads the page again, and the owner too: the same link goes on', async () => {
    await friend.reload();
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
    await owner.goto(at.url); // the owner's page is gone; what the browser keeps for the site stays
    await away(friend);
    await says(friend, 'device-note', /^vlastník ho teď nesdílí/);
    await connect();
    assert.equal(await linkOf(owner), link, 'it has no end by itself');
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 30000 });
  });
  await step('a gate that starts again is found again by both', async () => {
    const gone = new Promise((r) => { door.child.removeAllListeners('exit'); door.child.on('exit', r); });
    door.child.kill();
    await gone;
    await away(friend);
    door = await gate(door.port);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 40000 });
  });
  await step('a second device comes into the same link: a wish names the one it is for', async () => {
    await add(owner, 'panel');
    await says(owner, 'device-name', /^Pocket Panel$/);
    assert.equal(await owner.isVisible('#share-on'), false, 'it is not shared by itself');
    assert.equal(await owner.textContent('#btn-share'), 'Add it to your link');
    await owner.click('#btn-share');
    assert.equal(await linkOf(owner), link, 'the link sent before is good for it');
    await says(owner, 'share-opens', /^It opens: Flipper Zero, Pocket Panel$/);
    await pick(friend, 'Pocket Panel');
    await friend.waitForSelector('#unit-screen', { state: 'visible' });
    assert.deepEqual(await friend.$$eval('[data-unit-key]', (all) => all.map((b) => b.textContent)), ['Shine'], 'it has the buttons of that device');
    await friend.tap('[data-unit-key="ok"]');
    await wished(/^Petr \(\S{9}\) wishes the button Shine on Pocket Panel$/);
    assert.equal(await owner.evaluate(() => window.__panel.length), 0);
    await owner.click('#btn-share-press');
    await saw(owner, 'the panel took OK', () => window.__panel.join() === 'ok');
    await friend.waitForSelector('[data-unit-key="ok"]:enabled');
    const n = (await keys()).length;
    await friend.tap('[data-unit-key="ok"]');
    await wished(/on Pocket Panel$/);
    await pick(friend, 'Flipper Zero');
    await says(friend, 'unit-word', /^Jedno přání naráz/);
    assert.ok(await friend.isDisabled('[data-unit-key="ok"]'));
    await friend.focus('#unit-screen');
    await friend.keyboard.press('ArrowRight');
    await friend.waitForTimeout(500);
    assert.deepEqual([(await keys()).length, await owner.evaluate(() => window.__panel.length)], [n, 1]);
    await owner.click('#btn-share-end');
    await gone(); // the wish goes with the device
    await saw(friend, 'the list says that it is not shared', () => /nesdílí/.test(document.getElementById('radio-panel').textContent));
    assert.ok(await friend.isVisible('#unit-screen'), 'the other device stays');
  });
  let radioLink;
  let whole;
  await step('one link opens a radio too, by a guest\'s key, and refuses the main one', async () => {
    await pickOwn('Flipper Zero');
    await owner.click('#share summary');
    const give = async (text, re) => { await owner.fill('#in-share-radio', text); await owner.click('#btn-share-radio'); await says(owner, 'share-radio-state', re, 25000); };
    await give('attic', /^that is no link to a radio with a key/);
    await give(`${at.url}app/?remote=attic#${new URLSearchParams({ key: KEY })}`, /^that is the radio's main key: it never goes into a link/);
    await give(`${at.url}app/?remote=attic#key=${'x'.repeat(43)}`, /^the radio could not be asked: /);
    assert.equal(await owner.inputValue('#share-link'), link, 'none of them came into it');
    radioLink = /http:\S+/.exec(command('add', 'petr'))[0];
    await give(radioLink, /^the link opens the radio attic too: send it again$/);
    whole = await owner.inputValue('#share-link');
    assert.ok(whole.includes('?remote=attic#') && !whole.includes(new URLSearchParams({ key: KEY }).toString()));
    await owner.locator('#share').scrollIntoViewIfNeeded();
    await well(owner, 'owner-radio', '#share');
  });
  await step('the friend opens it and has the radio and the device in one list; no key stays in the address', async () => {
    const both = await open('both', phone);
    await both.goto(here(whole));
    await both.waitForSelector('#unit-screen', { state: 'visible', timeout: 25000 });
    await saw(both, 'the radio of the link is heard', () => window.__sdr.src.remote === 'attic' && window.__sdr.last && window.__sdr.last.schema === 'frame/1', 25000);
    assert.deepEqual(await both.evaluate(() => [location.hash, new URLSearchParams(location.search).get('remote')]), ['', 'attic']);
    await says(both, 'remote-state', /you may tune it$/);
    assert.equal(await both.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 99.1, listen_mhz: 99.1, mode: 'wfm' }).then(() => 'tuned', (e) => e.message)), 'tuned');
    await radios(both);
    assert.ok(await both.isVisible('#radio-panel [data-room]') && /Attic/.test(await both.textContent('#radio-panel')), 'both stand in the list');
    await both.screenshot({ path: path.join(OUT, 'share-guest-both.png') });
    await both.reload();
    await both.waitForSelector('#unit-screen', { state: 'visible', timeout: 25000 });
    await saw(both, 'the radio of the link is heard', () => window.__sdr.src.remote === 'attic', 25000);
    await both.context().close();
  });
  await step('a key cut short says so, and a made-up one finds nobody', async () => {
    const other = await open('other', phone);
    await other.addInitScript(() => { delete window.BroadcastChannel; }); // an older browser: the page works without it
    await other.goto(`${at.url}app/#shared=${new URL(link).hash.slice(8, -1)}`);
    await ready(other);
    await says(other, 'local-state', /^that link is not whole/);
    assert.equal(await other.isVisible('#unit-screen'), false);
    await other.goto('about:blank');
    await other.goto(`${at.url}app/#shared=${'A'.repeat(43)}`);
    await says(other, 'device-note', /^its owner does not share it now/, 25000);
    assert.equal(await other.isVisible('#unit-screen'), false);
    await other.context().close();
  });
  /** A page whose simulated radio does not come before `comes()`; `before` runs ahead of its scripts. */
  const waiting = async (who, before = () => {}) => {
    const page = await open(who, phone);
    let comes;
    const held = new Promise((done) => { comes = done; });
    await page.addInitScript(before);
    await page.route('**/profile.wasm', async (r) => { await held; await r.continue().catch(() => {}); });
    return { page, comes };
  };
  const simulates = (p) => saw(p, 'the simulated radio plays', () => window.__sdr.src?.simulated && !window.__sdr.src.unloaded && window.__sdr.last?.simulated);
  const rows = (p) => p.$$eval('[data-room] [data-word]', (all) => all.map((e) => e.textContent));
  await step('a friend whose own radio is away has the simulated one as it comes, though the device of the link is still waited for', async () => {
    const { page, comes } = await waiting('early', () => {
      localStorage.setItem('waveglass.state', JSON.stringify({ v: 1, data: { radio: 'at:http://127.0.0.1:9', radios: [{ url: 'http://127.0.0.1:9', name: 'Cellar' }] } }));
      // a guest's page gives the owner up by a clock of its own (HERE_MS of src/gear/room.js): here it goes on waiting
      const every = window.setInterval;
      window.setInterval = (f, ms, ...more) => (ms === 15000 ? 0 : every(f, ms, ...more));
    });
    await page.goto(`${at.url}app/#shared=${'B'.repeat(43)}`); // whose owner is not there
    await saw(page, 'no radio is there, and the device is waited for', () => window.__sdr?.src?.unloaded && document.querySelector('[data-address] [data-word]')?.textContent === 'stopped' && document.querySelector('[data-room] [data-word]')?.textContent === 'reconnecting');
    comes();
    await simulates(page);
    assert.deepEqual(await rows(page), ['reconnecting']);
    await page.context().close();
  });
  await step('a friend\'s link pasted into a page that still waits for its radio opens the device, and once', async () => {
    const { page, comes } = await waiting('paste');
    await page.goto(`${at.url}app/`);
    await says(page, 'tune-error', /^The simulated radio of this page is still loading\.$/);
    await page.evaluate((hash) => { location.hash = hash; }, new URL(link).hash);
    await page.waitForSelector('#unit-screen', { state: 'visible', timeout: 25000 });
    assert.deepEqual([await page.evaluate(() => [!!window.__sdr.src, location.hash]), await rows(page)], [[false, ''], ['connected']]);
    comes();
    await simulates(page);
    assert.deepEqual([await page.isVisible('#unit-screen'), await rows(page)], [true, ['connected']]);
    await page.context().close();
  });
  await step('who changes the page that opened the link still presses nothing: all it can send is a wish', async () => {
    const n = (await keys()).length;
    const cheat = await open('cheat', phone);
    await cheat.goto(`${at.url}app/`);
    await ready(cheat);
    const key = new URLSearchParams(new URL(link).hash.slice(1)).get('shared');
    // all the page has is in its hands: it writes to the room itself, as itself, as the host and with a borrowed name
    const seen = await cheat.evaluate(async ([k, meet]) => {
      const R = window.WaveglassRoom;
      let units = new Map();
      const g = R.guest({ key: k, post: R.gate(meet), nap: (ms) => new Promise((r) => { setTimeout(r, ms); }), pause: () => 500, name: () => 'Petr', onState: (x) => { units = x.units; }, onFrame() {} });
      for (let i = 0; i < 100 && !units.size; i++) await new Promise((r) => { setTimeout(r, 100); });
      const [d] = units.keys();
      await g.wish(d, 'ok', false);
      const [r, me] = [await R.room(k), await R.voice()];
      const say = async (who, item) => R.gate(meet)(r.id, who, { after: null, say: [await r.close(who, item, me)] });
      await say('host', { me: 'x', n: 1e9, has: [d], d, about: { name: 'FORGED' } });
      for (const x of [{ do: 'press', d, key: 'ok' }, { do: 'confirm', id: 1, d, key: 'ok' }, { do: 'wish', d, key: 'ok', long: false, over: 1e9, t: 1e15 }]) await say('guest', { me: 'x', n: 1e9, ...x });
      return [...units.values()].map((u) => u.facts.name);
    }, [key, door.url]);
    assert.deepEqual(seen, ['Flipper Zero']);
    await wished(/ wishes the button OK on Flipper Zero$/);
    assert.match(await owner.textContent('#share-twin'), /the same name/);
    await cheat.waitForTimeout(1500);
    assert.equal((await keys()).length, n);
    await owner.click('#btn-share-drop');
    await gone();
    assert.equal(await friend.textContent('#device-name'), 'Flipper Zero', 'and nobody else believed it');
    await cheat.context().close();
  });
  await step('the radio is taken out of the link, and put back', async () => {
    const room = await full();
    await owner.click('#btn-share-radio-out');
    await says(owner, 'share-radio-state', /^This browser did not store the change, so nothing has changed\.$/);
    assert.equal(await linkOf(owner), whole, 'it is still in it');
    await room();
    await owner.click('#btn-share-radio-out');
    await says(owner, 'share-radio-state', /^The link you copy now opens no radio/);
    assert.equal(await owner.inputValue('#share-link'), link);
    await owner.fill('#in-share-radio', radioLink);
    await owner.press('#in-share-radio', 'Enter');
    await says(owner, 'share-radio-state', /^the link opens the radio attic too/, 25000);
    assert.equal(await owner.inputValue('#share-link'), whole);
  });
  await step('eight guests have places, and the next one is told that the link is full', async () => {
    const many = await open('many', phone);
    await many.goto(`${at.url}app/`);
    await ready(many);
    const key = new URLSearchParams(new URL(link).hash.slice(1)).get('shared');
    const why = await many.evaluate(async ([k, meet]) => {
      const R = window.WaveglassRoom;
      const states = [];
      const guests = Array.from({ length: 8 }, (_, i) => R.guest({ key: k, post: R.gate(meet), nap: (ms) => new Promise((r) => { setTimeout(r, ms); }), pause: () => 1000, name: () => `Guest ${i}`, onState: (x) => { states[i] = x; }, onFrame() {} }));
      for (let i = 0; i < 200 && !states.some((s) => s && s.why === 'full'); i++) await new Promise((r) => { setTimeout(r, 100); });
      for (const g of guests) g.close();
      return states.map((s) => s.why);
    }, [key, door.url]);
    assert.ok(why.includes('full'), `${why}`); // the friend has one place already
    assert.ok(await friend.isVisible('#unit-screen'), 'who has a place keeps it');
    await many.context().close();
  });
  await step('revoked by the owner, the link shows nothing any more, and the next one is another', async () => {
    await owner.click('#btn-share-revoke');
    await says(owner, 'share-revoked', /key of the radio attic is good until you revoke it there/);
    await away(friend);
    await owner.locator('#share').scrollIntoViewIfNeeded();
    await well(owner, 'owner-revoked', '#share');
    await owner.click('#btn-share');
    const next = await linkOf(owner);
    assert.ok(next !== link && !next.includes('remote'));
    const late = await open('late', phone);
    await late.goto(here(link));
    await says(late, 'device-note', /^its owner does not share it now/, 25000);
    assert.equal(await late.isVisible('#unit-screen'), false);
    command('revoke', 'petr');
    await late.goto('about:blank');
    await late.goto(here(radioLink));
    await says(late, 'remote-state', /key/, 25000);
    assert.notEqual(await late.evaluate(() => window.__sdr.src.remote), 'attic', 'the radio opens to its key no more');
    await visit(next);
    await friend.waitForSelector('#unit-screen', { state: 'visible', timeout: 20000 });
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
    await saw(friend, 'the shared device is out of the list', () => !document.querySelector('[data-room]'));
  });
  await step('the link is seen and revoked in the list when no device of it is connected', async () => {
    await owner.goto(`${at.url}app/`);
    await ready(owner);
    await radios(owner);
    await says(owner, 'share-standing-who', /^None of its devices is connected in this page/);
    await owner.click('#btn-share-standing-revoke');
    await says(owner, 'share-standing-ended', /^The link opens nothing any more\.$/);
    assert.deepEqual([await owner.isVisible('#share-standing'), await owner.evaluate(() => localStorage.getItem('waveglass.share'))], [false, null]);
  });
  // Two tabs of one browser, with its own locks, storage events and channel. Each step waits for what a page shows, and
  // holds the lock under which the link is written: what is seen meanwhile was not stored.
  const [first, guest] = [await open('first tab', { viewport: { width: 1280, height: 900 } }), await open('the tabs\' friend', phone)];
  const another = async () => { const tab = await first.context().newPage(); tab.on('pageerror', (e) => errors.push(`another tab: ${e.message}`)); return tab; };
  let [answers, waits] = [first, await another()];
  const comes = async (tab) => {
    await tab.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') });
    await tab.goto(`${at.url}app/`);
    await ready(tab);
    await add(tab, 'flipper');
    await tab.waitForSelector('#share', { state: 'visible', timeout: 15000 });
  };
  const took = (tab) => tab.evaluate(() => window.__flipper.log.filter((l) => /^key \d 2/.test(l)));
  const keeps = (tab) => tab.evaluate(() => JSON.parse(localStorage.getItem('waveglass.share')));
  /** Nothing of the link is stored until the function given back is called. */
  const nothingStored = async (tab) => {
    await tab.evaluate(() => new Promise((has) => { navigator.locks.request('waveglass.share.write', () => { has(); return new Promise((go) => { window.__go = go; }); }); }));
    return () => tab.evaluate(() => window.__go());
  };
  /** The friend hears nothing from the call on, so their buttons stay as they are, until the function given back is called. */
  const deaf = async () => {
    const all = `${door.url}/rooms/**`;
    let go;
    let is;
    const [free, caught] = [new Promise((r) => { go = r; }), new Promise((r) => { is = r; })];
    await guest.route(all, async (r) => { if (JSON.parse(r.request().postData()).hold) { is(); await free; } await r.continue().catch(() => {}); });
    await caught; // the request that was on its way before has come back
    return async () => { go(); await guest.unroute(all); };
  };
  /** One press of a friend who has not heard yet. Where the computer is so slow that their page gave the owner up, there is none to make. */
  const presses = async (key) => {
    const went = await guest.evaluate((k) => { const b = document.querySelector(`[data-unit-key="${k}"]`); const can = !b.disabled; b.click(); return can; }, key);
    console.log(`     the friend ${went ? 'pressed before they knew' : 'could not press any more'}`);
    return went;
  };
  await step('Stop in a tab that waits: the one that answers makes no press from then on, before it is stored', async () => {
    await comes(answers);
    await answers.click('#btn-share');
    await guest.goto(here(await linkOf(answers)));
    await guest.waitForSelector('[data-unit-key="right"]:enabled', { timeout: 30000 });
    await comes(waits);
    await says(waits, 'share-who', /^Another tab of this browser answers for this link now/);
    await guest.tap('[data-unit-key="right"]');
    await saw(answers, 'the first press is made', () => window.__flipper.log.includes('key 2 2'));
    const store = await nothingStored(waits);
    const hears = await deaf();
    await waits.click('#btn-share-stop');
    await says(answers, 'share-live-said', /^Guests cannot press anything now\./);
    const went = await presses('ok');
    assert.ok(!(await keeps(waits)).stopped, 'it is not stored yet');
    await hears();
    await saw(guest, 'the friend can press nothing', () => document.querySelector('[data-unit-key="ok"]').disabled);
    // a press made before its friend has read that this one was refused is not made either, and their page says so (test/share.test.mjs)
    if (went) await says(guest, 'unit-word', /^OK was not pressed: /, 30000);
    console.log(`     and reads: ${await guest.textContent('#unit-word')}`);
    await store();
    await saw(waits, 'it is stored', () => JSON.parse(localStorage.getItem('waveglass.share')).stopped === true);
    // presses are made in their order: when the next one is there, one before it would be too
    await waits.click('#btn-share-resume:enabled');
    await guest.waitForSelector('[data-unit-key="left"]:enabled');
    await guest.tap('[data-unit-key="left"]');
    await saw(answers, 'the next press is made', () => window.__flipper.log.includes('key 3 2'))
      .catch(async (e) => { throw new Error(`${e.message}; the friend reads "${await guest.textContent('#unit-word')}", and the device was sent ${(await answers.evaluate(() => window.__flipper.log.filter((l) => l.startsWith('key ')))).join(', ')}`); });
    assert.deepEqual([await took(answers), await took(waits)], [['key 2 2', 'key 3 2'], []]);
  });
  await step('the tab that answers closes, and the one that waited goes on with the Stop that is stored', async () => {
    await waits.click('#btn-share-stop');
    await saw(waits, 'it is stored', () => JSON.parse(localStorage.getItem('waveglass.share')).stopped === true);
    await answers.close();
    [answers, waits] = [waits, await another()];
    await says(answers, 'share-who', /^At least these watch now: /, 60000);
    await says(answers, 'share-live-said', /^Guests cannot press anything now\./);
    await guest.waitForSelector('#unit-screen', { state: 'visible', timeout: 60000 });
    await says(guest, 'unit-may', /^The owner lets nobody press anything now\.$/, 60000);
    assert.ok(await guest.isDisabled('[data-unit-key="ok"]'));
    await answers.click('#btn-share-resume:enabled');
    await guest.waitForSelector('[data-unit-key="right"]:enabled');
    await guest.tap('[data-unit-key="right"]');
    await saw(answers, 'the press is made', () => window.__flipper.log.includes('key 2 2'));
    assert.deepEqual(await took(answers), ['key 2 2']);
  });
  await step('the link revoked in a tab that waits: no press is made from then on, and then it is no link in either', async () => {
    await comes(waits);
    await says(waits, 'share-who', /^Another tab of this browser answers for this link now/);
    const store = await nothingStored(waits);
    const hears = await deaf();
    await waits.click('#btn-share-revoke');
    await says(answers, 'share-live-said', /^The link is being revoked\./);
    await presses('ok');
    assert.ok(await keeps(waits), 'it is not stored yet');
    await hears();
    await saw(guest, 'the friend can press nothing', () => document.querySelector('[data-unit-key="ok"]').disabled);
    await says(waits, 'share-who', /^Another tab of this browser answers for this link now/);
    await store();
    for (const tab of [waits, answers]) {
      await says(tab, 'share-revoked', /^The link opens nothing any more\.$/);
      assert.deepEqual([await tab.isVisible('#share-standing'), await keeps(tab)], [false, null]);
    }
    await away(guest);
    assert.deepEqual([await took(answers), await took(waits)], [['key 2 2'], []]);
    // the one that waited has nothing to take over
    await answers.close();
    await waits.click('#btn-share');
    await says(waits, 'share-who', /^Nobody says that they watch now\.$/, 60000);
    await says(guest, 'device-note', /^its owner does not share it now/);
    assert.deepEqual(await took(waits), []);
    await waits.context().close();
    await guest.context().close();
  });
  await step('the gate was shown no key, no name and no screen, and no page has an error', async () => {
    const all = passed.join('\n');
    const guestKey = new URLSearchParams(new URL(radioLink).hash.slice(1)).get('key');
    assert.ok(passed.length > 10);
    assert.deepEqual([new URL(link).hash.slice(8), guestKey, KEY, 'Testing', '01FA4E', 'screen'].filter((w) => all.includes(w)), []);
    // four letters come up by chance in what is sealed, but there they are never a word of their own
    assert.deepEqual(all.match(/(?<![\w-])(Petr|wish)(?![\w-])/g), null);
    assert.deepEqual(errors, []);
  });

  if (readings.length) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(require('./browser-coverage.cjs').join(await Promise.all(readings.map((r) => r.stop())))));
  await browser.close();
  at.close();
  for (const c of children) { c.removeAllListeners('exit'); c.kill(); }
  fs.rmSync(folder, { recursive: true });
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { for (const c of children) c.kill(); console.error(e); process.exit(1); });

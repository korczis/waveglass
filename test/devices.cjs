// Devices nobody has heard of, in a real browser (test/fake-devices.js): the page lists them, connects
// them by their type, draws the controls they describe and sets them, by the pointer and by keys, on a phone and a
// desktop, light and dark. Nothing in the page knows their names (rule project.devices-are-data).
//
//   node test/devices.cjs [--chrome <path>] [--out test/.out]     WG_COVERAGE=<file> as in test/e2e.cjs
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { pane, radios, row, press, agree, nobodyWaits } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const DIST = path.join(__dirname, '../dist');
const RECORDS = fs.readFileSync(path.join(__dirname, 'fake-records.json'), 'utf8').trim();
/** The page with the invented records beside its own: a new type is that, and no line of the page. */
const shows = (f) => fs.readFileSync(f, 'utf8').replace(/(<script id="drivers"[^>]*>)\{/, (_, tag) => `${tag}${RECORDS.slice(0, -1)},`);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
let failures = 0; let passed = 0;
async function step(name, fn) {
  try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 6).join(' ')}`); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const readings = [];
  for (const [width, height, theme, lang] of [[1280, 900, 'light', ''], [390, 844, 'dark', 'cs/'], [1440, 900, 'dark', ''], [390, 844, 'light', '']]) {
    const at = `${width} ${theme}${lang && ' cs'}`;
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch: width < 600 });
    await context.route('**', (r) => r.abort()); // nothing here asks a server: the meeting place of real radios neither
    await nobodyWaits(context, ['attic', 'cellar'].map((id) => ({ id, name: id, device: 'RTL-SDR', covers: [24, 1766], listen: 'all', simulated: false })));
    await context.route('https://waveglass.test/**', (r) => { const f = path.join(DIST, new URL(r.request().url()).pathname, 'index.html');
      const part = path.join(DIST, new URL(r.request().url()).pathname);
      if (part.endsWith('.wasm') && fs.existsSync(part)) return r.fulfill({ contentType: 'application/wasm', body: fs.readFileSync(part) });
      return fs.existsSync(f) ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: shows(f) }) : r.fulfill({ status: 404, body: '' }); });
    const page = await context.newPage();
    const coverage = process.env.WG_COVERAGE && width === 1280 ? await require('./browser-coverage.cjs').record(page) : null;
    const errors = []; const warned = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'warning') warned.push(m.text()); });
    await page.addInitScript({ path: path.join(__dirname, 'fake-devices.js') });
    await page.goto(`https://waveglass.test/${lang}app/`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 2, null, { timeout: 20000 });
    const log = () => page.evaluate(() => window.__devices.log);
    const last = async (want) => { await page.waitForFunction((w) => window.__devices.log.at(-1) === w, want, { timeout: 5000 }).catch(async () => { throw new Error(`the last word was ${(await log()).at(-1)}, not ${want}`); }); };
    const inUse = lang ? 'na stránce' : 'in use';
    const well = async (what) => {
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      const wide = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.ok(wide[0] <= wide[1], `${what}: ${wide}`);
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: AXE });
      assert.deepEqual(await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
        .then((r) => r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`))), [], what);
      const small = await page.$$eval('#radio-panel :is(button, select, summary, input:not([type=checkbox], [type=radio]), label:has([type=radio])), #pane-radio :is(button, select, summary, input:not([type=checkbox]))', (l, least) => l.filter((e) => e.offsetParent)
        .map((e) => [e.id || e.textContent.trim().slice(0, 24), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < least), width < 600 ? 44 : 24);
      assert.deepEqual(small, [], `${what}: a target too small`);
      await page.screenshot({ path: path.join(OUT, `devices-${width}-${theme}-${what}.png`) });
    };
    const shown = async (id) => { if (!(await page.isVisible(`#pane-${id}`)) && width < 600) await page.click('#toggleSidebarMobile'); await pane(page, id); };

    const pick = (id) => page.check(`[data-type="${id}"] > label input`);
    const drawn = () => page.$$eval('#add-params [data-param]', (l) => l.map((e) => e.dataset.param));
    await step(`${at}: one list of types; the one that is chosen brings its own settings, by keys`, async () => {
      await page.click('#btn-radio');
      assert.ok((await page.$$eval('#radio-panel section > h3', (l) => l.map((h) => h.textContent))).every(Boolean), 'every group says how it is reached');
      await well('list');
      await page.focus('#btn-add');
      await page.keyboard.press('Enter');
      assert.equal(await page.getAttribute('#btn-add', 'aria-expanded'), 'true');
      const types = Object.keys(JSON.parse(await page.textContent('#drivers')));
      assert.deepEqual(await page.$$eval('#add-types > li', (l) => l.map((e) => e.dataset.type)), [...types, 'any'], 'each record is a type, and an address needs none');
      const names = await page.$$eval('#add-types > li > label span:first-child > span:first-child', (l) => l.map((e) => e.textContent.toLowerCase().split(' ')[0]));
      const buttons = await page.$$eval('button', (l) => l.filter((b) => !b.closest('[data-local], section li')).map((b) => (b.textContent + (b.getAttribute('aria-label') || '')).toLowerCase()));
      for (const n of names.filter((x) => !/^(simul|any|jakékoli)/.test(x))) assert.deepEqual(buttons.filter((b) => b.includes(n)), [], `no button is named after ${n}`);
      assert.equal(await page.isVisible('#add-form'), false);
      await well('types');
      await page.focus('[data-type="zorp"] input');
      await page.keyboard.press('Space');
      assert.deepEqual(await drawn(), ['start-rate', 'frob', 'hum', 'lnb'], 'its own settings, at that moment');
      assert.deepEqual(await page.$$eval('#add-start-rate option', (l) => l.map((o) => o.value)), ['2000000', '8000000'], 'the rates the browser carries');
      assert.match(await page.textContent('[data-param="lnb"]'), lang ? /napětí/ : /voltage on the antenna/);
      assert.equal(await page.isChecked('#add-lnb'), false);
      assert.match(await page.textContent('#add-note'), lang ? /nezkoušel/ : /not tried/);
      await well('chosen');
      await page.keyboard.press('ArrowDown'); // the next type: what stands under the first is gone with it
      assert.equal(await page.evaluate(() => document.querySelector('[name="add-type"]:checked').value), 'lamp');
      assert.deepEqual(await drawn(), []);
      await page.keyboard.press('ArrowUp');
      await page.check('[name="add-way"][value="address"]');
      assert.deepEqual(await drawn(), ['radio-address', 'start-rate', 'frob', 'hum', 'lnb'], 'a server elsewhere: the same settings, and all its rates');
      assert.equal(await page.$$eval('#add-start-rate option', (l) => l.length), 3);
      assert.ok(await page.isDisabled('[name="add-way"][value="server"]'));
      await page.click('#add-connect');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'add-radio-address', 'what is missing is asked for');
      await page.check('[name="add-way"][value="usb"]');
      await page.focus('#add-frob');
      await page.keyboard.press('ArrowRight');
      await page.focus('#add-connect');
      await page.keyboard.press('Enter');
      await agree(page, 'Zorp 9000', inUse);
      assert.equal((await log())[0], 'with {"rate":8000000,"gains":{"frob":9},"switches":{"hum":false,"lnb":false}} of 2000000,8000000');
      assert.deepEqual((await row(page, 'zorp')).acts, ['disconnect']);
      const marks = await page.$$eval('#radio-panel li button[aria-pressed]', (l) => l.map((b) => [b.querySelector('[data-name]').textContent, b.getAttribute('aria-pressed'), getComputedStyle(b).backgroundColor]));
      assert.deepEqual(marks.filter((m) => m[1] === 'true').map((m) => m[0]), ['Zorp 9000'], 'the strongest mark is on the one in use');
      assert.equal(marks.filter((m) => m[2] === marks.find((x) => x[1] === 'true')[2]).length, 1, JSON.stringify(marks));
      await page.waitForSelector('#radio-panel', { state: 'hidden' });
      assert.equal((await row(page, 'zorp')).about, 'Zorp 9000 · serial 7');
    });
    await step(`${at}: the receiver's own settings are drawn, set, kept to their steps and put back`, async () => {
      await shown('radio');
      assert.deepEqual(await page.$$eval('#front-end [data-param]', (l) => l.map((e) => e.dataset.param)), ['frob', 'hum', 'taper', 'trim']);
      assert.ok(warned.some((w) => /^a setting left out: broken/.test(w)), 'a wrong one is named, and takes no other with it');
      assert.equal(await page.isVisible('#in-trim'), false, 'an advanced one is folded away');
      await page.focus('#in-frob');
      await page.keyboard.press('ArrowRight');
      await last('{"gains":{"frob":12}}');
      await page.fill('#in-frob-number', '1000');
      await page.press('#in-frob-number', 'Tab');
      await last('{"gains":{"frob":21}}');
      assert.equal(await page.inputValue('#in-frob'), '21');
      await page.focus('#in-hum');
      await page.keyboard.press('Space');
      await last('{"switches":{"hum":true}}');
      await page.click('#in-advanced summary');
      assert.ok(await page.isDisabled('#in-trim'), 'it needs another taper');
      assert.match(await page.textContent('#in-trim-needs'), /Taper: Flat top$/);
      await page.selectOption('#in-taper', 'flat');
      await last('{"settings":{"taper":"flat"}}');
      assert.equal(await page.isVisible('#in-trim-needs'), false);
      await page.fill('#in-trim-number', '1.1');
      await page.press('#in-trim-number', 'Enter');
      await last('{"settings":{"trim":1}}');
      await page.focus('#in-trim');
      await page.keyboard.press('ArrowRight');
      await last('{"settings":{"trim":1.25}}');
      await page.waitForFunction(() => /frob=21/.test(location.search) && /hum=1/.test(location.search) && /taper=flat/.test(location.search));
      await well('settings');
      await page.click('#in-defaults');
      await last('{"gains":{"frob":6},"switches":{"hum":false},"settings":{"taper":"hann","trim":0.5}}');
      assert.ok(await page.isDisabled('#in-defaults'));
      assert.equal(await page.inputValue('#in-frob-number'), '6');
    });
    await step(`${at}: a second device stands beside it, with its own controls`, async () => {
      await radios(page);
      await pick('lamp');
      await page.click('#add-connect');
      await page.waitForSelector('#unit-params [data-param="level"]');
      await agree(page, 'Zorp 9000', inUse);
      assert.equal(await page.isVisible('#tune-form'), false);
      assert.equal(await page.isVisible('#unit-screen'), false, 'it says of no screen');
      await page.focus('#unit-level');
      await page.keyboard.press('ArrowLeft');
      await last('{"level":35}');
      await page.click('label:has(#unit-on)');
      await last('{"on":false}');
      assert.ok(await page.isDisabled('#unit-level') && await page.isDisabled('#unit-level-number'));
      assert.match(await page.textContent('#unit-level-needs'), /Lit: (on|zapnuto)$/);
      await well('needs');
      await page.click('label:has(#unit-on)');
      await last('{"on":true}');
      assert.equal(await page.isDisabled('#unit-level'), false);
      await page.click('#unit-blink');
      await last('{"blink":true}');
      const said = (await log()).length;
      await page.click('#unit-wipe');
      assert.equal((await log()).length, said, 'what cannot be taken back asks first');
      await page.click('#unit-wipe-yes');
      await last('{"wipe":true}');
      assert.equal(await page.isVisible('#unit-wipe-ask'), false);
      await page.fill('#unit-level-number', '100');
      await page.press('#unit-level-number', 'Tab');
      await page.waitForFunction(() => document.getElementById('unit-state').textContent === 'too bright' && document.getElementById('unit-level').value === '35');
      await well('second');
      await page.click('#unit-defaults');
      await last('{"on":true,"level":40}');
      assert.ok(await page.isDisabled('#unit-defaults'));
      await page.click('#device-switch button >> nth=0');
      await page.waitForSelector('#tune-form');
      assert.equal(await page.isVisible('#unit-params'), false);
    });
    await step(`${at}: a loss is said everywhere at once, and Disconnect gives the page its own radio back`, async () => {
      await page.evaluate(() => window.__zorp.stop('the lead came loose'));
      await agree(page, 'Zorp 9000', lang ? 'zastaveno' : 'stopped');
      assert.equal((await row(page, 'zorp')).why, 'the lead came loose');
      assert.equal(await page.textContent('#conn-badge'), 'the lead came loose');
      await press(page, 'zorp', 'disconnect');
      await agree(page, lang ? 'Simulované rádio' : 'Simulated radio', inUse);
      assert.equal(await page.textContent('#unit-state'), '', 'what was said of the lamp is not said of the radio');
      assert.ok((await log()).includes('closed'));
      await page.waitForFunction(() => !/frob|hum|taper/.test(location.search), null, { timeout: 10000 }); // its settings leave the address with it
      await press(page, 'lamp', 'disconnect');
      await page.waitForFunction(() => window.__devices.log.at(-1) === 'dark');
      await page.waitForSelector('#device-switch', { state: 'hidden' });
      assert.equal(errors.join('\n'), '');
    });
    await step(`${at}: the radios that wait are told of, and one on this computer is looked for by a click`, async () => {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#btn-waiting');
      assert.equal(await page.textContent('#btn-waiting'), lang ? 'Skutečná rádia, která lze slyšet: 2. Vyberte si' : '2 real radios can be heard: choose one');
      await page.click('#btn-waiting');
      await page.waitForSelector('#remote-list [data-remote="attic"]:focus');
      await page.click('#btn-find');
      await page.waitForFunction((t) => document.getElementById('find-state').textContent.startsWith(t), lang ? 'Na tomto počítači, na 127.0.0.1:8073, žádný' : 'No waveglass server answers on this computer, at 127.0.0.1:8073');
      await page.click('details:has(#find-where) > summary');
      assert.match(await page.textContent('#find-where'), lang ? /UDP beacony/ : /UDP beacons/);
      await page.locator('#btn-find').scrollIntoViewIfNeeded();
      await well('find');
    });
    await step(`${at}: a driver file of the reader's own is a type like the others, kept, and a wrong one names its line`, async () => {
      const give = (name, text) => page.setInputFiles('#own-file', { name, mimeType: 'text/plain', buffer: Buffer.from(text) });
      const said = (re) => page.waitForFunction((x) => new RegExp(x).test(document.getElementById('own-state').textContent), re.source, { timeout: 15000 });
      const red = () => page.$eval('#own-state', (e) => e.classList.contains('text-fg-danger'));
      await radios(page);
      if (!(await page.isVisible('#add-device'))) await page.click('#btn-add');
      await page.click('#own-drivers > summary');
      // the words of the field's own button stand inside it, in the other theme too
      const button = await page.evaluate(() => [0, 1].map(() => {
        document.documentElement.classList.toggle('dark');
        const s = getComputedStyle(document.getElementById('own-file'), '::file-selector-button');
        return [parseFloat(s.marginInlineStart), parseFloat(s.paddingInlineStart) >= 12, parseFloat(s.paddingInlineEnd) >= 12];
      }));
      assert.deepEqual(button, [[0, true, true], [0, true, true]], 'the button of the file field is cut');
      await give('shed.rhai', 'let r = base("zorp");\nr.label = "Shed receiver";\nr.gains[0]["default"] = 7;\nr');
      await said(/shed.rhai/);
      assert.ok(await red(), 'a default that is no step of its range');
      assert.match(await page.textContent('#own-state'), lang ? /^shed\.rhai, řádek 3, sloupec 12: / : /^shed\.rhai, line 3, column 12: /);
      assert.equal(await page.isVisible('[data-type="shed"]'), false, 'nothing of it is taken');
      await well('own-broken');
      await give('shed.rhai', 'let r = base("zorp");\nr.label = "Shed receiver";\nr.gains[0]["default"] = 9;\nr');
      await page.waitForSelector('[data-type="shed"] #add-form');
      assert.equal(await red(), false);
      assert.equal(await page.inputValue('#add-frob-number'), '9', 'its own settings, by its own record');
      await well('own');
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 2, null, { timeout: 20000 });
      await radios(page);
      if (!(await page.isVisible('#add-device'))) await page.click('#btn-add');
      await page.waitForSelector('[data-type="shed"]');
      await pick('shed');
      await page.click('#add-connect');
      await agree(page, 'Shed receiver', inUse);
      await press(page, 'shed', 'disconnect');
      await agree(page, lang ? 'Simulované rádio' : 'Simulated radio', inUse);
      // the type chosen for the device is kept between visits, and forgotten with the device
      const kinds = () => page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.state')).data.kinds || {});
      assert.equal((await kinds())['usb:65261:1'], 'shed');
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 2, null, { timeout: 20000 });
      await radios(page);
      await page.waitForFunction(() => /Shed receiver/.test(document.querySelector('#local-list')?.textContent));
      await press(page, 'shed', 'forget');
      await page.waitForFunction(() => !/Shed receiver|Zorp/.test(document.querySelector('#local-list')?.textContent || ''));
      assert.equal((await kinds())['usb:65261:1'], undefined);
      await radios(page);
      if (!(await page.isVisible('#add-device'))) await page.click('#btn-add');
      if (!(await page.isVisible('#own-file'))) await page.click('#own-drivers > summary');
      await page.click('[data-own="shed"]');
      await page.waitForSelector('[data-type="shed"]', { state: 'detached' });
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => localStorage.getItem(k).includes('drivers')) || '') || '{}').drivers || []), []);
      assert.equal(errors.join('\n'), '');
    });
    await step(`${at}: what the form is set to is what the radio starts with, and its defaults come back at once`, async () => {
      await page.keyboard.press('Escape');
      await shown('radio');
      await page.click('#btn-devices'); // the pane's own way to the list
      await page.waitForSelector('#radio-panel');
      await radios(page);
      const unfold = async (box) => { // what explains the form opens and closes again
        const more = page.locator(box);
        await more.locator('> summary').click();
        await more.locator('> p').first().waitFor();
        assert.ok((await more.locator('> p').first().innerText()).length > 40, box);
        await more.locator('> summary').click();
        await more.locator('> p').first().waitFor({ state: 'hidden' });
      };
      await unfold('#remote > details:not([id])');
      await unfold('#add-device > details:not([id])');
      await pick('rtlsdr');
      assert.deepEqual((await drawn()).slice(-2), ['tuner', 'biastee']);
      const stick = () => page.evaluate(() => ['add-tuner', 'add-tuner-number', 'add-biastee'].map((id) => { const e = document.getElementById(id); return e.type === 'checkbox' ? e.checked : Number(e.value); }));
      const [gain, , power] = await stick();
      assert.equal(power, false, 'no voltage on the antenna until somebody asks for it');
      await page.focus('#add-tuner');
      await page.keyboard.press('ArrowLeft');
      const [less, same] = await stick();
      assert.ok(less < gain && same === less, `${gain} -> ${less}, ${same}`);
      await page.fill('#add-tuner-number', String(gain));
      await page.press('#add-tuner-number', 'Tab');
      await page.click('label:has(#add-biastee)');
      assert.deepEqual(await stick(), [gain, gain, true]);
      await page.click('label:has(#add-biastee)');
      assert.deepEqual(await stick(), [gain, gain, false]);
      await unfold('#add-record');
      await page.check('[name="add-way"][value="address"]');
      await unfold('#add-net');
      // a way that is chosen, left for another one and chosen again: a radio by a serial cable, and the part of the page
      const chosen = () => page.$eval('[name="add-way"]:checked', (e) => e.value);
      const again = async (way) => {
        assert.equal(await chosen(), way, 'offered first');
        await page.click('label:has([name="add-way"][value="address"])');
        assert.deepEqual([await chosen(), await page.isVisible('#add-net')], ['address', true]);
        await page.click(`label:has([name="add-way"][value="${way}"])`);
        assert.deepEqual([await chosen(), await page.isVisible('#add-net')], [way, false]);
      };
      if (!(await page.isVisible('#own-file'))) await page.click('#own-drivers > summary');
      await page.setInputFiles('#own-file', { name: 'cable.rhai', mimeType: 'text/plain',
        buffer: Buffer.from('let r = base("zorp");\nr.label = "Cable receiver";\nr.browser = base("lamp").browser;\nr["match"] = #{ driver: "zorp" };\nr') });
      await page.waitForSelector('[data-type="cable"]').catch(async () => { throw new Error(await page.textContent('#own-state')); });
      await pick('zorp'); // the type that was just loaded may be chosen already
      await pick('cable');
      await again('serial');
      await pick('zorp');
      const form = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#add-params :is(select, input:not([type=number]))')].map((e) => [e.name, e.type === 'checkbox' ? e.checked : Number(e.value)])));
      const own = await form();
      assert.deepEqual(own, { 'start-rate': 8000000, frob: 6, hum: false, lnb: false });
      await page.selectOption('#add-start-rate', '2000000');
      await page.fill('#add-frob-number', '13');
      await page.press('#add-frob-number', 'Tab');
      await page.click('label:has(#add-hum)');
      await page.click('label:has(#add-lnb)');
      assert.deepEqual(await form(), { 'start-rate': 2000000, frob: 12, hum: true, lnb: true }, 'kept to its steps');
      await page.click('#add-defaults');
      assert.deepEqual(await form(), own);
      await pick('sim');
      await again('page');
      const rate = Number(await page.$eval('#add-start-rate', (e) => [...e.options].find((o) => !o.selected).value));
      await page.selectOption('#add-start-rate', String(rate));
      for (const id of ['lna', 'vga']) { await page.focus(`#add-${id}`); await page.keyboard.press('ArrowRight'); }
      assert.equal(await page.inputValue('#add-vga-number'), '22', 'the number follows its slider');
      await page.fill('#add-vga-number', '30');
      await page.press('#add-vga-number', 'Tab');
      await page.click('label:has(#add-amp)');
      await page.click('#add-connect');
      await page.waitForSelector('#radio-panel', { state: 'hidden' });
      const set = (want) => page.waitForFunction((w) => Object.entries(w).every(([k, v]) => window.__sdr.params[k] === v), want, { timeout: 10000 })
        .catch(async () => { throw new Error(`${JSON.stringify(want)} is not in ${JSON.stringify(await page.evaluate(() => window.__sdr.params))}`); });
      await set({ rate, lna: 32, vga: 30, amp: true });
      await shown('radio');
      for (const [id, v] of [['lna', 16], ['vga', 20]]) { await page.fill(`#in-${id}-number`, String(v)); await page.press(`#in-${id}-number`, 'Tab'); await set({ [id]: v }); }
      assert.equal(errors.join('\n'), '');
    });
    if (coverage) readings.push(await coverage.stop());
    await context.close();
  }
  if (process.env.WG_COVERAGE) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(readings[0]));
  await browser.close();
  console.log(failures ? `devices: ${failures} failed` : `devices: all ${passed} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

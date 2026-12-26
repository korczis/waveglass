// The bands of the Tune pane in a real browser: found by typing, by the pointer and by keys, on a phone
// and a desktop, light and dark, in English and Czech. What is found is decided in src/finder.js
// (test/finder.test.mjs); here a person types it and the radio goes there.
//
//   node test/bands-menu.cjs [--chrome <path>] [--out test/.out] [--only <text>]     WG_COVERAGE=<file> as in test/e2e.cjs
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { pane, radios, agree } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const ONLY = flag('--only', '');
const DIST = path.join(__dirname, '../dist');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BANDS = JSON.parse(fs.readFileSync(path.join(__dirname, '../server/bands.json'), 'utf8')).bands.sort((a, b) => a.mhz - b.mhz);
let failures = 0; let passed = 0;
async function step(name, fn) {
  if (!name.includes(ONLY)) return;
  try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 6).join(' ')}`); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  let reading = null;
  for (const [width, height, theme, lang] of [[1280, 900, 'light', ''], [390, 844, 'dark', 'cs/'], [1600, 900, 'dark', ''], [390, 844, 'light', '']]) {
    const at = `${width} ${theme}${lang && ' cs'}`;
    const t = (en, cs) => (lang ? cs : en);
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch: width < 600 });
    await context.route('https://waveglass.test/**', (r) => { const f = path.join(DIST, new URL(r.request().url()).pathname, 'index.html');
      return fs.existsSync(f) ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
    const page = await context.newPage();
    const coverage = process.env.WG_COVERAGE && width === 1280 ? await require('./browser-coverage.cjs').record(page) : null;
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript({ path: path.join(__dirname, 'fake-devices.js') });
    await page.goto(`https://waveglass.test/${lang}app/?f=98&m=wfm`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 2, null, { timeout: 20000 });
    const open = async () => { if (width < 600 && !(await page.isVisible('#pane-tune'))) await page.click('#toggleSidebarMobile'); await pane(page, 'tune'); };
    const tuned = (freq, listen, mode) => page.waitForFunction((w) => { const p = window.__sdr.params; return (w[0] === null || p.freq === w[0]) && p.listen === w[1] && p.mode === w[2]; }, [freq, listen, mode], { timeout: 10000 })
      .catch(async () => { throw new Error(`tuned to ${JSON.stringify(await page.evaluate(() => { const { freq: f, listen: l, mode: m } = window.__sdr.params; return [f, l, m]; }))}, not ${[freq, listen, mode]}`); });
    const type = async (text) => { await page.click('#find-band'); await page.press('#find-band', 'ControlOrMeta+a'); await page.keyboard.type(text); };
    const found = () => page.$$eval('#find-list button', (l) => l.map((b) => b.querySelector('[data-name]').textContent));
    const current = (id) => page.waitForFunction((b) => [...document.querySelectorAll('#bands-list [aria-current="true"]')].map((e) => e.dataset.band).join() === b, id, { timeout: 10000 });
    const focused = () => page.evaluate(() => { const e = document.activeElement; return e.id || e.dataset.band || e.dataset.at; });
    const well = async (what) => {
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      const wide = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.ok(wide[0] <= wide[1], `${what}: ${wide}`);
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: AXE });
      assert.deepEqual(await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
        .then((r) => r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`))), [], what);
      const small = await page.$$eval('#band-finder :is(button, a, input)', (l, least) => l.filter((e) => e.offsetParent)
        .map((e) => [e.id || e.textContent.trim().slice(0, 24), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < least), width < 600 ? 44 : 24);
      assert.deepEqual(small, [], `${what}: a target too small`);
      const cut = await page.$$eval('#band-finder li button', (l) => l.filter((b) => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim()));
      assert.deepEqual(cut, [], `${what}: a row wider than its place`);
      await page.screenshot({ path: path.join(OUT, `bands-${width}-${theme}-${what}.png`) });
    };

    await step(`${at}: every band stands in the order of the spectrum, with its range, its page and its mark`, async () => {
      await open();
      await current('fm-broadcast');
      const rows = await page.$$eval('#bands-list button', (l) => l.map((b) => [b.dataset.band, b.querySelector('[data-range]').textContent]));
      assert.deepEqual(rows.map((r) => r[0]), BANDS.map((b) => b.id));
      assert.deepEqual([rows[0][1], rows.find((r) => r[0] === 'ads-b')[1]], ['87.5–108', '1090']);
      assert.equal(await page.locator('#bands-list a[data-entity^="band:"]').count(), BANDS.length);
      const marks = await page.$$eval('#band-ruler [data-mark]', (l) => l.map((m) => { const r = m.getBoundingClientRect(); return [m.dataset.mark, r.left + r.width / 2, r.width]; }));
      assert.deepEqual(marks.map((m) => m[0]), BANDS.map((b) => b.id));
      marks.forEach((m, i) => { assert.ok(m[2] >= 3, `${m[0]}: ${m[2]} px`); if (i) assert.ok(m[1] > marks[i - 1][1], `${m[0]} stands before ${marks[i - 1][0]}`); });
      assert.match(await page.textContent('#band-here'), t(/^FM broadcast/, /^Rozhlas FM/));
      await well('list');
      await page.setViewportSize({ width, height: 420 }); // the field stays when the rows go under it
      try {
        await page.hover('#bands-list [data-band="2-m-amateur"]');
        await page.mouse.wheel(0, 160);
        await page.waitForFunction(() => document.getElementById('pane-tune').scrollTop > 60);
        const stays = await page.evaluate(() => { const f = document.getElementById('find-band'); const r = f.getBoundingClientRect(); return [document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === f, r.top - document.getElementById('pane-tune').getBoundingClientRect().top]; });
        assert.ok(stays[0] && stays[1] >= 0 && stays[1] < 20, String(stays));
      } finally { await page.setViewportSize({ width, height }); }
    });
    await step(`${at}: each band is tuned by its row, and lit on the ruler`, async () => {
      for (const b of BANDS) {
        await page.click(`#bands-list [data-band="${b.id}"]`);
        await page.waitForFunction((x) => window.__sdr.params.freq === Math.round(x.mhz * 1e6) && window.__sdr.params.mode === x.mode, b, { timeout: 10000 });
        await current(b.id);
        await page.waitForFunction((id) => document.querySelector(`[data-mark="${id}"]`).dataset.lit === 'true', b.id);
      }
      if (width > 600) {
        await page.hover('#bands-list [data-band="airband"]');
        assert.deepEqual(await page.$$eval('[data-mark][data-lit="true"]', (l) => l.map((m) => m.dataset.mark)), ['airband'], 'the one pointed at');
        await page.hover('#find-band');
        assert.deepEqual(await page.$$eval('[data-mark][data-lit="true"]', (l) => l.map((m) => m.dataset.mark)), ['wi-fi-2-4-ghz'], 'and the one in use again');
      }
    });
    await step(`${at}: a channel is found by its number, in the band in use first, and says when it is on air`, async () => {
      await page.click('#bands-list [data-band="marine-vhf"]');
      await current('marine-vhf');
      await type('16');
      assert.equal((await found())[0], t('Channel 16', 'Kanál 16'));
      assert.match(await page.textContent('#find-list li:first-child [data-about]'), t(/^156\.8 MHz · Marine VHF · Distress/, /^156\.8 MHz · Námořní VHF · /));
      assert.equal(await page.isVisible('#bands-list'), false);
      await page.waitForFunction(() => document.querySelector('#find-list [data-open="true"]'), null, { timeout: 30000 }); // the simulated one calls now and then
      assert.equal(await page.textContent('#find-list [data-open="true"]'), t('on air', 'vysílá'));
      await well('number');
      await page.click('#find-list li:nth-child(2) button'); // the same number of another band
      await tuned(null, 446193750, 'nfm');
      await current('pmr446');
      assert.equal(await page.inputValue('#find-band'), '');
      assert.equal(await focused(), 'pmr446', 'what was found has gone, its band has the focus');
    });
    await step(`${at}: a word finds what a channel is for, a frequency is tuned in the mode of its band`, async () => {
      await type(t('distress', 'tisnova'));
      assert.ok((await found()).length >= 1);
      await well('word');
      await type(t('emergency', 'tíseň'));
      await page.keyboard.press('Enter');
      await tuned(null, 121.5e6, 'am');
      await current('airband');
      await type('145,5');
      assert.deepEqual((await found()).slice(0, 2), [t('Tune to 145.5 MHz', 'Naladit 145.5 MHz'), 'V40']);
      await page.keyboard.press('Enter');
      await tuned(null, 145.5e6, 'nfm');
      await type('300');
      assert.match(await page.textContent('#find-list li:first-child [data-about]'), t(/^Outside the bands$/, /^Mimo pásma$/));
      await page.keyboard.press('Enter');
      await tuned(null, 300e6, 'nfm');
      await page.waitForFunction((w) => document.getElementById('band-here').textContent === w, t('Outside the bands', 'Mimo pásma'));
      assert.equal(await page.locator('#bands-list [aria-current="true"]').count(), 0);
      await type('zzz');
      assert.deepEqual(await found(), []);
      assert.match(await page.textContent('#find-state'), t(/^Nothing is called that/, /^Nic se tak nejmenuje/));
      await page.keyboard.press('Enter'); // nothing to go to
      await tuned(null, 300e6, 'nfm');
      await type(t('channel', 'letadl'));
      await page.keyboard.press('Escape');
      assert.deepEqual([await page.inputValue('#find-band'), await page.isVisible('#bands-list'), await focused()], ['', true, 'find-band']);
    });
    await step(`${at}: the keys go from the field to the rows and back, and the dial stays`, async () => {
      if (width > 600) { await page.click('#chart-spectrum'); await page.keyboard.press('g'); assert.equal(await focused(), 'find-band'); } else await page.click('#find-band');
      await page.keyboard.type('wi-fi');
      assert.match(await page.textContent('#find-state'), t(/^\d+ found, the first 8 shown$/, /^nalezeno: \d+, zobrazeno prvních 8$/));
      assert.equal(await page.locator('#find-list li').count(), 8);
      for (const want of ['0', '1', '0', 'find-band']) { await page.keyboard.press(want === '0' && (await focused()) === 'find-band' ? 'ArrowDown' : want === '1' ? 'ArrowDown' : 'ArrowUp'); assert.equal(await focused(), want); }
      await page.keyboard.press('Escape');
      await page.keyboard.press('ArrowDown');
      assert.equal(await focused(), 'fm-broadcast');
      await page.keyboard.press('ArrowDown');
      assert.equal(await focused(), 'airband');
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowDown'); // on the link to the page the arrows are the page's
      assert.ok(await page.evaluate(() => document.activeElement.matches('a[data-entity="band:airband"]')));
    });
    await step(`${at}: a radio that does not reach a band says so, in the list and in what is found`, async () => {
      await radios(page);
      if ((await page.getAttribute('#btn-add', 'aria-expanded')) !== 'true') await page.click('#btn-add');
      await page.click('[data-add="usb"]');
      await agree(page, 'Zorp 9000', t('in use', 'na stránce'));
      await open();
      const wifi = '#bands-list [data-band="wi-fi-2-4-ghz"]';
      await page.waitForFunction((s) => document.querySelector(s).disabled, wifi);
      assert.equal(await page.textContent(`${wifi} [data-range]`), t('out of reach', 'mimo dosah'));
      assert.equal(await page.isDisabled('#bands-list [data-band="ads-b"]'), false);
      await type('wi-fi 6');
      assert.ok(await page.isDisabled('#find-list li:first-child button'));
      assert.match(await page.textContent('#find-list li:first-child [data-about]'), t(/^out of reach · 2437 MHz/, /^mimo dosah · 2437 MHz/));
      await well('reach');
      await page.keyboard.press('Escape');
    });
    await step(`${at}: whole rows: the ring of a selected or focused row is inside every list that scrolls`, async () => {
      await open();
      await page.click('#bands-list [data-band="fm-broadcast"]');
      await page.waitForFunction(() => document.querySelectorAll('#signals-list button').length > 2, null, { timeout: 20000 });
      const cut = (what) => page.$$eval('#pane-tune li button', (rows, w) => rows.filter((b) => b.offsetParent && (w === 'focused' ? b === document.activeElement : b.matches('[aria-pressed="true"], [aria-current="true"]'))).flatMap((b) => {
        const s = getComputedStyle(b);
        const rings = s.boxShadow.split(/,(?![^(]*\))/).filter((x) => !/inset|none/.test(x)).map((x) => parseFloat(x.trim().split(' ').at(-1)));
        const out = Math.max(0, ...rings, s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset));
        const r = b.getBoundingClientRect();
        const bad = [];
        for (let e = b.parentElement; e; e = e.parentElement) {
          if (getComputedStyle(e).overflowY === 'visible') continue;
          const c = e.getBoundingClientRect();
          if (r.top - out < c.top - 0.1 || r.bottom + out > c.bottom + 0.1 || r.left - out < c.left - 0.1 || r.right + out > c.right + 0.1) bad.push(`${w}: ${b.textContent.trim().slice(0, 20)} by ${e.id || e.tagName}, ring ${out}`);
        }
        const over = document.elementFromPoint(r.left + r.width / 2, r.top + 2); // under the field that stays, or the bar
        if (!b.contains(over)) bad.push(`${w}: ${b.textContent.trim().slice(0, 20)} lies under ${over && (over.id || over.tagName)}`);
        return bad;
      }), what);
      await page.click('#signals-list li:first-child button');
      await page.waitForFunction(() => document.querySelector('#signals-list li:first-child button').getAttribute('aria-pressed') === 'true');
      if (width > 600) assert.deepEqual(await cut('selected'), []);
      else assert.deepEqual((await cut('selected')).filter((x) => !/FM broadcast/.test(x)), []);
      const small = { width, height: 460 }; // little room: rows are brought in view as the keyboard comes to them
      try {
        await page.setViewportSize(small);
        for (const key of ['Tab', 'Shift+Tab']) {
          await page.focus(key === 'Tab' ? '#find-band' : '#signals-list li:last-child button');
          for (let i = 0; i < 30; i++) {
            await page.keyboard.press(key);
            assert.deepEqual(await cut('focused'), [], key);
          }
        }
      } finally { await page.setViewportSize({ width, height }); }
    });
    await step(`${at}: whole rows: under the bands the first signal is in view, and the foot of the drawer comes after the last`, async () => {
      await open();
      await page.evaluate(() => { document.getElementById('pane-tune').scrollTop = 0; });
      const seen = await page.evaluate(() => {
        const b = document.querySelector('#signals-list li:first-child button');
        const r = b.getBoundingClientRect();
        return [r.top + 1, r.bottom - 1].map((y) => b.contains(document.elementFromPoint(r.left + r.width / 2, y)));
      });
      assert.equal(await page.locator('#bands-list button').count(), 9);
      assert.deepEqual(seen, [true, true], 'its top and its foot');
      for (const kind of ['tune', 'about', 'tune']) {
        await pane(page, kind);
        const foot = await page.evaluate((k) => {
          const p = document.getElementById(`pane-${k}`);
          const all = document.querySelectorAll('#sidebar footer');
          p.scrollTop = p.scrollHeight;
          const r = all[0].getBoundingClientRect();
          const got = [all.length, p.contains(all[0]), r.height > 0 && r.bottom <= innerHeight - (innerWidth < 1024 ? 56 : 0) + 1];
          p.scrollTop = 0;
          return got;
        }, kind);
        assert.deepEqual(foot, [1, width < 1024, true], `${kind}: one foot, in the pane on a phone, in view at its end`);
      }
    });
    if (width > 768) await step(`${at}: a name in the field of the top bar is looked up here`, async () => {
      await pane(page, 'sound');
      await page.click('#goto');
      await page.keyboard.press('Enter'); // nothing asked
      assert.ok(await page.isVisible('#pane-sound'));
      await page.keyboard.type('marine 16');
      await page.keyboard.press('Enter');
      assert.deepEqual([await page.isVisible('#pane-tune'), await page.inputValue('#find-band'), await page.inputValue('#goto'), await focused()], [true, 'marine 16', '', 'find-band']);
      await page.keyboard.press('Enter');
      await tuned(null, 156.8e6, 'nfm');
    });
    await step(`${at}: no script error`, async () => assert.equal(errors.join('\n'), ''));
    if (coverage) reading = await coverage.stop();
    await context.close();
  }
  if (process.env.WG_COVERAGE) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(reading));
  await browser.close();
  console.log(failures ? `bands-menu: ${failures} failed` : `bands-menu: all ${passed} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

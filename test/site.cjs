// The owner's site bar in a real browser (Chrome via playwright-core), against dist/ served the way
// GitHub Pages serves it: under the site's own path (package.json homepage, /waveglass/), with
// 404.html for a missing path at any depth. A page of every type (the landing, a catalogue, an
// entity page, the radio, the 404 page), at 390 and 1280 px, light and dark:
//   - the head: canonical, OpenGraph and Twitter with a card that loads (a 1200x630 PNG where
//     librsvg built it, as in CI), JSON-LD that parses, with breadcrumbs below the landing;
//   - the navbar: a link home; under lg a menu button that opens its menu and closes it (the
//     radio's opens its sidebar); at 1280 no button and the links in view;
//   - the footer: link columns side by side at 1280;
//   - mobile first at 390: every visible link, button and input at least 44x44 px (a link inside a
//     sentence excepted, as WCAG 2.5.5 does), the text that dominates at least 16 px, no sideways
//     scroll; and no raw gray-* class, Flowbite 4's tokens instead;
//   - Alpine running; its theme toggle flips html.dark, keeps it across a reload, and back;
//   - axe-core WCAG 2.2 A and AA finds nothing; no console error at all.
//
//   node test/site.cjs [--chrome <path>] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran (scripts/coverage.mjs)
// Exit 0 pass, 1 fail, 4 disk guard.
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const { patient } = require('./request.cjs');
const { chromium } = require('playwright-core');
const { pane, APART, nobodyWaits } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const DIST = path.join(__dirname, '..', 'dist');
const SITE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).homepage;
const BASE_PATH = new URL(SITE).pathname;
const MIN_FREE = Number(process.env.MIN_FREE_GIB || 2);
const freeGiB = () => { const s = fs.statfsSync(__dirname); return (s.bavail * s.bsize) / 2 ** 30; };
if (freeGiB() < MIN_FREE) { console.error(`site: ${freeGiB().toFixed(1)} GiB free, under ${MIN_FREE}`); process.exit(4); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.xml': 'application/xml' };
/** dist/ under the site's path, as Pages serves it: a directory's index.html, else 404.html with 404. */
function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file = null;
    if (url.pathname.startsWith(BASE_PATH)) {
      const rel = decodeURIComponent(url.pathname.slice(BASE_PATH.length));
      const p = path.join(DIST, rel);
      if (p.startsWith(DIST) && fs.existsSync(p)) file = fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
      if (file && !fs.existsSync(file)) file = null;
    }
    const status = file ? 200 : 404;
    const f = file || path.join(DIST, '404.html');
    res.writeHead(status, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const results = [];
let failures = 0;
async function step(name, fn) {
  try { await fn(); results.push(`ok   ${name}`); }
  catch (e) {
    failures += 1;
    results.push(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 6).join(' ')}`);
  }
}

/**
 * In the page: the facts the bar judges, measured as the site-audit skill measures them, and also
 * the labels that toggle a checkbox or a radio (a switch hides its input). `within`: only targets
 * inside that element (the radio's open sidebar).
 */
function measure(within) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.left >= document.documentElement.clientWidth) return false;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a);
      if (/^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(c.clip) || c.clipPath === 'inset(50%)') return false;
    }
    return true;
  };
  const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${(el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
  const blockOf = (el) => { let p = el.parentElement; while (p && getComputedStyle(p).display.startsWith('inline')) p = p.parentElement; return p; };
  const small = [];
  const scope = within ? document.querySelector(within) : document;
  const targets = 'a[href], button, input:not([type="hidden"]), label:has(input[type="checkbox"]), label:has(input[type="radio"])';
  for (const el of scope.querySelectorAll(targets)) {
    if (!visible(el)) continue;
    let r = el.getBoundingClientRect();
    if (el.tagName === 'INPUT' && /^(checkbox|radio)$/i.test(el.type) && el.labels && el.labels[0]) {
      const l = el.labels[0].getBoundingClientRect();
      r = { width: Math.max(r.width, l.width), height: Math.max(r.height, l.height) };
    }
    if (r.width >= 43.5 && r.height >= 43.5) continue;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
      const b = blockOf(el);
      if (b && b.textContent.replace(/\s+/g, ' ').trim().length > el.textContent.replace(/\s+/g, ' ').trim().length + 3) continue;
    }
    small.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const bySize = new Map();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.nodeValue.trim();
    const el = n.parentElement;
    if (!t || !el || el.closest('script,style,noscript,svg,code,pre,textarea') || !visible(el)) continue;
    const size = Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10;
    bySize.set(size, (bySize.get(size) || 0) + t.length);
  }
  const dominant = [...bySize].sort((a, b) => b[1] - a[1])[0][0];
  const gray = [...new Set([...document.querySelectorAll('[class]')].flatMap((e) => String(e.className.baseVal ?? e.className).split(/\s+/))
    .filter((c) => /(^|:)(bg|text|border|divide|ring|placeholder)-gray-\d/.test(c)))];
  const tokens = document.querySelectorAll('.text-heading, .text-body, .bg-neutral-primary-soft, .border-default, .rounded-base').length;
  const footerLists = [...document.querySelectorAll('footer ul')].filter((u) => u.querySelectorAll('a[href]').length >= 2 && visible(u));
  return { small, dominant, body: parseFloat(getComputedStyle(document.body).fontSize), gray, tokens,
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    footerColumns: new Set(footerLists.map((u) => Math.round(u.getBoundingClientRect().left))).size,
    alpine: !!(window.Alpine && window.Alpine.store('theme')) && document.querySelectorAll('[x-data]').length };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}${BASE_PATH}`;
  const local = (u) => (u.startsWith(SITE) ? base + u.slice(SITE.length) : u);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...APART, '--no-sandbox'] });
  const page = patient(await browser.newPage({ viewport: { width: 1280, height: 900 } }));
  await nobodyWaits(page.context()); // the app asks once, on its own, whether a real radio waits
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${page.url()}: ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()}: ${e.message}`));
  const L = (expr, arg) => page.evaluate(expr, arg);
  const record = require('./ui-record.cjs');
  await record.watch(page); // which controls stand in a page, and which were used
  // a page is ready when Alpine runs and, on the radio, the first frames are drawn; the API's when Swagger UI stands
  // in it, or has said that it did not load, and its two stylesheets are in
  const open = async (route) => {
    const res = await page.goto(base + route);
    await page.waitForFunction(() => window.Alpine && document.readyState === 'complete');
    if (route.endsWith('app/')) await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1, null, { timeout: 20000 });
    if (/^(?:cs\/)?api\/$/.test(route)) await page.waitForFunction(() => {
      const box = document.querySelector('[data-explorer]');
      const look = document.querySelector('link[href$="assets/explorer.css"]');
      return look && look.sheet && performance.getEntriesByType('resource').some((r) => r.name.endsWith('assets/swagger-ui.css') && r.responseEnd > 0)
        && (box.querySelector('.opblock') || /did not load/.test(box.textContent));
    });
    return res;
  };
  const PAGES = [['', 'the landing'], ['stations/', 'a catalogue'], ['stations/99-1-mhz/', 'an entity page'], ['guides/principle/', 'a guide'],
    ['cs/', 'the landing in Czech'], ['cs/guides/hardware/', 'a guide in Czech'], ['app/', 'the radio'], ['cs/app/', 'the radio in Czech'], ['api/', 'the API'], ['cs/api/', 'the API in Czech'], ['modulations/gmsk/', 'a paper of the knowledge base'], ['no/such/page/', 'the 404 page']];

  await step('every type of page has its head: canonical, OpenGraph and Twitter with a card that loads, JSON-LD', async () => {
    for (const [route, what] of PAGES) {
      const res = await open(route);
      assert.equal(res.status(), route.startsWith('no/') ? 404 : 200, `${what}: status`);
      const h = await L(() => {
        const meta = (sel) => (document.querySelector(sel) || {}).content || null;
        return { canonical: (document.querySelector('link[rel="canonical"]') || {}).href || null, robots: meta('meta[name="robots"]'),
          title: meta('meta[property="og:title"]'), url: meta('meta[property="og:url"]'), image: meta('meta[property="og:image"]'),
          card: meta('meta[name="twitter:card"]'), description: meta('meta[name="description"]'), h1: document.querySelectorAll('h1').length,
          ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)) };
      });
      assert.equal(h.h1, 1, `${what}: one h1`);
      assert.ok(h.description.length >= 50 && h.description.length <= 170, `${what}: a description of ${h.description.length}`);
      if (route.startsWith('no/')) assert.equal(h.robots, 'noindex', `${what}: not indexed`);
      else assert.equal(h.canonical, SITE + route, `${what}: canonical`);
      assert.ok(h.title && h.url && h.card === 'summary_large_image', `${what}: OpenGraph and Twitter`);
      const img = await page.request.get(local(h.image));
      assert.equal(img.status(), 200, `${what}: ${h.image}`);
      assert.match(img.headers()['content-type'], /^image\//, `${what}: the card is an image`);
      const bytes = await img.body();
      if (h.image.endsWith('.png')) assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630], `${what}: 1200x630`);
      assert.equal(h.ld[0]['@context'], 'https://schema.org', `${what}: JSON-LD`);
      const types = h.ld[0]['@graph'].map((x) => x['@type']);
      if (route && !route.startsWith('no/')) assert.ok(types.includes('BreadcrumbList'), `${what}: breadcrumbs, of ${types}`);
    }
  });

  await step('the API is tried in the page: the navbar leads there, an operation has an address, sends and shows its answer', async () => {
    await open('');
    await page.click('nav a[href="api/"]');
    await page.waitForSelector('.swagger-ui .opblock');
    assert.equal(await page.getAttribute('nav a[aria-current="page"]', 'href'), '../api/');
    // the page of an entity leads to its own operation, filled in and open
    await open('modulations/gmsk/');
    await page.click('a:has-text("Try the API")');
    await page.waitForSelector('.swagger-ui .opblock.is-open');
    assert.equal(await page.locator('.swagger-ui .opblock.is-open').count(), 1);
    assert.match(await page.textContent('.opblock.is-open .opblock-summary-path'), /modulations/);
    const file = page.waitForResponse((r) => /\/api\/modulations\/[^/]+\.json$/.test(r.url()));
    await page.route(`${SITE}api/**`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(DIST, r.request().url().slice(SITE.length)), 'utf8') }));
    await page.click('.opblock.is-open button.execute');
    assert.equal((await file).status(), 200);
    await page.waitForFunction(() => /"id"/.test(document.querySelector('.opblock.is-open .live-responses-table')?.textContent));
    await page.unroute(`${SITE}api/**`);
    // the other document is an address too, and Back returns
    await page.click('[data-explore="radio"]');
    await page.waitForFunction(() => /[?&]api=radio/.test(location.search) && /\/api\/tune/.test(document.querySelector('[data-explorer]').textContent));
    await page.goBack();
    await page.waitForFunction(() => !/api=radio/.test(location.search) && /guides\.json/.test(document.querySelector('[data-explorer]').textContent));
    // without its library the page says so and both documents stay linked
    await page.route('**/swagger-ui-bundle.js', (r) => r.abort());
    await open('api/');
    await page.waitForFunction(() => /did not load/.test(document.querySelector('[data-explorer]').textContent));
    assert.ok(await page.isVisible('a[href$="openapi.json"]'));
    await page.unroute('**/swagger-ui-bundle.js');
    for (let i = consoleErrors.length - 1; i >= 0; i -= 1) if (/ERR_FAILED/.test(consoleErrors[i])) consoleErrors.splice(i, 1); // the one refused above
  });

  await step('every kind of control Swagger UI draws is used, in both documents: fields, pickers, tabs, and what folds and opens', async () => {
    const [{ within }] = (await record.readRules()).drawn;
    // a request of an operation is answered here: the radio's go to this origin, the site's to the published one
    const beyond = (u) => !u.href.startsWith(base);
    const answer = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    await page.route(beyond, answer);
    await open('api/');
    for (const doc of await page.$$eval('[data-explore]', (all) => all.map((b) => b.dataset.explore))) {
      const has = JSON.parse(fs.readFileSync(path.join(DIST, 'api', await page.getAttribute(`[data-explore="${doc}"]`, 'data-document')), 'utf8'));
      const count = Object.values(has.paths).flatMap((p) => Object.values(p)).reduce((n, o) => n + Math.max(1, (o.tags || []).length), 0); // it stands under each of its tags
      await page.click(`[data-explore="${doc}"]`);
      await page.waitForFunction((n) => document.querySelectorAll('.opblock').length === n, count);
      const done = [];
      // one operation is open at a time: with all of them open every click draws the whole document anew, for seconds.
      // What folds a part comes in a last round, with the last operation still open
      const only = (n) => page.evaluate((k) => document.querySelectorAll('.opblock').forEach((b, i) => {
        if (b.matches('.is-open') !== (i === k)) b.querySelector('.opblock-summary-control').click();
      }), n);
      for (let n = 0; n <= count; n += 1) {
        const folds = n === count;
        if (n < count) {
          await only(n);
          // it is open before Swagger has resolved and drawn what is in it: on a slow machine long before
          await page.waitForFunction((k) => {
            const open = document.querySelectorAll('.opblock.is-open');
            return open.length === 1 && open[0] === document.querySelectorAll('.opblock')[k] && open[0].querySelector('.responses-wrapper') && !open[0].querySelector('.loading, .opblock-loading-animation');
          }, n);
        }
        for (let quiet = 0; quiet < 2;) {
          // the next one a reader can press, in the dialog if one is open; what closes a part comes last
          const next = await L(([box, had, folding]) => {
            const last = (key) => /try-out|control-arrow|summary-control|expand-operation/.test(key);
            const fold = (key) => ['btn-clear', 'try-out', 'control-arrow', 'summary-control', 'expand-operation'].findIndex((f) => key.includes(f));
            const dialog = document.querySelector('.dialog-ux');
            const free = (key) => window.__uiAll(key).filter((e) => e.checkVisibility() && !e.disabled && (!dialog || dialog.contains(e)));
            const rank = { field: 0, picker: 1, choice: 1, button: 2 };
            return window.__uiControls().filter((c) => c.key.includes(box) && c.kind in rank && (folding || !last(c.key)) && !had.includes(c.key) && free(c.key).length)
              .sort((a, b) => /close-modal/.test(a.key) - /close-modal/.test(b.key) || fold(a.key) - fold(b.key) || rank[a.kind] - rank[b.kind])[0] || (dialog ? { key: '', kind: 'dialog' } : null);
          }, [within, done, folds]);
          if (!next) { quiet += 1; await page.waitForTimeout(250); continue; } // nothing twice: nothing is still being drawn
          quiet = 0;
          if (next.kind === 'dialog') { await page.click('.close-modal'); continue; }
          done.push(next.key);
          const el = (await page.evaluateHandle((key) => {
            const dialog = document.querySelector('.dialog-ux');
            const free = window.__uiAll(key).filter((e) => e.checkVisibility() && !e.disabled && (!dialog || dialog.contains(e)));
            return free.find((e) => e.options && e.options.length > 1) || free[0];
          }, next.key)).asElement();
          if (next.kind === 'picker') {
            const want = await el.evaluate((e) => ([...e.options].find((o) => !o.selected) || e.options[0]).value);
            assert.ok((await el.selectOption(want)).includes(want), `${next.key}: ${want} is chosen`);
          } else {
            await el.click({ timeout: 8000 });
            if (next.kind === 'field') { await page.keyboard.type('1'); await page.keyboard.press('Backspace'); }
          }
          if (next.key.endsWith('button.execute')) await page.waitForSelector('.live-responses-table'); // the answer has controls of its own
          await page.waitForTimeout(250); // React draws, and the probe looks 150 ms after a change
        }
      }
      assert.ok(done.length > 5, `${doc}: only ${done.join(', ')}`);
    }
    await page.unroute(beyond, answer);
    assert.deepEqual(Object.entries(record.seen.control).filter(([k, used]) => !used && k.includes(within)).map(([k]) => k), [], 'nobody used them');
  });

  await step('every page names its twin in the other language, and speaks its own', async () => {
    for (const p of ['', 'stations/99-1-mhz/', 'guides/topology/', 'app/']) {
      for (const [lang, route, other] of [['en', p, `cs/${p}`], ['cs', `cs/${p}`, p]]) {
        await open(route);
        const got = await L(() => ({ lang: document.documentElement.lang, locale: document.querySelector('meta[property="og:locale"]').content,
          twins: Object.fromEntries([...document.querySelectorAll('link[hreflang]')].map((l) => [l.hreflang, l.href])),
          to: document.querySelector('#lang-switch').href, h1: document.querySelector('h1').textContent }));
        assert.deepEqual(got.twins, { en: SITE + p, cs: `${SITE}cs/${p}`, 'x-default': SITE + p }, `${route}: hreflang`);
        assert.equal(got.lang, lang, `${route}: lang`);
        assert.equal(got.locale, lang === 'cs' ? 'cs_CZ' : 'en_US', `${route}: og:locale`);
        assert.equal(got.to.split('?')[0], base + other, `${route}: the switch`);
      }
    }
    // the matrix, drawn by the landing's script
    await open('cs/');
    assert.match(await page.textContent('#matrix-summary'), /zobrazeno \d+ z \d+ funkcí · \d+ buněk platí/);
    assert.match(await page.textContent('#matrix-head'), /Funkce.*Otestováno/);
    // an old link that carries the radio's state opens the radio from here too
    await page.goto(`${base}cs/?f=99.100`);
    await page.waitForURL(`${base}cs/app/?f=99.100**`);
  });

  await step('the landing favours a fragment key and keeps both keys off the app request', async () => {
    const app = base + 'app/';
    const request = page.waitForRequest((req) => req.url().startsWith(app));
    // Capture the redirect before the app consumes the fragment.
    const arrival = page.waitForEvent('framenavigated', (frame) => frame.url().startsWith(app))
      .then((frame) => new URL(frame.url()));
    await page.goto(base + '?demo=1&key=old#key=preferred&keep=1');
    assert.equal((await arrival).hash, '#key=preferred&keep=1');
    const sent = await request;
    assert.equal(sent.url(), app + '?demo=1');
    assert.equal(sent.headers().referer, undefined);
    await page.waitForFunction(() => window.__sdr?.frames > 1);
    assert.equal(new URL(page.url()).hash, '#keep=1');
  });

  await step('the navbar is one row in both languages at 1024 and 1280 px, with room to type a search', async () => {
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ['', 'cs/', 'stations/', 'cs/stations/', 'guides/hardware/', 'cs/guides/hardware/']) {
        await open(route);
        const n = await L(() => ({ height: document.querySelector('header nav').offsetHeight,
          wrapped: [...document.querySelectorAll('#site-menu > ul > li > :is(a, button)')].filter((a) => a.offsetHeight > 46).map((a) => a.textContent),
          over: document.documentElement.scrollWidth - innerWidth, search: (document.getElementById('entity-search') || {}).offsetWidth }));
        assert.ok(n.height <= 64 && !n.wrapped.length && n.over <= 0, `${route} ${width}px: ${JSON.stringify(n)}`);
        if (n.search !== undefined) assert.ok(n.search >= 160, `${route} ${width}px: a search field of ${n.search}px`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step('the 404 page leads home from any depth, with the site\'s shell and stylesheet', async () => {
    await open('deep/er/still/');
    const home = await page.$$eval('header a[href], main a[href]', (a) => a.map((x) => x.getAttribute('href')));
    assert.ok(home.includes(BASE_PATH), `a link home: ${home.slice(0, 4)}`);
    assert.ok(await L(() => getComputedStyle(document.querySelector('nav')).position === 'fixed'), 'the stylesheet applies');
    await page.click(`main a[href="${BASE_PATH}"]`);
    await page.waitForFunction(() => window.WaveglassLanding);
    assert.equal(page.url(), base, 'it opened the landing');
  });

  for (const theme of ['light', 'dark']) {
    await step(`phone, ${theme}: 44 px targets, 16 px text, no sideways scroll, tokens not gray, the menu opens and closes, axe`, async () => {
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      if (page.url() === 'about:blank') await open(''); // a blank page has no storage for the theme
      for (const [route, what] of PAGES) {
        await L((t) => localStorage.setItem('color-theme', t), theme);
        await open(route);
        assert.equal(await L(() => document.documentElement.classList.contains('dark')), theme === 'dark', `${what}: the theme`);
        const m = await L(measure);
        assert.deepEqual(m.small, [], `${what}: targets under 44 px`);
        assert.ok(m.body >= 16 && m.dominant >= 16, `${what}: body ${m.body} px, dominant text ${m.dominant} px`);
        assert.ok(m.over <= 0, `${what}: scrolls sideways by ${m.over} px`);
        assert.deepEqual(m.gray, [], `${what}: raw gray classes`);
        assert.ok(m.tokens > 5, `${what}: ${m.tokens} Flowbite 4 token classes`);
        assert.ok(m.alpine, `${what}: Alpine with $store.theme and x-data`);
        // the menu: the radio's opens its sidebar; every other page its collapsed menu
        const [button, menu] = route.endsWith('app/') ? ['#toggleSidebarMobile', '#sidebar'] : ['[data-collapse-toggle="site-menu"]', '#site-menu'];
        assert.equal(await page.isVisible(menu), false, `${what}: the menu starts closed`);
        await page.click(button);
        await page.waitForSelector(menu, { state: 'visible' });
        assert.equal(await page.getAttribute(button, 'aria-expanded'), 'true', `${what}: the button says it is open`);
        // what the open menu offers a thumb: the radio's whole sidebar, scrolled through
        // (one pane of it at a time)
        for (const kind of route.endsWith('app/') ? await page.$$eval('#rail [data-pane-open]', (l) => l.map((b) => b.dataset.paneOpen)).then((l) => [...l.slice(1), l[0]]) : [null]) {
          if (kind) await pane(page, kind);
          const inMenu = await L(measure, menu);
          assert.deepEqual(inMenu.small, [], `${what}: targets under 44 px in the open menu, ${kind || 'whole'}`);
        }
        await page.click(button);
        await page.waitForSelector(menu, { state: 'hidden' });
        await page.addScriptTag({ content: axe });
        const v = await L(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
          .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));
        assert.deepEqual(v, [], `${what} 390 ${theme}`);
        if (route === '') await page.screenshot({ path: path.join(OUT, `site-390-${theme}.png`) });
      }
    });

    if (theme === 'light') await step('the radio on a narrow phone, with a long status and a wide font: every button of the navbar in view, no sideways scroll', async () => {
      for (const route of ['app/', 'cs/app/']) {
        await open(route);
        for (const width of [390, 360, 320]) {
          await page.setViewportSize({ width, height: 700 });
          // the charts follow the window a moment later
          await page.waitForFunction((w) => [...document.querySelectorAll('canvas')].every((c) => c.getBoundingClientRect().right <= w), width, { timeout: 5000 });
          const got = await L(() => {
            // a fixed navbar is cut, not scrolled: scrollWidth says nothing about it
            for (const el of document.querySelectorAll('body *')) el.style.fontFamily = 'Verdana, "DejaVu Sans", sans-serif';
            document.getElementById('conn-badge').textContent = 'reconnecting: the server ended the IQ stream';
            document.getElementById('squelch-state').textContent = document.documentElement.lang === 'cs' ? 'otevřený' : 'closed';
            // the receiver's own squelch, shut: it says why and has a button
            for (const id of ['squelch-why', 'btn-unsquelch']) document.getElementById(id).hidden = false;
            document.getElementById('squelch-said').hidden = true;
            const over = document.documentElement.scrollWidth - innerWidth;
            return { over, wide: over <= 0 ? [] : [...document.querySelectorAll('main *')].filter((x) => x.getBoundingClientRect().right > innerWidth).map((x) => `${x.id || x.tagName} ${Math.round(x.getBoundingClientRect().right)}`),
              cut: [...document.querySelectorAll('nav.fixed a, nav.fixed button')].filter((x) => x.getBoundingClientRect().right > innerWidth).map((x) => x.id) };
          });
          assert.ok(got.over <= 0 && !got.cut.length, `${route} at ${width} px: ${JSON.stringify(got)}`);
        }
      }
    });

    await step(`desktop, ${theme}: no menu button, the links and the footer's columns in view, axe`, async () => {
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      const audit = async (view) => {
        await page.addScriptTag({ content: axe });
        const v = await L(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
          .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));
        assert.deepEqual(v, [], `${view} 1280 ${theme}`);
      };
      await page.setViewportSize({ width: 1280, height: 900 });
      for (const [route, what] of PAGES) {
        await L((t) => localStorage.setItem('color-theme', t), theme);
        await open(route);
        if (route.endsWith('app/')) {
          if (await page.isVisible('#receiver #hearing')) await page.click('#fm-layout');
          await page.waitForSelector('#frame-spectrum #hearing');
          assert.ok(await page.isVisible('#sidebar #bands-list'), what + ' FM: the tree of bands in view');
          const fm = await L(measure);
          assert.ok(fm.over <= 0, what + ' FM');
          assert.ok(fm.footerColumns >= 2, `${what} FM: ${fm.footerColumns} footer columns side by side`);
          await audit(what + ' FM');
          await page.click('#fm-layout');
          await page.waitForSelector('#receiver #hearing');
        }
        const m = await L(measure);
        assert.ok(m.over <= 0, `${what}: scrolls sideways by ${m.over} px`);
        assert.ok(m.footerColumns >= 2, `${what}: ${m.footerColumns} footer columns side by side`);
        const home = await page.$$eval('header a[href], nav.fixed a[href]', (a) => a.map((x) => x.href));
        assert.ok(home.some((h) => h === SITE || h === base || h === `${base}cs/` || h === `${SITE}cs/` || h.endsWith('#top')), `${what}: a link home`);
        if (route.endsWith('app/')) {
          assert.equal(await page.isVisible('#toggleSidebarMobile'), false, `${what}: no menu button`);
          assert.ok(await page.isVisible('#sidebar'), `${what}: the sidebar in view`);
        } else {
          assert.equal(await page.isVisible('[data-collapse-toggle="site-menu"]'), false, `${what}: no menu button`);
          assert.ok((await page.$$eval('#site-menu a[href]', (a) => a.filter((x) => x.offsetParent).length)) >= 4, `${what}: the links in view`);
        }
        await audit(what);
        if (route === 'stations/99-1-mhz/') await page.screenshot({ path: path.join(OUT, `site-1280-${theme}.png`) });
      }
      await L(() => localStorage.removeItem('color-theme'));
    });
  }

  await step('the theme toggle is Alpine: it flips html.dark on every type of page, keeps it across a reload, and back', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    for (const [route, what] of PAGES) {
      await L(() => localStorage.removeItem('color-theme'));
      await open(route);
      assert.equal(await L(() => document.documentElement.classList.contains('dark')), false, `${what}: the system's light`);
      await page.click('#theme-toggle');
      assert.equal(await L(() => [document.documentElement.classList.contains('dark'), localStorage.getItem('color-theme'),
        Alpine.store('theme').dark].join()), 'true,dark,true', `${what}: dark`);
      await open(route);
      assert.equal(await L(() => document.documentElement.classList.contains('dark')), true, `${what}: dark after a reload`);
      assert.equal(await page.getAttribute('#theme-toggle', 'aria-pressed'), 'true', `${what}: the toggle says so`);
      await page.click('#theme-toggle');
      assert.equal(await L(() => localStorage.getItem('color-theme')), 'light', `${what}: back to light`);
    }
    await L(() => localStorage.removeItem('color-theme'));
  });

  await step('the radio says so when no signal stands out in a band (Wi-Fi, where no station is on the air)', async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open('app/?f=2437.000&m=wfm');
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.freq === 2437e6, null, { timeout: 15000 });
    await page.waitForFunction(() => /No signal stands 8 dB above the noise floor/.test(document.getElementById('signals-list').textContent),
      null, { timeout: 15000 });
    assert.equal(await page.textContent('#signals-count'), '0');
  });

  await step('no console errors', async () => {
    // the 404 page itself is a 404 response, which Chrome logs as a failed load; nothing else may
    const left = consoleErrors.filter((m) => !/\/(no\/such\/page|deep\/er\/still)\/: Failed to load resource: the server responded with a status of 404/.test(m));
    assert.deepEqual(left, [], JSON.stringify(left).slice(0, 600));
  });

  if (coverage) {
    const reading = await coverage.stop();
    fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(reading));
    console.log(`coverage: ${Object.keys(reading).join(', ')} -> ${process.env.WG_COVERAGE}`);
  }
  await browser.close();
  server.close();
  console.log(results.join('\n'));
  console.log(failures ? `site: ${failures} failed` : `site: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

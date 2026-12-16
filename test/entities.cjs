// End-to-end test of the entity pages (rule project.every-entity-has-a-page) in a real browser
// (Chrome via playwright-core), against the static site scripts/build.mjs writes.
//
//   node test/entities.cjs [--url http://127.0.0.1:8076/] [--sample <n per kind>] [--chrome <path>]
//                          [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran (scripts/coverage.mjs)
//
// Every route the sitemap lists (or the first n of each kind) loads and mounts its components
// (each chart drawn at full width, each table with its rows), with its canonical address,
// OpenGraph and JSON-LD, and no console error; the links of a page of each kind resolve; a chart's
// bar, a table's filter and sort, maximize and the search work and keep their state in the
// address; the theme; a newer build is announced; every link into the radio opens it at the state
// it names; axe (WCAG 2.2 A and AA) and no sideways scroll at 390 and 1280 px, light and dark;
// each guide's figure loaded only near the view, driven (a slider, a mode, a node clicked,
// maximize, Escape, a reload restoring it from the address, the theme), and axe with it drawn.
// Exit 0 pass, 1 fail, 4 disk guard.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const URL = flag('--url', 'http://127.0.0.1:8076/');
const SAMPLE = Number(flag('--sample', 0));
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const SITE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).homepage;
const MIN_FREE = Number(process.env.MIN_FREE_GIB || 2);
const freeGiB = () => { const s = fs.statfsSync(__dirname); return (s.bavail * s.bsize) / 2 ** 30; };
if (freeGiB() < MIN_FREE) { console.error(`entities: ${freeGiB().toFixed(1)} GiB free, under ${MIN_FREE}`); process.exit(4); }

const results = [];
let failures = 0;
async function step(name, fn) {
  try { await fn(); results.push(`ok   ${name}`); }
  catch (e) {
    failures += 1;
    results.push(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 6).join(' ')}`);
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${page.url()}: ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()}: ${e.message}`));
  const L = (expr, arg) => page.evaluate(expr, arg);
  const at = (p) => new globalThis.URL(p, URL).href;
  const hashParams = () => new URLSearchParams((new globalThis.URL(page.url()).hash.split('?')[1]) || '');
  const ready = () => page.waitForFunction(() => window.WaveglassEntity && window.WaveglassEntity.ready, null, { timeout: 15000 });

  // The routes, as production lists them: the sitemap, every entity and catalogue (the landing and
  // the radio have their own tests), the first n of each kind with --sample.
  const sitemap = await (await page.request.get(at('sitemap.xml'))).text();
  const all = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, '')).filter((p) => p && p !== 'app/');
  const byKind = new Map();
  for (const p of all) byKind.set(p.split('/')[0], [...(byKind.get(p.split('/')[0]) || []), p]);
  const routes = SAMPLE ? [...byKind.values()].flatMap((ps) => ps.slice(0, SAMPLE + 1)) : all;
  const firstOfKind = [...byKind.values()].map((ps) => ps[1] || ps[0]);

  await step('the sitemap lists a catalogue and the entities of every kind', async () => {
    const index = await (await page.request.get(at('api/index.json'))).json();
    assert.deepEqual([...byKind.keys()].sort(), index.kinds.map((k) => `${k.api.split('/').pop().replace('.json', '')}`).sort());
    for (const k of index.kinds) {
      const plural = k.api.split('/').pop().replace('.json', '');
      assert.equal(byKind.get(plural).length, k.count + 1, `${plural}: a catalogue and ${k.count} pages`);
    }
  });

  await step('the landing links every kind and every entity to its page', async () => {
    const index = await (await page.request.get(at('api/index.json'))).json();
    await page.goto(URL);
    const hrefs = await page.$$eval('#entity-kinds a', (a) => a.map((x) => x.href));
    const total = index.kinds.reduce((n, k) => n + k.count, 0);
    assert.equal(hrefs.length, total + index.kinds.length, 'a link per catalogue and per entity');
    assert.deepEqual([...hrefs].sort(), all.map((p) => at(p)).sort(), 'the very routes the sitemap lists');
  });

  await step('every route loads and mounts its components, with its canonical address, OpenGraph and JSON-LD', async () => {
    for (const route of routes) {
      await page.goto(at(route));
      await ready();
      const got = await L(() => {
        const meta = (sel) => document.querySelector(sel).getAttribute('content');
        const charts = [...document.querySelectorAll('[data-chart]')].map((el) => {
          const c = echarts.getInstanceByDom(el);
          return c ? Math.min(c.getWidth(), c.getHeight() * 2) : 0;
        });
        const tables = [...document.querySelectorAll('[data-table]')].map((el) => ({
          rows: el.querySelectorAll('tbody tr').length, said: el.querySelector('[data-table-count]').textContent }));
        const ld = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
        return { h1: document.querySelector('h1').textContent.trim(), canonical: document.querySelector('link[rel="canonical"]').href,
          og: meta('meta[property="og:url"]'), title: meta('meta[property="og:title"]'), ld, charts, tables,
          components: document.querySelectorAll('[data-component]').length };
      });
      assert.ok(got.h1, `${route}: a title`);
      assert.equal(got.canonical, SITE + route, `${route}: canonical`);
      assert.equal(got.og, SITE + route, `${route}: og:url`);
      assert.equal(got.title, got.h1, `${route}: og:title`);
      assert.equal(got.ld['@graph'][0]['@id'], SITE + route, `${route}: JSON-LD`);
      assert.equal(got.ld['@graph'][1].itemListElement.length, route.split('/').filter(Boolean).length + 1, `${route}: breadcrumbs`);
      assert.ok(got.components >= 2, `${route}: ${got.components} components`);
      for (const w of got.charts) assert.ok(w > 200, `${route}: a chart drawn ${w} px (the lesser of its width and twice its height)`);
      for (const t of got.tables) assert.equal(t.said, `${t.rows} shown`, `${route}: the table says its rows`);
    }
    assert.ok(routes.length >= byKind.size * 2, `${routes.length} routes`);
  });

  await step('every link and image of a page of each kind resolves', async () => {
    const checked = new Map();
    for (const route of [...byKind.keys()].map((k) => `${k}/`).concat(firstOfKind)) {
      await page.goto(at(route));
      await ready();
      const links = await page.$$eval('a[href], img[src], link[rel="stylesheet"], script[src]', (els) => els.map((e) => e.href || e.src));
      const base = new globalThis.URL(URL);
      for (const href of links) {
        const u = new globalThis.URL(href);
        if (u.origin !== base.origin) continue;
        const key = u.origin + u.pathname + u.search;
        if (!checked.has(key)) checked.set(key, (await page.request.get(key)).status());
        assert.ok(checked.get(key) < 400, `${route}: ${key} ${checked.get(key)}`);
        const id = decodeURIComponent(u.hash.slice(1).split('?')[0]);
        if (id && u.pathname === new globalThis.URL(page.url()).pathname) assert.ok(await page.$(`[id="${id}"]`), `${route}: #${id}`);
      }
    }
    assert.ok(checked.size >= 20, `${checked.size} addresses checked`);
  });

  await step('a catalogue\'s table filters and sorts, and both live in the address', async () => {
    await page.goto(at('stations/'));
    await ready();
    const rows = await page.locator('#stations-table tbody tr').count();
    await page.fill('[data-table-search="stations-table"]', 'nfm');
    assert.equal(await page.locator('#stations-table tbody tr:not([hidden])').count(), 1);
    assert.equal(await page.textContent('[data-table-count="stations-table"]'), `1 of ${rows} shown`);
    assert.equal(hashParams().get('q'), 'nfm');
    await page.fill('[data-table-search="stations-table"]', '');
    assert.equal(hashParams().get('q'), null);
    // the columns: name, frequency, kind, level, tone; the level sorts as numbers
    const head = await page.$$eval('#stations-table thead th', (th) => th.map((x) => x.textContent.replace('↕', '').trim().toLowerCase()));
    const level = head.indexOf('level dbfs');
    const kind = head.indexOf('kind');
    assert.ok(level > 0 && kind > 0, head.join(', '));
    const column = (i) => page.$$eval(`#stations-table tbody tr > :nth-child(${i + 1})`, (c) => c.map((x) => x.dataset.sortValue));
    await page.click(`#stations-table [data-sort="${level}"]`);
    const levels = (await column(level)).map(Number);
    assert.ok(levels.every((v) => Number.isFinite(v)), levels.join());
    assert.deepEqual(levels, [...levels].sort((a, b) => a - b), 'ascending by level');
    assert.equal(await page.getAttribute(`#stations-table thead th:nth-child(${level + 1})`, 'aria-sort'), 'ascending');
    await page.click(`#stations-table [data-sort="${level}"]`);
    assert.equal(await page.getAttribute(`#stations-table thead th:nth-child(${level + 1})`, 'aria-sort'), 'descending');
    assert.deepEqual((await column(level)).map(Number), [...levels].reverse(), 'descending by level');
    assert.equal(hashParams().get('sort'), `stations-table.${level}.desc`);
    await page.click(`#stations-table [data-sort="${kind}"]`); // text, by its letters
    const kinds = await column(kind);
    assert.deepEqual(kinds, [...kinds].sort((a, b) => a.localeCompare(b)));
    await page.goto(at(`stations/#?q=sim%20fm&sort=stations-table.${level}.asc`));
    await page.reload();
    await ready();
    assert.equal(await page.inputValue('[data-table-search="stations-table"]'), 'sim fm', 'the filter survives a reload');
    assert.equal(await page.getAttribute(`#stations-table thead th:nth-child(${level + 1})`, 'aria-sort'), 'ascending', 'so does the sort');
  });

  await step('a chart\'s bar opens the page it stands for, and the station in focus is highlighted', async () => {
    await page.goto(at('stations/99-1-mhz/'));
    await ready();
    const props = JSON.parse(await page.textContent('#station-levels-props'));
    assert.equal(props.categories[props.highlight], '99.1 MHz');
    const target = at(`stations/99-1-mhz/${props.hrefs[0]}`);
    // the navigation is caught before it leaves, so this document's coverage stays readable
    const isTarget = (u) => u.href === target;
    await page.route(isTarget, (route) => route.abort('aborted'));
    try {
      const [req] = await Promise.all([page.waitForRequest((q) => q.url() === target, { timeout: 10000 }),
        L(() => echarts.getInstanceByDom(document.getElementById('station-levels')).trigger('click', { componentType: 'series', seriesIndex: 0, dataIndex: 0 }))]);
      assert.equal(req.url(), target);
    } finally {
      await page.unroute(isTarget);
    }
  });

  await step('maximize fills the viewport, survives a reload, and Escape restores and returns focus', async () => {
    await page.goto(at('stations/99-1-mhz/'));
    await ready();
    await page.click('[data-max="station-levels-frame"]');
    assert.equal(hashParams().get('max'), 'station-levels-frame');
    const box = await page.locator('#station-levels-frame').boundingBox();
    assert.ok(box.width >= 1430 && box.height >= 890, `${box.width}x${box.height}`);
    const chart = await page.locator('#station-levels').boundingBox();
    assert.ok(chart.height >= 600, `the chart fills it: ${chart.height} px high`);
    await page.reload();
    await ready();
    assert.ok(await L(() => document.getElementById('station-levels-frame').classList.contains('viz-max')), 'a deep link opens maximized');
    await page.keyboard.press('Escape');
    assert.equal(await L(() => document.getElementById('station-levels-frame').classList.contains('viz-max')), false);
    assert.equal(await L(() => document.activeElement.dataset.max), 'station-levels-frame');
    assert.equal(hashParams().get('max'), null);
    await page.click('[data-max="station-levels-frame"]');
    await page.click('[data-max="station-levels-frame"]');
    assert.equal(hashParams().get('max'), null, 'the button toggles it back');
  });

  await step('the search finds every kind, says when nothing matches, and opens a result', async () => {
    await page.goto(at('modes/wfm/'));
    await ready();
    const index = await (await page.request.get(at('search.json'))).json();
    for (const k of [...new Set(index.map((x) => x.k))]) {
      const x = index.find((y) => y.k === k);
      const hits = await L((t) => window.WaveglassEntity.find(t), x.t);
      assert.ok(hits.some((h) => h.p === x.p), `${k}: ${x.t}`);
    }
    await page.fill('#entity-search', 'sim fm 3');
    await page.waitForSelector('#entity-search-results a');
    const first = await page.getAttribute('#entity-search-results a', 'href');
    assert.equal(at(`modes/wfm/${first}`), at('stations/99-1-mhz/'));
    await page.fill('#entity-search', 'nothing is called this');
    await page.waitForFunction(() => /Nothing matches/.test(document.getElementById('entity-search-results').textContent));
    await page.keyboard.press('Escape');
    assert.ok(await L(() => document.getElementById('entity-search-results').classList.contains('hidden')), 'Escape closes it');
    await page.fill('#entity-search', '');
    await page.waitForFunction(() => /Type to search/.test(document.getElementById('entity-search-results').textContent));
  });

  await step('the theme toggle switches the page and redraws the charts, and is remembered', async () => {
    await page.goto(at('bands/'));
    await ready();
    const was = await L(() => document.documentElement.classList.contains('dark'));
    const bar = () => L(() => echarts.getInstanceByDom(document.getElementById('band-centres')).getOption().series[0].itemStyle.color);
    const before = await bar();
    await page.click('#theme-toggle');
    assert.equal(await L(() => document.documentElement.classList.contains('dark')), !was);
    assert.equal(await L(() => localStorage.getItem('color-theme')), was ? 'light' : 'dark');
    assert.equal(await L(() => Alpine.store('theme').dark), !was, 'the Alpine store follows');
    assert.notEqual(await bar(), before, 'the chart redrew in the other palette');
    await page.click('#theme-toggle');
    await page.evaluate(() => localStorage.removeItem('color-theme'));
  });

  await step('an open page announces a newer build when the site serves one', async () => {
    await page.goto(at('features/'));
    await ready();
    assert.equal(await L(() => window.WaveglassEntity.checkRevision()), false, 'this build is the one served');
    assert.ok(await page.isHidden('#entity-newer'));
    const rev = (u) => u.pathname.endsWith('/revision.txt');
    await page.route(rev, (route) => route.fulfill({ status: 200, contentType: 'text/plain', body: `${'f'.repeat(40)}\n` }));
    try {
      await L(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('#entity-newer', { state: 'visible' });
      assert.match(await page.textContent('#entity-newer'), /A newer build of this site is served/);
    } finally {
      await page.unroute(rev);
    }
  });

  await step('every link into the radio opens it at the state it names, with no refusal', async () => {
    const hrefs = [];
    for (const route of firstOfKind) {
      await page.goto(at(route));
      await ready();
      hrefs.push(...await page.$$eval('a[href*="app/?"]', (a) => a.map((x) => x.href)));
    }
    assert.ok(hrefs.length >= 3, `${hrefs.length} links into the radio`);
    for (const href of [...new Set(hrefs)]) {
      const q = new globalThis.URL(href).searchParams;
      await page.goto(href);
      await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.__sdr.frames > 1, null, { timeout: 20000 });
      const p = await L(() => window.__sdr.params);
      if (q.has('listen')) assert.equal(p.listen, Math.round(parseFloat(q.get('listen')) * 1e6), `${href}: the station`);
      if (q.has('m')) assert.equal(p.mode, q.get('m'), `${href}: the mode`);
      if (q.has('f')) assert.equal(p.freq, Math.round(parseFloat(q.get('f')) * 1e6), `${href}: the centre`);
      assert.equal(await page.isVisible('#tune-error'), false, `${href}: the radio refused it`);
    }
  });

  await step('every guide\'s figure loads on use and is driven, its state in the address', async () => {
    const guides = all.filter((p) => p.startsWith('guides/') && p !== 'guides/');
    assert.equal(guides.length, (await (await page.request.get(at('api/guides.json'))).json()).items.length, 'every guide');
    const drawn = (id) => L((x) => Number(document.getElementById(x).dataset.drawn || 0), id);
    const redrawn = (id, n) => page.waitForFunction(([x, k]) => Number(document.getElementById(x).dataset.drawn || 0) > k, [id, n], { timeout: 15000 });
    const out = async () => Object.fromEntries(await page.$$eval('[data-fig-out]', (o) => o.map((x) => [x.dataset.figOut, x.textContent])));
    const props = (id) => L((x) => JSON.parse(document.getElementById(`${x}-props`).textContent), id);
    let far = 0;
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of guides) {
      await page.goto(at(route));
      await ready();
      const id = await page.getAttribute('[data-figure]', 'id');
      const kind = await page.getAttribute('[data-figure]', 'data-figure');
      // ECharts loads only when the figure comes near the view
      if (await L((x) => document.getElementById(`${x}-frame`).getBoundingClientRect().top > innerHeight + 200, id)) {
        far += 1;
        assert.equal(await L(() => typeof window.echarts), 'undefined', `${route}: no ECharts before the figure is near`);
        assert.equal(await drawn(id), 0, `${route}: not drawn yet`);
      }
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      await redrawn(id, 0);
      assert.ok(await L((x) => echarts.getInstanceByDom(document.getElementById(x)).getWidth() > 300, id), `${route}: drawn across the width`);
      let n = await drawn(id);
      const p = await props(id);
      if (kind === 'fm') {
        const was = await out();
        await page.focus('[data-fig-control="dev"]');
        await page.keyboard.press('ArrowRight');
        await redrawn(id, n);
        const dev = Number(await page.inputValue('[data-fig-control="dev"]'));
        const tone = Number(await page.inputValue('[data-fig-control="tone"]'));
        assert.equal(hashParams().get('dev'), String(dev));
        assert.equal((await out()).carson, `${((2 * (dev * 1000 + tone)) / 1000).toFixed(1)} kHz`, 'Carson\'s rule');
        assert.notEqual((await out()).beta, was.beta);
        assert.equal(await page.textContent('[data-fig-val="dev"]'), `${dev} kHz`);
      } else if (kind === 'topology') {
        await page.click('label:has(input[data-fig-control="mode"][value="pages"])');
        await redrawn(id, n);
        assert.equal(hashParams().get('mode'), 'pages');
        assert.equal((await out()).edges, String(p.edges.filter((e) => e.modes.includes('pages')).length));
      } else if (kind === 'dag') {
        await page.click('label:has(input[data-fig-control="path"][value="nfm"])');
        await redrawn(id, n);
        assert.equal(hashParams().get('path'), 'nfm');
        const path = (await out()).path;
        assert.match(path, /FM discriminator/);
        assert.doesNotMatch(path, /AM envelope/);
      } else if (kind === 'gain') {
        const fast = String(Math.max(...p.sources.server.rates));
        await page.selectOption('[data-fig-control="rate"]', fast);
        await redrawn(id, n);
        n = await drawn(id);
        assert.equal(hashParams().get('rate'), fast);
        await page.click('label:has(input[data-fig-control="src"][value="usb"])');
        await redrawn(id, n);
        n = await drawn(id);
        assert.equal(await page.inputValue('[data-fig-control="rate"]'), String(p.rate), 'WebUSB has no such rate: back to the default');
        assert.equal(hashParams().get('rate'), String(p.rate));
        assert.ok(await page.$eval(`[data-fig-control="rate"] option[value="${fast}"]`, (o) => o.disabled));
        const fft = String(Math.max(...p.ffts));
        await page.selectOption('[data-fig-control="fft"]', fft);
        await redrawn(id, n);
        n = await drawn(id);
        await page.focus('[data-fig-control="lna"]');
        await page.keyboard.press('ArrowRight');
        await redrawn(id, n);
        n = await drawn(id);
        await page.click('label:has(input[data-fig-control="amp"])');
        await redrawn(id, n);
        const lna = Number(await page.inputValue('[data-fig-control="lna"]'));
        assert.equal(lna, p.lna.value + p.lna.step, 'one step up');
        assert.equal(hashParams().get('amp'), '1');
        assert.equal((await out()).total, `${lna + p.vga.value + p.amp_db} dB`);
        assert.equal((await out()).rbw, `${(p.rate / Number(fft) / 1e3).toFixed(2)} kHz`);
      }
      // maximize, a reload restores every control, Escape restores the page
      const state = await out();
      await page.click(`[data-max="${id}-frame"]`);
      assert.equal(hashParams().get('max'), `${id}-frame`);
      const tall = await page.locator(`#${id}`).boundingBox();
      assert.ok(tall.height >= 500, `${route}: the figure fills the screen, ${tall.height} px high`);
      await page.reload();
      await ready();
      await redrawn(id, 0);
      assert.deepEqual(await out(), state, `${route}: the address restores the figure`);
      assert.ok(await L((x) => document.getElementById(`${x}-frame`).classList.contains('viz-max'), id));
      await page.keyboard.press('Escape');
      assert.equal(await L((x) => document.getElementById(`${x}-frame`).classList.contains('viz-max'), id), false);
      assert.equal(hashParams().get('max'), null);
      // the theme redraws a drawn figure in the other palette
      n = await drawn(id);
      await page.click('#theme-toggle');
      await redrawn(id, n);
      await page.click('#theme-toggle');
      await page.evaluate(() => localStorage.removeItem('color-theme'));
      if (kind === 'topology') {
        // a node opens its page: a real click on the radio host
        await page.locator(`#${id}`).scrollIntoViewIfNeeded();
        const at2 = await L((x) => {
          const c = echarts.getInstanceByDom(document.getElementById(x));
          const d = c.getOption().series[0].data.find((y) => y.id === 'server');
          const [px, py] = c.convertToPixel({ seriesIndex: 0 }, [d.x, d.y]);
          const box = document.getElementById(x).getBoundingClientRect();
          return { x: box.left + px, y: box.top + py, href: new URL(d.href, location.href).href };
        }, id);
        // caught before it leaves, last on this page, as the chart's bar is above
        const isTarget = (u) => u.href === at2.href;
        await page.route(isTarget, (r) => r.abort('aborted'));
        try {
          const [req] = await Promise.all([page.waitForRequest((q) => q.url() === at2.href, { timeout: 10000 }), page.mouse.click(at2.x, at2.y)]);
          assert.equal(req.url(), at2.href);
        } finally {
          await page.unroute(isTarget);
        }
      }
    }
    assert.ok(far >= 1, 'a figure far down the page loads only when it comes near');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('every guide at 390 and 1280 px, light and dark, its figure drawn: no sideways scroll, and axe finds no WCAG 2.2 AA violation', async () => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const guides = all.filter((p) => p.startsWith('guides/') && p !== 'guides/');
    for (const [w, h, theme] of [[1280, 900, 'light'], [1280, 900, 'dark'], [390, 844, 'light'], [390, 844, 'dark']]) {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const route of guides) {
        await page.evaluate((t) => localStorage.setItem('color-theme', t), theme);
        await page.goto(at(route));
        await ready();
        const id = await page.getAttribute('[data-figure]', 'id');
        await page.locator(`#${id}`).scrollIntoViewIfNeeded();
        await page.waitForFunction((x) => Number(document.getElementById(x).dataset.drawn || 0) > 0, id, { timeout: 15000 });
        const over = await L(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `${route} ${w}px ${theme}: the page scrolls sideways by ${over}px`);
        await page.addScriptTag({ content: axe });
        const v = await L(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
          .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));
        assert.deepEqual(v, [], `${route} ${w}px ${theme}`);
        await page.screenshot({ path: path.join(OUT, `guide-${route.split('/')[1]}-${w}-${theme}.png`), fullPage: true });
      }
    }
    await page.evaluate(() => localStorage.removeItem('color-theme'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('phone and desktop, light and dark: no sideways scroll, and axe finds no WCAG 2.2 AA violation', async () => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const sample = [...byKind.keys()].map((k) => `${k}/`).concat(firstOfKind);
    for (const [w, h, theme] of [[1280, 900, 'light'], [1280, 900, 'dark'], [390, 844, 'light'], [390, 844, 'dark']]) {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const route of sample) {
        await page.evaluate((t) => localStorage.setItem('color-theme', t), theme);
        await page.goto(at(route));
        await ready();
        assert.equal(await L(() => document.documentElement.classList.contains('dark')), theme === 'dark');
        const over = await L(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `${route} ${w}px ${theme}: the page scrolls sideways by ${over}px`);
        await page.addScriptTag({ content: axe });
        const v = await L(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
          .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));
        assert.deepEqual(v, [], `${route} ${w}px ${theme}`);
      }
      await page.screenshot({ path: path.join(OUT, `entity-${w}-${theme}.png`), fullPage: true });
    }
    await page.evaluate(() => localStorage.removeItem('color-theme'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('no console errors', async () => {
    // the radio, opened by a link, asks api/status, which the static site answers (no 404); a
    // navigation the test catches is reported as aborted
    const left = consoleErrors.filter((m) => !/ERR_ABORTED|ERR_FAILED/.test(m));
    assert.deepEqual(left, [], JSON.stringify(left).slice(0, 600));
  });

  if (coverage) {
    const reading = await coverage.stop();
    fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(reading));
    console.log(`coverage: ${Object.keys(reading).join(', ')} -> ${process.env.WG_COVERAGE}`);
  }
  await browser.close();
  console.log(results.join('\n'));
  console.log(failures ? `entities: ${failures} failed` : `entities: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

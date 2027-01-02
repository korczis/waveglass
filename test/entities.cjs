// End-to-end test of the entity pages (rule project.every-entity-has-a-page) in a real browser
// (Chrome via playwright-core), against the static site scripts/build.mjs writes.
//
//   node test/entities.cjs [--url http://127.0.0.1:8076/] [--sample <n per kind>] [--only <text>] [--chrome <path>]
//                          [--out test/.out] [--part <k>/<n>] [--route <text>]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran (scripts/coverage.mjs)
//   --route papers/     only the articles and exercises whose route holds this text, while one is written
//   --part 1/2          only this part of the work, by the rule of test/entity-parts.cjs; CI runs every part
//
// Every route the sitemap lists (or the first n of each kind) loads and mounts its components
// (each chart drawn at full width, each table with its rows), with its canonical address,
// OpenGraph and JSON-LD, and no console error; the links of a page of each kind resolve; a chart's
// bar, a table's filter and sort, maximize and the search work and keep their state in the
// address; the theme; a newer build is announced; every link into the radio opens it at the state
// it names; axe (WCAG 2.2 A and AA) and no sideways scroll at 390 and 1280 px, light and dark;
// each guide's figure loaded only near the view, driven (a slider, a mode, maximize, Escape, a
// reload restoring it from the address, the theme), and axe with it drawn; a node graph moved and
// zoomed by mouse, wheel, fingers, keys and buttons, a card clicked, a failed load tried again.
// Exit 0 pass, 1 fail, 4 disk guard.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { ours, patient } = require('./request.cjs');
const { chromium } = require('playwright-core');
const { APART, nobodyWaits } = require('./panes.cjs');
const { labWork, parsePart, share, takes, within } = require('./entity-parts.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const URL = flag('--url', 'http://127.0.0.1:8076/');
const SAMPLE = Number(flag('--sample', 0));
const STATIONS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sim', 'stations.json'), 'utf8')).stations.length;
const ONLY = flag('--only', ''); // the steps whose name holds this text, while one is worked on
const ROUTE = flag('--route', ''); // the articles whose route holds this text, while one is written
const PART = parsePart(flag('--part', '1/1'));
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const SITE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).homepage;
const MIN_FREE = Number(process.env.MIN_FREE_GIB || 2);
const freeGiB = () => { const s = fs.statfsSync(__dirname); return (s.bavail * s.bsize) / 2 ** 30; };
if (freeGiB() < MIN_FREE) { console.error(`entities: ${freeGiB().toFixed(1)} GiB free, under ${MIN_FREE}`); process.exit(4); }

const STEP_MS = 10 * 60000; // more than twice the longest step; one that hangs falls by its name, not with the whole job
const results = [];
let failures = 0;
let where = () => ''; // the page a step stands on
let doing = ''; // what a long step is at, told when it hangs
let stuck = async () => ''; // what the page's own script is at, when it answers nobody
const says = (line) => { results.push(line); console.log(line); };
let whole = 0; // the steps without a list, which the parts take in turn
let begin; // brings the page back to the width every step starts from
let end; // refuses a page that the step left open
// A step that takes `mine` runs in every part and judges mine(list), the part's share of what it walks;
// one that does not is a single part's.
async function step(name, fn) {
  if (!fn.length && !takes(whole++, PART)) return;
  if (ONLY && !name.includes(ONLY)) return;
  const [since, had] = [Date.now(), []];
  const mine = (list, weight) => { const own = share(list, PART, weight); had.push(`${own.length} of ${list.length}`); return own; };
  const took = () => `(${[...had, `${Math.round((Date.now() - since) / 1000)} s`].join(', ')})`;
  console.log(`     ${new Date().toISOString().slice(11, 19)} ${name}`);
  try { await within((async () => { await begin(); await fn(mine); await end(); })(), STEP_MS); says(`ok   ${name} ${took()}`); }
  catch (e) {
    failures += 1;
    const line = (/entities\.cjs:(\d+)/.exec(e.stack) || [])[1];
    says(`FAIL ${name} ${took()} (line ${line}, at ${where()}): ${e.message.split('\n').filter((l) => l.trim()).slice(0, 6).join(' ')}`);
    if (e.hangs) { console.log(`     it was at: ${doing || 'not said'}; ${await stuck()}`); console.log('entities: a step that hangs still holds the page, so the steps after it are not run'); process.exit(1); }
  }
}

(async () => {
  await ours(URL);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true,
    args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const consoleErrors = [];
  // a page of its own context, so its theme and its media are its own; its errors are kept
  const open = async (viewport = { width: 1440, height: 900 }) => {
    const context = await browser.newContext({ viewport });
    await nobodyWaits(context); // the app asks once, on its own, whether a real radio waits
    const p = patient(await context.newPage());
    p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${p.url()}: ${m.text()}`); });
    p.on('pageerror', (e) => consoleErrors.push(`${p.url()}: ${e.message}`));
    return p;
  };
  const page = await open();
  page.setDefaultTimeout(15000);
  where = () => page.url();
  // a script that never ends can still be paused from outside, and says then where it is
  const eye = await page.context().newCDPSession(page);
  await eye.send('Debugger.enable');
  stuck = () => new Promise((done) => {
    const alive = page.evaluate(() => 1).then(() => 'its page answers and runs no script', (e) => `its page is gone: ${e.message.split('\n')[0]}`);
    setTimeout(() => { alive.then(done); setTimeout(done, 1000, 'its page answers nobody and stands in no script: the browser itself'); }, 5000);
    eye.once('Debugger.paused', ({ callFrames }) => {
      done(`its page is in ${callFrames.slice(0, 12).map((c) => `${c.functionName || '?'} ${c.location.lineNumber}:${c.location.columnNumber}`).join(' < ')}`);
      eye.send('Debugger.resume').catch(() => {});
    });
    eye.send('Debugger.pause').catch(() => {});
  });
  // the step before may be another part's, so none may count on the width it left
  const [desk, now] = [page.viewportSize(), () => page.viewportSize()];
  begin = async () => { if (now().width !== desk.width || now().height !== desk.height) await page.setViewportSize(desk); };
  // a page left open lies in front of this one, which the browser then draws about once a second: the steps after it crawl
  end = async () => {
    const others = page.context().pages().filter((p) => p !== page);
    const left = others.map((p) => p.url());
    await Promise.all(others.map((p) => p.close()));
    assert.deepEqual(left, [], 'the step left a page open in front of the one that is judged');
  };
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const L = (expr, arg) => page.evaluate(expr, arg);
  const at = (p) => new globalThis.URL(p, URL).href;
  const hashParams = () => new URLSearchParams((new globalThis.URL(page.url()).hash.split('?')[1]) || '');
  const ready = (p = page) => p.waitForFunction(() => window.WaveglassEntity && window.WaveglassEntity.ready, null, { timeout: 15000 });
  // Every item judged, four at a time, each lane on a page of its own; the first failure is the step's.
  const LANES = 4;
  const each = async (items, fn, viewport) => {
    const queue = [...items];
    await Promise.all(Array.from({ length: Math.min(LANES, items.length) }, async () => {
      const p = await open(viewport);
      try { while (queue.length) await fn(p, queue.shift()); } finally { await p.context().close(); }
    }));
  };
  const LOOKS = [[1280, 900, 'light'], [1280, 900, 'dark'], [390, 844, 'light'], [390, 844, 'dark']];
  const axeOf = (p) => p.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));

  // The routes, as production lists them: the sitemap, every entity and catalogue (the landing and
  // the radio have their own tests), the first n of each kind with --sample.
  const sitemap = await (await page.request.get(at('sitemap.xml'))).text();
  const all = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, '')).filter((p) => p && p !== 'app/' && !p.startsWith('cs/'));
  const entities = all.filter((p) => p !== 'api/'); // the API is a page and no entity: test/site.cjs reads it
  // the same pages in Czech, at the same paths under cs/
  const czech = (ps) => ps.map((p) => `cs/${p}`);
  const byKind = new Map();
  for (const p of all) byKind.set(p.split('/')[0], [...(byKind.get(p.split('/')[0]) || []), p]);
  const routes = SAMPLE ? [...byKind.values()].flatMap((ps) => ps.slice(0, SAMPLE + 1)) : all;
  const firstOfKind = [...byKind.values()].map((ps) => ps[1] || ps[0]);

  await step('the sitemap lists a catalogue and the entities of every kind', async () => {
    const index = await (await page.request.get(at('api/index.json'))).json();
    assert.deepEqual([...byKind.keys()].filter((k) => k !== 'api').sort(), index.kinds.map((k) => `${k.api.split('/').pop().replace('.json', '')}`).sort());
    for (const k of index.kinds) {
      const plural = k.api.split('/').pop().replace('.json', '');
      assert.equal(byKind.get(plural).length, k.count + 1, `${plural}: a catalogue and ${k.count} pages`);
    }
  });

  await step('the landing links every kind and every entity to its page', async () => {
    const index = await (await page.request.get(at('api/index.json'))).json();
    await page.goto(URL);
    // a long kind shows its first members and one more link, to its catalogue; the page keeps every link
    const phone = await page.$$eval('#entity-kinds li[data-all] a', (a) => a.map((x) => x.href));
    const hrefs = await page.$$eval('#entity-kinds :not([data-all]) > a', (a) => a.map((x) => x.href));
    assert.ok(phone.length && phone.every((h) => index.kinds.some((k) => h.endsWith(`/${k.api.split('/').pop().replace('.json', '')}/`))), `catalogues: ${phone}`);
    const total = index.kinds.reduce((n, k) => n + k.count, 0);
    assert.equal(hrefs.length, total + index.kinds.length, 'a link per catalogue and per entity');
    assert.deepEqual([...hrefs].sort(), entities.map((p) => at(p)).sort(), 'the very routes the sitemap lists');
  });

  await step('every route loads and mounts its components, with its canonical address, OpenGraph and JSON-LD', async (mine) => {
    await each(mine([...routes, ...czech(routes)]), async (p, route) => {
      await p.goto(at(route));
      await ready(p);
      const got = await p.evaluate(() => {
        const meta = (sel) => document.querySelector(sel).getAttribute('content');
        const charts = [...document.querySelectorAll('[data-chart]')].map((el) => {
          const c = echarts.getInstanceByDom(el);
          return c ? Math.min(c.getWidth(), c.getHeight() * 2) : 0;
        });
        const tables = [...document.querySelectorAll('[data-table]')].map((el) => ({
          rows: el.querySelectorAll('tbody tr').length, said: el.querySelector('[data-table-count]')?.textContent ?? null })); // a few rows are not counted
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
      const trail = got.ld['@graph'][1].itemListElement.length;
      const flat = route.replace(/^cs\//, '').split('/').filter(Boolean).length + 1;
      if (/^(?:cs\/)?(?:modulations|signals)\/./.test(route)) assert.ok(trail >= flat, `${route}: breadcrumbs through its families`);
      else assert.equal(trail, flat, `${route}: breadcrumbs`);
      assert.ok(got.components >= 2, `${route}: ${got.components} components`);
      for (const w of got.charts) assert.ok(w > 200, `${route}: a chart drawn ${w} px (the lesser of its width and twice its height)`);
      for (const t of got.tables) assert.equal(t.said, t.rows < 8 ? null : route.startsWith('cs/') ? `zobrazeno ${t.rows}` : `${t.rows} shown`, `${route}: the table says its rows`);
    });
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
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(at('stations/99-1-mhz/'));
    await ready();
    const props = JSON.parse(await page.textContent('#station-levels-props'));
    assert.equal(props.categories[props.highlight], '99.1 MHz');
    const target = at(`stations/99-1-mhz/${props.hrefs[0]}`);
    // Aborting a request after navigation discards the original coverage in Chromium.
    // Keep the first click in this document, then follow the same link normally.
    const chart = page.locator('#station-levels');
    await chart.scrollIntoViewIfNeeded();
    const position = await chart.evaluate(el => {
      const plot = window.echarts.getInstanceByDom(el);
      const bar = plot.getModel().getSeriesByIndex(0).getData().getItemLayout(0);
      window.navigation.addEventListener('navigate', e => {
        window.destination = e.destination.url;
        e.preventDefault();
      }, { once: true });
      return { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 };
    });
    await chart.click({ position });
    await page.waitForFunction(() => window.destination !== undefined);
    assert.equal(await L(() => window.destination), target);
    if (coverage) await coverage.keep();
    await Promise.all([page.waitForURL(target), chart.click({ position })]);
    await ready();
    assert.equal(page.url(), target);
    await page.emulateMedia({ reducedMotion: null });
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
    await page.fill('#entity-search', 'sim fm 3');
    if (coverage) await coverage.keep(); // the page's counts, before it is left
    await page.click('#entity-search-results a');
    await page.waitForURL(at('stations/99-1-mhz/'));
    await ready();
  });

  await step('in Czech the page is Czech where its scripts speak too: search, tables, a chart, a guide\'s figures; the switch keeps the page and its state', async () => {
    await page.goto(at('cs/stations/'));
    await ready(page);
    await page.fill('[data-table-search]', '99.1');
    assert.equal(await page.textContent('[data-table-count]'), `zobrazeno 1 z ${STATIONS}`);
    assert.equal(await L(() => echarts.getInstanceByDom(document.querySelector('[data-chart]')).getOption().series[0].name), 'Úroveň');
    const hits = await L(async () => { const found = await window.WaveglassEntity.find('vodopád'); return found.map((x) => x.p); });
    assert.ok(hits.includes('cs/stages/waterfall/'), hits.join());
    await L(() => window.WaveglassEntity.find('zzz'));
    assert.match(await page.textContent('#entity-search-results'), /Nic neodpovídá/);
    // the switch: the same page in English, its filter kept, and back
    const marked = () => L(() => { const e = document.getElementById('lang-button'); return [document.querySelector('#lang-menu [aria-current]').lang, e.getBoundingClientRect().height >= 44]; });
    assert.deepEqual(await marked(), ['cs', true]);
    // the menu: Escape closes it and gives the focus back, a click elsewhere closes it too
    const menu = () => L(() => [document.getElementById('lang-button').getAttribute('aria-expanded'), getComputedStyle(document.getElementById('lang-menu')).display !== 'none', document.activeElement.id]);
    // said to be open and seen in one go: Tab at once after Enter leads in, though no frame was drawn between them
    const noFrame = await L(async () => {
      const [frame, button] = [window.requestAnimationFrame, document.getElementById('lang-button')];
      const seen = async () => { button.click(); await new Promise((done) => setTimeout(done)); return [button.getAttribute('aria-expanded'), document.getElementById('lang-menu').checkVisibility()]; };
      window.requestAnimationFrame = () => 0;
      try { return [await seen(), await seen()]; } finally { window.requestAnimationFrame = frame; }
    });
    assert.deepEqual(noFrame, [['true', true], ['false', false]]);
    await page.click('#language button');
    await page.focus('#lang-switch');
    assert.deepEqual(await menu(), ['true', true, 'lang-switch']);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement.id === 'lang-button' && document.getElementById('lang-button').ariaExpanded === 'false');
    assert.deepEqual(await menu(), ['false', false, 'lang-button']);
    await page.click('#language button');
    await page.click('h1');
    await page.waitForFunction(() => getComputedStyle(document.getElementById('lang-menu')).display === 'none');
    await page.click('#language button');
    await page.click('#lang-switch');
    await page.waitForURL(at('stations/#?q=99.1'));
    await ready(page);
    assert.equal(await page.textContent('[data-table-count]'), `1 of ${STATIONS} shown`);
    assert.equal(await L(() => document.documentElement.lang), 'en');
    assert.deepEqual(await marked(), ['en', true]);
    await page.focus('#language button');
    await page.keyboard.press('Enter'); // by the keyboard as by a click, and Tab at once
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForURL(at('cs/stations/#?q=99.1'));
    // an ECharts figure and a node graph name what they draw in Czech
    await page.goto(at('cs/guides/principle/#?max=fm-frame'));
    await page.waitForFunction(() => document.querySelector('[data-figure="fm"][data-drawn]'), null, { timeout: 20000 });
    assert.deepEqual(await L(() => echarts.getInstanceByDom(document.querySelector('[data-figure="fm"]')).getOption().legend[0].data), ['vysláno', 'přečteno', 'spektrum']);
    await page.goto(at('cs/guides/topology/#?max=topology-frame'));
    await page.waitForFunction(() => document.querySelector('#topology[data-drawn]'), null, { timeout: 20000 });
    const names = await L(() => window.WaveglassEntity.figures.find((f) => f.props.nodes).props.nodes.map((n) => n.label));
    assert.ok(names.includes('Veřejné demo') || names.includes('Hostitel rádia: waveglass serve'), names.join());
  });

  await step('the radio in Czech: its controls, readings, messages and the explain view, links to the Czech pages, an agent answered in English, and the switch that keeps the tuning', async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(at('cs/app/?f=98.000&m=wfm&listen=99.1&explain=1'));
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && document.querySelector('#signals-list button'), null, { timeout: 20000 });
    const text = (id) => page.textContent(`#${id}`);
    assert.match(await text('btn-play'), /Poslech/);
    assert.equal(await text('conn-badge'), 'běží');
    assert.match(await text('smeter-text'), /^\+\d+ dB · -?\d+ dBFS$/);
    assert.match(await text('honesty'), /kreslí demo · .* · šumové dno -?[\d.]+ dBFS \(nekalibrováno\)/);
    assert.match(await text('bands-list'), /Letecké pásmo/);
    assert.match(await text('station-list'), /Zařízení\s*Simulované rádio \(na této stránce\)/);
    assert.match(await text('explain-chain'), /Blackmanovo-Harrisovo okno.*Kanálový filtr/s);
    assert.match(await text('explain-where'), /^Veřejné demo\.$/);
    assert.match(await text('explain-guides'), /Architektura: procesy a tok dat\s*otevře se: cesta WFM/);
    // no English sentence is left in what the page shows
    const left = await L(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const out = [];
      while (w.nextNode()) { const n = w.currentNode; if (!n.parentElement.closest('script,style,code,[translate="no"]') && /\b(the|with|and|its|this|is)\b/i.test(n.nodeValue)) out.push(n.nodeValue.trim().slice(0, 80)); }
      return out; });
    assert.deepEqual(left, [], 'English on the Czech radio');
    const links = await page.$$eval('a[data-entity][href]', (a) => a.map((x) => x.href).filter(Boolean));
    assert.ok(links.length > 20 && links.every((h) => h.startsWith(`${SITE}cs/`)), links.find((h) => !h.startsWith(`${SITE}cs/`)));
    // what the receiver refuses is told in Czech, and to an agent in English
    await L(() => { document.getElementById('in-freq').value = '9000'; document.getElementById('tune-form').requestSubmit(); });
    await page.waitForFunction(() => /frekvence musí ležet mezi \d+ a \d+ Hz/.test(document.getElementById('tune-error').textContent));
    assert.match(await L(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 9000 }).catch((e) => e.message)), /^freq must be within/);
    assert.equal(await L(() => window.WaveglassApp.AGENT.presets().some((b) => b.label === 'Airband')), true);
    // what fails is told in Czech too: audio that cannot start, a status that cannot be read
    await L(() => {
      const { createPlayer } = window.WaveglassAudio;
      window.WaveglassAudio.createPlayer = async () => { window.WaveglassAudio.createPlayer = createPlayer; throw new Error('the server ended the IQ stream'); };
      document.getElementById('btn-play').click();
      const find = document.querySelector;
      document.querySelector = function query(sel) { if (/revision/.test(sel)) { delete document.querySelector; throw new Error('not found'); } return find.call(this, sel); };
    });
    await page.locator('#tune-error', { hasText: /^zvuk selhal: server ukončil proud IQ$/ }).waitFor();
    await page.waitForFunction(() => document.getElementById('station-list').textContent === 'stav není k dispozici: nenalezeno', null, { timeout: 8000 });
    // the switch: the same radio in English, tuned as it was
    if (coverage) await coverage.keep();
    await L(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 97.7 }));
    await page.click('#language button');
    await page.click('#lang-switch');
    await page.waitForURL((u) => u.href.startsWith(at('app/?')) && u.searchParams.get('listen') === '97.7');
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1);
    assert.match(await text('btn-play'), /Listen/);
    assert.match(await page.getAttribute('#lang-switch', 'href'), /^\.\.\/cs\/app\/\?.*listen=97\.7/);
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
      await page.unroute(rev);
      await page.route(rev, (route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>503</h1>' }));
      // the browser itself reports the 503 this step asks for: that one line is taken off the list of errors
      const [told] = await Promise.all([page.waitForEvent('console', (m) => /status of 503/.test(m.text())),
        L(() => window.WaveglassEntity.checkRevision()).then((newer) => assert.equal(newer, false, 'an error page names no build'))]);
      consoleErrors.splice(consoleErrors.indexOf(`${page.url()}: ${told.text()}`), 1);
      assert.ok(await page.isHidden('#entity-newer'));
    } finally {
      await page.unroute(rev);
    }
  });

  await step('an address older than the page, with a column or a frame that is gone, still opens it', async () => {
    await page.goto('about:blank');
    await page.goto(at('stations/#?sort=stations-table.99.asc&max=entity-search'));
    await ready();
    assert.equal(await page.locator('.viz-max').count(), 0);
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

  await step('every static figure is in the page\'s language, its words inside the drawing and clear of each other', async () => {
    const files = new Set();
    for (const route of ['', ...all.filter((p) => p.startsWith('guides/') && p !== 'guides/')]) {
      await page.goto(at(`cs/${route}`));
      for (const src of await page.$$eval('img[src$=".svg"]', (a) => a.map((x) => x.src))) {
        assert.ok(src.startsWith(at('cs/figures/')), `${route}: ${src}`);
        files.add(src.split('/').pop());
      }
    }
    assert.ok(files.size >= 5, [...files].join());
    const drawing = await page.context().newPage(); // a blank page asks for nothing beside the drawing
    for (const f of files) {
      const [en, cs] = await Promise.all(['', 'cs/'].map(async (l) => (await page.request.get(at(`${l}figures/${f}`))).text()));
      assert.notEqual(en, cs, `${f}: the Czech drawing says what the English one does`);
      for (const svg of [en, cs]) {
        await drawing.setContent(`<body style="margin:0">${svg}`);
        assert.deepEqual(await drawing.evaluate(() => {
          const box = document.querySelector('svg').getBoundingClientRect();
          const words = [...document.querySelectorAll('text')].filter((e) => e.textContent.trim()).map((e) => ({ s: e.textContent, r: e.getBoundingClientRect() }));
          return words.flatMap((a, i) => [
            ...(a.r.left < box.left - 1 || a.r.right > box.right + 1 ? [`outside: ${a.s}`] : []),
            ...words.slice(i + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2
              && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 3).map((b) => `${a.s} over ${b.s}`)]);
        }), [], f);
      }
    }
    await drawing.close();
  });

  await step('the two ends of a drawn spectrum are named under its two ends, on a phone and on a desktop', async () => {
    for (const kind of ['bands', 'stations']) for (const width of [390, 1280]) {
      const path = all.find((p) => p.startsWith(`${kind}/`) && p !== `${kind}/`);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(at(path));
      const axis = page.locator('[data-axis]');
      const drawn = axis.locator('xpath=..').locator('svg');
      const [ends, picture, words] = [await Promise.all([0, 1].map((n) => axis.locator('span').nth(n).boundingBox())), await drawn.boundingBox(), await axis.locator('span').allTextContents()];
      assert.ok(await drawn.isVisible() && ends.every((x) => x && x.width > 0), `${path} ${width}px: the drawing and its ends are seen`);
      const [from, to] = words.map((w) => { assert.match(w, /^[\d.]+ MHz$/); return parseFloat(w); });
      assert.deepEqual([`The spectrum from ${from} MHz to ${to} MHz`, from < to], [(await drawn.getAttribute('aria-label')).split(' as ')[0], true]);
      assert.ok(ends.every((x) => x.y >= picture.y + picture.height - 1), `${path} ${width}px: the ends are named under the drawing`);
      const off = [ends[0].x - picture.x, picture.x + picture.width - ends[1].x - ends[1].width].map(Math.abs);
      assert.ok(Math.max(...off) <= 2, `${path} ${width}px: the ends are named ${off.join(' and ')} px from the ends of the drawing`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step('a guide reads like a text: lines of a readable length, in the theme\'s colours, beside its heading', async () => {
    for (const [width, dark] of [[1280, false], [390, true]]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(at('guides/architecture/'));
      await L((d) => document.documentElement.classList.toggle('dark', d), dark);
      const read = await L(() => {
        const probe = document.createElement('p');
        probe.className = 'text-body';
        document.body.append(probe);
        const body = getComputedStyle(probe).color;
        probe.remove();
        return [...document.querySelectorAll('.prose > p')].map((e) => {
          const style = getComputedStyle(e);
          return { ems: e.getBoundingClientRect().width / parseFloat(style.fontSize), size: parseFloat(style.fontSize), themed: style.color === body,
            beside: e.getBoundingClientRect().left > e.closest('section').querySelector('h2').getBoundingClientRect().right };
        });
      });
      assert.ok(read.length > 3);
      for (const r of read) assert.ok(r.ems < 45 && r.size >= 16 && r.themed && r.beside === (width === 1280), `${width}: ${JSON.stringify(r)}`);
      assert.equal(await L(() => getComputedStyle(document.querySelector('.prose p > code'), '::before').content), 'none', 'no quotes around code');
      assert.ok(await L(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing hangs out`);
    }
    await L(() => document.documentElement.classList.remove('dark'));
  });

  await step('every guide\'s figure loads on use and is driven, its state in the address', async () => {
    const guides = all.filter((p) => p.startsWith('guides/') && p !== 'guides/');
    assert.equal(guides.length, (await (await page.request.get(at('api/guides.json'))).json()).items.length, 'every guide');
    const drawn = (id) => L((x) => Number(document.getElementById(x).dataset.drawn || 0), id);
    const redrawn = (id, n) => page.waitForFunction(([x, k]) => Number(document.getElementById(x).dataset.drawn || 0) > k, [id, n], { timeout: 15000 });
    let own = ''; // the figure in hand: a page may hold several
    const out = async () => Object.fromEntries(await page.$$eval(`#${own}-frame [data-fig-out]`, (o) => o.map((x) => [x.dataset.figOut, x.textContent])));
    const props = (id) => L((x) => JSON.parse(document.getElementById(`${x}-props`).textContent), id);
    let far = 0;
    await page.setViewportSize({ width: 390, height: 844 });
    const figures = []; // a guide has its own, and the architecture two more
    for (const route of guides) {
      await page.goto(at(route));
      figures.push(...await page.$$eval('[data-figure]:not([data-figure="lab"])', (els, r) => els.map((el) => [r, el.id, el.dataset.figure]), route));
    }
    assert.equal(figures.length, guides.length + 2);
    for (const [route, id, kind] of figures) {
      await page.goto('about:blank');
      await page.goto(at(route));
      await ready();
      own = id;
      // ECharts loads only when the figure comes near the view
      if (await L((x) => document.getElementById(`${x}-frame`).getBoundingClientRect().top > innerHeight + 200, id)) {
        far += 1;
        assert.deepEqual(await L(() => [typeof window.echarts, typeof window.cytoscape, typeof window.ELK]), Array(3).fill('undefined'),
          `${route}: no ECharts, Cytoscape or ELK before the figure is near`);
        assert.equal(await drawn(id), 0, `${route}: not drawn yet`);
      }
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      await redrawn(id, 0);
      assert.ok(await L((x) => {
        const f = window.WaveglassEntity.figures.find((y) => y.id === x);
        return (f.graph ? f.graph.cy : echarts.getInstanceByDom(f.box))[f.graph ? 'width' : 'getWidth']() > 300;
      }, id), `${route}: drawn across the width`);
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
      } else if (kind === 'topology' || kind === 'parts') {
        const last = p.modes[p.modes.length - 1].id;
        const name = await page.getAttribute(`#${id}-frame input[data-fig-control]`, 'data-fig-control');
        await page.click(`label:has(input[data-fig-control="${name}"][value="${last}"])`);
        await redrawn(id, n);
        assert.equal(hashParams().get(name), last);
        assert.equal((await out()).edges, String(p.edges.filter((e) => e.modes.includes(last)).length));
        assert.equal((await out()).about, p.modes.find((m) => m.id === last).about);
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
        // the filter src/usb.js sets for that rate: the MAX2837's widest not above 75 % of it
        assert.equal((await out()).filter, `${(Math.max(...p.sources.usb.filters.filter((x) => x <= p.rate * 0.75)) / 1e6).toFixed(2)} MHz`);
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
    }
    assert.ok(far >= 1, 'a figure far down the page loads only when it comes near');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  // every article of the site: a guide and a paper of a family is one, a DSP stage, a mode and a protocol may carry one
  const articles = async () => {
    const out = [];
    for (const plural of ['guides', 'papers', 'stages', 'modes', 'protocols']) for (const { id } of (await (await page.request.get(at(`api/${plural}.json`))).json()).items) {
      const { data } = await (await page.request.get(at(`api/${plural}/${id}.json`))).json();
      if (data.markdown) out.push({ route: `${plural}/${id}/`, ...data });
    }
    assert.ok(out.some((a) => a.route.startsWith('stages/')) && out.some((a) => a.route.startsWith('guides/')));
    return out.filter((a) => a.route.includes(ROUTE));
  };
  // a mode treated in a family's paper has an exercise of its own: one page for each kind of task, as they are one lab
  const exercises = async () => {
    const out = new Map();
    for (const { id } of (await (await page.request.get(at('api/modes.json'))).json()).items) {
      const route = `modes/${id}/`;
      const html = await (await page.request.get(at(route))).text();
      const goals = html.includes('id="lab-sequence"') ? [...html.matchAll(/data-lab-task="(\d+)"[^]*?<p[^>]*>([^]*?)<\/p>/g)] : [];
      const kind = goals.map(([, , goal]) => goal.replace(/<[^>]*>|\d+/g, '')).join('|');
      if (goals.length && route.includes(ROUTE) && !out.has(kind)) out.set(kind, { route, labs: [{ id: 'lab-sequence', tasks: goals.map(([, i]) => ({ i: Number(i) })) }] });
    }
    assert.ok(ROUTE || out.size >= 2, `${out.size} kinds of exercise`);
    return [...out.values()];
  };
  await step('every lab of an article is solved in the browser: each task by hand or by its answer, its settings in the address, in both languages', async (mine) => {
    let count = 0;
    const tasks = (list) => 2 * list.flatMap((a) => a.labs).flatMap((lab) => lab.tasks).length; // each in two languages
    const withLabs = [...(await articles()).filter((a) => a.labs.length), ...await exercises()];
    assert.ok(tasks(withLabs) >= (ROUTE ? 1 : 20), `${tasks(withLabs)} tasks`);
    const own = mine(withLabs, labWork);
    for (const { route, labs } of own) {
      for (const [lang, found] of [['', 'Found'], ['cs/', 'Nalezeno']]) {
        await page.goto(at(`${lang}${route}`));
        await ready();
        for (const lab of labs) {
          const tell = (what) => { doing = `${lang}${route} ${lab.id}, ${what}`; };
          tell('it is brought into view');
          const frame = page.locator(`#${lab.id}-frame`);
          const times = () => L((x) => Number(document.getElementById(x).dataset.drawn || 0), lab.id);
          await frame.scrollIntoViewIfNeeded();
          await page.waitForFunction((x) => Number(document.getElementById(x).dataset.drawn || 0) > 0, lab.id, { timeout: 15000 });
          assert.equal(await frame.locator('[data-found]').count(), 0, `${lab.id}: nothing is found before the reader begins`);
          // a control by hand: drawn again, and in the address under the lab's own name
          const slider = frame.locator('input[type="range"]').first();
          if (await slider.count()) {
            tell('its slider by hand');
            const n = await times();
            await slider.focus();
            await page.keyboard.press('ArrowLeft');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            tell('its drawing after the slider');
            await page.waitForFunction(([x, k]) => Number(document.getElementById(x).dataset.drawn) > k, [lab.id, n]);
            const name = await slider.getAttribute('data-fig-control');
            assert.ok(name.startsWith(`${lab.id.slice(4)}.`));
            assert.equal(hashParams().get(name), await slider.inputValue(), name);
          }
          for (const { i } of lab.tasks) {
            tell(`the answer of task ${i}`);
            const task = frame.locator(`[data-lab-task="${i}"]`);
            if (await task.locator('details').getAttribute('open') === null) await task.locator('summary').click();
            await task.locator('[data-lab-solve]').click();
            await page.waitForFunction(([x, k]) => 'found' in document.querySelector(`#${x}-frame [data-lab-task="${k}"]`).dataset, [lab.id, i]); // it is found when the lab is drawn again, so it has the time of a drawing
            assert.equal(await task.locator('output').textContent(), found);
            count += 1;
          }
          tell('the rest after its answers');
          // the answer scrolls the lab to the top, and a chart that moves away under the pointer says nothing
          assert.ok(await L(() => new Promise((done) => {
            let [was, still] = [scrollY, 0];
            const look = () => { still = scrollY === was ? still + 1 : 0; was = scrollY; if (still < 12) requestAnimationFrame(look); else done(true); };
            requestAnimationFrame(look);
            setTimeout(done, 15000, false); // the browser itself waits for ever
          })), `${lang}${route} ${lab.id}: the page does not come to rest after an answer`);
          // the chart answers the pointer, whichever of its canvases lies on top; one that is drawn again under it takes
          // its words away until the pointer moves, as it does under a reader's hand
          const told = (x) => [...document.querySelectorAll(`#${x} > div`)].some((d) => /\d/.test(d.textContent) && getComputedStyle(d).visibility === 'visible');
          tell('its chart under the pointer');
          let answers = false;
          for (let k = 0; k < 5 && !answers; k += 1) {
            await page.locator(`#${lab.id}`).hover({ position: { x: 160, y: 120 } });
            await page.locator(`#${lab.id}`).hover({ position: { x: 170, y: 122 } });
            answers = await page.waitForFunction(told, lab.id, { timeout: 2000 }).then(() => true, () => false);
          }
          assert.ok(answers, `${lang}${route} ${lab.id}: its chart says nothing under the pointer, drawn ${await times()} times`);
        }
        doing = `${lang}${route}, opened again`;
        // the address holds the last answer of each lab: opened again, those tasks are found at once
        await page.reload();
        await ready();
        await page.locator(`#${labs[0].id}-frame`).scrollIntoViewIfNeeded();
        await page.waitForFunction((x) => document.querySelector(`#${x}-frame [data-found]`), labs[0].id, { timeout: 15000 });
      }
    }
    assert.equal(count, tasks(own), 'every task of these labs');
  });

  await step('the points of an exercise stand on a circle at any width and at full screen, and its bits under the pointer', async () => {
    const [{ route, labs: [{ id }] }] = await exercises();
    // a step of one along each axis, in pixels
    const steps = () => L((x) => { const c = window.WaveglassEntity.charts[x]; const p = (v) => c.convertToPixel({ gridIndex: 0 }, v); return [p([1, 0])[0] - p([0, 0])[0], p([0, 0])[1] - p([0, 1])[1]]; }, id);
    const round = async (what) => {
      let s;
      for (let k = 0; k < 50 && !(s && s[0] > 40 && Math.abs(s[0] - s[1]) < 1.5); k += 1) { await page.waitForTimeout(100); s = await steps(); }
      assert.ok(s[0] > 40 && Math.abs(s[0] - s[1]) < 1.5, `${what}: ${s}`);
    };
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(at(route));
      await ready();
      await page.locator(`#${id}-frame`).scrollIntoViewIfNeeded();
      await page.waitForFunction((x) => Number(document.getElementById(x).dataset.drawn || 0) > 0, id, { timeout: 15000 });
      await round(`${width} px`);
    }
    await page.locator(`[data-max="${id}-frame"]`).click();
    await round('at full screen');
    await page.keyboard.press('Escape');
    await round('and back');
  });

  await step('an equation of an article is read by its number, a citation leads to its work, and a phone shows it whole or scrolls it alone', async (mine) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const papers = (await articles()).map(({ route, markdown }) => ({ route, numbers: [...markdown.matchAll(/^<a id="eq-([a-z]+)"><\/a>$/gm)].map((m) => m[1]) }))
      .filter((a) => a.numbers.length);
    assert.ok(papers.length >= (ROUTE ? 1 : 2));
    for (const { route, numbers } of mine(papers)) {
      await page.goto(at(route));
      await ready();
      assert.deepEqual(await page.$$eval('[id^="eq-"]', (es) => es.map((e) => [e.id, e.getAttribute('aria-label')])), numbers.map((n, k) => [`eq-${n}`, `Equation ${k + 1}`]));
      assert.ok(await page.$$eval('main math', (ms) => ms.every((m) => m.getBoundingClientRect().height > 4)), 'the browser draws the mathematics');
      // the box scrolls sideways, so what stands above or below it is cut: every part has 4 px to spare
      assert.deepEqual(await page.$$eval('[id^="eq-"]', (es) => es.filter((e) => { const b = e.getBoundingClientRect();
        return e.scrollHeight > e.clientHeight || [...e.querySelectorAll('math, math *')].some((m) => { const r = m.getBoundingClientRect(); return r.height && (r.top < b.top + 4 || r.bottom > b.bottom - 4); }); }).map((e) => e.id)), [], `${route}: no equation is cut`);
      // and the parts of one keep apart, beside each other or on lines of their own
      assert.deepEqual(await page.$$eval('[id^="eq-"]', (es) => es.filter((e) => { const m = [...e.querySelectorAll('math')].map((x) => x.getBoundingClientRect());
        return m.some((r, k) => k && r.left < m[k - 1].right + 16 && r.top < m[k - 1].bottom); }).map((e) => e.id)), [], `${route}: no equation's parts run together`);
      const dead = await page.$$eval('main a[href^="#"]', (as) => as.map((a) => a.getAttribute('href')).filter((h) => !document.getElementById(h.slice(1))));
      assert.deepEqual(dead, []);
      const work = await page.locator('main a[href^="#ref-"]').first().getAttribute('href');
      await page.locator(`main a[href="${work}"]`).first().click();
      assert.ok(await page.locator(work).isVisible());
      assert.ok(await L(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('every protocol\'s figure sends a frame and reads it back: a value, a clock too slow, damaged rows, its state in the address', async (mine) => {
    const list = await (await page.request.get(at('api/protocols.json'))).json();
    assert.ok(list.items.length >= 2);
    const out = async () => Object.fromEntries(await page.$$eval('[data-fig-out]', (o) => o.map((x) => [x.dataset.figOut, x.textContent])));
    const set = async (name, value) => {
      const n = await L(() => Number(document.getElementById('frame').dataset.drawn || 0));
      await page.$eval(`#frame-frame [data-fig-control="${name}"]`, (c, v) => { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); }, String(value));
      await page.waitForFunction((k) => Number(document.getElementById('frame').dataset.drawn) > k, n);
    };
    const keyed = list.items.filter((x) => x.bits); // the others are read by a standard's own receiver
    assert.ok(keyed.length >= 2);
    // every one in English; the Czech page differs in its words alone, which two of them show
    for (const [id, lang] of mine([...keyed.map((x) => [x.id, '']), ...keyed.slice(0, 2).map((x) => [x.id, 'cs/'])])) {
      const fetched = [];
      const note = (q) => fetched.push(q.url());
      page.on('request', note);
      await page.goto(at(`${lang}protocols/${id}/`));
      await ready();
      await page.locator('#frame').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => Number(document.getElementById('frame').dataset.drawn || 0) > 0, null, { timeout: 20000 });
      page.off('request', note);
      assert.ok(fetched.some((u) => u.endsWith('app/rhai.wasm')), 'the decoder comes with the figure');
      const record = JSON.parse(await L(() => JSON.parse(document.getElementById('frame-props').textContent).record));
      const first = await out();
      assert.equal(first.rows, String(record.frame.repeats));
      assert.match(first.reading, /: .+ · /, 'the reading names its fields');
      const field = record.fields.find((f) => f.name && f.bits > 1).name;
      // 5, or the least its control goes to where that is not 5: a channel may end at 3
      const to = await page.$eval(`#frame-frame [data-fig-control="${field}"]`, (c) => (Number(c.max) >= 5 && Number(c.min) <= 5 ? 5 : c.value === c.min ? Number(c.min) + Number(c.step) : Number(c.min)));
      await set(field, to);
      const changed = await out();
      assert.notEqual(changed.raw, first.raw);
      assert.match(changed.reading, new RegExp(`: ${to}\\b`), id);
      // one whole row fewer than the record asks for; one is enough where the frame carries a check
      const need = (record.checks.find((c) => c.kind === 'agree') || { times: 1 }).times;
      const lost = String(record.frame.repeats - need + 1);
      await set('lost', lost);
      assert.doesNotMatch((await out()).reading, / · /, `${id}: ${need - 1} whole rows prove nothing`);
      assert.equal(new URLSearchParams(await L(() => location.hash.split('?')[1])).get('lost'), lost);
      await set('lost', 0);
      await set('clock', record.line.code ? 2 : 10);
      assert.equal((await out()).reading, changed.reading, `${id}: a clock a little slow is still read`);
      const box = await L(() => [...document.querySelectorAll('[data-fig-control][type=checkbox]')].map((c) => c.dataset.figControl));
      for (const name of box) {
        const was = await out();
        await page.click(`label:has([data-fig-control="${name}"])`);
        await page.waitForFunction((t) => document.querySelector('[data-fig-out="raw"]').textContent !== t, was.raw);
        assert.notEqual((await out()).reading, was.reading);
      }
    }
  });

  await step('the figure of a frame draws a line of cells too: its rows are found, one is lost, a slow clock is read', async () => {
    // no published record uses these codings yet, so a page is given one that does
    const device = (await (await page.request.get(at('api/protocols.json'))).json()).items.find((x) => x.id === 'nexus-th');
    const fields = [{ name: 'id', bits: 8 }, { name: 'temperature', bits: 16, signed: true, scale: 0.1 }, { bits: 8, check: true }];
    const checks = [{ kind: 'xor', width: 8, over: [0, 24] }];
    const lines = [{ line: { code: 'manchester', cell: 500, gap: 4000 }, after: [12, 1] }, { line: { code: 'manchester', first: 'gap', cell: 500, gap: 4000 }, after: [12, 1] },
      { line: { code: 'nrz', cell: 100, gap: 5000 }, after: [16, 0xaa2d] }];
    for (const { line, after } of lines) {
      const url = at(`protocols/${device.id}/`);
      await page.route(url, async (route) => {
        const answer = await route.fetch();
        const body = (await answer.text()).replace(/(<script[^>]*id="frame-props"[^>]*>)([^<]*)/, (_, tag, text) => {
          const props = JSON.parse(text);
          const { label } = JSON.parse(props.record);
          return tag + JSON.stringify({ ...props, record: JSON.stringify({ id: device.id, label, line, frame: { bits: 32, repeats: 3, after }, fields, checks }) });
        });
        await route.fulfill({ response: answer, body });
      });
      await page.goto('about:blank');
      await page.goto(url);
      await ready();
      await page.locator('#frame').scrollIntoViewIfNeeded();
      const out = (name) => page.$eval(`[data-fig-out="${name}"]`, (o) => o.textContent);
      const drawn = (n) => page.waitForFunction((k) => Number(document.getElementById('frame').dataset.drawn || 0) > k, n, { timeout: 20000 });
      await drawn(0);
      const reading = await out('reading');
      assert.match(reading, /: .+ · /, line.code);
      assert.equal(await out('rows'), '3');
      for (const [name, value, rows] of [['lost', 1, '2'], ['lost', 2, '1'], ['lost', 0, '3'], ['clock', 2, '3']]) {
        const n = await L(() => Number(document.getElementById('frame').dataset.drawn));
        await page.$eval(`#frame-frame [data-fig-control="${name}"]`, (c, v) => { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); }, String(value));
        await drawn(n);
        assert.deepEqual([await out('rows'), await out('reading')], [rows, reading], `${line.code}: ${name} ${value}`);
      }
      await page.unroute(url);
    }
  });

  await step('the wave of a modulation and of a signal is computed in the page and says what its record says before and after; its controls redraw it and stay in the address', async () => {
    const base = await (await page.request.get(at('api/knowledge.json'))).json();
    const waves = base.records.filter((x) => x.wave);
    // one record of each kind of wave, so that every way of making one is drawn in a real browser
    const one = [...new Map(waves.map((x) => [x.wave.kind, x])).values(), waves.find((x) => x.id === 'gsm')];
    assert.ok(one.length >= 14, `${one.length} kinds of wave`);
    const out = async () => Object.fromEntries(await page.$$eval('[data-fig-out]', (o) => o.map((x) => [x.dataset.figOut, x.textContent])));
    const drawn = (n) => page.waitForFunction((k) => Number(document.getElementById('wave').dataset.drawn || 0) > k, n, { timeout: 20000 });
    for (const [i, x] of one.entries()) {
      await page.setViewportSize(i % 2 ? { width: 390, height: 844 } : { width: 1280, height: 900 });
      await page.goto(at(`${i % 3 ? '' : 'cs/'}${x.kind}s/${x.id}/`));
      await ready();
      const said = await out();
      await page.locator('#wave').scrollIntoViewIfNeeded();
      await drawn(0);
      assert.deepEqual(await out(), said, `${x.id}: the page says the same before its script and after`);
      const o = await L(() => { const c = echarts.getInstanceByDom(document.getElementById('wave')).getOption(); return c.series.map((s) => s.data.length); });
      assert.ok(o[0] > 500 && o[2] > 100 && o[3] === 1024, `${x.id}: ${o}`);
      assert.ok(await L(() => document.documentElement.scrollWidth <= innerWidth), `${x.id}: no sideways scroll`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(at('signals/ais/'));
    await ready();
    await page.locator('#wave').scrollIntoViewIfNeeded();
    await drawn(0);
    assert.equal((await out()).occupied, '9.45 kHz'); // GMSK at BT 0.4: 99 % of the power within 0.984 of 9600 bit/s
    const n = await L(() => Number(document.getElementById('wave').dataset.drawn));
    await page.$eval('[data-fig-control="index"]', (c) => { c.value = '2'; c.dispatchEvent(new Event('input', { bubbles: true })); });
    await drawn(n);
    const wide = await out();
    assert.ok(parseFloat(wide.occupied) > 20, `a larger index is wider: ${wide.occupied}`);
    assert.equal(hashParams().get('index'), '2');
    await page.reload();
    await ready();
    await page.locator('#wave').scrollIntoViewIfNeeded();
    await drawn(0);
    assert.deepEqual(await out(), wide, 'the address keeps it');
    await page.click('[aria-labelledby="glance-title"] a[href*="modulations/gmsk"]');
    await page.waitForURL(/modulations\/gmsk\/$/);
  });

  await step('a node graph is Cytoscape laid out by ELK: zoomed, moved and read by mouse, wheel, fingers, keys and buttons; a card opens its page; one that fails is tried again', async () => {
    const graph = (fn, arg) => page.evaluate(([src, x]) => {
      const f = window.WaveglassEntity.figures.find((y) => y.graph);
      return new Function('g', 'f', 'x', `return (${src})(g, f, x)`)(f.graph, f, x);
    }, [fn.toString(), arg]);
    const view = () => graph((g) => ({ zoom: g.cy.zoom(), ...g.cy.pan() }));
    const says = () => page.textContent('[data-graph-says]');
    const shown = (n = 0) => page.waitForFunction((k) => Number(document.querySelector('#topology').dataset.drawn || 0) > k, n, { timeout: 15000 });
    // where a card or a connection stands on the screen, the box in view and still
    const spot = async (id) => {
      await page.locator('#topology').evaluate((el) => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        // Cytoscape reads the box's place again on the scroll event, which comes with the next frame
        return new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
      });
      return graph((g, f, x) => {
        const el = g.cy.getElementById(x);
        const p = el.isNode() ? el.renderedPosition() : el.renderedSourceEndpoint(); // where the line leaves its card
        const r = f.box.getBoundingClientRect();
        return { x: r.left + p.x, y: r.top + p.y };
      }, id);
    };
    await page.goto(at('guides/topology/'));
    await ready();
    await page.locator('#topology').scrollIntoViewIfNeeded();
    await shown();
    const how = await says();
    const props = JSON.parse(await page.textContent('#topology-props'));
    // the text version says every node and every connection the drawing can show
    assert.equal(await page.locator('#topology-frame details > ul > li').count(), props.nodes.length);
    assert.equal(await page.locator('#topology-frame details li li').count(), props.edges.length);
    // no two cards overlap, and each connection of the arrangement is drawn once
    const drawnOn = await graph((g) => {
      const cards = g.cy.nodes('.card').map((n) => n.boundingBox({ includeLabels: false }));
      const over = cards.some((a, i) => cards.some((b, j) => j > i && a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2));
      return { over, edges: g.cy.edges().length, cards: cards.length };
    });
    const host = props.edges.filter((e) => e.modes.includes('radio-host'));
    assert.deepEqual(drawnOn, { over: false, edges: host.length, cards: new Set(host.flatMap((e) => [e.from, e.to])).size });
    // a card under the mouse lights its connections and is named; a connection says what it carries
    let at2 = await spot('server');
    await page.mouse.move(at2.x, at2.y);
    await page.waitForFunction((t) => document.querySelector('[data-graph-says]').textContent === t, props.nodes.find((n) => n.id === 'server').label);
    assert.ok(await graph((g) => g.cy.edges('.near').length > 2 && g.cy.elements('.far').length > 0));
    const bare = host.find((e) => e.label === 'SoapySDR');
    at2 = await spot(bare.id);
    await page.mouse.move(at2.x, at2.y + 10);
    await page.waitForFunction((t) => document.querySelector('[data-graph-says]').textContent === t, bare.says);
    await page.mouse.click(at2.x, at2.y + 10);
    assert.equal(await says(), bare.says, 'a tap says it too');
    const box = await page.locator('#topology').boundingBox();
    const corner = { x: box.x + 12, y: box.y + 12 };
    await page.mouse.move(corner.x, corner.y);
    await page.waitForFunction((t) => document.querySelector('[data-graph-says]').textContent === t, how);
    assert.equal(await graph((g) => g.cy.elements('.far, .near').length), 0);
    // a plain wheel scrolls the page and says how to zoom; with Ctrl it zooms at the pointer
    let was = await view();
    const top = await L(() => window.scrollY);
    await page.mouse.wheel(0, 60);
    await page.waitForFunction((y) => window.scrollY > y, top);
    assert.deepEqual(await view(), was);
    assert.match(await says(), /^Hold Ctrl/);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -120);
    await page.keyboard.up('Control');
    await page.waitForFunction((z) => window.WaveglassEntity.figures.find((f) => f.graph).graph.cy.zoom() > z, was.zoom);
    // the buttons, and the keys with the box in focus
    await page.click('[data-graph-act="fit"]');
    was = await view();
    await page.click('[data-graph-act="in"]');
    assert.ok((await view()).zoom > was.zoom);
    await page.click('[data-graph-act="out"]');
    assert.ok(Math.abs((await view()).zoom - was.zoom) < 1e-6);
    await page.focus('#topology');
    await page.keyboard.press('+');
    assert.ok((await view()).zoom > was.zoom);
    await page.keyboard.press('0');
    assert.ok(Math.abs((await view()).zoom - was.zoom) < 1e-6, '0 fits it again');
    await page.keyboard.press('ArrowRight');
    assert.ok(Math.abs((await view()).x - (was.x - 60)) < 1e-6);
    await page.keyboard.press('Control+ArrowRight');
    await page.keyboard.press('x');
    assert.ok(Math.abs((await view()).x - (was.x - 60)) < 1e-6, 'other keys, and keys with Ctrl, are not its own');
    // a mouse drag moves the drawing, and opens nothing though it starts on a card
    await page.keyboard.press('0');
    at2 = await spot('server');
    was = await view();
    await page.mouse.move(at2.x, at2.y);
    await page.mouse.down();
    await page.mouse.move(at2.x + 40, at2.y + 10, { steps: 4 });
    await page.mouse.up();
    assert.ok(Math.abs((await view()).x - was.x - 40) < 1, 'it moved with the mouse');
    assert.match(page.url(), /guides\/topology\//);
    // fingers: one is the page's, two pinch and move; in full screen one moves the drawing
    const touch = (steps) => page.evaluate((all2) => {
      const el = document.querySelector('#topology');
      const r = el.getBoundingClientRect();
      for (const [type, points] of all2) {
        const touches = points.map(([x, y], i) => new Touch({ identifier: i, target: el, clientX: r.left + x, clientY: r.top + y }));
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: touches }));
      }
    }, steps);
    was = await view();
    await touch([['touchstart', [[100, 100]]], ['touchmove', [[100, 60]]], ['touchend', []]]);
    assert.deepEqual(await view(), was, 'one finger scrolls the page');
    await touch([['touchstart', [[100, 100]]], ['touchstart', [[100, 100], [200, 100]]], ['touchmove', [[80, 100], [240, 100]]], ['touchend', []]]);
    assert.ok(Math.abs((await view()).zoom / was.zoom - 1.6) < 0.01, 'two fingers zoom by how far they part');
    await page.click('[data-max="topology-frame"]');
    await page.waitForFunction(() => document.getElementById('topology').style.touchAction === 'none');
    was = await view();
    await touch([['touchstart', [[100, 100]]], ['touchmove', [[130, 100]]], ['touchend', []]]);
    assert.ok(Math.abs((await view()).x - was.x - 30) < 1, 'full screen: one finger moves it');
    await touch([['touchstart', [[100, 100]]], ['touchstart', [[100, 100], [300, 100]]], ['touchend', [[300, 100]]]]);
    was = await view();
    await touch([['touchmove', [[305, 100]]], ['touchend', []]]);
    assert.ok(Math.abs((await view()).x - was.x - 5) < 1, 'when one of two fingers leaves, it goes on from the other');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('topology').style.touchAction === 'pan-y');
    // a narrower page lays it out again; of two draws at once the later stands
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => window.WaveglassEntity.figures.find((f) => f.graph).graph.width < 390);
    assert.equal(await graph((g) => g.dir), 'DOWN');
    assert.ok(await graph((g) => g.cy.edges().some((e) => / · /.test(e.data('label')))), 'parallel connections are one line on a phone');
    assert.deepEqual(await graph((g) => Promise.all([g.draw(g.view), g.draw(g.view)])), [false, true]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction(() => window.WaveglassEntity.figures.find((f) => f.graph).graph.width > 390);
    // a card opens its page: a real click, caught before it leaves
    if (coverage) await coverage.keep();
    await page.click('[data-graph-act="fit"]');
    const target = await graph((g, f) => new URL(f.props.nodes.find((n) => n.id === 'server').href, location.href).href);
    const isTarget = (u) => u.href === target;
    await page.route(isTarget, (r) => r.abort('aborted'));
    at2 = await spot('server');
    const [req] = await Promise.all([page.waitForEvent('requestfailed', { predicate: (q) => q.url() === target, timeout: 10000 }), page.mouse.click(at2.x, at2.y)]);
    assert.equal(req.url(), target); // held back above: the page stays
    await page.unroute(isTarget);
    // what does not load is said, and tried again: a library, then the layout's worker
    for (const asset of ['cytoscape.min.js', 'elk-worker.min.js']) {
      const blocked = (u) => u.pathname.endsWith(`/assets/${asset}`);
      await page.route(blocked, (r) => r.abort('failed'));
      await page.goto('about:blank');
      await page.goto(at('guides/topology/'));
      await ready();
      await page.locator('#topology').scrollIntoViewIfNeeded();
      await page.waitForSelector('[data-graph-failed]', { state: 'visible', timeout: 15000 });
      assert.match(await page.textContent('[data-graph-failed]'), new RegExp(`${asset.replace(/\./g, '\\.')} did not load`));
      await page.unroute(blocked);
      await page.click('[data-graph-failed] button');
      await shown();
      assert.ok(await page.isHidden('[data-graph-failed]'), `${asset}: drawn on the second try`);
    }
  });

  await step('the architecture is drawn, not sent to GitHub: a part shows its modules, a card opens the page of its module, whose neighbours are drawn in turn', async () => {
    const drawn = (id) => page.waitForFunction((x) => Number(document.getElementById(x).dataset.drawn || 0) > 0, id, { timeout: 30000 });
    const near = async (id) => { await page.locator(`#${id}`).scrollIntoViewIfNeeded(); await drawn(id); };
    /** A real click on the card `node` of the figure `id`, and the page it opens. */
    const press = async (id, node, to) => {
      const spot = await L(async ([x, n]) => {
        const f = window.WaveglassEntity.figures.find((y) => y.id === x);
        const p = f.graph.cy.getElementById(n).renderedPosition();
        window.scrollBy({ top: f.box.getBoundingClientRect().top + p.y - innerHeight / 2, behavior: 'instant' });
        await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); });
        const r = f.box.getBoundingClientRect();
        return { x: r.left + p.x, y: r.top + p.y };
      }, [id, node]);
      if (coverage) await coverage.keep();
      await Promise.all([page.waitForURL(to), page.mouse.click(spot.x, spot.y)]);
      await ready();
    };
    const cards = (id) => L((x) => window.WaveglassEntity.figures.find((y) => y.id === x).graph.cy.nodes('.card').map((n) => n.id()), id);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto(at('guides/architecture/'));
    await ready();
    assert.equal(await page.locator('main a[href*="github.com"]').count(), 0, 'no reader of the article is sent to GitHub');
    await near('parts');
    assert.equal((await cards('parts')).length, await page.locator('#parts-frame input[name$="part"]').count() - 1, 'one card for each part that can be chosen');
    const was = await page.getAttribute('#parts', 'data-drawn');
    await page.click('#parts-frame label:has(input[value="radio"])');
    await page.waitForFunction((n) => Number(document.querySelector('#parts').dataset.drawn) > Number(n), was);
    assert.ok((await cards('parts')).every((c) => c.startsWith('native-radio-')));
    await press('parts', 'native-radio-fan-rs', /modules\/native-radio-fan-rs\/$/);
    assert.equal((await page.textContent('h1')).trim(), 'native/radio/fan.rs');
    // the module stands among its neighbours, and one of them opens its own page
    await near('place');
    assert.ok((await cards('place')).includes('native-radio-fan-rs'));
    await press('place', 'native-radio-engine-rs', /modules\/native-radio-engine-rs\/$/);
    // very many neighbours stand together by part, and such a card opens the drawing of that part, full screen
    await page.goto(at('modules/src-app-js/'));
    await ready();
    await near('place');
    await press('place', 'of-page', /guides\/architecture\/#parts-frame\?part=page&max=parts-frame$/);
    await drawn('parts');
    assert.ok(await L(() => document.getElementById('parts-frame').classList.contains('viz-max')));
    assert.ok((await cards('parts')).includes('src-app-js'));
    await page.keyboard.press('Escape');
    // a decision reads in the reader's language and leads on to the modules it names
    await page.goto(at('cs/decisions/0006-bands-in-rhai/'));
    await ready();
    assert.match(await page.textContent('main'), /Každé pásmo je jeden krátký soubor/);
    await page.click('.prose a[href*="modules/src-bands-js/"]');
    await page.waitForURL(/cs\/modules\/src-bands-js\/$/);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('every article at 390 and 1280 px, light and dark, its figure drawn: no sideways scroll, and axe finds no WCAG 2.2 AA violation', async (mine) => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const guides = mine((await articles()).map((a) => a.route));
    await each(LOOKS, async (p, [w, h, theme]) => {
      await p.setViewportSize({ width: w, height: h });
      await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      for (const route of guides) {
        await p.goto(at(route));
        await ready(p);
        assert.equal(await p.evaluate(() => document.documentElement.classList.contains('dark')), theme === 'dark');
        // its figure, or in an article without one its first lab
        const id = await p.evaluate(() => (document.querySelector('[data-figure]:not([data-figure="lab"])') || document.querySelector('[data-figure]')).id);
        await p.locator(`#${id}`).scrollIntoViewIfNeeded();
        await p.waitForFunction((x) => Number(document.getElementById(x).dataset.drawn || 0) > 0, id, { timeout: 15000 });
        const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `${route} ${w}px ${theme}: the page scrolls sideways by ${over}px`);
        // a node graph fits its box, and its words still read
        const g = await p.evaluate((x) => {
          const f = window.WaveglassEntity.figures.find((y) => y.id === x);
          if (!f.graph) return null;
          const b = f.graph.cy.elements().renderedBoundingBox();
          return { words: f.graph.cy.elements().map((e) => e.data('label')).filter(Boolean), zoom: f.graph.cy.zoom(), in: b.x1 >= 0 && b.y1 >= 0 && b.x2 <= f.box.clientWidth && b.y2 <= f.box.clientHeight };
        }, id);
        if (g) assert.ok(!g.words.some((x) => /undefined/.test(x)), `${route} ${w}px: ${g.words}`); // two lines without a word become one without
        if (g) assert.ok(g.in && g.zoom >= (w === 390 ? 0.6 : 0.85), `${route} ${w}px: ${JSON.stringify(g)}`);
        await p.addScriptTag({ content: axe });
        assert.deepEqual(await axeOf(p), [], `${route} ${w}px ${theme}`);
        await p.screenshot({ path: path.join(OUT, `article-${route.split('/')[1]}-${w}-${theme}.png`), fullPage: true, timeout: 120000 }); // a record, not a judge: a long page takes a busy machine half a minute
      }
    });
  });

  await step('phone and desktop, light and dark: no sideways scroll, and axe finds no WCAG 2.2 AA violation', async (mine) => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const sample = mine([...byKind.keys()].map((k) => `${k}/`).concat(firstOfKind, 'cs/features/', czech(firstOfKind)[0]));
    await each(LOOKS, async (p, [w, h, theme]) => {
      await p.setViewportSize({ width: w, height: h });
      await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      for (const route of sample) {
        await p.goto(at(route));
        await ready(p);
        assert.equal(await p.evaluate(() => document.documentElement.classList.contains('dark')), theme === 'dark');
        const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `${route} ${w}px ${theme}: the page scrolls sideways by ${over}px`);
        await p.addScriptTag({ content: axe });
        assert.deepEqual(await axeOf(p), [], `${route} ${w}px ${theme}`);
      }
      await p.screenshot({ path: path.join(OUT, `entity-${w}-${theme}.png`), fullPage: true });
    });
  });

  await step('on a phone a table of more than two columns stands below itself: nothing cut at the side, each value under its column', async (mine) => {
    const sample = mine(['modes/qpsk/', 'cs/modes/wfm/', 'operations/post-api-tune/', 'cs/tools/tune/', 'drivers/hackrf/', 'cs/papers/coherent-psk/', 'cs/decisions/0015-one-server-many-radios/', 'cs/modules/src-app-js/']);
    await each(sample, async (p, route) => {
      await p.setViewportSize({ width: 1280, height: 900 });
      await p.goto(at(route));
      await ready(p);
      const heads = await p.evaluate(() => [...document.querySelectorAll('table.stacks')].map((t) => [...t.tHead.rows[0].cells].map((c) => c.textContent.replace('↕', '').trim())));
      assert.ok(heads.length, `${route}: has such a table`);
      const wide = await p.evaluate(() => getComputedStyle(document.querySelector('table.stacks')).display);
      assert.equal(wide, 'table', `${route}: a table on a wide screen`);
      await p.setViewportSize({ width: 390, height: 844 });
      const seen = await p.evaluate(() => [...document.querySelectorAll('table.stacks')].map((t) => ({ over: t.parentElement.scrollWidth - t.parentElement.clientWidth, head: getComputedStyle(t.tHead).display,
        rows: [...t.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.dataset.label)) })));
      seen.forEach((t, i) => {
        assert.ok(t.over <= 0, `${route}: table ${i} is cut by ${t.over} px`);
        assert.equal(t.head, 'block', `${route}: its head stays, for the keyboard and for who hears the page`);
        for (const row of t.rows) assert.deepEqual(row, heads[i], `${route}: the names of the columns`);
      });
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('main table:not(.stacks)')].filter((t) => t.tHead && t.tHead.rows[0].cells.length > 2 && t.tBodies[0].rows.length <= 24).map((t) => t.id)), [], `${route}: no such table is left out`);
      const sort = p.locator('table.stacks thead button').first();
      if (await sort.count()) {
        await sort.click();
        assert.equal(await sort.evaluate((b) => b.closest('th').getAttribute('aria-sort')), 'ascending', `${route}: it is sorted on a phone too`);
      }
    });
  });

  await step('no console errors', async (mine) => {
    // the radio, opened by a link, asks api/status, which the static site answers (no 404); a
    // navigation the test catches is reported as aborted
    const left = consoleErrors.filter((m) => !/ERR_ABORTED|ERR_FAILED/.test(m)); // each part's own: nothing here to share
    assert.deepEqual(left, [], JSON.stringify(left).slice(0, 600));
  });

  if (coverage) {
    const reading = await coverage.stop();
    fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(reading));
    console.log(`coverage: ${Object.keys(reading).join(', ')} -> ${process.env.WG_COVERAGE}`);
  }
  await browser.close();
  console.log(failures ? `entities, part ${PART.part} of ${PART.parts}: ${failures} failed` : `entities, part ${PART.part} of ${PART.parts}: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

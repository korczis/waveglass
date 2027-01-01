// End-to-end test of the landing (site/templates/index.html, rendered into dist/index.html)
// in a real browser (Chrome via playwright-core), against the static site.
//
//   node test/landing.cjs [--url http://127.0.0.1:8076/] [--chrome <path>] [--out test/.out]
//                         [--external]   also open every link to another site (production)
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran (scripts/coverage.mjs)
//
// The sections and the live band, Start here routing each reader to their guides and back, every
// link and image resolving, the matrix drawn from
// existence.json and its filter in the address, the hero's centre and maximize round-tripping
// through a reload, Escape restoring, a root link with the radio's state forwarded to app/, the
// theme (the Alpine toggle), reduced motion, the live band and the matrix taking their height on a
// desktop, and axe (WCAG 2.2 A and AA) with no horizontal scroll at 390 and 1280 px in both themes.
// Exit 0 pass, 1 fail, 4 disk guard.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { ours, patient } = require('./request.cjs');
const { chromium } = require('playwright-core');
const { APART, nobodyWaits } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const URL = flag('--url', 'http://127.0.0.1:8076/');
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const EXTERNAL = argv.includes('--external');
const MIN_FREE = Number(process.env.MIN_FREE_GIB || 2);
const freeGiB = () => { const s = fs.statfsSync(__dirname); return (s.bavail * s.bsize) / 2 ** 30; };
if (freeGiB() < MIN_FREE) { console.error(`landing: ${freeGiB().toFixed(1)} GiB free, under ${MIN_FREE}`); process.exit(4); }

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
  await ours(URL);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...APART, '--no-sandbox'] });
  const page = patient(await browser.newPage({ viewport: { width: 1440, height: 900 } }));
  await nobodyWaits(page.context()); // the app asks once, on its own, whether a real radio waits
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  const L = (expr, arg) => page.evaluate(expr, arg);
  const hashParams = () => new URLSearchParams((new globalThis.URL(page.url()).hash.split('?')[1]) || '');
  const ready = () => page.waitForFunction(() => window.WaveglassLanding && window.WaveglassLanding.live.hold
    && echarts.getInstanceByDom(document.getElementById('live-spectrum')).getWidth() > 200, null, { timeout: 15000 });

  await step('the landing loads with its sections, and the live band runs', async () => {
    await page.goto(URL);
    await ready();
    for (const id of ['top', 'start-here', 'live', 'connect', 'features', 'how', 'figures', 'run', 'agents', 'matrix']) {
      assert.ok(await page.isVisible(`#${id}`), `section #${id}`);
    }
    const data = await (await page.request.get(new globalThis.URL('existence.json', URL).href)).json();
    assert.equal(await page.locator('#features article[id^="feature-"]').count(), data.rows.length, 'a card per feature');
    const before = await L(() => window.WaveglassLanding.live.hold.join());
    await page.waitForFunction((b) => window.WaveglassLanding.live.hold.join() !== b, before, { timeout: 5000 });
    const lit = await L(() => {
      const c = document.getElementById('live-waterfall');
      const d = c.getContext('2d').getImageData(0, 0, c.width, 4).data;
      return d.some((v, i) => i % 4 !== 3 && v > 40);
    });
    assert.ok(lit, 'the waterfall paints rows');
    assert.equal(await page.getAttribute('meta[name="waveglass-revision"]', 'content'), (await (await page.request.get(new globalThis.URL('revision.txt', URL).href)).text()).trim());
    await page.screenshot({ path: path.join(OUT, 'landing.png'), fullPage: true });
  });

  await step('every link of the landing resolves', async () => {
    const { resolveLink } = await import('../scripts/links.mjs');
    const links = await page.$$eval('a[href], img[src]', (els) => els.map((e) => e.href || e.src));
    const base = new globalThis.URL(URL);
    const checked = new Map();
    for (const href of links) {
      const u = new globalThis.URL(href);
      if (u.origin === base.origin && u.pathname === base.pathname && u.hash && !u.search) {
        const id = decodeURIComponent(u.hash.slice(1).split('?')[0]);
        assert.ok(await page.$(`[id="${id}"]`), `${href}: no element #${id}`);
        continue;
      }
      const key = u.origin + u.pathname + u.search;
      if (checked.has(key) || (u.origin !== base.origin && !EXTERNAL)) continue;
      // A 429 from a site that limits its callers is no verdict (Verify production of aee45c0 once
      // failed on one from github.com): scripts/links.mjs waits it out or proves the file raw.
      const res = await resolveLink(async (k) => {
        const r = await page.request.get(k, { maxRedirects: 5, timeout: 20000 });
        return { status: r.status(), retryAfter: r.headers()['retry-after'] };
      }, key, { sleep: (ms) => page.waitForTimeout(ms) });
      checked.set(key, res.status);
      assert.equal(res.verdict, 'ok', `${key}: ${res.verdict}, ${res.status}${res.via ? ` via ${res.via}` : ''}`);
      if (u.hostname === 'github.com') await page.waitForTimeout(250); // spaced, not a burst
    }
    assert.ok([...checked.keys()].some((k) => /\/app\/\?/.test(k)), 'a link opens the radio');
    assert.ok(checked.size >= 10, `${checked.size} links checked`);
    if (EXTERNAL) assert.ok([...checked.keys()].some((k) => k.startsWith('https://github.com/')), 'the evidence links were opened');
  });

  await step('the matrix renders from existence.json, and its filter lives in the address', async () => {
    const data = await (await page.request.get(new globalThis.URL('existence.json', URL).href)).json();
    assert.equal(await page.locator('#matrix-body tr').count(), data.rows.length);
    assert.equal(await page.locator('#matrix-head th').count(), data.columns.length + 1);
    const cells = await page.$$eval('#matrix-body td', (tds) => tds.map((td) => ({ state: td.dataset.state, href: td.querySelector('a').getAttribute('href') })));
    assert.equal(cells.length, data.rows.length * data.columns.length);
    data.rows.forEach((r, i) => data.columns.forEach((c, j) => {
      const cell = cells[i * data.columns.length + j];
      const want = r.cells[c];
      assert.equal(cell.state, want.state, `${r.id} ${c}`);
      assert.equal(cell.href, want.state === 'yes' ? want.evidence[0].href : r.record, `${r.id} ${c}: its evidence`);
    }));
    for (const show of ['na', 'gap']) {
      await page.selectOption('#matrix-filter', show);
      const want = data.rows.filter((r) => data.columns.some((c) => r.cells[c].state === show)).length;
      assert.equal(await page.locator('#matrix-body tr').count(), want, `show=${show}`);
      assert.equal(hashParams().get('show'), show);
    }
    await page.reload();
    await ready();
    assert.equal(await page.inputValue('#matrix-filter'), 'gap', 'the filter survives a reload');
    await page.selectOption('#matrix-filter', 'all');
    assert.equal(hashParams().get('show'), null);
    assert.equal(await page.locator('#matrix-body tr').count(), data.rows.length);
  });

  await step('Start here routes every reader to the guides written for them', async () => {
    await page.goto(URL);
    await ready();
    const at = (p) => new globalThis.URL(p, URL).href;
    const guides = (await (await page.request.get(at('api/guides.json'))).json()).items;
    const cards = await page.$$eval('#start-here article[id^="start-"]', (a) => a.map((x) => x.id.replace('start-', '')));
    assert.ok(cards.length >= 2, cards.join());
    for (const a of cards) {
      // the guides of a card are exactly those whose audience names its readers
      const read = await page.$$eval(`#start-${a} > ul a`, (l) => l.map((x) => x.textContent.trim()));
      assert.deepEqual(read, guides.filter((g) => g.audience.split(', ').includes(a)).map((g) => g.title), `#start-${a}`);
      assert.ok(await page.locator(`#start-${a} a`).count() > read.length, `#start-${a}: and where to go next`);
    }
    // a reader follows a guide, and its page leads back to the card it came from
    const first = guides.find((g) => g.audience.split(', ').includes(cards[0]));
    await page.click(`#start-${cards[0]} a:text-is("${first.title}")`);
    await page.waitForFunction(() => window.WaveglassEntity && window.WaveglassEntity.ready, null, { timeout: 15000 });
    assert.equal(page.url(), at(`guides/${first.id}/`));
    assert.equal((await page.textContent('h1')).trim(), first.title);
    await page.click(`main a[href$="#start-${cards[0]}"]`);
    await ready();
    assert.equal(new globalThis.URL(page.url()).hash, `#start-${cards[0]}`, 'the landing keeps its own section, not forwarded to the radio');
    assert.equal(new globalThis.URL(page.url()).pathname, new globalThis.URL(URL).pathname);
    assert.ok(await page.isVisible(`#start-${cards[0]}`));
    // How it works and Run it name the guides too
    for (const s of ['how', 'run']) assert.ok(await page.locator(`#${s} a[href^="guides/"]`).count() >= 1, `#${s} links a guide`);
  });

  await step('the landing draws who talks to whom when it comes near, for the way the reader picks, and a link keeps it', async () => {
    const topo = (fn, arg) => page.evaluate(([src, x]) => new Function('f', 'x', `return (${src})(f, x)`)(window.WaveglassLanding.topology, x), [String(fn), arg]);
    const drawn = (n) => page.waitForFunction((k) => Number(document.getElementById('topology').dataset.drawn || 0) >= k, n, { timeout: 15000 });
    const asked = [];
    page.on('request', (r) => { if (/cytoscape|elk-/.test(r.url())) asked.push(r.url()); });
    await page.goto(URL);
    await ready();
    assert.deepEqual(asked, [], 'a graph library loads only when the figure comes near');
    await page.locator('#topology').scrollIntoViewIfNeeded();
    await drawn(1);
    assert.ok(asked.length >= 2, asked.join());
    const modes = await topo((f) => f.props.modes.map((m) => m.id));
    for (const m of modes) {
      const n = await topo((f) => Number(f.box.dataset.drawn));
      if (m !== modes[0]) {
        await page.locator(`#topology-frame input[value="${m}"]`).check({ force: true });
        await drawn(n + 1);
        assert.equal(hashParams().get('mode'), m);
      }
      const want = await topo((f, x) => f.props.edges.filter((e) => e.modes.includes(x)).length, m);
      assert.equal(await topo((f) => f.graph.cy.edges().length), want, m);
      assert.equal(await page.textContent('#topology-frame [data-fig-out="edges"]'), String(want));
      assert.equal(await page.textContent('#topology-frame [data-fig-out="about"]'), await topo((f, x) => f.props.modes.find((y) => y.id === x).about, m));
    }
    // a card breaks its label at a space or after a path's / or _, never inside a word
    const broken = () => topo((f) => {
      const parts = (text) => text.split(/[\s\u200b]+|(?<=[/_])/).filter(Boolean);
      return f.graph.cy.nodes('.card').map((n) => [n.data('label'), n._private.rscratch.labelWrapCachedText])
        .filter(([label, drawnAs]) => parts(drawnAs).join('|') !== parts(label).join('|'));
    });
    assert.deepEqual(await broken(), []);
    // maximized before its first drawing is done, it is drawn at the size it ends with
    await page.goto('about:blank');
    await page.goto(`${URL}#connect?max=topology-frame`);
    await ready();
    await drawn(1);
    await page.waitForFunction(() => window.WaveglassLanding.topology.graph.width === document.getElementById('topology').clientWidth);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.WaveglassLanding.topology.graph.width === document.getElementById('topology').clientWidth);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => window.WaveglassLanding.topology.graph.width < 390);
    assert.deepEqual(await broken(), [], 'on a phone too');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${URL}#?mode=${modes[modes.length - 1]}`);
    await page.reload();
    const last = modes[modes.length - 1];
    await page.reload();
    await ready();
    assert.ok(await page.isChecked(`#topology-frame input[value="${last}"]`), 'the way survives a reload');
    // a card of the graph leads to its page
    const hrefs = await topo((f) => f.props.nodes.map((n) => n.href));
    for (const h of new Set(hrefs)) assert.equal((await page.request.get(new globalThis.URL(h, URL).href)).status(), 200, h);
    await page.goto(URL);
    await ready();
  });

  await step('each station is marked once on the live band', async () => {
    for (const c of ['98', '100', '104']) {
      const mhz = await L((v) => { window.WaveglassLanding.retune(v, false);
        return window.WaveglassLanding.live.chart.getOption().series[1].data.map((d) => d.mhz); }, c);
      assert.ok(mhz.length > 0, c);
      assert.equal(new Set(mhz).size, mhz.length, `${c}: ${mhz.join()}`);
    }
    await L(() => window.WaveglassLanding.retune('98', false));
  });

  await step('the live band: the centre and the stations in view, and a marked station opens the radio', async () => {
    await page.evaluate(() => {
      const r = document.getElementById('live-centre');
      r.value = '100.0';
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(hashParams().get('f'), '100.0');
    assert.equal(await page.textContent('#live-out'), '100.0');
    const chips = await page.$$eval('#live-stations a', (a) => a.map((x) => x.getAttribute('href')));
    assert.ok(chips.length > 0 && chips.every((h) => /^app\/\?f=100\.000&m=wfm&listen=[\d.]+$/.test(h)), JSON.stringify(chips));
    await page.reload();
    await ready();
    assert.equal(await page.inputValue('#live-centre'), '100', 'the centre survives a reload');
    // freeze the band, then click the first marked station on the canvas
    await page.click('#live-pause');
    assert.equal(await L(() => window.WaveglassLanding.live.running), false);
    const target = await L(() => {
      const chart = echarts.getInstanceByDom(document.getElementById('live-spectrum'));
      const d = chart.getOption().series[1].data[0];
      const [x, y] = chart.convertToPixel({ seriesIndex: 1 }, d.value);
      return { x, y, href: d.href };
    });
    assert.match(target.href, /^app\/\?f=100\.000&m=wfm&listen=[\d.]+$/);
    // the navigation is caught before it leaves, so this document's coverage stays readable
    const isApp = (u) => new globalThis.URL(u).pathname.endsWith('/app/');
    await page.route(isApp, (route) => route.abort('aborted'));
    try {
      // the chart's own click on that mark (ECharts hit-tests the canvas; the handler is ours)
      const [req] = await Promise.all([page.waitForRequest((r) => isApp(r.url()), { timeout: 10000 }),
        L(() => {
          const chart = echarts.getInstanceByDom(document.getElementById('live-spectrum'));
          const d = chart.getOption().series[1].data[0];
          chart.trigger('click', { componentType: 'series', seriesIndex: 1, dataIndex: 0, data: d });
        })]);
      assert.equal(req.url(), new globalThis.URL(target.href, URL).href);
      // a click on the line, not on a mark, goes nowhere
      await L(() => echarts.getInstanceByDom(document.getElementById('live-spectrum')).trigger('click', { seriesIndex: 0, data: [100, -80] }));
    } finally {
      await page.unroute(isApp);
    }
    await page.click('#live-pause');
    assert.equal(await L(() => window.WaveglassLanding.live.running), true, 'the band runs again');
  });

  await step('maximize fills the viewport, survives a reload, and Escape restores and returns focus', async () => {
    for (const id of await page.$$eval('[data-max]', (b) => b.map((x) => x.dataset.max))) {
      await page.click(`[data-max="${id}"]`);
      assert.equal(hashParams().get('max'), id);
      const box = await page.locator(`#${id}`).boundingBox();
      assert.ok(box.width >= 1430 && box.height >= 890, `${id}: ${box.width}x${box.height}`);
      await page.reload();
      await ready();
      assert.ok(await L((x) => document.getElementById(x).classList.contains('viz-max'), id), `${id}: a deep link opens maximized`);
      await page.keyboard.press('Escape');
      assert.equal(await L((x) => document.getElementById(x).classList.contains('viz-max'), id), false);
      assert.equal(await L(() => document.activeElement.dataset.max), id, 'focus returns to the button');
      assert.equal(hashParams().get('max'), null);
    }
  });

  await step('the theme toggle switches the page and the band, and is remembered', async () => {
    const was = await L(() => document.documentElement.classList.contains('dark'));
    const painted = await L(() => window.WaveglassLanding.live.chart.getOption().series[0].lineStyle.color);
    await page.click('#live-pause'); // a still band, so the repaint is the theme's
    await page.click('#theme-toggle');
    assert.equal(await L(() => document.documentElement.classList.contains('dark')), !was);
    assert.equal(await L(() => localStorage.getItem('color-theme')), was ? 'light' : 'dark');
    assert.equal(await L(() => Alpine.store('theme').dark), !was, 'the Alpine store follows');
    assert.equal(await page.getAttribute('#theme-toggle', 'aria-pressed'), String(!was));
    assert.notEqual(await L(() => window.WaveglassLanding.live.chart.getOption().series[0].lineStyle.color), painted, 'the band repainted');
    await page.click('#theme-toggle');
    await page.click('#live-pause');
  });

  await step('on a desktop the live band and the matrix take their height, and the navbar shows its links', async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(URL);
    await ready();
    const h = await L(() => ({ band: document.getElementById('live-spectrum').getBoundingClientRect().height,
      matrix: document.querySelector('#matrix-frame [role="region"]').getBoundingClientRect().height,
      rows: document.querySelectorAll('#matrix-body tr').length }));
    assert.ok(h.band >= 150, `the live band is ${h.band} px high`);
    assert.ok(h.matrix >= h.rows * 40, `the matrix is ${h.matrix} px high for ${h.rows} rows`);
    assert.ok(await page.isVisible('#site-menu'), 'the menu is a row of links');
    assert.equal(await page.isVisible('[data-collapse-toggle="site-menu"]'), false, 'no menu button');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('reduced motion: one still band with its waterfall, and the button runs it', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await ready();
    assert.equal(await L(() => window.WaveglassLanding.live.running), false);
    await page.click('#live-pause');
    assert.equal(await L(() => window.WaveglassLanding.live.running), true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  await step('a link to the root that carries the radio\'s state opens the app', async () => {
    await page.goto(URL + '?f=98.000&m=wfm&listen=99.1&bw=150');
    await page.waitForURL(/\/app\/\?f=98\.000&m=wfm&listen=99\.1&bw=150/);
    await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.__sdr.params.width === 150000, null, { timeout: 20000 });
    await page.goto(URL + '#receiver');
    await page.waitForURL(/\/app\/#receiver$/);
    await page.goto(URL + '#matrix?show=gap');
    await ready();
    assert.match(page.url(), /\/#matrix\?show=gap$/, 'a section of the landing stays on the landing');
    assert.equal(await page.inputValue('#matrix-filter'), 'gap');
  });

  await step('every link into the radio opens it at the state it names, with no refusal', async () => {
    await page.goto(URL);
    await ready();
    // the radio over the internet stands at somebody's home: test/remote.cjs follows that link to one of its own
    const hrefs = [...new Set(await page.$$eval('a[href^="app/"]', (a) => a.map((x) => x.href)))].filter((h) => !/[?&]remote=/.test(h));
    assert.ok(hrefs.length >= 3, `${hrefs.length} links into the radio`);
    for (const href of hrefs) {
      const q = new globalThis.URL(href).searchParams;
      await page.goto(href);
      await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.__sdr.frames > 1, null, { timeout: 20000 });
      const p = await L(() => window.__sdr.params);
      if (q.has('f')) assert.equal(p.freq, Math.round(parseFloat(q.get('f')) * 1e6), `${href}: the centre`);
      if (q.has('listen')) assert.equal(p.listen, Math.round(parseFloat(q.get('listen')) * 1e6), `${href}: the station`);
      if (q.has('m')) assert.equal(p.mode, q.get('m'), `${href}: the mode`);
      assert.equal(await page.isVisible('#tune-error'), false, `${href}: the radio refused it`);
    }
  });

  await step('phone and desktop, light and dark: no horizontal scroll, and axe finds no WCAG 2.2 AA violation', async () => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    for (const [w, h] of [[390, 844], [1280, 900]]) {
      for (const theme of ['light', 'dark']) {
        await page.setViewportSize({ width: w, height: h });
        await page.evaluate((t) => localStorage.setItem('color-theme', t), theme);
        await page.goto(URL);
        await ready();
        assert.equal(await L(() => document.documentElement.classList.contains('dark')), theme === 'dark');
        const over = await L(() => {
          const wide = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1
            && ![...e.children].some((c) => c.getBoundingClientRect().right > window.innerWidth + 1))
            .filter((e) => !(e.parentElement && e.parentElement.closest('.overflow-x-auto')))
            .slice(0, 4).map((e) => `${e.tagName}#${e.id}.${String(e.className).slice(0, 60)} ${Math.round(e.getBoundingClientRect().right)}`);
          return { by: document.documentElement.scrollWidth - window.innerWidth, wide };
        });
        assert.ok(over.by <= 0, `${w}px ${theme}: the page scrolls sideways by ${over.by}px: ${over.wide.join(' | ')}`);
        await page.click('#live-pause'); // a still page, so axe measures what stays
        await page.addScriptTag({ content: axe });
        const v = await L(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
          .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));
        assert.deepEqual(v, [], `${w}px ${theme}`);
        await page.screenshot({ path: path.join(OUT, `landing-${w}-${theme}.png`) });
      }
    }
    await page.evaluate(() => localStorage.removeItem('color-theme'));
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('on a phone the page is short: rows a finger moves, every card within reach', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(URL);
    await ready();
    const tall = await L(() => document.documentElement.scrollHeight);
    assert.ok(tall < 20 * 844, `${tall} px is more than 20 screens`);
    const rows = await L(() => [...document.querySelectorAll('[data-row]')].map((r) => {
      const last = r.lastElementChild;
      last.scrollIntoView({ block: 'center', inline: 'nearest' });
      const b = last.getBoundingClientRect();
      return { moves: r.scrollWidth > r.clientWidth, left: Math.round(b.left), right: Math.round(b.right) };
    }));
    assert.equal(rows.length, 4);
    for (const r of rows) assert.ok(r.moves && r.left >= 0 && r.right <= 390, JSON.stringify(rows));
    // a card ends where its words do, however tall the longest of its row is
    const empty = await L(() => [...document.querySelectorAll('[data-row] > *')].map((c) => {
      const last = Math.max(...[...c.querySelectorAll('*')].filter((x) => x.offsetParent && !x.children.length).map((x) => x.getBoundingClientRect().bottom));
      return { card: (c.querySelector('h3') || c).textContent.trim().slice(0, 40), px: Math.round(c.getBoundingClientRect().bottom - last) };
    }).filter((c) => c.px > 60));
    assert.deepEqual(empty, [], 'no card stands half empty on a phone');
    assert.equal(await L(() => window.scrollX), 0, 'the page itself stays');
    const all = page.locator('#entity-kinds li[data-all].md\\:hidden a').first();
    assert.ok(await all.isVisible(), 'a long kind leads to its catalogue');
    const hidden = () => L(() => ['tools', 'operations'].map((k) => {
      const ul = document.querySelector(`#agents li[data-all] a[href$="${k}/"]`).closest('ul');
      return [...ul.children].filter((li) => !li.offsetParent).length;
    }));
    const rest = await hidden();
    assert.ok(rest.every((n) => n > 1), `long lists of tools and operations lead to their catalogues: ${rest}`);
    // the matrix scrolls in its frame, and gets the whole screen when it is asked for
    const table = () => L(() => document.querySelector('#matrix-frame .viz-fill').clientHeight);
    assert.ok(await table() <= 512, 'the matrix keeps to its frame');
    await page.click('#matrix-max');
    await page.waitForFunction(() => document.querySelector('#matrix-frame .viz-fill').clientHeight > 520);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#matrix-frame .viz-fill').clientHeight <= 512);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-row]')].every((r) => r.scrollWidth <= r.clientWidth));
    assert.equal(await all.isVisible(), false);
    // a wide screen shows more of them and still leads to the catalogue: a card beside a long list was 6,000 px of nothing
    const wide = await hidden();
    assert.ok(wide.every((n, i) => n > 0 && n < rest[i]), `${rest} are hidden on a phone, ${wide} on a wide screen`);
    const badges = await L(() => Math.max(...[...document.querySelectorAll('#entity-kinds ul')].map((ul) => [...ul.children].filter((li) => li.offsetParent).length)));
    assert.ok(badges <= 25, `${badges} badges of one kind and its link are shown on a wide screen`);
    const long = await L(() => document.documentElement.scrollHeight);
    assert.ok(long < 30 * 900, `${long} px is more than 30 screens of a wide page`);
    const blank = await L(() => [...document.querySelectorAll('[data-row]')].flatMap((r) => [...r.children].map((c) => {
      const last = Math.max(...[...c.querySelectorAll('*')].filter((x) => x.offsetParent && !x.children.length).map((x) => x.getBoundingClientRect().bottom));
      return { card: (c.querySelector('h3') || c).textContent.trim().slice(0, 40), px: Math.round(c.getBoundingClientRect().bottom - last) };
    })).filter((c) => c.px > 450));
    assert.deepEqual(blank, [], 'no card stands empty beside a long one');
    // each figure holds its place before it loads
    assert.ok(await L(() => [...document.querySelectorAll('#figures img')].every((i) => i.getAttribute('width') && i.getAttribute('height'))));
  });

  await step('no console errors', async () => {
    // the radio asks api/status, which the static site answers (no 404); the navigation the test
    // catches is reported as aborted
    const left = consoleErrors.filter((m) => !/ERR_ABORTED/.test(m));
    assert.deepEqual(left, [], JSON.stringify(left).slice(0, 400));
  });

  if (coverage) {
    const reading = await coverage.stop();
    fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(reading));
    console.log(`coverage: ${Object.keys(reading).join(', ')} -> ${process.env.WG_COVERAGE}`);
  }
  await browser.close();
  console.log(results.join('\n'));
  console.log(failures ? `landing: ${failures} failed` : `landing: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

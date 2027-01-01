// End-to-end test of waveglass in a real browser (Chrome via playwright-core).
//
//   node test/e2e.cjs --mode sim  [--url http://127.0.0.1:8075/]   server with driver=sim
//   WAVEGLASS_REAL_RADIO=yes node test/e2e.cjs --mode live [--url http://127.0.0.1:8073/]   server with the real radio
//   node test/e2e.cjs --mode demo [--url http://127.0.0.1:8076/app/] the static page, no server
//   [--engine worklet|buffered]  the audio engine the page must pick (buffered: a plain-HTTP
//                                origin that is not localhost, where AudioWorklet is withheld)
//   [--chrome /usr/bin/google-chrome] [--out test/.out]
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran, in the page and its Workers
//
// Every mode: frames arrive, both charts render at full width, the waterfall fills, the signals
// list fills, a click and the keyboard tune the receiver, Space plays measurable audio, a band
// retunes the radio and the URL, the URL survives a reload, maximize and Escape, a bad tune is
// refused with its reason, pause and resume, dark mode, the shortcuts dialog, the explain view with
// the mode's signal chain, and every entity on screen linking to its page. sim and demo also
// check every mode by ear: the invented stations carry 880 Hz (WFM, 99.1 MHz), 1000 Hz (NFM,
// 446.05625 MHz) and 700 Hz (AM, 124.45 MHz). Exit 0 pass, 1 fail, 4 disk guard.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { ours } = require('./request.cjs');
const { meant, simulated: noRadio } = require('./no-radio.cjs');
const { own, said, shared, join } = require('./own-page.cjs');
const { chooseBand, showBand, pane, forget, radios, row, press, agree, kind, add, APART, nobodyWaits, MEETING, tuneForm: fillTuneForm, arrives, unfolds, centred } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
// a word it does not know would start the whole suite on the default port, on a radio another run is testing
const unknown = argv.filter((a, i) => i % 2 === 0 && !['--mode', '--url', '--engine', '--chrome', '--out', '--tag'].includes(a));
if (unknown.length) { console.error(`e2e: unknown argument ${unknown.join(' ')}`); process.exit(2); }
const MODE = flag('--mode', 'sim');
const HOME = flag('--station', MODE === 'demo' ? 'Simulated radio' : 'ci'); // what the page's own radio is called
const URL = flag('--url', { sim: 'http://127.0.0.1:8075/', live: 'http://127.0.0.1:8073/', demo: 'http://127.0.0.1:8076/app/' }[MODE]);
const ENGINE = flag('--engine', '');
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const TAG = flag('--tag', MODE);
const MIN_FREE = Number(process.env.MIN_FREE_GIB || 2);
const freeGiB = () => { const s = fs.statfsSync(__dirname); return (s.bavail * s.bsize) / 2 ** 30; };
if (!['sim', 'live', 'demo'].includes(MODE)) { console.error(`unknown mode ${MODE}`); process.exit(1); }
if (freeGiB() < MIN_FREE) { console.error(`e2e: ${freeGiB().toFixed(1)} GiB free, under ${MIN_FREE}`); process.exit(4); }

// a chart takes its box's new size a frame after the window does; what is measured before that is no layout
const CHARTS_FIT = () => ['chart-spectrum', 'chart-waterfall'].every((id) => {
  const box = document.getElementById(id);
  const c = echarts.getInstanceByDom(box);
  return c && Math.abs(c.getWidth() - box.clientWidth) <= 1 && Math.abs(c.getHeight() - box.clientHeight) <= 1;
});
const results = [];
const say = (line) => { results.push(line); console.log(line); };
let failures = 0;
const tunes = []; // the last tune answers, printed with a failure
/** Shows every control of the receiver. The button is a switch, so it is pressed only while the FM view hides them. */
async function allControls(p) {
  if (await p.evaluate(() => document.documentElement.classList.contains('fm-desk'))) await p.click('#fm-layout');
}

// releases the mouse and lets the picture run, and says what was not so (shared() in test/own-page.cjs), once there is a page
let rest = async () => [];
async function step(name, fn) {
  let fault = null;
  let after = '';
  try { await fn(); } catch (e) { fault = e; }
  try {
    const left = await rest();
    if (left.length) fault ??= new Error(`it passed and left ${left.join(' and ')}`);
  } catch (e) { after = e.message.split('\n')[0]; }
  if (!fault && !after) { say(`ok   ${name}`); return; }
  failures += 1;
  // an assertion's first line says only that values differ: keep the values too
  const lines = (fault ? fault.message : 'it passed, and the page was not put to rest').split('\n').filter((l) => l.trim());
  const over = lines.slice(4).find((l) => l.includes('intercepts pointer events')); // what lay over the control, far down in the log
  const msg = [...lines.slice(0, 4), ...(over ? [over.trim()] : [])].join(' ');
  say(`FAIL ${name}: ${msg}\n     last tunes: ${tunes.slice(-3).join(' | ')}${after && `\n     after it: ${after}`}`);
}

// Why the list of aircraft is not whole: what each lacks, and the samples that were lost on the way. The
// simulated air sends its twelve messages once in every two seconds of samples.
async function aircraftHeard(page) {
  const said = await page.evaluate(() => window.WaveglassApp.AGENT.devices()).catch((e) => ({ why: e.message.split('\n')[0], devices: [] }));
  const all = ['callsign', 'altitude', 'speed', 'track', 'climb', 'latitude', 'longitude'];
  const lacks = said.devices.map((d) => `device ${d.device} with ${d.readings} readings lacks ${all.filter((k) => !(k in d.values)).join(', ') || 'nothing'}`);
  const rows = await page.locator('#panel-devices li').count().catch(() => 'no'); // a page that died hides no first error
  return [said.why || `${said.bursts} messages heard, samples lost ${said.gaps} times, ${said.missing_s} s in all`, `${said.devices.length} aircraft in the report, ${rows} rows on the page`, ...lacks].join('; ');
}

// The dominant audible frequency and the level of what the player is playing, from its analyser,
// averaged over a few reads so one quiet moment of real programme does not decide.
const audioProbe = async (page) => page.evaluate(async () => {
  const a = window.__sdr.player.analyser;
  const sum = new Float32Array(a.frequencyBinCount);
  for (let k = 0; k < 8; k++) {
    const f = new Float32Array(a.frequencyBinCount);
    a.getFloatFrequencyData(f);
    for (let i = 0; i < f.length; i++) sum[i] += Math.pow(10, f[i] / 10);
    await new Promise((r) => setTimeout(r, 60));
  }
  let best = 5;
  for (let i = 5; i < sum.length; i++) if (sum[i] > sum[best]) best = i;
  return { hz: (best * a.context.sampleRate) / a.fftSize, rms: window.__sdr.audioRms || 0, stats: window.__sdr.audio };
});

(async () => {
  if (MODE === 'live') meant('--mode live');
  if (MODE === 'sim') await noRadio(URL);
  if (MODE !== 'live') await ours(URL); // the real radio may run another build than this tree's
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-features=WebMCP', ...APART] });
  const gate = []; // what the page asked the rendezvous, and who answered
  const consoleErrors = [];
  // what every page of the suite has around it, before its first load
  const furnish = async (p) => {
    await nobodyWaits(p.context()); // on production too: an outage of the rendezvous is no fault of the page
    if (process.env.WG_WAIT_MS) p.setDefaultTimeout(Number(process.env.WG_WAIT_MS)); // a shorter wait for a missing element, while a change is in work
    // a HackRF over WebUSB, modelled (test/fake-hackrf.js): the browser cannot be handed a real one
    if (MODE !== 'live') await p.addInitScript({ path: path.join(__dirname, 'fake-hackrf.js') });
    if (MODE !== 'live') await p.addInitScript({ path: path.join(__dirname, 'fake-flipper.js') }); // and a Flipper Zero, over Web Serial
  };
  // WG_COVERAGE=<file>: what the pages and their Workers ran of src/*.js, for scripts/coverage.mjs
  const readings = process.env.WG_COVERAGE ? [] : null;
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  // The page of the steps, opened afresh at fixed points: one page for all of them had no memory left after some 45
  // loads, while the recorder of its lines still kept every document it left. None comes near half of that, and where steps bring more loads the suite asks for one more point.
  const suite = shared(context, { most: 20, readings, prepare: async (p) => { await furnish(p); listen(p); } });
  const listen = (p) => {
    p.on('requestfinished', (r) => { if (r.url().startsWith(MEETING)) gate.push('answered here'); });
    // a page that is left while it asks drops the request (net::ERR_ABORTED): nobody failed to answer
    p.on('requestfailed', (r) => { if (r.url().startsWith(MEETING) && r.failure().errorText !== 'net::ERR_ABORTED') gate.push(r.failure().errorText); });
    p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(said(m)); });
    p.on('pageerror', (e) => consoleErrors.push(e.message));
    p.on('response', (r) => {
      if (r.url().includes('api/tune')) r.text().then((t) => tunes.push(`${r.status()} ${t.slice(0, 140)}`), () => {});
    });
  };
  let page = await suite.open();
  rest = suite.rest;
  /** Between two steps, where the one before leaves the page as a load of its address does. */
  const afresh = (where) => step(`a new page goes on ${where}`, async () => {
    const next = await suite.afresh();
    page = next.page;
    await page.waitForFunction(() => window.__sdr && window.__sdr.last, null, { timeout: 20000 });
    if (next.fault) throw next.fault;
  });
  const simulated = MODE !== 'live';
  // with a server: the WebMCP agent's two bad tunes (a frequency, a width), the form's, and the
  // direct POST each log one 400. Counted where each is provoked, so a step cut short by a failure
  // does not shift the count a later step checks.
  let expected400s = 0;
  const provoked400 = () => { if (MODE !== 'demo') expected400s += 1; };
  const dialText = () => page.evaluate(() => document.getElementById('freq-display').textContent.replace(/\s/g, ''));

  // The radio links every entity on screen to its page by its address on the site (server/entities.json).
  // Off production those addresses are answered from dist/, the build the site deploys; on production
  // (Verify production runs this test there) by the site itself.
  const ENTITIES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'entities.json'), 'utf8'));
  const SITE = ENTITIES.site;
  const DIST = path.join(__dirname, '..', 'dist');
  const onSite = URL.startsWith(SITE);
  const distFile = (href) => path.join(DIST, decodeURIComponent(href.slice(SITE.length)), 'index.html');
  const answerSite = async (context) => {
    if (onSite) return;
    await context.route(`${SITE}**`, (route) => {
      let f = path.join(DIST, decodeURIComponent(new globalThis.URL(route.request().url()).pathname.slice(new globalThis.URL(SITE).pathname.length)));
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      return f.startsWith(DIST) && fs.existsSync(f) ? route.fulfill({ path: f }) : route.fulfill({ status: 404, body: 'not in dist/' });
    });
  };
  await answerSite(page.context());
  // The ADS-B Map tab's basemap (OpenFreeMap tiles) is a free online enhancement; the panel is built
  // to place the aircraft without it (src/panels/map.js: the markers are DOM overlays added whether or
  // not the style loads). Answer the tile host with a blank but valid MapLibre style instead of the
  // CDN — in the simulated/demo runs and on production alike — so this suite needs no network for the
  // basemap and the Map-tab step below still proves the reader sees the aircraft over a blank basemap.
  // The style draws nothing (an empty geojson source, used by a layer with no features) but carries an
  // attribution, so MapLibre still shows its attribution control — the #panel-map summary button that
  // every-control-tested expects a test to click. It references no sprite, glyph or tile, so nothing
  // else is fetched; and fulfilling (not aborting) logs no net::ERR_FAILED for "no console errors".
  const BLANK_BASEMAP = JSON.stringify({
    version: 8,
    sources: { 'wg-blank': { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: '© OpenFreeMap' } },
    layers: [{ id: 'wg-blank', type: 'circle', source: 'wg-blank' }],
  });
  const answerBasemap = (context) => context.route(/openfreemap\.org/, (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: BLANK_BASEMAP,
  }));
  await answerBasemap(page.context());
  const pageOf = (key) => ENTITIES.entities.find((e) => `${e.kind}:${e.id}` === key);
  // A link to an entity: the page entities.json names for it, one dist/ holds, opened in a new tab.
  async function assertEntityLink(link, key) {
    const e = pageOf(key);
    assert.ok(e, `${key} is an entity`);
    assert.equal(await link.getAttribute('href'), e.page, `${key}: its page`);
    if (!onSite) assert.ok(fs.existsSync(distFile(e.page)), `${e.page} is a page of dist/`);
    assert.equal(await link.getAttribute('target'), '_blank', `${key}: a new tab, so the radio keeps playing`);
    assert.match(await link.getAttribute('rel'), /\bnoopener\b/);
    return e;
  }
  // A real click on it opens the entity's own page.
  async function followEntityLink(link, key) {
    const e = await assertEntityLink(link, key);
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    try {
      await tab.waitForLoadState('domcontentloaded');
      assert.equal(tab.url(), e.page, `${key}: the tab opened`);
      assert.equal((await tab.textContent('h1')).trim(), e.title, `${key}: the page is the entity's`);
    } finally {
      await tab.close();
    }
  }

  async function listenAndHear(expectHz, label) {
    if (!(await page.evaluate(() => !!window.__sdr.player))) {
      await page.locator('#spectrum-title').click(); // focus on the page, not on a control
      await page.keyboard.press('Space');
    }
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.audio && window.__sdr.audio.received > 1.0, null, { timeout: 20000 });
    await page.waitForFunction(() => (window.__sdr.audioRms || 0) > 0.02, null, { timeout: 10000 });
    // after a retune the player still holds up to half a second of the old channel and the filters
    // settle: wait for the tone, within a deadline, rather than for a fixed time
    let p = await audioProbe(page);
    for (const until = Date.now() + 6000; expectHz && Math.abs(p.hz - expectHz) >= 40 && Date.now() < until;) {
      p = await audioProbe(page);
    }
    if (expectHz) assert.ok(Math.abs(p.hz - expectHz) < 40, `${label}: dominant ${p.hz.toFixed(0)} Hz, expected ${expectHz}`);
    return p;
  }

  // a receiver on a server always reads its channel, so only the page alone can stand with no station
  if (MODE === 'demo') await step('with no station chosen the FM card says what to do, whole beside the tree', async () => {
    const size = page.viewportSize();
    try {
      await page.goto(URL + '?f=98.000&sr=8&m=wfm');
      await page.waitForSelector('.fm-desk #rds-empty');
      for (const width of [1440, 1280, 1024]) {
        await page.setViewportSize({ width, height: 800 });
        // a text that scrolls is out of a keyboard's reach
        assert.deepEqual(await page.evaluate(() => { const e = document.getElementById('now-playing'); return [e.scrollHeight > e.clientHeight, e.innerText.trim().length > 0]; }), [false, true], width + ' px: the empty card fits');
      }
    } finally { await page.setViewportSize(size); }
  });

  await step('FM listening view keeps the tree of bands, the dial, the waterfall and the station list together', async () => {
    const size = page.viewportSize();
    try {
    await page.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1');
    await page.waitForFunction(() => window.__sdr?.frames > 4);
    await page.waitForSelector('#frame-spectrum #hearing');
    assert.ok(await page.isVisible('#fm-waterfall'));
    // the owner's word (2026-12-26): the tree of bands is never lost, on the view opened first least of all
    assert.ok(await page.isVisible('#bands-list [data-band="fm-broadcast"]'), 'the tree of bands, open at the band');
    assert.equal(await page.getAttribute('#rail [data-pane-open="tune"]', 'aria-expanded'), 'true');
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForFunction(CHARTS_FIT);
      const fit = await page.evaluate(() => {
        const get = (s) => document.querySelector(s);
        const box = (s) => get(s).getBoundingClientRect();
        const cut = ['#receiver', '#main-content', '#band-view', '#hearing', '#frame-spectrum']
          .filter((s) => get(s).scrollWidth > get(s).clientWidth + 1);
        // side by side from the left, none over another, and nothing of the receiver outside it
        const row = ['#sidebar', '#receiver', '#band-view'].map(box);
        const apart = row.every((b, i) => b.width > 0 && (!i || b.left >= row[i - 1].right));
        // a name is read whole, in the tree's signals and among the stations
        const short = [...document.querySelectorAll('#signals-list [data-first], #panel-stations li [data-name], #rds-ps')]
          .filter((n) => n.checkVisibility() && n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent);
        const shown = [...document.querySelectorAll('#receiver button, #hearing :is(button, input)')].filter((b) => b.checkVisibility());
        const out = shown.filter((b) => { const at = b.getBoundingClientRect(), of = b.closest('#receiver, #frame-spectrum').getBoundingClientRect(); return at.right > of.right || at.left < of.left; }).map((b) => b.id);
        const under = box('#in-squelch').right > box('#out-squelch').left || box('#in-squelch').width < 40;
        return { cut, apart, out, short, under, aligned: box('#receiver').top === box('#band-view').top,
          bottom: box('#hearing').bottom, top: box('#chart-waterfall').bottom };
      });
      assert.deepEqual(fit.cut, [], width + ' px');
      assert.ok(fit.apart, width + ' px: the tree, the receiver and the stations side by side');
      assert.deepEqual(fit.short, [], width + ' px: a name cut off');
      assert.ok(!fit.under, width + ' px: the squelch has no room for its slider');
      assert.deepEqual(fit.out, [], width + ' px: a control outside its card');
      assert.ok(fit.aligned && fit.bottom > fit.top && fit.bottom <= 800, JSON.stringify(fit));
      // the stations' panel widens beside the tree as well, and gives the room back
      const panel = () => page.evaluate(() => document.getElementById('band-view').getBoundingClientRect().width);
      const narrow = await panel();
      await page.click('#btn-expand-panel');
      assert.equal(await page.getAttribute('#btn-expand-panel', 'aria-pressed'), 'true');
      assert.ok(await panel() > narrow + 20, `${width} px: the panel widens, from ${narrow} to ${await panel()}`);
      await page.click('#btn-expand-panel');
      assert.equal(await panel(), narrow, width + ' px: the panel gives the room back');
    }
    // on a low screen the charts keep their part: the full layout's 45 % less the FM view's own row of sound
    for (const [width, part] of [[1280, 0.43], [1024, 0.38]]) {
      await page.setViewportSize({ width, height: 768 });
      await page.waitForFunction(CHARTS_FIT);
      const got = await page.evaluate(() => ['chart-spectrum', 'chart-waterfall'].reduce((s, id) => s + document.getElementById(id).clientHeight, 0) / innerHeight);
      assert.ok(got >= part, `${width}x768: the charts get ${got.toFixed(3)} of the height`);
    }
    await page.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1');
    await page.waitForFunction(() => window.__sdr?.frames > 4);
    await page.setViewportSize({ width: 1600, height: 1000 });
    for (const scale of [2, 4, 1]) {
      const button = '#fm-zoom [data-scale="' + scale + '"]';
      await page.click(button);
      await page.waitForSelector(button + '[aria-pressed=true]');
      await page.waitForFunction((x) => {
        const [left, right] = window.__sdr.wfWindow;
        return Math.abs(right - left - 8 / x) < 0.02;
      }, scale);
    }
    await page.click('#fm-layout');
    await page.waitForSelector('#receiver #hearing');
    await page.click('#fm-layout');
    await page.waitForSelector('#frame-spectrum #hearing');
    // the tree goes only when the reader folds it, and comes back without leaving the view
    await page.click('#rail [data-pane-open="tune"]');
    await page.waitForSelector('#bands-list', { state: 'hidden' });
    await page.click('#rail [data-pane-open="tune"]');
    await page.waitForSelector('#bands-list');
    assert.ok(await page.isVisible('#frame-spectrum #hearing'), 'still the FM view');
    assert.equal(await page.evaluate(() => window.__sdr.dial), 99100000);
    await page.click('#fm-layout'); // the steps after this one use every control
    await page.waitForSelector('#receiver #hearing');
    assert.equal(await page.locator('#btn-remember').count(), 1);
    } finally { // the steps after this one use every control on a wide page, whatever this one found
      await page.setViewportSize(size);
      if (await page.evaluate(() => document.documentElement.classList.contains('fm-desk'))) await page.click('#fm-layout');
    }
  });

  if (MODE === 'sim') await step('replay a server IQ recording in the page', async () => {
    const { recording, error } = await page.evaluate(async () => {
      const response = await fetch('/api/recording?seconds=0.02');
      if (!response.ok) throw new Error('IQ recording failed, HTTP ' + response.status);
      const iq = new Uint8Array(await response.arrayBuffer());
      const records = JSON.parse(document.getElementById('protocols-data').textContent).protocols;
      const wasm = await window.WaveglassDsp.load();
      const cut = window.WaveglassDevices.replay(wasm, iq, records);
      let error = '';
      try { window.WaveglassDevices.replay(wasm, new Uint8Array(600), records); }
      catch (e) { error = e.message; }
      return { recording: cut.recording, error };
    });
    assert.equal(recording.seconds, 0.02);
    assert.ok(recording.parts.length > 0);
    assert.match(error, /not a tar archive/);
  });

  if (MODE === 'demo') await step('a narrower plan keeps exactly the referenced uses', async () => {
    const result = await page.evaluate(() => {
      const plan = JSON.parse(document.getElementById('plan-data').textContent);
      const limit = 108e6;
      const cut = window.WaveglassAllocations.trim(plan, limit);
      const used = [...new Set(cut.places.map((p) => p[2]))].sort();
      return {
        all: plan.places.length, kept: cut.places.length, used, ids: Object.keys(cut.uses).sort(),
        limited: cut.blocks.every((b) => b.from < limit)
          && [cut.places, cut.steps, cut.channels].every((rows) => rows.every(([f]) => f < limit)),
      };
    });
    assert.ok(result.limited && result.kept > 0 && result.kept < result.all);
    assert.deepEqual(result.ids, result.used);
  });

  if (MODE === 'demo') await step('local band order and a direct match by protocol', async () => {
    for (const language of ['cs', 'en']) {
      const route = new globalThis.URL(URL);
      route.pathname = route.pathname.replace(/(?:cs\/)?app\/$/,
        language === 'cs' ? 'cs/app/' : 'app/');
      await page.goto(route.href + '?demo=1&f=98.000&sr=8&m=wfm');
      await page.waitForFunction(() => window.__sdr?.frames > 3);
      await page.click('#btn-bands');
      assert.equal(await page.getAttribute('html', 'lang'), language);
      const levels = await page.evaluate(() => {
        const byName = new Intl.Collator(document.documentElement.lang, { numeric: true });
        const errors = [];
        const menus = document.querySelectorAll('#bands-list, #bands-list ul');
        for (const menu of menus) {
          const labels = [...menu.children].map((li) => {
            const label = li.querySelector(
              ':scope > details > summary > span, :scope > button > span > span');
            return label.textContent.trim();
          });
          for (let i = 1; i < labels.length; i++) {
            const pair = labels.slice(i - 1, i + 1);
            const numbers = pair.map((v) => parseFloat(v));
            const after = pair.every((v) => /^[\d.,–-]+$/.test(v))
              ? numbers[0] > numbers[1] : byName.compare(...pair) > 0;
            if (after) errors.push(pair);
          }
        }
        return { branches: menus.length, errors };
      });
      assert.ok(levels.branches > 5);
      assert.deepEqual(levels.errors, []);
      const choices = [
        ['433,92', '433-mhz-ism'], ['446', 'pmr446'], ['FM', 'fm-broadcast'],
        ['PMR', 'pmr446'], ['adsb', 'ads-b'], ['Mode S', 'ads-b'], ['wifi', 'wi-fi-2-4-ghz'],
        ['Nexus', '433-mhz-ism'], ['EV1527', '433-mhz-ism'], ['HT12E', '433-mhz-ism'],
      ];
      for (const [needle, id] of choices) {
        await page.fill('#bands-find', needle);
        assert.equal(await page.getAttribute('#band-choice', 'data-band'), id, needle);
      }
      if (language === 'cs') await page.press('#bands-find', 'Enter');
      else await page.click('#band-choice');
      await page.waitForSelector('#tab-devices');
      await page.waitForFunction(() => window.__sdr.last.freq === 434e6);
      await page.fill('#bands-find', '');
      assert.ok(await page.isHidden('#band-choice'));
    }
  });

  if (simulated) await step('a link restores the spectrum zoom around the selected frequency', async () => {
    await page.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1&zoom=4');
    await page.waitForFunction(() => window.__sdr?.frames > 3 && window.__sdr.wfWindow);
    const [left, right] = await page.evaluate(() => window.__sdr.wfWindow);
    assert.ok(Math.abs((left + right) / 2 - 99.1) < 0.02);
    assert.ok(Math.abs(right - left - 2) < 0.02);
    // The full navigation buttons replace the FM presets when the tuning pane opens.
    await pane(page, 'tune');
    await page.click('#zoom-fit');
    assert.deepEqual(await page.evaluate(() => window.__sdr.zoom), [0, 100]);
    assert.ok(!new globalThis.URL(page.url()).searchParams.has('zoom'));
  });

  await step('page loads with tuning from the URL', async () => {
    await page.goto(URL + '?f=98.000&sr=8&fft=4096&lna=24&vga=20&amp=0&m=wfm&step=100000');
    await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.__sdr.params.freq === 98e6);
  });

  await step(`frames arrive (${MODE})`, async () => {
    await page.waitForFunction(() => window.__sdr.frames >= 10 && window.__sdr.last.freq === 98e6, null, { timeout: 30000 });
    const last = await page.evaluate(() => window.__sdr.last);
    assert.equal(last.schema, 'frame/1');
    assert.equal(last.bins, 1024);
    assert.equal(last.simulated, simulated);
    assert.ok(last.floor < -20 && last.floor > -140, `plausible noise floor ${last.floor}`);
    assert.match(await page.textContent('#conn-badge'), simulated ? /streaming/ : /live/);
    const fps = parseFloat(await page.textContent('#kpi-fps'));
    assert.ok(fps > 2 && fps < 45, `frame rate ${fps}`);
  });

  await step('the picture moves three times as often as the panels count, and the waterfall keeps its 24 seconds', async () => {
    const seen = await page.evaluate(async () => {
      const s = window.__sdr; const [n, t] = [s.frames, performance.now()];
      await new Promise((r) => setTimeout(r, 3000));
      const axis = echarts.getInstanceByDom(document.getElementById('chart-waterfall')).getOption().yAxis[0];
      return { looks: ((s.frames - n) * 1000) / (performance.now() - t), drawn: s.fps, oldest: axis.axisLabel.formatter(axis.max), first: axis.axisLabel.formatter(axis.interval) };
    });
    assert.ok(seen.drawn > 2 * seen.looks, JSON.stringify(seen));
    assert.deepEqual([seen.first, seen.oldest], ['5 s', '24 s']);
  });

  await step('the page says what it measures, and whether it is simulated', async () => {
    assert.match(await page.textContent('#honesty'), MODE === 'demo' ? /RBW 1\.95 kHz · drawn by the demo · LNA 24 · VGA 20 dB/ : /RBW 1\.95 kHz · 8 averages · LNA 24 · VGA 20 dB/);
    assert.equal(await page.isVisible('#sim-badge'), simulated);
    assert.equal(await page.isVisible('#demo-banner'), MODE === 'demo');
  });

  await step('both charts render at a real width and the waterfall fills', async () => {
    const widths = await page.evaluate(() => ['chart-spectrum', 'chart-waterfall'].map((id) => {
      const c = echarts.getInstanceByDom(document.getElementById(id));
      return c ? c.getWidth() : 0;
    }));
    for (const w of widths) assert.ok(w > 600, `chart width ${w}`);
    assert.ok(await page.evaluate(() => window.__sdr.wfRows) >= 10, 'waterfall rows');
  });

  await step('the spectrum draws where the noise stands along the band, and the reading at the dial is measured from it', async () => {
    const drawn = await page.waitForFunction(() => {
      const frame = window.__sdr.last;
      const chart = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
      const line = chart && chart.getOption().series.find((s) => s.id === 'floor');
      if (!frame || !line || line.data.length !== frame.bins) return null;
      return { floors: (frame.floors || []).length, levels: line.data.map((d) => d[1]), median: Array.from(frame.db).sort((x, y) => x - y)[frame.bins >> 1],
        said: document.getElementById('rf-floor').textContent };
    }).then((h) => h.jsonValue());
    assert.equal(drawn.floors, MODE === 'demo' ? 0 : 33, 'a curve of the radio; the noise the page makes itself is flat');
    assert.ok(drawn.levels.every(Number.isFinite));
    if (simulated) for (const v of drawn.levels) assert.ok(Math.abs(v - drawn.median) < 6, `a level noise: ${v} at ${drawn.median}`);
    assert.match(drawn.said, /dBFS$/);
  });

  await step('the radio fits one screen: no page scroll, the charts take most of it', async () => {
    try {
      for (const [w, h] of [[1600, 1000], [1366, 768], [1280, 768]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction((cw) => echarts.getInstanceByDom(document.getElementById('chart-waterfall')).getWidth() < cw, w - 288);
      await page.waitForFunction(CHARTS_FIT);
      const m = await page.evaluate(() => {
        const r = (id) => document.getElementById(id).getBoundingClientRect();
        const main = document.getElementById('main-content');
        return { page: document.documentElement.scrollHeight, inner: innerHeight, over: main.scrollHeight - main.clientHeight,
          charts: r('chart-spectrum').height + r('chart-waterfall').height, waterfall: r('chart-waterfall').bottom };
      });
      assert.ok(m.page <= m.inner, `${w}x${h}: the page scrolls (${m.page} > ${m.inner})`);
      assert.ok(m.over <= 1 && m.waterfall <= m.inner, `${w}x${h}: the main area overflows by ${m.over} px`);
      assert.ok(m.charts >= 0.45 * m.inner, `${w}x${h}: the charts get ${m.charts} of ${m.inner} px`);
      }
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 }); // the steps after it run at full size
    }
  });

  await step('what the radio says of itself is never cut, on a phone or a desktop', async () => {
    try {
      for (const [w, h] of [[390, 844], [768, 1024], [1280, 800]]) {
        await page.setViewportSize({ width: w, height: h });
        const cut = await page.evaluate(() => ['honesty', 'record-state'].filter((id) => {
          const e = document.getElementById(id);
          return e.scrollWidth > e.clientWidth || getComputedStyle(e).textOverflow === 'ellipsis';
        }));
        assert.deepEqual(cut, [], `${w}px`);
      }
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 });
      await page.waitForFunction(() => echarts.getInstanceByDom(document.getElementById('chart-waterfall')).getWidth() > 600);
    }
  });

  await step('station card names the device and the served revision', async () => {
    await page.waitForFunction(() => /Device/.test(document.getElementById('station-list').textContent));
    const text = await page.textContent('#station-list');
    if (MODE === 'live') { assert.match(text, /HackRF One/); assert.match(text, /waveglass: active/); }
    else assert.match(text, /Simulated radio/);
    assert.match(text, new RegExp(`algoglyph dsp [0-9a-f]{8} · ${MODE === 'demo' ? 'wasm in a Worker' : 'native, on the server'}`));
    assert.notEqual((await page.textContent('#foot-revision')).trim(), '–');
  });

  await step('every DSP stage links to its live algoglyph plate, in a new tab; a stage whose plate is not live has no link', async () => {
    // server/algoglyph-plates.json: the snapshot of algoglyph's catalogue the page is built from
    const snap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'algoglyph-plates.json'), 'utf8'));
    const live = new Set(Object.keys(snap.entries).filter((id) => snap.entries[id].status === 'live'));
    await pane(page, 'about');
    const items = page.locator('#dsp-chain-list > li');
    assert.equal(await items.count(), snap.stages.length);
    let linked = 0;
    for (const [i, s] of snap.stages.entries()) {
      const li = items.nth(i);
      assert.equal(await li.getAttribute('data-stage'), s.id);
      const links = li.locator('a');
      if (s.plate.id && live.has(s.plate.id)) {
        linked += 1;
        assert.equal(await links.count(), 1, `${s.id}: one link`);
        assert.equal(await links.getAttribute('href'), `${snap.base}#/p/${s.plate.id}`);
        assert.equal(await links.getAttribute('target'), '_blank');
        assert.match(await links.getAttribute('rel'), /\bnoopener\b/);
        const name = page.getByRole('link', {
          name: new RegExp(`^${s.name} ?\\(algoglyph plate: ${s.plate.title}, opens in a new tab\\)$`) });
        assert.equal(await name.count(), 1, `${s.id}: the link's accessible name says it opens algoglyph in a new tab`
          + ` (sidebar aria-hidden=${await page.getAttribute('#sidebar', 'aria-hidden')}, text ${JSON.stringify(await links.textContent())})`);
      } else {
        assert.equal(await links.count(), 0, `${s.id}: ${s.plate.status}, so no link`);
        assert.match(await li.textContent(), s.plate.status === 'planned' ? /planned in algoglyph/ : /no algoglyph plate yet/);
      }
    }
    assert.ok(linked > 0 && linked === snap.stages.filter((s) => s.plate.url).length, `${linked} stages linked`);
  });

  // The sidebar is a fixed column from lg (1024 px) up and a drawer below it: assistive tech must
  // read what the eye sees at every width, and across the breakpoint.
  const sidebarAria = () => page.evaluate(() => {
    const s = document.getElementById('sidebar');
    return { ariaHidden: s.getAttribute('aria-hidden'), ariaModal: s.getAttribute('aria-modal'),
      role: s.getAttribute('role'), inert: !!s.closest('[inert]') };
  });
  const sidebarLinks = () => page.locator('#sidebar').getByRole('link').count();
  const expanded = () => page.getAttribute('#toggleSidebarMobile', 'aria-expanded');
  const assertColumn = async (label) => {
    assert.deepEqual(await sidebarAria(), { ariaHidden: null, ariaModal: null, role: null, inert: false },
      `${label}: the sidebar shown as a column is hidden from assistive tech or made a dialog`);
    assert.ok(await sidebarLinks() > 0, `${label}: no link in the sidebar by role`);
  };
  const assertDrawer = async (open, label) => {
    assert.equal(await expanded(), open ? 'true' : 'false', `${label}: the menu button's aria-expanded`);
    assert.equal(await page.isVisible('#sidebar'), open, `${label}: the drawer's visibility`);
    assert.equal(await page.isVisible('#sidebarBackdrop'), open, `${label}: the backdrop's visibility`);
    if (open) {
      const a = await sidebarAria();
      assert.ok(a.ariaHidden === null && !a.inert, `${label}: the open drawer is hidden from assistive tech`);
      assert.ok(await sidebarLinks() > 0, `${label}: no link in the open drawer by role`);
    } else assert.equal(await sidebarLinks(), 0, `${label}: the closed drawer is read by assistive tech`);
  };

  await step('at 1440x900 the sidebar is no drawer: assistive tech finds its links, a plate link by role', async () => {
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await assertColumn('1440');
      await pane(page, 'about');
      assert.ok(await page.getByRole('link', { name: /\(algoglyph plate: .+, opens in a new tab\)$/ }).count() > 0,
        'no algoglyph plate link by role');
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 });
    }
  });

  await step('at 375 the sidebar is a drawer: closed it is hidden, the menu button and the backdrop open and close it', async () => {
    try {
      await page.setViewportSize({ width: 375, height: 800 });
      await assertDrawer(false, '375, closed');
      await page.click('#toggleSidebarMobile');
      await assertDrawer(true, '375, opened by the button');
      await page.click('#toggleSidebarMobile');
      await assertDrawer(false, '375, closed by the button');
      await page.click('#toggleSidebarMobile');
      await page.mouse.click(350, 500); // the backdrop, right of the 320 px drawer
      await assertDrawer(false, '375, closed by the backdrop');
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 });
    }
  });

  await step('across the breakpoint the sidebar follows the width: an open drawer becomes the column, and closes', async () => {
    try {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.click('#toggleSidebarMobile');
      await assertDrawer(true, '375, opened');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForFunction(() => document.getElementById('toggleSidebarMobile').getAttribute('aria-expanded') === 'false');
      await assertColumn('375 opened, then 1440');
      assert.equal(await page.isVisible('#sidebarBackdrop'), false, '1440: the backdrop covers the page');
      await page.setViewportSize({ width: 375, height: 800 });
      await assertDrawer(false, '1440, then 375');
      await page.setViewportSize({ width: 1440, height: 900 });
      await assertColumn('375 closed, then 1440');
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 });
    }
  });

  await step('the drawer is Flowbite\'s Drawer: the menu button targets it, and Escape closes it', async () => {
    try {
      const button = '#toggleSidebarMobile[data-drawer-target="sidebar"][data-drawer-toggle="sidebar"][aria-controls="sidebar"]';
      assert.equal(await page.locator(button).count(), 1, 'the menu button targets and toggles the sidebar');
      assert.equal(await page.evaluate(() => !!window.FlowbiteInstances.getInstance('Drawer', 'sidebar')), true, 'Flowbite set it up');
      await page.setViewportSize({ width: 375, height: 800 });
      await page.click('#toggleSidebarMobile');
      await assertDrawer(true, '375, opened');
      assert.equal(await page.evaluate(() => window.FlowbiteInstances.getInstance('Drawer', 'sidebar').isVisible()), true);
      await page.keyboard.press('Escape');
      await assertDrawer(false, '375, closed by Escape');
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 });
    }
    // the width's change reaches the page at its next frame
    await page.waitForFunction(() => !document.getElementById('sidebar').hasAttribute('aria-hidden'));
    await assertColumn('1600, after the drawer');
  });

  await step('signals in view list the stations, snapped to the step', async () => {
    await page.waitForFunction(() => document.querySelectorAll('#signals-list button[data-listen]').length > 0, null, { timeout: 10000 });
    const hzs = await page.$$eval('#signals-list button[data-listen]', (b) => b.map((x) => parseInt(x.dataset.listen, 10)));
    for (const hz of hzs) assert.equal(hz % 100000, 0, `${hz} on the 100 kHz grid`);
    if (simulated) assert.ok(hzs.includes(99100000), `99.1 MHz in ${hzs}`);
    // one station, one signal: its lobes and its pilot and RDS sidebands fold into it
    const sorted = [...hzs].sort((x, y) => x - y);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i] - sorted[i - 1] > 110000, `${sorted[i - 1]} and ${sorted[i]} are one station`);
    assert.equal(await page.textContent('#signals-count'), String(hzs.length));
  });

  await step('a signal click tunes the dial, Space plays the station', async () => {
    const target = simulated ? 99100000 : await page.$eval('#signals-list button[data-listen]', (b) => parseInt(b.dataset.listen, 10));
    await pane(page, 'tune');
    await page.click(`#signals-list button[data-listen="${target}"]`);
    await page.waitForFunction((t) => window.__sdr.params.listen === t, target);
    assert.equal(await dialText(), (target / 1e6).toFixed(6).replace(/(\.\d{3})(\d{3})/, '$1$2'));
    const p = await listenAndHear(simulated ? 880 : 0, 'WFM');
    assert.match(await page.textContent('#btn-play'), /Stop/);
    assert.equal(await page.getAttribute('#btn-play', 'aria-pressed'), 'true');
    if (ENGINE) assert.equal(p.stats.engine === 'worklet' ? 'worklet' : 'buffered', ENGINE, 'audio engine');
    const area = await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum'))
      .getOption().series[0].markArea.data.length);
    assert.equal(area, 1, 'the channel is shaded on the spectrum');
    const snr = await page.evaluate(() => window.__sdr.snr);
    assert.ok(snr > 10, `S-meter ${snr} dB above noise`);
    fs.writeFileSync(path.join(OUT, `audio-${TAG}.json`), JSON.stringify({ target, ...p }, null, 2));
    await page.screenshot({ path: path.join(OUT, `${TAG}.png`) });
    await page.screenshot({ path: path.join(OUT, `${TAG}-full.png`), fullPage: true });
  });

  if (simulated) await step('the newest station wins over wheel, retries and stale replies', async () => {
    await page.waitForSelector('#signals-list button[data-listen="96300000"]');
    const check = async (target) => {
      await page.waitForFunction((hz) => window.__sdr.params.listen === hz, target);
      await page.waitForTimeout(500); // covers the trailing dial event and the rate-limit retry
      const seen = await page.evaluate(async () => {
        const s = window.__sdr;
        const { params } = await window.WaveglassApp.AGENT.status();
        return [s.dial, s.params.listen, params.listen, s.last.listen,
          Number(new URLSearchParams(location.search).get('listen')) * 1e6];
      });
      assert.deepEqual(seen, Array(5).fill(target));
      assert.ok(await page.isHidden('#tune-error'));
    };
    await page.evaluate(() => {
      document.querySelector('#tune-up').click();
      document.querySelector('#signals-list button[data-listen="96300000"]').click();
    });
    await check(96300000);
    // Let the first command reach the receiver. Deliver its reply after another choice.
    for (const result of ['success', 'failure', 'retry']) {
      const old = await page.evaluate(async (result) => {
        const src = window.__sdr.src;
        const real = src.tune;
        const api = window.WaveglassApp.AGENT;
        let release, ready;
        const started = new Promise((r) => { ready = r; });
        const held = new Promise((r) => { release = r; });
        src.tune = async (body) => {
          src.tune = real;
          if (result === 'retry') {
            ready();
            throw new Error('too many tunes');
          }
          const reply = await real.call(src, body);
          ready();
          await held;
          if (result === 'failure') throw new Error('stale refusal');
          return reply;
        };
        const before = api.tune({ listen_mhz: 98.5 }).then(() => 'accepted', (e) => e.message);
        await started;
        if (result === 'retry') await new Promise((r) => setTimeout(r, 20));
        await api.tune({ listen_mhz: 99.1 });
        release();
        return before;
      }, result);
      assert.equal(old, 'superseded');
      await check(99100000);
    }
    await page.waitForFunction(() => window.__sdr.last.channel);
    assert.equal(await page.evaluate(async () =>
      (await window.WaveglassApp.AGENT.receiver()).listen_mhz), 99.1);
  });

  await step('arrow keys tune by the step, [ and ] jump between signals', async () => {
    const before = await page.evaluate(() => window.__sdr.dial);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((b) => window.__sdr.params.listen === b + 100000, before);
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction((b) => window.__sdr.params.listen === b, before);
    assert.match(page.url(), /[?&]listen=/);
    const count = await page.evaluate(() => (window.__sdr.signals || []).length);
    if (count > 1) {
      await page.keyboard.press(']');
      await page.waitForFunction((b) => window.__sdr.params.listen !== b, before);
      const up = await page.evaluate(() => window.__sdr.params.listen);
      await page.keyboard.press('[');
      if (simulated) {
        // the invented stations stay put: back to where it started
        await page.waitForFunction((b) => window.__sdr.params.listen === b, before);
      } else {
        // on the air the list changes from frame to frame: down again (or round from the bottom)
        await page.waitForFunction((u) => window.__sdr.params.listen !== u, up);
        const down = { hz: await page.evaluate(() => window.__sdr.params.listen) };
        assert.ok(up > before ? down.hz < up : down.hz > up, `] went to ${up}, [ to ${down.hz}`);
      }
    }
  });

  await step('the wheel over a digit tunes that digit', async () => {
    const before = await page.evaluate(() => window.__sdr.dial);
    const box = await page.locator('#freq-display [data-place="5"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -100);
    await page.waitForFunction((b) => window.__sdr.params.listen === b + 100000, before);
    await page.mouse.wheel(0, 100);
    await page.waitForFunction((b) => window.__sdr.params.listen === b, before);
  });

  await step('a click on a digit raises or lowers it, and the up and down keys on the display tune by the step', async () => {
    const before = await page.evaluate(() => window.__sdr.dial);
    const at = (hz) => page.waitForFunction((h) => window.__sdr.dial === h && window.__sdr.params.listen === h, hz);
    const box = await page.locator('#freq-display [data-place="5"]').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.25);
    await at(before + 100000);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.75);
    await at(before);
    await page.focus('#freq-display');
    await page.keyboard.press('ArrowUp');
    await at(before + 100000);
    await page.keyboard.press('ArrowDown');
    await at(before);
    await page.keyboard.press('Home'); // no tuning key
    assert.equal(await page.evaluate(() => window.__sdr.dial), before);
  });

  await step('Mute silences what plays, by its button and by M, and gives it back', async () => {
    const playing = await page.evaluate(() => !!window.__sdr.player);
    const quiet = (on) => page.waitForFunction((q) => (window.__sdr.audioRms > 0.001) !== q, on, { timeout: 15000 });
    if (!playing) await page.click('#btn-play');
    await page.waitForFunction(() => window.__sdr.player);
    await quiet(false);
    await page.click('#btn-mute');
    await quiet(true);
    assert.equal(await page.getAttribute('#btn-mute', 'aria-pressed'), 'true');
    assert.equal(await page.isVisible('#vol-waves'), false);
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('m');
    assert.equal(await page.getAttribute('#btn-mute', 'aria-pressed'), 'false');
    assert.equal(await page.isVisible('#vol-waves'), true);
    await quiet(false);
    if (!playing) await page.click('#btn-play');
    await page.waitForFunction((p) => !!window.__sdr.player === p, playing);
  });

  await step('a tune the server is too busy for is sent once more', async () => {
    const before = await page.evaluate(() => window.__sdr.dial);
    await page.evaluate(() => { const s = window.__sdr.src; const real = s.tune; window.asked = 0;
      s.tune = async (u) => { window.asked += 1; if (window.asked === 1) throw new Error('too many tunes: at most 20 per second'); s.tune = real; return real(u); }; });
    await page.click('#tune-up');
    await page.waitForFunction((b) => window.__sdr.params.listen > b, before);
    assert.equal(await page.evaluate(() => window.asked), 2);
    assert.equal(await page.isVisible('#tune-error'), false);
    await page.click('#tune-down');
    await page.waitForFunction((b) => window.__sdr.params.listen === b, before);
  });

  await step('S keeps the station in memories with its RDS name, a memory recalls it, the star forgets it', async () => {
    const dial = await page.evaluate(() => window.__sdr.dial);
    const sel = `#memories-list button[data-recall="${dial}"]`;
    await pane(page, 'memories');
    assert.ok(await page.isVisible('#memories-empty'));
    if (simulated) await page.waitForFunction(() => document.getElementById('rds-ps').textContent === 'SIM FM 3', null, { timeout: 15000 });
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('s');
    await page.waitForSelector(sel);
    assert.equal(await page.getAttribute('#btn-remember', 'aria-pressed'), 'true');
    assert.ok(!(await page.isVisible('#memories-empty')));
    if (simulated) {
      assert.match(await page.textContent(sel), /SIM FM 3/);
      await page.waitForFunction((d) => /SIM FM 3/.test(document.querySelector(`#signals-list button[data-listen="${d}"]`).textContent), dial);
    }
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((d) => window.__sdr.params.listen === d + 100000, dial);
    assert.equal(await page.getAttribute('#btn-remember', 'aria-pressed'), 'false');
    await page.click(sel);
    await page.waitForFunction((d) => window.__sdr.params.listen === d, dial);
    assert.equal(await page.getAttribute('#btn-remember', 'aria-pressed'), 'true');
    await page.click('#btn-remember');
    await page.waitForSelector(sel, { state: 'detached' });
    assert.ok(await page.isVisible('#memories-empty'));
    await page.click('#btn-remember'); // kept again: the reload below must find it
    await page.waitForSelector(sel);
  });

  await step('stations by name: the list, the spectrum and the card read one name, the server learns it with nobody listening, and a row keeps the focus', async () => {
    await page.fill('#goto', '98.5'); // no station: nobody listens to the one that sends RDS
    await page.press('#goto', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.listen === 98500000 && window.__sdr.last.listen === 98500000);
    // the receiver's last readings are the station before's: no frame of the new frequency shows them
    if (simulated) assert.equal(await page.evaluate(() => new Promise((done) => {
      let carried = 0;
      const look = setInterval(() => { const f = window.__sdr.last; if (f.listen === 98500000 && f.channel && f.channel.rds && f.channel.rds.pi) carried += 1; }, 20);
      setTimeout(() => { clearInterval(look); done(carried); }, 1500);
    })), 0, 'the last station\'s RDS on another frequency');
    const row = '#signals-list button[data-listen="99100000"]';
    if (simulated) {
      const server = MODE === 'sim';
      // read by the scout; the demo has none: heard by this page before, or the invented station's own
      await page.waitForFunction(([r, exact]) => (exact ? /^SIM FM 3$/ : /^SIM FM 3$/i).test(document.querySelector(`${r} [data-first]`)?.textContent),
        [row, server], { timeout: 30000 });
      const name = await page.textContent(`${row} [data-first]`);
      assert.match(await page.textContent(`${row} [data-second]`), server ? /^99\.100 MHz · Pop music · RDS by algoglyph$/ : /^99\.100 MHz/);
      const labels = await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption().series.find((s) => s.id === 'peaks').data.map((d) => d.name));
      assert.ok(labels.includes(name), labels.join());
      if (server) {
        const s = await page.evaluate(() => window.__sdr.last.stations.find((x) => x.hz === 99100000));
        assert.deepEqual([s.name, s.pi, s.rt], ['SIM FM 3', 'C0DE', 'RDS by algoglyph']);
      }
      const order = await page.$$eval('#signals-list button', (b) => b.map((x) => Number(x.dataset.listen)));
      assert.deepEqual(order, [...order].sort((a, b) => a - b), 'from the lowest frequency up, as the spectrum');
    }
    const any = simulated ? row : '#signals-list button >> nth=0';
    await pane(page, 'tune');
    await page.focus(any);
    const from = await page.evaluate(() => { window.__row = document.activeElement; return window.__sdr.frames; });
    await page.waitForFunction((n) => window.__sdr.frames > n + 8, from);
    assert.ok(await page.evaluate(() => window.__row === document.activeElement && window.__row.isConnected), 'eight frames later the same row has the focus');
    await page.keyboard.press('Enter');
    if (simulated) {
      await page.waitForFunction(() => window.__sdr.params.listen === 99100000 && document.getElementById('rds-ps').textContent.toUpperCase() === 'SIM FM 3');
      assert.equal(await page.getAttribute(row, 'aria-pressed'), 'true');
    }
  });

  if (simulated) await step('the board of stations stands by name, in another order when asked, and keeps the choice', async () => {
    await page.waitForFunction(() => document.querySelectorAll('#panel-stations li').length > 2, null, { timeout: 20000 });
    const rows = () => page.$$eval('#panel-stations li', (l) => l.map((x) => [x.querySelector('[data-name]').textContent, parseFloat(x.querySelector('[data-mhz]').textContent)]));
    const stands = (by, what) => page.waitForFunction((f) => { const l = [...document.querySelectorAll('#panel-stations li')].map((x) => [x.querySelector('[data-name]').textContent, parseFloat(x.querySelector('[data-mhz]').textContent)]); return JSON.stringify(l) === JSON.stringify([...l].sort(new Function('a', 'b', f))); }, by, { timeout: 8000 })
      .catch(async () => { throw new Error(`${what}: ${JSON.stringify(await rows())}`); });
    assert.equal(await page.inputValue('#stations-order'), 'name');
    await stands('return a[0].localeCompare(b[0], undefined, { sensitivity: "base", numeric: true }) || a[1] - b[1]', 'by name');
    await page.selectOption('#stations-order', 'level');
    // two of nearly one level keep their places (HOLD_DB): the first is within that of the strongest, the last is the weakest
    await page.waitForFunction(() => {
      const levels = new Map(window.__sdr.signals.map((x) => [(x.hz / 1e6).toFixed(3), x.level]));
      const l = [...document.querySelectorAll('#panel-stations [data-mhz]')].map((x) => levels.get(parseFloat(x.textContent).toFixed(3)));
      return l.length > 2 && l.every(Number.isFinite) && Math.max(...l) - l[0] <= window.WaveglassOrder.HOLD_DB && Math.min(...l) === l.at(-1);
    }, null, { timeout: 8000 });
    await page.selectOption('#stations-order', 'frequency');
    await stands('return a[1] - b[1]', 'by frequency');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.state')).data.order), 'frequency', 'kept for the next visit');
    await page.selectOption('#stations-order', 'name');
  });

  if (simulated) await step('station filters, zoom, persistence and paused RF history follow the dial', async () => {
    const input = '#panel-stations input[type=search]';
    const rows = '#panel-stations li button';
    await page.click('#precision');
    assert.ok(await page.isVisible('#freq-display [data-place="0"]'));
    await page.click('#precision');
    assert.ok(await page.isHidden('#freq-display [data-place="0"]'));
    await page.click('#btn-bands');
    assert.ok(await page.isVisible('#bands-list'));
    await page.click('#btn-expand-panel');
    assert.equal(await page.getAttribute('#btn-expand-panel', 'aria-pressed'), 'true');
    await page.click('#btn-expand-panel');
    // At either end of a scrollport the selection and keyboard focus must stay visible.
    const inset = async (container, selector) => {
      const row = page.locator(selector + '[aria-pressed=true]').first();
      await row.waitFor();
      const bounds = await row.evaluate((el, host) => {
        const list = el.closest(host);
        const left = list.getBoundingClientRect().left + list.clientLeft;
        const box = el.getBoundingClientRect();
        return [box.left - left, left + list.clientWidth - box.right, getComputedStyle(el).boxShadow];
      }, container);
      assert.ok(bounds[0] >= 3 && bounds[1] >= 3, selector + ' ' + bounds.join(' '));
      assert.match(bounds[2], /inset/);
    };
    await inset('#band-panels', rows);
    await inset('#signals-list', '#signals-list button[data-listen]');
    await page.focus('#stations-order');
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement;
      return [el.dataset.filter, getComputedStyle(el).outlineOffset];
    });
    assert.deepEqual(focus, ['all', '-2px']);
    await page.fill(input, '99,1');
    await page.waitForFunction((q) => document.querySelectorAll(q).length === 1, rows);
    assert.match(await page.textContent(rows), /99\.100/);
    await page.fill(input, 'no match with a station');
    assert.ok(await page.getByText('No matching stations.').isVisible());
    await page.fill(input, '');
    for (const k of ['saved', 'rds', 'all']) {
      const selector = `#panel-stations [data-filter="${k}"]`;
      await page.click(selector);
      assert.equal(await page.getAttribute(selector, 'aria-pressed'), 'true');
    }
    await page.waitForFunction((q) => document.querySelectorAll(q).length > 2, rows);
    await page.click('#btn-pin');
    const dial = await page.evaluate(() => window.__sdr.dial);
    const zoom = () => page.evaluate(() => window.__sdr.zoom);
    await page.click('#zoom-in');
    await page.click('#zoom-in');
    const [from, to] = await zoom();
    assert.equal(new globalThis.URL(page.url()).searchParams.get('zoom'), '4');
    assert.ok(Math.abs(to - from - 25) < 0.01);
    await page.click('#pan-back');
    assert.ok((await zoom())[0] < from);
    await page.click('#pan-forward');
    assert.equal(await page.evaluate(() => window.__sdr.dial), dial);
    await page.click('#zoom-out');
    await page.click('#zoom-fit');
    assert.deepEqual(await zoom(), [0, 100]);
    await page.locator('#chart-waterfall').dispatchEvent('wheel', {
      ctrlKey: true, deltaY: -120, clientX: 710,
    });
    assert.ok((await zoom())[1] - (await zoom())[0] < 100);
    await page.click('#zoom-fit');
    const options = () => page.evaluate(() =>
      echarts.getInstanceByDom(document.getElementById('chart-analysis')).getOption().series
        .map((s) => s.data));
    await page.selectOption('#scope-view', 'density');
    await page.waitForSelector('#chart-analysis canvas');
    assert.match(await page.textContent('#plot-key'), /Rare to frequent/);
    await page.selectOption('#scope-view', 'envelope');
    const [peak, mean] = await options();
    assert.equal(peak.length, 1024);
    assert.ok(peak.every(([f, x], i) => mean[i][0] === f && mean[i][1] <= x + 1e-6));
    await page.click('#zoom-in');
    await page.click('#zoom-in');
    await page.click('#zoom-in');
    const size = page.viewportSize();
    try {
      await page.setViewportSize({ width: 1200, height: 680 });
      const bottom = await page.locator(rows).filter({ hasNotText: '99.100' }).last()
        .locator('[data-mhz]').textContent();
      const hz = Math.round(Number(bottom) * 1e6);
      await page.click(`#signals-list button[data-listen="${hz}"]`);
      await page.waitForFunction(() => document.getElementById('band-panels').scrollTop > 0);
    } finally { await page.setViewportSize(size); }
    await page.waitForFunction((hz) => window.__sdr.dial !== hz, dial);
    await page.click('#btn-detail');
    assert.equal(await page.inputValue('#scope-view'), 'history');
    assert.match(await page.textContent('#plot-ref'), /Reference .*Δ/);
    const tracks = await options();
    assert.equal(tracks.length, 2);
    assert.ok(tracks.every((l) => l.length && l.at(-1)[0] === 0));
    const before = await page.evaluate(() => [window.__sdr.params.freq, ...window.__sdr.zoom]);
    await page.locator('#chart-analysis').hover();
    await page.mouse.wheel(0, 120);
    await page.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    assert.deepEqual(await page.evaluate(() =>
      [window.__sdr.params.freq, ...window.__sdr.zoom]), before);
    await page.click('#chart-analysis');
    await page.click('#btn-pause');
    await page.focus('#review-time');
    await page.keyboard.press('Home');
    assert.match(await page.textContent('#review-age'), /^-/);
    assert.match(await page.textContent('#rf-median'), /dB$/);
    await page.click('#btn-pause');
    await page.click('#btn-detail');
    assert.equal(await page.inputValue('#scope-view'), 'envelope');
    await page.selectOption('#scope-view', 'waterfall');
    await page.click('#btn-pin');
    await page.click('#zoom-fit');
    await page.locator(rows).filter({ hasText: '99.100' }).click();
    await page.waitForFunction((hz) => window.__sdr.params.listen === hz, dial);
    assert.ok(await page.isVisible('#chart-waterfall'));
    try {
      for (const width of [1600, 1440, 1280, 1024]) {
        await page.setViewportSize({ width, height: 768 });
        const link = page.locator('#crumb-station a');
        await link.click({ trial: true });
        const room = await link.evaluate((a) => {
          const nav = a.closest('nav').getBoundingClientRect();
          const item = a.getBoundingClientRect();
          return Math.min(item.right, nav.right) - Math.max(item.left, nav.left);
        });
        assert.ok(room >= 44, 'room to open the station at ' + width + ' px, got ' + room);
      }
      const panelWidth = () => page.locator('#band-view').evaluate((el) => el.clientWidth);
      const small = await panelWidth();
      await page.click('#btn-expand-panel');
      assert.ok(await panelWidth() > small);
      await page.click('#btn-expand-panel');
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await inset('#band-panels', rows);
        const legible = await page.locator('#panel-stations [data-mhz]').evaluateAll((cells) =>
          cells.length > 0 && cells.every((el) => el.scrollWidth <= el.clientWidth &&
            el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1));
        assert.ok(legible, 'each frequency stays on one line at ' + width);
        await page.click('#btn-bands');
        await page.waitForSelector('#pane-tune');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#sidebar', { state: 'hidden' });
        await page.click('#jump-panels');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-stations');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
    } finally {
      await page.setViewportSize(size);
      await page.evaluate(() => scrollTo(0, 0));
    }
  });

  // The station the next steps listen to, playing: a band with nothing to hear, or a centre that leaves the
  // station outside, stops the sound on purpose.
  const hearAgain = async (mhz) => {
    await page.fill('#goto', mhz);
    await page.press('#goto', 'Enter');
    await page.waitForFunction((hz) => window.__sdr.last && window.__sdr.last.listen === hz, Math.round(mhz * 1e6));
    if (!(await page.evaluate(() => !!window.__sdr.player))) await page.click('#btn-play');
    const frames = await page.evaluate(() => window.__sdr.frames);
    await page.waitForFunction(() => window.__sdr.player && window.__sdr.player.stats.buffered > 0.3, null, { timeout: 15000 }).catch(async (e) => {
      const { stats, now, state } = await page.evaluate(() => ({ now: window.__sdr.frames, stats: window.__sdr.player?.stats, state: window.__sdr.player?.ctx.state }));
      throw new Error(`${mhz} MHz is not heard: ${stats ? `player ${JSON.stringify(stats)}, its clock ${state}` : 'no player'}, ${now - frames} frames came meanwhile; ${e.message.split('\n')[0]}`);
    });
  };
  if (simulated) await step('between two stations it is silent: what waited of the old one is not heard, and the new one rises after it', async () => {
    for (const mhz of ['99.1', '97.7']) { // the second is another centre frequency too, by hand
      await page.fill('#goto', mhz);
      await page.press('#goto', 'Enter');
      await page.waitForFunction((hz) => window.__sdr.last && window.__sdr.last.listen === hz, Math.round(mhz * 1e6));
      if (!(await page.evaluate(() => !!window.__sdr.player))) await page.click('#btn-play');
      await page.waitForFunction(() => window.__sdr.player && window.__sdr.player.stats.buffered > 0.3, null, { timeout: 15000 });
      if (mhz === '99.1') await page.evaluate(() => { window.__heard = []; window.__untap = window.__sdr.player.tap((x) => { let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); window.__heard.push([top, x.length / 96]); }); });
      // each station is waited for until it sounds; what came before the first one did is not judged
      await page.waitForFunction(() => { const h = window.__heard; const q = h.map(([top]) => top === 0).lastIndexOf(true); return h.length - q > 20; }, null, { timeout: 15000 });
      if (mhz === '99.1') await page.evaluate(() => window.__heard.splice(0, window.__heard.length - 5));
      else await page.waitForFunction(() => window.__heard.some(([top]) => top === 0) && window.__heard.at(-1)[0] > 0);
    }
    const seen = await page.evaluate(() => { window.__untap(); return window.__heard; });
    const quiet = seen.map(([top]) => top === 0);
    const from = quiet.indexOf(true);
    const to = quiet.indexOf(false, from);
    const ms = seen.slice(from, to).reduce((a, [, len]) => a + len, 0);
    assert.ok(from > 0 && to > from && ms >= 100 && ms < 2200, `silent for ${ms.toFixed(0)} ms, blocks ${from} to ${to} of ${seen.length}`);
    assert.ok(!quiet.slice(to).includes(true), 'one silence, then the station');
    assert.ok(Math.max(...seen.slice(to).map(([top]) => top)) > 0.05, 'and it is heard');
  });

  if (simulated) await step('every band opens on a radio with a narrow span, and a station asked for while the band changes is no error', async () => {
    const wide = await page.inputValue('#in-rate');
    await pane(page, 'radio');
    const rates = await page.$$eval('#in-rate option', (l) => l.map((o) => Number(o.value)).sort((a, b) => a - b));
    const narrow = rates.find((r) => r >= 1000000);
    await page.selectOption('#in-rate', String(narrow));
    await page.click('#tune-form button[type="submit"]');
    await page.waitForFunction((r) => window.__sdr.params.rate === r, narrow);
    await pane(page, 'tune');
    for (const id of await page.$$eval('#bands-list [data-band]', (l) => l.map((b) => b.dataset.band))) {
      // the band's own span is asked for as the radio has it: a narrow one is given here by the page's list
      await page.evaluate((r) => { window.__rates = window.__rates || window.__sdr.limits.rates; window.__sdr.limits.rates = [r]; }, narrow);
      await chooseBand(page, id);
      await page.waitForFunction((b) => Math.abs(window.__sdr.params.freq / 1e6 - document.querySelector(`#bands-list [data-band="${b}"]`).dataset.mhz) < 3, id);
      assert.equal(await page.isVisible('#tune-error'), false, `${id}: ${await page.textContent('#tune-error')}`);
    }
    await page.evaluate(() => { window.__sdr.limits.rates = window.__rates; });
    await chooseBand(page, '2-m-amateur');
    await page.fill('#goto', '99.1'); // before the answer comes
    await page.press('#goto', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.listen === 99100000);
    assert.equal(await page.isVisible('#tune-error'), false, await page.textContent('#tune-error'));
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.params.listen === 0);
    await pane(page, 'radio');
    await page.selectOption('#in-rate', wide);
    await page.click('#tune-form button[type="submit"]');
    await page.waitForFunction((r) => window.__sdr.params.rate === Number(r), wide);
    await pane(page, 'tune');
    await hearAgain('99.1');
  });

  // The charts stand where the radio does. The first frame of a new tuning may come before the answer to the tune:
  // it is the last one then and is not drawn, so the charts show the centre before until the next frame.
  const pictureThere = () => page.waitForFunction(() => {
    const { params: p, last } = window.__sdr;
    const { min, max } = echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption().xAxis[0];
    return last.freq === p.freq && last.rate === p.rate && Math.abs((min + max) / 2 * 1e6 - p.freq) < 1 && Math.abs((max - min) * 1e6 - p.rate) < 1;
  }, null, { polling: 50 });
  if (simulated) await step('a click lands where it was aimed: anywhere in both charts, on a narrow and a wide span, the station is taken and stays under the pointer', async () => {
    const before = await page.evaluate(() => { const p = window.__sdr.params; return { rate: p.rate, freq: p.freq }; });
    const rates = await page.$$eval('#in-rate option', (l) => l.map((o) => Number(o.value)).sort((x, y) => x - y));
    try { for (const rate of [rates.find((r) => r >= 2000000), before.rate]) {
      await pane(page, 'radio');
      await page.fill('#in-freq', '98.000');
      await page.selectOption('#in-rate', String(rate));
      await page.click('#tune-form button[type="submit"]');
      await page.waitForFunction((r) => window.__sdr.last.rate === r && window.__sdr.last.freq === 98000000, rate);
      await pictureThere();
      await pane(page, 'tune');
      for (const id of ['chart-spectrum', 'chart-waterfall']) {
        await page.locator(`#${id}`).scrollIntoViewIfNeeded();
        for (const share of [0.02, 0.2, 0.44, 0.49, 0.55, 0.8, 0.98]) {
          const at = await page.evaluate(([where, part]) => {
            const s = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
            const r = document.getElementById(where).getBoundingClientRect();
            const f = window.__sdr.last;
            const px = (hz) => s.convertToPixel({ gridIndex: 0 }, [hz / 1e6, -60])[0];
            const hz = f.freq + (part - 0.5) * f.rate;
            return { hz, x: r.x + px(hz), y: r.y + r.height / 2, perPx: 1e6 / (px(f.freq + 1e6) - px(f.freq)) };
          }, [id, share]);
          await page.mouse.click(at.x, at.y);
          const said = `${id} at ${share} of ${rate / 1e6} MHz`;
          const slack = Math.max(50000, 8 * at.perPx) + 1000; // half a step of the grid, or the signal under the pointer
          await page.waitForFunction(([hz, by]) => { const { params: p, last } = window.__sdr; return Math.abs(p.listen - hz) <= by && last.listen === p.listen && last.freq === p.freq; }, [at.hz, slack])
            .then(pictureThere) // before the next place is read from it, and how far the station ran
            .catch(async () => { throw new Error(`${said}: ${at.hz / 1e6} MHz was clicked, ${await page.evaluate(() => window.__sdr.params.listen / 1e6)} plays`); });
          const off = await page.evaluate((x) => {
            const box = document.getElementById('chart-spectrum').getBoundingClientRect();
            return box.x + echarts.getInstanceByDom(document.getElementById('chart-spectrum')).convertToPixel({ gridIndex: 0 }, [window.__sdr.params.listen / 1e6, -60])[0] - x;
          }, at.x);
          const most = (Math.max(150000, 200000) + 1000 + slack) / at.perPx; // the spike's guard, or the rim no receiver reaches
          assert.ok(Math.abs(off) <= most + 1, `${said}: the station ran ${off.toFixed(0)} px from the pointer, ${most.toFixed(0)} at most`);
          assert.equal(await page.isVisible('#tune-error'), false, said);
        }
      }
    } } finally { // a narrow span left behind fails the steps after this one
      await pane(page, 'radio');
      await page.fill('#in-freq', (before.freq / 1e6).toFixed(3));
      await page.selectOption('#in-rate', String(before.rate));
      await page.click('#tune-form button[type="submit"]');
      await page.waitForFunction((b) => window.__sdr.params.freq === b.freq && window.__sdr.params.rate === b.rate, before);
      await pane(page, 'tune');
      await hearAgain('99.1');
    }
  });

  if (simulated) await step('a press means what the picture showed when it came down, though the radio goes elsewhere before the release', async () => {
    const tune = (freq) => page.evaluate((f) => window.WaveglassApp.AGENT.tune({ freq_mhz: f / 1e6 }), freq);
    const freq = 98000000;
    try {
      await tune(freq);
      await page.waitForFunction((f) => window.__sdr.params.freq === f, freq);
      await pictureThere();
      for (const [id, below] of [['chart-spectrum', 0.1], ['chart-waterfall', 0.2]]) { // two places, so that each press tunes
        await page.locator(`#${id}`).scrollIntoViewIfNeeded();
        const at = await page.evaluate(([where, share]) => {
          const s = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
          const r = document.getElementById(where).getBoundingClientRect();
          const { freq: f, rate } = window.__sdr.params;
          const px = (hz) => s.convertToPixel({ gridIndex: 0 }, [hz / 1e6, -60])[0];
          const hz = f - share * rate;
          return { hz, rate, x: r.x + px(hz), y: r.y + r.height / 2, slack: Math.max(50000, 8 * 1e6 / (px(f + 1e6) - px(f))) + 1000 };
        }, [id, below]);
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        try {
          await tune(freq + at.rate / 10);
          await page.waitForFunction((f) => window.__sdr.params.freq === f, freq + at.rate / 10);
          await pictureThere();
        } finally { await page.mouse.up(); }
        await page.waitForFunction(([hz, by]) => Math.abs(window.__sdr.params.listen - hz) <= by, [at.hz, at.slack])
          .catch(async () => { throw new Error(`${id}: ${at.hz / 1e6} MHz was pressed, ${await page.evaluate(() => window.__sdr.params.listen / 1e6)} plays`); });
        await tune(freq);
        await page.waitForFunction((f) => window.__sdr.params.freq === f, freq);
        await pictureThere();
      }
    } finally {
      await tune(freq);
      await hearAgain('99.1');
    }
  });

  // The chart itself gives a click only where one shape lies under both ends of it. The live line is noise, and the
  // pointer changes what it hits (the shape under it is lifted over the others): so the picture is paused, the press
  // comes down on the line, and then the line is drawn lower, as the next frame could have it.
  if (simulated) await step('a press counts though the line moves away under it before the release', async () => {
    await pictureThere();
    await page.click('#btn-pause');
    await page.locator('#chart-spectrum').scrollIntoViewIfNeeded();
    const at = await page.evaluate(() => { // between two stations
      const el = document.getElementById('chart-spectrum');
      const s = echarts.getInstanceByDom(el);
      const mhz = 98.4;
      const { data } = s.getOption().series.find((l) => l.id === 'live');
      const [x, y] = s.convertToPixel({ gridIndex: 0 }, data.reduce((best, p) => (Math.abs(p[0] - mhz) < Math.abs(best[0] - mhz) ? p : best)));
      const r = el.getBoundingClientRect();
      return { mhz, x: r.x + x, y: r.y + y };
    });
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.evaluate(() => {
      const s = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
      const lower = s.getOption().series.filter((l) => l.id === 'live' || l.id === 'hold');
      s.setOption({ series: lower.map(({ id, data }) => ({ id, data: data.map(([x, y]) => [x, y - 20]) })) });
    });
    const ends = () => page.evaluate(() => {
      const h = echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getZr().handler;
      return { pressed: !!h._downEl, moved: h.findHover(...h._downPoint).target !== h._downEl, released: h._upEl !== h._downEl };
    });
    assert.deepEqual(await ends(), { pressed: true, moved: true, released: false }, 'the press came down on a shape, and another stands there now');
    await page.mouse.up();
    assert.equal((await ends()).released, true, 'the release met another shape, so the chart gave no click');
    await page.waitForFunction((mhz) => Math.abs(window.__sdr.params.listen / 1e6 - mhz) < 0.06, at.mhz)
      .catch(async () => { throw new Error(`${at.mhz} MHz was pressed, ${await page.evaluate(() => window.__sdr.params.listen / 1e6)} plays`); });
    await page.click('#btn-pause');
    await hearAgain('99.1');
  });

  await step('nothing jumps or flickers: five seconds of listening shift no layout, move no row and change the words at most twice a second, at 1280 and 390', async () => {
    const size = page.viewportSize();
    try { for (const [width, height] of [[1280, 800], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(1500); // the charts take their new width, the last retune's words arrive
      const seen = await page.evaluate(() => new Promise((done) => {
        const out = { shifts: [], rows: 0, which: [], words: 0, scales: new Set() };
        const layout = new PerformanceObserver((l) => {
          for (const e of l.getEntries()) if (!e.hadRecentInput) out.shifts.push(e.sources.map((s) => (s.node && (s.node.id || s.node.outerHTML || s.node.textContent) || '').slice(0, 80)));
        });
        layout.observe({ type: 'layout-shift' });
        const rows = new MutationObserver((l) => {
          out.rows += l.length;
          for (const m of l) for (const [sign, nodes] of [['+', m.addedNodes], ['-', m.removedNodes]]) for (const n of nodes) out.which.push(`${sign} ${n.textContent.replace(/\s+/g, ' ')}`);
        });
        rows.observe(document.getElementById('signals-list'), { childList: true });
        const words = new MutationObserver((l) => { out.words += l.length; });
        words.observe(document.getElementById('smeter-text'), { childList: true, characterData: true, subtree: true });
        const spectrum = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
        const axis = setInterval(() => { const y = spectrum.getOption().yAxis[0]; out.scales.add(`${y.min}..${y.max}`); }, 200);
        setTimeout(() => {
          for (const o of [layout, rows, words]) o.disconnect();
          clearInterval(axis);
          done({ ...out, scales: [...out.scales] });
        }, 5000);
      }));
      assert.equal(seen.shifts.length, 0, `${width}: the layout moved: ${JSON.stringify(seen.shifts.slice(0, 3))}, rows ${seen.which.join(', ')}`);
      if (simulated) assert.equal(seen.rows, 0, `${width}: rows came or went: ${seen.which.join(', ')}`);
      assert.ok(seen.words > 0 && seen.words <= 22, `${width}: ${seen.words} changes of the level's words in 5 s`);
      assert.equal(seen.scales.length, 1, `${width}: the level axis moved: ${seen.scales}`);
    } } finally { await page.setViewportSize(size); }
  });

  await step('a carrier whose first reading lies a channel off is listed on its own channel', async () => {
    const hz = await page.evaluate(() => {
      let t = 0;
      const air = window.WaveglassStations.create({ now: () => t });
      const see = (at) => { t += 100; return air.signals({ freq: 159e6, rate: 8e6, floor: -66, peaks: [{ hz: at, db: -20 }] }, { step: 25000, occupied: 12000 }); };
      let out = [];
      for (let i = 0; i < 30; i++) out = see(156.8e6 + (i ? 8000 - 200 * i : 13000));
      return out.map((s) => s.hz);
    });
    assert.deepEqual(hz, [156800000]);
  });

  await step('a click on the spectrum listens there', async () => {
    await pictureThere();
    await page.locator('#chart-spectrum').scrollIntoViewIfNeeded(); // the mouse clicks where the eye sees
    const chart = await page.locator('#chart-spectrum').boundingBox();
    const target = await page.evaluate(() => {
      const c = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
      const [x, y] = c.convertToPixel({ gridIndex: 0 }, [(window.__sdr.params.freq + 1.5e6) / 1e6, -60]);
      return { x, y };
    });
    // the card of what plays stays, though this frequency has no name and no reading yet
    assert.ok(await page.evaluate(() => {
      const row = document.getElementById('rds-row');
      window.cardGone = 0;
      window.cardSeen = new MutationObserver(() => { if (row.classList.contains('hidden')) window.cardGone += 1; });
      window.cardSeen.observe(row, { attributes: true });
      return !!window.__sdr.player && !row.classList.contains('hidden');
    }), 'it plays, with its card');
    await page.mouse.click(chart.x + target.x, chart.y + target.y);
    await page.waitForFunction(() => Math.abs(window.__sdr.params.listen - (window.__sdr.params.freq + 1.5e6)) <= 100000);
    await page.waitForFunction(() => { const f = window.__sdr.last; return f.listen === window.__sdr.params.listen && f.channel && typeof f.channel.snr === 'number'; }, null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => { window.cardSeen.disconnect(); return window.cardGone; }), 0, 'the card went and came back');
    if (simulated) assert.equal(await page.textContent('#rds-ps'), '', 'no name is left of the last station');
  });

  await step('WFM shows the receiver\'s audio SNR and its high blend, which the toggle switches', async () => {
    await page.waitForFunction(() => { const c = window.__sdr.last.channel; return c && typeof c.snr === 'number'; }, null, { timeout: 10000 });
    await page.waitForSelector('#quality-row', { state: 'visible' }); // the new frequency's first frame
    assert.match(await page.textContent('#quality-snr'), /^-?\d+\.\d dB$/);
    assert.match(await page.textContent('#quality-cut'), /^(full 15 kHz|\d+\.\d kHz)$/);
    assert.equal(await page.isChecked('#in-blend'), true, 'on by default');
    await pane(page, 'sound');
    await page.locator('#in-blend').scrollIntoViewIfNeeded();
    await page.locator('label:has(#in-blend)').click();
    await page.waitForFunction(() => window.__sdr.params.blend === false);
    assert.match(page.url(), /[?&]hb=0/);
    await page.locator('label:has(#in-blend)').click();
    await page.waitForFunction(() => window.__sdr.params.blend === true);
    assert.match(page.url(), /[?&]hb=1/);
  });

  await step('WFM decodes the station\'s stereo pilot and RDS, and the stereo toggle switches', async () => {
    if (simulated) {
      // 99.1 MHz sends a pilot and RDS, encoded by the simulator; the receiver decodes them
      await page.fill('#goto', '99.1');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 99100000 && window.__sdr.last.listen === 99100000 && window.__sdr.last.channel);
      await page.waitForFunction(() => document.getElementById('rds-ps').textContent === 'SIM FM 3', null, { timeout: 20000 });
      assert.equal(await page.textContent('#rds-pi'), 'PI C0DE');
      assert.equal(await page.textContent('#rds-pty'), 'Pop music');
      await page.waitForFunction(() => document.getElementById('stereo-badge').textContent === 'STEREO', null, { timeout: 10000 });
      assert.match(await page.textContent('#quality-pilot'), /^\d+\.\d %$/);
      assert.match(await page.textContent('#quality-rds'), /^\d+ of \d+( \(\d+ corrected\))?$/);
    } else {
      await page.waitForFunction(() => /^(MONO|STEREO)/.test(document.getElementById('stereo-badge').textContent), null, { timeout: 10000 });
    }
    assert.equal(await page.isVisible('#rds-row'), true, `the station's row: ${JSON.stringify(await page.evaluate(() => [window.__sdr.dial, window.__sdr.last.listen, window.__sdr.last.channel, !!window.__sdr.player]))}`);
    assert.equal(await page.isChecked('#in-stereo'), true, 'on by default');
    await pane(page, 'sound');
    await page.locator('#in-stereo').scrollIntoViewIfNeeded();
    await page.locator('label:has(#in-stereo)').click();
    await page.waitForFunction(() => window.__sdr.params.stereo === false);
    assert.match(page.url(), /[?&]st=0/);
    if (simulated) await page.waitForFunction(() => document.getElementById('stereo-badge').textContent.startsWith('MONO'), null, { timeout: 10000 });
    await page.locator('label:has(#in-stereo)').click();
    await page.waitForFunction(() => window.__sdr.params.stereo === true);
    assert.match(page.url(), /[?&]st=1/);
  });

  await step('the radio explains itself: Explain and E open the view, the mode\'s signal chain with live readings, each stage and part linked to its page', async () => {
    const snap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'algoglyph-plates.json'), 'utf8'));
    const chainOf = (m) => snap.stages.filter((s) => !s.modes || s.modes.includes(m)).map((s) => `stage:${s.id}`);
    const chain = () => page.$$eval('#explain-chain a[data-entity]', (a) => a.map((x) => x.dataset.entity));
    const reading = (id) => page.textContent(`#explain-chain a[data-entity="stage:${id}"] [data-reading]`);
    await page.click('#btn-explain');
    assert.equal(await page.getAttribute('#btn-explain', 'aria-expanded'), 'true');
    assert.ok(await page.isVisible('#explain'));
    assert.equal(await page.evaluate(() => document.activeElement.id), 'explain-close');
    assert.match(page.url(), /[?&]explain=1/);
    assert.equal(await page.textContent('#explain-mode'), 'WFM');
    assert.deepEqual(await chain(), chainOf('wfm'));
    const links = page.locator('#explain-chain a[data-entity]');
    for (let i = 0; i < await links.count(); i++) await assertEntityLink(links.nth(i), await links.nth(i).getAttribute('data-entity'));
    // the receiver's own figures, at the stage that makes them
    if (simulated) {
      await page.waitForFunction(() => /STEREO/.test(document.querySelector('#explain-chain a[data-entity="stage:pilot-pll"] [data-reading]').textContent), null, { timeout: 10000 });
      assert.match(await reading('pilot-pll'), /^pilot \d+\.\d % · STEREO/);
      // the pilot locks before the first RDS block is whole
      await page.waitForFunction(() => /^\d/.test(document.querySelector('#explain-chain a[data-entity="stage:rds"] [data-reading]').textContent), null, { timeout: 10000 });
      assert.match(await reading('rds'), /^\d+ of \d+( \(\d+ corrected\))? blocks$/);
    }
    assert.match(await reading('fm-discriminator'), /^audio SNR \d+\.\d dB$/);
    assert.match(await reading('channel-filter'), /^\d+ kHz · -?\d+\.\d dBFS$/);
    assert.match(await reading('nco'), /^\d+\.\d{3} MHz$/);
    assert.equal(await reading('window'), MODE === 'demo' ? 'drawn by the demo' : '');
    assert.match(await reading('fft'), /^RBW \d+\.\d\d kHz$/);
    assert.match(await reading('waterfall'), /^\d+ rows$/);
    assert.match(await reading('de-emphasis'), /^(50|75) µs$/);
    assert.match(await reading('high-blend'), /^treble (full 15 kHz|\d+\.\d kHz)$/);
    assert.equal(await reading('resampler'), '48 kHz');
    // what each part of the screen shows, each linked to the stage or mode that makes it
    const parts = await page.$$eval('#explain-parts > div', (d) => d.map((x) => ({
      name: x.querySelector('dt').textContent.trim(), links: [...x.querySelectorAll('a[data-entity]')].map((a) => a.dataset.entity) })));
    assert.deepEqual(parts.map((p) => p.name), ['Spectrum', 'Waterfall', 'Signal', 'Squelch', 'Width', 'Stereo and pilot', 'RDS', 'Audio SNR and treble', 'Lines that look like interference']);
    for (const p of parts) assert.ok(p.links.length > 0 && p.links.every((k) => pageOf(k)), `${p.name}: ${p.links}`);
    assert.ok(parts.find((p) => p.name === 'Squelch').links.includes('mode:wfm'), 'squelch: the mode in force');
    for (const a of await page.locator('#explain-parts a[data-entity]').all()) await assertEntityLink(a, await a.getAttribute('data-entity'));
    await arrives(page, page.locator('#explain-parts a[data-entity^="mode:"]').first());
    await arrives(page, page.locator('#explain-parts a[data-entity="feature:interference"]'));
    await arrives(page, page.locator('#explain-guides a[data-entity]').first());
    // how the page is connected, in the topology guide's words, and every guide, its figure opening on the radio's state
    const ways = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'guides', 'topology.json'), 'utf8')).modes;
    const way = ways.find((w) => w.id === { sim: 'sim', demo: 'pages', live: 'radio-host' }[MODE]);
    assert.equal(await page.textContent('#explain-where'), `${way.label}.`);
    assert.equal(await page.textContent('#explain-where-about'), way.about);
    const guideLinks = await page.$$eval('#explain-guides a[data-entity]', (as) => as.map((a) => ({ key: a.dataset.entity, href: a.href,
      target: a.target, rel: a.rel, says: a.querySelector('[data-reading]').textContent })));
    assert.deepEqual(guideLinks.map((g) => g.key), ENTITIES.entities.filter((e) => e.kind === 'guide').map((e) => `guide:${e.id}`));
    const p = await page.evaluate(() => window.__sdr.params);
    const opens = { 'guide:topology': { mode: way.id }, 'guide:architecture': { path: 'wfm' },
      'guide:hardware': { src: 'server', rate: String(p.rate), fft: String(p.fft), lna: String(p.lna), vga: String(p.vga), amp: p.amp ? '1' : '0' } };
    for (const g of guideLinks) {
      const [at, q] = g.href.split('#?');
      assert.equal(at, pageOf(g.key).page, `${g.key}: its page`);
      assert.deepEqual(Object.fromEntries(new URLSearchParams(q || '')), opens[g.key] || {}, `${g.key}: the figure's controls`);
      assert.equal(!!g.says, !!opens[g.key], `${g.key}: says what it opens on`);
      assert.deepEqual([g.target, g.rel], ['_blank', 'noopener']);
    }
    // Escape closes it and gives the focus back; E opens it again
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#explain'), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-explain');
    assert.doesNotMatch(page.url(), /[?&]explain=1/);
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('e');
    await page.waitForSelector('#explain', { state: 'visible' });
    // another mode, another chain: AM's envelope detector, and no stereo pilot
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('3');
    await page.waitForFunction(() => window.__sdr.params.mode === 'am');
    await page.waitForFunction(() => document.getElementById('explain-mode').textContent === 'AM');
    assert.deepEqual(await chain(), chainOf('am'));
    assert.match(await page.textContent('#explain-parts > div:nth-child(6) dt'), /\(WFM only\)/);
    assert.ok((await page.$$eval('#explain-parts a[data-entity]', (a) => a.map((x) => x.dataset.entity))).includes('mode:am'));
    assert.match(await page.getAttribute('#explain-guides a[data-entity="guide:architecture"]', 'href'), /#\?path=am$/);
    await page.waitForFunction((n) => window.__sdr.frames > n + 3, await page.evaluate(() => window.__sdr.frames), { timeout: 15000 });
    assert.match(await reading('channel-filter'), / kHz/);
    await page.keyboard.press('1');
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
    await page.waitForFunction(() => document.getElementById('explain-mode').textContent === 'WFM');
    assert.deepEqual(await chain(), chainOf('wfm'));
    await page.click('#explain-close');
    assert.equal(await page.getAttribute('#btn-explain', 'aria-expanded'), 'false');
    assert.equal(await page.isVisible('#explain'), false);
    // the shortcuts dialog lists it, from the same table
    assert.match(await page.textContent('#shortcuts-list'), /Explain what is on screen/);
  });

  await step('every entity on screen links to its page: the breadcrumb, the mode, the bands, a signal, a memory and a stage open theirs', async () => {
    const band = await assertEntityLink(page.locator('#crumb-band a'), 'band:fm-broadcast');
    assert.equal((await page.textContent('#crumb-band a')).replace(/\s*\(its page.*$/, ''), band.title);
    assert.equal(await page.getAttribute('#crumbs li[aria-current="page"]', 'aria-current'), 'page');
    assert.equal(await page.getAttribute('#crumb-home', 'href'), SITE);
    const [home] = await Promise.all([page.context().waitForEvent('page'), page.click('#crumb-home', { modifiers: ['ControlOrMeta'] })]);
    await home.waitForURL(SITE, { waitUntil: 'commit' });
    await home.close();
    await assertEntityLink(page.locator('#now-mode'), 'mode:wfm');
    // every band of the sidebar links to its page
    const bands = page.locator('#bands-list a[data-entity]');
    assert.equal(await bands.count(), JSON.parse(await page.textContent('#bands-data')).length);
    for (const b of await bands.all()) assert.match(await b.getAttribute('data-entity'), /^band:/);
    await followEntityLink(page.locator('#now-mode'), 'mode:wfm');
    await followEntityLink(page.locator('#crumb-band a'), 'band:fm-broadcast');
    await pane(page, 'tune');
    await showBand(page, 'airband');
    await followEntityLink(page.locator('#bands-list a[data-entity="band:airband"]'), 'band:airband');
    if (simulated) await page.waitForSelector('#signals-list button[data-listen="99100000"]'); // the band has been read
    await page.click('#btn-pause'); // still rows: a click lands on the row it aims at
    try {
      if (simulated) {
        const station = 'station:99-1-mhz';
        assert.equal((await page.textContent('#crumb-station a')).replace(/\s*\(its page.*$/, ''), pageOf(station).title);
        await followEntityLink(page.locator('#crumb-station a'), station);
        await followEntityLink(page.locator(`#signals-list a[data-entity="${station}"]`), station);
        await pane(page, 'memories');
        await followEntityLink(page.locator(`#memories-list a[data-entity="${station}"]`), station);
      } else {
        // a real band carries no invented station: the signals and the breadcrumb name none
        assert.equal(await page.locator('#signals-list a[data-entity^="station:"]').count(), 0);
        assert.equal(await page.isVisible('#crumb-station'), false);
      }
      await page.click('#btn-explain');
      await followEntityLink(page.locator('#explain-chain a[data-entity="stage:rds"]'), 'stage:rds');
      await followEntityLink(page.locator('#explain-parts a[data-entity="stage:waterfall"]'), 'stage:waterfall');
      await page.click('#explain-close');
    } finally {
      await page.click('#btn-pause');
    }
    // tuned off the station: the breadcrumb names no station, and names it again back on it
    await page.fill('#goto', '99.2');
    await page.press('#goto', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.listen === 99200000);
    assert.equal(await page.isVisible('#crumb-station'), false);
    await page.fill('#goto', '99.1');
    await page.press('#goto', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.listen === 99100000);
    if (simulated) await page.waitForSelector('#crumb-station a[data-entity="station:99-1-mhz"]');
  });

  if (MODE === 'demo') {
    await step('demo: the air runs in a Worker, and the page stays free while it plays', async () => {
      await pane(page, 'sound');
      assert.equal(await page.isVisible('#rx-where-row'), false, 'the demo has no server to demodulate');
      assert.equal(await page.textContent('#rx-cost'), 'this browser');
      const before = await page.evaluate(() => window.__sdr.src.airBlocks);
      // the longest task the page's main thread runs while two seconds of audio are made
      const longest = await page.evaluate(() => new Promise((resolve) => {
        let max = 0;
        const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) max = Math.max(max, e.duration); });
        obs.observe({ type: 'longtask' });
        setTimeout(() => { obs.disconnect(); resolve(max); }, 2000);
      }));
      const blocks = (await page.evaluate(() => window.__sdr.src.airBlocks)) - before;
      assert.ok(blocks >= 15, `the Worker sent ${blocks} blocks of 0.1 s in 2 s`);
      assert.ok(longest < 100, `the main thread ran a ${longest} ms task`);
      // A broken module reports its error. Reload the exact Worker program in the same
      // thread and send IQ before its real module arrives, as a USB stream can. Explicit
      // reload lets the profiler observe startup even if Chrome won the initial race.
      const joining = page.waitForEvent('worker');
      // the page gives the script's address back once its Worker has it; here it is loaded a second time
      const radio = await page.evaluateHandle(() => {
        const { revokeObjectURL } = URL;
        URL.revokeObjectURL = () => {};
        try { return window.WaveglassDsp.air(); } finally { URL.revokeObjectURL = revokeObjectURL; }
      });
      try {
        const thread = await joining;
        const why = await radio.evaluate((w) => new Promise((resolve) => {
          w.onmessage = (e) => resolve(e.data.error);
          WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))
            .then((module) => w.postMessage({ module }));
        }));
        assert.match(why, /ag_dsp_abi/);
        await suite.keep();
        await thread.evaluate(() => importScripts(location.href));
        const frames = await radio.evaluate((w) => new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('no buffered IQ')), 10000);
          w.onerror = (e) => reject(Error(e.message));
          w.onmessage = ({ data }) => {
            clearTimeout(timer);
            if (data.error) reject(Error(data.error));
            else resolve(data.frames.length);
          };
          const how = { block: 'waveglass.block.receiver.fm-broadcast', values: { width: 260000, deemph: 50 } };
          const plan = { feed: true, rate: 8000000, how, listen: 99100000 };
          w.postMessage({ iq: new Int8Array(100000) });
          window.WaveglassDsp.module().then((module) => w.postMessage({ plan, module }));
        }));
        assert.ok(frames > 0);
        await suite.keep();
      } finally {
        await radio.evaluate((w) => w.terminate());
        await radio.dispose();
      }
    });
  }

  await step('WebMCP: the page offers the MCP server\'s tools, and an agent tunes, reads the receiver and listens', async () => {
    const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'mcp.json'), 'utf8'));
    await page.waitForFunction((n) => (window.__sdr.webmcp || {}).names && window.__sdr.webmcp.names.length === n, spec.tools.length);
    assert.match(await page.textContent('#webmcp-state'), new RegExp(`^${spec.tools.length} tools registered`));
    const listed = await page.webmcp.tools();
    assert.deepEqual(listed.map((t) => t.name).sort(), spec.tools.map((t) => t.name).sort());
    for (const t of spec.tools) {
      const l = listed.find((x) => x.name === t.name);
      assert.equal(l.description, t.description, `${t.name}: the server's description`);
      assert.deepEqual(l.inputSchema, t.inputSchema, `${t.name}: the server's schema`);
      assert.equal(!!(l.annotations || {}).readOnly, t.annotations.readOnlyHint, `${t.name}: read-only`);
    }
    const call = async (name, input = {}) => {
      const r = await page.webmcp.callTool(name, input);
      return { error: r.isError, value: r.isError ? r.content[0].text : JSON.parse(r.content[0].text) };
    };
    if (simulated) {
      // the demo's radio says so itself, a server's with a 404, which Chrome logs: this one is asked for
      assert.match((await call('readings')).value, MODE === 'demo' ? /^this radio has no job/ : /^the radio ci has no job that keeps readings$/);
      for (let i = 0; MODE === 'sim' && !consoleErrors.some((m) => /status of 404/.test(m)) && i < 50; i += 1) await page.waitForTimeout(100);
      if (MODE === 'sim') consoleErrors.splice(consoleErrors.findIndex((m) => /status of 404/.test(m)), 1);
    }
    const { value: air } = await call('module', { mhz: 121.5 });
    assert.deepEqual([air.module.id, air.module.mode, air.by, air.name], ['airband', 'am', 'channel', 'Emergency']);
    assert.deepEqual((await call('presets')).value, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'bands.json'), 'utf8')).bands.map(({ label, mhz, mode, step }) => ({ label, mhz, mode, step })));
    // a server with its own radio is its one bridge, so there is nothing to choose; the demo has none
    const there = (await call('bridges')).value.bridges;
    assert.deepEqual(there.map((b) => [b.source, b.online, b.chosen]), MODE === 'demo' ? [] : [['self', true, true]]);
    await radios(page);
    assert.equal(await page.isVisible('#bridges'), false);
    const chain = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'algoglyph-plates.json'), 'utf8'));
    assert.deepEqual((await call('dsp_chain')).value, chain, 'dsp_chain answers the snapshot the page shows');
    assert.deepEqual((await call('modulations')).value, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'modulations.json'), 'utf8')));
    // entity answers as the stdio server does, from the index the entity pages are built from
    const index = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'entities.json'), 'utf8'));
    assert.deepEqual((await call('entity')).value, { site: index.site, kinds: index.kinds });
    const modes = (await call('entity', { kind: 'modes' })).value;
    assert.deepEqual(modes.entities.map((e) => e.id), index.entities.filter((e) => e.kind === 'mode').map((e) => e.id));
    assert.deepEqual((await call('entity', { kind: 'station', id: '99-1-mhz' })).value,
      index.entities.find((e) => e.kind === 'station' && e.id === '99-1-mhz'));
    const noKind = await call('entity', { kind: 'planet' });
    assert.ok(noKind.error && noKind.value === `unknown kind: planet (one of ${index.kinds.map((k) => k.plural).join(', ')})`, noKind.value);
    const noId = await call('entity', { kind: 'mode', id: 'ssb' });
    assert.ok(noId.error && noId.value === `no mode ssb (one of ${require('../server/entities.json').entities.filter((e) => e.kind === 'mode').map((e) => e.id).join(', ')})`, noId.value);
    const st = await call('status');
    assert.equal(st.value.simulated, simulated);
    const target = simulated ? 99.1 : (await page.evaluate(() => window.__sdr.params.listen)) / 1e6;
    const tuned = await call('tune', { listen_mhz: target, stereo: true });
    assert.equal(tuned.value.listen, Math.round(target * 1e6));
    assert.ok((await call('tune', { freq_mhz: 0.001 })).error, 'a bad tune is an error');
    provoked400();
    const peaks = (await call('peaks')).value;
    assert.ok(peaks.peaks.length > 0 && peaks.peaks.every((p) => p.above_floor_db >= 6));
    const watched = (await call('watch', { seconds: 1.5 })).value;
    assert.ok(watched.frames > 3 && watched.signals.length > 0 && watched.signals[0].present_percent > 50, JSON.stringify(watched).slice(0, 300));
    assert.equal(watched.streams === null, MODE === 'demo', 'a page with its own radio has no address for a program');
    const sp = (await call('spectrum', { points: 64 })).value;
    assert.equal(sp.db.length, 64);
    assert.equal((await call('spectrum', { points: 100 })).value.db.length, 100, 'exactly the points asked for');
    const unknown = await call('tune', { frequency: 99.1 });
    assert.ok(unknown.error && /unknown argument\(s\): frequency/.test(unknown.value), unknown.value);
    if (simulated) {
      await page.waitForFunction(() => ((window.__sdr.last.channel || {}).rds || {}).ps === 'SIM FM 3', null, { timeout: 20000 });
      const rx = (await call('receiver')).value;
      assert.equal(rx.rds.ps, 'SIM FM 3');
      assert.equal(rx.demodulated_in, 'server');
      assert.equal(rx.mode, 'wfm');
      assert.ok(rx.pilot > 0.05 && rx.snr > 20, JSON.stringify(rx).slice(0, 200));
    }
    // the stereo share glides in over about a second: measure the channels once it has settled
    if (simulated) await page.waitForFunction(() => ((window.__sdr.last.channel || {}).separation || 0) >= 0.95, null, { timeout: 10000 });
    const heard = (await call('listen', { seconds: 1.5 })).value;
    assert.ok(heard.seconds > 1 && heard.rms > 0.01, JSON.stringify(heard));
    if (simulated) {
      assert.ok(Math.abs(heard.dominant_hz - 880) < 40, `listen: dominant ${heard.dominant_hz} Hz`);
      // 99.1 MHz is the left-only stereo test: its tone on the left, the right far down
      assert.ok(heard.stereo.right_rms < 0.1 * heard.stereo.left_rms, JSON.stringify(heard.stereo));
      // somebody else tunes the radio meanwhile: what was heard is told under neither name
      const hand = call('listen', { seconds: 4 });
      await page.waitForTimeout(1000);
      await page.evaluate(() => window.__sdr.src.tune({ listen: 98.7e6 }));
      const other = await hand;
      assert.ok(other.error && /tuned or changed while it was heard/.test(other.value), JSON.stringify(other));
      const back = (await call('listen', { listen_mhz: 99.1, seconds: 1 })).value;
      assert.deepEqual([back.listen_mhz, back.gaps], [99.1, []], JSON.stringify(back));
    }
    const nfm = (await call('tune', { mode: 'nfm' })).value;
    assert.equal(nfm.mode, 'nfm');
    assert.equal(await page.inputValue('#in-step'), '12500', 'the mode brings its step');
    assert.equal((await call('tune', { mode: 'wfm' })).value.mode, 'wfm');
  });

  await step('an agent hears the channel while nobody plays it, waits for a frame of its tuning, and is told when none comes', async () => {
    const playing = await page.evaluate(() => !!window.__sdr.player);
    if (playing) await page.click('#btn-play');
    await page.waitForFunction(() => !window.__sdr.player);
    const heardThen = await page.evaluate(() => window.WaveglassApp.AGENT.listen({ seconds: 0.5 }));
    assert.equal(heardThen.listen_mhz, await page.evaluate(() => window.__sdr.params.listen / 1e6));
    const errorsBefore = consoleErrors.length;
    const why = await page.evaluate(async () => {
      const s = window.__sdr;
      const was = s.last;
      Object.defineProperty(s, 'last', { configurable: true, get: () => null, set() {} }); // frames of another tuning only
      try { return await window.WaveglassApp.AGENT.peaks().then(() => 'answered', (e) => e.message); }
      finally { delete s.last; s.last = was; }
    });
    assert.equal(why, 'no frame of the current tuning arrived');
    assert.deepEqual(consoleErrors.slice(errorsBefore), [], 'the waterfall draws its own frame');
    // a mode no receiver knows is refused by name, not by the wasm
    assert.equal(await page.evaluate(() => { try { return window.WaveglassDsp.receiver({}, { block: 'nobody', values: {} }); } catch (e) { return e.message; } }), 'this receiver gives nothing to hear');
    if (playing) await page.click('#btn-play');
    await page.waitForFunction((p) => !!window.__sdr.player === p, playing);
  });

  await step('the channel width: the range, - and +, and a drag of the spectrum\'s edge set the filter the receiver runs', async () => {
    const sdr = () => page.evaluate(() => ({ width: window.__sdr.params.width, listen: window.__sdr.params.listen,
      bw: (window.__sdr.last.channel || {}).bandwidth }));
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm' && (window.__sdr.last.channel || {}).bandwidth === 220000, null, { timeout: 10000 });
    assert.equal(await page.textContent('#out-width'), '220 kHz');
    assert.match(await page.textContent('#width-explained'), /^Channel width\. The shaded channel is as wide as the receiver's filter/);
    assert.deepEqual(await page.evaluate(() => { const r = document.getElementById('in-width'); return [r.min, r.max, r.step]; }), ['100000', '260000', '10000']);
    // the range
    await page.locator('#in-width').scrollIntoViewIfNeeded();
    await page.locator('#in-width').fill('150000');
    await page.waitForFunction(() => window.__sdr.params.width === 150000);
    assert.match(page.url(), /[?&]bw=150(&|$)/);
    assert.equal(await page.textContent('#out-width'), '150 kHz');
    await page.waitForFunction(() => (window.__sdr.last.channel || {}).bandwidth === 150000, null, { timeout: 10000 });
    await page.waitForFunction(() => /channel -?\d+\.\d dBFS in 150\.0 kHz/.test(document.getElementById('honesty').textContent), null, { timeout: 5000 });
    // a new width changes the receiver's filter and nothing after it: RDS keeps counting
    if (simulated) {
      await page.waitForFunction(() => (((window.__sdr.last.channel || {}).rds || {}).blocks || 0) > 60, null, { timeout: 15000 });
    }
    const rdsBlocks = () => page.evaluate(() => (((window.__sdr.last.channel || {}).rds || {}).blocks || 0));
    const blocksBefore = await rdsBlocks();
    // the keys
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('-');
    await page.waitForFunction(() => window.__sdr.params.width === 140000);
    if (simulated) {
      await page.waitForFunction(() => (window.__sdr.last.channel || {}).bandwidth === 140000, null, { timeout: 10000 });
      // on a busy machine the blocks come slower, but a receiver that kept its RDS never counts back
      const after = await (await page.waitForFunction((n) => { const now = window.__sdr.last.channel?.rds?.blocks ?? 0; return (now < n || now >= n + 20) && { now }; }, blocksBefore, { polling: 20 })).evaluate((x) => x.now);
      assert.ok(after >= blocksBefore + 20, `RDS blocks ${blocksBefore} before the new width, then ${after}`);
    }
    await page.keyboard.press('=');
    await page.keyboard.press('+');
    await page.waitForFunction(() => window.__sdr.params.width === 160000);
    // the edge: take the right one and pull it 20 kHz out; the shaded channel follows, the dial stays
    await page.locator('#chart-spectrum').scrollIntoViewIfNeeded();
    const box = await page.locator('#chart-spectrum').boundingBox();
    const px = (hz) => page.evaluate((h) => {
      const c = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
      return c.convertToPixel({ gridIndex: 0 }, [h / 1e6, -60]);
    }, hz);
    const { listen } = await sdr();
    // A reader zooms in to set an edge: across the live radio's 8 MHz span 20 kHz is 2 px, and a
    // drag that lands a pixel off sets 170 kHz for 200 (live run of beea38f). Zoom to the station
    // (Ctrl+wheel does the same) when 20 kHz is under 8 px; the step resets the zoom when it ends.
    if ((await px(listen + 100000))[0] - (await px(listen + 80000))[0] < 8) {
      await page.evaluate((l) => echarts.getInstanceByDom(document.getElementById('chart-spectrum'))
        .dispatchAction({ type: 'dataZoom', startValue: (l - 400000) / 1e6, endValue: (l + 400000) / 1e6 }), listen);
      // the edge handles are placed when a frame paints: hover them after two more frames
      const f = await page.evaluate(() => window.__sdr.frames);
      await page.waitForFunction((n) => window.__sdr.frames >= n + 2, f, { timeout: 10000 });
    }
    const [x0, y0] = await px(listen + 80000);
    const [x1] = await px(listen + 100000);
    await page.mouse.move(box.x + x0, box.y + y0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#chart-spectrum canvas')).cursor), 'ew-resize');
    await page.mouse.down();
    await page.mouse.move(box.x + (x0 + x1) / 2, box.y + y0, { steps: 3 });
    await page.mouse.move(box.x + x1, box.y + y0, { steps: 3 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__sdr.params.width === 200000);
    assert.equal((await sdr()).listen, listen, 'a drag of the edge does not retune');
    // The shaded channel follows on the chart's next paint, not with the parameter: wait for the
    // value the assertion reads (a CI run read 160 kHz here, the width before the drag).
    const shaded = () => page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum'))
      .getOption().series[0].markArea.data[0].map((d) => d.xAxis));
    const spans = await page.waitForFunction(() => {
      const a = echarts.getInstanceByDom(document.getElementById('chart-spectrum'))
        .getOption().series[0].markArea.data[0].map((d) => d.xAxis);
      return Math.abs((a[1] - a[0]) * 1e6 - 200000) < 1;
    }, null, { timeout: 10000 }).then(() => true, () => false);
    assert.ok(spans, `the shaded channel: ${await shaded()}`);
    await page.waitForFunction(() => (window.__sdr.last.channel || {}).bandwidth === 200000, null, { timeout: 10000 });
    // a pull of 4 px, too short to be a drag of the band, still sets the width, and only the width
    const [e0] = await px(listen + 100000);
    await page.mouse.move(box.x + e0, box.y + y0);
    await page.mouse.down();
    await page.mouse.move(box.x + e0 + 4, box.y + y0, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__sdr.params.width > 200000);
    await page.waitForTimeout(400); // a tune that should not come would be here by now
    assert.equal((await sdr()).listen, listen, 'a short pull of the edge does not retune');
    await page.evaluate(() => { const r = document.getElementById('in-width'); r.value = '200000'; r.dispatchEvent(new Event('change')); });
    await page.waitForFunction(() => { // the edges are where they were, for the next pull
      const drawn = echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption().series[0].markArea.data[0].map((d) => d.xAxis);
      return window.__sdr.params.width === 200000 && Math.abs((drawn[1] - drawn[0]) * 1e6 - 200000) < 1;
    });
    // the left edge pulled right across the dial narrows the channel to the least the mode takes
    const [l0] = await px(listen - 100000);
    const [l1] = await px(listen + 60000);
    await page.mouse.move(box.x + l0, box.y + y0);
    await page.mouse.down();
    for (const f of [0.25, 0.5, 0.75, 1]) await page.mouse.move(box.x + l0 + (l1 - l0) * f, box.y + y0, { steps: 2 });
    assert.equal(await page.evaluate(() => window.__sdr.params.width), 200000, 'nothing is sent until the drag ends');
    await page.mouse.up();
    await page.waitForFunction(() => window.__sdr.params.width === 100000);
    assert.equal((await sdr()).listen, listen);
    // the slider previews while it moves and sends the width on release
    await page.evaluate(() => { const r = document.getElementById('in-width'); r.value = '180000'; r.dispatchEvent(new Event('input')); });
    assert.equal(await page.textContent('#out-width'), '180 kHz');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__sdr.params.width), 100000, 'a preview is not sent');
    await page.evaluate(() => document.getElementById('in-width').dispatchEvent(new Event('change')));
    await page.waitForFunction(() => window.__sdr.params.width === 180000);
    // the number resets the mode's default
    await page.click('#btn-width-reset');
    await page.waitForFunction(() => window.__sdr.params.width === 220000);
    // a new mode right after a width: the old mode's width is dropped, not sent to the new one
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('-');
    await page.keyboard.press('2');
    await page.waitForFunction(() => window.__sdr.params.mode === 'nfm' && window.__sdr.params.width === 12000);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.__sdr.params.width), 12000);
    assert.equal(await page.isVisible('#tune-error'), false, await page.textContent('#tune-error'));
    assert.equal(await page.textContent('#out-width'), '12 kHz');
    await page.keyboard.press('1');
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm' && window.__sdr.params.width === 220000);
    // an agent sets it too, within the mode's range
    const r = await page.webmcp.callTool('tune', { width_khz: 180 });
    assert.equal(JSON.parse(r.content[0].text).width, 180000);
    const bad = await page.webmcp.callTool('tune', { width_khz: 50 });
    provoked400();
    assert.ok(bad.isError && /width must be 100000\.\.260000 Hz/.test(bad.content[0].text), bad.content[0].text);
    // a new mode starts from its own width, and the range takes its limits
    await page.webmcp.callTool('tune', { mode: 'nfm' });
    await page.waitForFunction(() => window.__sdr.params.width === 12000 && document.getElementById('out-width').textContent === '12 kHz');
    assert.deepEqual(await page.evaluate(() => { const e = document.getElementById('in-width'); return [e.min, e.max, e.step]; }), ['4000', '16000', '500']);
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('-');
    await page.waitForFunction(() => window.__sdr.params.width === 11500 && document.getElementById('out-width').textContent === '11.5 kHz');
    await page.webmcp.callTool('tune', { mode: 'wfm' });
    await page.waitForFunction(() => window.__sdr.params.width === 220000);
    if (MODE === 'demo') {
      const refused = await page.evaluate(() => window.__sdr.src.tune({ bogus: 1 }).then(() => '', (e) => e.message));
      assert.equal(refused, 'unknown parameter: bogus');
      // the page's own copy of the receiver takes a width, and says when it refuses one
      const said = await page.evaluate(async () => {
        const d = window.WaveglassDsp;
        const rx = d.receiver(await d.load(await d.module()), { block: 'waveglass.block.receiver.fm-broadcast', values: { width: 220000, deemph: 50, stereo: true, blend: true } }, 400000, 0);
        rx.setWidth(150000);
        const took = rx.width;
        try { rx.setWidth(1e9); return `took ${took}, refused nothing`; } catch (e) { return `took ${took}, ${e.message}`; } finally { rx.free(); }
      });
      assert.equal(said, 'took 150000, the receiver refused a width of 1000000000 Hz');
      // so does one of algoglyph's modulations, and a name algoglyph does not know is refused
      const sideband = await page.evaluate(async () => {
        const d = window.WaveglassDsp;
        const x = await d.load(await d.module());
        const live = (row, width) => d.receiver(x, { block: `waveglass.block.algoglyph.${row}`, values: { width } }, 400000, 0);
        const why = (f) => { try { f(); return 'nothing refused'; } catch (e) { return e.message; } };
        const rx = live('usb', 2800);
        rx.setWidth(2000);
        const all = [rx.width, why(() => rx.setWidth(1e9)), why(() => live('no such row', 2800)), why(() => live('usb', 1))];
        rx.free();
        return all;
      });
      assert.deepEqual([sideband[0], sideband[1], sideband[3]], [2000, 'the receiver refused a width of 1000000000 Hz', 'the receiver refused a width of 1 Hz']);
      assert.match(sideband[2], /^the no such row receiver refused \(\d+\)$/);
    }
    await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum'))
      .dispatchAction({ type: 'dataZoom', start: 0, end: 100 }));
  });

  if (MODE !== 'demo') {
    await step('this browser demodulates the server\'s channel: algoglyph wasm in a Worker, then back to the server', async () => {
      const status = () => page.evaluate(() => window.__sdr.src.status());
      await pane(page, 'sound');
      assert.equal(await page.isVisible('#rx-where-row'), true);
      assert.equal(await page.isChecked('#rx-server'), true, 'the server by default');
      // the mode's own width, whatever an earlier step left (this step presses - and + from it)
      await page.click('#btn-width-reset');
      await page.waitForFunction(() => window.__sdr.params.width === 220000);
      if (!(await page.evaluate(() => !!window.__sdr.player))) {
        await page.locator('#spectrum-title').click();
        await page.keyboard.press('Space');
      }
      await page.waitForFunction(() => window.__sdr.player);
      const before = await page.evaluate(() => window.__sdr.localBlocks);
      await page.locator('#rx-browser').scrollIntoViewIfNeeded();
      await page.check('#rx-browser');
      assert.match(page.url(), /[?&]rx=browser(&|$)/);
      // the player starts again on the other receiver, fed by the Worker
      await page.waitForFunction((n) => window.__sdr.player && window.__sdr.localBlocks > n + 20, before, { timeout: 20000 });
      // the server learns that the page left its receiver at the next block it sends there
      let st = await status();
      for (const until = Date.now() + 5000; st.radio.listeners && Date.now() < until; st = await status()) await page.waitForTimeout(100);
      assert.equal(st.radio.iq_listeners, 1, JSON.stringify(st.radio));
      assert.equal(st.radio.listeners, 0, 'the server runs no receiver for this page now');
      await page.waitForFunction(() => /wasm in a Worker, in this browser/.test(document.getElementById('station-list').textContent), null, { timeout: 10000 });
      if (simulated) {
        // the readings under the frequency are the browser's: the station's RDS, stereo, its tone
        await page.waitForFunction(() => ((window.__sdr.local || {}).rds || {}).ps === 'SIM FM 3', null, { timeout: 20000 });
        await page.waitForFunction(() => document.getElementById('rds-ps').textContent === 'SIM FM 3');
        await page.waitForFunction(() => document.getElementById('stereo-badge').textContent === 'STEREO', null, { timeout: 10000 });
        await listenAndHear(880, 'WFM in the browser');
        // an agent asking the page (WebMCP) is told which receiver read the channel
        const rx = await page.evaluate(() => window.WaveglassApp.AGENT.receiver());
        assert.equal(rx.demodulated_in, 'browser');
        assert.equal(rx.rds.ps, 'SIM FM 3');
        // a new width reaches the Worker's receiver, which keeps its RDS going
        const blocks = await page.evaluate(() => window.__sdr.local.rds.blocks);
        await page.locator('#spectrum-title').click();
        await page.keyboard.press('-');
        await page.waitForFunction(() => window.__sdr.params.width === 210000 && window.__sdr.last.channel.bandwidth === 210000);
        // on a busy machine the blocks come slower, but a receiver that kept its RDS never counts back
        const after = await (await page.waitForFunction((n) => { const now = window.__sdr.local.rds?.blocks ?? 0; return (now < n || now >= n + 20) && { now }; }, blocks, { polling: 20 })).evaluate((x) => x.now);
        assert.ok(after >= blocks + 20, `RDS blocks ${blocks}, then ${after}`);
        await page.click('#btn-width-reset');
        await page.waitForFunction(() => window.__sdr.params.width === 220000);
        // a retune builds another receiver: the station before's RDS does not linger
        await page.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 97.7 }));
        await page.waitForFunction(() => window.__sdr.local && !window.__sdr.local.rds && window.__sdr.local.pilot === 0, null, { timeout: 10000 });
        await listenAndHear(660, 'the next station, in the browser');
        await page.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 99.1 }));
        await page.waitForFunction(() => ((window.__sdr.local || {}).rds || {}).ps === 'SIM FM 3', null, { timeout: 20000 });
      } else {
        await listenAndHear(0, 'live, in the browser');
      }
      // under the spectrum: where the receiver runs, its share of real time and the network's rate
      // the rate is not known before a second has been measured
      await page.waitForFunction(() => /^this browser · \d+ % · (…|[\d.]+) MB\/s/.test(document.getElementById('rx-cost').textContent), null, { timeout: 5000 });
      await page.waitForFunction(() => window.__sdr.perf.bps > 0, null, { timeout: 5000 });
      await page.waitForFunction(() => /^this browser · \d+ % · \d\.\d\d MB\/s/.test(document.getElementById('rx-cost').textContent));
      const perf = await page.evaluate(() => window.__sdr.perf);
      assert.ok(perf.load > 0 && perf.load < 1, `the receiver keeps up: ${JSON.stringify(perf)}`);
      // The rate said is that of the blocks which came, each 50 ms of the channel: 20 000 samples of
      // 4 bytes. A busy server sends fewer of them, so how many a second is not judged here. One second
      // of a network is bursty, so it is read over five.
      const read = await page.evaluate(() => new Promise((done, fail) => {
        const seen = [];
        const end = performance.now() + 20000;
        const timer = setInterval(() => {
          const { perf: { bps }, localBlocks: blocks } = window.__sdr;
          if (bps !== seen.at(-1)?.bps) seen.push({ bps, blocks, at: performance.now() });
          if (seen.length < 7 && performance.now() < end) return;
          clearInterval(timer);
          if (seen.length < 7) fail(new Error(`only ${seen.length} readings of the rate`)); else done(seen.slice(1)); // the first was under way
        }, 5);
      }));
      const said = read.slice(1).reduce((sum, r, n) => sum + (r.bps * (r.at - read[n].at)) / 1000, 0);
      const came = (read.at(-1).blocks - read[0].blocks) * 20000 * 4;
      assert.ok(came > 0 && Math.abs(said / came - 1) < 0.2, `${Math.round(said)} bytes said, ${came} came: ${JSON.stringify(read)}`);
      const rate = (came * 1000) / (read.at(-1).at - read[0].at);
      assert.ok(rate < 2.2e6, `the channel is about 1.6 MB/s, never more for long: ${JSON.stringify(read)}`);
      await page.check('#rx-server');
      assert.doesNotMatch(page.url(), /[?&]rx=/);
      await page.waitForFunction(() => document.getElementById('rx-cost').textContent === 'server');
      await page.waitForFunction(() => window.__sdr.player && !window.__sdr.local);
      await page.waitForFunction(async () => (await window.__sdr.src.status()).radio.listeners === 1, null, { timeout: 10000, polling: 500 });
    });
  }

  if (simulated) {
    if (MODE === 'sim') await step('a broken IQ stream is opened again; one that cannot be gives the listener the server\'s receiver', async () => {
      const ctx = page.context();
      try {
      // from the server's receiver, so the switch below opens a fresh stream
      if (await page.isChecked('#rx-browser')) {
        await pane(page, 'sound');
        await page.check('#rx-server');
        await page.waitForFunction(() => window.__sdr.player && !window.__sdr.local);
      }
      let opened = 0;
      // the first request fails; the next go through to the server
      await ctx.route('**/api/iq', (route) => (++opened === 1 ? route.abort() : route.continue()));
      await page.check('#rx-browser');
      await page.waitForFunction(() => window.__sdr.player && window.__sdr.perf && window.__sdr.perf.reconnects === 1 && window.__sdr.localBlocks > 0, null, { timeout: 20000 });
      await page.waitForFunction(() => / · 1 reconnect$/.test(document.getElementById('rx-cost').textContent));
      assert.equal(await page.isChecked('#rx-browser'), true, 'one failure: still in this browser');
      await ctx.unroute('**/api/iq');
      // every request fails: after three failures in a row the server's receiver takes over
      await page.check('#rx-server');
      await page.waitForFunction(() => window.__sdr.player && !window.__sdr.local);
      await ctx.route('**/api/iq', (route) => route.abort());
      await page.check('#rx-browser');
      await page.waitForFunction(() => window.__sdr.rxWhere === 'server' && window.__sdr.fellBack, null, { timeout: 20000 });
      await page.locator('#tune-error', { hasText: /^back on the server's receiver/ }).waitFor();
      assert.equal(await page.isChecked('#rx-server'), true);
      assert.doesNotMatch(page.url(), /[?&]rx=/);
      await page.waitForFunction(() => window.__sdr.player && window.__sdr.audio && window.__sdr.audio.running, null, { timeout: 10000 });
      } finally {
        await ctx.unroute('**/api/iq');
      }
    });
    await step('NFM: the PMR station plays its 1000 Hz tone', async () => {
      await page.fill('#goto', '446.05625');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 446056250);
      await page.locator('#spectrum-title').click();
      await page.keyboard.press('2');
      await page.waitForFunction(() => window.__sdr.params.mode === 'nfm');
      assert.equal(await page.inputValue('#in-step'), '12500');
      await pane(page, 'sound');
      assert.equal(await page.isVisible('#in-deemph'), false, 'de-emphasis is a WFM setting');
      await page.waitForFunction(() => window.__sdr.last.freq === window.__sdr.params.freq, null, { timeout: 10000 });
      await listenAndHear(1000, 'NFM');
    });
    await step('an empty voice channel is silent, says why, and is opened by hand', async () => {
      const loudest = () => page.evaluate(() => { const a = window.__sdr.player.analyser; const v = new Float32Array(a.fftSize); a.getFloatTimeDomainData(v); return Math.max(...v.map(Math.abs)); });
      await page.fill('#goto', '446.40625');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 446406250);
      await page.waitForFunction(() => window.__sdr.player && window.__sdr.last.channel && window.__sdr.last.channel.open === false, null, { timeout: 20000 });
      await page.waitForSelector('#squelch-why', { state: 'visible' });
      assert.match(await page.textContent('#squelch-why'), /the squelch is shut/);
      assert.match(await page.getAttribute('#squelch-why', 'title'), /weak station can still be there/);
      assert.equal(await page.textContent('#squelch-state'), 'closed');
      await page.waitForTimeout(700);
      assert.ok(await loudest() < 1e-3, 'silence');
      await page.click('#btn-unsquelch');
      await page.waitForFunction(() => window.__sdr.params.parameters.squelch === 0 && !window.__sdr.last.channel?.open);
      await page.waitForSelector('#squelch-why', { state: 'hidden' });
      await page.waitForFunction(() => { const a = window.__sdr.player.analyser; const v = new Float32Array(a.fftSize); a.getFloatTimeDomainData(v); return Math.max(...v.map(Math.abs)) > 0.01; }, null, { timeout: 10000 });
      assert.equal(await page.textContent('#out-squelch'), 'off');
      await page.locator('#in-squelch').fill('4');
      await page.waitForSelector('#squelch-why', { state: 'visible' });
      assert.equal(await page.isVisible('#squelch-said'), false, 'one line says the state');
      const [why, button, scope] = await page.evaluate(() => ['squelch-why', 'btn-unsquelch', 'scope'].map((id) => { const b = document.getElementById(id).getBoundingClientRect(); return { width: b.width, height: b.height }; }));
      assert.ok(why.height <= 24, `one line: ${why.height}`);
      // a radio that does not take the setting keeps its own, and the slider says so
      await page.evaluate(() => { const { src } = window.__sdr; const { tune } = src; src.tune = async () => { src.tune = tune; throw new Error('not now'); }; });
      await page.locator('#in-squelch').fill('9');
      await page.waitForFunction(() => /not now/.test(document.getElementById('tune-error').textContent));
      await page.waitForFunction(() => document.getElementById('in-squelch').value === '4' && document.getElementById('out-squelch').textContent === '4 dB', null, { timeout: 5000 })
        .catch(async () => { throw new Error(`the slider stands at ${await page.inputValue('#in-squelch')}, ${await page.textContent('#out-squelch')}`); });
      assert.ok(button.width <= scope.width, `the button stands on the scope: ${button.width} in ${scope.width}`);
      if (page.viewportSize().width >= 1024) assert.ok(await page.evaluate(() => document.getElementById('in-squelch').getBoundingClientRect().width) >= 90, 'the slider keeps its room');
    });
    await step('AM: the airband station plays its 700 Hz tone', async () => {
      await page.fill('#goto', '124.45');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 124450000);
      await page.locator('#spectrum-title').click();
      await page.keyboard.press('3');
      await page.waitForFunction(() => window.__sdr.params.mode === 'am');
      await page.waitForFunction(() => window.__sdr.last.freq === window.__sdr.params.freq, null, { timeout: 10000 });
      await listenAndHear(700, 'AM');
    });
  }
  if (simulated) await step('a digital station is drawn as its points and has no sound, and the station before it is heard again after', async () => {
    const at = async (mhz, mode) => {
      await page.fill('#goto', mhz);
      await page.press('#goto', 'Enter');
      await page.waitForFunction((hz) => window.__sdr.params.listen === hz, Math.round(Number(mhz) * 1e6));
      await mode();
    };
    try {
      await at('1296.2', () => page.selectOption('#in-profile', 'waveglass.profile.symbols.qpsk'));
      await page.waitForFunction(() => { const c = window.__sdr.last.channel; return window.__sdr.params.mode === 'qpsk' && c && c.symbols && c.symbols.locked; }, null, { timeout: 30000 });
      await page.waitForFunction(() => /dots stand around the 4 places/.test((document.querySelector('[data-reading]') || {}).textContent));
      assert.match(await page.getAttribute('#band-panels canvas[role="img"]', 'aria-label'), /^Constellation: QPSK\. locked$/);
      assert.deepEqual([await page.isDisabled('#btn-play'), await page.evaluate(() => !!window.__sdr.player), await page.textContent('#hear-none')], [true, false, 'Points, not sound: see the constellation.']);
      await at('124.45', async () => { // the receiver stays for a moment where nobody sends symbols, and lets go
        await page.waitForFunction(() => { const c = window.__sdr.last.channel; return c && c.symbols && !c.symbols.locked && window.__sdr.last.listen === 124450000; }, null, { timeout: 30000 });
        await page.click('#mode-group [data-mode="am"]');
      });
      await page.waitForFunction(() => window.__sdr.params.mode === 'am' && !document.getElementById('btn-play').disabled);
      await page.click('#btn-play');
      await page.waitForFunction(() => !!window.__sdr.player);
    } finally {
      // the next step records what is heard: a receiver of points would leave it nothing
      if (await page.evaluate(() => window.__sdr.params.mode !== 'am')) await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 124.5, listen_mhz: 124.45, mode: 'am' }));
      if (!(await page.evaluate(() => !!window.__sdr.player))) await page.click('#btn-play');
    }
  });

  await step('R records a WAV clip of what you hear, with a link to OSCILLA, for as long as it is let: past ten seconds, over a change of station', async () => {
    await page.locator('#spectrum-title').click();
    assert.equal(await page.isDisabled('#btn-record'), false, 'recording is possible while listening');
    assert.equal(await page.textContent('#record-state'), 'R records what you hear, for as long as you like.', 'no call to listen first while it plays');
    const began = Date.now();
    await page.keyboard.press('r');
    await page.waitForFunction(() => /^recording 0:0[1-9], .* of WAV · whole so far$/.test(document.getElementById('record-state').textContent), null, { timeout: 10000 });
    assert.equal(await page.getAttribute('#btn-record', 'aria-pressed'), 'true');
    assert.equal(await page.isDisabled('#btn-record-format'), true, 'the format of what is being recorded stands');
    await page.keyboard.press('ArrowRight'); // to the next channel and back
    await page.waitForTimeout(500);
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => /^recording 0:1[1-9]/.test(document.getElementById('record-state').textContent), null, { timeout: 25000 });
    await page.click('#btn-record');
    await page.waitForSelector('#clip-link:not(.hidden)');
    const took = (Date.now() - began) / 1000;
    const wav = await page.evaluate(async () => {
      const a = document.getElementById('clip-link');
      const buf = await (await fetch(a.href)).arrayBuffer();
      const v = new DataView(buf);
      const tag = (o) => String.fromCharCode(...new Uint8Array(buf, o, 4));
      let sum = 0; const n = v.getUint32(40, true) / 2;
      const tail = new TextDecoder().decode(new Uint8Array(buf, 44 + 2 * n));
      for (let i = 0; i < n; i++) { const x = v.getInt16(44 + 2 * i, true) / 32768; sum += x * x; }
      return { riff: tag(0), wave: tag(8), rate: v.getUint32(24, true), bits: v.getUint16(34, true), said: v.getUint32(4, true) === buf.byteLength - 8, tail,
        channels: v.getUint16(22, true), seconds: n / v.getUint16(22, true) / v.getUint32(24, true), rms: Math.sqrt(sum / n), name: a.download };
    });
    assert.equal(wav.riff + wav.wave, 'RIFFWAVE');
    assert.deepEqual([wav.rate, wav.bits, wav.channels, wav.said], [48000, 16, 2, true]);
    assert.ok(wav.seconds > 10.9 && wav.seconds < took + 3, `clip of ${wav.seconds} s in ${took} s`);
    // each change of station begins another part, and no file of several is called exact
    assert.match(wav.tail, /3 parts: the radio was tuned, started or connected again/);
    assert.doesNotMatch(wav.tail, /Whole|not proven|\d gaps?, /);
    assert.match(await page.textContent('#record-state'), / · 3 parts, for the radio was tuned, started or connected again, with \d+\.\d+ s of silence between them$/);
    assert.ok(wav.rms > 0.01, `the clip carries the audio (rms ${wav.rms})`);
    assert.match(wav.name, /^waveglass-\d+\.\d{4}MHz-(wfm|nfm|am)-\d{8}T\d{6}\.wav$/);
    assert.equal(await page.getAttribute('#oscilla-link', 'href'), 'https://korczis.github.io/oscilla/#m=analyzer');
    assert.equal(await page.isVisible('#oscilla-link'), true);
    const [saved] = await Promise.all([page.waitForEvent('download'), page.click('#clip-link')]);
    assert.equal(saved.suggestedFilename(), wav.name);
    await page.context().route('https://korczis.github.io/oscilla/**', (r) => r.fulfill({ contentType: 'text/html', body: 'oscilla' }));
    const [scope] = await Promise.all([page.waitForEvent('popup'), page.click('#oscilla-link')]);
    await scope.waitForURL(/oscilla\/#m=analyzer$/);
    await scope.close();
    await page.click('#clip-close');
    assert.equal(await page.isVisible('#clip-link'), false);
    // who stops listening ends the recording too: the sound goes on unheard until the radio has said where it ends
    await page.keyboard.press('r');
    await page.waitForFunction(() => /^recording 0:0[1-9], /.test(document.getElementById('record-state').textContent), null, { timeout: 10000 });
    await page.click('#btn-play');
    await page.waitForFunction(() => / · Exact: nothing was lost between the radio and this file$/.test(document.getElementById('record-state').textContent), null, { timeout: 10000 });
    await page.click('#clip-close');
    await page.click('#btn-play');
    await page.waitForFunction(() => !document.getElementById('btn-record').disabled, null, { timeout: 10000 });
  });

  await step('the step, the de-emphasis and the shortcuts, each by its own control', async () => {
    await page.selectOption('#in-step', '25000');
    await page.waitForFunction(() => /[?&]step=25000/.test(location.search));
    await page.selectOption('#in-step', '100000');
    // only wideband FM has a de-emphasis, and an earlier step left another mode
    const mode = await page.evaluate(() => window.__sdr.params.mode);
    await page.click('#mode-group button[data-mode="wfm"]');
    await pane(page, 'sound');
    const kept = await page.inputValue('#in-deemph');
    const other = kept === '50' ? '75' : '50';
    await page.selectOption('#in-deemph', other);
    await page.waitForFunction((v) => String(window.__sdr.params.deemph) === v, other);
    await page.selectOption('#in-deemph', kept);
    await page.waitForFunction((v) => String(window.__sdr.params.deemph) === v, kept);
    await pane(page, 'tune');
    await page.click(`#mode-group button[data-mode="${mode}"]`);
    await page.waitForFunction((m) => window.__sdr.params.mode === m, mode);
    await page.click('#btn-shortcuts');
    await page.waitForSelector('#shortcuts-list dt');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#shortcuts-modal', { state: 'hidden' });
  });

  await step('the arrow beside Record offers the formats, by mouse and keyboard; each one records a file that plays, and the choice is kept', async () => {
    const formats = await page.evaluate(() => window.WaveglassRecorder.offered().map((f) => ({ id: f.id, label: f.label, extension: f.extension })));
    assert.ok(['wav', 'flac', 'opus'].every((id) => formats.some((f) => f.id === id)), JSON.stringify(formats));
    const dial = await page.evaluate(() => window.__sdr.params.listen);
    // a recording an earlier step failed in still runs and bars the arrow: Enter would then press the button
    // focused before, and the window it opens would cover the page for the steps after this one
    if (await page.getAttribute('#btn-record', 'aria-pressed') === 'true') await page.click('#btn-record');
    await page.waitForSelector('#btn-record-format:not([disabled])');
    await page.focus('#btn-record-format');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#record-formats [aria-checked="true"]:focus');
    await page.keyboard.press('ArrowUp'); // round to the last
    assert.equal(await page.evaluate(() => document.activeElement.dataset.format), formats.at(-1).id);
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.format), formats[1].id);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#record-formats', { state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-record-format', 'the focus returns');
    await page.waitForFunction(() => document.getElementById('tip').matches(':popover-open') && document.getElementById('tip').textContent === 'The format of the recording');
    assert.equal(await page.evaluate(() => window.__sdr.params.listen), dial, 'the arrows chose a format and tuned nothing');
    await page.click('#btn-record-format');
    await page.screenshot({ path: path.join(OUT, `${TAG}-record-formats.png`) });
    for (const f of formats) {
      if (!(await page.isVisible('#record-formats'))) await page.click('#btn-record-format');
      const box = await page.locator('#record-formats').boundingBox();
      const view = page.viewportSize();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height, 'the menu lies in the window');
      await page.click(`#record-formats [data-format="${f.id}"]`);
      assert.equal(await page.textContent('#record-format'), f.label);
      await page.click('#btn-record');
      await page.waitForFunction(() => /^recording 0:0[2-9]/.test(document.getElementById('record-state').textContent), null, { timeout: 15000 });
      await page.click('#btn-record');
      await page.waitForFunction((x) => document.getElementById('clip-link').download.endsWith(x) && !document.getElementById('clip-link').classList.contains('hidden'), `.${f.extension}`);
      const got = await page.evaluate(async () => {
        const buf = await (await fetch(document.getElementById('clip-link').href)).arrayBuffer();
        const bytes = buf.byteLength;
        const a = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(buf);
        const x = a.getChannelData(0);
        return { bytes, seconds: a.duration, rms: Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) };
      });
      assert.ok(got.seconds > 1.4 && got.seconds < 15 && got.rms > 0.01, `${f.label}: ${JSON.stringify(got)}`);
      assert.match(await page.textContent('#clip-link'), new RegExp(`^Save ${f.label} \\(0:0\\d, `));
    }
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.state')).data.format), formats.at(-1).id);
    // a format this browser cannot open after all says so, and nothing is recorded
    await page.evaluate(() => window.WaveglassRecorder.FORMATS.push({ id: 'broken', label: 'Broken', about: () => 'for this test', extension: 'x', offered: () => true, open() { throw new Error('no encoder'); } }));
    await page.click('#btn-record-format');
    await page.click('#record-formats [data-format="broken"]');
    await page.click('#btn-record');
    await page.waitForFunction(() => document.getElementById('record-state').textContent === 'this format cannot be recorded here: no encoder');
    assert.equal(await page.getAttribute('#btn-record', 'aria-pressed'), 'false');
    await page.evaluate(() => window.WaveglassRecorder.FORMATS.pop());
    // a FLAC longer than its first 128 blocks, whose numbers take more bytes, is whole for the browser's own decoder
    const long = await page.evaluate(async () => {
      const sink = window.WaveglassRecorder.format('flac').open({ rate: 48000, channels: 2 });
      const block = Float32Array.from({ length: 9600 }, (_, i) => 0.3 * Math.sin((i >> 1) * 0.1309));
      for (let i = 0; i < 200; i++) sink.write(block);
      const a = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await (await sink.close()).arrayBuffer());
      const x = a.getChannelData(1).slice(-4800);
      return { frames: a.length, top: Math.max(...x) };
    });
    assert.ok(long.frames === 960000 && Math.abs(long.top - 0.3) < 0.01, JSON.stringify(long));
    await page.click('#btn-record-format');
    await page.click('#record-formats [data-format="wav"]');
    await page.click('#clip-close');
    await page.waitForSelector('#clip-toast', { state: 'hidden' });
  });

  await step('squelch opens and closes on the channel level, where the receiver has none of its own', async () => {
    const mode = await page.evaluate(() => window.__sdr.params.mode);
    await page.click('#mode-group button[data-mode="wfm"]');
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm' && window.__sdr.last.mode === 'wfm');
    await page.locator('#in-squelch').fill('40');
    await page.waitForTimeout(400);
    const { snr, open, text } = await page.evaluate(() => ({ snr: window.__sdr.snr, open: window.__sdr.sqOpen,
      text: document.getElementById('squelch-state').textContent }));
    assert.equal(open, snr >= 40, `squelch at 40 dB with the channel ${snr.toFixed(1)} dB above noise`);
    assert.equal(text, open ? 'open' : 'closed');
    assert.equal(await page.isVisible('#squelch-why'), false, 'this page is silent, not the receiver');
    assert.match(page.url(), /[?&]sq=40/);
    await page.locator('#in-squelch').fill('1');
    await page.waitForFunction(() => window.__sdr.sqOpen === (window.__sdr.snr >= 1));
    await page.locator('#in-squelch').fill('0');
    assert.equal(await page.textContent('#out-squelch'), 'off');
    await page.click(`#mode-group button[data-mode="${mode}"]`);
    await page.waitForFunction((m) => window.__sdr.params.mode === m, mode);
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !window.__sdr.player);
    assert.match(await page.textContent('#btn-play'), /Listen/);
  });

  await step('a link with a squelch opens the radio with it', async () => {
    const back = page.url();
    const before = await page.inputValue('#in-squelch');
    await page.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1&sq=25' + (/[?&]demo=1/.test(back) ? '&demo=1' : ''));
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1 && document.getElementById('in-squelch').value === '25');
    await page.goto(back);
    await page.waitForFunction((v) => window.__sdr && window.__sdr.frames > 1 && document.getElementById('in-squelch').value === v, before);
  });

  await step('a receiver with a squelch of its own takes it from p.squelch, and sq of an older link leaves it as shipped', async () => {
    const back = page.url();
    for (const [said, value] of [['sq=12', '4'], ['sq=0', '4'], ['p.squelch=0', '0'], ['p.squelch=7&sq=12', '7']]) {
      await page.goto(`${URL}?f=446.1&m=nfm&${said}${/[?&]demo=1/.test(back) ? '&demo=1' : ''}`);
      await page.waitForFunction((v) => window.__sdr && window.__sdr.frames > 1 && window.__sdr.params.mode === 'nfm' && document.getElementById('in-squelch').value === v, value)
        .catch(async () => { throw new Error(`${said}: the squelch stands at ${await page.inputValue('#in-squelch')} and not at ${value}`); });
      const q = new URLSearchParams(page.url().split('?')[1]);
      assert.deepEqual([q.get('sq'), q.get('p.squelch')], [null, value === '4' ? null : value], `${said}: the link of this page`);
    }
    await page.goto(back);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1);
  });

  await afresh('with the links of a squelch');
  await step('a link without a squelch keeps the reader\'s own, and one that says it is off opens with it off', async () => {
    const back = page.url();
    const opened = async (q, value) => {
      await page.goto(`${URL}?f=98.000&sr=8&m=wfm&listen=99.1${q}${/[?&]demo=1/.test(back) ? '&demo=1' : ''}`);
      await page.waitForFunction((v) => window.__sdr && window.__sdr.frames > 1 && document.getElementById('in-squelch').value === v, value);
    };
    await opened('&sq=0', '0'); // on a receiver that goes by the level: the step before may leave one with a squelch of its own
    await page.locator('#in-squelch').fill('17'); // the reader's own, kept in this browser
    await opened('', '17');
    assert.match(page.url(), /[?&]sq=17(&|$)/, 'the link of this page says it');
    await opened('&sq=0', '0');
    assert.equal(await page.textContent('#out-squelch'), 'off');
    assert.match(page.url(), /[?&]sq=0(&|$)/, 'off is said in the link, so that it is off for who opens it');
    await opened('', '17'); // a link changes the page it opens, not the reader's setting
    await page.locator('#in-squelch').fill('0');
    await opened('', '0');
    await page.goto(back);
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1);
  });

  await step('a link with a step that goes down opens with the receiver\'s own: up goes up', async () => {
    const back = page.url();
    await page.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1&step=-12500' + (/[?&]demo=1/.test(back) ? '&demo=1' : ''));
    try {
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1 && window.__sdr.params.listen === 99.1e6);
      assert.equal(await page.inputValue('#in-step'), '100000');
      await page.click('#tune-up');
      await page.waitForFunction(() => window.__sdr.dial !== 99.1e6);
      assert.equal(await page.evaluate(() => window.__sdr.dial), 99.2e6);
    } finally {
      await page.goto(back);
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1);
    }
  });

  if (simulated) await step('a frequency with two points tunes nothing: it is looked up as a name', async () => {
    const dial = await page.evaluate(() => window.__sdr.dial);
    await page.fill('#goto', '1.2.3');
    await page.press('#goto', 'Enter');
    assert.equal(await page.inputValue('#bands-find'), '1.2.3', 'it stands there to be put right');
    assert.equal(await page.evaluate(() => window.__sdr.dial), dial);
    await page.press('#bands-find', 'Escape');
  });

  if (simulated) await step('a centre off the whole kilohertz is kept to the hertz while something else is changed', async () => {
    const was = await page.evaluate(() => { const { freq, fft } = window.__sdr.params; return { freq, fft }; });
    try {
      await fillTuneForm(page, { 'in-freq': '98.00625' });
      await page.waitForFunction(() => window.__sdr.params.freq === 98006250);
      assert.equal(await page.inputValue('#in-freq'), '98.00625');
      assert.match(page.url(), /[?&]f=98\.00625(&|$)/, 'and so does a link');
      const fft = was.fft === 2048 ? 4096 : 2048;
      await fillTuneForm(page, { 'in-fft': fft }); // the size alone
      await page.waitForFunction((n) => window.__sdr.params.fft === n, fft);
      assert.equal(await page.evaluate(() => window.__sdr.params.freq), 98006250);
    } finally {
      await fillTuneForm(page, { 'in-freq': String(was.freq / 1e6), 'in-fft': was.fft });
      await page.waitForFunction((p) => window.__sdr.params.freq === p.freq && window.__sdr.params.fft === p.fft, was);
      await pane(page, 'tune');
    }
  });

  await step('Space pressed again while the player is being made starts no second one', async () => {
    if (await page.evaluate(() => !!window.__sdr.player)) await page.click('#btn-play');
    await page.locator('#spectrum-title').click();
    await page.evaluate(() => { // a slow machine, and every player made and stopped counted
      const make = window.WaveglassAudio.createPlayer;
      const seen = window.__players = { made: 0, stopped: 0, restore() { window.WaveglassAudio.createPlayer = make; } };
      window.WaveglassAudio.createPlayer = async (...args) => {
        seen.made += 1;
        await new Promise((r) => setTimeout(r, 400));
        const player = await make(...args);
        const { stop } = player;
        player.stop = () => { seen.stopped += 1; return stop.call(player); };
        return player;
      };
    });
    try {
      for (let i = 0; i < 3; i += 1) await page.keyboard.press('Space');
      await page.waitForFunction(() => window.__sdr.player && !document.getElementById('btn-play').disabled);
      await page.waitForTimeout(500); // a second one would be there by now
      assert.equal(await page.evaluate(() => window.__players.made), 1);
      await page.keyboard.press('Space');
      await page.waitForFunction(() => !window.__sdr.player && window.__players.stopped === window.__players.made);
    } finally {
      await page.evaluate(() => { window.__players.restore(); if (window.__sdr.player) document.getElementById('btn-play').click(); });
    }
  });

  await step('P pressed while the page opens its radio leaves it paused, until it is resumed', async () => {
    const back = page.url();
    const errors = consoleErrors.length;
    await page.addInitScript(() => {
      if (location.hash !== '#pressed-early') return;
      // P counts once a radio has answered, a moment before the first frame is asked for: pressed at each change until it does
      new MutationObserver((_, seen) => {
        if (document.body && window.__sdr && !window.__sdr.paused) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
        if (window.__sdr && window.__sdr.paused) seen.disconnect();
      }).observe(document, { childList: true, subtree: true, attributes: true });
    });
    const early = new globalThis.URL(back);
    early.searchParams.set('sq', '1'); // another address, so the page is loaded and not only scrolled
    early.hash = 'pressed-early';
    try {
      await page.goto(early.href);
      await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.echarts.getInstanceByDom(document.getElementById('chart-waterfall')));
      await page.waitForTimeout(800); // frames would have come
      assert.deepEqual(consoleErrors.slice(errors), []);
      assert.deepEqual(await page.evaluate(() => [window.__sdr.paused, window.__sdr.frames, document.getElementById('pause-label').textContent]), [true, 0, 'Resume']);
      await page.click('#btn-pause');
      await page.waitForFunction(() => window.__sdr.frames > 3 && document.getElementById('pause-label').textContent === 'Pause');
    } finally {
      await page.goto(back);
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1);
    }
  });

  await afresh('with the zoom');
  if (simulated) await step('another span of the same centre begins its peaks anew: none stands where nothing sends', async () => {
    const was = await page.evaluate(() => window.__sdr.params.rate);
    const other = was === 10000000 ? 8000000 : 10000000;
    try {
      await fillTuneForm(page, { 'in-rate': other });
      await page.waitForFunction((r) => window.__sdr.last.rate === r, other);
      const n = await page.evaluate(() => window.__sdr.frames);
      await page.waitForFunction((k) => window.__sdr.frames > k + 2, n); // drawn, not only heard
      const alone = await page.evaluate(() => {
        const { series } = echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption();
        const [live, hold] = ['live', 'hold'].map((id) => series.find((s) => s.id === id).data.map(([, db]) => db));
        const { floor } = window.__sdr.last;
        return hold.filter((db, i) => db > floor + 25 && !live.slice(Math.max(0, i - 8), i + 9).some((x) => x > floor + 12)).length;
      });
      assert.equal(alone, 0, `${alone} old peaks stand at another frequency`);
    } finally {
      await fillTuneForm(page, { 'in-rate': was });
      await page.waitForFunction((r) => window.__sdr.last.rate === r, was);
      await pane(page, 'tune');
    }
  });

  await step('Ctrl and the wheel zoom the spectrum, and the waterfall under it shows the same frequencies', async () => {
    const windows = () => page.evaluate(() => {
      const c = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
      const at = (x) => c.convertFromPixel({ gridIndex: 0 }, [x, 40])[0];
      return { above: [at(56), at(c.getWidth() - 40)], below: window.__sdr.wfWindow };
    });
    const width = (w) => w[1] - w[0];
    const full = await windows();
    await page.locator('#chart-spectrum').scrollIntoViewIfNeeded();
    const box = await page.locator('#chart-spectrum').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Control');
    try {
      for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200);
      await page.waitForFunction((w) => window.__sdr.wfWindow[1] - window.__sdr.wfWindow[0] < w * 0.9, width(full.below));
      const now = await windows();
      for (const i of [0, 1]) assert.ok(Math.abs(now.above[i] - now.below[i]) < width(full.below) / 200, JSON.stringify(now));
      for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 200);
      await page.waitForFunction((w) => window.__sdr.wfWindow[1] - window.__sdr.wfWindow[0] > w * 0.99, width(full.below));
    } finally {
      await page.keyboard.up('Control');
    }
  });

  await step('the wheel, a drag and the . key move along the band, and the radio follows', async () => {
    const at = () => page.evaluate(() => ({ freq: window.__sdr.params.freq, listen: window.__sdr.params.listen, rate: window.__sdr.params.rate, view: window.__sdr.view, rows: window.__sdr.wfRows, win: window.__sdr.wfWindow }));
    const settled = () => page.waitForFunction(() => window.__sdr.view === null && window.__sdr.last.freq === window.__sdr.params.freq, null, { timeout: 15000 });
    await page.locator('#chart-waterfall').scrollIntoViewIfNeeded();
    const box = await page.locator('#chart-waterfall').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const start = await at();
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -60);
    await page.waitForFunction((f) => window.__sdr.view > f, start.freq); // the view goes at once
    await settled();
    const up = await at();
    assert.ok(up.freq > start.freq, `${start.freq} to ${up.freq}`);
    assert.ok(up.rows >= start.rows, 'the waterfall keeps what it has drawn');
    assert.ok(Math.abs((up.win[0] + up.win[1]) / 2 - up.freq / 1e6) < up.rate / 1e6 / 200, JSON.stringify(up)); // as the zoom's step reads them
    // a drag to the right brings lower frequencies in; past the receiver's reach the station goes along
    await page.mouse.down();
    await page.mouse.move(x + box.width * 0.45, y, { steps: 12 });
    await page.mouse.up();
    await settled();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + box.width * 0.45, y, { steps: 12 });
    await page.mouse.up();
    await settled();
    const down = await at();
    assert.ok(down.freq < up.freq - down.rate * 0.6, `${up.freq} to ${down.freq}`);
    if (start.listen) assert.ok(down.listen && Math.abs(down.listen - down.freq) <= down.rate * 0.45, JSON.stringify(down));
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('.');
    await page.waitForFunction((f) => window.__sdr.params.freq > f, down.freq);
    await settled();
    // zoomed in, the window moves inside the span and the radio stays
    await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).dispatchAction({ type: 'dataZoom', start: 25, end: 50 }));
    const zoomed = await at();
    await page.keyboard.press('.');
    await page.waitForFunction((w) => window.__sdr.wfWindow[0] > w + 0.01, zoomed.win[0]);
    assert.equal((await at()).freq, zoomed.freq, 'the radio stays');
    await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).dispatchAction({ type: 'dataZoom', start: 0, end: 100 }));
    // a tune the radio refuses puts the view back; not for want of a token, which brings the reader to its field, and the keys with them
    await page.evaluate(() => { const s = window.__sdr.src; window.realTune = s.tune; s.tune = async () => { s.tune = window.realTune; throw new Error('the radio did not take it'); }; });
    await page.keyboard.press(',');
    await page.waitForFunction(() => !document.getElementById('tune-error').classList.contains('hidden'));
    await page.waitForFunction(() => window.__sdr.view === null);
    assert.equal((await at()).freq, zoomed.freq);
    await page.keyboard.press(','); // the next one is taken, and the refusal is gone
    await page.waitForFunction(() => document.getElementById('tune-error').classList.contains('hidden'));
    await settled();
    await page.evaluate(([f, l]) => window.__sdr.src.tune({ freq: f, listen: l }), [start.freq, start.listen]);
    await page.waitForFunction((f) => window.__sdr.last.freq === f && window.__sdr.params.freq === f, start.freq);
  });

  if (MODE === 'sim') await step('a station at the edge of a narrow span plays on: the radio is never opened again, and one past the receiver is refused', async () => {
    const p = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    const read = () => p.evaluate(async () => { const { params, radio } = await window.__sdr.src.status(); return { ...params, since: radio.since, error: radio.error, retries: radio.retries }; });
    const before = await page.evaluate(() => window.__sdr.src.status().then((s) => s.params));
    try {
      await p.goto(`${URL}?f=98.400&sr=2&m=wfm&listen=97.7`);
      await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 2 && window.__sdr.params.rate === 2e6 && window.__sdr.params.listen === 97.7e6, null, { timeout: 20000 });
      await p.click('#btn-play');
      await p.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
      const first = await read();
      // the server refuses what its receiver cannot do, and takes the farthest it can
      const post = (body) => fetch(`${URL}api/tune`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const past = await post({ freq: 98.55e6, listen: 97.7e6 });
      assert.equal(past.status, 400);
      assert.match((await past.json()).error, /190 kHz from its edge/);
      assert.equal((await post({ freq: 98.51e6, listen: 97.7e6 })).status, 200);
      await p.waitForFunction(() => window.__sdr.last.freq === 98.51e6 && window.__sdr.last.channel);
      // the page's own gesture goes further, and takes the station along
      const box = await p.locator('#chart-waterfall').boundingBox();
      await p.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
      await p.mouse.down();
      await p.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 12 });
      await p.mouse.up();
      await p.waitForFunction(() => window.__sdr.view === null && window.__sdr.params.freq > 98.6e6 && window.__sdr.last.freq === window.__sdr.params.freq, null, { timeout: 15000 });
      const n = await p.evaluate(() => window.__sdr.frames);
      await p.waitForFunction((k) => window.__sdr.frames > k + 20, n, { timeout: 15000 });
      const last = await read();
      assert.ok(last.listen && Math.abs(last.listen - last.freq) <= 810000, JSON.stringify(last));
      assert.deepEqual([last.since, last.error, last.retries], [first.since, null, 0], 'one opening of the radio');
      assert.equal(await p.isVisible('#no-radio'), false);
    } finally {
      await p.close();
      await page.evaluate((b) => window.__sdr.src.tune({ freq: b.freq, rate: b.rate, listen: b.listen, mode: b.mode }), before);
      await page.waitForFunction((b) => window.__sdr.last.freq === b.freq && window.__sdr.last.rate === b.rate && window.__sdr.params.rate === b.rate, before);
    }
  });

  await step('the player keeps deeper audio in hand after a pause, on the page\'s two engines alike', async () => {
    const seen = await page.evaluate(() => {
      const c = window.WaveglassCushion(48000, { least: 0.6, most: 1.5, room: 0.5 });
      const before = c.target();
      c.dry();
      c.played(48000 * 60);
      return [before, c.target(), c.ready(before), c.excess(96000)];
    });
    assert.deepEqual(seen, [28800, 38880, false, 57120]);
    // 0.8 s of sound, a pause longer than what is in hand, and sound again: one gap, not several
    const pause = (engine) => page.evaluate(async (which) => {
      const own = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'audioWorklet');
      if (which === 'buffers') Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { configurable: true, get: () => undefined });
      const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      try {
        const player = await window.WaveglassAudio.createPlayer(async (push) => {
          for (let i = 0; i < 40; i++) push(new Float32Array(1920));
          await wait(1300);
          for (let i = 0; i < 50; i++) push(new Float32Array(1920));
          await wait(300);
        });
        await wait(1900);
        const { engine: used, underruns } = player.stats;
        await player.stop();
        return { used, underruns };
      } finally { Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', own); }
    }, engine);
    for (const engine of ['worklet', 'buffers']) assert.deepEqual(await pause(engine), { used: engine, underruns: 1 });
  });

  if (simulated) await step('the sound runs as far behind as the listener chooses: while it plays, over another station, a new player and a reload, and on the page\'s two engines alike', async () => {
    const before = await page.evaluate(() => window.__sdr.src.status().then((s) => s.params));
    const there = () => ({ audio: window.__sdr?.audio, listen: window.__sdr?.params?.listen, plays: !!window.__sdr?.player });
    try {
      await own(browser, { viewport: { width: 1280, height: 800 }, errors: consoleErrors, readings, prepare: furnish, there }, async (p) => {
        const choose = async (id) => { await pane(p, 'sound'); await p.check(`#delay-${id}`); };
        const held = () => p.evaluate(() => Object.keys(window.WaveglassDelays).find((k) => window.WaveglassDelays[k] === window.__sdr.player.depth()));
        // which choice the player has is what held() checks. This is that the sound it tells of stays in that choice's range
        // (proofs/Waveglass/Cushion.lean); the ranges overlap, for each choice learns, so Auto's holds Steady's start too
        const behind = (id) => p.waitForFunction((k) => {
          const { audio } = window.__sdr; const { least, most, room } = window.WaveglassDelays[k];
          return audio.running && audio.buffered > least * 0.75 - 0.1 && audio.buffered <= most + room + 0.02;
        }, id, { timeout: 20000 });
        const listens = async () => { await p.click('#btn-play'); await p.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 }); };
        await p.goto(`${URL}?f=98.000&m=wfm&listen=99.1`);
        await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.params.listen === 99.1e6);
        await pane(p, 'sound');
        assert.equal(await p.isChecked('#delay-auto'), true, 'as before there was a choice');
        // each row is as tall as a finger
        for (const id of ['auto', 'short', 'steady']) assert.ok((await p.locator(`label[for="delay-${id}"]`).boundingBox()).height >= 44, id);
        await listens();
        assert.equal(await held(), 'auto');
        await choose('steady');
        assert.equal(await held(), 'steady');
        await behind('steady');
        await choose('short');
        assert.equal(await held(), 'short');
        await behind('short');
        await p.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 97.7, mode: 'wfm' }));
        await p.waitForFunction(() => window.__sdr.params.listen === 97.7e6);
        assert.equal(await held(), 'short', 'another station');
        await p.click('#btn-play');
        await p.waitForFunction(() => !window.__sdr.player);
        await choose('steady');
        await listens();
        assert.equal(await held(), 'steady', 'chosen in silence, for the player that comes');
        await behind('steady');
        await p.reload();
        await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
        await pane(p, 'sound');
        assert.equal(await p.isChecked('#delay-steady'), true, 'after a reload');
        await listens();
        assert.equal(await held(), 'steady');
        await choose('auto');
        assert.equal(await held(), 'auto', 'and back to what it was before any choice');
        await behind('auto');
      });
    } finally {
      if (MODE === 'sim') await page.evaluate((x) => window.__sdr.src.tune({ freq: x.freq, rate: x.rate, listen: x.listen, mode: x.mode }), before);
    }
    // both engines, fed the same: sound that plays becomes as deep as was asked, also just after a change of station,
    // and a source that ends by itself is heard out
    const moves = (engine) => page.evaluate(async (which) => {
      const own = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'audioWorklet');
      if (which === 'buffers') Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { configurable: true, get: () => undefined });
      const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      const D = window.WaveglassDelays;
      let on = true;
      let player;
      let over = 0;
      try {
        // 2 s of a tone at once and then 20 ms every 20 ms, so a stall of the machine leaves enough to give up
        player = await window.WaveglassAudio.createPlayer(async (push) => {
          for (let n = 0, t0 = performance.now() - 2000; on; await wait(20)) {
            for (; t0 + 20 * n <= performance.now(); n++) push(Float32Array.from({ length: 1920 }, (_, i) => 0.5 * Math.sin((i >> 1) * 0.1309)));
          }
        }, (x) => { if (!x.running) over ||= performance.now(); }, { depth: D.steady });
        const x = new Float32Array(2048);
        const heard = () => { player.analyser.getFloatTimeDomainData(x); return Math.max(...x) > 0.3; };
        const comes = async (is) => { for (let i = 0; i < 400; i++) { if (is(player.stats.buffered)) return true; await wait(20); } return player.stats.buffered; };
        // before it is heard, another depth would only be noted
        const deep = await comes((s) => s > D.steady.least && heard());
        const { dropped } = player.stats;
        player.tuned('one'); player.tuned('two');
        player.keep(D.short);
        const shallow = await comes((s) => s > 0 && s < 0.4);
        const gaveUp = player.stats.dropped - dropped > 0.3;
        // over a second waits as the source ends, and no stall that is likely takes all but 0.3 s of it
        player.keep(D.steady);
        const full = await comes((s) => s > 1);
        on = false;
        const ends = performance.now();
        for (let i = 0; i < 400 && !over; i++) await wait(20);
        return { used: player.stats.engine, deep, shallow, gaveUp, full, heardOut: over - ends > 300, failed: player.stats.error || '' };
      } finally { on = false; await player?.stop(); Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', own); }
    }, engine);
    for (const engine of ['worklet', 'buffers']) assert.deepEqual(await moves(engine), { used: engine, deep: true, shallow: true, gaveUp: true, full: true, heardOut: true, failed: '' });
  });

  if (MODE === 'sim') await step('a sound that the server ends is over for the page too: it says so, and Listen brings it back', async () => {
    const before = await page.evaluate(() => window.__sdr.src.status().then((x) => x.params));
    const there = () => ({ audio: window.__sdr?.audio, plays: !!window.__sdr?.player, said: document.getElementById('tune-error')?.textContent });
    await own(browser, { viewport: { width: 1280, height: 800 }, errors: consoleErrors, readings, prepare: furnish, there }, async (p) => {
      await p.goto(`${URL}?f=98.000&m=wfm&listen=99.1`);
      await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.params.listen === 99.1e6);
      // one second of sound, and the answer is whole: nothing failed
      await p.route('**/api/audio*', (r) => r.fulfill({ status: 200, contentType: 'audio/L16; rate=48000; channels=2', body: Buffer.alloc(192000) }), { times: 1 });
      await p.click('#btn-play');
      await p.waitForFunction(() => window.__sdr.player);
      const plays = Date.now();
      await p.locator('#tune-error', { hasText: 'The sound ended: the server closed its stream. Press Listen to hear it again.' }).waitFor();
      assert.ok(Date.now() - plays > 700, 'the second that came was heard first');
      assert.deepEqual(await p.evaluate(() => [!!window.__sdr.player, document.getElementById('play-label').textContent, document.getElementById('radio-state').textContent]), [false, 'Listen', 'stopped']);
      await p.click('#btn-play');
      await p.waitForFunction(() => window.__sdr.player && window.__sdr.audioRms > 0.01, null, { timeout: 20000 });
      assert.equal(await p.isVisible('#tune-error'), false);
    }).finally(() => page.evaluate((x) => window.__sdr.src.tune({ freq: x.freq, rate: x.rate, listen: x.listen, mode: x.mode }), before));
  });

  await step('a change of station silences what waits to be played at once, on the page\'s two engines alike, and the new one is heard', async () => {
    const change = (engine) => page.evaluate(async (which) => {
      const own = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'audioWorklet');
      if (which === 'buffers') Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { configurable: true, get: () => undefined });
      const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      let on = true;
      try {
        const player = await window.WaveglassAudio.createPlayer(async (push) => { // 20 ms of a tone every 20 ms
          for (let n = 0, t0 = performance.now(); on; await wait(20)) { // what is due is handed over whole, however late
            for (; t0 + 20 * n <= performance.now(); n++) push(Float32Array.from({ length: 1920 }, (_, i) => 0.5 * Math.sin((i >> 1) * 0.1309)));
          }
        });
        const x = new Float32Array(2048);
        const top = () => { player.analyser.getFloatTimeDomainData(x); return Math.max(...x.map(Math.abs)); };
        const comes = async (is) => { for (let i = 0; i < 200; i++) { if (is(top())) return i * 20; await wait(20); } return null; };
        player.tuned('one'); player.heard('one');
        const first = await comes((v) => v > 0.3);
        for (let i = 0; i < 200 && player.stats.buffered < 0.35; i++) await wait(20); // a stall of the machine is waited out
        const waiting = player.stats.buffered;
        player.tuned('two');
        const quiet = await comes((v) => v < 0.001);
        player.heard('two');
        const second = await comes((v) => v > 0.3);
        const used = player.stats.engine;
        await player.stop();
        return { used, first, waiting, quiet, second };
      } finally { on = false; Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', own); }
    }, engine);
    for (const engine of ['worklet', 'buffers']) {
      const got = await change(engine);
      const said = JSON.stringify(got);
      assert.equal(got.used, engine);
      assert.ok(got.first !== null && got.quiet !== null && got.second !== null, said);
      assert.ok(got.waiting > 0.3 && got.quiet < got.waiting * 1000, `what waited was not played: ${said}`);
    }
    // The silence keeps the length of what waited, so a change leaves no gap: told by the sound's own clock,
    // which a busy machine does not bend.
    const kept = (engine) => page.evaluate(async (which) => {
      const own = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'audioWorklet');
      if (which === 'buffers') Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { configurable: true, get: () => undefined });
      const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      let more;
      try {
        const player = await window.WaveglassAudio.createPlayer(async (push) => {
          for (let i = 0; i < 50; i++) push(new Float32Array(1920).fill(0.5)); // 1 s in hand
          await new Promise((r) => { more = r; });
          push(new Float32Array(1920)); // and 20 ms after the change
          await wait(400);
        });
        while (!more) await wait(5);
        const from = player.ctx.currentTime;
        player.tuned('one');
        player.tuned('two');
        more();
        // the engine tells what it holds each 0.13 s of its own clock, which starts late on a busy machine
        for (let i = 0; i < 1000 && player.ctx.currentTime - from < 0.3; i++) await wait(10);
        const lost = 1.02 - player.stats.buffered - (player.ctx.currentTime - from);
        const { engine: used, underruns } = player.stats;
        await player.stop();
        return { used, underruns, lost };
      } finally { Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', own); }
    }, engine);
    for (const engine of ['worklet', 'buffers']) {
      const got = await kept(engine);
      assert.ok(got.used === engine && got.underruns === 0 && got.lost < 0.3, `the cushion after a change: ${JSON.stringify(got)}`);
    }
  });

  await step('a signal that ended leaves the list after its stay, and one that came back stays twice as long', async () => {
    const left = await page.evaluate(() => {
      let t = 0;
      const air = window.WaveglassStations.create({ now: () => t });
      const see = (on) => { t += 100; return air.signals({ freq: 98e6, rate: 2.4e6, floor: -66, simulated: false, listen: 0, stations: [], peaks: on ? [{ hz: 97.3e6, db: -40 }] : [] }, { step: 100000, occupied: 220000 }).length; };
      const stays = () => { for (let i = 0; i < 40; i++) see(true); const from = t; while (see(false) && t - from < 100000); return t - from; };
      return [stays(), stays(), stays()];
    });
    left.forEach((ms, i) => assert.ok(Math.abs(ms - 15000 * 2 ** i) <= 200, `the stays: ${left}`));
  });

  await step('the tabs of every band are whole, at every width', async () => {
    const was = page.viewportSize();
    await pane(page, 'tune');
    const open = async ([id, label]) => {
      await page.evaluate((b) => document.querySelector(`#bands-list button[data-band="${b}"]`).click(), id);
      await page.waitForFunction((l) => document.getElementById('band-title').textContent === l && window.__sdr.last, label);
    };
    const bands = await page.evaluate(() => JSON.parse(document.getElementById('bands-data').textContent).map((b) => [b.id, b.label]));
    for (const band of bands) {
      await open(band);
      for (const width of [390, 1024, 1280, 1385, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        const [cut, all] = await page.evaluate(() => { const l = document.getElementById('band-tabs'); const r = l.getBoundingClientRect(); return [[...l.children].filter((t) => { const q = t.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1 || q.bottom > r.bottom + 1; }).map((t) => t.textContent), l.children.length]; });
        assert.ok(all > 0);
        assert.deepEqual(cut, [], `${band[0]} at ${width}`);
      }
    }
    await page.setViewportSize(was);
    await open(bands[0]);
  });

  await step('every band has its own view: its panels open from the tabs, by mouse and by arrow keys', async () => {
    const bands = JSON.parse(await page.textContent('#bands-data'));
    for (const b of bands) {
      await pane(page, 'tune');
      await chooseBand(page, b.id);
      await page.waitForFunction((x) => window.__sdr.last.freq === x.mhz * 1e6 && window.__sdr.last.rate === x.rate && document.getElementById('band-title').textContent === x.label, b, { timeout: 15000 });
      assert.deepEqual(await page.$$eval('#band-tabs [role="tab"]', (l) => l.map((t) => t.dataset.panel)), b.panels);
      for (const kind of b.panels) {
        await page.click(`#tab-${kind}`);
        assert.ok(await page.isVisible(`#panel-${kind}`), `${b.id}: ${kind}`);
        await page.waitForFunction((k) => document.getElementById(`panel-${k}`).innerText.trim() || document.querySelector(`#panel-${k} canvas`), kind);
      }
      assert.equal(await page.locator('#band-panels > :not(.hidden)').count(), 1, `${b.id}: one panel at a time`);
      await page.keyboard.press('ArrowRight'); // from the last tab to the first
      assert.equal(await page.getAttribute(`#tab-${b.panels[0]}`, 'aria-selected'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement.id), `tab-${b.panels[0]}`);
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(() => window.__sdr.params.freq), b.mhz * 1e6, 'the arrows of the tabs do not move the dial');
    }
  });

  await step('Found: every look is remembered, what was not looked at is unknown, and an agent asks the same memory', async () => {
    const tune = (args) => page.evaluate((a) => window.WaveglassApp.AGENT.tune(a), args);
    await tune({ freq_mhz: 98, listen_mhz: 0, mode: 'wfm', span_mhz: 8 });
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6 && document.getElementById('band-title').textContent === 'FM broadcast');
    await page.click('#tab-found');
    const rows = page.locator('#panel-found li');
    await page.waitForFunction(() => document.querySelectorAll('#panel-found li').length >= 3 && /[1-9]\d* % of this band looked at/.test(document.getElementById('panel-found').innerText), null, { timeout: 20000 });
    const fog = () => page.$$eval('#panel-found [data-strip] span', (l) => l.filter((x) => /repeating/.test(x.style.background)).length);
    assert.ok(await fog() > 0, 'nobody looked at the whole band yet');
    // why a signal is called what it is
    const first = rows.first();
    const at = Number(/\d+\.\d{3}/.exec(await first.innerText())[0]);
    await first.locator('[data-ask]').click();
    assert.equal(await first.locator('[data-ask]').getAttribute('aria-expanded'), 'true');
    assert.match(await first.innerText(), /Measured\s+\d+ dB over the noise at most, heard in \d+ of \d+ looks[\s\S]*Allocated\s+the band plan has FM broadcast here/);
    await first.locator('[data-ask]').click();
    assert.equal(await first.locator('[data-why]').isVisible(), false);
    // a tap listens, on the raster
    await first.locator('button').first().click();
    await page.waitForFunction((m) => Math.abs(window.__sdr.params.listen - m * 1e6) <= 100000, at);
    // nothing is gone, and the agent is told the same
    await page.click('#panel-found [data-state="gone"]');
    await page.waitForFunction(() => /Nothing found yet/.test(document.getElementById('panel-found').innerText), null, { timeout: 8000 });
    await page.click('#panel-found [data-state="any"]');
    const told = await page.evaluate(() => window.WaveglassApp.AGENT.emissions({ from_mhz: 94, to_mhz: 102, seconds: 1 }));
    assert.ok(told.emissions.length >= 3 && told.emissions.every((e) => e.band === 'FM broadcast' && e.heard <= e.looks), JSON.stringify(told));
    // what the radio left behind stays known, and stands beside what it sees now
    const seen = async () => (await page.evaluate(() => window.WaveglassApp.AGENT.survey({ from_mhz: 87.5, to_mhz: 108, seconds: 0 }))).seen;
    const before = await seen();
    await tune({ freq_mhz: 105, listen_mhz: 0 });
    await page.waitForFunction(() => window.__sdr.last.freq === 105e6);
    await page.waitForTimeout(2500);
    assert.ok(await seen() > before + 0.1, 'two windows are more than one');
    await assert.rejects(page.evaluate(() => window.WaveglassApp.AGENT.explain({})), /mhz must be a number/);
    await page.click('#tab-stations');
  });

  /** The bands whose row grows or loses a letter when every letter takes more room. */
  const growing = (p) => p.evaluate(() => {
    const list = document.getElementById('bands-list');
    list.querySelectorAll('details').forEach((d) => { d.open = true; });
    const rows = [...list.querySelectorAll('button')];
    const was = rows.map((b) => b.offsetHeight);
    Object.assign(list.style, { letterSpacing: '0.15em', fontFamily: 'Verdana, "DejaVu Sans"' }); // the wide fonts of a Mac and of a Linux
    const cut = (b) => [...b.querySelectorAll('span')].some((s) => s.offsetWidth && s.scrollWidth > s.clientWidth + 1 && !s.classList.contains('sr-only'));
    const grew = rows.filter((b, n) => b.offsetHeight !== was[n] || cut(b)).map((b) => `${b.dataset.band}: ${b.offsetHeight}`);
    Object.assign(list.style, { letterSpacing: '', fontFamily: '' });
    return rows.length > 20 && was.every(Boolean) ? grew : [`only ${rows.length} rows to judge`];
  });

  await step('the list of bands says where each lies, what one does there and how many signals are heard', async () => {
    const bands = JSON.parse(await page.textContent('#bands-data'));
    await pane(page, 'tune');
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6);
    await page.waitForFunction(() => /^[1-9]\d*$/.test(document.querySelector('[data-band="fm-broadcast"] [data-heard]').textContent), null, { timeout: 15000 });
    // The hover tip temporarily owns the title of the row under the pointer.
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => !document.querySelector('#bands-list [aria-describedby="tip"]'));
    const read = (p) => p.$$eval('#bands-list button', (l) => (document.querySelectorAll('#bands-list details').forEach((d) => { d.open = true; }), l).map((b) => ({ id: b.dataset.band, text: b.textContent.replace(/\s+/g, ' ').trim(), reach: b.dataset.reach, title: b.title, height: b.offsetHeight,
      cut: [...b.querySelectorAll('span')].some((s) => s.offsetWidth && s.scrollWidth > s.clientWidth + 1 && !s.classList.contains('sr-only')) })));
    await page.waitForFunction(() => document.querySelector('[data-band="fm-broadcast"]').title);
    const rows = await read(page);
    for (const b of bands) assert.ok(rows.some((r) => r.id === b.id), b.id);
    const branches = await page.$$eval('#bands-list > li > details > summary', (l) => l.map((s) => s.children[1].textContent));
    assert.deepEqual(branches, [...branches].sort((x, y) => x.localeCompare(y, 'en')), 'the kinds go by the alphabet');
    assert.ok(branches.length > 5, branches.join());
    const does = [...require('../server/profiles.json').registry.profiles.map((p) => p.short), 'data', 'view'];
    for (const r of rows) {
      assert.ok(does.some((d) => /\d $/.test(r.text.slice(0, -d.length)) && r.text.endsWith(d)), JSON.stringify(r));
      assert.match(r.title, /^[\d.–]+ MHz\. ./, r.id);
      // the medium waves begin under the radio's first megahertz
      assert.deepEqual([r.reach, r.cut], [parseFloat(r.title) < 1 ? 'part' : 'all', false], JSON.stringify(r));
    }
    // another system's font is wider, the one on the CI's Linux too: a name takes a second line before it loses a letter
    assert.deepEqual(await growing(page), [], 'and no row grows, so nothing under it moves');
    assert.ok(await page.isHidden('[data-band="airband"] [data-heard]'), 'of a band out of view nothing is said');
    await chooseBand(page, 'airband');
    await page.waitForFunction(() => window.__sdr.last.freq === 125e6 && document.querySelector('[data-band="fm-broadcast"] [data-heard]').hidden);
    const phone = await page.context().browser().newPage({ viewport: { width: 390, height: 844 } });
    try {
      await phone.goto(URL);
      await phone.waitForFunction(() => window.__sdr && window.__sdr.last);
      await pane(phone, 'tune');
      for (const r of await read(phone)) assert.ok(r.height >= 44 && !r.cut, `${r.id}: ${JSON.stringify(r)}`);
    } finally { await phone.close(); }
  });

  await step('the frequency plan says what the tuned frequency is for, and opens any band it names', async () => {
    await pane(page, 'tune');
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 124, listen_mhz: 124.45, mode: 'am' }));
    await page.waitForFunction(() => document.getElementById('plan-at').textContent === '124.450 MHz' && /Aeronautical mobile/.test(document.getElementById('plan-here').textContent));
    assert.match(await page.getAttribute('#plan-here > a', 'href'), /^https:\/\/spektrum\.ctu\.gov\.cz\/en\//);
    await arrives(page, page.locator('#plan-here > a'));
    // a channel the regulator numbers is named, and is a channel of the view
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 226, listen_mhz: 227.36, mode: 'nfm' }));
    await page.waitForFunction(() => /T-DAB\+ 12C/.test(document.getElementById('plan-here').textContent));
    const id = 'cz-157-174000000-230000000';
    await chooseBand(page, id);
    await page.waitForFunction((i) => document.getElementById('band-title').textContent === 'T-DAB+' && document.querySelector(`[data-band="${i}"]`).getAttribute('aria-pressed') === 'true', id, { timeout: 15000 });
    assert.ok(await page.evaluate(() => window.__sdr.params.freq > 174e6 && window.__sdr.params.freq < 230e6));
    await page.click('#tab-channels');
    await page.waitForFunction(() => /8C[\s\S]*9B/.test(document.getElementById('panel-channels').textContent), null, { timeout: 15000 });
    // the view made from the plan is a script like any other: changed, it holds; put back, it is the plan's
    await page.click('#btn-band-edit');
    const script = await page.inputValue('#band-script');
    assert.match(script, /label: "T-DAB\+"[\s\S]*width: 1536000/);
    await page.fill('#band-script', script.replace('label: "T-DAB+"', 'label: "My DAB"'));
    await page.click('#band-apply');
    await page.waitForFunction(() => document.getElementById('band-title').textContent === 'My DAB', null, { timeout: 15000 });
    await page.click('#band-reset');
    await page.waitForFunction(() => document.getElementById('band-title').textContent === 'T-DAB+', null, { timeout: 15000 });
    await page.click('#band-close');
    // the branch of the band on the dial is open; closed by hand it stays closed while the dial stays
    await pane(page, 'tune');
    const branch = page.locator('details[data-branch="broadcast"]');
    assert.equal(await branch.evaluate((d) => d.open), true);
    await branch.locator('> summary').click();
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 203 }));
    await page.waitForFunction(() => window.__sdr.last.freq === 203e6);
    assert.equal(await branch.evaluate((d) => d.open), false);
  });

  await step('a band is found by its name or its frequency, and the tree remembers what a hand opened', async () => {
    await pane(page, 'tune');
    const shown = () => page.$$eval('#bands-list button[data-band]', (l) => l.filter((b) => b.offsetParent).map((b) => b.dataset.band));
    const open = () => page.$$eval('#bands-list details[open]', (l) => l.map((d) => d.dataset.branch));
    const professional = page.locator('details[data-branch="professional"]');
    if (!(await open()).includes('professional')) await professional.locator('> summary').click();
    const before = await open();
    assert.ok(before.includes('professional'));
    await page.fill('#bands-find', 'handheld 446.1');
    assert.deepEqual(await shown(), ['pmr446']);
    assert.match(await page.textContent('#bands-found'), /^1 of \d+ bands$/);
    await page.fill('#bands-find', 'nothing like it');
    assert.deepEqual([await shown(), (await page.textContent('#bands-found')).slice(0, 4)], [[], '0 of']);
    await page.press('#bands-find', 'Enter');
    await page.press('#bands-find', 'Escape');
    assert.deepEqual([await page.inputValue('#bands-find'), await page.textContent('#bands-found'), await open()], ['', '', before], 'the tree is as it was');
    await page.press('#bands-find', 'Escape');
    await page.fill('#bands-find', '1090');
    await page.press('#bands-find', 'Enter');
    await page.waitForFunction(() => window.__sdr.last.freq === 1090e6 || window.__sdr.params.freq > 900e6);
    await page.press('#bands-find', 'Escape');
    // a closed branch says how many signals are heard under it, once the radio looks there
    await chooseBand(page, 'fm-broadcast');
    const broadcast = page.locator('details[data-branch="broadcast"]');
    await broadcast.locator('> summary').click();
    if (simulated) await page.waitForFunction(() => /^[1-9]\d*$/.test(document.querySelector('[data-heard-in="broadcast"]').textContent), null, { timeout: 15000 });
    assert.match(await broadcast.locator('> summary [title^="Bands: "]').getAttribute('title'), /^Bands: \d+, between 0\.5265 and 694 MHz$/);
    // a browser says that a branch was opened or closed a moment after the click
    const kept = (branch, open) => page.waitForFunction(([b, o]) => JSON.parse(localStorage.getItem('waveglass.state')).data.branches[b] === o, [branch, open]);
    await kept('broadcast', false);
    await professional.locator('> summary').click(); // closed by a hand, then opened by it
    await kept('professional', false);
    await professional.locator('> summary').click();
    await kept('professional', true);
    await page.reload();
    await page.waitForFunction(() => window.__sdr && window.__sdr.last);
    await pane(page, 'tune');
    assert.ok((await open()).includes('professional'), 'over a reload too');
    await professional.locator('> summary').click();
  });

  await step('CB opens on channel 1 with its eighty channels, in the order of their numbers', async () => {
    await pane(page, 'tune');
    await chooseBand(page, 'cb-radio');
    await page.waitForFunction(() => document.getElementById('band-title').textContent === 'CB radio' && window.__sdr.params.mode === 'waveglass.profile.analog.fm.citizens-band');
    assert.equal(await page.evaluate(() => window.__sdr.params.listen), 26965000);
    assert.match(await page.textContent('#panel-channels'), /Calling[\s\S]*Emergencies[\s\S]*Traffic news/);
  });

  if (MODE === 'sim') await step('a radio older than the receiver of CB hears CB with its narrowband FM, as narrow and in the same steps, and says so', async () => {
    const older = async (route) => {
      const res = await route.fetch();
      const said = await res.json();
      said.limits.profiles = said.limits.profiles.filter((p) => !/citizens-band$/.test(p.id));
      await route.fulfill({ response: res, json: said });
    };
    // kept on a radio that has it: a recall brings what stands in for it here, as narrow
    const cb = '#memories-list button[data-recall="26965000"]';
    await page.goto(`${URL}?f=26.985&listen=26.965`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.params && /citizens-band$/.test(window.__sdr.params.mode));
    try {
      await page.click('#btn-remember');
      await page.waitForSelector(cb, { state: 'attached' });
      await page.route('**/api/status', older);
      await page.goto(`${URL}?f=26.985&listen=26.965`);
      await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.__sdr.params.listen === 26965000 && window.__sdr.params.mode === 'nfm');
      assert.deepEqual(await page.evaluate(() => [window.__sdr.params.width, window.__sdr.step]), [8000, 10000]);
      await page.waitForFunction(() => /This radio has no receiver CB FM: it goes on with NFM/.test(document.body.innerText));
      // the dial goes there from another band: the same, and an agent that leaves the receiver to the band gets it too
      for (const back of [{ freq_mhz: 26.985, listen_mhz: 26.965 }, { freq_mhz: 26.985, listen_mhz: 26.965, mode: 'auto' }]) {
        await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 98, mode: 'auto' }));
        await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
        await page.evaluate((x) => window.WaveglassApp.AGENT.tune(x), back);
        assert.deepEqual(await page.evaluate(() => [window.__sdr.params.mode, window.__sdr.params.width]), ['nfm', 8000], JSON.stringify(back));
      }
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 98, mode: 'auto' }));
      await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
      await pane(page, 'memories');
      await page.click(cb);
      await page.waitForFunction(() => window.__sdr.params.mode === 'nfm' && window.__sdr.params.listen === 26965000);
      assert.deepEqual(await page.evaluate(() => [window.__sdr.params.width, window.__sdr.step, window.__sdr.hand]), [8000, 10000, false]);
      await page.click('#memories-list [data-forget="26965000"]');
      await page.waitForSelector(cb, { state: 'detached' });
    } finally {
      await page.unroute('**/api/status', older);
      await forget(page, 26965000);
    }
    await page.goto(`${URL}?f=26.985&listen=26.965`);
    await page.waitForFunction(() => window.__sdr && window.__sdr.params && window.__sdr.params.mode === 'waveglass.profile.analog.fm.citizens-band');
  });

  await step('the receiver of CB comes with the dial and brings its own deviation; one picked by hand keeps the reader\'s', async () => {
    const heard = () => page.evaluate(() => { const { mode, width, parameters } = window.__sdr.params; return [mode.split('.').pop(), width, (parameters || {}).deviation]; });
    const go = (mhz, more) => page.evaluate((x) => window.WaveglassApp.AGENT.tune(x), { freq_mhz: mhz + 0.02, listen_mhz: mhz, ...more });
    await go(446.05625, { mode: 'auto' });
    assert.deepEqual(await heard(), ['nfm', 12000, 5000]);
    await go(26.965);
    assert.deepEqual(await heard(), ['citizens-band', 8000, 2500]);
    await go(446.05625);
    assert.deepEqual(await heard(), ['nfm', 12000, 5000], 'and it goes with the band');
    await go(446.05625, { mode: 'nfm', width_khz: 14 });
    await go(26.965);
    assert.deepEqual([await heard(), await page.evaluate(() => window.__sdr.hand)], [['nfm', 14000, 5000], true], 'picked by hand');
    await page.click('#btn-auto-receiver');
    await page.waitForFunction(() => /citizens-band$/.test(window.__sdr.params.mode));
    assert.deepEqual(await heard(), ['citizens-band', 8000, 2500]);
  });

  await step('the way from the frequency to the view is drawn, each step says why and does its one thing', async () => {
    const chip = (k) => page.locator(`[data-step="${k}"]`);
    const reads = (k, text) => page.waitForFunction(([key, t]) => document.querySelector(`[data-step="${key}"]`).lastElementChild.textContent === t, [k, text], { timeout: 15000 });
    const says = async (k, re) => { await chip(k).hover(); assert.match(await page.textContent('#band-about'), re); await page.mouse.move(0, 0); };
    const tune = (o) => page.evaluate((x) => window.WaveglassApp.AGENT.tune(x), o);
    await tune({ freq_mhz: 125, listen_mhz: 121.5, mode: 'nfm' });
    await reads('module', 'Airband');
    await reads('frequency', '121.500 · Emergency');
    await says('module', /channel Emergency/);
    await reads('receiver', 'NFM → AM');
    await chip('receiver').click();
    await page.waitForFunction(() => window.__sdr.params.mode === 'am');
    await reads('receiver', 'AM');
    await reads('decoder', 'not needed');
    const before = await chip('view').textContent();
    await chip('view').click();
    await page.waitForFunction((was) => document.querySelector('[data-step="view"]').textContent !== was, before);
    await chip('module').click();
    assert.equal(await page.textContent('#band-file'), 'bands/airband.rhai');
    await page.click('#band-close');
    await chip('frequency').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'goto');
    await page.keyboard.press('Escape');
    // all five are in sight, none cut off or pushed out of the column
    assert.deepEqual(await page.$$eval('[data-step]', (all) => { const box = document.getElementById('band-path').getBoundingClientRect(); return all.filter((b) => b.getBoundingClientRect().right > box.right + 1 || [...b.querySelectorAll('[data-title], [data-value]')].some((x) => x.scrollWidth > x.clientWidth + 1)).map((b) => b.textContent); }), []);
    await tune({ freq_mhz: 1092, listen_mhz: 1090 });
    await reads('decoder', 'Mode S');
    await chip('view').click();
    await chip('decoder').click();
    assert.equal(await page.getAttribute('#tab-devices', 'aria-selected'), 'true');
    await tune({ freq_mhz: 300, listen_mhz: 0 });
    await reads('module', 'general');
    await pane(page, 'tune');
    await chooseBand(page, 'airband');
    await reads('module', 'Airband');
    await says('module', /You opened/);
  });

  await step('a link needs only a frequency or a module: the module says the rest, and what the link says wins', async () => {
    const origin = await page.evaluate(() => location.href);
    const visit = async (query, title) => {
      const u = new (require('node:url').URL)(origin); // URL is this run's address here
      const keep = ['demo', 'lang'].filter((k) => u.searchParams.has(k)).map((k) => `&${k}=${u.searchParams.get(k)}`).join('');
      await page.goto(`${u.origin}${u.pathname}?${query}${keep}`);
      await page.waitForFunction((t) => window.__sdr && window.__sdr.last && document.getElementById('band-title').textContent === t, title, { timeout: 30000 });
      return page.evaluate(() => ({ ...window.__sdr.params, step: Number(new URLSearchParams(location.search).get('step')), module: new URLSearchParams(location.search).get('module') }));
    };
    const plain = await visit('f=125&listen=121.5', 'Airband');
    assert.deepEqual([plain.mode, plain.listen, plain.step, plain.module], ['am', 121.5e6, 25000, null]);
    assert.equal((await visit('f=125&listen=121.5&m=nfm', 'Airband')).mode, 'nfm');
    // the step goes with the receiver: the band's own for its receiver, NFM's for NFM
    assert.deepEqual([(await visit('f=98&m=nfm', 'FM broadcast')).step, (await visit('f=98&m=wfm', 'FM broadcast')).step], [12500, 100000]);
    // a receiver this radio lacks: it goes on with its own, and so does the step
    const lacking = await visit('f=98&m=nobody', 'FM broadcast');
    assert.deepEqual([lacking.mode, lacking.step], ['wfm', 100000]);
    assert.equal(await page.getAttribute('#btn-auto-receiver', 'aria-pressed'), 'true', 'nobody picked what the radio lacks');
    const named = await visit('module=ads-b', 'ADS-B');
    assert.deepEqual([named.freq, named.listen, named.rate, named.module], [1092e6, 1090e6, 8e6, 'ads-b']);
    // the name holds wherever the dial goes, until the frequency is let choose again
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 125, listen_mhz: 121.6, mode: 'am' }));
    await page.waitForFunction(() => window.__sdr.last.freq === 125e6 && document.querySelector('[data-step="module"]').lastElementChild.textContent === 'ADS-B');
    await page.hover('[data-step="module"]');
    assert.match(await page.textContent('#band-about'), /The address names/);
    assert.equal(await page.textContent('#band-title'), 'ADS-B');
    await page.click('[data-step="module"]');
    await page.waitForFunction(() => document.getElementById('band-title').textContent === 'Airband' && !/module=/.test(location.search));
    await visit('module=nobody&f=125&listen=121.5', 'Airband');
    assert.match(await page.textContent('#tune-error'), /no module nobody/);
    // a link that tunes nothing says it once: the next tune, of something else, takes it away
    for (const [query, told] of [['module=nobody', /no module nobody/], ['m=nobody', /no receiver nobody: it goes on with/]]) {
      // a shared radio stands where it was left, the page's own starts at its beginning
      const { mode } = await visit(query, MODE === 'demo' ? 'FM broadcast' : 'Airband');
      assert.ok(await page.isVisible('#tune-error'), query);
      assert.match(await page.textContent('#tune-error'), told);
      for (const listen_mhz of [121.5, 121.6]) await page.evaluate((t) => window.WaveglassApp.AGENT.tune(t), { freq_mhz: 125, listen_mhz, mode });
      assert.ok(await page.isHidden('#tune-error'), `${query}: ${await page.textContent('#tune-error')}`);
    }
    await visit('module=cz-52-5725000000-5875000000&f=98', 'ISM');
    await page.goto(origin);
    await page.waitForFunction(() => window.__sdr && window.__sdr.last);
  });

  await afresh('with the choice of a receiver');
  await step('the receiver follows the dial until one is picked by hand, and what cannot be heard plays no noise', async () => {
    const origin = await page.evaluate(() => location.href);
    const keep = ['demo', 'lang'].filter((k) => new URLSearchParams(new (require('node:url').URL)(origin).search).has(k)).map((k) => `&${k}=${new (require('node:url').URL)(origin).searchParams.get(k)}`).join('');
    const base = origin.split('?')[0];
    const now = () => page.evaluate(() => ({ mode: window.__sdr.params.mode, auto: document.getElementById('btn-auto-receiver').getAttribute('aria-pressed'), hand: new URLSearchParams(location.search).get('hand') }));
    const goto = async (mhz) => { await page.fill('#goto', String(mhz)); await page.press('#goto', 'Enter'); await page.waitForFunction((hz) => window.__sdr.params.listen === hz, Math.round(mhz * 1e6)); };
    const LOOKS = 'waveglass.profile.analysis.spectrum';
    // the links as the page wrote them on 2026-12-27
    for (const [query, mode] of [['f=445.910&sr=2&fft=4096&m=wfm&de=50&hb=1&st=1&step=6250&bw=220&listen=445.1', 'nfm'], ['f=202.000&sr=8&fft=4096&m=wfm&de=50&hb=1&st=1&step=100000&bw=220&listen=204.6', LOOKS]]) {
      await page.goto(`${base}?${query}${keep}`);
      await page.waitForFunction(() => window.__sdr && window.__sdr.last);
      assert.deepEqual(await now(), { mode, auto: 'true', hand: null }, query);
    }
    await pane(page, 'tune');
    assert.ok(await page.isVisible('#btn-hear'), 'the band says that it is data, and offers to listen anyway');
    // what is used there stands first in the menu, and in the frequency plan with a link to its page
    const usedHere = () => page.$$eval('#in-profile [data-used]', (l) => l.map((o) => [o.dataset.used, !o.disabled]));
    assert.deepEqual(await usedHere(), [['ofdm', false], ['pi4-dqpsk', false]]);
    await followEntityLink(page.locator('#plan-here a[href*="/modulations/ofdm/"]').first(), 'modulation:ofdm');
    assert.match(await page.$eval('#in-step', (s) => s.selectedOptions[0].textContent), /1\.712 MHz/, 'a step the menu lacks is added to it');
    await goto(121.5);
    assert.equal((await now()).mode, 'am');
    // the receiver the page took by itself brings its own squelch: the voice's noise decides, not this page's level
    await goto(446.05625);
    const { default: shuts } = await page.evaluate(() => window.WaveglassApp.AGENT.receiver_profile({ profile: 'nfm' }).parameters.squelch);
    assert.deepEqual([(await now()).mode, await page.textContent('#squelch-rule'), Number(await page.inputValue('#in-squelch')), /[?&]sq=/.test(page.url())], ['nfm', 'by noise', shuts, false]);
    await goto(121.5);
    assert.ok((await usedHere()).some(([id, on]) => id === 'am-dsb' && on));
    await page.click('#mode-group [data-mode="nfm"]');
    await page.waitForFunction(() => window.__sdr.params.mode === 'nfm' && /hand=1/.test(location.search));
    await goto(99.1);
    assert.deepEqual(await now(), { mode: 'nfm', auto: 'false', hand: '1' }, 'picked by hand it stays');
    // the menu has every modulation of algoglyph; only what this radio receives can be chosen
    const all = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'modulations.json'), 'utf8')).modulations;
    const offered = await page.$$eval('#in-profile [data-modulation]', (list) => list.map((o) => ({ id: o.dataset.modulation, state: o.dataset.state, on: !o.disabled })));
    assert.deepEqual(offered.map((o) => o.id), all.map((m) => m.id));
    assert.ok(offered.every((o) => !o.on || o.state === 'here') && ['am', 'nfm', 'wfm'].every((id) => offered.find((o) => o.id === id).on));
    await page.selectOption('#in-profile', { value: await page.$eval('#in-profile [data-modulation="am"]', (o) => o.value) });
    await page.waitForFunction(() => window.__sdr.params.mode === 'am');
    await page.click('#btn-auto-receiver');
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
    assert.deepEqual(await now(), { mode: 'wfm', auto: 'true', hand: null });
    // "more…" is no receiver, so choosing it picks nothing
    await page.$eval('#in-profile', (s) => { s.value = ''; s.dispatchEvent(new Event('change')); });
    assert.deepEqual(await now(), { mode: 'wfm', auto: 'true', hand: null });
    // a memory kept with another receiver than the band's own comes back with it, as picked
    const kept = await page.evaluate(() => localStorage.getItem('waveglass.memories'));
    await goto(103.7); // where no step before this one kept a station
    await allControls(page); // all controls
    await page.click('#mode-group [data-mode="nfm"]');
    await page.waitForFunction(() => window.__sdr.params.mode === 'nfm' && /hand=1/.test(location.search));
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('s');
    await pane(page, 'memories');
    const memory = '#memories-list button[data-recall="103700000"]';
    await page.waitForSelector(memory);
    await page.click('#btn-auto-receiver');
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
    // a memory the radio refuses picks nothing: the receiver goes on following the dial
    await page.evaluate(() => { // one tune only, so a step that fails here spoils none after it
      const { src } = window.__sdr;
      const real = src.tune;
      src.tune = () => { src.tune = real; return Promise.reject(new Error('refused by the test')); };
    });
    await page.click(memory);
    await page.waitForFunction(() => /refused by the test/.test(document.getElementById('tune-error').textContent));
    await page.waitForFunction(() => !window.__sdr.hand);
    assert.deepEqual(await now(), { mode: 'wfm', auto: 'true', hand: null }, 'a refused memory');
    await goto(121.5);
    assert.deepEqual(await now(), { mode: 'am', auto: 'true', hand: null }, 'after a refused memory');
    await page.click(memory);
    await page.waitForFunction(() => window.__sdr.params.mode === 'nfm');
    assert.deepEqual(await now(), { mode: 'nfm', auto: 'false', hand: '1' });
    if (MODE === 'demo') { // the simulated radio of a page opened without an address goes on where it was, the choice with it
      await page.goto(`${base}${keep ? '?' + keep.slice(1) : ''}`);
      await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.params.listen === 103700000);
      assert.deepEqual(await now(), { mode: 'nfm', auto: 'false', hand: '1' }, 'opened again');
    }
    await page.click('#btn-play');
    await page.waitForFunction(() => !!window.__sdr.player);
    assert.equal((await now()).mode, 'nfm', 'playing keeps it');
    await page.click('#btn-play');
    await page.evaluate((k) => (k === null ? localStorage.removeItem('waveglass.memories') : localStorage.setItem('waveglass.memories', k)), kept);
    await page.click('#btn-auto-receiver');
    await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
    // the form moves the centre alone: the station left behind does not choose the receiver
    await pane(page, 'radio');
    await page.fill('#in-freq', '121.5');
    await page.press('#in-freq', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.freq === 121500000);
    assert.equal((await now()).mode, 'am');
    await goto(99.1);
    assert.deepEqual(await now(), { mode: 'wfm', auto: 'true', hand: null });
    await page.click('#btn-play');
    await page.waitForFunction(() => document.getElementById('btn-play').getAttribute('aria-pressed') === 'true' || /playing|hraje/i.test(document.getElementById('radio-state').textContent));
    await goto(204.6);
    await page.waitForFunction(() => !/playing/i.test(document.getElementById('radio-state').textContent));
    assert.equal((await now()).mode, LOOKS);
    await page.goto(origin);
    await page.waitForFunction(() => window.__sdr && window.__sdr.last);
  });

  await step('the frequency plan names the signals of the knowledge base that are on the air there, and each opens its page', async () => {
    await pane(page, 'tune');
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 161.5, listen_mhz: 161.975, mode: 'nfm' }));
    await page.waitForFunction(() => document.getElementById('plan-at').textContent === '161.975 MHz' && /Learn about/.test(document.getElementById('plan-here').textContent));
    const links = (await page.$$eval('#plan-here dd a', (a) => a.map((x) => x.href))).filter((h) => /\/signals\//.test(h));
    assert.match(links[0], /\/signals\/ais\/$/, `the narrowest first: ${links}`);
    assert.ok(links.length <= 4);
    await followEntityLink(page.locator('#plan-here dd a[href*="/signals/ais/"]').first(), 'signal:ais');
  });

  await step('a band is its whole width: at 105 MHz the view is broadcast FM, with its stations', async () => {
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 105, listen_mhz: 0, mode: 'wfm' }));
    await page.waitForFunction(() => window.__sdr.last.freq === 105e6 && document.getElementById('band-title').textContent === 'FM broadcast');
    assert.ok(await page.isVisible('#panel-stations'));
    assert.equal(await page.getAttribute('#bands-list button[data-band="fm-broadcast"]', 'aria-pressed'), 'true');
  });

  await step('the meter reads no signal at the centre when only the radio itself is there', async () => {
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 0, mode: 'wfm' }));
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6 && window.__sdr.last.db[window.__sdr.last.bins / 2] - window.__sdr.last.floor > 20);
    await page.waitForFunction(() => Number(document.getElementById('smeter').getAttribute('aria-valuenow')) < 15, null, { timeout: 5000 });
  });

  await step('the page holds its places while it loads, tuned to a station, on a phone and a wide screen', async () => {
    // the third on a slow line, where the page is drawn while it still comes
    for (const [width, height, slow] of [[390, 844], [1280, 900], [390, 844, 400 * 1024]]) {
      const p = await page.context().browser().newPage({ viewport: { width, height } });
      if (slow) {
        const line = await p.context().newCDPSession(p);
        await line.send('Network.enable');
        await line.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: slow, uploadThroughput: slow });
      }
      await p.addInitScript(() => {
        window.__moved = [];
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__moved.push(e.value); }).observe({ type: 'layout-shift', buffered: true });
      });
      await p.goto(`${URL}?f=100.000&sr=8&m=wfm&listen=99.1`);
      await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 15, null, { timeout: 40000 });
      const moved = await p.evaluate(() => window.__moved);
      const sum = moved.reduce((a, b) => a + b, 0);
      assert.ok(sum < 0.03, `${width}${slow ? ' on a slow line' : ''}: the layout moved by ${sum.toFixed(3)} while loading: ${moved.map((x) => x.toFixed(3))}`);
      await p.close();
    }
  });

  await step('Find the gain climbs until the strongest signal has just room enough, and says why it stopped', async () => {
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6);
    const was = await page.evaluate(() => ({ ...window.__sdr.params }));
    await pane(page, 'radio');
    const says = async (re) => {
      await page.waitForFunction(() => !document.getElementById('btn-auto-gain').disabled, null, { timeout: 90000 });
      assert.match(await page.textContent('#auto-gain-state'), re);
    };
    try {
      await page.click('#btn-auto-gain');
      // full of strong stations; beside a server they lift the floor of the band at last
      await says(MODE === 'demo' ? /^LNA \d+ · VGA \d+ dB: any more and the strongest signal would fill the converter\.$/
        : /^LNA \d+ · VGA \d+ dB: (any more and the strongest signal|from here on the noise off the antenna) .*\.$/);
      const now = await page.evaluate(() => ({ ...window.__sdr.params }));
      assert.ok(now.lna + now.vga > was.lna + was.vga, `${now.lna} + ${now.vga} dB`);
      assert.equal(await page.inputValue('#in-lna'), String(now.lna), 'the sliders follow');
      if (MODE === 'demo') { // a band with no station: the noise off the antenna is what ends the climb, higher up
        await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 300 }));
        await page.click('#btn-auto-gain');
        await says(/^LNA \d+ · VGA \d+ dB: from here on the noise off the antenna is stronger than the radio's own\.$/);
        assert.ok(await page.evaluate((n) => window.__sdr.params.lna + window.__sdr.params.vga > n.lna + n.vga, now));
        await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98 }));
      }
      // a radio that refuses says so, and the button is there again
      await page.evaluate(() => { const s = window.__sdr.src; const t = s.tune; s.tune = async () => { s.tune = t; throw new Error('no such gain'); }; });
      await page.click('#btn-auto-gain');
      await says(/^Not found: .*no such gain/);
      // and one that sends nothing of that gain
      await page.evaluate(() => { const s = window.__sdr.src; const t = s.tune; s.tune = async () => { s.tune = t; return window.__sdr.params; }; });
      await page.click('#btn-auto-gain');
      await says(/^Not found: the radio sent no frame of that gain\.$/);
      assert.equal(await page.isEnabled('#btn-auto-gain'), true);
    } finally { // the steps after this one hear the band as it was
      await page.evaluate((p) => window.WaveglassApp.AGENT.tune({ lna: p.lna, vga: p.vga }), was);
    }
    await pane(page, 'tune');
  });

  await step('the 433 MHz view names the devices it knows, each with its page; another band names none', async () => {
    await pane(page, 'tune');
    await chooseBand(page, '433-mhz-ism');
    await page.waitForFunction(() => document.querySelectorAll('#band-devices a').length > 0);
    const links = await page.$$eval('#band-devices a', (a) => a.map((x) => [x.dataset.entity, x.href]));
    const known = await page.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols.filter((p) => p.radio.mhz > 433 && p.radio.mhz < 435).map((p) => `protocol:${p.id}`));
    assert.deepEqual(links.map((l) => l[0]).sort(), known.sort());
    for (const [key, href] of links) assert.ok(href.endsWith(`/protocols/${key.split(':')[1]}/`), href);
    assert.match(await page.textContent('#band-devices > span'), new RegExp(`, ${known.length}:$`));
    // however many there are, the panel under them is seen
    const before = page.viewportSize();
    for (const [size, most] of [[{ width: 390, height: 844 }, 112], [{ width: 1280, height: 800 }, 56], [{ width: 1512, height: 844 }, 56]]) {
      await page.setViewportSize(size);
      const box = await page.evaluate(() => ['band-devices', 'band-panels'].map((id) => document.getElementById(id).getBoundingClientRect().height));
      assert.ok(box[0] > 0 && box[0] <= most + 1, `${size.width}: the list is ${box[0]} px high`);
      assert.ok(box[1] >= 40, `${size.width}: the panel is ${box[1]} px high`);
    }
    await page.setViewportSize(before);
    await arrives(page, page.locator('#band-devices a').first());
    await chooseBand(page, 'pmr446');
    await page.waitForFunction(() => document.getElementById('band-devices').classList.contains('hidden'));
  });

  await step('a control says what it does: on a hover, and when the keyboard comes to it, in one tip of the page', async () => {
    const tip = page.locator('#tip');
    const open = () => tip.evaluate((el) => el.matches(':popover-open'));
    const button = page.locator('#btn-max');
    const words = await button.getAttribute('title');
    await button.scrollIntoViewIfNeeded();
    await button.hover();
    await page.waitForFunction(() => document.getElementById('tip').matches(':popover-open'));
    assert.equal(await tip.textContent(), words);
    assert.deepEqual(await button.evaluate((el) => [el.getAttribute('title'), el.getAttribute('aria-describedby')]), [null, 'tip'], 'no second tooltip of the browser');
    const [at, box] = [await tip.boundingBox(), await button.boundingBox()];
    assert.ok(at.y >= box.y + box.height || at.y + at.height <= box.y, 'the tip hides nothing of its control');
    await tip.hover(); // it stays under the pointer, so it can be read
    await page.waitForTimeout(400);
    assert.ok(await open());
    await page.keyboard.press('Escape');
    assert.ok(!await open());
    assert.deepEqual(await button.evaluate((el) => [el.getAttribute('title'), el.getAttribute('aria-describedby')]), [words, null], 'the control has its words back');
    // the keyboard: the next control in the tab order, at once
    await page.focus('#btn-pause');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.getElementById('tip').matches(':popover-open'));
    assert.equal(await tip.textContent(), words);
    // the browser may report the pointer between the focus and the tip: the tip opens all the same
    await page.keyboard.press('Shift+Tab');
    await page.evaluate(() => document.addEventListener('focusin', () => queueMicrotask(() => document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))), { once: true }));
    await page.keyboard.press('Tab');
    await page.waitForFunction((w) => { const t = document.getElementById('tip'); return t.matches(':popover-open') && t.textContent === w; }, words, { timeout: 3000, polling: 10 });
    await page.evaluate(() => { document.getElementById('btn-max').title = 'new words'; });
    await page.keyboard.press('Shift+Tab');
    assert.equal(await button.getAttribute('title'), 'new words', 'what a script said meanwhile stands');
    await button.evaluate((el, w) => { el.title = w; }, words);
    // one that has a description of its own keeps it; one at the foot of the window gets its tip above
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p id="own-words">own</p><button id="low" data-of-the-test title="low" aria-describedby="own-words" style="position:fixed;bottom:0;right:0">x</button>'));
    await page.hover('#low');
    await page.waitForFunction(() => document.getElementById('tip').textContent === 'low');
    assert.equal(await page.getAttribute('#low', 'aria-describedby'), 'own-words tip');
    const [t, low] = [await tip.boundingBox(), await page.locator('#low').boundingBox()];
    assert.ok(t.y + t.height <= low.y && t.x + t.width <= page.viewportSize().width, 'inside the window');
    await page.mouse.move(400, 300);
    await page.waitForFunction(() => document.getElementById('low').title === 'low'); // what is under the pointer now may say its own
    assert.equal(await page.getAttribute('#low', 'aria-describedby'), 'own-words');
    await page.evaluate(() => { document.getElementById('low').remove(); document.getElementById('own-words').remove(); });
    // a title is what a control does, never the only name it has
    const nameless = await page.$$eval('button[title], a[title]', (l) => l.filter((el) => !el.getAttribute('aria-label') && !el.textContent.trim()).map((el) => el.id || el.outerHTML.slice(0, 80)));
    assert.deepEqual(nameless, []);
  });

  /** No value of a device's card is cut by its card, at any width. */
  const cardsWhole = async () => {
    const was = page.viewportSize();
    try {
      for (const width of [390, 430, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        // of the devices heard: the answer of a file that was read stands in the same panel, and is no device of the air
        const [cut, all] = await page.$$eval('#panel-devices li dd', (l) => [l.filter((d) => {
          const r = document.createRange(); r.selectNodeContents(d);
          const [text, cell, card] = [r.getBoundingClientRect(), d.parentElement.getBoundingClientRect(), d.closest('li').getBoundingClientRect()];
          return text.right > cell.right + 1 || text.right > card.right;
        }).map((d) => d.textContent), l.length]);
        assert.ok(all > 0);
        assert.deepEqual(cut, [], `cut at ${width}`);
      }
    } finally { await page.setViewportSize(was); }
  };
  if (simulated) await step('the Devices tab lists what the simulated devices said, and never their own number', async () => {
    await pane(page, 'tune');
    await chooseBand(page, '433-mhz-ism');
    await page.click('#tab-devices');
    await page.waitForFunction(() => document.querySelectorAll('#panel-devices li').length === 2, null, { timeout: 30000 });
    const records = await page.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols);
    const rows = await page.$$eval('#panel-devices li', (l) => l.map((li) => ({ text: li.innerText, href: li.querySelector('a').href, parts: [...li.querySelectorAll('[data-show]')].map((x) => x.dataset.show), values: Object.fromEntries([...li.querySelectorAll('dd[data-kind]')].map((d) => [d.dataset.kind, d.textContent])) })));
    const thermometer = rows.find((x) => x.href.endsWith('/protocols/nexus-th/'));
    assert.deepEqual(thermometer.values, { channel: '2', temperature: '-1.2 °C', humidity: '63 %', battery_ok: 'good' });
    assert.deepEqual(rows.find((x) => x.href.endsWith('/protocols/ev1527/')).values, { button: '8' });
    await cardsWhole();
    assert.deepEqual([thermometer.parts, rows.find((x) => x.href.endsWith('/protocols/ev1527/')).parts], [['gauge', 'gauge', 'trend', 'lamp'], ['value']], 'each is drawn by the panel of its kind');
    await page.waitForFunction(() => (document.querySelector('#panel-devices [data-line]').getAttribute('points') || '').includes(' '), null, { timeout: 30000 });
    const told = await page.evaluate(() => window.WaveglassApp.AGENT.devices());
    assert.equal(told.devices.length, 2);
    // a number is looked for whole and not among the times: 4660 stands in the second 1798274660 by chance
    const numbers = (x) => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => (['at', 'first', 'last'].includes(k) ? [] : numbers(v))) : []);
    assert.ok(!JSON.stringify(told).includes('"id"'), 'no value is called a device number');
    for (const d of told.devices) {
      const own = records.find((x) => x.id === d.protocol).example.values.id;
      if (own > 999) assert.ok(!numbers(told).includes(own), `${d.protocol} keeps its number`);
    }
    // what more than one record reads is named with every name, under the devices and not among them
    const open = await page.evaluate(() => {
      const root = document.createElement('div');
      const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
      window.WaveglassPanels.devices.make({ root, say, reading: window.WaveglassReading({ recorded() {} }), word: (t) => t, heard: (t) => t, kinds: {}, aircraft: { sent: () => false }, protocol: (id) => ({ title: id }), listen() {} })
        .paint({ frame: { devices: { devices: [], bursts: 1, read: 0, ambiguous: 1, unsure: [{ at: 1, hz: 433920000, protocols: ['wh2', 'wh5'] }] } }, now: 0 });
      return root.querySelector('[data-unsure]').textContent;
    });
    assert.match(open, /^433\.920? MHz: wh2 \/ wh5\. All of them match, and the frame does not say which it is\.$/);
    // a burst nobody read is shown by its shape and a guess, under the devices and never as one, on a phone and on a desk
    for (const width of [390, 1280]) {
      const told = await page.evaluate((px) => {
        const root = document.createElement('div');
        Object.assign(root.style, { position: 'fixed', top: 0, left: 0, width: `${Math.min(px, 420) - 32}px` });
        document.body.append(root);
        const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
        const dialled = [];
        const panel = window.WaveglassPanels.devices.make({ root, say, reading: window.WaveglassReading({ recorded() {} }), word: (t) => t, heard: (t) => t, kinds: {}, protocol: (id) => ({ title: id, href: id === 'mine' ? '' : `/${id}/` }), aircraft: { sent: () => false }, listen: (hz) => dialled.push(hz) });
        const burst = { burst: 1, at: 90, hz: 433950000, level_db: -30, snr_db: 24.4, count: 3, pulses: 133, on_us: [500], off_us: [1000, 2000, 4000], keying: 'distance', looks_like: [{ protocol: 'nexus-th', category: 'weather', fit: 0.9 }, { protocol: 'mine', category: 'weather', fit: 0.6 }] };
        const other = { ...burst, burst: 2, on_us: [], keying: null, looks_like: [] };
        const paint = (more) => panel.paint({ frame: { devices: { devices: [], bursts: 4, read: 0, lost: 2, ...more } }, now: 100000 });
        paint({});
        const before = root.querySelector('section').classList.contains('hidden');
        paint({ unread: [burst, other] });
        const rows = [...root.querySelectorAll('[data-unread] [role=listitem]')];
        rows[0].querySelector('button').click();
        const is = { before, after: root.querySelector('section').classList.contains('hidden'), rows: rows.map((r) => [...r.querySelectorAll('[data-mhz], [data-level], [data-age], [data-shape], [data-like]')].map((x) => x.textContent)),
          links: rows[0].querySelectorAll('a').length, devices: root.querySelectorAll('li').length, dialled, sum: root.querySelector(':scope > p:last-of-type').textContent, wide: root.scrollWidth <= root.clientWidth };
        root.remove();
        return is;
      }, width);
      assert.deepEqual([told.before, told.after, told.devices, told.dialled, told.links, told.wide], [true, false, 0, [433950000], 1, true]);
      assert.deepEqual(told.rows[0].filter((_, i) => i !== 0 && i !== 2), ['+24 dB · 3×', '133 pulses of 500 µs, gaps of 1000, 2000, 4000 µs · a bit is told by the gap', 'A guess, looks like: nexus-th, mine']);
      assert.deepEqual(told.rows[1].slice(3), ['133 pulses of – µs, gaps of 1000, 2000, 4000 µs', 'It looks like no protocol known here.']);
      assert.match(told.sum, /blocks lost: 2$/);
    }
    await page.locator('#panel-devices li button', { hasText: '433.8' }).click();
    await page.waitForFunction(() => Math.abs(window.__sdr.params.listen - 433.82e6) <= 25000);
    await chooseBand(page, 'pmr446');
    await page.waitForFunction(() => window.__sdr.last.freq > 445e6);
    await assert.rejects(page.evaluate(() => window.WaveglassApp.AGENT.devices()), /no device of a known protocol/);
  });

  await step('a recording from a file is read in this page, from pulses and from samples', async () => {
    await pane(page, 'tune');
    await page.click('#bands-list button[data-band="433-mhz-ism"]');
    await page.click('#tab-devices');
    const box = page.locator('#panel-devices details');
    await box.locator('summary').click();
    const nexus = await page.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols.find((p) => p.id === 'nexus-th'));
    const runs = nexus.example.runs;
    const give = async (name, buffer, status) => {
      await box.locator('input[type="file"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
      await box.locator(`[data-out][data-status="${status}"]`).waitFor({ timeout: 15000 });
      return box.locator('[data-out]').innerText();
    };
    const head = (preset, protocol) => `Filetype: Flipper SubGhz RAW File\nVersion: 1\nFrequency: 433920000\nPreset: FuriHalSubGhzPreset${preset}Async\nProtocol: ${protocol}\n`;
    const pulses = await give('a.sub', Buffer.from(`${head('Ook650', 'RAW')}RAW_Data: ${runs.map((us, k) => (k % 2 ? -us : us)).join(' ')} -90000\n`), 'valid');
    assert.match(pulses, /Nexus[\s\S]*-1\.2 °C[\s\S]*pulses another receiver measured/);
    assert.doesNotMatch(pulses, new RegExp(`\\b${nexus.example.values.id}\\b`), 'its own number is left out');
    assert.match(await give('b.sub', Buffer.from(`${head('Ook650', 'Princeton')}Bit: 24\n`), 'unsupported'), /The file says: Princeton, 24 bits/);
    // a device that says its parts in two messages, both in one burst
    const parts = await page.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols.filter((p) => p.device === 'lacrosse-tx3').map((p) => p.example.runs));
    assert.equal(parts.length, 2);
    const both = [...parts[0], 9000, ...parts[1]].map((us, k) => (k % 2 ? -us : us)).join(' ');
    const said = await give('d.sub', Buffer.from(`${head('Ook650', 'RAW')}RAW_Data: ${both} -90000\n`), 'valid');
    assert.match(said, /23\.1 °C/);
    assert.match(said, /60 %/);
    // a word three records read: the reader turns between the readings, and no number and no way to send it is there
    const word = await page.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols.find((p) => p.id === 'pt2262').example);
    await give('e.sub', Buffer.from(`${head('Ook650', 'RAW')}RAW_Data: ${word.runs.map((us, k) => (k % 2 ? -us : us)).join(' ')} -90000\n`), 'ambiguous');
    const turns = box.locator('[data-open] button');
    const titles = await turns.allInnerTexts();
    assert.ok(titles.includes('PT2262') && titles.includes('EV1527'), titles.join());
    await turns.filter({ hasText: 'EV1527' }).click();
    assert.match(await box.locator('[data-one]').innerText(), /EV1527/);
    await turns.filter({ hasText: 'PT2262' }).click();
    assert.match(await box.locator('[data-one]').innerText(), new RegExp(`PT2262[\\s\\S]*${word.values.button}`));
    assert.doesNotMatch(await box.locator('[data-out]').innerText(), new RegExp(`\\b${word.values.id}\\b`), 'the wired address is left out');
    // the same frame as samples, whose rate and centre the name does not say
    const rate = 250000;
    const iq = Buffer.alloc(2 * Math.round(runs.reduce((a, b) => a + b, 60000) * rate / 1e6), 127);
    let at = 0;
    runs.forEach((us, k) => {
      const to = at + (us * rate) / 1e6;
      if (k % 2 === 0) for (let i = Math.round(at); i < Math.round(to); i += 1) { iq[2 * i] = 127.5 + 60 * Math.cos(i / 2); iq[2 * i + 1] = 127.5 + 60 * Math.sin(i / 2); }
      at = to;
    });
    assert.match(await give('c.cu8', iq, 'error'), /say the rate and the centre/);
    await box.locator('input[name="rate"]').fill('250');
    await box.locator('input[name="rate"]').press('Tab');
    await box.locator('input[name="centre"]').fill('433.92');
    await box.locator('input[name="centre"]').press('Enter'); // it is read at once, and the page stays
    await box.locator('[data-out][data-status="valid"]').waitFor({ timeout: 15000 });
    assert.match(await box.locator('[data-out]').innerText(), /Nexus[\s\S]*-1\.2 °C[\s\S]*Read from samples/);
    // a Worker that fails while it reads says so: without an answer the page would say "Reading…" for ever
    assert.equal(await page.evaluate(async () => {
      const empty = await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
      return Promise.race([window.WaveglassDevices.recorded(empty, [], new File(['x'], 'x'), {}).then(() => 'read', (e) => e.message), new Promise((r) => { setTimeout(r, 10000, 'no answer'); })]);
    }), 'the file could not be read');
    // longer than the 256 MiB that were once the most, with the device in its last second: read to its end, piece by piece
    const long = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-long-')), 'g_433.92M_2000k.cf32');
    const [fast, size] = [2000000, 272 * 1024 * 1024];
    const tail = new Float32Array(2 * Math.round(runs.reduce((a, b) => a + b, 60000) * fast / 1e6));
    let into = 0;
    runs.forEach((us, k) => {
      const to = into + (us * fast) / 1e6;
      if (k % 2 === 0) for (let i = Math.round(into); i < Math.round(to); i += 1) { tail[2 * i] = 0.5 * Math.cos(i / 16); tail[2 * i + 1] = 0.5 * Math.sin(i / 16); }
      into = to;
    });
    const fd = fs.openSync(long, 'w');
    fs.writeSync(fd, Buffer.from(tail.buffer), 0, tail.byteLength, size - tail.byteLength); // what is before it is a hole: silence
    fs.closeSync(fd);
    await box.locator('input[name="rate"]').fill('');
    await box.locator('input[name="centre"]').fill('');
    await box.locator('input[type="file"]').setInputFiles(long);
    const shares = new Set();
    for (const until = Date.now() + 180000; Date.now() < until && !await box.locator('[data-out][data-status]').count();) {
      shares.add(await box.locator('[role="progressbar"]').getAttribute('aria-valuenow'));
      assert.equal(await page.evaluate(() => new Promise((r) => { const at = performance.now(); setTimeout(() => r(performance.now() - at < 2000), 0); })), true, 'the page answers while it reads');
    }
    await box.locator('[data-out][data-status="valid"]').waitFor({ timeout: 5000 });
    assert.match(await box.locator('[data-out]').innerText(), /Nexus[\s\S]*-1\.2 °C/);
    assert.ok(shares.size > 3, `how much is read is shown: ${[...shares]}`);
    // one whose reading was given up before its Worker began
    assert.equal(await page.evaluate(async () => window.WaveglassDevices.recorded(await window.WaveglassDsp.module(), [], new File(['x'], 'x'), {}, { signal: AbortSignal.abort() }).then(() => 'read', (e) => e.message)), 'the reading was stopped');
    // 4 GiB of silence, which nobody waits for: stopped, and the same file chosen once more
    const endless = path.join(path.dirname(long), 'endless_433.92M_2000k.cf32');
    fs.closeSync(fs.openSync(endless, 'w'));
    fs.truncateSync(endless, 2 ** 32);
    await box.locator('input[type="file"]').setInputFiles(endless);
    await box.locator('[data-stop]').click();
    assert.equal(await box.locator('[data-out]').innerText(), 'Reading was stopped.');
    assert.equal(await box.locator('[data-reads]').isVisible(), false);
    await box.locator('input[type="file"]').setInputFiles(endless); // the field was emptied, so it is a new choice
    await box.locator('[data-reads]').waitFor();
    // the dial moves into a band without devices: the reading goes on, the page says so, and it is found again
    const notice = page.locator('#recording-notice');
    await chooseBand(page, 'fm-broadcast');
    await notice.waitFor();
    assert.match(await notice.innerText(), /The recording endless_433\.92M_2000k\.cf32 is being read/);
    assert.equal(await box.count(), 0);
    await chooseBand(page, '433-mhz-ism');
    await page.click('#tab-devices');
    await box.locator('[data-reads]').waitFor(); // unfolded as it was left, with its bar
    assert.equal(await box.locator('[data-name]').innerText(), 'endless_433.92M_2000k.cf32');
    await notice.waitFor({ state: 'hidden' });
    // and it is stopped from the other band
    await chooseBand(page, 'fm-broadcast');
    await page.click('#recording-stop');
    await notice.waitFor({ state: 'hidden' });
    await chooseBand(page, '433-mhz-ism');
    await page.click('#tab-devices');
    assert.equal(await box.locator('[data-out]').innerText(), 'Reading was stopped.');
    // one that ends while another tab is open: the page leads to its answer
    await box.locator('input[type="file"]').setInputFiles(long);
    await page.locator('#band-tabs [role="tab"]:not(#tab-devices)').first().click();
    await page.click('#recording-show', { timeout: 180000 });
    await notice.waitFor({ state: 'hidden' });
    assert.match(await box.locator('[data-out]').innerText(), /Nexus[\s\S]*-1\.2 °C/);
    // a file that is another by the time it is read again: said in our words, and chosen once more it is read
    const other = path.join(path.dirname(long), 'other.cu8');
    fs.writeFileSync(other, iq);
    await box.locator('input[name="rate"]').fill('');
    await box.locator('input[name="centre"]').fill('');
    await box.locator('input[type="file"]').setInputFiles(other);
    await box.locator('[data-out][data-status="error"]').filter({ hasText: 'say the rate and the centre' }).waitFor({ timeout: 15000 });
    assert.equal(await box.locator('input[type="file"]').evaluate((e) => e.files.length), 0, 'an error empties the field');
    fs.utimesSync(other, new Date(), new Date(Date.now() + 60000)); // the browser compares whole seconds
    await box.locator('input[name="rate"]').fill('250');
    await box.locator('input[name="rate"]').press('Tab');
    await box.locator('input[name="centre"]').fill('433.92');
    await box.locator('input[name="centre"]').press('Enter');
    await box.locator('[data-out][data-status="error"]').filter({ hasText: 'the file can no longer be read: it may have been changed or moved, so choose it once more' }).waitFor({ timeout: 15000 });
    await box.locator('input[type="file"]').setInputFiles(other);
    await box.locator('[data-out][data-status="valid"]').waitFor({ timeout: 15000 });
    fs.rmSync(path.dirname(long), { recursive: true });
    await box.locator('input[name="rate"]').fill('250');
    await box.locator('input[name="centre"]').fill('433.92');
    // a name that says no format: the reader chooses it
    assert.match(await give('capture.bin', iq, 'unsupported'), /say the format/);
    await box.locator('select[name="format"]').selectOption('cu8');
    await box.locator('[data-out][data-status="valid"]').waitFor({ timeout: 15000 });
    assert.match(await box.locator('[data-out]').innerText(), /Nexus[\s\S]*-1\.2 °C/);
    await box.locator('summary').click();
  });

  await step('on a phone, in Czech, the line that tells of a recording fits its box, and its buttons take a tap', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-phone-'));
    const [endless, short] = [path.join(folder, 'zahradní_teploměr_u_skleníku_433.92M_2000k.cf32'), path.join(folder, 'zahradní_klíč_od_vrat_u_garáže.sub')];
    const head = 'Filetype: Flipper SubGhz RAW File\nVersion: 1\nFrequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\n';
    fs.closeSync(fs.openSync(endless, 'w'));
    fs.truncateSync(endless, 2 ** 32);
    fs.writeFileSync(short, `${head}Protocol: Princeton\nBit: 24\n`);
    try {
      await own(browser, { viewport: { width: 390, height: 844 }, errors: consoleErrors, readings, prepare: furnish,
        there: () => ({ notice: document.getElementById('recording-notice')?.outerHTML.slice(0, 600), link: location.search }) }, async (p) => {
        await p.goto(`${MODE === 'demo' ? URL.replace(/app\/$/, 'cs/app/') : URL}?demo=1&module=433-mhz-ism${MODE === 'demo' ? '' : '&lang=cs'}`);
        await p.waitForFunction(() => document.documentElement.lang === 'cs' && window.__sdr && window.__sdr.frames > 1);
        await p.click('#tab-devices');
        const file = p.locator('#panel-devices details input[type="file"]');
        const notice = p.locator('#recording-notice');
        // the form stays folded, so the line tells of what is read
        const whole = async (says, button) => {
          await notice.filter({ hasText: says }).waitFor({ timeout: 30000 });
          await notice.locator(button).waitFor();
          const r = await notice.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const parts = [...el.children].filter((c) => c.offsetParent).map((c) => [c, c.getBoundingClientRect()]);
            const text = el.querySelector('[data-text]');
            return { out: parts.filter(([, b]) => b.left < box.left || b.right > box.right || b.top < box.top || b.bottom > box.bottom).map(([c]) => c.outerHTML.slice(0, 80)),
              cut: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight || text.scrollWidth > text.clientWidth,
              small: parts.filter(([c, b]) => c.localName === 'button' && (b.height < 44 || b.width < 44)).length, text: Math.round(text.getBoundingClientRect().width),
              page: document.documentElement.scrollWidth <= innerWidth && box.left >= 0 && box.right <= innerWidth };
          });
          assert.deepEqual({ ...r, text: r.text >= 200 }, { out: [], cut: false, small: 0, text: true, page: true }, `${says}: ${JSON.stringify(r)}`);
          await notice.screenshot({ path: path.join(OUT, `${TAG}-recording-phone-cs${button}.png`) });
        };
        await file.setInputFiles(endless);
        await whole('Čte se nahrávka zahradní_teploměr_u_skleníku_433.92M_2000k.cf32', '#recording-stop');
        await notice.getByRole('button', { name: 'Zastavit čtení' }).click();
        await notice.waitFor({ state: 'hidden' });
        assert.equal(await p.locator('#panel-devices [data-out]').textContent(), 'Čtení bylo zastaveno.');
        const runs = await p.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols.find((x) => x.id === 'nexus-th').example.runs);
        await file.setInputFiles({ name: 'zahradní_teploměr_u_skleníku_a_plotu.sub', mimeType: 'application/octet-stream',
          buffer: Buffer.from(`${head}Protocol: RAW\nRAW_Data: ${runs.map((us, k) => (k % 2 ? -us : us)).join(' ')} -90000\n`) });
        await whole('Nahrávka zahradní_teploměr_u_skleníku_a_plotu.sub je přečtená. Výsledek je na kartě Zařízení v pásmu', '#recording-show');
        await file.setInputFiles(short);
        await whole('Nahrávku zahradní_klíč_od_vrat_u_garáže.sub se nepodařilo přečíst. Proč, říká karta Zařízení v pásmu', '#recording-show');
        await p.click('#recording-show');
        await notice.waitFor({ state: 'hidden' });
        assert.ok(await p.locator('#panel-devices [data-out][data-status="unsupported"]').isVisible());
      });
    } finally { fs.rmSync(folder, { recursive: true }); }
  });

  if (simulated) await step('the ADS-B view lists the simulated aircraft and draws them on the sky', async () => {
    await pane(page, 'tune');
    await chooseBand(page, 'ads-b');
    await centred(page, 'ads-b');
    await page.click('#tab-devices');
    // a minute: the simulated air itself runs at half speed on a computer that is busy elsewhere; how long it took is told
    const asked = Date.now();
    await page.waitForFunction(() => document.querySelectorAll('#panel-devices li').length === 3 && !/–/.test(document.getElementById('panel-devices').innerText), null, { timeout: 60000 })
      .catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} ${await aircraftHeard(page)}`); });
    const took = (Date.now() - asked) / 1000;
    console.log(`     the list of aircraft was whole after ${took.toFixed(1)} s${took > 30 ? `, SLOW: ${await aircraftHeard(page)}` : ''}`);
    await cardsWhole();
    const { example } = await page.evaluate(() => JSON.parse(document.getElementById('protocols-data').textContent).protocols.find((p) => p.id === 'mode-s'));
    const told = await page.evaluate(() => window.WaveglassApp.AGENT.devices());
    const first = told.devices.find((d) => d.values.callsign === example.values.callsign);
    const { id, ...values } = example.values;
    assert.deepEqual(first.values, values);
    assert.ok(!JSON.stringify(told).includes(String(id)), 'its address stays in the receiver');
    const row = page.locator('#panel-devices li', { hasText: example.values.callsign });
    assert.match(await row.innerText(), /36[,.\s]?000 ft[\s\S]*450 kt[\s\S]*dBFS/);
    await arrives(page, row.locator('a').first());
    await page.click('#tab-sky');
    const map = () => page.evaluate(() => {
      const c = echarts.getInstanceByDom(document.querySelector('#panel-sky [role="img"]'));
      const o = c.getOption();
      const one = o.series.find((x) => x.id === 'aircraft');
      const r = c.getDom().getBoundingClientRect();
      const at = one ? one.data.map((d) => { const [x, y] = c.convertToPixel({ gridIndex: 0 }, d.value); return { x: r.x + x, y: r.y + y, name: d.values.callsign, turn: d.symbolRotate }; }) : [];
      const px = (v) => c.convertToPixel({ gridIndex: 0 }, v);
      return { at, square: (px([1, 0])[0] - px([0, 0])[0]) / (px([0, 0])[1] - px([0, 1])[1]) };
    });
    await page.waitForFunction(() => (echarts.getInstanceByDom(document.querySelector('#panel-sky [role="img"]')).getOption().series || []).some((x) => x.id === 'aircraft' && x.data.length === 3), null, { timeout: 15000 });
    const { at, square } = await map();
    assert.ok(Math.abs(square - 1) < 0.05, `a kilometre is as long both ways: ${square}`);
    const [a, b, c] = ['SIM101', 'SIM202', 'SIM303'].map((n) => at.find((x) => x.name === n));
    assert.ok(a.x < c.x && c.x < b.x && b.y < a.y && a.y < c.y, 'west to east and north to south as they fly');
    assert.equal(a.turn, -80);
    await page.mouse.move(b.x, b.y);
    await page.waitForFunction(() => /SIM202/.test([...document.querySelectorAll('#panel-sky [role="img"] div')].map((x) => x.innerText).join(' ')));
    assert.match(await page.textContent('#panel-sky p'), /: 3\./);
    await page.click('#theme-toggle'); // a new theme draws them again
    await page.waitForFunction(() => (echarts.getInstanceByDom(document.querySelector('#panel-sky [role="img"]')).getOption().series || []).some((x) => x.id === 'aircraft' && x.data.length === 3));
    await page.click('#theme-toggle');
  });

  if (simulated) await step('the ADS-B band shows a Map tab: the aircraft on a real map (MapLibre + OpenFreeMap), maximizable', async () => {
    await pane(page, 'tune');
    await chooseBand(page, 'ads-b');
    await centred(page, 'ads-b');
    await page.evaluate(() => { window.__left = { sky: echarts.getInstanceByDom(document.querySelector('#panel-sky [role="img"]')), maps: 0 }; });
    await page.click('#tab-map');
    // The tile host is answered with an empty basemap for this whole suite (see the route above), so
    // this proves the real reader path with no map imagery: the library loads from our own assets and
    // mounts its canvas, and the aircraft show as their own overlay above a blank basemap — no CDN.
    await page.waitForFunction(() => { const r = document.getElementById('panel-map'); return r && r.querySelector('canvas.maplibregl-canvas'); }, null, { timeout: 30000 });
    // the built-in Mode S sample is three aircraft over the Atlantic, each shown at its place
    await page.waitForFunction(() => document.querySelectorAll('#panel-map .wg-plane').length === 3, null, { timeout: 30000 });
    assert.match(await page.textContent('#panel-map p'), /3/, 'the note counts the three aircraft with a place');
    // A blank basemap is an enhancement that did not arrive, not a failure: the panel keeps the count,
    // it does not fall back to its "could not load" note (that is only for a missing map library).
    assert.doesNotMatch(await page.textContent('#panel-map p'), /could not load/i, 'the blank basemap is no failure: the aircraft still show');
    // Exercise the overlay and both corners of the map with real pointer input.
    const marker = page.locator('#panel-map .wg-plane').first();
    await marker.click();
    const popup = page.locator('#panel-map .maplibregl-popup');
    await popup.waitFor();
    assert.match(await popup.innerText(), /ft/);
    await marker.click();
    await page.click('#panel-map .maplibregl-ctrl-zoom-in');
    await page.click('#panel-map .maplibregl-ctrl-zoom-out');
    // MapLibre gets its credits from the online style. When present they open in new tabs.
    const credits = page.locator('#panel-map .maplibregl-ctrl-attrib');
    const summary = credits.locator('summary');
    if (await summary.isVisible()) {
      if (await credits.evaluate((el) => el.open)) await summary.click();
      await summary.click();
      for (const link of await credits.locator('a[href]').all()) {
        const href = await link.evaluate((a) => a.href);
        await page.context().route(href, (r) => r.fulfill({
          status: 200, contentType: 'text/html', body: 'elsewhere',
        }), { times: 1 });
        const [opened] = await Promise.all([page.waitForEvent('popup'), link.click()]);
        await opened.waitForURL(href);
        await opened.close();
      }
    }
    // enlarge to the whole viewport and Escape back
    await page.click('#panel-map [data-map-max]');
    assert.ok(await page.$eval('#panel-map', (r) => r.classList.contains('wg-max') && r.classList.contains('fixed')), 'the map fills the screen');
    await page.keyboard.press('Escape');
    assert.ok(await page.$eval('#panel-map', (r) => !r.classList.contains('wg-max')), 'Escape brings it back');
    await page.click('#theme-toggle'); // the aircraft recolour with the theme
    await page.waitForTimeout(200);
    await page.click('#theme-toggle');
    await page.evaluate(() => { const { remove } = maplibregl.Map.prototype; maplibregl.Map.prototype.remove = function counted() { window.__left.maps += 1; return remove.call(this); }; });
  });

  if (simulated) await step('the panels show what is on the air: a burst in the log, a lit channel, a busy carrier, a timeline, a trace', async () => {
    await pane(page, 'tune');
    const open = async (id, kind) => { await chooseBand(page, id); await page.waitForFunction((i) => window.__sdr.last.freq === JSON.parse(document.getElementById('bands-data').textContent).find((b) => b.id === i).mhz * 1e6, id, { timeout: 15000 }); await page.click(`#tab-${kind}`); };
    await open('433-mhz-ism', 'log');
    await page.waitForFunction(() => [...document.querySelectorAll('#panel-log li')].some((l) => /433\.9\d\d/.test(l.innerText) && /\d s/.test(l.innerText)), null, { timeout: 15000 });
    await open('pmr446', 'channels');
    const five = page.locator('#panel-channels button[data-open="true"]', { hasText: '446.056' });
    await five.waitFor();
    assert.match(await five.innerText(), /^5\s+on air\s+446\.056/);
    // of the band's own channels: a peak of the simulated noise can stand between them for a moment, as one heard
    const lit = (await page.locator('#panel-channels button[data-open="true"]').allInnerTexts()).filter((row) => !/^heard\b/.test(row));
    assert.equal(lit.length, 1, `no other channel is lit: ${lit.map((t) => t.replace(/\s+/g, ' ')).join(' | ')}`);
    await five.click();
    await page.waitForFunction(() => window.__sdr.params.listen === 446056250 && document.querySelector('#panel-channels button[aria-pressed="true"]'));
    await page.click('#tab-activity');
    await page.waitForFunction(() => /% on air/.test(document.getElementById('panel-activity').innerText));
    await page.locator('#panel-activity li button', { hasText: '446.056' }).click();
    await page.click('#tab-log');
    await page.locator('#panel-log li button', { hasText: '446.056' }).first().click();
    await page.waitForFunction(() => window.__sdr.params.listen === 446056250);
    await open('gsm-900', 'occupancy');
    assert.deepEqual(await page.evaluate(() => [window.__left.maps, window.__left.sky.isDisposed()]), [1, true], 'the map and the chart of the band that was left are given back');
    await page.waitForFunction(() => /^[1-9]/.test(document.querySelector('#panel-occupancy p').textContent), null, { timeout: 15000 });
    const bar = await page.evaluate(() => {
      const c = echarts.getInstanceByDom(document.querySelector('#panel-occupancy [role="img"]'));
      const o = c.getOption();
      const i = o.xAxis[0].data.indexOf('942.4'); // the carrier that is always on
      const r = c.getDom().getBoundingClientRect();
      const [x, y] = c.convertToPixel({ gridIndex: 0 }, [i, 40]);
      return { x: r.x + x, y: r.y + y, share: o.series[0].data[i] };
    });
    assert.ok(bar.share > 90, `942.4 MHz is on the air ${bar.share} % of the time`);
    await page.mouse.move(bar.x, bar.y);
    await page.waitForFunction(() => /942\.400 MHz/.test(document.querySelector('#panel-occupancy [role="img"]').innerText));
    await page.mouse.click(bar.x, bar.y);
    await page.waitForFunction(() => window.__sdr.params.listen === 942400000);
    await open('ads-b', 'density');
    await page.waitForFunction(() => { const c = document.querySelector('#panel-density canvas'); return !!c && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 60); });
    const box = await page.locator('#panel-density canvas').boundingBox();
    await page.mouse.click(box.x + box.width * 0.25, box.y + 10);
    await page.waitForFunction(() => Math.abs(window.__sdr.params.listen - 1090e6) < 2e5);
    await open('fm-broadcast', 'stations');
    await page.click('#panel-stations li:nth-child(2) button');
    await page.waitForFunction(() => window.__sdr.params.listen === 97700000);
    // the theme repaints a panel's chart too
    await open('gsm-900', 'occupancy');
    const ink = () => page.evaluate(() => echarts.getInstanceByDom(document.querySelector('#panel-occupancy [role="img"]')).getOption().series[0].itemStyle.color);
    const before = await ink();
    await page.click('#theme-toggle');
    await page.waitForFunction((c) => echarts.getInstanceByDom(document.querySelector('#panel-occupancy [role="img"]')).getOption().series[0].itemStyle.color !== c, before);
    await page.click('#theme-toggle');
  });

  if (simulated) await step('every channel in use is counted once, on a phone and a desktop: neighbours each, a Wi-Fi sender on its own channel, and a move of the centre forgets nothing', async () => {
    const { frame: heard } = await import('./air.mjs');
    const on = (kind, list) => list.map(([mhz, db]) => ({ hz: mhz * 1e6, kind, db }));
    const gsm = heard({ freq: 947e6, rate: 20e6, on: on('gmsk', [[942.2, 54], [942.4, 58], [942.6, 52], [945, 48]]) });
    const quiet = heard({ freq: 2437e6, rate: 20e6 });
    const wifi = heard({ freq: 2437e6, rate: 20e6, look: 1, on: [...on('ofdm', [[2437, 60]]), ...on('hop', [[2433, 75]])] });
    const narrow = [heard({ freq: 2437e6, rate: 8e6 }), heard({ freq: 2437e6, rate: 8e6, look: 1, on: on('ofdm', [[2437, 60]]) })];
    const voice = heard({ freq: 157e6, rate: 8e6, on: on('nfm', [[156.65, 34], [156.675, 26]]) });
    const moved = heard({ freq: 162e6, rate: 8e6 });
    const silent = heard({ freq: 157e6, rate: 8e6 });
    // the page's module by a clock of its own: two minutes pass in a moment
    const said = await page.evaluate((f) => {
      const bands = JSON.parse(document.getElementById('bands-data').textContent);
      const run = (id, looks) => {
        let t = 1000;
        const act = window.WaveglassActivity.create({ now: () => t });
        for (const [x, n = 1, pause = 0] of looks) { t += pause; for (let i = 0; i < n; i++) { t += 100; act.read(x, bands.find((b) => b.id === id), []); } }
        return { open: act.channels().filter((c) => c.open).map((c) => c.hz / 1e6), known: act.known(), log: act.log(), pulse: act.pulse() };
      };
      const free = { ...f.silent, peaks: [{ hz: 158.5e6, db: f.silent.floor + 30 }], db: f.silent.db.map((v, i) => (i === 704 ? f.silent.floor + 30 : v)) };
      return { gsm: run('gsm-900', [[f.gsm, 3]]).open, wifi: run('wi-fi-2-4-ghz', [[f.quiet], [f.wifi]]).open, narrow: run('wi-fi-2-4-ghz', [[f.narrow[0]], [f.narrow[1]]]).open,
        moved: run('marine-vhf', [[f.voice, 10], [f.moved, 10], [f.silent, 10], [f.voice, 5], [f.silent, 5, 5000]]),
        gone: run('marine-vhf', [[free, 2], [f.silent, 1250]]) };
    }, { gsm, quiet, wifi, narrow, voice, moved, silent });
    assert.deepEqual([said.gsm, said.wifi, said.narrow], [[942.2, 942.4, 942.6, 945], [2437], []]);
    assert.deepEqual(said.moved.log.map((e) => e.hz / 1e6).sort(), [156.65, 156.65, 156.675, 156.675]);
    const spoke = said.moved.known.find((c) => c.hz === 156650000);
    assert.ok(!spoke.open && Math.abs(spoke.duty - 0.5) < 0.05, `on the air half of the time it was looked at: ${spoke.duty}`);
    assert.ok(said.gone.log.some((e) => e.hz === 158500000) && !said.gone.known.some((c) => c.hz === 158500000), 'one nobody planned is forgotten after two minutes');

    // and the page as a person reads it, given these frames in place of the radio's
    const start = await page.evaluate(() => ({ freq: window.__sdr.params.freq, rate: window.__sdr.params.rate, listen: window.__sdr.params.listen }));
    for (const [width, height] of [[390, 844], [1280, 900]]) {
      const p = await browser.newPage({ viewport: { width, height } });
      try {
        await p.goto(URL);
        await p.waitForFunction(() => window.__sdr && window.__sdr.last);
        const open = async (id, ...looks) => {
          await pane(p, 'tune');
          await chooseBand(p, id);
          await p.waitForFunction((i) => window.__sdr.last.freq === JSON.parse(document.getElementById('bands-data').textContent).find((b) => b.id === i).mhz * 1e6, id);
          if (width < 1024) await p.keyboard.press('Escape'); // the pane lies over the panels there
          await p.evaluate((given) => {
            const { src, last } = window.__sdr;
            const real = src.connect;
            src.connect = (give) => {
              let n = 0;
              window.__looks = given;
              const timer = setInterval(() => { const x = window.__looks[n % window.__looks.length]; n += 1; give({ ...last, ...x, seq: last.seq + n, t: Date.now() / 1000, simulated: last.simulated }); }, 100);
              return () => { clearInterval(timer); src.connect = real; };
            };
            document.getElementById('btn-pause').click();
            document.getElementById('btn-pause').click();
          }, looks);
        };
        const back = () => p.evaluate(() => { document.getElementById('btn-pause').click(); document.getElementById('btn-pause').click(); });
        const lit = (names) => p.waitForFunction((want) => {
          const now = [...document.querySelectorAll('#panel-channels button[data-open="true"] [data-name]')].map((e) => e.textContent);
          return JSON.stringify(now) === JSON.stringify(want);
        }, names, { timeout: 15000 });
        const plan = JSON.parse(await p.textContent('#bands-data'));
        await open('gsm-900', gsm);
        await p.click('#tab-channels');
        await lit([942.2, 942.4, 942.6, 945].map((mhz) => plan.find((b) => b.id === 'gsm-900').plan.find((c) => c.mhz === mhz).name));
        await p.waitForFunction(() => document.querySelector('#now-playing [data-count]').textContent === '4'); // the card counts the same
        await p.screenshot({ path: path.join(OUT, `${TAG}-channels-gsm-${width}.png`) });
        await back();
        await open('wi-fi-2-4-ghz', quiet, wifi);
        await p.click('#tab-channels');
        await lit(['Wi-Fi 6']);
        await p.screenshot({ path: path.join(OUT, `${TAG}-channels-wifi-${width}.png`) });
        await back();
        // the page draws the frames of the tuning it knows of, so the radio is moved as well
        const move = (hz) => p.evaluate((f) => window.__sdr.src.tune({ freq: f, listen: f }), hz);
        await open('marine-vhf', voice);
        await move(157e6);
        await p.click('#tab-channels');
        await lit(plan.find((b) => b.id === 'marine-vhf').plan.filter((c) => c.mhz === 156.65 || c.mhz === 156.675).map((c) => c.name));
        await move(162e6);
        await p.evaluate((x) => { window.__looks = [x]; }, moved);
        await p.click('#tab-log');
        await p.waitForFunction(() => window.__sdr.last.freq === 162e6 && [...document.querySelectorAll('#panel-log li')].filter((l) => /156\.6(50|75)/.test(l.innerText)).length === 2);
        await p.waitForFunction(() => /156\.6(50|75)/.test(document.getElementById('now-playing').innerText)); // the card still says who spoke last
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the screen');
        await back();
      } finally { await p.close(); }
    }
    await page.evaluate((s) => window.__sdr.src.tune(s), start);
    await page.waitForFunction((s) => window.__sdr.last.freq === s.freq && window.__sdr.last.rate === s.rate, start);
  });

  await step('every band has the card and the controls its script asks for, and none of them moves the page', async () => {
    const bands = JSON.parse(await page.textContent('#bands-data'));
    const heights = new Set();
    for (const b of bands) {
      await pane(page, 'tune');
      await chooseBand(page, b.id);
      await page.waitForFunction((x) => window.__sdr.last.freq === x.mhz * 1e6 && document.getElementById('band-title').textContent === x.label, b, { timeout: 15000 });
      const has = { station: '#rds-empty, #rds-row:not(.hidden)', channel: '[data-about]', traffic: '[data-count]' }[b.card];
      await page.waitForFunction((q) => document.getElementById('now-playing').querySelector(q), has);
      await page.waitForFunction((on) => document.querySelector('[data-hear="sound"]').inert !== on && document.querySelector('[data-hear="data"]').inert === on, b.audible);
      assert.equal(await page.evaluate(() => window.__sdr.params.listen), Math.round((b.start || 0) * 1e6), `${b.id}: where the dial starts`);
      heights.add(await page.evaluate(() => [document.getElementById('receiver').offsetHeight, document.getElementById('now-playing').offsetHeight].join()));
    }
    assert.equal(heights.size, 1, `one height for every band: ${[...heights].join(' | ')}`);
  });

  if (simulated) await step('the cards say what goes on: who speaks on the channel and in the band, and how full a data band is', async () => {
    await pane(page, 'tune');
    const open = async (id) => { await chooseBand(page, id); await page.waitForFunction((i) => window.__sdr.last.freq === JSON.parse(document.getElementById('bands-data').textContent).find((b) => b.id === i).mhz * 1e6, id, { timeout: 15000 }); };
    const card = (re) => page.waitForFunction(([src]) => new RegExp(src, 's').test(document.getElementById('now-playing').innerText), [re.source], { timeout: 15000 });
    await open('marine-vhf');
    await card(/^16\s+on air\s+Distress, safety and calling/);
    await card(/^16\s+quiet.*Last heard\s+\d.*Last in the band\s+16 · 156\.800\s+\d.* ago/);
    assert.equal(await page.locator('#band-panels button[data-open="true"]').count() <= 1, true, 'one carrier, one channel');
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 158.5 }));
    await card(/^No channel of the plan/);
    await page.click('#now-playing button');
    await page.waitForFunction(() => window.__sdr.params.listen === 156800000);
    await open('gsm-900');
    await card(/^[12]\s+on air now\s+Busiest\s+ARFCN \d+ · 942\.400\s+100 %/);
    await page.waitForFunction(() => { const c = document.getElementById('pulse'); return c.width > 100 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0); });
    await page.click('#now-playing button');
    await page.waitForFunction(() => window.__sdr.params.listen === 942400000);
    await page.click('#btn-hear');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-play', 'the controls come on request');
  });

  if (simulated) await step('seek, scan and presets: the dial goes to who transmits, the scan passes over what you skip, a preset and its key tune', async () => {
    const at = (hz) => page.waitForFunction((x) => window.__sdr.params.listen === x, hz, { timeout: 20000 });
    await pane(page, 'tune');
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6 && document.querySelectorAll('#signals-list button[data-listen]').length >= 4, null, { timeout: 15000 });
    await page.click('#seek-up');
    await at(99100000);
    await page.click('#seek-down');
    await at(97700000);
    await page.keyboard.press('Escape');
    await page.click('#btn-scan');
    await page.waitForFunction(() => /^on \d/.test(document.getElementById('scan-state').textContent) && !!window.__sdr.player, null, { timeout: 15000 });
    assert.equal(await page.getAttribute('#btn-scan', 'aria-pressed'), 'true');
    const first = await page.evaluate(() => window.__sdr.params.listen);
    await page.click('#btn-skip');
    await page.waitForFunction((hz) => window.__sdr.params.listen !== hz && /^on \d/.test(document.getElementById('scan-state').textContent), first, { timeout: 15000 });
    // past the last station in the window the next window follows, muted until a station is there
    for (let i = 0; i < 6 && (await page.evaluate(() => window.__sdr.params.freq)) === 98e6; i++) { await page.click('#btn-skip'); await page.waitForTimeout(400); }
    await page.waitForFunction(() => window.__sdr.params.freq !== 98e6, null, { timeout: 15000 });
    // the dial moved by hand ends it
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, listen_mhz: 99.1 }));
    await page.waitForFunction(() => document.getElementById('btn-scan').getAttribute('aria-pressed') === 'false');
    assert.equal(await page.textContent('#scan-state'), '');
    await page.keyboard.press('a');
    await page.waitForFunction(() => document.getElementById('btn-scan').getAttribute('aria-pressed') === 'true');
    await page.keyboard.press('a');
    await page.waitForFunction(() => document.getElementById('btn-scan').getAttribute('aria-pressed') === 'false');
    // a band the radio sees whole has no other window: past the last one the scan begins again
    await chooseBand(page, 'pmr446');
    await page.waitForFunction(() => window.__sdr.last.freq === 446.1e6 && document.getElementById('band-title').textContent === 'PMR446');
    await page.keyboard.press('a');
    await at(446056250);
    await page.waitForFunction(() => /^on 446/.test(document.getElementById('scan-state').textContent));
    await page.click('#btn-skip');
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.__sdr.params.listen), 446056250, 'nobody else speaks: the dial stays');
    await page.keyboard.press('a');
    // presets: the plan's channels with a job, by click and by key; and what you kept, first
    await chooseBand(page, 'marine-vhf');
    await page.waitForSelector('#presets button[data-hz="156650000"]');
    await page.click('#presets button[data-hz="156650000"]');
    await at(156650000);
    await page.waitForSelector('#presets button[data-hz="156650000"][aria-pressed="true"]');
    await page.keyboard.press('Shift+Digit1');
    await at(156300000);
    await page.keyboard.press('Shift+Digit9'); // none there: nothing happens
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 156.1 }));
    await at(156100000);
    await page.click('#btn-remember');
    const kept = page.locator('#presets li:first-child button[data-hz="156100000"]');
    await kept.waitFor();
    await page.keyboard.press('Shift+Digit2');
    await at(156300000);
    await kept.click();
    await at(156100000);
    await page.click('#btn-remember');
    await kept.waitFor({ state: 'detached' });
    if (await page.evaluate(() => !!window.__sdr.player)) await page.click('#btn-play');
  });

  await step('the rail opens one pane at a time and folds it away; the spectrum takes the room, and a reload keeps it', async () => {
    const panes = () => page.$$eval('#sidebar [data-pane]', (l) => l.filter((p) => p.offsetParent).map((p) => p.dataset.pane));
    const kinds = await page.$$eval('#rail [data-pane-open]', (l) => l.map((b) => b.dataset.paneOpen));
    await pane(page, kinds.at(-1)); // the button of the open pane would fold it
    for (const kind of kinds) {
      await page.click(`#rail [data-pane-open="${kind}"]`);
      assert.deepEqual(await panes(), [kind]);
      assert.deepEqual(await page.$$eval('#rail [aria-expanded="true"]', (l) => l.map((b) => b.dataset.paneOpen)), [kind]);
      // one scroll area in a pane: a list that scrolls stands in a pane that does not
      const nested = await page.evaluate((k) => { const p = document.getElementById(`pane-${k}`); return p.scrollHeight > p.clientHeight + 1 && [...p.querySelectorAll('.calm-scroll')].some((e) => e.scrollHeight > e.clientHeight + 1); }, kind);
      assert.equal(nested, false, `${kind}: a scroll inside a scroll`);
    }
    const width = () => page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getWidth());
    const before = await width();
    await page.click(`#rail [data-pane-open="${kinds.at(-1)}"]`); // its own button folds it
    assert.deepEqual(await panes(), []);
    assert.ok(await width() > before + 200, 'the spectrum is wider at once');
    await page.keyboard.press('b');
    assert.deepEqual(await panes(), [kinds.at(-1)]);
    await page.keyboard.press('b');
    await page.reload();
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3, null, { timeout: 20000 });
    assert.deepEqual(await panes(), [], 'folded as it was left');
    await page.click('#rail [data-pane-open="tune"]');
    assert.deepEqual(await panes(), ['tune']);
    assert.equal(await width(), before);
  });

  await step('on a phone the rail is the bar at the bottom: a pane opens over the page and nothing stands under the bar', async () => {
    const size = page.viewportSize();
    try {
      for (const width of [320, 375, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForFunction(() => !document.getElementById('sidebar').offsetParent);
        await page.click('#rail [data-pane-open="radio"]');
        assert.ok(await page.isVisible('#pane-radio'));
        assert.equal(await page.getAttribute('#toggleSidebarMobile', 'aria-expanded'), 'true');
        await page.click('#rail [data-pane-open="tune"]');
        assert.ok(await page.isVisible('#pane-tune') && !(await page.isVisible('#pane-radio')), 'one pane follows another');
        await page.click('#rail [data-pane-open="tune"]');
        await page.waitForSelector('#sidebar', { state: 'hidden' });
        // scrolled to its end, the page's last line stands clear of the bar
        const clear = await page.evaluate(() => { scrollTo(0, document.body.scrollHeight); return document.getElementById('band-view').getBoundingClientRect().bottom <= document.getElementById('rail').getBoundingClientRect().top; });
        assert.ok(clear, `${width}: the bar covers the end of the page`);
        const hit = await page.$$eval('#rail button', (l) => l.every((b) => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }));
        assert.ok(hit, `${width}: every button of the bar takes a tap`);
      }
    } finally { await page.setViewportSize(size); await page.evaluate(() => scrollTo(0, 0)); }
  });

  await step('a list somebody reaches into holds still: no row comes or goes under the pointer', async () => {
    const seen = await page.evaluate(() => {
      const root = document.createElement('ul');
      const paint = window.WaveglassPanelKit.keyed(root, () => document.createElement('li'));
      const show = (...names) => { paint(names, (n) => n, (li, n) => { li.textContent = n; }); return root.textContent; };
      const out = [show('a', 'b')];
      root.dispatchEvent(new PointerEvent('pointermove'));
      out.push(show('b', 'c'));
      root.dispatchEvent(new PointerEvent('pointerleave'));
      out.push(show('b', 'c'));
      return out;
    });
    assert.deepEqual(seen, ['ab', 'ab', 'bc']);
  });

  await step('the first device of a new band has a row of its own, though it has the number of the first one before', async () => {
    const labels = await page.evaluate(() => {
      const { kinds, protocols } = JSON.parse(document.getElementById('protocols-data').textContent);
      const root = document.createElement('div');
      const panel = window.WaveglassPanels.devices.make({ root, say: (s) => s, reading: window.WaveglassReading({ recorded() {} }), word: (w) => w.en || w, listen() {}, kinds, aircraft: {},
        protocol: (id) => ({ title: id, href: '#', says: protocols.find((p) => p.id === id).fields.map((f) => f.name).filter((n) => kinds[n]), panel: [] }) });
      return ['nexus-th', 'mode-s'].map((id) => {
        const { example } = protocols.find((p) => p.id === id);
        panel.paint({ now: 0, frame: { devices: { bursts: 1, read: 1, gaps: 0, devices: [{ device: 1, protocol: id, values: example.values, hz: 1e9, level_db: -30, snr_db: null, last: 0, readings: 1 }] } } });
        return [...root.querySelectorAll('dd')].map((d) => d.dataset.kind).filter((k) => k !== 'id').sort();
      });
    });
    assert.deepEqual(labels, [['battery_ok', 'channel', 'humidity', 'temperature'], ['altitude', 'callsign', 'climb', 'latitude', 'longitude', 'speed', 'track']]);
  });

  await step('a band\'s script is changed in the page: an error names its line, the change holds over a reload, and the original comes back', async () => {
    await pane(page, 'tune');
    await chooseBand(page, 'pmr446');
    await page.waitForFunction(() => window.__sdr.last.freq === 446100000, null, { timeout: 15000 });
    await page.click('#btn-band-edit');
    assert.equal(await page.textContent('#band-file'), 'bands/pmr446.rhai');
    await arrives(page, page.locator('#band-dialog a'));
    const original = await page.inputValue('#band-script');
    await page.fill('#band-script', '#{\n label: }');
    await page.click('#band-apply');
    await page.waitForFunction(() => /^Line 2: /.test(document.getElementById('band-errors').textContent), null, { timeout: 15000 });
    await page.fill('#band-script', '#{ label: "PMR446", mhz: 446.1, mode: "dsb" }');
    await page.press('#band-script', 'Control+Enter');
    await page.waitForFunction(() => /dsb/.test(document.getElementById('band-errors').textContent));
    await page.fill('#band-script', '#{ label: "PMR446", mhz: 446.1, mode: "nfm", colour: 1 }');
    await page.click('#band-apply');
    await page.waitForFunction(() => /^colour is not a key the contract knows: /m.test(document.getElementById('band-errors').textContent));
    await page.fill('#band-script', '#{ label: "PMR446", mhz: 446.1, mode: "nfm", rate: 2e6, panels: ["density"] }');
    await page.click('#band-apply');
    await page.waitForSelector('#panel-density');
    await page.click('#band-close');
    await page.reload();
    await page.waitForSelector('#panel-density', { state: 'visible', timeout: 15000 });
    await page.click('#btn-band-edit');
    await page.click('#band-reset');
    await page.waitForSelector('#tab-channels', { state: 'attached' });
    assert.equal(await page.inputValue('#band-script'), original);
    await page.click('#band-close');
    // a frequency outside every band has a view and no script
    await pane(page, 'radio');
    await page.fill('#in-freq', '300');
    await page.press('#in-freq', 'Enter');
    await page.waitForFunction(() => document.getElementById('band-title').textContent === 'Outside the bands', null, { timeout: 15000 });
    assert.equal(await page.textContent('#btn-band-edit'), 'Write a module');
    await pane(page, 'tune');
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6, null, { timeout: 15000 });
  });

  await step('a module of one\'s own is written where there is none, found by its frequency and its address, saved, opened and deleted', async () => {
    const title = (text) => page.waitForFunction((t) => window.__sdr && window.__sdr.last && document.getElementById('band-title').textContent === t, text, { timeout: 30000 });
    const said = (pattern) => page.waitForFunction((p) => new RegExp(p).test(document.getElementById('band-errors').textContent), pattern, { timeout: 15000 });
    const row = () => page.locator('#bands-list button[data-band="own-my-module"]').count();
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 300.5, listen_mhz: 300, mode: 'nfm' }));
    await title('Outside the bands');
    await page.click('[data-step="module"]'); // the step offers it, as the button does
    assert.equal(await page.textContent('#band-dialog-title'), 'Your own module');
    await page.click('#band-close');
    await page.click('#btn-band-edit');
    assert.match(await page.inputValue('#band-script'), /mhz: 300\.000, mode: "nfm"/);
    await page.click('#band-apply');
    await title('My module');
    assert.match(page.url(), /module=own-my-module/);
    assert.equal(await row(), 1);
    const [saved] = await Promise.all([page.waitForEvent('download'), page.click('#band-save')]);
    assert.equal(saved.suggestedFilename(), 'own-my-module.rhai');
    const file = await saved.path();
    await page.click('#band-new');
    await page.click('#band-apply');
    await said('already have a module');
    await page.click('#band-close');
    await page.reload(); // the address names it, and its script is read first
    await title('My module');
    await page.click('[data-step="module"]'); // let go: the frequency alone finds it too
    await page.waitForFunction(() => !/module=/.test(location.search));
    assert.equal(await page.textContent('#band-title'), 'My module');
    await page.click('#btn-band-edit');
    await page.click('#band-reset');
    await title('Outside the bands');
    assert.equal(await row(), 0);
    await page.click('#btn-band-edit');
    await page.setInputFiles('#band-open', { name: 'mine.rhai', mimeType: 'text/plain', buffer: fs.readFileSync(file) });
    await page.waitForFunction(() => /My module/.test(document.getElementById('band-script').value));
    await page.click('#band-apply');
    await title('My module');
    // deleted while it stands open from the list
    await page.click('#band-close');
    await pane(page, 'tune');
    await chooseBand(page, 'own-my-module');
    await page.waitForFunction(() => !/module=/.test(location.search));
    await page.click('#btn-band-edit');
    await page.click('#band-reset');
    await title('Outside the bands');
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6, null, { timeout: 15000 });
  });

  await step('a kept module that does not run, or has a name every object has, stops neither the page nor the others', async () => {
    const title = (text) => page.waitForFunction((t) => window.__sdr && window.__sdr.last && document.getElementById('band-title').textContent === t, text, { timeout: 30000 });
    await page.evaluate(() => {
      const named = (label) => `#{ label: "${label}", mhz: 300.0, mode: "nfm", parts: [segment(299.9, 300.1, "${label}")] }`;
      localStorage.setItem('waveglass.bands', JSON.stringify({ 'own-broken': '#{', 'own-constructor': named('constructor') }));
    });
    await page.goto(`${URL}${URL.includes('?') ? '&' : '?'}f=300&listen=300`);
    await title('constructor');
    assert.match(await page.textContent('#tune-error'), /do not run: 1/);
    await page.click('#btn-band-edit');
    assert.match(await page.textContent('#band-broken-list'), /^own-broken\.rhai: Line 1: /);
    await page.click('#band-broken-list button:has-text("Delete this module")');
    await page.click('#btn-band-edit');
    assert.equal(await page.isVisible('#band-broken'), false);
    await page.click('#band-reset');
    await title('Outside the bands');
    assert.equal(await page.evaluate(() => localStorage.getItem('waveglass.bands')), '{}');
    await pane(page, 'tune');
    await chooseBand(page, 'fm-broadcast');
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6, null, { timeout: 15000 });
  });

  await step('a script the page cannot draw is not kept: the version before it stands again, and a new one goes', async () => {
    const said = () => page.waitForFunction(() => document.getElementById('band-errors').textContent === 'The page cannot show it: no tree', null, { timeout: 15000 });
    // the next drawing of the bands fails, once, as a fault of the page's own code would
    const fail = () => page.evaluate(() => {
      const { source } = window.WaveglassBandTree;
      window.WaveglassBandTree.source = () => { window.WaveglassBandTree.source = source; throw new Error('no tree'); };
    });
    const row = (id) => page.locator(`#bands-list button[data-band="${id}"]`);
    await page.click('#btn-band-edit');
    const script = await page.inputValue('#band-script');
    await page.fill('#band-script', script.replace(/label: "[^"]*"/, 'label: "Undrawn"'));
    await fail();
    await page.click('#band-apply');
    await said();
    assert.equal(await page.textContent('#band-title'), 'FM broadcast');
    assert.equal(await row('fm-broadcast').count(), 1);
    await page.click('#band-new');
    await page.fill('#band-script', '#{ label: "Undrawn", mhz: 300.0, mode: "nfm", parts: [segment(299.9, 300.1, "Undrawn")] }');
    await fail();
    await page.click('#band-apply');
    await said();
    assert.equal(await row('own-undrawn').count(), 0);
    assert.ok(!/module=/.test(page.url()));
    assert.ok(!/Undrawn/.test(await page.evaluate(() => localStorage.getItem('waveglass.bands') || '')), 'neither is kept');
    await page.click('#band-close');
  });

  if (MODE === 'demo') await step('the top bar names the radio whole, says that it is simulated, and covers none of its buttons, at every width and in both languages', async () => {
    const context = await browser.newContext();
    const bar = await context.newPage();
    try {
      for (const url of [URL, URL.replace(/app\/$/, 'cs/app/')]) {
        await bar.goto(`${url}?demo=1&module=fm-broadcast`);
        await bar.waitForFunction(() => window.__sdr && window.__sdr.last && !document.getElementById('sim-badge').classList.contains('hidden'));
        for (const wide of [false, true]) {
          // a reader's font may be wider than ours, as the one of a plain Linux is
          if (wide) await bar.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important }' });
          for (const width of [360, 390, 640, 700, 768, 880, 1024, 1280, 1366, 1920]) {
            await bar.setViewportSize({ width, height: 800 });
            // the FM view comes and goes in the frame after the resize; what is measured before it no reader sees
            const desk = width >= 1024;
            await bar.waitForFunction((on) => document.documentElement.classList.contains('fm-desk') === on, desk, { timeout: 10000 })
              .catch(() => { throw new Error(`${url} at ${width} px: the FM view did not ${desk ? 'come' : 'go'}`); });
            await bar.waitForFunction(CHARTS_FIT);
            const look = () => bar.evaluate(() => {
              const box = (e) => e.getBoundingClientRect();
              const [name, sim, form] = ['radio-name', 'sim-badge', 'goto-form'].map((id) => document.getElementById(id));
              const arrow = document.querySelector('#btn-radio > svg');
              const covered = [...document.getElementById('btn-radio').closest('nav').querySelectorAll('button, a, input')].filter((e) => {
                const b = box(e);
                if (!b.width || getComputedStyle(e).visibility === 'hidden') return false;
                return [.1, .5, .9].some((x) => !e.contains(document.elementFromPoint(b.left + b.width * x, b.top + b.height / 2)));
              }).map((e) => e.id || e.textContent.trim());
              const phone = innerWidth < 640; // there the name may end in dots, and the panel says it whole
              return { covered, cut: phone ? 0 : name.scrollWidth - name.clientWidth, over: Math.max(0, box(sim).right - box(arrow).left),
                search: !form.offsetParent || box(form).width >= 110, sideways: document.documentElement.scrollWidth - innerWidth };
            });
            const seen = await look();
            const where = `${url} at ${width} px${wide ? ', a wide font' : ''}`;
            assert.deepEqual(seen, { covered: [], cut: 0, over: 0, search: true, sideways: 0 }, `${where}: ${JSON.stringify(seen)}`);
            // a radio of one's own may have any name: it ends in dots, and still covers nothing
            const name = await bar.evaluate(() => { const e = document.getElementById('radio-name'); const was = e.textContent; e.textContent = 'A radio with a long name of its own, on the roof'; return was; });
            const long = await look();
            await bar.evaluate((was) => { document.getElementById('radio-name').textContent = was; }, name);
            assert.deepEqual([long.covered, long.over, long.sideways], [[], 0, 0], `${where}, a long name: ${JSON.stringify(long)}`);
            if (width < 640) {
              const open = (is) => bar.waitForFunction((want) => (document.getElementById('sidebar').getBoundingClientRect().right > 100) === want, is, { timeout: 5000 });
              await bar.click('#toggleSidebarMobile');
              await open(true);
              await bar.keyboard.press('Escape');
              await open(false);
            }
          }
        }
      }
    } finally { await context.close(); }
  });

  await step('CB: the arrow keys go through all 80 channels, and a click lands on one', async () => {
    const channels = require('../server/bands.json').bands.find((b) => b.id === 'cb-radio').plan.map((c) => Math.round(c.mhz * 1e6));
    assert.equal(channels.length, 80);
    await pane(page, 'tune');
    await chooseBand(page, 'cb-radio');
    const tuned = () => page.waitForFunction(() => { const { params: p, last, dial } = window.__sdr; return p.listen === dial && last.freq === p.freq && last.rate === p.rate; }).then(pictureThere);
    await page.waitForFunction(() => window.__sdr.dial === 26965000 && window.__sdr.step === 10000);
    await tuned();
    await page.evaluate(() => document.activeElement.blur());
    const dial = () => page.evaluate(() => window.__sdr.dial);
    const met = new Set([await dial()]);
    for (const [key, end] of [['ArrowLeft', 26565000], ['ArrowRight', 27405000]]) {
      for (let i = 0; i < 90 && (await dial()) !== end; i++) { await page.keyboard.press(key); met.add(await dial()); }
      assert.equal(await dial(), end, key);
      await tuned();
    }
    assert.deepEqual(channels.filter((hz) => !met.has(hz)), [], 'channels the arrows never met');
    // beside a channel, the keys and the wheel on the display go to the nearest one as well
    const beside = async (press, to) => {
      await page.fill('#goto', '26.970');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.dial === 26970000);
      await press();
      await page.waitForFunction((hz) => window.__sdr.dial === hz, to);
    };
    const key = (name) => async () => { await page.focus('#freq-display'); await page.keyboard.press(name); };
    const wheel = (by) => () => page.evaluate((deltaY) => document.getElementById('freq-display').dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })), by);
    await beside(key('ArrowUp'), 26975000);
    await beside(key('ArrowDown'), 26965000);
    await beside(wheel(-1), 26975000);
    await beside(wheel(1), 26965000);
    await tuned();
    for (const hz of channels) {
      const at = await page.evaluate((want) => {
        const box = document.getElementById('chart-spectrum').getBoundingClientRect();
        const px = (x) => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).convertToPixel({ gridIndex: 0 }, [x / 1e6, -60])[0];
        return { x: box.x + px(want), y: box.y + box.height / 2, near: 8e4 / (px(want + 1e4) - px(want)) };
      }, hz);
      await page.waitForTimeout(60); // no hand is faster: the radio refuses more than 20 tunes a second
      await page.mouse.click(at.x, at.y);
      // a signal under the pointer comes first, and it stands on a channel as well
      await page.waitForFunction(([want, by]) => Math.abs(window.__sdr.dial - want) <= by && window.__sdr.dial % 10000 === 5000, [hz, at.near + 10000])
        .catch(async () => { throw new Error(`${hz} was clicked, ${await dial()} is on the dial`); });
      await tuned();
    }
  });

  await step('a band retunes the radio, its mode and step, and the URL', async () => {
    if (!(await page.evaluate(() => !!window.__sdr.player))) await page.click('#btn-play');
    await page.waitForFunction(() => !!window.__sdr.player);
    await pane(page, 'tune');
    await chooseBand(page, 'ads-b');
    const centre = await centred(page, 'ads-b');
    assert.equal(new URLSearchParams(page.url().split('?')[1]).get('f'), (centre / 1e6).toFixed(3));
    assert.match(page.url(), /[?&]m=waveglass\.profile\.analysis\.spectrum(&|$)/, 'it is looked at: no receiver runs');
    assert.match(page.url(), /[?&]listen=1090(\.0+)?(&|$)/); // where every aircraft sends
    // a band of data is looked at, not listened to: the player stops
    await page.waitForFunction(() => !window.__sdr.player && document.getElementById('play-label').textContent === 'Listen');
    assert.equal(await page.getAttribute('#bands-list button[data-band="ads-b"]', 'aria-pressed'), 'true');
    await pane(page, 'sound');
    assert.ok(!(await page.isVisible('#in-deemph')));
    assert.equal(await page.isDisabled('#in-width'), true, 'and there is no channel to set the width of');
    await page.click('#mode-group [data-mode="am"]');
    await page.waitForFunction(() => window.__sdr.params.mode === 'am' && window.__sdr.params.listen === 1090e6);
  });

  if (MODE === 'demo') await step('a receiver of your own: the example is checked, added, received with and taken out, in this browser alone', async () => {
    const own = 'local.profile.analog.fm.voice-narrow';
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 446.1, span_mhz: 2, listen_mhz: 446.05625, mode: 'nfm' }));
    await pane(page, 'sound');
    await page.click('#btn-profiles');
    assert.match(await page.inputValue('#profile-source'), /^\/\/ /, 'the example stands there to begin with');
    await page.click('#profile-put');
    await page.waitForFunction(() => /is in/.test(document.getElementById('profile-errors').textContent), null, { timeout: 20000 });
    await page.click('#profile-close');
    await page.selectOption('#in-profile', own);
    await page.waitForFunction((id) => window.__sdr.params.profile === id && window.__sdr.params.width === 8000, own);
    const heard = await page.evaluate(() => window.WaveglassApp.AGENT.listen({ seconds: 1 }));
    assert.ok(Math.abs(heard.dominant_hz - 1000) < 6, `it hears ${heard.dominant_hz} Hz`);
    await page.click('#mode-group [data-mode="nfm"]');
    await page.waitForFunction(() => window.__sdr.params.mode === 'nfm');
    await page.click('#btn-profiles');
    await page.click(`[data-remove="${own}"]`);
    await page.waitForFunction(() => /Removed/.test(document.getElementById('profile-errors').textContent));
    await page.click('#profile-close');
    assert.equal(await page.locator(`#in-profile option[value="${own}"]`).count(), 0);
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 1092, span_mhz: 8, listen_mhz: 1090, mode: 'am' }));
  });

  await step('a sideband lies on its own side of the dial, and its far edge sets the width', async () => {
    const was = page.url();
    await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 98, span_mhz: 2, listen_mhz: 98.3, mode: 'wfm' }));
    await page.waitForFunction(() => window.__sdr.last.freq === 98e6 && window.__sdr.dial === 98.3e6);
    const drawn = () => page.evaluate(() => {
      const [a, b] = echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption().series.find((s) => s.id === 'live').markArea.data[0];
      return [a.xAxis, b.xAxis].map((mhz) => Math.round(mhz * 1e6 - window.__sdr.dial));
    });
    for (const [key, mode, at] of [['4', 'usb', [0, 2800]], ['5', 'lsb', [-2800, 0]]]) {
      if (mode === 'usb') await page.click('#mode-group [data-mode="usb"]'); else await page.keyboard.press(key);
      await page.waitForFunction((m) => window.__sdr.params.mode === m && window.__sdr.params.width === 2800, mode);
      await page.waitForFunction((n) => window.__sdr.frames > n + 1, await page.evaluate(() => window.__sdr.frames));
      assert.deepEqual(await drawn(), at, mode);
      assert.equal(await page.getAttribute('#btn-auto-receiver', 'aria-pressed'), 'false', `${mode} was picked by hand, so no band takes it back`);
      const held = await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption().graphic[0].elements.map((g) => !g.ignore));
      assert.equal(held[mode === 'usb' ? 0 : 1], false, 'the edge on the dial is the dial');
    }
    // its far edge is dragged: the channel becomes as wide as the edge is far from the dial
    await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum'))
      .dispatchAction({ type: 'dataZoom', startValue: window.__sdr.dial / 1e6 - 0.01, endValue: window.__sdr.dial / 1e6 + 0.01 }));
    await page.waitForFunction((n) => window.__sdr.frames > n + 2, await page.evaluate(() => window.__sdr.frames));
    await page.locator('#chart-spectrum').scrollIntoViewIfNeeded();
    const box = await page.locator('#chart-spectrum').boundingBox();
    const [from, to, y] = await page.evaluate(() => {
      const c = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
      const at = (hz) => c.convertToPixel({ gridIndex: 0 }, [(window.__sdr.dial + hz) / 1e6, -60]);
      return [at(-2800)[0], at(-3800)[0], at(0)[1]];
    });
    await page.mouse.move(box.x + from, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + to, box.y + y, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(() => Math.abs(window.__sdr.params.width - 3800) <= 200);
    assert.deepEqual(await page.$eval('#in-step', (el) => [el.value, el.selectedOptions[0]?.textContent]), ['100', 'step 100 Hz']);
    await pane(page, 'sound');
    await page.locator('#in-width').fill('2000');
    await page.waitForFunction(() => window.__sdr.params.width === 2000);
    await page.waitForFunction(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getOption().series.find((s) => s.id === 'live').markArea.data[0][0].xAxis < window.__sdr.dial / 1e6 - 0.0019);
    // and it is heard: the carrier of the AM station, 1 kHz above the dial, is a tone in the upper sideband
    if (simulated) {
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 124.2, span_mhz: 2, listen_mhz: 124.449, mode: 'usb' }));
      await page.waitForFunction(() => window.__sdr.params.mode === 'usb' && window.__sdr.params.listen === 124449000);
      await listenAndHear(1000, 'the upper sideband of 124.449 MHz');
      // a click beside the station tunes to the place clicked, not to the station: on either side its carrier is
      // then a tone as high as the click was far from it
      for (const [mode, at] of [['usb', 124449000], ['lsb', 124451000]]) {
        await page.evaluate((m) => window.WaveglassApp.AGENT.tune({ freq_mhz: 124.2, span_mhz: 2, listen_mhz: 124.443, mode: m }), mode);
        await page.waitForFunction((m) => window.__sdr.params.mode === m && window.__sdr.dial === 124443000 && window.__sdr.last.listen === 124443000, mode);
        await page.waitForFunction(() => window.__sdr.signals.some((x) => Math.abs(x.hz - 124450000) <= 1000 && x.live), null, { timeout: 20000 });
        await page.evaluate(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).dispatchAction({ type: 'dataZoom', startValue: 124.44, endValue: 124.46 }));
        await page.locator('#chart-spectrum').scrollIntoViewIfNeeded();
        const plot = await page.locator('#chart-spectrum').boundingBox();
        const [x, height] = await page.evaluate((hz) => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).convertToPixel({ gridIndex: 0 }, [hz / 1e6, -60]), at);
        await page.mouse.click(plot.x + x, plot.y + height);
        await page.waitForFunction((hz) => Math.abs(window.__sdr.params.listen - hz) <= 100 && window.__sdr.params.listen % 100 === 0, at)
          .catch(async (e) => { throw new Error(`a click at ${at} in ${mode} tuned to ${await page.evaluate(() => window.__sdr.params.listen)}: ${e.message}`); });
        await listenAndHear(Math.abs(124450000 - await page.evaluate(() => window.__sdr.params.listen)), `${mode} where it was clicked`);
      }
      // the key for the next signal stops beside its peak, on the side where a carrier would stand, and says that the ear does the rest
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 124.2, span_mhz: 2, listen_mhz: 124.3, mode: 'lsb' }));
      await page.waitForFunction(() => window.__sdr.dial === 124300000 && window.__sdr.last.listen === 124300000 && window.__sdr.signals.some((x) => Math.abs(x.hz - 124450000) <= 1000));
      await page.locator('#spectrum-title').click();
      await page.keyboard.press(']');
      await page.waitForFunction(() => window.__sdr.params.listen >= 124449500 && window.__sdr.params.listen <= 124451500);
      await page.waitForFunction(() => !document.getElementById('tune-error').classList.contains('hidden') && /by ear/.test(document.getElementById('tune-error').textContent));
      await page.waitForFunction(() => { const on = document.querySelector('#signals-list button[aria-pressed="true"]'); return on && Math.abs(on.dataset.listen - 124450000) <= 1000; });
    }
    // the page opened without a link goes on where it was, with the step of a sideband
    if (MODE === 'demo') {
      await page.goto(was.split('?')[0]);
      await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.params.mode === 'lsb', null, { timeout: 20000 });
      assert.equal(await page.inputValue('#in-step'), '100');
    }
    await page.goto(was);
    await page.waitForFunction(() => window.__sdr && window.__sdr.last, null, { timeout: 20000 });
  });

  await step('the URL survives a reload', async () => {
    await page.locator('#in-width').fill('6000');
    await page.waitForFunction(() => window.__sdr.params.width === 6000);
    assert.match(page.url(), /[?&]bw=6(&|$)/);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('in-freq').value === '1092.000');
    assert.equal(await page.evaluate(() => window.__sdr.params.mode), 'am');
    assert.equal(await page.inputValue('#in-step'), '25000');
    await page.waitForFunction(() => window.__sdr.params.width === 6000 && document.getElementById('out-width').textContent === '6 kHz');
  });

  await step('memories survive a reload and recall their mode and step; the cross forgets one', async () => {
    // the step it was kept with, and for a memory from before steps were kept its mode's own
    for (const [step, shown] of [[50000, '50000'], [undefined, '100000']]) {
      await page.evaluate((s) => {
        const list = JSON.parse(localStorage.getItem('waveglass.memories'));
        list[0].step = s;
        localStorage.setItem('waveglass.memories', JSON.stringify(list));
      }, step);
      await pane(page, 'memories');
      await page.click('#memories-list button[data-recall]');
      await page.waitForFunction((v) => window.__sdr.params.mode === 'wfm' && document.getElementById('in-step').value === v, shown);
    }
    const mem = await page.$eval('#memories-list button[data-recall]', (b) => ({ hz: parseInt(b.dataset.recall, 10), mode: b.dataset.mode }));
    assert.equal(mem.mode, 'wfm');
    await page.click(`#memories-list button[data-recall="${mem.hz}"]`);
    await page.waitForFunction((hz) => window.__sdr.params.mode === 'wfm' && window.__sdr.params.listen === hz, mem.hz, { timeout: 15000 });
    assert.equal(await page.inputValue('#in-step'), '100000');
    await pane(page, 'sound');
    assert.ok(await page.isVisible('#in-deemph'));
    await pane(page, 'memories');
    await page.click(`#memories-list button[data-forget="${mem.hz}"]`);
    await page.waitForSelector('#memories-list button[data-recall]', { state: 'detached' });
    assert.ok(await page.isVisible('#memories-empty'));
  });

  await step('a station keeps the settings of its receiver, and a recall sets them again', async () => {
    const was = page.url();
    const set = (k, v) => page.waitForFunction(([name, value]) => (window.__sdr.params.parameters || window.__sdr.params)[name] === value, [k, v]);
    const box = (k) => page.locator(`#receiver-settings [data-parameter="${k}"]`);
    try {
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 446, span_mhz: 2, listen_mhz: 446.00625, mode: 'nfm' }));
      await page.waitForFunction(() => window.__sdr.params.mode === 'nfm' && window.__sdr.dial === 446006250);
      await page.click('#btn-settings');
      const usual = Number(await box('audio_cut').inputValue());
      await box('audio_cut').fill('3000');
      await box('audio_cut').press('Enter');
      await set('audio_cut', 3000);
      await page.click('#btn-settings-keep');
      assert.match(await page.textContent('#settings-kept'), /446\.006 MHz/);
      await page.click('#btn-settings-reset');
      await set('audio_cut', usual);
      await page.keyboard.press('Escape');
      assert.equal(await page.isVisible('#receiver-settings'), false);
      await pane(page, 'memories');
      await page.click('#memories-list [data-recall="446006250"][data-mode="nfm"]');
      await set('audio_cut', 3000);
      await page.click('#memories-list [data-forget="446006250"][data-mode="nfm"]');
      // kept under Auto: the receiver of the frequency, with what was moved off its own, and Auto stays on
      await page.click('#btn-auto-receiver');
      await page.waitForFunction(() => !window.__sdr.hand && window.__sdr.params.mode === 'nfm');
      await page.click('#btn-settings');
      await box('audio_cut').fill('2800');
      await box('audio_cut').press('Enter');
      await set('audio_cut', 2800);
      await page.click('#btn-settings-keep');
      await page.keyboard.press('Escape');
      const auto = await page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.memories')).find((m) => m.hz === 446006250));
      assert.deepEqual([auto.hand, auto.parameters], [false, { audio_cut: 2800 }]);
      // a voltage that was on when it was kept is said and not turned on, by a radio that has such a switch
      const powers = await page.evaluate(() => (window.__sdr.limits.switches || []).filter((s) => s.powers_antenna).map((s) => s.id));
      await page.evaluate((ids) => {
        const list = JSON.parse(localStorage.getItem('waveglass.memories'));
        list.find((m) => m.hz === 446006250).powers = ids;
        localStorage.setItem('waveglass.memories', JSON.stringify(list));
      }, powers);
      await page.click('#mode-group [data-mode="am"]');
      await page.waitForFunction(() => window.__sdr.params.mode === 'am' && window.__sdr.hand);
      await pane(page, 'memories');
      await page.click('#memories-list [data-recall="446006250"][data-mode="nfm"]');
      await set('audio_cut', 2800);
      assert.deepEqual(await page.evaluate(() => [window.__sdr.params.mode, window.__sdr.hand]), ['nfm', false]);
      if (powers.length) {
        await page.waitForFunction(() => /was on when this station was kept/.test(document.getElementById('tune-error').textContent));
        assert.ok(await page.evaluate((ids) => ids.every((k) => !(window.__sdr.params.switches || window.__sdr.params)[k]), powers));
      }
      await page.click('#memories-list [data-forget="446006250"][data-mode="nfm"]');
    } finally {
      await forget(page, 446006250);
      await page.goto(was);
      await page.waitForFunction(() => window.__sdr && window.__sdr.last, null, { timeout: 20000 });
    }
  });

  await step('maximize fills the viewport, Escape restores and returns focus', async () => {
    await page.waitForFunction(() => window.__sdr.frames >= 3, null, { timeout: 15000 });
    await page.click('#btn-max');
    assert.match(page.url(), /[?&]max=1/);
    await page.waitForFunction(() => echarts.getInstanceByDom(document.getElementById('chart-spectrum')).getWidth() > 1400);
    await page.keyboard.press('Escape');
    assert.doesNotMatch(page.url(), /[?&]max=1/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-max');
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.getElementById('frame-spectrum').classList.contains('viz-max'));
    await page.keyboard.press('Escape');
  });

  await afresh('with deep links');
  await step('a deep link opens maximized', async () => {
    await page.goto(URL + '?f=1090.000&sr=8&m=am&max=1');
    await page.waitForFunction(() => document.getElementById('frame-spectrum').classList.contains('viz-max'));
    await page.keyboard.press('Escape');
  });

  await step('a link with a width outside its mode\'s range opens at the nearest width the mode takes', async () => {
    await page.goto(URL + '?f=446.000&sr=8&m=nfm&bw=150');
    await page.waitForFunction(() => window.__sdr.params && window.__sdr.params.mode === 'nfm' && window.__sdr.params.width === 16000);
    assert.equal(await page.isVisible('#tune-error'), false);
    assert.equal(await page.textContent('#out-width'), '16 kHz');
    assert.match(page.url(), /[?&]bw=16(&|$)/);
  });

  await step('a bad tune is refused and the form shows the reason', async () => {
    try {
      if (MODE !== 'demo') {
        const res = await page.evaluate(async () => {
          const r = await fetch('api/tune', { method: 'POST', body: JSON.stringify({ freq: 10 }) });
          return { status: r.status, body: await r.json() };
        });
        provoked400();
        assert.equal(res.status, 400);
        assert.match(res.body.error, /freq/);
      }
      await pane(page, 'radio');
      await page.fill('#in-freq', '9000');
      await page.click('#tune-form button[type="submit"]');
      await page.waitForSelector('#tune-error:not(.hidden)');
      provoked400();
      assert.match(await page.textContent('#tune-error'), /freq must be within/);
      const seen = consoleErrors.filter((m) => /status of 400/.test(m));
      assert.equal(seen.length, expected400s, `expected ${expected400s} logged 400s, saw ${seen.length}`);
    } finally {
      // the provoked 400s are this step's to judge; "no console errors" never counts them twice
      for (const m of consoleErrors.filter((e) => /status of 400/.test(e))) consoleErrors.splice(consoleErrors.indexOf(m), 1);
    }
  });

  await step('pause stops frames, resume restarts them', async () => {
    await page.click('#btn-pause');
    assert.match(await page.textContent('#conn-badge'), /paused/);
    const before = await page.evaluate(() => window.__sdr.frames);
    await page.click('#btn-pause');
    await page.waitForFunction((n) => window.__sdr.frames > n + 3, before, { timeout: 15000 });
  });

  await step('? opens the shortcuts dialog, generated from the same table as the handler', async () => {
    await page.locator('#spectrum-title').click();
    await page.keyboard.press('Shift+Slash');
    await page.waitForSelector('#shortcuts-modal:not(.hidden)');
    const rows = await page.$$eval('#shortcuts-list dt', (d) => d.length);
    assert.ok(rows >= 10, `${rows} shortcuts listed`);
    await page.click('#shortcuts-modal [data-modal-hide]');
    await page.waitForSelector('#shortcuts-modal.hidden', { state: 'attached' });
  });

  await step('dark mode re-themes the charts without errors', async () => {
    await page.click('#theme-toggle');
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `${TAG}-dark.png`) });
    await page.click('#theme-toggle');
  });

  if (MODE !== 'live') {
    const usbLog = () => page.evaluate(() => window.__fakeHackrf.log.filter((e) => e.dir));
    // what the page says of the receiver on USB: its row's reason or line, else the message under the list
    const usbSays = () => page.evaluate(() => {
      const li = document.querySelector('[data-local^="hackrf-"]')?.closest('li');
      const t = (e) => (e ? e.textContent : '');
      return { asked: t(document.getElementById('add-state')), said: t(document.getElementById('local-state')), why: t(li?.querySelector('[data-why]')), about: t(li?.querySelector('[data-about]')), word: t(li?.querySelector('[data-word]')) };
    });
    const usbState = async (re, where) => {
      const end = Date.now() + 15000;
      for (;;) {
        const s = await usbSays();
        if (re.test(s[where])) return;
        if (Date.now() > end) throw new Error(`the page says ${JSON.stringify(s)}, expected ${where} ${re}`);
        await page.waitForTimeout(50);
      }
    };
    const usbOpen = async () => { await press(page, 'hackrf'); await usbState(/^HackRF One · firmware/, 'about'); };
    const le = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
    const tuneForm = (fill) => fillTuneForm(page, fill);

    await step('a HackRF over WebUSB: opened by a click, tuned with libhackrf\'s requests, its spectrum drawn here', async () => {
      if (await page.evaluate(() => !!window.__sdr.player)) await page.click('#btn-play');
      await page.evaluate(() => { window.__fakeHackrf.log.length = 0; });
      await kind(page, 'hackrf', 'usb');
      const its = JSON.parse(await page.textContent('#drivers')).hackrf;
      assert.deepEqual(await page.$$eval('#add-params [data-param]', (l) => l.map((e) => e.dataset.param)), ['start-rate', ...[...its.gains, ...its.switches].map((x) => x.id)], 'its own settings, from its record');
      await page.fill('#add-lna-number', '16');
      await page.press('#add-lna-number', 'Tab');
      await page.click('#add-connect');
      await usbState(/^HackRF One · firmware 2024\.02\.1 \(fake\)$/, 'about');
      await agree(page, 'HackRF', 'in use');
      assert.match(await page.textContent('#page-title'), /^HackRF One \(USB\) on this computer$/);
      assert.equal(await page.isHidden('#demo-banner'), true, 'a real radio is no simulation');
      await pane(page, 'sound');
      assert.equal(await page.isHidden('#rx-where-row'), true, 'the receiver runs here');
      assert.deepEqual((await row(page, 'hackrf')).acts, ['disconnect']);
      let log = await usbLog();
      assert.deepEqual([log[6].index, log[7].index, log[8].value], [16, 20, 0], 'it starts with what was set before it was connected');
      // board and firmware, the radio stopped, then rate, filter (after the rate), frequency, gains
      assert.deepEqual(log.slice(0, 9).map((e) => e.request), [14, 15, 1, 6, 7, 16, 19, 20, 17]);
      assert.equal(log[2].value, 0);
      assert.deepEqual(log[3].data, [...le(8e6), ...le(1)], '8 MS/s, divider 1');
      assert.equal(log[4].value | (log[4].index << 16), 6e6, 'the widest filter within 75 % of the rate');
      await page.waitForFunction(() => window.__fakeHackrf.radio.mode === 1, null, { timeout: 5000 });
      // a centre near the station, at a rate the test machine keeps up with
      await tuneForm({ 'in-freq': '99.000', 'in-rate': 2000000, 'in-fft': 2048 });
      await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.source === 'usb' && window.__sdr.last.freq === 99e6
        && window.__sdr.last.rate === 2e6 && window.__sdr.last.fft === 2048, null, { timeout: 15000 });
      log = await usbLog();
      const has = (r, test) => log.some((e) => e.request === r && test(e));
      assert.ok(has(16, (e) => e.data.join() === [...le(99), ...le(0)].join()), 'SET_FREQ 99 MHz + 0 Hz');
      assert.ok(has(6, (e) => e.data.join() === [...le(2e6), ...le(1)].join()), 'SAMPLE_RATE_SET 2 MS/s');
      assert.ok(has(7, (e) => (e.value | (e.index << 16)) === 1750000), 'the narrowest filter: none fits 1.5 MHz');
      const last = await page.evaluate(() => window.__sdr.last);
      // a WFM station's strongest lines lie within its deviation, not on the carrier
      assert.ok(last.peaks.some((p) => Math.abs(p.hz - 99.5e6) < 60e3), `the station at 99.5 MHz: ${JSON.stringify(last.peaks.map((p) => p.hz))}`);
      assert.ok(last.db.length === 1024 && last.averages >= 1);
      // receive only: never the transceiver's transmit mode, never a request outside the receiver's
      assert.ok(log.every((e) => [1, 6, 7, 14, 15, 16, 17, 19, 20].includes(e.request) && !(e.request === 1 && e.value > 1)));
    });

    await step('the HackRF\'s station is demodulated in this browser: its tone, SNR and cost', async () => {
      await page.click('#mode-group button[data-mode="wfm"]'); // an earlier step left another mode
      await page.waitForFunction(() => window.__sdr.params.mode === 'wfm');
      await page.fill('#goto', '99.5');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 99.5e6);
      await listenAndHear(1000, 'USB WFM');
      await page.waitForFunction(() => /^this browser · \d+ % · \d+\.\d\d MB\/s from USB · \d+ dropped$/.test(document.getElementById('rx-cost').textContent),
        null, { timeout: 10000 }).catch(async () => { throw new Error(`rx-cost reads "${await page.textContent('#rx-cost')}"`); });
      const mbs = parseFloat((await page.textContent('#rx-cost')).split('·')[2]);
      assert.ok(mbs > 3 && mbs < 5, `2 MS/s of 8-bit IQ is 4 MB/s, read ${mbs}`);
      await page.waitForFunction(() => /dB$/.test(document.getElementById('quality-snr').textContent), null, { timeout: 10000 })
        .catch(async () => { throw new Error(`quality-snr reads "${await page.textContent('#quality-snr')}", local ${JSON.stringify(await page.evaluate(() => [window.__sdr.local, window.__sdr.params]))}`); });
      const snr = await page.evaluate(() => window.__sdr.snr);
      assert.ok(snr > 20, `a clean station: SNR ${snr}`);
      const rx = await page.evaluate(() => window.WaveglassApp.AGENT.receiver());
      assert.equal(rx.demodulated_in, 'browser');
      assert.match(await page.textContent('#station-list'), /wasm in a Worker, in this browser/);
      assert.match(await page.textContent('#station-list'), /webusb|HackRF One \(USB\)/);
      // gains and the amplifier, on the chips' steps
      await tuneForm({ 'in-lna': 16, 'in-vga': 30, 'in-amp': true });
      await page.waitForFunction(() => window.__fakeHackrf.radio.lna === 16 && window.__fakeHackrf.radio.vga === 30
        && window.__fakeHackrf.radio.amp === 1, null, { timeout: 5000 });
      // the explain view names the arrangement, and the hardware guide opens on this radio's settings
      await page.click('#btn-explain');
      await page.waitForFunction(() => document.getElementById('explain-where').textContent === 'A HackRF over WebUSB.');
      assert.match(await page.getAttribute('#explain-guides a[data-entity="guide:topology"]', 'href'), /#\?mode=webusb$/);
      await page.waitForFunction(() => /#\?src=usb&rate=2000000&fft=\d+&lna=16&vga=30&amp=1$/
        .test(document.querySelector('#explain-guides a[data-entity="guide:hardware"]').href), null, { timeout: 5000 });
      await page.click('#explain-close');
      // the tuning is checked as the server checks it: a listen outside the band is refused, and a
      // centre that leaves the station outside ends the listening
      const refusal = await page.evaluate(() => window.__sdr.src.tune({ listen: 50e6 }).then(() => 'accepted', (e) => e.message));
      assert.match(refusal, /^listen must lie inside the tuned band/);
      await tuneForm({ 'in-freq': '105.000' });
      await page.waitForFunction(() => window.__sdr.params.freq === 105e6 && window.__sdr.params.listen === 0, null, { timeout: 5000 });
      if (await page.evaluate(() => !!window.__sdr.player)) await page.click('#btn-play'); // stop listening
    });

    await step('the HackRF on USB is corrected where it is tuned and nowhere else, and this browser keeps it by its serial number', async () => {
      const stands = () => page.evaluate(() => [window.__fakeHackrf.radio.freq, window.__sdr.params.freq, window.__sdr.params.ppm]);
      await tuneForm({ 'in-freq': '100.000' });
      await page.waitForFunction(() => window.__sdr.params.freq === 100e6 && window.__fakeHackrf.radio.freq === 100e6);
      await page.fill('#in-ppm', '20');
      await page.press('#in-ppm', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.ppm === 20);
      assert.deepEqual(await stands(), [100002000, 100e6, 20]);
      await tuneForm({ 'in-freq': '105.000' });
      await page.waitForFunction(() => window.__sdr.params.freq === 105e6);
      assert.deepEqual(await stands(), [105002100, 105e6, 20]);
      const kept = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('waveglass.state')).data.crystals));
      assert.deepEqual(await kept(), [20]);
      await page.fill('#in-ppm', '0');
      await page.press('#in-ppm', 'Tab');
      await page.waitForFunction(() => window.__sdr.params.ppm === 0);
      assert.deepEqual([await stands(), await kept()], [[105e6, 105e6, 0], [0]]);
    });

    await step('a handheld off its frequency is followed and heard, and the tone under its voice is named', async () => {
      await page.evaluate(() => { window.__fakeHackrf.set({ voice: { hz: 145.5015e6, tone: 88.5 } }); return window.WaveglassApp.AGENT.tune({ freq_mhz: 145.3, span_mhz: 2, listen_mhz: 145.5, mode: 'nfm' }); });
      await page.waitForFunction(() => window.__sdr.last.freq === 145.3e6 && window.__sdr.params.mode === 'nfm' && window.__sdr.params.listen === 145.5e6);
      await pane(page, 'sound');
      const said = (re) => page.waitForFunction((x) => new RegExp(x).test(document.getElementById('smeter-text').textContent), re, { timeout: 20000 })
        .catch(async () => { throw new Error(`the signal reads "${await page.textContent('#smeter-text')}", not ${re}: ${JSON.stringify(await page.evaluate(() => window.__sdr.last.channel))}`); });
      const set = async (name, v) => { await page.fill(`#in-${name}`, String(v)); await page.press(`#in-${name}`, 'Tab'); await page.waitForFunction(([k, x]) => window.__sdr.params.parameters[k] === x, [name, v]); };
      const follow = (hz) => set('afc', hz);
      const usual = await page.inputValue('#in-afc');
      await follow(2500);
      await listenAndHear(1000, 'followed');
      await said('follows \\+1[.,\\s]?[45]\\d\\d Hz.*tone 88\\.5 Hz');
      assert.ok(await page.evaluate(() => window.__sdr.last.channel.open), 'its voice opened the squelch');
      // not followed, it is only said how far off it is
      await follow(0);
      await said('carrier \\+1[.,\\s]?[45]\\d\\d Hz.*tone 88\\.5 Hz');
      await follow(Number(usual));
      // the tone is named only while the reader wants it
      for (const named of [false, true]) {
        await page.click('label:has(#in-ctcss)');
        await page.waitForFunction((on) => { const { params, last } = window.__sdr; return params.parameters.ctcss === on && last.channel && last.channel.off !== null && last.channel.tone === (on ? 88.5 : null); }, named, { timeout: 20000 });
        await page.waitForFunction((on) => { const t = document.getElementById('smeter-text').textContent; return /follows/.test(t) && /tone 88\.5 Hz/.test(t) === on; }, named, { timeout: 10000 });
      }
      // the voice ends, and the squelch stays open as long as it was told to
      const hang = Number(await page.inputValue('#in-hang'));
      await page.evaluate(() => { // what the receiver in its Worker is told last
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (data, ...rest) {
          if (data.plan) window.__told = data.plan.how.values;
          return post.call(this, data, ...rest);
        };
        window.__untold = () => { Worker.prototype.postMessage = post; };
      });
      const closes = async (ms) => {
        await set('hang', ms);
        await page.evaluate(() => { window.__fakeHackrf.set({ voice: { hz: 145.5015e6, tone: 88.5 } }); });
        // another hang is another squelch, and only one that heard the voice holds it: it is told, then the readings of
        // ten frames in a row say that it is open, more than blocks of the squelch before can wait on their way
        await page.waitForFunction((x) => window.__told && window.__told.hang === x, ms, { timeout: 20000 });
        await page.evaluate(() => { window.__heard = { seq: window.__sdr.last.seq, open: 0 }; });
        await page.waitForFunction(() => {
          const { last } = window.__sdr;
          const { seq, open } = window.__heard;
          if (last.seq !== seq) window.__heard = { seq: last.seq, open: last.channel && last.channel.open && last.channel.tone === 88.5 ? open + 1 : 0 };
          return window.__heard.open >= 10;
        }, null, { timeout: 20000 });
        return page.evaluate(() => new Promise((done, late) => {
          const from = performance.now();
          window.__fakeHackrf.set({ voice: null });
          const poll = setInterval(() => {
            const { channel } = window.__sdr.last;
            const took = performance.now() - from;
            if (channel && channel.open === false) { clearInterval(poll); done(took); } else if (took > 20000) { clearInterval(poll); late(new Error('the squelch never closed')); }
          }, 20);
        }));
      };
      const [long, short] = [await closes(3000), await closes(0)];
      assert.ok(long >= 2900 && long - short > 1000, `closed after ${long.toFixed(0)} ms with 3000, after ${short.toFixed(0)} with 0`);
      await page.evaluate(() => window.__untold());
      await set('hang', hang);
      await page.waitForSelector('#squelch-why', { state: 'visible', timeout: 10000 });
      await page.click('#btn-play');
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 105, span_mhz: 2, listen_mhz: 0, mode: 'wfm' }));
      await page.waitForFunction(() => window.__sdr.last.freq === 105e6);
    });

    await step('packages with expressions decide in this page: who is heard, also after their interpreter did not come, and where the floor lies', async () => {
      const own = async (file) => { // read first, then taken; kept in this browser
        await page.click('#btn-profiles');
        await page.fill('#profile-source', fs.readFileSync(path.join(__dirname, '../docs/examples/profiles', file), 'utf8'));
        await page.click('#profile-put');
        await page.waitForFunction(() => /They only compute/.test(document.getElementById('profile-errors').textContent), null, { timeout: 20000 });
        await page.click('#profile-put');
        await page.waitForFunction(() => /is in/.test(document.getElementById('profile-errors').textContent), null, { timeout: 20000 });
        await page.click('#profile-close');
      };
      const speaks = (tone) => page.evaluate((hz) => { window.__fakeHackrf.set({ voice: { hz: 145.5e6, tone: hz } }); }, tone);
      const reads = (open, tone) => page.waitForFunction(([o, t]) => { const { channel } = window.__sdr.last; return channel && channel.open === o && channel.tone === t; }, [open, tone], { timeout: 20000 })
        .catch(async () => { throw new Error(`not ${open} at ${tone} Hz: ${JSON.stringify(await page.evaluate(() => window.__sdr.last.channel))}`); });
      const [group, flat] = ['local.profile.analog.fm.our-group', 'local.profile.analysis.flat-floor'];
      await pane(page, 'sound');
      await own('only-our-group.rhai');
      await own('one-flat-floor.rhai');
      await speaks(123);
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 145.3, span_mhz: 2, listen_mhz: 145.5, mode: 'nfm' }));
      await page.waitForFunction(() => window.__sdr.last.freq === 145.3e6 && window.__sdr.params.mode === 'nfm' && window.__sdr.params.listen === 145.5e6);
      await listenAndHear(1000, 'another group');
      // its interpreter does not come: the usual decision stands, and another group is still heard
      let asked = 0;
      const gone = (route) => { asked += 1; return route.fulfill({ status: 503, body: '' }); };
      await page.route('**/rhai.wasm', gone);
      await page.selectOption('#in-profile', group);
      await page.waitForFunction((id) => window.__sdr.params.profile === id, group);
      assert.match(await page.evaluate(() => window.WaveglassDsp.rules().then(() => 'it came', (e) => e.message)), /did not load \(rhai\.wasm: 503\)/);
      assert.ok(asked >= 3, `asked ${asked} times`);
      await reads(true, 123);
      assert.equal(await page.textContent('#squelch-rule'), 'by a rule');
      // and the page says which decision stands, and why
      await page.waitForFunction(() => /^The rule is not followed: a part of this page did not load \(rhai\.wasm: 503\).*The usual decision stands\.$/.test(document.getElementById('rules-wrong').textContent), null, { timeout: 20000 });
      // the next setting asks for it again: now only this group opens the squelch
      await page.unroute('**/rhai.wasm', gone);
      for (const m of consoleErrors.filter((e) => /status of 503/.test(e))) consoleErrors.splice(consoleErrors.indexOf(m), 1);
      await page.fill('#in-hang', '300');
      await page.press('#in-hang', 'Tab');
      await reads(false, 123);
      await speaks(88.5);
      await reads(true, 88.5);
      await listenAndHear(1000, 'our group');
      await page.waitForFunction(() => document.getElementById('rules-wrong').textContent === '');
      await page.click('#btn-play');
      // a floor of its own: one number where the radio's own is a curve
      const floors = () => page.evaluate(() => new Set(window.__sdr.last.floors).size);
      assert.ok(await floors() > 1, 'a curve until then');
      await page.selectOption('#in-profile', flat);
      await page.waitForFunction((id) => { const { params, last } = window.__sdr; return params.profile === id && last.rules && last.rules.for.join() === 'floor' && !last.rules.wrong && new Set(last.floors).size === 1; }, flat, { timeout: 20000 });
      await page.click('#mode-group [data-mode="nfm"]');
      await page.waitForFunction(() => window.__sdr.params.mode === 'nfm' && !window.__sdr.last.rules && new Set(window.__sdr.last.floors).size > 1);
      await page.click('#btn-profiles');
      for (const id of [group, flat]) {
        await page.click(`[data-remove="${id}"]`);
        await page.waitForSelector(`[data-remove="${id}"]`, { state: 'detached' });
      }
      await page.click('#profile-close');
      await page.evaluate(() => { window.__fakeHackrf.set({ voice: null }); return window.WaveglassApp.AGENT.tune({ freq_mhz: 105, span_mhz: 2, listen_mhz: 0, mode: 'wfm' }); });
      await page.waitForFunction(() => window.__sdr.last.freq === 105e6);
    });

    await step('a receiver that cannot be loaded is said, and the next press brings the sound', async () => {
      await tuneForm({ 'in-freq': '99.000' });
      await page.fill('#goto', '99.5');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 99.5e6 && !window.__sdr.player);
      await page.evaluate(() => { // the next receiver is handed a module that holds no receiver
        const post = Worker.prototype.postMessage;
        const empty = WebAssembly.compile(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
        Worker.prototype.postMessage = function (data, ...rest) {
          if (!data.module || !data.plan) { post.call(this, data, ...rest); return; }
          Worker.prototype.postMessage = post;
          empty.then((module) => post.call(this, { ...data, module }, ...rest));
        };
      });
      await page.locator('#spectrum-title').click();
      await page.keyboard.press('Space');
      await page.locator('#tune-error', { hasText: /^audio stopped: the receiver could not be loaded: ./ }).waitFor();
      await page.waitForFunction(() => !window.__sdr.player && document.getElementById('radio-state').textContent === 'stopped');
      assert.deepEqual(await page.evaluate(() => { const b = document.getElementById('btn-play'); return [document.getElementById('play-label').textContent, b.getAttribute('aria-pressed'), b.disabled]; }), ['Listen', 'false', false]);
      await page.waitForTimeout(500);
      assert.equal(await page.isVisible('#tune-error'), true, 'the reason stays');
      await listenAndHear(1000, 'USB WFM after a receiver that could not be loaded');
      assert.equal(await page.isVisible('#tune-error'), false);
      await page.click('#btn-play');
      await tuneForm({ 'in-freq': '105.000' });
      await page.waitForFunction(() => window.__sdr.last.freq === 105e6 && window.__sdr.params.listen === 0 && !window.__sdr.player, null, { timeout: 15000 });
    });

    await step('a HackRF on USB hears the devices of the band, read in this page', async () => {
      await page.evaluate(() => {
        const { runs } = JSON.parse(document.getElementById('protocols-data').textContent).protocols.find((p) => p.id === 'nexus-th').example;
        window.__fakeHackrf.set({ keys: { hz: 433.92e6, runs, every_s: 2 } });
      });
      assert.equal(await page.evaluate(() => window.__sdr.last.devices), null, 'no such device sends at 105 MHz');
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 434, span_mhz: 2, mode: 'nfm' }));
      await page.waitForFunction(() => window.__sdr.last.devices && window.__sdr.last.devices.devices.length === 1, null, { timeout: 30000 });
      const [d] = await page.evaluate(() => window.__sdr.last.devices.devices);
      assert.deepEqual(d.values, { channel: 2, temperature: -1.2, humidity: 63, battery_ok: true });
      // another centre and another rate: the receiver follows
      await page.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 433.8 }));
      await page.waitForFunction((n) => window.__sdr.last.freq === 433.8e6 && window.__sdr.last.devices.devices[0].readings > n, d.readings, { timeout: 30000 });
      // a gain alone: the stream goes on without a gap
      const { lna, n } = await page.evaluate(() => ({ lna: window.__sdr.params.lna, n: window.__sdr.last.devices.devices[0].readings }));
      for (const db of [lna === 32 ? 24 : 32, lna]) await page.evaluate((v) => window.__sdr.src.tune({ lna: v }), db);
      await page.waitForFunction((was) => window.__sdr.last.devices.devices[0].readings > was, n, { timeout: 30000 });
      const mine = await page.evaluate(() => window.__sdr.last.devices);
      if (!mine.lost) assert.equal(mine.gaps, 0, 'another gain is no loss'); // a page that is too slow drops blocks itself
    });

    await step('a receiver of devices that fails is said, and the next block is heard by a new one', async () => {
      const heard = await page.evaluate(async () => {
        const { protocols } = JSON.parse(document.getElementById('protocols-data').textContent);
        protocols.push({ ...protocols[0], id: 'narrow', radio: { kind: 'ook', mhz: 400, within: 0 } }); // no width asked for: a span no receiver works at is handed over
        const ear = window.WaveglassDevices.apart(await window.WaveglassDsp.module(), protocols);
        const until = async (what) => { for (let i = 0; i < 200 && !what(); i += 1) await new Promise((r) => setTimeout(r, 50)); };
        const told = [];
        const iq = new Int8Array(4096);
        for (let i = 0; i < 20; i += 1) { // more than may wait: each is answered
          ear.offer(iq, 2, 400e6); // two samples a second: no receiver works at that
          await until(() => ear.heard(2, 400e6).error);
          await new Promise((r) => setTimeout(r, 5));
        }
        told.push(ear.heard(2, 400e6).error);
        await until(() => { ear.offer(iq, 2e6, 433.92e6); return !ear.heard(2e6, 433.92e6).error; });
        told.push(ear.heard(2e6, 433.92e6).error);
        ear.close();
        return told;
      });
      assert.deepEqual(heard, ['no device receiver at 2 samples a second', undefined]);
    });

    await step('a block lost on its way is said, and the devices are heard on', async () => {
      // a page that is too slow drops blocks itself, and says so: it may have some before this one
      const { gaps, lost: own, devices: [{ readings }] } = await page.evaluate(() => window.__sdr.last.devices);
      if (!own) assert.equal(gaps, 0, 'a retune is no loss');
      await page.click('#tab-devices');
      await page.waitForFunction(() => /^Bursts heard: \d+, read: \d+/.test(document.querySelector('#panel-devices > p:last-of-type').textContent));
      await page.evaluate(() => { // the next block for the devices' Worker never arrives there
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (data, ...rest) {
          if (data.first === undefined) return post.call(this, data, ...rest);
          Worker.prototype.postMessage = post;
          return undefined;
        };
      });
      await page.waitForFunction(([g, n]) => { const d = window.__sdr.last.devices; return d.gaps > g && d.missing_s > 0 && d.devices[0].readings > n; }, [gaps, readings], { timeout: 30000 });
      const after = await page.evaluate(() => window.__sdr.last.devices);
      if (!after.lost) assert.equal(after.gaps, 1);
      // the panel is painted after the frame that says it: on a slow computer the text of the frame before still stood
      const lost = /samples lost [1-9]\d* times: a transmission cut there counts as two/;
      await page.waitForFunction((re) => new RegExp(re).test(document.querySelector('#panel-devices > p:last-of-type').textContent), lost.source, { timeout: 10000 }).catch(() => {});
      assert.match(await page.textContent('#panel-devices > p:last-of-type'), lost);
      await page.evaluate(() => { window.__fakeHackrf.set({ keys: null }); return window.WaveglassApp.AGENT.tune({ freq_mhz: 105, span_mhz: 8, mode: 'wfm' }); });
      await page.waitForFunction(() => window.__sdr.last.freq === 105e6);
    });

    await step('disconnecting stops the radio and gives the page its own source back', async () => {
      const before = (await usbLog()).length;
      await press(page, 'hackrf', 'disconnect');
      await usbState(/^disconnected$/, 'said');
      const log = (await usbLog()).slice(before);
      assert.ok(log.some((e) => e.request === 1 && e.value === 0), 'the transceiver is switched off');
      assert.equal(await page.evaluate(() => window.__fakeHackrf.radio.mode), 0);
      assert.deepEqual([(await row(page, 'hackrf')).word, (await row(page, 'hackrf')).pressed], ['available', 'false']);
      await agree(page, HOME, 'in use');
      assert.doesNotMatch(await page.textContent('#page-title'), /USB/);
      await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.source !== 'usb', null, { timeout: 10000 });
    });

    await step('another radio chosen while the picture is paused has no past to look back at', async () => {
      const errors = consoleErrors.length;
      try {
        const n = await page.evaluate(() => window.__sdr.frames);
        await page.evaluate(() => document.activeElement.blur());
        await page.keyboard.press('Escape'); // the list of radios, which the step before left open, lies over the button
        await page.waitForFunction((k) => window.__sdr.frames > k + 40, n); // a second or two to look back at
        await page.click('#btn-pause');
        await page.waitForSelector('#review-time', { state: 'visible' });
        await page.focus('#review-time');
        await page.keyboard.press('Home');
        await usbOpen();
        await agree(page, 'HackRF', 'paused');
        if (await page.isVisible('#review-time')) { await page.focus('#review-time'); await page.keyboard.press('ArrowRight'); }
        assert.deepEqual(consoleErrors.slice(errors), []);
        assert.equal(await page.isVisible('#review-time'), false);
        await page.click('#btn-pause');
        const seq = await page.evaluate(() => window.__sdr.frames);
        await page.waitForFunction((k) => window.__sdr.last.source === 'usb' && window.__sdr.frames > k + 20, seq);
        await page.click('#btn-pause');
        await page.waitForSelector('#review-time', { state: 'visible' }); // its own past, now that it has one
      } finally { // the steps after it begin at the page's own radio, playing, also when this one failed
        await page.evaluate(() => { if (window.__sdr.paused) document.getElementById('btn-pause').click(); });
        if (await page.evaluate(() => !!window.__sdr.src.usb)) {
          await press(page, 'hackrf', 'disconnect');
          await usbState(/^disconnected$/, 'said');
        }
        await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.source !== 'usb');
      }
    });

    await step('the paths a radio takes rarely: no choice, another board, a refusal, a stall, unplugged, forgotten', async () => {
      const fake = (k) => page.evaluate((x) => window.__fakeHackrf.set(x), k);
      const reset = { board: 2, cancel: false, noBulk: false, fail: 0, times: 0, slow: 0, hang: 0, refuseGain: false, stall: false };
      const refused = async (k, re) => {
        await fake(k);
        await press(page, 'hackrf');
        await usbState(re, 'why');
        await fake(reset);
        assert.equal((await row(page, 'hackrf')).word, 'stopped');
        await agree(page, HOME, 'in use'); // the page keeps its source
      };
      await fake({ cancel: true, known: false });
      await press(page, 'hackrf', 'forget'); // the browser asks for one it does not know
      await usbState(/^forgotten/, 'said');
      await add(page, 'hackrf');
      await usbState(/^no device chosen: plug it in by a data cable, and choose it in the browser's window$/, 'asked');
      assert.equal(await page.$eval('#add-state', (e) => e.classList.contains('text-fg-danger')), false, 'closing the window is no error');
      await fake({ ...reset, known: true });
      await add(page, 'hackrf');
      await agree(page, 'HackRF', 'in use');
      assert.equal(await page.textContent('#local-state'), '', 'what the pane said before is over once the form has a radio opened');
      await press(page, 'hackrf', 'disconnect');
      await usbState(/^disconnected$/, 'said');
      await refused({ board: 7 }, /^could not open the radio: board id 7 is not a HackRF One/);
      await refused({ noBulk: true }, /no bulk IN endpoint/);
      await refused({ fail: 14 }, /request 14 answered stall/);
      await refused({ fail: 16 }, /request 16 answered stall/);
      await refused({ refuseGain: true }, /the radio refused a gain of \d+ dB/);
      // a tuning the radio takes in part: the frames say where it is
      await usbOpen();
      await fake({ fail: 17, times: 1 });
      const half = await page.evaluate(() => window.__sdr.src.tune({ freq: 101e6, amp: !window.__sdr.last.gain.amp }).then(() => 'accepted', (e) => e.message));
      assert.equal(half, 'request 17 answered stall');
      await page.waitForFunction(() => window.__fakeHackrf.radio.freq === 101e6 && window.__sdr.last.freq === 101e6, null, { timeout: 10000 });
      await fake(reset);
      // a request that is never answered: the radio has stopped, and its late answer changes nothing
      const tuning = (u) => page.evaluate((x) => window.__sdr.src.tune(x).then(() => 'accepted', (e) => e.message), u);
      await fake({ hang: 16 });
      assert.equal(await tuning({ freq: 102e6 }), 'request 16 did not answer in time');
      await usbState(/^the radio stopped: request 16 did not answer in time$/, 'why');
      await page.evaluate(() => window.__fakeHackrf.answer());
      await page.waitForFunction(() => window.__fakeHackrf.radio.mode === 0);
      await press(page, 'hackrf', 'disconnect');
      await usbState(/^disconnected$/, 'said');
      await fake(reset);
      // closed in the middle of a tune: nothing more is set, and its amplifier is off
      await usbOpen();
      await fake({ slow: 200 });
      // the tune begins with the very press that closes it: on a slow machine it was over before the button was found
      await page.evaluate(() => document.addEventListener('click', function begin(e) {
        if (!e.target.closest('[data-act="disconnect"]')) return; // the list of radios may be opened first
        document.removeEventListener('click', begin, true);
        window.__late = window.__sdr.src.tune({ freq: 102e6, lna: 32, amp: true }).then(() => 'accepted', (x) => x.message);
      }, true));
      await press(page, 'hackrf', 'disconnect');
      await usbState(/^disconnected$/, 'said');
      assert.equal(await page.evaluate(() => window.__late), 'the radio was closed');
      assert.deepEqual(await page.evaluate(() => [window.__fakeHackrf.radio.amp, window.__fakeHackrf.radio.mode]), [0, 0]);
      await fake(reset);
      await usbOpen();
      // a stream that stalls: the page says the radio stopped
      await fake({ stall: true });
      await page.waitForFunction(() => /^the radio stopped: the stream answered stall$/.test(document.getElementById('conn-badge').textContent),
        null, { timeout: 10000 });
      await agree(page, 'HackRF', 'stopped'); // no surface goes on saying that it is in use
      await page.waitForFunction(() => window.__fakeHackrf.radio.amp === 0 && window.__fakeHackrf.radio.mode === 0);
      await fake(reset);
      await usbOpen(); // its row tries once more
      await agree(page, 'HackRF', 'in use');
      await fake({ stall: true });
      await usbState(/^the radio stopped/, 'why');
      await fake(reset);
      await press(page, 'hackrf', 'disconnect');
      await usbState(/^disconnected$/, 'said');
      // More IQ than the receiver takes: blocks are dropped, and counted, rather than queued. The receiver is what falls
      // behind here, for its answers are held back. A machine made slow would slow the model of the radio, which runs
      // in the page, and not the receiver, which has a thread of its own.
      await usbOpen();
      await tuneForm({ 'in-freq': '99.000', 'in-rate': 2000000 });
      await page.evaluate(() => {
        const dsp = window.WaveglassDsp;
        const { air } = dsp;
        dsp.air = () => {
          dsp.air = air;
          const worker = air();
          let take = null;
          let held = null;
          Object.defineProperty(worker, 'onmessage', { set(fn) { take = fn; } });
          worker.addEventListener('message', (e) => { if (held) held.push(e); else take(e); });
          window.__answers = { hold() { held = []; }, get held() { return held.length; }, letGo() { const all = held; held = null; for (const e of all) take(e); } };
          return worker;
        };
      });
      await page.fill('#goto', '99.5');
      await page.press('#goto', 'Enter');
      await page.waitForFunction(() => window.__sdr.params.listen === 99.5e6);
      await listenAndHear(1000, 'USB WFM before its receiver falls behind');
      const before = await page.evaluate(() => { window.__answers.hold(); return window.__sdr.src.drops; });
      await page.waitForFunction((n) => window.__sdr.src.drops > n + 1, before, { timeout: 30000, polling: 250 })
        .catch(async () => { throw new Error(`the USB source dropped no block (rx-cost reads "${await page.textContent('#rx-cost')}")`); });
      const { held, dropped, received } = await page.evaluate(() => {
        const at = { held: window.__answers.held, dropped: window.__sdr.src.drops, received: window.__sdr.audio.received };
        window.__answers.letGo();
        return at;
      });
      assert.ok(held <= 8, `${held} blocks waited for the receiver: they are dropped, not queued`);
      await page.waitForFunction((n) => Number(/ (\d+) dropped$/.exec(document.getElementById('rx-cost').textContent)?.[1]) >= n, dropped, { timeout: 10000 })
        .catch(async () => { throw new Error(`rx-cost reads "${await page.textContent('#rx-cost')}": the ${dropped} drops are not shown`); });
      // more than what was held: the sound goes on
      await page.waitForFunction((n) => window.__sdr.audio.received > n + 1, received, { timeout: 20000 });
      await listenAndHear(1000, 'USB WFM after its receiver fell behind');
      await fake(reset);
      // unplugged while it plays
      await page.evaluate(() => window.__fakeHackrf.unplug());
      await usbState(/^HackRF was unplugged$/, 'said');
      assert.equal(await page.evaluate(() => !!window.__sdr.player), false, 'the radio\'s audio stopped with it');
      // forgotten: the browser asks again next time
      await usbOpen();
      await press(page, 'hackrf', 'disconnect');
      await usbState(/^disconnected$/, 'said');
      await press(page, 'hackrf', 'forget');
      await usbState(/^forgotten: the browser asks again next time$/, 'said');
      assert.ok(await page.evaluate(() => window.__fakeHackrf.log.some((e) => e.forget)));
    });

    await step('an amplifier that refuses is sent off; one that refuses that too is never said to be off', async () => {
      const fake = (k) => page.evaluate((x) => window.__fakeHackrf.set(x), k);
      const amp = (checked, unknown) => page.waitForFunction((want) => {
        const e = document.getElementById('in-amp');
        return e && window.__sdr.src.usb && e.checked === want[0] && e.indeterminate === want[1];
      }, [checked, unknown]);
      const turn = (on) => page.evaluate((v) => { const e = document.getElementById('in-amp'); e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, on);
      try {
        await add(page, 'hackrf');
        await agree(page, 'HackRF', 'in use');
        await turn(false);
        await page.waitForFunction(() => window.__sdr.last.source === 'usb' && window.__sdr.last.gain.amp === false);
        await fake({ fail: 17, times: 1 });
        await turn(true);
        await page.waitForFunction(() => /^request 17 answered stall$/.test(document.getElementById('tune-error').textContent));
        await amp(false, false); // refused once, it was sent off
        assert.equal(await page.evaluate(() => window.__fakeHackrf.radio.amp), 0);
        await fake({ fail: 17, times: 0 });
        await turn(true);
        await usbState(/^the radio stopped: request 17 answered stall; whether its amplifier is on is unknown: unplug the radio$/, 'why');
        await amp(false, true); // neither on nor off
        await page.waitForFunction(() => /AMP \?$/.test(document.getElementById('honesty').textContent));
        await press(page, 'hackrf', 'disconnect');
        await usbState(/^whether its amplifier is on is unknown: unplug the radio$/, 'why'); // it stands in its row after it was closed
        await agree(page, HOME, 'in use');
        assert.equal(await page.isHidden('#tune-error'), true, 'the refusal went with the radio that refused');
        await fake({ fail: 0 });
        await press(page, 'hackrf');
        await agree(page, 'HackRF', 'in use');
        await amp(false, false); // opened again it is off
        // closed once more with its amplifier on and refusing: the warning goes when the radio is unplugged, as it asks for
        await turn(true);
        await page.waitForFunction(() => window.__fakeHackrf.radio.amp === 1 && window.__sdr.last.gain.amp === true);
        await fake({ fail: 17, times: 0 });
        await press(page, 'hackrf', 'disconnect');
        await usbState(/^whether its amplifier is on is unknown: unplug the radio$/, 'why');
        assert.equal((await usbSays()).word, 'stopped');
        await page.evaluate(() => window.__fakeHackrf.unplug());
        await usbState(/^available$/, 'word');
        assert.equal((await usbSays()).why, '');
      } finally {
        await fake({ fail: 0, times: 0 });
        if (await page.evaluate(() => !!window.__sdr.src.usb)) {
          await press(page, 'hackrf', 'disconnect');
          await agree(page, HOME, 'in use');
        }
      }
    });

    await step('a browser without WebUSB says so, and the type keeps the ways that are left', async () => {
      await page.evaluate(() => sessionStorage.setItem('fake-usb', 'absent'));
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1, null, { timeout: 20000 });
      await kind(page, 'hackrf');
      assert.equal(await page.isDisabled('[name="add-way"][value="usb"]'), true);
      // the first way that is left: the page's own server where there is one
      const left = MODE === 'sim' ? 'server' : 'address';
      assert.equal(await page.isChecked(`[name="add-way"][value="${left}"]`), true);
      assert.match(await page.textContent('#add-way-usb'), /^this browser has no WebUSB: Chrome or Edge, on a secure page, has it$/);
      assert.equal(await row(page, 'hackrf'), null);
      await page.evaluate(() => sessionStorage.removeItem('fake-usb'));
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1, null, { timeout: 20000 });
      await kind(page, 'hackrf');
      assert.equal(await page.isDisabled('[name="add-way"][value="usb"]'), false);
    });
  }

  if (simulated) {
    const flipper = (fn, arg) => page.evaluate(fn, arg);
    const log = () => flipper(() => window.__flipper.log);
    const reads = (id, re) => page.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source], { timeout: 20000 }); // two tries of 5 s each, at most
    const rowSays = (key, re) => page.waitForFunction(([k, r]) => new RegExp(r).test(document.querySelector('[data-local^="flipper-"]')?.closest('li').querySelector(`[data-${k}]`).textContent), [key, re.source], { timeout: 20000 });
    const there = /^Testing · firmware fake-1 · battery 87 %$/;
    const connect = async () => { await press(page, 'flipper'); await reads('device-about', there); };
    const knobs = (k) => flipper((x) => window.__flipper.set(x), k);
    const ask = async (re, k) => { await knobs(k); await add(page, 'flipper'); await reads('add-state', re); };
    const refused = async (re, k) => { await knobs(k); await press(page, 'flipper'); await rowSays('why', re); };
    const choose = (name) => page.click(`#unit-files button:has-text("${name}")`);
    await step('the list of devices connects a Flipper, and says what to do each time it cannot', async () => {
      const red = () => page.$eval('#add-state', (e) => e.classList.contains('text-fg-danger'));
      await radios(page);
      assert.equal(await row(page, 'flipper'), null, 'none is allowed yet');
      const box = await page.locator('[data-type="flipper"] > label').boundingBox();
      assert.ok(box && box.height >= 44, 'the way to it is a target of 44 px');
      await ask(/^no device chosen: plug it in/, { cancel: true });
      assert.equal(await red(), false, 'closing the browser\'s window is no error');
      assert.ok(await page.isVisible('#radio-panel'), 'the list stays, for the next try');
      await ask(/may not ask for it/, { cancel: false, forbidden: true });
      assert.equal(await red(), true);
      await knobs({ forbidden: false, held: 3 });
      await add(page, 'flipper');
      await rowSays('why', /USB port \(NetworkError\)\. Close other tabs/);
      await refused(/^the Flipper was unplugged$/, { drop: await flipper(() => window.WaveglassFlipperWire.KIND.power) });
      await flipper(() => { window.__flipper.port.connected = true; });
      await refused(/close qFlipper, or plug it in again$/, { drop: 0, mute: 2 });
      assert.equal((await row(page, 'flipper')).word, 'stopped');
      // the browser's window is open: the page waits for its answer, and says so
      await press(page, 'flipper', 'forget');
      await ask(/^choose the device in the browser's window…$/, { choosing: true, held: 1 });
      await flipper(() => window.__flipper.choose());
      await reads('device-about', there); // at the second opening
      await page.waitForSelector('#pane-radio #unit-screen');
      assert.equal(await page.isVisible('#radio-panel'), false, 'connected: the list makes way for its pane');
      await agree(page, HOME, 'in use'); // it took nothing from the spectrum
      assert.equal(await page.textContent('#device-state'), 'connected');
      assert.deepEqual(await page.$$eval('#rail [data-pane-open]', (l) => l.map((b) => b.dataset.paneOpen)), ['tune', 'memories', 'radio', 'sound', 'about']);
    });
    await step('two devices at once: the switch in the pane shows the controls of either', async () => {
      const names = () => page.$$eval('#device-switch button', (l) => l.map((b) => [b.textContent.trim(), b.getAttribute('aria-pressed')]));
      assert.deepEqual(await names(), [[HOME, 'false'], ['Flipper Zero', 'true']]);
      assert.equal(await page.isVisible('#tune-form'), false);
      await page.focus('#device-switch button >> nth=0');
      await page.keyboard.press('Enter');
      await page.waitForSelector('#tune-form');
      assert.equal(await page.isVisible('#unit-screen'), false);
      assert.deepEqual(await names(), [[HOME, 'true'], ['Flipper Zero', 'false']]);
      await page.click('#device-switch button >> nth=1');
      await page.waitForSelector('#unit-screen');
    });
    await step('a Flipper comes back when it is plugged in again, opens without a question, and is forgotten', async () => {
      const asked = async () => (await log()).filter((l) => l.startsWith('asked')).length;
      const before = await asked();
      await flipper(() => window.__flipper.unplug());
      await page.waitForSelector('#unit-device', { state: 'hidden' });
      await flipper(() => window.__flipper.plug());
      await reads('device-about', there);
      await press(page, 'flipper', 'disconnect');
      await reads('local-state', /^disconnected$/);
      assert.equal((await row(page, 'flipper')).word, 'available');
      await connect();
      await page.waitForSelector('#pane-radio #unit-files button');
      assert.equal(await asked(), before, 'the browser was not asked again');
      await press(page, 'flipper', 'disconnect');
      await press(page, 'flipper', 'forget');
      await reads('local-state', /^forgotten: the browser asks again next time$/);
      assert.ok((await log()).includes('forget'));
      assert.equal(await row(page, 'flipper'), null);
      await knobs({ choosing: false });
    });
    await step('a Flipper on USB: its screen, its buttons and its card', async () => {
      await add(page, 'flipper');
      await reads('device-about', there);
      await page.waitForSelector('#unit-files button');
      const dark = () => flipper(() => { const d = document.getElementById('unit-screen').getContext('2d').getImageData(0, 0, 128, 64).data; for (let x = 0; x < 128; x++) if (d[x * 4] === 0) return x; return -1; });
      assert.equal(await dark(), 0, 'its screen is drawn');
      await page.click('[data-unit-key="ok"]');
      await page.click('[data-unit-key="up"]', { delay: 500 });
      await page.focus('#unit-screen');
      const dial = await flipper(() => window.__sdr.dial);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+Backspace');
      await page.keyboard.press('Shift');
      await page.waitForFunction(() => window.__flipper.log.includes('key 5 1'));
      assert.deepEqual((await log()).filter((l) => /^key \d [23]/.test(l)), ['key 4 2', 'key 0 3', 'key 2 2', 'key 5 3']);
      assert.equal(await flipper(() => window.__sdr.dial), dial, 'the arrows are the Flipper\'s, not the dial\'s');
      assert.equal(await dark(), 16, 'the screen follows its short presses');
      await page.click('#unit-large');
      await page.waitForFunction(() => document.fullscreenElement && document.fullscreenElement.id === 'unit-stage');
      await flipper(() => document.exitFullscreen());
      await page.locator('#pane-radio').screenshot({ path: path.join(OUT, `${TAG}-flipper.png`) });
    });
    await step('a link for a friend is made for the Flipper, and revoked', async () => {
      // an empty room (nobodyWaits): this suite asks no public gate; two people and a real gate are in test/share.cjs
      await page.click('#btn-share');
      await page.waitForFunction(() => /#shared=[\w-]{43}$/.test(document.getElementById('share-link').value));
      await page.click('#btn-share-revoke');
      await reads('share-revoked', /^The link opens nothing any more\.$/); // said when it is stored: nothing more is waited for
      assert.deepEqual(await flipper(() => [document.getElementById('share-on').classList.contains('hidden'), localStorage.getItem('waveglass.share')]), [true, null]);
    });
    await step('the Flipper listens on 433.92 MHz: what it hears is listed, repeats are counted, and its screen comes back', async () => {
      await pane(page, 'radio');
      const sent = (await log()).filter((l) => l === 'on the air').length;
      assert.equal(await page.inputValue('#unit-mhz'), '433.92');
      await page.click('#btn-unit-listen');
      await reads('unit-ear', /^listening on 433\.92 MHz/);
      assert.equal(await page.isVisible('#unit-screen'), false);
      const gate = 'Princeton 24bit\r\nKey:0x005A5A5A\r\nYek:0x005A5A5A\r\nSn:0x5A5A5 Btn:A (4b)\r\nTe:400us  GT:Te*30\r\n';
      await flipper((x) => window.__flipper.hears(x), gate + gate);
      await reads('unit-heard', /^Princeton · 24 bit005A5A5A.*433\.92 MHz×2$/);
      await flipper(() => window.__flipper.hears('Holtek 40bit\r\nKey:0x1234567890\r\n'));
      await reads('unit-heard', /^Holtek · 40 bit1234567890/);
      await page.click('#btn-unit-listen');
      await page.waitForSelector('#unit-screen');
      await page.fill('#unit-mhz', '100');
      await page.click('#btn-unit-listen');
      await reads('unit-ear', /cannot listen on this frequency/);
      await page.waitForSelector('#unit-screen');
      assert.equal((await log()).filter((l) => l === 'on the air').length, sent, 'it transmitted nothing');
    });
    await step('a recording is sent only after a yes, once, and Stop ends it', async () => {
      await choose('remote');
      await choose('bad.sub');
      await reads('unit-air', /^not sent from here: this file names no frequency/);
      await choose('Up a folder');
      await choose('roll.sub');
      await reads('unit-air', /a rolling code/);
      assert.ok(await page.isDisabled('#btn-unit-send'));
      await choose('gate.sub');
      await reads('unit-facts', /^433\.92 MHz · Ook650 · Princeton$/);
      await page.click('#btn-unit-send');
      assert.ok(!(await log()).includes('on the air'), 'one click sends nothing');
      await flipper(() => window.__flipper.set({ late: 1 }));
      await page.fill('#unit-seconds', '10');
      await page.click('#btn-unit-now');
      await page.waitForFunction(() => window.__flipper.log.includes('on the air'));
      await page.click('#btn-unit-stop');
      await reads('unit-air', /^sent$/);
      assert.deepEqual((await log()).slice(-5), ['start Sub-GHz RPC', 'load /ext/subghz/gate.sub', 'on the air', 'off the air', 'exit']);
      assert.ok(!(await page.isVisible('#btn-unit-now')), 'the next one needs a new yes');
      await page.click('#btn-unit-send');
      await flipper(() => window.__flipper.set({ refuse: { [window.WaveglassFlipperWire.KIND.start]: 17 } }));
      await page.click('#btn-unit-now');
      await reads('unit-air', /an app is open on the Flipper/);
      await press(page, 'flipper', 'disconnect');
      await reads('local-state', /^disconnected$/);
      assert.equal((await log()).at(-1), 'close');
      assert.equal(await page.isVisible('#unit-device'), false);
      await connect();
      await flipper(() => window.__flipper.unplug());
      await rowSays('why', /unplugged/);
      assert.equal(await page.textContent('#device-state'), 'stopped');
      assert.equal(await page.isVisible('#unit-device'), false);
      await flipper(() => sessionStorage.setItem('fake-serial', 'absent'));
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3, null, { timeout: 20000 });
      await kind(page, 'flipper');
      assert.match(await page.textContent('#add-type-flipper'), /not here: this browser has no Web Serial/);
      assert.ok(await page.isDisabled('[name="add-way"][value="serial"]') && await page.isDisabled('#add-connect'));
      await flipper(() => sessionStorage.removeItem('fake-serial'));
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3, null, { timeout: 20000 });
    });
  }

  await step('the explain view leaves the dial in view: one screen at 1280x800, a sheet under the dial at 390 with 44 px targets and 16 px text, axe light and dark, and a deep link opens it', async () => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const rects = () => page.evaluate(() => Object.fromEntries(['explain', 'freq-display', 'smeter', 'chart-spectrum', 'receiver']
      .map((id) => [id, JSON.parse(JSON.stringify(document.getElementById(id).getBoundingClientRect()))])));
    const runAxe = async (label) => {
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axe });
      const v = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
        .then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)));
      assert.deepEqual(v, [], label);
    };
    await page.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1&explain=1');
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 2, null, { timeout: 20000 });
    assert.equal(await page.getAttribute('#btn-explain', 'aria-expanded'), 'true', 'the deep link opens it');
    assert.ok(await page.isVisible('#explain'));
    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.waitForFunction(() => echarts.getInstanceByDom(document.getElementById('chart-waterfall')).getWidth() < 1000);
      await page.waitForFunction(CHARTS_FIT);
      const m = await page.evaluate(() => ({ page: document.documentElement.scrollHeight, inner: innerHeight,
        over: document.getElementById('main-content').scrollHeight - document.getElementById('main-content').clientHeight }));
      assert.ok(m.page <= m.inner && m.over <= 1, `1280x800: the page scrolls (${m.page} > ${m.inner}) or the main area overflows by ${m.over}`);
      let r = await rects();
      for (const id of ['freq-display', 'smeter', 'chart-spectrum']) assert.ok(!overlap(r.explain, r[id]), `1280: the view covers #${id}`);
      await page.screenshot({ path: path.join(OUT, `${TAG}-explain-1280.png`) });
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await page.click('#theme-toggle');
        await page.waitForTimeout(400); // the colours' transitions end before axe measures them
        await runAxe(`1280 ${theme}`);
      }
      await page.click('#theme-toggle');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => echarts.getInstanceByDom(document.getElementById('chart-waterfall')).getWidth() < 390);
      await page.evaluate(() => window.scrollTo(0, 0));
      r = await rects();
      assert.ok(!overlap(r.explain, r['freq-display']), `390: the sheet covers the dial (${r.explain.top} < ${r['freq-display'].bottom})`);
      assert.ok(r.explain.bottom <= 844 && r.explain.top >= 844 * 0.55, `390: a sheet at the bottom, from ${r.explain.top}`);
      const fit = await page.evaluate(() => {
        const small = [...document.querySelectorAll('#explain a[href], #explain button, #crumbs a[href]')]
          .filter((el) => el.offsetParent).map((el) => el.getBoundingClientRect()).filter((b) => b.width < 43.5 || b.height < 43.5).length;
        const sizes = [...document.querySelectorAll('#explain p, #explain dd, #explain dt, #explain a span')].map((el) => parseFloat(getComputedStyle(el).fontSize));
        return { small, min: Math.min(...sizes), over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      assert.deepEqual(fit, { small: 0, min: 16, over: 0 }, '390: 44 px targets, 16 px text, no sideways scroll');
      await page.screenshot({ path: path.join(OUT, `${TAG}-explain-390.png`) });
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await page.click('#theme-toggle');
        await page.waitForTimeout(400); // the colours' transitions end before axe measures them
        await runAxe(`390 ${theme}`);
      }
      await page.click('#theme-toggle');
    } finally {
      await page.setViewportSize({ width: 1600, height: 1000 });
    }
    await page.click('#explain-close');
    assert.doesNotMatch(page.url(), /[?&]explain=1/);
  });

  await step('without WebMCP the page says so, and the receiver tool says it needs a listener', async () => {
    const plain = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
    try {
      const p = await plain.newPage();
      await p.goto(URL + '?f=98.000&sr=8&m=wfm');
      await p.waitForFunction(() => window.__sdr && window.__sdr.webmcp && window.__sdr.frames > 2, null, { timeout: 20000 });
      assert.match(await p.textContent('#webmcp-state'), /offers no WebMCP/);
      if (MODE !== 'live') {
        // one radio is shared: a listener of an earlier step may only now be leaving it
        await p.waitForFunction(() => window.__sdr.last && !window.__sdr.last.channel, null, { timeout: 10000 });
        const msg = await p.evaluate(() => window.WaveglassApp.AGENT.receiver().then(() => 'answered', (e) => e.message));
        assert.match(msg, /no channel/);
      }
    } finally {
      await plain.close();
    }
  });

  if (MODE === 'sim') await step('a radio host serves the radio in Czech at ?lang=cs, and the switch keeps the tuning both ways', async () => {
    const p = await browser.newPage();
    try {
      const ready = (lang) => p.waitForFunction((l) => document.documentElement.lang === l && window.__sdr && window.__sdr.frames > 2, lang, { timeout: 20000 });
      await p.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1');
      await ready('en');
      await p.click('#language button');
      await p.click('#lang-switch');
      await ready('cs');
      const at = new globalThis.URL(p.url()).searchParams; // whichever was written first
      assert.deepEqual([at.get('listen'), at.get('lang')], ['99.1', 'cs']);
      await pane(p, 'tune');
      assert.deepEqual(await growing(p), [], 'the longest names are the Czech ones');
      await p.waitForFunction(() => /Ladění\s*otevřené každému/.test(document.getElementById('station-list').textContent));
      await p.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 97.7 }));
      await p.waitForFunction(() => /lang=cs/.test(location.search) && /listen=97\.7/.test(document.getElementById('lang-switch').href));
      await p.click('#language button');
      await p.click('#lang-switch');
      await ready('en');
      assert.match(p.url(), /[?&]listen=97\.7/);
      assert.doesNotMatch(p.url(), /lang=/);
    } finally {
      await p.close();
    }
  });

  if (MODE === 'sim') await step('one radio for all: a page follows what another viewer tunes, and stops playing when nothing is listened to', async () => {
    const [a, b] = [await browser.newPage(), await browser.newPage()];
    try {
      await a.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1');
      await a.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await a.click('#btn-play');
      await a.waitForFunction(() => /WFM/.test(document.getElementById('radio-state').textContent) && !!window.__sdr.player);
      await b.goto(URL);
      await b.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      const tune = (u) => b.evaluate((x) => fetch('api/tune', { method: 'POST', body: JSON.stringify(x) }).then((r) => r.json()), u);
      await tune({ freq: 124.5e6, listen: 124.75e6, mode: 'am' });
      for (const p of [a, b]) {
        await p.waitForFunction(() => window.__sdr.params.freq === 124.5e6 && window.__sdr.dial === 124.75e6 && window.__sdr.wfRows > 3, null, { timeout: 8000 });
        assert.match(p.url(), /[?&]f=124\.500.*listen=124\.75/);
      }
      assert.match(await a.textContent('#radio-state'), /playing AM/);
      await tune({ freq: 98e6, listen: 0, mode: 'wfm' });
      await a.waitForFunction(() => window.__sdr.params.freq === 98e6 && !window.__sdr.player, null, { timeout: 8000 });
    } finally {
      await a.close();
      await b.close();
    }
  });

  if (MODE === 'sim') await step('a shared radio somebody else retunes: the page says why it is silent, and plays again when the station is back', async () => {
    const [a, other] = [await browser.newPage(), await browser.newPage()];
    const tune = (u) => other.evaluate((x) => fetch('api/tune', { method: 'POST', body: JSON.stringify(x) }).then((r) => r.json()), u);
    const [HIS, GONE] = [{ freq: 98e6, listen: 99.1e6, mode: 'wfm' }, { freq: 105e6, listen: 0, mode: 'wfm' }];
    const until = (fn, arg) => a.waitForFunction(fn, arg, { timeout: 15000 });
    const said = (re) => a.locator('#tune-error:visible', { hasText: re }).waitFor({ timeout: 15000 });
    const button = () => a.evaluate(() => { const b = document.getElementById('btn-play'); return [document.getElementById('play-label').textContent, b.getAttribute('aria-pressed'), b.disabled]; });
    const plays = () => until(() => !!window.__sdr.player && window.__sdr.audioRms > 0.01);
    const away = async () => { await tune(GONE); await until(() => !window.__sdr.player && window.__sdr.waits === 99.1e6 && document.getElementById('radio-state').textContent === 'waiting'); };
    const at = (hz) => until((x) => window.__sdr.params.listen === x, hz);
    try {
      await a.goto(URL + '?f=98.000&sr=8&m=wfm&listen=99.1');
      await a.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await other.goto(URL);
      await other.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await a.evaluate(() => { // every player counted
        const make = window.WaveglassAudio.createPlayer;
        const seen = window.__players = { made: 0, now: 0, most: 0, refuse: false };
        window.WaveglassAudio.createPlayer = async (source, onStats, how) => {
          seen.made += 1;
          if (seen.refuse && !how.pressed) { // as a browser that wants a press: its context never runs
            const its = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state');
            Object.defineProperty(BaseAudioContext.prototype, 'state', { ...its, get: () => 'suspended' });
            try { return await make(source, onStats, how); } finally { Object.defineProperty(BaseAudioContext.prototype, 'state', its); }
          }
          const player = await make(source, onStats, how);
          seen.now += 1; seen.most = Math.max(seen.most, seen.now);
          const { stop } = player;
          player.stop = () => { seen.now -= 1; return stop.call(player); };
          return player;
        };
      });
      await pane(a, 'sound');
      await a.check('#delay-short');
      await a.click('#btn-play');
      await plays();
      const short = () => a.evaluate(() => window.__sdr.player.depth() === window.WaveglassDelays.short);
      assert.equal(await short(), true);
      await away();
      await said(/^The sound stopped because somebody else changed this radio: at 105\.000 MHz there is nothing to hear now\. It begins again when 99\.100 MHz can be heard\. Stop ends the waiting\.$/);
      assert.deepEqual(await button(), ['Stop', 'true', false]);
      // another station is not the one that was listened to
      await tune({ ...HIS, listen: 97.7e6 });
      await said(/^This radio is at 97\.700 MHz now and you listened to 99\.100 MHz/);
      assert.equal(await a.evaluate(() => !!window.__sdr.player), false);
      await tune(HIS);
      await plays();
      assert.equal(await a.isVisible('#tune-error'), false, 'the reason goes with the silence');
      assert.equal(await short(), true, 'the sound that comes back is as far behind as was chosen');
      assert.deepEqual(await button(), ['Stop', 'true', false]);
      // a receiver that gives points and no sound leaves Stop in reach
      await tune({ freq: 1295.7e6, listen: 1296.2e6, mode: 'qpsk' });
      await until(() => !window.__sdr.player && window.__sdr.waits === 99.1e6 && window.__sdr.params.mode === 'qpsk');
      await tune(HIS);
      await plays();
      // fast there and back: one player, and it is where the radio ends
      for (let i = 0; i < 6; i += 1) { await tune(i % 2 ? HIS : GONE); await a.waitForTimeout(250); }
      await at(99.1e6);
      await plays();
      await a.waitForTimeout(1000);
      const count = () => a.evaluate(() => ({ ...window.__players }));
      const { made, now, most } = await count();
      assert.deepEqual([now, most], [1, 1]);
      await a.waitForTimeout(1000);
      assert.equal((await count()).made, made, 'it does not go round');
      // Stop meanwhile wins
      await away();
      await a.click('#btn-play');
      assert.deepEqual([await button(), await a.isVisible('#tune-error'), await a.textContent('#radio-state')], [['Listen', 'false', false], false, 'stopped']);
      await tune(HIS);
      await at(99.1e6);
      await a.waitForTimeout(1000);
      assert.equal(await a.evaluate(() => !!window.__sdr.player), false, 'told to stop, it stays silent');
      // a browser that lets no sound begin by itself
      await a.click('#btn-play');
      await plays();
      await away();
      await a.evaluate(() => { window.__players.refuse = true; });
      await tune(HIS);
      await said(/^This browser starts sound only after a press\. Press Listen\.$/);
      assert.deepEqual(await button(), ['Listen', 'false', false]);
      await a.click('#btn-play');
      await plays();
      // the listener's own way to a silent place is waited for by nobody
      await a.evaluate(() => window.WaveglassApp.AGENT.tune({ freq_mhz: 105, listen_mhz: 0 }));
      await until(() => !window.__sdr.player);
      assert.deepEqual([await button(), await a.evaluate(() => window.__sdr.waits)], [['Listen', 'false', false], 0]);
      // another radio chosen forgets it
      await tune(HIS);
      await at(99.1e6);
      await a.click('#btn-play');
      await plays();
      await away();
      await radios(a);
      await a.click('[data-home="sim"]');
      await until(() => window.__sdr.demo && window.__sdr.waits === 0);
      assert.deepEqual([await button(), await a.evaluate(() => !!window.__sdr.player)], [['Listen', 'false', false], false]);
      await radios(a);
      await a.click('[data-home="server"]');
      await until(() => !window.__sdr.demo && window.__sdr.params.listen === 0);
      await tune(HIS);
      await at(99.1e6);
      await a.click('#btn-play');
      await plays();
      // a page loaded anew does not begin by itself
      await away();
      await a.goto(URL + '?lang=cs');
      await a.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await tune(HIS);
      await at(99.1e6);
      await a.waitForTimeout(1000);
      assert.equal(await a.evaluate(() => !!window.__sdr.player), false);
      await a.click('#btn-play');
      await plays();
      await tune(GONE);
      await said(/^Zvuk se zastavil, protože někdo jiný změnil nastavení tohoto rádia: na 105\.000 MHz teď není co poslouchat\./);
      assert.equal((await button())[0], 'Stop');
    } finally {
      await a.close();
      await other.close();
    }
  });

  if (MODE === 'sim') await afresh('with two listeners');
  if (MODE === 'sim') await step('one radio for two listeners: the receiver one of them picks stays when the other plays, until Auto is pressed', async () => {
    const other = await browser.newPage();
    try {
      // 2 MS/s: two pages that draw 8 MS/s left a slow runner no time for a click
      await page.goto(URL + '?f=99.300&sr=2&listen=99.1');
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.params.mode === 'wfm');
      await other.goto(URL);
      await other.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      const auto = (p) => p.getAttribute('#btn-auto-receiver', 'aria-pressed');
      assert.deepEqual([await auto(page), await auto(other)], ['true', 'true']);
      await allControls(other); // all controls
      await other.click('#mode-group [data-mode="nfm"]');
      await page.waitForFunction(() => window.__sdr.params.mode === 'nfm', null, { timeout: 8000 });
      assert.equal(await auto(page), 'false', 'picked by the other, it is picked');
      assert.match(await page.textContent('#tune-error'), /Another listener chose the receiver NFM/);
      await page.waitForSelector('#btn-auto-receiver'); // the FM view, which has no such button, has made room for it
      await page.click('#btn-play');
      await page.waitForFunction(() => !!window.__sdr.player);
      assert.deepEqual(await Promise.all([page, other].map((p) => p.evaluate(() => window.__sdr.params.mode))), ['nfm', 'nfm'], 'playing changes nobody\'s receiver');
      await page.click('#btn-auto-receiver');
      await other.waitForFunction(() => window.__sdr.params.mode === 'wfm', null, { timeout: 8000 });
      assert.equal(await auto(other), 'true', 'the band\'s own again');
      await page.click('#btn-play');
      // the other way round: who comes after the choice finds it, is told, and leaves it when playing
      await allControls(other); // the band's own receiver brought the FM view back
      await other.click('#mode-group [data-mode="nfm"]');
      await other.waitForFunction(() => window.__sdr.params.mode === 'nfm');
      await page.goto(URL);
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      assert.equal(await auto(page), 'false', 'picked before this page came');
      assert.match(await page.textContent('#tune-error'), /Another listener chose the receiver NFM/);
      await page.click('#btn-play');
      await page.waitForFunction(() => !!window.__sdr.player);
      assert.deepEqual(await Promise.all([page, other].map((p) => p.evaluate(() => window.__sdr.params.mode))), ['nfm', 'nfm'], 'coming later changes nobody\'s receiver');
      await page.click('#btn-play');
      await other.click('#btn-auto-receiver');
      await other.waitForFunction(() => window.__sdr.params.mode === 'wfm');
    } finally {
      await page.goto(URL + '?f=98.000&sr=8&listen=99.1'); // the radio as the steps after this one find it
      await page.waitForFunction(() => window.__sdr?.params?.rate === 8e6);
      await other.close();
    }
  });

  if (MODE === 'sim') await step('a page that draws slowly stays with the radio, and learns the last of two changes close together', async () => {
    const tune = (data) => page.request.post(`${URL}api/tune`, { data }); // another listener's
    try {
      await page.goto(URL + '?f=98.000&sr=8&listen=99.1');
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.params.mode === 'wfm');
      const last = (id) => page.waitForFunction((lna) => window.__sdr.params.gains.lna === lna, id, { timeout: 4000 });
      for (const [first, then] of [[8, 16], [32, 24]]) { // the second comes while the page asks after the first; 24 is the shipped one
        await tune({ gains: { lna: first } });
        await page.waitForTimeout(130);
        await tune({ gains: { lna: then } });
        await last(then);
      }
      // each spectrum takes 80 ms to draw, and 30 of them come each second
      await page.evaluate(() => {
        const chart = echarts.getInstanceByDom(document.getElementById('chart-spectrum'));
        const draw = chart.setOption;
        chart.setOption = function slow(...a) { const t = performance.now(); while (performance.now() - t < 80); return draw.apply(this, a); };
      });
      await page.waitForTimeout(8000);
      const age = await page.evaluate(() => Date.now() / 1000 - window.__sdr.last.t); // one computer, one clock
      assert.ok(age < 2, `the page shows what the radio heard ${age.toFixed(1)} s ago`);
      await tune({ mode: 'nfm' });
      await page.waitForFunction(() => window.__sdr.params.mode === 'nfm', null, { timeout: 3000 });
    } finally {
      await page.goto(URL + '?f=98.000&sr=8&listen=99.1&m=wfm&hand=1');
      await page.waitForFunction(() => window.__sdr?.params?.mode === 'wfm');
    }
  });

  if (MODE === 'sim') await step('a radio with an access token: refused without it, the dial says what is in force; kept, it tunes; an empty field forgets it', async () => {
    const p = page; // the page whose coverage is read
    try {
      // the server's own answers with WAVEGLASS_TOKEN set (native/server/worker.rs)
      await p.route('**/api/status', async (route) => {
        const res = await route.fetch();
        await route.fulfill({ response: res, json: { ...(await res.json()), tune_needs_token: true } });
      });
      await p.route('**/api/tune', (route) => (route.request().headers().authorization === 'Bearer opensesame' ? route.continue()
        : route.fulfill({ status: 401, json: { error: 'tuning needs the bearer token' } })));
      // the page cannot tune without the token, so the radio itself is put where the step starts
      const put = await p.request.post(`${URL}api/tune`, { data: { freq: 98e6, listen: 0, mode: 'wfm' } });
      assert.equal(put.status(), 200, await put.text());
      await p.goto(URL + '?f=98.000&m=wfm');
      await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 3 && window.__sdr.dial);
      const before = await p.evaluate(() => ({ dial: window.__sdr.dial, listen: window.__sdr.params.listen }));
      assert.equal(before.listen, 0);
      assert.match(await p.textContent('#station-list'), /needs the access token/);
      await p.click('#btn-play');
      await p.locator('#tune-error', { hasText: 'needs the bearer token' }).waitFor();
      // waited for: the words may still be those of the tune that opened the page, before this one is answered
      await p.waitForFunction(() => document.activeElement.id === 'in-token'); // the reader is brought to where the token goes
      assert.deepEqual(await p.evaluate(() => [window.__sdr.dial, !!window.__sdr.player]), [before.dial, false]);
      await radios(p);
      await p.fill('#in-token', 'opensesame');
      await p.click('#token-form button');
      await p.waitForFunction(() => /with the access token kept here/.test(document.getElementById('station-list').textContent));
      await p.click('#btn-play');
      await p.waitForFunction(() => !!window.__sdr.player && window.__sdr.params.listen > 0);
      await radios(p);
      await p.fill('#in-token', '');
      await p.click('#token-form button');
      await p.waitForFunction(() => /needs the access token/.test(document.getElementById('station-list').textContent));
      assert.equal(await p.evaluate(() => localStorage.getItem('waveglass.token')), null);
    } finally {
      await p.unrouteAll({ behavior: 'wait' }); // an answer on its way still arrives
      // the refusals asked for here are this step's own
      for (const m of consoleErrors.filter((e) => /status of 401/.test(e))) consoleErrors.splice(consoleErrors.indexOf(m), 1);
    }
  });

  if (MODE === 'sim') await afresh('with a protocol of its own');
  if (MODE === 'sim') await step('a device of a protocol the page was not built with is drawn by the panel its server gives', async () => {
    await page.goto(URL + '?f=433.920&sr=2&m=nfm');
    await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.last.devices && window.__sdr.last.freq > 433e6 && window.__sdr.last.freq < 435e6);
    const { frame, all } = await page.evaluate(() => ({ frame: window.__sdr.last, all: JSON.parse(document.getElementById('protocols-data').textContent) }));
    const own = { ...all.protocols.find((p) => p.id === 'nexus-th'), id: 'cellar-meter', label: 'Cellar meter', origin: 'own', panel: [{ show: 'compass', of: 'heading' }], fields: [{ name: 'heading', bits: 12, min: 0, max: 360 }] };
    const device = { device: 1, protocol: 'cellar-meter', first: frame.t, last: frame.t, hz: 433920000, readings: 1, level_db: -20, snr_db: 30, values: { heading: 90 }, trend: [] };
    const heard = { ...frame, devices: { ...frame.devices, unsure: [], devices: [device] } };
    try {
      await page.route('**/api/protocols', (route) => route.fulfill({ json: { protocols: [own], kinds: { ...all.kinds, heading: { label: 'Heading', type: 'number', unit: '°', order: 1 } }, left_out: [] } }));
      await page.route('**/api/stream*', (route) => route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\ndata: ${JSON.stringify(heard)}\n\n` }));
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.last);
      await pane(page, 'tune');
      await page.click('#tab-devices');
      const row = page.locator('#panel-devices li', { hasText: 'Cellar meter' });
      await row.locator('[data-show="compass"]').waitFor();
      assert.deepEqual([await row.locator('dd[data-kind="heading"]').innerText(), await row.locator('a').getAttribute('href')], ['90 °', null], 'no page is linked where there is none');
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await pane(page, 'tune');
        const [left, right] = await row.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.right]; });
        assert.ok(left >= 0 && right <= width, `${width}: ${left} to ${right}`);
      }
    } finally {
      await page.unroute('**/api/stream*');
      await page.unroute('**/api/protocols');
    }
  });

  if (MODE === 'sim') await step('a slow server is waited for and never replaced by the demo; its late answer opens the link, and no server is the demo at once', async () => {
    const goto = (query) => page.goto(`${URL}?${query}`);
    const waits = () => page.waitForSelector('#slow-server:not(.hidden)', { timeout: 30000 });
    const began = () => page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1 && window.__sdr.params);
    const radio = () => page.evaluate(() => [window.__sdr.demo, window.__sdr.params.freq, window.__sdr.params.rate, window.__sdr.params.listen]);
    const link = 'f=98.500&sr=4&listen=99.1';
    // what needs a radio is off for the reader and looks it; the rest is not
    const OFF = ['#btn-play', '#btn-bands', '#btn-setup', '#btn-pause', '#in-volume', '#goto'];
    const FREE = ['#btn-radio', '#btn-explain', '#btn-shortcuts', '#lang-switch', '#theme-toggle', '#btn-add', '#rail button', '#slow-server-demo'];
    const off = (ids) => page.evaluate((all) => all.map((id) => {
      const el = document.querySelector(id);
      return [id, !!el.closest('[inert]'), Number(getComputedStyle(el).opacity) < 1];
    }), ids);
    const all = (ids, is) => ids.map((id) => [id, is, is]);
    const back = async () => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[data-needs-radio]')].filter((el) => el.inert).length), 0, 'the controls are back');
    const errorsBefore = consoleErrors.length;
    // `hurry` in a link: the page's own limits on a question pass sixty times faster
    await page.addInitScript(() => { const real = AbortSignal.timeout.bind(AbortSignal); if (/[?&]hurry=/.test(location.search)) AbortSignal.timeout = (ms) => real(ms / 60); });
    try {
      await page.goto(`${URL}openapi.json`); // the page before asks no more
      // the answer is held back until the page has said that it waits; a proxy's word for a slow server, and a lost connection, change nothing
      let answer; let asked = 0;
      const held = new Promise((r) => { answer = r; });
      await page.route('**/api/status*', async (route) => {
        asked += 1;
        if (asked === 1) { await held; await route.fulfill({ status: 504, contentType: 'text/html', body: '<h1>Gateway Timeout</h1>' }); return; }
        if (asked === 2) { await route.abort(); return; }
        await route.continue();
      });
      await goto(link);
      await waits();
      assert.equal(await page.evaluate(() => window.__sdr.demo), false);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const box = await page.evaluate(() => { const r = document.getElementById('slow-server').getBoundingClientRect(); return [r.left, r.right, r.height, window.innerWidth, document.documentElement.scrollWidth]; });
        assert.ok(box[0] >= 0 && box[1] <= box[3] && box[2] > 44 && box[4] <= box[3], `${width}: ${box}`);
        assert.deepEqual(await off(OFF), all(OFF, true), `${width}: off`);
        assert.deepEqual(await off(FREE), all(FREE, false), `${width}: free`);
        await page.locator('#slow-server').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(OUT, `slow-server-${width}.png`) });
      }
      // the keys of a radio do nothing, the help and the theme work, and the link stays as it was opened
      await page.keyboard.press('m');
      await page.keyboard.press('e');
      await page.waitForSelector('#explain:not(.hidden)');
      assert.match(await page.textContent('#explain-where'), /No radio has answered yet/);
      assert.ok(await page.locator('#explain-parts dt').count() > 3);
      await page.click('#explain-close');
      const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
      const was = await dark();
      await page.click('#theme-toggle');
      assert.equal(await dark(), !was);
      await page.click('#theme-toggle');
      await page.click('#btn-shortcuts');
      await page.waitForSelector('#shortcuts-list dt');
      await page.keyboard.press('Escape');
      assert.equal(page.url(), `${URL}?${link}`);
      assert.match(await page.getAttribute('#lang-switch', 'href'), /f=98\.500&sr=4&listen=99\.1/);
      answer();
      await began();
      await back();
      assert.deepEqual(await radio(), [false, 98.5e6, 4e6, 99.1e6], 'the late answer opens what the link asks for');
      assert.equal(await page.isVisible('#slow-server'), false);
      assert.ok(asked >= 3, `${asked} questions`);
      await page.unroute('**/api/status*');
      // the link needs one answer: with the next one lost it was tuned without the radio's limits, and refused
      await page.goto(`${URL}openapi.json`); // the page before asks no more
      asked = 0;
      await page.route('**/api/status*', (route) => { asked += 1; return asked === 1 ? route.continue() : route.abort(); });
      await goto('listen=105.1');
      await began();
      assert.deepEqual((await radio()).toSpliced(1, 2), [false, 105.1e6]);
      await page.unroute('**/api/status*');
      // an answer that breaks off is a server's all the same: it is asked again, and the link opens
      await page.goto(`${URL}openapi.json`);
      asked = 0;
      await page.route('**/api/status*', (route) => { asked += 1; return asked === 1 ? route.fulfill({ contentType: 'application/json', body: '{"name":"wave' }) : route.continue(); });
      await goto(link);
      await began();
      assert.deepEqual(await radio(), [false, 98.5e6, 4e6, 99.1e6], 'an answer cut short is no word that there is no server');
      await page.unroute('**/api/status*');
      // a server that never answers is asked again; the reader may choose the simulated radio instead, in the page's language
      await page.goto(`${URL}openapi.json`);
      await page.route('**/api/status*', () => new Promise(() => {}));
      let questions = 0;
      const again = page.waitForRequest((q) => q.url().includes('api/status') && (questions += 1) === 2, { timeout: 30000 });
      await goto('lang=cs&hurry=1');
      await waits();
      await again;
      assert.match(await page.textContent('#slow-server'), /Server ještě neodpověděl/);
      assert.equal(await page.getAttribute('#slow-server-demo', 'href'), '?demo=1&lang=cs');
      await page.click('#slow-server-demo');
      await page.waitForURL(/[?&]demo=1/);
      await began();
      assert.equal((await radio())[0], true);
      await back();
      await page.unroute('**/api/status*');
      // no server: nothing answers, or a file does
      for (const none of [(route) => route.abort(), (route) => route.fulfill({ contentType: 'application/octet-stream', body: 'none' })]) {
        await page.route('**/api/status*', none);
        await goto(link);
        await began();
        assert.equal((await radio())[0], true);
        assert.equal(await page.isVisible('#slow-server'), false, 'without waiting');
        await page.unroute('**/api/status*');
      }
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.setViewportSize({ width: 1600, height: 1000 });
      // the lost connections and the 504 asked for here are this step's own
      consoleErrors.push(...consoleErrors.splice(errorsBefore).filter((e) => !/status of 504|ERR_FAILED/.test(e)));
    }
  });

  if (MODE === 'sim') await afresh('with a radio lost while a file is read');
  if (MODE === 'sim') await step('a file goes on being read when its radio is lost, and can be stopped in its panel and in the line', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-lost-'));
    const endless = path.join(folder, 'endless_433.92M_2000k.cf32');
    fs.closeSync(fs.openSync(endless, 'w'));
    fs.truncateSync(endless, 2 ** 32);
    try {
      await page.goto(URL + '?f=433.920&sr=2&m=nfm');
      await page.waitForFunction(() => window.__sdr && window.__sdr.last && window.__sdr.last.freq > 433e6 && window.__sdr.last.freq < 435e6);
      let says = await page.evaluate(() => window.__sdr.last);
      await page.route('**/api/stream*', (route) => route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\ndata: ${JSON.stringify(says)}\n\n` }));
      await page.reload();
      await page.waitForFunction(() => window.__sdr && window.__sdr.last);
      await page.click('#tab-devices');
      const box = page.locator('#panel-devices details');
      await box.locator('summary').click();
      await box.locator('input[type="file"]').setInputFiles(endless);
      await box.locator('[data-reads]').waitFor();
      says = { schema: 'frame/1', error: 'RuntimeError: no hackrf device matches' };
      await page.waitForSelector('#no-radio:not(.hidden)');
      await page.waitForTimeout(1500); // longer than the page waits before it switches the controls of a radio off
      await box.locator('[data-stop]').click();
      assert.equal(await box.locator('[data-out]').innerText(), 'Reading was stopped.');
      await box.locator('input[type="file"]').setInputFiles(endless);
      await page.locator('#band-tabs [role="tab"]:not(#tab-devices)').first().click();
      await page.click('#recording-stop');
      await page.locator('#recording-notice').waitFor({ state: 'hidden' });
    } finally {
      await page.unroute('**/api/stream*');
      fs.rmSync(folder, { recursive: true });
    }
  });

  if (MODE === 'sim') await afresh('with a missing radio');
  if (MODE === 'sim') await step('a missing radio: the page says so, with the cause and what to check, and shows the spectrum by itself when the radio is back', async () => {
    try {
      // the server's own words without a device (native/server/tests/worker.rs)
      await page.route('**/api/stream*', (route) => route.fulfill({ contentType: 'text/event-stream',
        body: 'retry: 500\ndata: {"schema": "frame/1", "error": "RuntimeError: no hackrf device matches"}\n\n' }));
      await page.goto(URL + '?f=98.000&sr=8&m=wfm');
      await page.waitForSelector('#no-radio:not(.hidden)');
      assert.equal(await page.textContent('#no-radio-why'), 'the computer with the server sees no hackrf');
      assert.equal(await page.evaluate(() => window.__sdr.frames), 0);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const box = await page.evaluate(() => { const r = document.getElementById('no-radio').getBoundingClientRect(); return [r.left, r.right, window.innerWidth]; });
        assert.ok(box[0] >= 0 && box[1] <= box[2], `${width}: ${box}`);
      }
      assert.equal(await page.getAttribute('#no-radio-demo', 'href'), '?demo=1');
      await page.goto(URL + '?lang=cs');
      await page.waitForSelector('#no-radio:not(.hidden)');
      assert.equal(await page.textContent('#no-radio-why'), 'počítač se serverem nevidí žádné zařízení hackrf');
      assert.equal(await page.getAttribute('#no-radio-demo', 'href'), '?demo=1&lang=cs');
      await page.waitForFunction(() => document.getElementById('conn-badge').textContent === 'připojuji se znovu');
      await page.goto(URL + '?f=98.000&sr=8&m=wfm');
      await page.waitForSelector('#no-radio:not(.hidden)');
      await page.click('#no-radio-demo');
      await page.waitForURL(/[?&]demo=1/);
      await page.waitForFunction(() => window.__sdr && window.__sdr.demo && window.__sdr.frames > 1);
      await page.goto(URL + '?f=98.000&sr=8&m=wfm');
      await page.waitForSelector('#no-radio:not(.hidden)');
    } finally {
      await page.unroute('**/api/stream*');
    }
    await page.waitForFunction(() => window.__sdr.frames > 3 && document.getElementById('no-radio').classList.contains('hidden'));
    // the tooltip of the spectrum: in the colours of the page, under a notice, and silent while no radio answers
    const tip = () => page.evaluate(() => {
      const el = [...document.querySelectorAll('#chart-spectrum > div')].find((d) => /MHz/.test(d.textContent));
      return !!el && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0' && getComputedStyle(el).display !== 'none'
        ? getComputedStyle(el).backgroundColor : null;
    });
    const hover = async () => {
      const box = await page.locator('#chart-spectrum').boundingBox();
      await page.mouse.move(box.x + 90, box.y + 90);
      await page.mouse.move(box.x + 100, box.y + 100, { steps: 3 });
    };
    for (const [dark, color] of [[true, 'rgb(17, 24, 39)'], [false, 'rgb(255, 255, 255)']]) {
      await page.evaluate((d) => { if (document.documentElement.classList.contains('dark') !== d) window.Alpine.store('theme').toggle(); }, dark);
      await hover();
      for (let i = 0; i < 40 && await tip() !== color; i++) await page.waitForTimeout(100);
      assert.equal(await tip(), color, dark ? 'dark' : 'light');
    }
    // the radio goes away under a curve already drawn, with the pointer on it: the tooltip lay over the notice
    const [over, under] = await page.evaluate(() => ['no-radio', 'chart-spectrum'].map((id) => Number(getComputedStyle(document.getElementById(id)).zIndex)));
    assert.ok(over > under, `the notice (${over}) stands over the chart and its tooltip (${under})`);
    const frame = await page.evaluate(async () => {
      const reader = (await fetch('api/stream')).body.getReader();
      const words = new TextDecoder();
      for (let text = ''; ;) {
        text += words.decode((await reader.read()).value, { stream: true });
        const one = /data: (\{.*\})\n\n/.exec(text);
        if (one) { reader.cancel(); return one[1]; }
      }
    });
    let lost = false;
    await page.route('**/api/stream*', (route) => route.fulfill({ contentType: 'text/event-stream',
      body: `retry: 150\ndata: ${lost ? '{"schema": "frame/1", "error": "RuntimeError: no hackrf device matches"}' : frame}\n\n` }));
    try {
      await page.goto(URL + '?f=98.000&sr=8&m=wfm');
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
      await hover();
      for (let i = 0; i < 40 && !await tip(); i++) await page.waitForTimeout(100);
      assert.ok(await tip(), 'the curve is read out while the radio answers');
      lost = true;
      await page.waitForSelector('#no-radio:not(.hidden)');
      for (let i = 0; i < 20 && await tip(); i++) await page.waitForTimeout(100);
      assert.equal(await tip(), null, 'the tooltip goes when the radio does');
      await hover();
      await page.waitForTimeout(400);
      assert.equal(await tip(), null, 'nothing is read out while no radio answers');
    } finally {
      await page.unroute('**/api/stream*');
    }
    await page.waitForFunction(() => window.__sdr.frames > 3 && document.getElementById('no-radio').classList.contains('hidden'));
  });

  if (simulated) await step('an even row of bare lines looks like interference, in the list, the channels, the log and on the dial, and a transmitter beside it does not', async () => {
    // the same supply in two bands of channels, one of devices and one of stations; test/supply.test.mjs judges it without a browser
    const { stations } = require('./supply.cjs');
    // the simulated air of the page, with a switching supply in it
    const withLines = (p) => p.route((u) => u.searchParams.has('lines'), async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback();
      const res = await route.fetch();
      const html = (await res.text()).replace(/(<script id="stations"[^>]*>)([\s\S]*?)(<\/script>)/, (_, a, json, z) => a + JSON.stringify({ ...JSON.parse(json), stations }) + z);
      return route.fulfill({ response: res, body: html });
    });
    const address = (q, { lang = 'en', at = 'f=145.100&m=nfm' } = {}) => `${lang === 'cs' && MODE === 'demo' ? URL.replace(/app\/$/, 'cs/app/') : URL}?demo=1&lines=1&${at}${q}${lang === 'cs' && MODE !== 'demo' ? '&lang=cs' : ''}`;
    const open = async (page, q, more) => {
      await page.goto(address(q, more));
      await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 1);
      await allControls(page); // stations open in the FM view, in a page that is new
      await pane(page, 'tune'); // the list and its note stand there
    };
    // a few loads each: this many in the suite's one page left it without memory
    const inPage = (run) => own(browser, { viewport: { width: 1280, height: 800 }, errors: consoleErrors, readings,
      prepare: async (p) => { await furnish(p); await answerSite(p.context()); await answerBasemap(p.context()); await withLines(p); },
      // a wait that ran out says only that nothing matched: what stood there, and how long the page had looked
      there: () => ({ '#signals-lines': document.getElementById('signals-lines')?.textContent, looks: window.__sdr?.looks, link: location.search }) }, run);
    const note = (page) => page.locator('#signals-lines');
    const button = (page, text) => page.locator('#signals-list button', { hasText: text });
    // the card shows all its rows and the whole of the evidence, on a phone, a small and a wide screen
    const cardWhole = async (page) => {
      for (const width of [390, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
        const cut = await page.evaluate(() => {
          const card = document.getElementById('now-playing');
          const { bottom, right } = card.getBoundingClientRect();
          const out = [...card.querySelectorAll('[data-name], [data-state], [data-about], dl, button')].filter((x) => x.offsetParent)
            .filter((x) => { const b = x.getBoundingClientRect(); return b.bottom > bottom + 1 || b.right > right + 1; }).map((x) => x.outerHTML.slice(0, 60));
          const about = card.querySelector('[data-about]');
          return { out, scrolls: card.scrollHeight - card.clientHeight, about: about.scrollHeight - about.clientHeight };
        });
        assert.ok(!cut.out.length && cut.scrolls <= 1 && cut.about <= 1, `${width}: ${JSON.stringify(cut)}`);
      }
    };
    // the list of stations folds these lines into fewer entries, and every number beside it is of the lines, as the note says
    const eightEverywhere = async (page) => {
      await page.click('#tab-stations');
      const title = 'Signals in view: 0. Not counted: 8 lines that look like interference';
      const [band, said] = [page.locator('#bands-list [data-band="fm-broadcast"] [data-heard]'), page.locator('#signals-count')];
      const branch = page.locator('#bands-list details:has([data-band="fm-broadcast"]) > summary [data-heard-in]').first();
      const board = page.locator('#panel-stations .station-grid .text-fg-brand').first();
      for (const el of [band, said, board]) {
        await el.filter({ hasText: /^0 \+8 interference\?$/ }).waitFor();
        assert.equal(await el.getAttribute('title'), title);
      }
      assert.match(await branch.textContent(), /^\s*0\+8\+8 interference\?$/);
      assert.equal(await branch.getAttribute('title'), title);
      const told = await page.evaluate(() => window.WaveglassApp.AGENT.peaks());
      assert.deepEqual(told.interference.map((r) => r.at.length), [8]);
    };
    const inSight = (p) => p.locator('#tune-error').evaluate((el) => {
      const b = el.getBoundingClientRect();
      const cards = [...document.querySelectorAll('#taken:not(.hidden), #clip-toast:not(.hidden)')].map((x) => x.getBoundingClientRect());
      return { inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, cut: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
        onTop: [[b.left + 4, b.top + 4], [b.right - 4, b.bottom - 4]].every(([x, y]) => el.contains(document.elementFromPoint(x, y))),
        apart: cards.every((c) => c.bottom <= b.top || c.top >= b.bottom), sideways: document.documentElement.scrollWidth > innerWidth };
    });
    // a band of devices counts what is on, and says how many of them are lines; a station's card says it too
    const devicesCount = async (page) => {
      await page.waitForFunction(() => /^0\s+on air now; 8 more look like interference/.test(document.getElementById('now-playing').innerText.trim()), null, { timeout: 30000 });
      const before = await page.evaluate(() => window.__sdr.dial);
      await page.click('#seek-up');
      await page.locator('#tune-error', { hasText: 'Nothing else to go to: 8 lines here look like interference' }).waitFor();
      assert.equal(await page.evaluate(() => window.__sdr.dial), before);
      assert.match(await page.textContent('#rf-age'), /^\s*0\+8/);
    };
    const stationsCount = async (page) => {
      await allControls(page);
      await pane(page, 'tune');
      await page.waitForFunction(() => /^Looks like interference: one of 8 steady lines/.test(document.getElementById('rds-rt').textContent), null, { timeout: 30000 });
      await eightEverywhere(page);
    };
    await inPage(async (page) => {
      await open(page, '&sr=2&listen=145.0300');
      await note(page).filter({ hasText: /^8 lines look like interference: steady, 140\.6 kHz apart, without modulation\. No count, scan or step to the next signal takes them in\.$/ }).waitFor({ timeout: 30000 });
      await button(page, '145.025').filter({ hasText: 'looks like interference' }).waitFor();
      assert.match(await button(page, '145.025').getAttribute('title'), /^Looks like interference: one of 8 steady lines 140\.6 kHz apart/);
      assert.doesNotMatch(await button(page, '145.700').innerText(), /interference/, 'a steady carrier by itself stays a carrier');
      // the dial's card says it with its evidence, and does not say that somebody is on the air
      await page.waitForFunction(() => /interference\?/.test(document.getElementById('now-playing').innerText) && /One of 8 steady lines 140\.6 kHz apart, without modulation/.test(document.getElementById('now-playing').innerText));
      await cardWhole(page);
      // the bands count who may be on the air, and say how many lines they leave out
      const band = page.locator('#bands-list [data-band="2-m-amateur"] [data-heard]');
      await band.filter({ hasText: /^1 \+8 interference\?$/ }).waitFor();
      assert.equal(await band.getAttribute('title'), 'Signals in view: 1. Not counted: 8 lines that look like interference');
      const branch = page.locator('#bands-list details:has([data-band="2-m-amateur"]) > summary [data-heard-in]').first();
      assert.match(await branch.textContent(), /^\s*1\+8\+8 interference\?$/);
      assert.equal(await branch.getAttribute('title'), 'Signals in view: 1. Not counted: 8 lines that look like interference');
      assert.equal(await page.textContent('#signals-count'), '1 +8 interference?');
      assert.equal(await page.getAttribute('#signals-count', 'title'), 'Signals in view: 1. Not counted: 8 lines that look like interference');
      // a step to the next signal, and a scan, pass over the lines: from the lowest of them to the one carrier, either way
      for (const go of ['#seek-up', '#seek-down', '#btn-scan']) {
        await button(page, '145.025').click();
        await page.waitForFunction(() => window.__sdr.dial < 145.04e6);
        await page.click(go);
        await page.waitForFunction(() => window.__sdr.dial === 145700000, null, { timeout: 15000 });
      }
      await page.locator('#scan-state', { hasText: 'on 145.700' }).waitFor();
      await page.waitForTimeout(3500); // longer than it waits for an answer: there is nobody else to go to
      assert.equal(await page.evaluate(() => window.__sdr.dial), 145700000);
      await page.click('#btn-scan');
      await button(page, '145.025').click();
      await page.click('#tab-channels');
      const tiles = page.locator('#panel-channels button', { hasText: 'looks like interference' });
      await tiles.first().waitFor();
      for (const tile of await tiles.all()) {
        assert.doesNotMatch(await tile.innerText(), /on air/);
        assert.equal(await tile.getAttribute('data-open'), 'false');
      }
      await page.locator('#panel-channels button[data-open="true"]', { hasText: '145.700' }).filter({ hasText: 'on air' }).waitFor();
      await page.click('#tab-log');
      await page.locator('#panel-log li', { hasText: 'looks like interference' }).first().waitFor();
      // the time line and the shares of time say it too
      await page.click('#tab-activity');
      const lined = page.locator('#panel-activity li', { hasText: 'looks like interference' });
      await lined.first().waitFor();
      for (const li of await lined.all()) assert.doesNotMatch(await li.innerText(), /on air/);
      await page.locator('#panel-activity li', { hasText: '145.700' }).filter({ hasText: /\d+ % on air/ }).waitFor();
      // an agent reads the same
      const told = await page.evaluate(() => window.WaveglassApp.AGENT.peaks());
      assert.match(told.interference[0].why, /^8 steady lines 140\.6 kHz apart, none wider than a bare line/);
      const judged = (mhz) => told.peaks.find((p) => Math.abs(p.mhz - mhz) < 0.004).interference;
      assert.deepEqual([judged(145.03), judged(145.7)], [true, false]);
      // a click still goes there: nothing is taken away
      await button(page, '145.700').click();
      await page.waitForFunction(() => window.__sdr.dial === 145700000 && !/interference/.test(document.getElementById('now-playing').innerText));
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        // the charts take their new width a moment after the window has it: judged is where the page comes to rest
        await page.waitForFunction((w) => window.innerWidth === w && document.documentElement.scrollWidth <= w, width, { timeout: 5000 })
          .catch(async () => { throw new Error(`${width}: the page scrolls sideways, ${await page.evaluate(() => document.documentElement.scrollWidth)} px wide`); });
      }
      // twice the span: a bin is a third of the channel, so it says that it cannot tell
      await open(page, '&sr=4&listen=145.0300');
      await note(page).filter({ hasText: /^8 lines 140\.6 kHz apart: the display is too coarse to tell/ }).waitFor({ timeout: 30000 });
      await button(page, '145.025').filter({ hasText: 'cannot tell it from interference' }).waitFor();
      assert.ok((await page.evaluate(() => window.WaveglassApp.AGENT.watch({ seconds: 1 }))).interference[0].coarse);
      await page.waitForFunction(() => /^Perhaps interference: one of 8 steady lines/m.test(document.getElementById('now-playing').innerText));
      await cardWhole(page);
      await page.locator('#bands-list [data-band="2-m-amateur"] [data-heard]').filter({ hasText: /^9$/ }).waitFor(); // what it cannot tell still counts
    });
    await inPage(async (page) => {
      // the shares of time draw them grey and leave them out of the sum
      await open(page, '&sr=2', { at: 'f=942.600&m=waveglass.profile.analysis.spectrum' });
      await page.locator('#panel-occupancy p', { hasText: /^0 of \d+ channels in this span .* Grey and not counted: the channels of 8 lines that look like interference\.$/ }).waitFor({ timeout: 30000 });
      // stations at the span the page opens with, where a bin is wider than the usual rasters: the band's own is 100 kHz
      await open(page, '&sr=8&listen=97.6', { at: 'f=98.100&m=wfm' });
      await note(page).filter({ hasText: /^8 lines look like interference: steady, 14\d(\.\d)? kHz apart, without modulation\. No count, scan or step to the next signal takes them in\.$/ }).waitFor({ timeout: 30000 });
      await eightEverywhere(page);
    });
    await inPage(async (page) => { // in Czech
      await open(page, '&sr=4&listen=145.0300', { lang: 'cs' });
      await page.waitForFunction(() => /^Možná rušení: jedna z 8 stálých čar/m.test(document.getElementById('now-playing').innerText), null, { timeout: 30000 });
      await cardWhole(page);
      await open(page, '&sr=2&listen=145.0300', { lang: 'cs' });
      await note(page).filter({ hasText: /^8 čar vypadá jako rušení: stálé, po 140,6 kHz, bez modulace\. Žádný počet, prohledávání ani krok na další signál je nezahrnuje\.$/ }).waitFor({ timeout: 30000 });
      await page.waitForFunction(() => /Jedna z 8 stálých čar po 140,6 kHz, bez modulace/.test(document.getElementById('now-playing').innerText));
      await cardWhole(page);
    });
    // a step with nowhere to go says so whole and in sight: with a receiver that gives sound, with one that gives data, and in the FM view
    for (const [lang, says] of [['en', 'Nothing else to go to: 8 lines here look like interference'], ['cs', 'Není kam jinam jít: 8 čar tu vypadá jako rušení']]) {
      await inPage(async (p) => {
        const other = p.locator('#tune-error');
        for (const [at, sound, fm] of [['f=446.100&m=nfm', true, false], ['f=434.100&m=waveglass.profile.analysis.spectrum', false, false], ['f=98.100&m=wfm&listen=97.6', true, true]]) {
          await p.setViewportSize({ width: 1280, height: 800 });
          await p.goto(address('&sr=2', { lang, at })); // without the list open: it covers a phone
          const turned = fm && !(await p.evaluate(() => document.documentElement.classList.contains('fm-desk')));
          if (turned) await p.click('#fm-layout');
          await p.waitForFunction(() => /^8 /.test(document.getElementById('signals-lines').textContent), null, { timeout: 30000 });
          assert.deepEqual(await p.evaluate(() => [!document.querySelector('[data-hear="sound"]').inert, document.documentElement.classList.contains('fm-desk')]), [sound, fm], at);
          if (lang === 'en' && !sound) await devicesCount(p);
          for (const width of [390, 1024, 1280]) {
            await p.setViewportSize({ width, height: 800 });
            await p.keyboard.press(']');
            await other.filter({ hasText: says }).waitFor();
            assert.deepEqual(await inSight(p), { inside: true, cut: false, onTop: true, apart: true, sideways: false }, `${lang} ${at} ${width}`);
          }
          if (lang === 'en' && fm) await stationsCount(p);
        }
        if (lang === 'en') return;
        await allControls(p);
        // over a chart that fills the screen
        await p.click('#btn-max');
        await p.keyboard.press(']');
        assert.deepEqual(await inSight(p), { inside: true, cut: false, onTop: true, apart: true, sideways: false }, 'maximized');
        await p.keyboard.press('Escape');
        // it stands apart from the card that asks who has the radio and from the one of a clip, and goes by itself
        for (const card of ['taken', 'clip-toast']) {
          await p.evaluate((id) => {
            document.getElementById('taken-text').textContent = 'Asked';
            for (const x of ['taken', 'clip-toast']) document.getElementById(x).classList.toggle('hidden', x !== id);
          }, card);
          await p.keyboard.press(']');
          for (const width of [390, 1280]) {
            await p.setViewportSize({ width, height: 800 });
            assert.deepEqual(await inSight(p), { inside: true, cut: false, onTop: true, apart: true, sideways: false }, `beside ${card}, ${width}`);
          }
        }
        await p.locator('#tune-error').waitFor({ state: 'hidden', timeout: 15000 });
      });
    }
  });

  if (MODE === 'demo') await step('the static page sets up invented radios: it finds a device and adds it, saying it is an example', async () => {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await p.goto(`${URL}?setup=1`);
      await p.waitForSelector('#setup-list [data-radio="garden"]');
      assert.ok(await p.isVisible('#setup-demo'));
      await p.click('#setup-find');
      await p.click('[data-found="2"]');
      await p.waitForSelector('#setup-list [data-radio^="rtl-sdr"]');
    } finally {
      await p.close();
    }
  });

  await step('no page had more loads than it has memory for', async () => suite.bounded());

  await step('no console errors', async () => {
    // The static demo site answers api/status with a file that is no JSON: no 404, and the page
    // runs its own simulator.
    // A server takes 20 tunes a second. Keys pressed faster than a hand can are refused with a 429, the page waits
    // and sends the latest (tune() in src/app.js), and each step judges where that ends: no error of the page.
    const left = consoleErrors;
    if (MODE !== 'demo') left.splice(0, left.length, ...left.filter((e) => !/status of 429 /.test(e)));
    assert.deepEqual(left, [], JSON.stringify(left).slice(0, 400));
    if (MODE === 'demo') assert.deepEqual([...new Set(gate)], ['answered here'], 'the page asked whether a radio waits, and this suite answered');
    // and what is not that request is still an error: said by a script, and by the browser of a request
    await page.evaluate(() => { console.error('planted'); return fetch('https://elsewhere.invalid/').catch(() => {}); });
    for (let i = 0; left.length < 2 && i < 100; i += 1) await page.waitForTimeout(100);
    assert.equal(left.length, 2, 'both planted errors are seen');
    assert.match(left.splice(0).join(' '), /planted.*ERR_/);
  });

  if (MODE !== 'demo') {
    await page.evaluate(() => fetch('api/tune', { method: 'POST', body: JSON.stringify({ freq: 98e6, rate: 8e6, listen: 0, mode: 'wfm' }) }));
  }
  console.log(`loads of each page of the suite: ${suite.loads.join(', ')}`);
  if (readings) {
    await suite.read();
    const reading = join(readings);
    fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(reading));
    console.log(`coverage: ${Object.keys(reading).join(', ')} -> ${process.env.WG_COVERAGE}`);
  }
  await browser.close();
  console.log(failures ? `e2e ${TAG}: ${failures} failed` : `e2e ${TAG}: all ${results.length} passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

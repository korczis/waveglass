// A receiver nobody knew when waveglass was built, put in while it runs, in a real browser: on a
// server, where the page, HTTP, MCP and WebMCP must tell one story, and in the public page alone,
// where the browser keeps it and the server says it has none. The program and the page stay the same
// bytes throughout; what is heard is measured against the simulated station's own tone.
//
//   node test/profiles.cjs [--chrome <path>] [--out test/.out]      needs scripts/native.sh and the build
//   WG_COVERAGE=<file>  also record which lines of src/*.js ran
//
// Exit 0 pass, 1 fail.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { alone } = require('./no-radio.cjs');
const { chooseBand, pane, forget, APART } = require('./panes.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist/app');
const WAVEGLASS = process.env.WAVEGLASS_PROGRAM || path.join(ROOT, 'server/native/waveglass'); // scripts/native.sh builds it
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const SITE = 'https://waveglass.test';
const PACKAGE = fs.readFileSync(path.join(ROOT, 'docs/examples/profiles/voice-narrow.rhai'), 'utf8');
const NARROW = 'local.profile.analog.fm.voice-narrow';
const SHIPPED = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'server/profiles.json'), 'utf8')).profiles);
const KEY = 'a key of this test alone, never of a radio';
// the invented narrowband station of sim/stations.json, by its tone
const STATION = JSON.parse(fs.readFileSync(path.join(ROOT, 'sim/stations.json'), 'utf8')).stations.find((s) => s.kind === 'nfm' && s.tone_hz);
const THERE = `f=${(STATION.mhz - 0.5).toFixed(3)}&sr=2&listen=${STATION.mhz}`;

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 12).join(' ')}`); }
}
const sums = () => [WAVEGLASS, ...['index.html', 'rhai.wasm', 'profile.wasm'].map((f) => path.join(DIST, f))]
  .map((f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'));

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-profiles-'));
let server = null;
async function serve() {
  server = spawn(WAVEGLASS, ['serve'], { stdio: ['ignore', 'pipe', 'inherit'],
    env: alone({ WAVEGLASS_ROOT: ROOT, WAVEGLASS_STATE: state, WAVEGLASS_ADDR: '127.0.0.1', WAVEGLASS_PORT: '0' }) });
  const at = await new Promise((resolve, reject) => {
    server.on('exit', (code) => reject(new Error(`the server ended (${code})`)));
    server.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) resolve(m[0]); });
  });
  for (let i = 0; i < 100; i++) { // the radio is a process of its own
    if ((await fetch(`${at}/api/params`)).ok) return at;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('the radio did not start');
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(state, 'radios.json'), JSON.stringify({ schema: 'waveglass-radios/1', revision: 1, radios: [{ id: 'a', name: 'Attic', driver: 'sim', enabled: true }] }));
  fs.writeFileSync(path.join(state, 'admin.sha256'), `${crypto.createHash('sha256').update(KEY).digest('hex')}\n`);
  const before = sums();
  let at = await serve();
  const get = async (p) => (await fetch(at + p)).json();
  const post = async (p, body, headers = {}) => { const r = await fetch(at + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const mcp = async (name, args = {}) => {
    const { result } = (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).body;
    if (result.isError) throw new Error(result.content[0].text);
    return JSON.parse(result.content[0].text);
  };

  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...APART, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 1366, height: 800 }, acceptDownloads: false });
  const publicPage = (c) => c.route(`${SITE}/**`, (route) => {
    const file = path.join(DIST, new URL(route.request().url()).pathname.replace(/^\/app\//, '') || 'index.html');
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(file), contentType: file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
  });
  await publicPage(context);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const coverage = process.env.WG_COVERAGE ? await require('./browser-coverage.cjs').record(page) : null;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  const open = async (url, p = page) => { await p.goto(url); await p.waitForFunction(() => window.__sdr && window.__sdr.frames > 2 && window.__sdr.params, null, { timeout: 20000 }); };
  const agent = (tool, args = {}, p = page) => p.evaluate(([t, a]) => window.WaveglassApp.AGENT[t](a), [tool, args]);
  const receives = (id, p = page) => p.waitForFunction((x) => window.__sdr.params.profile === x, id, { timeout: 10000 });
  // the receivers beside the buttons; the groups under them list modulations, and name a button's receiver too
  const offers = (p = page) => p.$$eval('#in-profile > option', (all) => all.map((o) => o.value).filter(Boolean));
  const editor = async (p = page) => { await pane(p, 'sound'); await p.click('#btn-profiles'); await p.waitForSelector('#profile-dialog[open]'); };
  const put = async (source, p = page) => {
    await p.fill('#profile-source', source);
    await p.click('#profile-put');
    await p.waitForFunction(() => document.querySelector('#profile-errors li') && !document.getElementById('profile-put').disabled, null, { timeout: 20000 });
    return p.textContent('#profile-errors');
  };
  const told = (plan) => ({ registry: plan.registry, profile: plan.profile, blocks: plan.nodes.map((n) => n.block), values: Object.fromEntries(Object.entries(plan.parameters).map(([k, p]) => [k, p.value])) });
  const near = (hz, name) => assert.ok(Math.abs(hz - STATION.tone_hz) < 6, `${name} hears ${hz} Hz, the station sends ${STATION.tone_hz} Hz`);

  await step('an old link receives as it did: its mode, its width and its de-emphasis', async () => {
    await open(`${at}/?${THERE}&m=nfm&bw=11&de=75&step=12500`);
    await receives('waveglass.profile.analog.fm.voice');
    const p = await get('/api/params');
    assert.deepEqual([p.mode, p.width, p.deemph, p.parameters], ['nfm', 11000, 75, { width: 11000, deviation: 5000, audio_cut: 3500, squelch: 4, hang: 250, afc: 2500, ctcss: true }]);
    assert.equal(await page.inputValue('#in-width'), '11000');
    assert.equal(await page.inputValue('#in-deviation'), '5000');
    await pane(page, 'sound');
    await page.fill('#in-audio_cut', '3000');
    await page.press('#in-audio_cut', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.parameters.audio_cut === 3000);
    assert.equal(new URL(page.url()).searchParams.get('p.audio_cut'), '3000', 'and a link says it');
    await page.fill('#in-audio_cut', '3500');
    await page.press('#in-audio_cut', 'Enter');
    await page.waitForFunction(() => window.__sdr.params.parameters.audio_cut === 3500);
    near((await agent('listen', { seconds: 1 })).dominant_hz, 'the page');
  });

  await step('the settings open beside the receiver, are kept as a preset and come back with it', async () => {
    const set = (k) => page.evaluate((name) => window.__sdr.params.parameters[name], k);
    const until = (k, v) => page.waitForFunction(([name, value]) => window.__sdr.params.parameters[name] === value, [k, v]);
    assert.equal(await page.isVisible('#receiver-settings'), false);
    await page.click('#btn-settings');
    assert.equal(await page.getAttribute('#btn-settings', 'aria-expanded'), 'true');
    assert.equal(await page.locator('#profile-options').count(), 1, 'one set of controls, moved and not drawn twice');
    // every parameter the profile declares, but the two with sliders of their own
    const own = await page.evaluate(() => Object.keys(window.__sdr.params.parameters).filter((k) => k !== 'width' && k !== 'squelch'));
    assert.ok(['deviation', 'audio_cut', 'afc', 'ctcss'].every((k) => own.includes(k)), own.join());
    for (const k of own) assert.equal(await page.locator(`#receiver-settings #in-${k}`).count(), 1, k);
    const usual = await set('afc');
    const squelch = await set('squelch');
    const was = page.viewportSize();
    const afc = usual === 1500 ? 1000 : 1500;
    try {
      await page.fill('#receiver-settings [data-parameter="afc"]', String(afc));
      await page.press('#receiver-settings [data-parameter="afc"]', 'Enter');
      await until('afc', afc);
      await page.waitForFunction((v) => new URL(location).searchParams.get('p.afc') === v, String(afc)); // a link says it too
      await agent('receiver_apply', { parameters: { squelch: 7 } });
      await until('squelch', 7);
      await page.click('#btn-settings-keep');
      assert.match(await page.textContent('#settings-kept'), /MHz/);
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.memories')).find((m) => m.mode === 'nfm'));
      assert.deepEqual([kept.parameters.squelch, kept.parameters.afc], [7, afc]);
      await page.click('#btn-settings-reset');
      await until('squelch', squelch);
      await until('afc', usual);
      await page.keyboard.press('Escape');
      assert.deepEqual([await page.isVisible('#receiver-settings'), await page.evaluate(() => document.activeElement.id), await page.locator('#receiver-settings #profile-options').count()], [false, 'btn-settings', 0]);
      await pane(page, 'memories');
      await page.click(`#memories-list [data-recall="${kept.hz}"][data-mode="nfm"]`);
      await until('squelch', 7);
      await until('afc', afc);
      await page.click(`#memories-list [data-forget="${kept.hz}"][data-mode="nfm"]`);
      await page.click('#btn-settings');
      await page.click('#btn-settings-reset');
      await until('squelch', squelch);
      await page.click('#btn-settings-close');
      assert.equal(await set('afc'), usual);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.click('#btn-settings');
      const seen = await page.evaluate(() => ({ button: document.getElementById('btn-settings').getBoundingClientRect().height, over: document.documentElement.scrollWidth - innerWidth, right: document.getElementById('receiver-settings').getBoundingClientRect().right }));
      assert.ok(seen.button >= 44 && seen.over <= 0 && seen.right <= 390, JSON.stringify(seen));
      await page.click('#btn-settings-close');
    } finally {
      await page.setViewportSize(was);
      await forget(page, await page.evaluate(() => window.__sdr.dial));
      await page.evaluate(() => { if (!document.getElementById('receiver-settings').classList.contains('hidden')) document.getElementById('btn-settings').click(); });
      await agent('receiver_apply', { parameters: { squelch, afc: usual } });
    }
  });

  const DIGITAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'sim/stations.json'), 'utf8')).stations.find((s) => s.symbol_rate);
  // A receiver begun anew (the other one, or another setting) has not found the symbols yet, and the panel is
  // painted every 300 ms: numbers and words asked for one after the other can be of two receivers. So all of it
  // is asked for at one moment: the newest reading, what is painted, and whose reading it is.
  const drawn = async (p, what, { where = null, rolloff = DIGITAL.rolloff } = {}) => {
    const ask = { hz: Math.round(DIGITAL.mhz * 1e6), rate: `${DIGITAL.symbol_rate} Bd`, width: Math.round(DIGITAL.symbol_rate * (1 + rolloff)), where };
    const look = ({ hz, rate, width, where: from }, all) => {
      const { last, params, player } = window.__sdr;
      const c = (last && last.channel) || {};
      const s = c.symbols || { points: [] };
      const text = (q) => (document.querySelector(q) || {}).textContent || '';
      const advice = document.querySelector('[data-advice]');
      const canvas = document.querySelector('#band-panels canvas[role="img"]');
      const [, dots, away] = /^(\d+) dots stand around the 4 places, ([\d.]+) %/.exec(text('[data-reading]')) || [];
      const seen = { listen: params && params.listen, from: c.listen === undefined ? 'server' : 'browser', width: c.bandwidth, locked: s.locked, evm: s.evm, carrier: s.carrier, points: s.points.length,
        dots, away, rate: text('#symbols-rate'), label: canvas && canvas.getAttribute('aria-label'), advice: !!advice && !!advice.offsetParent, play: document.getElementById('btn-play').disabled, player: !!player };
      const holds = seen.listen === hz && (!from || seen.from === from) && seen.width === width && seen.locked && seen.evm < 0.15 && Math.abs(seen.carrier) < 100 && seen.points === 512
        && dots === '256' && Number(away) < 15 && seen.rate === rate && seen.label === 'Constellation: QPSK. locked' && !seen.advice && seen.play && !seen.player;
      return all || holds ? seen : false;
    };
    await p.waitForFunction(look, ask, { timeout: 30000 }).catch(async (e) => {
      throw new Error(`${what}: ${JSON.stringify(await p.evaluate(`(${look})(${JSON.stringify(ask)}, true)`))}: ${e.message}`);
    });
  };
  const digital = (at0) => `${at0}/?f=${(DIGITAL.mhz - 0.5).toFixed(3)}&sr=2&listen=${DIGITAL.mhz}&m=qpsk`;
  await step('a digital signal is drawn as its points and gives no sound, from the server\'s receiver and from the browser\'s', async () => {
    try {
      await open(`${digital(at)}&rx=server`);
      await drawn(page, 'the server\'s receiver', { where: 'server' });
      await assert.rejects(agent('listen', { seconds: 0.5 }), /gives points and no sound/);
      await page.keyboard.press('Space');
      assert.equal(await page.evaluate(() => !!window.__sdr.player), false, 'Space starts nothing');
      // the drawing has a tab of its own among those of the view: left and come back to, it stands as before
      for (const kind of await page.$$eval('#band-tabs [role="tab"]', (l) => l.map((t) => t.dataset.panel))) {
        await page.click(`#tab-${kind}`);
        assert.ok(await page.isVisible(`#panel-${kind}`), kind);
      }
      await page.click('#tab-constellation');
      await drawn(page, 'its tab pressed', { where: 'server' });
      await open(`${digital(at)}&rx=browser`);
      await drawn(page, 'the browser\'s receiver', { where: 'browser' });
      await assert.rejects(mcp('listen', { seconds: 0.5 }), /gives points and no sound/);
      await page.click('#btn-settings');
      assert.equal(await page.locator('#receiver-settings #in-symbol-rate').count(), 1);
      // a wider loop and a near roll-off hold it too
      for (const [k, v] of [['carrier-loop', 25], ['rolloff', 30]]) {
        await page.fill(`#receiver-settings #in-${k}`, String(v));
        await page.press(`#receiver-settings #in-${k}`, 'Tab');
        await page.waitForFunction(([name, x]) => window.__sdr.params.parameters[name] === x, [k, v]);
        await drawn(page, `${k} ${v}`, { where: 'browser', rolloff: k === 'rolloff' ? v / 100 : DIGITAL.rolloff });
      }
      // at another rate it lets go, and says what to try
      await page.fill('#receiver-settings [data-parameter="symbol-rate"]', '7000');
      await page.press('#receiver-settings [data-parameter="symbol-rate"]', 'Enter');
      await page.waitForFunction(() => !window.__sdr.last.channel.symbols.locked && document.querySelector('[data-advice]').offsetParent);
      assert.equal(new URL(page.url()).searchParams.get('p.symbol-rate'), '7000', 'a link says it');
      await page.click('#btn-settings-keep');
      await page.click('#btn-settings-reset');
      await page.waitForFunction(() => window.__sdr.params.parameters['symbol-rate'] === 4800);
      await page.keyboard.press('Escape');
      await drawn(page, 'back at its own rate', { where: 'browser' });
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('waveglass.memories')).find((m) => m.mode === 'qpsk'));
      assert.equal(kept.parameters['symbol-rate'], 7000);
      await pane(page, 'memories');
      await page.click(`#memories-list [data-recall="${kept.hz}"][data-mode="qpsk"]`);
      await page.waitForFunction(() => window.__sdr.params.parameters['symbol-rate'] === 7000);
      await page.click(`#memories-list [data-forget="${kept.hz}"][data-mode="qpsk"]`);
      // a receiver that gives sound again: the drawing leaves and the player is back
      await pane(page, 'tune');
      await page.click('#mode-group [data-mode="nfm"]');
      await page.waitForFunction(() => !document.querySelector('#band-panels [data-advice]') && !document.getElementById('btn-play').disabled);
    } finally {
      await forget(page, Math.round(DIGITAL.mhz * 1e6));
      await page.evaluate(() => { if (!document.getElementById('receiver-settings').classList.contains('hidden')) document.getElementById('btn-settings').click(); });
      if (await page.evaluate(() => window.__sdr.params.mode !== 'nfm')) await agent('tune', { mode: 'nfm' });
    }
  });
  await step('where the channel does not reach this browser, the points come from the server\'s receiver, and the page says so', async () => {
    const gone = (route) => route.abort();
    await context.route('**/api/iq*', gone);
    try {
      await open(`${digital(at)}&rx=browser`);
      await page.waitForFunction(() => window.__sdr.rxWhere === 'server' && /^the receiver stopped: /.test(document.getElementById('radio-state').textContent), null, { timeout: 30000 });
      await context.unroute('**/api/iq*', gone);
      await drawn(page, 'the server\'s receiver, fallen back to', { where: 'server' });
      await page.click('#mode-group [data-mode="nfm"]');
      await receives('waveglass.profile.analog.fm.voice');
    } finally {
      await context.unroute('**/api/iq*', gone);
      await open(`${at}/?${THERE}&m=nfm`); // back to the station of the steps after this
    }
  });
  await step('the public page draws a digital signal by itself, and the drawing fits a phone', async () => {
    const p = await context.newPage();
    try {
      await open(digital(`${SITE}/app`), p);
      await drawn(p, 'the public page');
      // what draws itself follows a new width a frame later; a page that stays too wide is refused by the checks below
      const wide = async (width) => {
        await p.setViewportSize({ width, height: 844 });
        await p.waitForFunction((w) => innerWidth === w && document.documentElement.scrollWidth <= w, width, { timeout: 10000 }).catch(() => {});
      };
      for (const width of [390, 768, 1024, 1440]) {
        await wide(width);
        const box = await p.locator('#band-panels canvas[role="img"]').boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width && box.width >= 150 && Math.abs(box.width - box.height) < 2, `${width}: ${JSON.stringify(box)}`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: no sideways scroll`);
      }
      assert.equal(await p.textContent('[data-rate]'), 'The receiver can say locked at a wrong symbol rate too, so the rate has to be known.');
      assert.equal(await p.isVisible('[data-rate]'), true, 'it stands beside the lock');
      // The receiver of the longest name. No station here sends its modulation, so the words of a lock are put into
      // the panel it painted, and measured before it is painted again.
      const { profiles } = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/profiles.json'), 'utf8')).registry;
      const [long] = profiles.filter((x) => x.table).sort((x, y) => y.label.length - x.label.length);
      await open(`${digital(`${SITE}/app`).replace(/m=qpsk$/, '')}m=${long.aliases[0]}`, p);
      await p.waitForFunction((label) => document.querySelector('#band-panels [data-name]')?.textContent === label, long.label);
      for (const width of [320, 390, 1024, 1440]) {
        await wide(width);
        const seen = await p.evaluate((places) => {
          const at = (q) => document.querySelector(`#band-panels ${q}`);
          at('[data-state]').textContent = 'locked';
          at('[data-reading]').textContent = `256 dots stand around the ${places} places, 12.3 % away from them on average.`;
          at('[data-rate]').classList.remove('hidden');
          at('[data-advice]').classList.add('hidden');
          const box = (e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; };
          return { panel: box(document.getElementById('band-panels')), drawing: box(at('canvas[role="img"]')), over: document.documentElement.scrollWidth - innerWidth,
            words: ['state', 'name', 'reading', 'rate'].map((k) => { const e = at(`[data-${k}]`); return { k, ...box(e), cut: getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth }; }) };
        }, long.table.length);
        const { panel, drawing, words, over } = seen;
        const said = `${width}: ${JSON.stringify(seen)}`;
        assert.ok(over <= 0, said);
        for (const w of words) {
          assert.ok(w.right > w.left && !w.cut && w.left >= Math.max(0, panel.left) && w.right <= Math.min(width, panel.right) + 1, `${w.k} at ${said}`);
          assert.ok(w.bottom <= drawing.top || w.left >= drawing.right || w.right <= drawing.left, `${w.k} lies on the drawing at ${said}`);
        }
      }
    } finally {
      await p.close();
    }
  });

  await step('a package that does not hold is refused in words, and nothing of it is published', async () => {
    const was = await get('/api/profiles');
    await editor();
    assert.match(await page.textContent('#profile-where'), /this server/);
    const [guide] = await Promise.all([context.waitForEvent('page'), page.click('#profile-dialog a')]);
    assert.match(guide.url() || '', /^(about:blank|https:\/\/github\.com\/korczis\/waveglass\/.*profiles\/README\.md)/);
    await guide.close();
    assert.match(await put(PACKAGE), /admin key/, 'nobody adds a receiver without it');
    await page.evaluate((k) => sessionStorage.setItem('waveglass.admin', k), KEY);
    assert.match(await put(PACKAGE.replace('max: 10000', 'max: 90000')), /width/);
    assert.match(await put('compose(['), /package:1: Syntax error/);
    assert.match(await put(PACKAGE.replaceAll('local.profile', 'waveglass.profile')), /belong to the shipped/);
    assert.deepEqual(await get('/api/profiles'), was);
    await page.click('#profile-close');
  });

  await step('the same package, whole: the page, HTTP, MCP and WebMCP tell one story of it', async () => {
    await editor();
    assert.match(await put(PACKAGE), /is in/);
    assert.match(await page.textContent('#profile-list'), new RegExp(NARROW));
    await page.click('#profile-close');
    assert.ok((await offers()).includes(NARROW));
    await page.selectOption('#in-profile', NARROW);
    await receives(NARROW);
    assert.equal(await page.inputValue('#in-step'), '6250', 'its own step');
    await page.fill('#in-deviation', '2400');
    await page.press('#in-deviation', 'Tab');
    await page.waitForFunction(() => window.__sdr.params.parameters.deviation === 2400);
    const http = await get('/api/plan');
    const want = { registry: (await get('/api/profiles')).revision, profile: NARROW, blocks: ['waveglass.block.receiver.fm-voice', 'waveglass.block.sink.audio'], values: { width: 8000, deviation: 2400, audio_cut: 3000, squelch: 4, hang: 250, afc: 2500, ctcss: true } };
    assert.deepEqual(told(http.plan), want);
    assert.equal(http.plan.parameters.deviation.origin, 'request');
    assert.deepEqual(await mcp('receiver_plan'), http);
    assert.deepEqual(await agent('receiver_plan'), http);
    assert.deepEqual(await agent('receiver_profiles'), await mcp('receiver_profiles'));
    assert.deepEqual(await agent('receiver_profile', { profile: NARROW }), await mcp('receiver_profile', { profile: NARROW }));
    assert.deepEqual([await page.inputValue('#in-width'), await page.inputValue('#in-deviation'), await page.inputValue('#in-audio_cut'), await page.isVisible('#in-stereo').catch(() => false)], ['8000', '2400', '3000', false]);
    assert.match(page.url(), /p\.deviation=2400/);
    // and as the description of the API says it: nothing it does not name, nothing it promises left out
    const { schemas } = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/openapi.json'), 'utf8')).components;
    const all = await get('/api/profiles');
    for (const [what, schema, value] of [['the plan', schemas.Plan, http], ['its plan', schemas.Plan.properties.plan, http.plan], ...all.profiles.map((p) => [p.id, schemas.Profile, p]),
      ...all.profiles.flatMap((p) => Object.entries(p.parameters).map(([k, v]) => [`${p.id} ${k}`, schemas.Parameter, v]))]) {
      assert.deepEqual(Object.keys(value).filter((k) => !schema.properties[k]), [], what);
      assert.deepEqual((schema.required || []).filter((k) => !(k in value)), [], what);
    }
  });

  await step('it receives: the station\'s tone, from the server\'s receiver and from the browser\'s', async () => {
    near((await mcp('listen', { seconds: 1 })).dominant_hz, 'the server');
    near((await agent('listen', { seconds: 1 })).dominant_hz, 'the page');
    await pane(page, 'sound');
    await page.click('label[for="rx-browser"]');
    await page.waitForFunction(() => window.__sdr.rxWhere === 'browser');
    near((await agent('listen', { seconds: 1 })).dominant_hz, 'the receiver in this browser');
    await page.click('label[for="rx-server"]');
  });

  await step('one squelch: it reads the noise for a voice, and the level for a broadcast', async () => {
    const squelch = () => page.evaluate(() => [document.getElementById('squelch-rule').textContent, document.getElementById('in-squelch').max, document.querySelectorAll('[id="in-squelch"]').length]);
    await page.click('#mode-group [data-mode="nfm"]');
    await receives('waveglass.profile.analog.fm.voice');
    assert.deepEqual(await squelch(), ['by noise', '30', 1]);
    assert.equal(await page.textContent('#out-squelch'), '4 dB', 'an empty channel is silent before anybody sets anything');
    await page.locator('#in-squelch').fill('30');
    await page.waitForFunction(() => window.__sdr.params.parameters.squelch === 30);
    assert.equal((await get('/api/params')).parameters.squelch, 30, 'for everybody who hears this radio');
    assert.match(page.url(), /p\.squelch=30/);
    await page.locator('#in-squelch').fill('0');
    await page.waitForFunction(() => window.__sdr.params.parameters.squelch === 0);
    await page.click('#mode-group [data-mode="wfm"]');
    await receives('waveglass.profile.analog.fm.broadcast');
    assert.deepEqual(await squelch(), ['by level', '40', 1]);
  });

  await step('a package with expressions is read before it is taken, and says what they do', async () => {
    const ruled = fs.readFileSync(path.join(ROOT, 'docs/examples/profiles/only-our-group.rhai'), 'utf8');
    const id = 'local.profile.analog.fm.our-group';
    await editor();
    assert.match(await put(ruled), /They only compute[\s\S]*usual && tone_hz == 88\.5/);
    assert.equal(await page.textContent('#profile-put'), 'Add it with these expressions');
    assert.ok(!(await get('/api/profiles')).profiles.some((p) => p.id === id));
    await page.click('#profile-put');
    await page.waitForFunction(() => /is in/.test(document.getElementById('profile-errors').textContent), null, { timeout: 20000 });
    await page.click('#profile-close');
    await page.selectOption('#in-profile', id);
    await receives(id);
    assert.equal(await page.textContent('#squelch-rule'), 'by a rule');
    assert.match(await page.textContent('#profile-options'), /tone_hz == 88\.5/);
    await page.waitForFunction(() => window.__sdr.last && window.__sdr.last.rules && window.__sdr.last.rules.for.includes('squelch'));
    await page.click('#mode-group [data-mode="nfm"]');
    await receives('waveglass.profile.analog.fm.voice');
    await editor();
    await page.click(`[data-remove="${id}"]`);
    await page.waitForFunction(() => /Removed/.test(document.getElementById('profile-errors').textContent));
    await page.click('#profile-close');
    await page.selectOption('#in-profile', NARROW);
    await receives(NARROW);
  });

  await step('a plan changes nothing, and a change made from an old one is refused', async () => {
    const { configuration } = await get('/api/plan');
    const next = await agent('receiver_plan', { profile: 'am' });
    assert.deepEqual([next.plan.profile, next.restarts, (await get('/api/plan')).configuration], ['waveglass.profile.analog.am.voice', true, configuration]);
    await mcp('receiver_apply', { parameters: { width: 9000 } });
    await page.waitForFunction(() => document.getElementById('in-width').value === '9000', null, { timeout: 10000 });
    await assert.rejects(agent('receiver_apply', { parameters: { width: 7000 }, expect: configuration }), /somebody tuned/);
    await assert.rejects(agent('receiver_apply', { depth: 1 }), /unknown argument/);
    await assert.rejects(agent('receiver_profile', { profile: 'nobody' }), /no profile/);
  });

  await step('it stays over a restart, is not taken from under a listener, and is taken out after', async () => {
    server.removeAllListeners('exit');
    server.kill();
    await new Promise((r) => server.once('exit', r));
    at = await serve();
    await open(`${at}/?${THERE}&m=${NARROW}&bw=8&p.deviation=2300&step=6250`);
    await receives(NARROW);
    assert.equal((await get('/api/params')).parameters.deviation, 2300, 'the link says its parameters');
    await page.evaluate((k) => sessionStorage.setItem('waveglass.admin', k), KEY);
    await editor();
    await page.click(`[data-remove="${NARROW}"]`);
    await page.waitForSelector('#profile-errors li');
    assert.ok((await get('/api/profiles')).profiles.some((p) => p.id === NARROW), 'a radio receives with it');
    await page.click('#profile-close');
    await page.click('#mode-group [data-mode="nfm"]');
    await receives('waveglass.profile.analog.fm.voice');
    await editor();
    await page.click(`[data-remove="${NARROW}"]`);
    await page.waitForFunction(() => /Removed/.test(document.getElementById('profile-errors').textContent));
    await page.click('#profile-close');
    assert.equal((await get('/api/profiles')).profiles.length, SHIPPED.length);
    // in the menu too, those that are a modulation under its family
    assert.deepEqual((await page.$$eval('#in-profile option:not([disabled], [data-used])', (all) => all.map((o) => o.value).filter(Boolean))).sort(), SHIPPED.map((p) => p.id).sort());
  });

  await step('on the public page the browser keeps it, receives with it, and the server says it has none', async () => {
    await open(`${SITE}/app/?${THERE}&m=nfm`);
    await editor();
    assert.match(await page.textContent('#profile-where'), /this browser/);
    assert.match(await put(PACKAGE.replace('"default": 2500', '"default": 2501')), /step/);
    assert.equal(await page.evaluate(() => localStorage.getItem('waveglass.profiles')), null, 'nothing of it is kept');
    await page.setInputFiles('#profile-file', path.join(ROOT, 'docs/examples/profiles/voice-narrow.rhai'));
    await page.waitForFunction((t) => document.getElementById('profile-source').value === t, PACKAGE);
    await page.press('#profile-source', 'Control+Enter');
    await page.waitForFunction(() => /is in/.test(document.getElementById('profile-errors').textContent), null, { timeout: 20000 });
    await page.click('#profile-close');
    await agent('receiver_apply', { profile: NARROW });
    await receives(NARROW);
    const { plan } = await agent('receiver_plan');
    assert.deepEqual([plan.target, /^browser-[0-9a-f]{12}$/.test(plan.authority), told(plan).values], ['wasm', true, { width: 8000, deviation: 2500, audio_cut: 3000, squelch: 4, hang: 250, afc: 2500, ctcss: true }]);
    near((await agent('listen', { seconds: 1 })).dominant_hz, 'the public page');
    const { status, body } = await post('/api/plan', { profile: NARROW });
    assert.deepEqual([status, body.refusals[0].code], [400, 'unknown_profile'], 'the server is not told of it');
    await assert.rejects(mcp('receiver_profile', { profile: NARROW }), /is installed on this radio/);
  });

  await step('a station kept with it is kept without it, and its link says what is missing', async () => {
    await page.click('#btn-remember');
    const link = page.url();
    await page.click('#mode-group [data-mode="wfm"]');
    await receives('waveglass.profile.analog.fm.broadcast');
    await page.reload();
    await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 2);
    assert.ok((await offers()).includes(NARROW), 'kept over a visit');
    await editor();
    await page.click(`[data-edit="${NARROW}"]`);
    assert.equal(await page.inputValue('#profile-source'), PACKAGE);
    await page.click(`[data-remove="${NARROW}"]`);
    await page.waitForFunction(() => /Removed/.test(document.getElementById('profile-errors').textContent));
    await page.click('#profile-close');
    await pane(page, 'memories');
    await page.click(`#memories-list [data-recall][data-mode="${NARROW}"]`);
    await page.waitForFunction((n) => document.getElementById('tune-error').textContent.includes(n), NARROW);
    await page.click('#btn-remember');
    assert.ok(await page.evaluate((n) => localStorage.getItem('waveglass.memories').includes(n), NARROW), 'a change of the list keeps it');
    await open(link);
    assert.match(await page.textContent('#tune-error'), new RegExp(`no receiver ${NARROW}`));
    assert.equal(await page.evaluate(() => window.__sdr.params.listen), Math.round(STATION.mhz * 1e6), 'the rest of the link is tuned');
  });

  await step('a band that is only looked at gives no sound, and says with what it can be heard', async () => {
    await open(`${SITE}/app/`);
    await pane(page, 'tune');
    await chooseBand(page, 'ads-b');
    await receives('waveglass.profile.analysis.spectrum');
    assert.equal(await page.isDisabled('#in-width'), true);
    assert.equal(await page.evaluate(() => window.__sdr.last.channel), null);
    await page.click('#btn-hear');
    await receives('waveglass.profile.analog.am.voice');
    await page.keyboard.press('1');
    await receives('waveglass.profile.analog.fm.broadcast');
  });

  await step('on a phone the receivers are at hand: 44 px each, nothing past the edge', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await publicPage(phone);
    const p = await phone.newPage();
    p.on('pageerror', (e) => errors.push(e.stack));
    await open(`${SITE}/app/?${THERE}&m=nfm`, p);
    for (const s of ['#mode-group button', '#in-profile', '#btn-settings', '#in-step']) for (const box of await p.locator(s).all()) assert.ok((await box.boundingBox()).height >= 44, s);
    await p.selectOption('#in-profile', 'waveglass.profile.analysis.spectrum');
    await receives('waveglass.profile.analysis.spectrum', p);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    await p.screenshot({ path: path.join(OUT, 'profiles-phone.png') });
    for (const width of [390, 412, 430]) { // five buttons take a row of their own, so the lists can be read
      await p.setViewportSize({ width, height: 844 });
      for (const s of ['#in-profile', '#in-step']) { const w = (await p.locator(s).boundingBox()).width; assert.ok(w >= 100, `${width} px: ${s} is ${w} px wide`); }
    }
    // the row of the receiver holds its width at every size and in both languages: it was cut at 1280. All that does
    // not hold is said at once, with what was measured
    const wrong = [];
    for (const language of ['en', 'cs']) {
      if (language === 'cs') await open(`${at}/?lang=cs&${THERE}&m=nfm`, p);
      assert.equal(await p.evaluate(() => document.documentElement.lang), language);
      for (const width of [320, 768, 1024, 1100, 1280, 1366, 1440, 1536, 1920]) {
        await p.setViewportSize({ width, height: 844 });
        const { parts, group, wide, of, row, number } = await p.evaluate(() => {
          const get = (id) => document.getElementById(id);
          const box = (e) => { const { left, right, top, height } = e.getBoundingClientRect(); return { left: Math.round(left), right: Math.round(right), middle: Math.round(top + height / 2) }; };
          const ids = ['btn-auto-receiver', 'mode-group', 'in-profile', 'btn-settings', 'in-step', 'now-mode'];
          return { parts: Object.fromEntries(ids.map((id) => [id, box(get(id))])), group: box(get('mode-group')), wide: box(get('in-width')),
            of: box(get('mode-group').parentElement), row: box(get('in-width').parentElement), number: box(get('btn-width-reset')) };
        });
        const fault = (what, seen) => wrong.push(`${language} ${width} px: ${what}: ${JSON.stringify(seen)}`);
        if (number.right > row.right + 1) fault('the width ends outside its row', { number, row });
        if (width >= 1024 && Object.values(parts).some((x) => Math.abs(x.middle - group.middle) >= 12)) fault('the receivers take two rows', { of, ...parts });
        if (width >= 1024 && Object.values(parts).some((x) => x.right > of.right + 1)) fault('the receivers end outside their row', { of, ...parts });
        if (width >= 1280 && Math.abs(wide.middle - group.middle) >= 12) fault("the channel's width has a row of its own", { of, group, wide });
      }
    }
    assert.deepEqual(wrong, []);
    await phone.close();
  });

  await step('a part of the page that does not come is asked for again, and then said', async () => {
    let asked = 0;
    const p = page; // the page whose coverage is read
    const drops = (n) => p.route('**/profile.wasm', (route) => (++asked > n ? route.fallback() : route.fulfill({ status: 503, body: '' })));
    await drops(1);
    await open(`${SITE}/app/`, p);
    assert.equal(asked, 2);
    await p.unroute('**/profile.wasm');
    await drops(Infinity);
    await p.reload();
    await p.waitForFunction(() => /did not load \(profile\.wasm: 503\)/.test(document.getElementById('tune-error').textContent));
    await p.unroute('**/profile.wasm');
  });

  await step('neither the program nor the page changed a byte, and no script failed', async () => {
    assert.deepEqual(sums(), before);
    assert.deepEqual(errors, []);
  });
  await page.screenshot({ path: path.join(OUT, 'profiles.png') });
  if (coverage) fs.writeFileSync(process.env.WG_COVERAGE, JSON.stringify(await coverage.stop()));
  await browser.close();
})().catch((e) => { failures += 1; console.log(`FAIL ${e.stack}`); }).finally(() => {
  if (server) { server.removeAllListeners('exit'); server.kill(); }
  fs.rmSync(state, { recursive: true, force: true });
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exitCode = failures ? 1 : 0;
});

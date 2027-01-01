// The examples a contributor starts from (examples/bands, examples/panels, examples/cards): each is
// dropped into its folder in a copy of this repository, the page is built there as CI builds it, and
// a browser sees the band, the panel and the card work, in English and Czech, on a desktop and a phone.
//
//   node test/examples.cjs [--chrome /usr/bin/google-chrome] [--out test/.out]
//
// The simulator has nobody on CB, so the panel and the card are asked for by PMR446, whose simulated
// station is on the air, and by CB for what they say while nothing is heard. Exit 0 pass, 1 fail.
'use strict';
/* the panel and the card hold no rule of their own to prove: they sort and print what the page hands them */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { execFileSync, spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const { chooseBand, pane } = require('./panes.cjs');
const v8lines = require('./v8lines.cjs');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(flag('--out', path.join(__dirname, '.out')));
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const PAINT_MS = 5; // a panel is painted three times a second beside the spectrum's thirty frames
const EXAMPLES = { band: 'examples/bands/cb-radio.rhai', panel: 'examples/panels/loudest.js', card: 'examples/cards/last-call.js' };
const place = (file) => file.replace('examples/', ''); // the same way below the folder it is copied to

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message.split('\n').filter((l) => l.trim()).slice(0, 6).join(' ')}`); }
}

/** A copy of what git holds of this tree, with the libraries and the built wasm beside it. */
function copy() {
  const to = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'waveglass-examples-'))); // a script knows itself by its real path
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(to, f), fs.constants.COPYFILE_FICLONE);
  }
  fs.cpSync(path.join(ROOT, 'src/wasm'), path.join(to, 'src/wasm'), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(to, 'node_modules'));
  return to;
}
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const at = copy();
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  // the cards of links to a page are not what is tested, and drawing 1500 of them takes minutes: no renderer, so they stay SVG
  const bin = path.join(at, '.bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'rsvg-convert'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const run = (script, ...args) => spawnSync(process.execPath, [path.join(at, 'scripts', script), ...args],
    { cwd: at, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, WAVEGLASS_REVISION: revision }, maxBuffer: 1 << 26 });
  let server;
  let browser;
  try {
    const schema = path.join(at, 'server/band.schema.json');
    const words = path.join(at, 'i18n/cs.json');

    await step('three keys are a band: the example of the guide in place of the shipped CB', () => {
      const guide = fs.readFileSync(path.join(ROOT, 'docs/guides/bands.md'), 'utf8');
      const text = fs.readFileSync(path.join(ROOT, EXAMPLES.band), 'utf8');
      assert.ok(guide.includes(`\`\`\`rhai\n${text}\`\`\``), 'the guide shows the example as it is');
      fs.copyFileSync(path.join(ROOT, EXAMPLES.band), path.join(at, place(EXAMPLES.band)));
      const r = run('bands.mjs');
      assert.equal(r.status, 0, r.stderr);
      const { plan, ...cb } = json(path.join(at, 'server/bands.json')).bands.find((b) => b.id === 'cb-radio');
      assert.deepEqual([cb.label, cb.mhz, cb.mode, cb.card, plan], ['CB radio', 27.205, 'am', 'channel', []]);
    });

    await step('a panel and a card no contract names are refused by name, and taken once it does', () => {
      fs.copyFileSync(path.join(ROOT, EXAMPLES.panel), path.join(at, 'src', place(EXAMPLES.panel)));
      fs.copyFileSync(path.join(ROOT, EXAMPLES.card), path.join(at, 'src', place(EXAMPLES.card)));
      for (const id of ['pmr446', 'cb-radio']) {
        const file = path.join(at, 'bands', `${id}.rhai`);
        const text = fs.readFileSync(file, 'utf8');
        fs.writeFileSync(file, text.replace(/,?\s*\}\s*$/, ', panels: ["loudest", "log"], card: "last-call" }\n'));
      }
      const refused = run('bands.mjs');
      assert.equal(refused.status, 2);
      assert.match(refused.stderr, /bands\/pmr446\.rhai: .*loudest/);
      assert.match(refused.stderr, /bands\/pmr446\.rhai: .*last-call/);
      const s = json(schema);
      s.properties.panels.items.enum.push('loudest');
      s.properties.card.enum.push('last-call');
      save(schema, s);
      const r = run('bands.mjs');
      assert.equal(r.status, 0, r.stderr);
      assert.equal(run('routes.mjs').status, 0);
    });

    await step('the build names each word without a Czech one, and takes them from examples/cs.json', () => {
      const first = run('build.mjs');
      assert.notEqual(first.status, 0);
      const said = (what) => [...first.stderr.matchAll(new RegExp(`^  ${what}: (.*)$`, 'gm'))].map((m) => m[1]);
      const example = json(path.join(ROOT, 'examples/cs.json')); // the shape of i18n/cs.json: what is translated, what stays as it is
      const mine = { ...example.messages, ...Object.fromEntries(example.same.map((x) => [x, x])) };
      const asked = said('no translation');
      assert.deepEqual({ missing: asked.filter((x) => !(x in mine)), idle: Object.keys(mine).filter((x) => !asked.includes(x)) }, { missing: [], idle: [] }, `examples/cs.json is not the new words: ${JSON.stringify({ missing: asked.filter((x) => !(x in mine)), idle: Object.keys(mine).filter((x) => !asked.includes(x)) })}`);
      const c = json(words);
      for (const gone of said('nothing says')) { delete c.messages[gone]; c.same = c.same.filter((x) => x !== gone); } // the words of the CB it replaced
      Object.assign(c.messages, example.messages);
      c.same.push(...example.same);
      save(words, c);
      const second = run('build.mjs');
      assert.equal(second.status, 0, second.stderr.slice(0, 1500));
    });

    if (failures) throw new Error('no page was built, so there is none to look at');

    // the built page, from a port the system gives
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
    server = http.createServer((req, res) => {
      let file = path.join(at, 'dist', decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (file.endsWith(path.sep)) file += 'index.html';
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' });
      fs.createReadStream(file).pipe(res);
    });
    await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
    const site = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
    const painted = new Map(); // example -> which of its characters ran, over every page

    const WORDS = {
      en: { tab: 'Loudest', empty: 'The strongest transmissions stand here once one is heard.', nobody: /nobody yet\s+waiting for a call/, live: /on air|ago/ },
      cs: { tab: 'Nejhlasitější', empty: 'Nejsilnější vysílání tu budou stát, jakmile se nějaké ozve.', nobody: /zatím nikdo\s+čeká na volání/, live: /vysílá|před/ },
    };
    for (const [lang, width, height] of [['en', 1280, 800], ['cs', 390, 844]]) {
      await step(`the panel, the card and the band are in the page, ${lang} at ${width} px`, async () => {
        const w = WORDS[lang];
        const page = await browser.newPage({ viewport: { width, height } });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.coverage.startJSCoverage({ resetOnNavigation: false });
        const base = `${site}/${lang === 'en' ? '' : `${lang}/`}app/`;
        await page.goto(`${base}?demo=1`);
        await page.waitForFunction(() => window.__sdr && window.__sdr.frames > 3);
        assert.deepEqual(errors, [], 'the page starts without an error');
        const tuned = (hz) => page.waitForFunction((f) => window.__sdr.last.freq === f, hz, { timeout: 20000 });
        const card = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('now-playing').innerText), re.source, { timeout: 20000 });
        const choose = async (id) => {
          await pane(page, 'tune');
          await chooseBand(page, id);
          if (width < 1024) { await page.click('#rail [data-pane-open="tune"]'); await page.waitForSelector('#sidebar', { state: 'hidden' }); } // on a phone the pane lies over the view
        };
        // CB of three keys: AM on its frequency, and nobody there
        await choose('cb-radio');
        await tuned(27.205e6);
        assert.equal(await page.evaluate(() => window.__sdr.params.mode), 'am');
        await page.waitForSelector('#tab-loudest', { timeout: 10000 }).catch(async () => { throw new Error(`no tab; the page said ${JSON.stringify(errors)}, and shows ${await page.innerText('#band-view')}`.replace(/\s+/g, ' ')); });
        assert.equal(await page.textContent('#tab-loudest'), w.tab);
        assert.equal(await page.getAttribute('#tab-loudest', 'aria-selected'), 'true', 'the panel asked for first is open');
        assert.ok((await page.innerText('#panel-loudest')).includes(w.empty));
        await card(w.nobody);
        assert.ok(await page.isDisabled('#now-playing button'));
        // PMR446: the simulated station is written down, and a click goes to it
        await choose('pmr446');
        await tuned(446.1e6);
        const row = page.locator('#panel-loudest li button').first();
        await row.waitFor({ timeout: 20000 });
        assert.match(await row.innerText(), /446\.056[\s\S]*\+\d+ dB/);
        assert.ok(await row.locator('[data-bar]').evaluate((b) => b.getBoundingClientRect().width > 10), 'its bar is drawn');
        await card(w.live);
        for (const target of ['#panel-loudest li button', '#now-playing button']) {
          assert.ok((await page.locator(target).first().boundingBox()).height >= 44, `${target} is 44 px`);
          await page.evaluate(() => window.WaveglassApp.AGENT.tune({ listen_mhz: 446.1 }));
          await page.waitForFunction(() => window.__sdr.params.listen === 446.1e6);
          await page.locator(target).first().click();
          await page.waitForFunction(() => Math.abs(window.__sdr.params.listen - 446.05625e6) < 5000, null, { timeout: 10000 });
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing sticks out');
        await page.screenshot({ path: path.join(OUT, `examples-${lang}-${width}.png`) });
        // what the simulator does not say: a name, a call that ended, one louder than before, more than a panel shows; and the cost of it all
        const cost = await page.evaluate(() => {
          const root = document.createElement('div');
          const tools = { root, say: (x, ...v) => x.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), word: (x) => x, listen() {} };
          const now = Date.now();
          const log = Array.from({ length: 200 }, (_, i) => ({ hz: 446e6 + (i % 20) * 12500, from: now - 9000, to: i ? now - 3000 : 0, snr: i % 70, name: i % 2 ? `Channel ${i % 20}` : '' }));
          const panel = window.WaveglassPanels.loudest.make(tools);
          const began = performance.now();
          for (let i = 0; i < 100; i++) panel.paint({ log });
          const ms = (performance.now() - began) / 100;
          const rows = [...root.querySelectorAll('li')].map((li) => li.innerText || li.textContent);
          const said = [log, log.slice(1), []].map((l) => { const own = document.createElement('div'); window.WaveglassCards['last-call'].make({ ...tools, root: own }).paint({ log: l, now }); return own.textContent.replace(/\s+/g, ' ').trim(); });
          return { ms, rows: rows.length, named: rows.some((r) => /Channel \d+ · 446\.\d{3}/.test(r)), said };
        });
        assert.deepEqual([cost.rows, cost.named], [8, true]);
        assert.match(cost.said[0], /^446\.000 on air$/);
        assert.match(cost.said[1], /^Channel 1 · 446\.01[23] 3\.0 s ago$/);
        assert.match(cost.said[2], /^nobody yet waiting for a call$/);
        assert.ok(cost.ms < PAINT_MS, `200 transmissions painted in ${cost.ms.toFixed(2)} ms, over ${PAINT_MS}`);
        console.log(`     ${EXAMPLES.panel}: 200 transmissions painted in ${cost.ms.toFixed(2)} ms of ${PAINT_MS}`);
        for (const { source, functions } of await page.coverage.stopJSCoverage()) {
          const file = [EXAMPLES.panel, EXAMPLES.card].find((f) => source === fs.readFileSync(path.join(ROOT, f), 'utf8'));
          if (!file) continue;
          const p = v8lines.paint(source, functions);
          painted.set(file, painted.has(file) ? v8lines.merge(painted.get(file), p) : p);
        }
        assert.deepEqual(errors, []);
        await page.close();
      });
    }

    await step('every line of the panel and of the card ran', () => {
      assert.deepEqual([...painted.keys()].sort(), [EXAMPLES.card, EXAMPLES.panel]);
      for (const [file, p] of painted) {
        const { uncovered } = v8lines.lines(fs.readFileSync(path.join(ROOT, file), 'utf8'), p);
        assert.deepEqual(uncovered, [], `${file}: lines never run`);
      }
    });
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
    fs.rmSync(at, { recursive: true, force: true });
  }
  console.log(failures ? `examples: ${failures} failed` : 'examples: all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

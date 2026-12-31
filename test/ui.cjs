// Every page of the site opens, and every control of every kind of page is used as a reader uses it
// (rule project.every-control-tested): a link arrives where it says, anything else changes the page,
// and what it wrote into the address comes back after a reload. Pages and controls are read from the
// build by test/ui-probe.js; none is listed here. The radio's own controls (app/) need a radio: the
// suites that have one use them, and this one follows its links.
//
//   node test/ui.cjs [--chrome <path>] [--pages 6]     WG_COVERAGE=<file> also records them
//   --only <text>      the controls whose key has it
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const DIST = path.join(__dirname, '../dist');
const CHROME = flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome');
const SIDE_BY_SIDE = parseInt(flag('--pages', '6'), 10);
const ONLY = flag('--only', '');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.css': 'text/css', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png' };

const serve = () => new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    let f = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/waveglass/, ''));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${s.address().port}/waveglass/`, close: () => s.close() }));
});
const routes = () => fs.readdirSync(DIST, { recursive: true }).map(String).filter((f) => path.basename(f) === 'index.html')
  .map((f) => f.split(path.sep).join('/').slice(0, -'index.html'.length)).sort();

/** `work` over `items`, a few at once. */
async function each(items, work) {
  const left = [...items];
  await Promise.all(Array.from({ length: SIDE_BY_SIDE }, async (_, n) => { while (left.length) await work(left.shift(), n); }));
}


// what stands in the page only after something happened, and how it happens
const FIRST = [
  // the reader comes back to a page older than the site
  { of: /#entity-newer-reload$/, asks: '**/revision.txt*', gets: { body: '0123456789abcdef0123456789abcdef01234567' },
    then: (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))) },
  // a figure's library did not load: it offers to try again
  { of: /-frame button$/, asks: '**/cytoscape.min.js*', gets: { status: 503, body: '' }, then: () => null, once: true },
];

const GONE = 'the control is gone from the page';
const HIDDEN = 'nothing a reader can press shows it';
/** Shows a control as a reader would: opens the menu or the part it is folded into, on a phone if only a phone has it. */
async function reveal(page, key) {
  for (let step = 0; step < 4; step++) {
    const el = (await page.evaluateHandle((k) => window.__uiFind(k), key)).asElement();
    if (!el) throw new Error(GONE);
    if (await el.evaluate((e) => e.checkVisibility() || e.getBoundingClientRect().top < 0)) return el;
    const opener = (await el.evaluateHandle((e) => {
      for (let p = e.parentElement; p; p = p.parentElement) {
        if (p.localName === 'details' && !p.open) return p.querySelector('summary');
        const by = p.id && getComputedStyle(p).display === 'none' && document.querySelector(['aria-controls', 'data-dropdown-toggle', 'data-collapse-toggle', 'data-drawer-toggle'].map((a) => `[${a}="${p.id}"]`).join(', '));
        if (by) return by;
      }
      return null;
    })).asElement();
    if (opener && await opener.isVisible()) { await opener.click(); await page.waitForTimeout(200); } else {
      if (page.viewportSize().width === 390) throw new Error(HIDDEN);
      await page.setViewportSize({ width: 390, height: 844 });
    }
  }
  throw new Error('it stays hidden');
}

/** What the page shows and holds, as text: a control that works changes it. */
const look = () => {
  const own = (e) => [...e.attributes].filter((a) => /^(class|style|hidden|open|aria-|d$|x|y|value|href)/.test(a.name)).map((a) => `${a.name}=${a.value}`).join('|'); // by name: an open details has an attribute with no value
  return `${location.href}\n${document.documentElement.className}\n${[...document.body.querySelectorAll('*')].map((e) => own(e) + ('value' in e ? e.value : '') + (e.checked ? '+' : '')).join('\n')}\n${document.body.textContent}`;
};
const held = (e) => (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value);

/** A radio button that is chosen already: another of its group is chosen first, so that choosing it does something. */
async function unchoose(page, el) {
  const other = (await el.evaluateHandle((e) => { const o = e.type === 'radio' && e.checked && [...document.getElementsByName(e.name)].find((x) => x !== e && !x.disabled); return o ? (o.labels && o.labels[0]) || o : null; })).asElement();
  if (other) { await other.click(); await page.waitForTimeout(400); }
}

async function use(page, el, kind) {
  if (kind === 'slider') {
    await el.focus();
    const end = await el.evaluate((e) => e.value === e.max);
    for (let n = 0; n < 5; n++) await page.keyboard.press(end ? 'ArrowLeft' : 'ArrowRight');
  } else if (kind === 'picker') {
    await el.selectOption(await el.evaluate((e) => [...e.options].find((o) => !o.selected && !o.disabled).value));
  } else if (kind === 'field') {
    await el.click();
    await page.keyboard.type('zz');
  } else if (kind === 'choice') {
    const label = (await el.evaluateHandle((e) => (e.labels && e.labels[0]) || e)).asElement();
    await label.click();
  } else await el.click({ timeout: 8000 });
}

(async () => {
  const site = await serve();
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const failed = [];
  const origin = new URL(site.url).origin;
  // another site is not this one's to test: it answers with an empty page, and the click still leaves for it
  await context.route((u) => u.origin !== origin, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'elsewhere' }));
  await require('./panes.cjs').nobodyWaits(context); // the app asks once, on its own, whether a real radio waits
  const record = require('./ui-record.cjs');
  const first = await context.newPage();
  await record.watch(first);
  const pages = [first, ...await Promise.all(Array.from({ length: SIDE_BY_SIDE - 1 }, () => context.newPage()))];

  // every route answers, runs without an error and says which page it is
  const controls = new Map(); // key -> one page to try it on
  const all = [...routes(), '404.html'];
  await each(all, async (route, n) => {
    const page = pages[n];
    const errors = [];
    const note = (e) => errors.push(e.message);
    page.on('pageerror', note);
    try {
      assert.equal((await page.goto(site.url + route)).status(), 200);
      if (route !== '404.html') assert.equal(await page.$eval('link[rel=canonical]', (l) => new URL(l.href).pathname.replace(/^\/waveglass/, '')), `/${route}`);
      assert.deepEqual(errors, []);
      for (const c of await page.evaluate(() => window.__uiControls())) if (!controls.has(c.key)) controls.set(c.key, { ...c, route });
    } catch (e) { failed.push(`${route || '/'}: ${e.message.split('\n')[0]}`); }
    page.off('pageerror', note);
  });
  // what a library draws stands once it has loaded, so by chance here: test/site.cjs uses all of it
  const { drawn } = await record.readRules();
  const mine = [...controls.values()].filter((c) => c.kind !== 'form' && !drawn.some((d) => c.key.includes(d.within)) && c.key.includes(ONLY) && (c.kind === 'link' || !/^app\/|^cs\/app\//.test(c.route)));
  console.log(`ui: ${all.length} pages opened, ${mine.length} controls to use on them`);

  const fresh = async (page, route) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('about:blank');
    await page.goto(site.url + route);
    await page.waitForLoadState('load');
    // with its first frame the radio takes the layout of its band, which shows some controls on a phone alone
    await page.waitForFunction(() => !('__sdr' in window) || !!window.__sdr.last, null, { timeout: 20000 });
  };
  // a followed link asks for its page and gets 204, which leaves the reader where they were: that the
  // page is there was seen above, and one load of a page serves all its controls
  const asked = new Map();
  await context.route((u) => u.origin === origin, async (r) => {
    const q = r.request();
    const of = q.isNavigationRequest() && pages.find((p) => p.mainFrame() === q.frame());
    if (!of || !asked.has(of)) return r.fallback();
    asked.get(of).push(q.url());
    return r.fulfill({ status: 204 });
  });
  const there = new Set(all.map((r) => new URL(site.url + r).pathname));
  const exists = (u) => there.has(u.pathname) || fs.existsSync(path.join(DIST, decodeURIComponent(u.pathname).replace(/^\/waveglass/, '')));

  async function follow(page, el) {
    // the radio writes its state into its own links once it is tuned
    await page.waitForFunction(() => !('__sdr' in window) || !!window.__sdr.params, null, { timeout: 20000 });
    const want = new URL(await el.evaluate((e) => e.href));
    const here = page.url();
    if (await el.evaluate((e) => e.getBoundingClientRect().top + window.scrollY < 0)) { // shown to the keyboard alone
      await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement.blur(); });
      for (let k = 0; k < 5 && !(await el.evaluate((e) => e === document.activeElement)); k++) await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await page.waitForURL(want.href, { timeout: 5000, waitUntil: 'commit' });
    } else if (await el.evaluate((e) => e.target === '_blank')) {
      const [opened] = await Promise.all([page.waitForEvent('popup', { timeout: 5000 }), el.click({ timeout: 5000 })]);
      await opened.waitForURL((u) => u.href !== 'about:blank', { timeout: 5000, waitUntil: 'commit' });
      await opened.close();
    } else if (want.origin !== origin) {
      await el.click({ timeout: 5000 });
      await page.waitForURL((u) => u.origin === want.origin, { timeout: 5000, waitUntil: 'commit' });
      return true; // away from the page
    } else if (want.hash && want.href.split('#')[0] === here.split('#')[0]) {
      await el.click({ timeout: 5000 });
      await page.waitForURL(want.href, { timeout: 5000, waitUntil: 'commit' });
    } else {
      const list = [];
      asked.set(page, list);
      try {
        await el.click({ timeout: 5000 });
        for (let n = 0; n < 50 && !list.length; n++) await page.waitForTimeout(50);
      } finally { asked.delete(page); }
      assert.equal(list[0], want.href.split('#')[0], 'the click asks for another page');
      assert.ok(exists(want), 'the site has no such page');
    }
    return false;
  }

  /** Uses one control; true when the page must be opened again for the next. */
  async function tryOut(page, { key, kind }) {
    await page.evaluate((k) => { const e = window.__uiFind(k); if (e) e.scrollIntoView({ block: 'center' }); }, key);
    const el = await reveal(page, key);
    if (kind === 'link') return await follow(page, el) || page.viewportSize().width === 390;
    if (kind === 'choice') await unchoose(page, el);
    const [was, address] = [await page.evaluate(look), page.url()];
    await use(page, el, kind);
    await page.waitForFunction(([f, w]) => new Function(`return (${f})()`)() !== w, [look.toString(), was], { timeout: 5000 }).catch(() => { throw new Error('using it changes nothing'); });
    await page.waitForTimeout(250); // the address is written after the gesture
    if (page.url() === address) return true;
    if (kind === 'button') { await page.reload(); return true; } // opened with what the button wrote
    const value = await el.evaluate(held);
    await page.reload();
    await page.waitForTimeout(250);
    assert.equal(await (await reveal(page, key)).evaluate(held), value, 'its state is in the address, and a reload loses it');
    return true;
  }

  const work = new Map(); // page -> its controls, the links first: they leave the page as it was
  for (const c of mine) work.set(c.route, [...(work.get(c.route) || []), c]);
  const parts = [...work].flatMap(([route, list]) => {
    const sorted = [...list].sort((x, y) => (y.kind === 'link') - (x.kind === 'link'));
    return Array.from({ length: Math.ceil(sorted.length / 30) }, (_, i) => [route, sorted.slice(i * 30, i * 30 + 30)]);
  });
  const slow = [];
  await each(parts, async ([route, list], n) => {
    const page = pages[n];
    let open = false;
    for (const c of list) {
      const before = FIRST.find((f) => f.of.test(c.key));
      let failure = null;
      const start = Date.now();
      for (let turn = 0; turn < 2; turn++) { // what an earlier control left open is no fault of this one
        try {
          if (before) await page.route(before.asks, (r) => r.fulfill(before.gets));
          if (!open || before) await fresh(page, route);
          if (before) {
            await page.evaluate((k) => { const near = window.__uiFind(k).closest('[id$="-frame"]'); if (near) near.scrollIntoView(); }, c.key);
            await page.waitForTimeout(300);
            await before.then(page);
            await page.waitForFunction((k) => window.__uiFind(k).checkVisibility(), c.key, { timeout: 5000 });
            if (before.once) await page.unroute(before.asks);
          }
          open = !(await tryOut(page, c)) && !before;
          failure = null;
          break;
        } catch (e) { failure = e; open = false; }
      }
      if (before) await page.unroute(before.asks);
      // what the radio shows only at work is used by the suites that have one; the gate reads them all
      if (failure && [HIDDEN, GONE].includes(failure.message) && c.key.startsWith('app ')) continue;
      if (failure) failed.push(`${c.key} (on /${route}): ${failure.message.split('\n')[0]}`);
      slow.push([Date.now() - start, c.key]);
    }
  });
  if (argv.includes('--slow')) for (const [ms, k] of slow.sort((x, y) => y[0] - x[0]).slice(0, 15)) console.log(`${ms} ms ${k}`);

  // an address that names nothing the page has leaves it as it is
  const left = Object.entries(record.seen.address).filter(([k, used]) => !used && !k.startsWith('app ')).map(([k]) => k);
  const byPage = new Map();
  for (const k of left) { const [page, name] = k.split(' '); byPage.set(page, [...(byPage.get(page) || []), name]); }
  await each([...byPage], async ([kind, names], n) => {
    const page = pages[n];
    const own = [...controls.values()].find((c) => c.key.startsWith(`${kind} `)).route;
    // each page of a kind asks for what its own figure has: the next one is opened until all were asked
    const asks = kind.endsWith('/*') ? all.filter((r) => r.startsWith(kind.slice(0, -1)) && r !== own) : [];
    const errors = [];
    const note = (e) => errors.push(e.message);
    page.on('pageerror', note);
    try {
      for (const route of [own, ...asks]) {
        const open = names.filter((x) => !record.seen.address[`${kind} ${x}`]);
        if (!open.length) break;
        await fresh(page, route);
        const title = await page.textContent('h1');
        await page.goto('about:blank');
        await page.goto(`${site.url}${route}#?${open.map((x) => `${x}=nothing`).join('&')}`); // where these pages keep their state
        await page.waitForTimeout(400);
        assert.equal(await page.textContent('h1'), title);
        assert.deepEqual(errors, []);
      }
    } catch (e) { failed.push(`${kind} ${names.join(' ')}: ${e.message.split('\n')[0]}`); }
    page.off('pageerror', note);
  });

  // a page of another build, which a link to the published site may open, is not judged with this one's
  const revision = fs.readFileSync(path.join(DIST, 'revision.txt'), 'utf8').trim();
  for (const [name, commit] of [['another-build', 'f'.repeat(40)], ['this-build', revision]]) {
    const at = `https://${name}.test/`;
    await context.route(at, (r) => r.fulfill({ contentType: 'text/html', body: `<meta name="waveglass-revision" content="${commit}"><button id="${name}">x</button>` }));
    await first.goto(at);
    await first.waitForTimeout(400); // the probe looks 150 ms after a change, and once the page is parsed
    const key = Object.keys(record.seen.control).find((k) => k.endsWith(`#${name}`));
    if (!!key !== (name === 'this-build')) failed.push(`${name}: its controls are ${key ? '' : 'not '}counted`);
    delete record.seen.control[key]; // it was here to be seen, not to be tried
  }
  await browser.close();
  site.close();
  for (const f of failed) console.log(`FAIL ${f}`);
  console.log(failed.length ? `ui: ${failed.length} failed` : `ui: all passed, ${mine.length} controls used`);
  process.exit(failed.length ? 1 : 0);
})();

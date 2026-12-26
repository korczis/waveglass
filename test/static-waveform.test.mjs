// The static burst on a device's entity page (scripts/pages.mjs + site/templates/components.html +
// styles/app.css + src/entity.js): every OOK protocol draws its own waveform from example.runs at
// build time, so a reader without JavaScript and a crawler see it; src/entity.js then replaces it
// with the live figure in the same box. Run after a build, in a real browser:
//   node scripts/build.mjs && node test/static-waveform.test.mjs
// Part A reads the built dist/ (no browser); Part B loads a page in Chromium (playwright-core).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readFileSync as read, existsSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const dist = join(root, 'dist');
const { protocols } = JSON.parse(read(join(root, 'server/protocols.json'), 'utf8'));
const ook = protocols.filter((p) => p.radio.kind !== 'mode-s'); // the ones with a frame figure
const htmlOf = (p) => read(join(dist, 'protocols', p.id, 'index.html'), 'utf8');

let failed = 0;
let held = 0;
const check = async (name, fn) => {
  try { await fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, (e.message || String(e)).slice(0, 600)); }
};

// ---- Part A: the served markup carries the waveform (no JavaScript) ----
await check('every OOK protocol page serves its burst as a static labelled SVG path', () => {
  assert.ok(ook.length >= 1, 'at least one OOK protocol in the build');
  for (const p of ook) {
    const html = htmlOf(p);
    assert.match(html, /<span class="burst" aria-hidden="true"><svg viewBox="0 0 720 160"[^>]*role="img"/, `${p.id}: static burst span`);
    assert.match(html, /<span class="burst"[^>]*><svg[^>]*><title>[^<]*<\/title><path d="M[0-9][0-9. LM]*" fill="none"/, `${p.id}: the burst draws a path`);
  }
});

await check('a fixed-code protocol with no runs is never claimed; mode-s (no frame figure) has no burst', () => {
  for (const p of protocols.filter((x) => x.radio.kind === 'mode-s')) {
    assert.doesNotMatch(htmlOf(p), /class="burst"/, `${p.id}: no static burst, it has no frame figure`);
  }
});

await check('the burst label is translated on the Czech page', () => {
  const cs = read(join(dist, 'cs', 'protocols', ook[0].id, 'index.html'), 'utf8');
  assert.match(cs, /aria-label="burst[^"]+úseků za[^"]+ms"/, 'the Czech label, numbers kept');
});

await check('the On-the-air facts name each symbol in the order the chip keys it, not always pulse first', () => {
  // a gap-first record states a pair as [gap, pulse]; the facts panel must read it in that order,
  // not as the pulse-first "pulse X, gap Y" (the bug a browser caught: ht6p20 read "pulse 1 T, gap 2 T").
  let sawGapFirst = false;
  // a record of cells (Manchester, one level a bit) has no pair of pulse and gap to name
  for (const p of ook.filter((x) => x.line.zero)) {
    const u = p.line.unit ? 'T' : 'µs';
    const [a, b] = p.line.zero;
    const want = p.line.first === 'gap' ? `gap ${a} ${u}, pulse ${b} ${u}` : `pulse ${a} ${u}, gap ${b} ${u}`;
    const wrong = p.line.first === 'gap' ? `pulse ${a} ${u}, gap ${b} ${u}` : `gap ${a} ${u}, pulse ${b} ${u}`;
    const html = htmlOf(p);
    assert.ok(html.includes(want), `${p.id}: "A zero" reads "${want}"`);
    if (a !== b) assert.ok(!html.includes(wrong), `${p.id}: "A zero" is not mislabelled "${wrong}"`);
    if (p.line.first === 'gap') sawGapFirst = true;
  }
  assert.ok(sawGapFirst, 'a gap-first record is in the build, so the gap-first ordering is exercised');
});

// ---- Part B: the live figure mounts over the static burst, with no console errors ----
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const serve = (file) => readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
  serve(join(dist, p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const pageUrl = `${origin}/protocols/${ook[0].id}/`;

await check('the served HTML (no JavaScript) already carries the burst path', async () => {
  const html = await (await fetch(pageUrl)).text();
  assert.match(html, /<span class="burst"[^>]*><svg[^>]*>(?:<title>[^<]*<\/title>)?<path d="M/, 'the raw response holds the static waveform');
});

let browser;
try {
  // the same Chrome the e2e suite uses on CI (CHROME or /usr/bin/google-chrome); playwright's own download locally
  const chromePath = process.env.CHROME || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  browser = await chromium.launch({ headless: true, ...(chromePath ? { executablePath: chromePath } : {}) });
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto(pageUrl, { waitUntil: 'load' });

  await check('with JavaScript, the live frame figure mounts in the same box and clears the static burst', async () => {
    await page.locator('[data-figure="frame"]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const box = document.querySelector('[data-figure="frame"]');
      return box && box.querySelector('canvas') && box.dataset.drawn && !box.querySelector('.burst');
    }, null, { timeout: 15000 });
    const shape = await page.$eval('[data-figure="frame"]', (box) => ({ canvas: !!box.querySelector('canvas'), burst: !!box.querySelector('.burst'), drawn: box.dataset.drawn }));
    assert.ok(shape.canvas, 'the live chart drew a canvas');
    assert.equal(shape.burst, false, 'the static burst was replaced, not left under the chart');
    assert.ok(Number(shape.drawn) >= 1, 'the figure reports it drew');
    const reading = (await page.textContent('[data-fig-out="reading"]')).trim();
    assert.ok(reading.length > 0 && reading !== 'move a control to try it', `the decoder read the frame back: ${reading}`);
  });

  const gap = ook.find((p) => p.line.first === 'gap' && p.line.zero); // of pairs: a row of cells opens with its preamble
  await check('a gap-first live figure lays each field on its bit boundaries, not one gap late', async () => {
    assert.ok(gap, 'a gap-first protocol is in the build, so the gap-first overlay is exercised');
    await page.goto(`${origin}/protocols/${gap.id}/`, { waitUntil: 'load' });
    await page.locator('[data-figure="frame"]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const box = document.querySelector('[data-figure="frame"]');
      return box && box.querySelector('canvas') && box.dataset.drawn;
    }, null, { timeout: 15000 });
    const left = await page.evaluate(() => {
      const box = document.querySelector('[data-figure="frame"]');
      const el = [box, ...box.querySelectorAll('*')].find((n) => window.echarts.getInstanceByDom(n));
      return window.echarts.getInstanceByDom(el).getOption().series[0].markArea.data[0][0].xAxis;
    });
    // a gap-first word opens on one sync pulse, so bit 0 (the first field) begins there, not one gap later
    const sync = gap.example.runs[0] / 1000;
    assert.ok(Math.abs(left - sync) < 0.05, `the first field begins at the sync (${sync.toFixed(3)} ms), not one gap later; got ${Number(left).toFixed(3)} ms`);
  });

  await check('a real input on a gap-first figure control flows through encode and decode to a new reading', async () => {
    // still on the gap-first page: move a control with a real input event, and the decoder, over the
    // gap-first runs, must read the frame back with the new value — a control exercised with real input
    const before = (await page.textContent('[data-fig-out="reading"]')).trim();
    const moved = await page.evaluate(() => {
      const el = document.querySelector('[data-fig-control="button"]');
      if (!el) return null;
      const [min, max, cur] = [Number(el.min), Number(el.max), Number(el.value)];
      el.value = String(cur === max ? min : max); // a different, in-range value
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return el.value;
    });
    assert.ok(moved !== null, 'the gap-first figure offers a Button control');
    await page.waitForFunction((prev) => {
      const o = document.querySelector('[data-fig-out="reading"]');
      return o && o.textContent.trim() && o.textContent.trim() !== prev;
    }, before, { timeout: 15000 });
    const after = (await page.textContent('[data-fig-out="reading"]')).trim();
    assert.notEqual(after, before, 'the reading changed after the real input');
    assert.match(after, /\d/, `the decoder re-read the frame with the moved control: ${after}`);
  });

  await check('the entity pages mount without a console error or page error', () => {
    assert.deepEqual(problems, [], `clean console; got: ${problems.join(' | ')}`);
  });

  await browser.close();
} catch (e) {
  failed += 1;
  console.log('FAIL', 'browser check could not run', (e.message || String(e)).slice(0, 300));
  if (browser) await browser.close().catch(() => {});
}

server.close();
console.log(`static-waveform: ${held} held${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);

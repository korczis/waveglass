// The built page itself, started without a browser (jsdom): what a key pressed while it opens its radio does,
// and what another radio chosen in a pause leaves to look back at. The same in a real one: test/e2e.cjs.
// After node scripts/build.mjs. Run: node --test test/page-start.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';

const DIST = new URL('../dist/', import.meta.url);
// a local script is put into the page: jsdom loads none by itself
const HTML = readFileSync(new URL('app/index.html', DIST), 'utf8').replace(/<script([^>]*?) src="([^"]+)"([^>]*)><\/script>/g,
  (_, a, src) => `<script>${readFileSync(new URL(src, new URL('app/', DIST)), 'utf8').replace(/<\/script/gi, '<\\/script')}</script>`);
const FAKE = readFileSync(new URL('./fake-hackrf.js', import.meta.url), 'utf8');

/** What jsdom has not, and this page needs to draw: a canvas that takes everything, boxes with a size, the built files. */
function furnish(w) {
  const canvas = new Proxy({}, { set: () => true, get(_, k) {
    if (k === 'measureText') return () => ({ width: 5 });
    if (/^create(Image|Linear|Radial|Pattern)|^getImageData$/.test(String(k))) return (a, b) => ({ data: new Uint8ClampedArray(4 * Math.max(1, a * b || 1)), addColorStop() {} });
    return () => {};
  } });
  w.HTMLCanvasElement.prototype.getContext = () => canvas;
  for (const [k, v] of [['clientWidth', 900], ['offsetWidth', 900], ['clientHeight', 300], ['offsetHeight', 300]]) Object.defineProperty(w.HTMLElement.prototype, k, { get: () => v, configurable: true });
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { get() { return this.parentNode; } });
  w.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 300, width: 900, height: 300 });
  for (const k of ['scrollIntoView', 'showPopover', 'hidePopover']) w.HTMLElement.prototype[k] = () => {};
  w.matchMedia = (media) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} });
  w.ResizeObserver = w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.Worker = class { postMessage() {} terminate() {} }; // the devices of a USB radio's band: none is read here
  Object.assign(w.URL, { createObjectURL: () => 'blob:', revokeObjectURL() {} });
  w.performance.getEntriesByType = () => [];
  Object.defineProperty(w, 'isSecureContext', { value: true });
  w.CSS = { escape: String, supports: () => false };
  Object.assign(w, { Blob, TextDecoder, TextEncoder, structuredClone, WebAssembly, AbortSignal, AbortController });
  w.fetch = async (url) => {
    const { pathname } = new URL(url, w.location.href);
    const type = { wasm: 'application/wasm', json: 'application/json' }[pathname.split('.').pop()] || 'text/plain';
    try { return new Response(readFileSync(new URL(`.${pathname}`, DIST)), { headers: { 'content-type': type } }); } catch { return new Response('', { status: 404 }); }
  };
}
const until = async (what, w, fn) => {
  for (const end = Date.now() + 20000; !fn();) {
    if (Date.now() > end) throw new Error(`waited in vain for ${what}: ${JSON.stringify([w.__sdr.paused, w.__sdr.frames, w.document.getElementById('tune-error').textContent])}`);
    await new Promise((done) => setTimeout(done, 20));
  }
};
/** The page with its simulated radio; `before(window)` runs ahead of its scripts. */
async function opened(before, fn, { html = HTML, url = 'https://localhost/app/?demo=1&f=98.000&sr=8&m=wfm&listen=99.1' } = {}) {
  const said = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { if (!/^Could not parse CSS/.test(e.message)) said.push(e.detail ? e.detail.stack || e.detail : e.message); });
  virtualConsole.on('error', (...what) => said.push(what.join(' ')));
  const { window: w } = new JSDOM(html, { url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole,
    beforeParse(it) { furnish(it); before(it); } });
  try { await fn(w, (id) => w.document.getElementById(id)); assert.deepEqual(said, []); } finally { w.close(); }
}
const p = (w) => w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'p', bubbles: true }));
/** Presses P at every change of the page while `more()`. */
const pressing = (w, more) => new w.MutationObserver((_, seen) => { if (w.document.body && more()) p(w); else if (w.document.body) seen.disconnect(); })
  .observe(w.document, { childList: true, subtree: true, attributes: true });

test('P pressed as soon as it counts, before the first frame is asked for: paused, and resumed by one press', async () => {
  await opened((w) => pressing(w, () => !(w.__sdr && w.__sdr.paused)), async (w, $) => {
    await until('the radio', w, () => w.__sdr.params && w.echarts.getInstanceByDom($('chart-waterfall')));
    await new Promise((done) => setTimeout(done, 500)); // frames would have come
    assert.deepEqual([w.__sdr.paused, w.__sdr.frames, $('pause-label').textContent], [true, 0, 'Resume']);
    $('btn-pause').click();
    await until('frames', w, () => w.__sdr.frames > 3);
    assert.equal($('pause-label').textContent, 'Pause');
  });
});
test('P pressed before a radio has answered does nothing', async () => {
  let pressed = 0;
  await opened((w) => pressing(w, () => { if (!w.document.querySelector('#shortcuts-list dt')) return true; pressed += 1; return pressed < 2; }), async (w, $) => {
    await until('frames', w, () => w.__sdr.frames > 1);
    assert.deepEqual([pressed, w.__sdr.paused, $('pause-label').textContent], [2, false, 'Pause']);
  });
});
test('another radio chosen in a pause has no past to look back at, until it was heard itself', async () => {
  await opened((w) => { w.eval(FAKE); }, async (w, $) => {
    const shown = () => !$('review').classList.contains('hidden');
    // two frames in a row are a past; a busy machine may be long about the second, and then the pause is taken back
    const pauses = () => { $('btn-pause').click(); if (!shown()) $('btn-pause').click(); return shown(); };
    let seen = 0;
    const another = () => { const more = w.__sdr.frames > seen + 2; if (more) seen = w.__sdr.frames; return more; };
    await until('a past', w, () => another() && pauses());
    $('btn-radio').click();
    $('btn-add').click();
    w.document.querySelector('[data-type="hackrf"] > label input').click();
    $('add-connect').click();
    await until('the HackRF', w, () => w.__sdr.src.usb && w.document.querySelector('[data-local^="hackrf-"]'));
    await until('its row', w, () => /^HackRF One · firmware/.test(w.document.querySelector('[data-local^="hackrf-"]').closest('li').querySelector('[data-about]').textContent));
    assert.deepEqual([w.__sdr.paused, shown()], [true, false]);
    $('btn-pause').click();
    await until('its frames', w, () => w.__sdr.last.source === 'usb' && another() && pauses());
  });
});

// The server is played here as far as its entrance goes: once entered, its radio does not answer. With a radio behind
// it: native/server/tests/entrance.rs, and in a browser test/bridges.cjs.
test('a private radio: the page asks for the key before anything else, and again when the session is over', async () => {
  const asked = [];
  let entered = false;
  const json = (status, said) => new Response(JSON.stringify(said), { status, headers: { 'content-type': 'application/json' } });
  const closed = () => json(401, { error: 'listening to this radio needs a key', listen: 'key' });
  const html = HTML.replace('<meta charset="utf-8">', '$&<meta name="waveglass-listen" content="key">');
  await opened((w) => {
    const files = w.fetch;
    w.EventSource = class { close() {} };
    w.fetch = async (url, how = {}) => {
      const { origin, pathname } = new URL(url, w.location.href);
      asked.push(`${origin === w.location.origin ? '' : origin}${pathname}`);
      if (!pathname.startsWith('/api/')) return files(url);
      if (pathname === '/api/enter') { entered = JSON.parse(how.body).key === 'opensesame'; return entered ? json(200, { ends_s: 43200 }) : json(401, { error: 'this key does not open this radio' }); }
      return entered ? json(503, { error: 'the radio does not answer' }) : closed();
    };
  }, async (w, $) => {
    const shown = (id) => !$(id).classList.contains('hidden');
    const types = (key) => { $('in-entrance').value = key; $('entrance').dispatchEvent(new w.Event('submit', { cancelable: true })); };
    await until('the entrance', w, () => shown('entrance'));
    assert.equal(w.document.activeElement.id, 'in-entrance');
    assert.deepEqual([shown('slow-server'), shown('entrance-inside'), shown('demo-banner')], [false, false, false]);
    assert.deepEqual([...new Set(asked.filter((p) => !p.endsWith('.wasm')))], ['/api/status'], 'nothing else is asked of anybody');
    types('wrong');
    await until('the refusal', w, () => /does not open this radio/.test($('entrance-state').textContent));
    assert.ok(shown('entrance'));
    types('opensesame');
    await until('the page', w, () => shown('entrance-inside'));
    assert.equal(shown('entrance'), false);
    await until('its status', w, () => /the radio does not answer/.test($('station-list').textContent));
    // the session is over: the next question about the radio finds it out
    entered = false;
    await until('the entrance again', w, () => shown('entrance'));
    assert.equal(shown('entrance-inside'), false);
    assert.deepEqual(asked.filter((p) => p.startsWith('http')), [], 'nobody but the radio was asked');
  }, { html, url: 'https://localhost/' });
});

// The station's line says who may listen, of every server: the page cannot tell what else it is bound to.
test('the station list says who may listen: everybody who reaches the page, or who has a key', async () => {
  const mark = (html) => html.replace('<meta charset="utf-8">', '$&<meta name="waveglass-listen" content="key">');
  let status = null; // the simulated radio's own, as a server's would be
  await opened(() => {}, async (w) => {
    await until('the radio', w, () => w.__sdr.params);
    status = { ...await w.__sdr.src.status(), station: 'Attic', tune_needs_token: true };
  });
  for (const [html, says] of [[HTML, 'open to everyone who can reach this page'], [mark(HTML), 'only with a key']]) {
    await opened((w) => {
      const files = w.fetch;
      w.EventSource = class { close() {} };
      w.fetch = async (url) => (new URL(url, w.location.href).pathname === '/api/status' ? new Response(JSON.stringify(status), { headers: { 'content-type': 'application/json' } }) : files(url));
    }, async (w, $) => {
      const line = () => [...$('station-list').querySelectorAll('dt')].find((dt) => dt.textContent === 'Listening');
      await until('the line', w, line);
      assert.equal(line().nextElementSibling.textContent, says);
    }, { html, url: 'https://localhost/' });
  }
});

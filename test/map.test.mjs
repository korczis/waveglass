// The "map" panel places on a real map the aircraft the decoder already placed, and loads its map
// library only when opened. It decides nothing of its own: what an aircraft is, and where, is settled
// in the Rust decoder and proven in Lean (proofs/DECODER.md). These tests drive the panel whole in jsdom
// with a faked MapLibre, so every line, branch and function runs without a browser or a network; the
// real library in a real browser is test/e2e.cjs. Run: node --test test/map.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const file = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const run = (name) => vm.runInThisContext(readFileSync(file(name), 'utf8'), { filename: file(name) });
const json = (name) => JSON.parse(readFileSync(file(name), 'utf8'));
const { kinds } = json('server/kinds.json');
const record = json('server/protocols.json').protocols.find((p) => p.id === 'mode-s');
const says = record.fields.map((f) => f.name).filter((n) => !kinds[n].personal);
const flush = () => new Promise((r) => setTimeout(r, 0));
const say = (s, ...a) => s.replace(/\{(\d+)\}/g, (_, i) => a[Number(i) - 1]);

/** As much of MapLibre as the panel uses, and what was asked of it. A click on a marker opens its popup and
 *  closes another one's, as the library does. */
function fakeMaplibre() {
  const made = { maps: [], markers: [], data: [], paint: [], moves: [], fits: [], tall: 100 };
  let open = null;
  function Map({ style }) {
    made.style = style;
    const cbs = {};
    const sources = new Set();
    const m = { on: (e, cb) => { cbs[e] = cb; return m; }, addControl: () => m,
      addSource: (id) => sources.add(id), addLayer: () => {},
      getSource: (id) => (sources.has(id) ? { setData: (d) => made.data.push(d) } : undefined),
      setPaintProperty: (...p) => made.paint.push(p), fitBounds: (_, { padding, animate }) => made.fits.push({ padding, measured: m.resized, animate }), easeTo: (to) => made.moves.push(to), resized: 0, resize: () => { m.resized += 1; },
      removed: 0, remove: () => { m.removed += 1; if (open) open.remove(); }, fire: (e, ev) => cbs[e] && cbs[e](ev) };
    made.maps.push(m);
    return m;
  }
  function Popup() {
    const cbs = {};
    const p = { html: '', getElement: () => ({ offsetHeight: made.tall }), setHTML: (h) => { p.html = h; return p; }, on: (e, cb) => { cbs[e] = cb; return p; },
      show() { if (open && open !== p) open.remove(); open = p; cbs.open(); }, remove() { if (open === p) { open = null; cbs.close(); } } };
    return p;
  }
  function Marker({ element: el }) {
    const mk = { el, at: null, popup: null, gone: false, setLngLat: (x) => { mk.at = x; return mk; }, getLngLat: () => mk.at, addTo: () => mk, remove() { mk.gone = true; },
      setPopup: (p) => { mk.popup = p; el.addEventListener('click', () => (open === p ? p.remove() : p.show())); return mk; } };
    made.markers.push(mk);
    return mk;
  }
  return { Map, Marker, Popup, NavigationControl: class {}, LngLatBounds: class {
    at = [];
    extend(x) { this.at.push(x); }
    contains(x) { return [0, 1].every((i) => Math.min(...this.at.map((a) => a[i])) <= x[i] && x[i] <= Math.max(...this.at.map((a) => a[i]))); }
  }, made };
}

/** The panel as the page runs it, in a document of its own. `why` is what the page says of a frame. */
function load({ pathname = '/waveglass/app/', hash = '', maplibregl = null, reduce = false, muted = '#64748b', why = () => null, closed } = {}) {
  const { window } = new JSDOM('<html lang="en"><head></head><body><main></main></body></html>');
  Object.assign(globalThis, { window, document: window.document, location: { pathname, hash }, requestAnimationFrame: (f) => f() });
  window.matchMedia = () => ({ matches: reduce });
  if (maplibregl) window.maplibregl = maplibregl;
  run('src/panels/kit.js');
  run('src/panels/map.js');
  const mended = [];
  const make = () => {
    const root = window.document.createElement('div');
    window.document.querySelector('main').append(root);
    const panel = window.WaveglassPanels.map.make({ root, say, word: (w) => w, esc: (s) => String(s).replace(/</g, '&lt;'), tokens: () => ({ series: '#ef4444', muted }),
      kinds, protocol: () => ({ says }), closed, aircraft: { why, mend: () => mended.push(1) } });
    return { root, panel, note: root.querySelector('p'), why: root.querySelector('[data-why]'), grow: root.querySelector('[data-map-max]'),
      paint: (devices, now = 1000e3) => panel.paint({ now, frame: { devices: devices && { devices } } }) };
  };
  return { window, doc: window.document, make, mended, script: () => window.document.head.querySelector('script') };
}

const base = { protocol: 'mode-s', level_db: -42.4, readings: 7, last: 997 };
const full = (over = {}) => ({ ...base, device: 2, trend: [{ values: { latitude: 49, longitude: 13 } }, { values: { latitude: 50, longitude: 14 } }, { values: { speed: 1 } }],
  values: { latitude: 50, longitude: 14, altitude: 36000, speed: 450, track: 90, callsign: 'SIM<1', ...over } });
const sparse = { ...base, device: 1, trend: [{ values: { latitude: 48, longitude: 16 } }], values: { latitude: 48, longitude: 16 } };
const unplaced = { ...base, device: 3, trend: [], values: { altitude: 900 } };
const label = (mk) => mk.el.querySelector('span').textContent;
const turned = (mk) => mk.el.querySelector('svg').style.transform;

test('title is the word Map', () => {
  const { window } = load();
  assert.equal(window.WaveglassPanels.map.title(say), 'Map');
});

test('each placed aircraft stands at its place, turned to its course, with its name and height, and moves and leaves', async () => {
  const ml = fakeMaplibre();
  const at = load({ maplibregl: ml, reduce: true }).make();
  await flush();
  const [map] = ml.made.maps;
  map.fire('error'); // a tile that did not come is no error of the page
  at.paint([full(), sparse, unplaced]);
  at.paint([full(), sparse, unplaced]); // the same again: nothing is drawn
  const [one, two] = ml.made.markers; // by number
  assert.equal(ml.made.markers.length, 2);
  assert.deepEqual([label(one), turned(one), one.at], ['device 1', 'rotate(0deg)', [16, 48]]);
  assert.deepEqual([label(two), turned(two), two.at], ['SIM<1\n36,000 ft', 'rotate(90deg)', [14, 50]]);
  assert.equal(two.el.style.transform, '', 'the library places the element, the page turns the drawing in it');
  assert.equal(two.el.getAttribute('aria-label'), 'SIM<1 · 36,000 ft');
  assert.match(at.note.textContent, /: 2\.$/);
  map.fire('load');
  at.paint([full({ longitude: 15 }), sparse]);
  assert.deepEqual([two.at, ml.made.data.at(-1).features.length], [[15, 50], 1], 'a way needs two points');
  at.paint([full({ longitude: 15 })]);
  assert.deepEqual([one.gone, two.gone, ml.made.fits.length], [true, false, 1]);
  at.paint([]);
  assert.deepEqual([two.gone, at.note.textContent], [true, '']);
});

test('the map of a private radio loads nothing from another server, and says why it is empty', async () => {
  for (const [closed, own] of [[() => true, true], [() => false, false], [undefined, false]]) {
    const ml = fakeMaplibre();
    const at = load({ maplibregl: ml, closed }).make();
    await flush();
    at.paint([full()]);
    assert.equal(!/https?:/.test(JSON.stringify(ml.made.style)), own);
    assert.equal(/: 1\. No map is drawn under them: this radio is private/.test(at.note.textContent), own);
    at.paint([]);
    assert.equal(/^No map is drawn/.test(at.note.textContent), own);
    assert.equal(ml.made.markers.length, 1, 'the aircraft stands there all the same');
  }
});

test('the first aircraft are fitted into the map as high as it is now, beside its controls', async () => {
  for (const [height, over] of [[112, 28], [244, 60]]) { // the lowest a map gets, and one as the page shows it
    const ml = fakeMaplibre();
    const at = load({ maplibregl: ml }).make();
    Object.defineProperty(at.root.querySelector('[role=img]'), 'clientHeight', { value: height });
    await flush();
    at.paint([full(), sparse]);
    assert.deepEqual(ml.made.fits, [{ padding: { left: 64, right: 64, top: over, bottom: over }, measured: 1, animate: false }], 'at once, while no basemap has come');
  }
});

test('the map makes room for each aircraft that comes, until the reader takes hold of it', async () => {
  const other = (device, longitude, latitude) => ({ ...sparse, device, values: { longitude, latitude } });
  for (const [hold, fits] of [[() => {}, 3], [(ml) => ml.made.maps[0].fire('movestart', { originalEvent: {} }), 2], [(ml) => ml.made.maps[0].fire('movestart', {}), 3], [(ml) => ml.made.markers[0].el.click(), 2]]) {
    const ml = fakeMaplibre();
    const at = load({ maplibregl: ml }).make();
    await flush();
    at.paint([full()]);
    ml.made.maps[0].fire('load');
    at.paint([full(), sparse]); // from outside
    assert.deepEqual(ml.made.fits.map((f) => f.animate), [false, true], 'it glides only over a basemap');
    at.paint([full(), sparse, other(5, 15, 49)]); // between them
    at.paint([full(), other(1, 17, 48), other(5, 15, 49)]); // one that flies on moves no map
    assert.equal(ml.made.fits.length, 2);
    hold(ml);
    at.paint([full(), other(1, 17, 48), other(5, 15, 49), other(6, 20, 40)]);
    assert.equal(ml.made.fits.length, fits);
  }
});

test('a map whose library comes while another tab is open makes room for the aircraft when it is seen', async () => {
  const ml = fakeMaplibre();
  const at = load({ maplibregl: ml }).make();
  at.root.classList.add('hidden');
  at.paint([full(), sparse]);
  await flush();
  assert.deepEqual([ml.made.markers.length, ml.made.fits.length], [2, 0]);
  at.root.classList.remove('hidden');
  at.paint([full(), sparse]); // nothing new was said
  at.paint([full(), sparse]);
  assert.equal(ml.made.fits.length, 1);
});

test('a click on an aircraft opens all it said, lights its way, and goes on telling how long ago it was heard', async () => {
  const ml = fakeMaplibre();
  const at = load({ maplibregl: ml }).make();
  await flush();
  ml.made.maps[0].fire('load');
  const other = { ...full({ callsign: 'SIM202' }), device: 4 };
  at.paint([full(), other]);
  const [one, two] = ml.made.markers;
  const lit = () => ml.made.data.at(-1).features.map((f) => f.properties.on);
  assert.deepEqual(lit(), [false, false]);
  one.el.click();
  assert.deepEqual([lit(), one.el.getAttribute('aria-expanded'), one.el.style.zIndex], [[true, false], 'true', '1']);
  assert.match(one.popup.html, /SIM&lt;1/, 'what came off the air is no markup');
  for (const text of ['Height', '36,000 ft', '450 kt', '90 °', '-42 dBFS · readings: 7', '3.0 s ago']) assert.ok(one.popup.html.includes(text), `${text} in ${one.popup.html}`);
  assert.ok(!one.popup.html.includes('Climb'), 'what it did not say is left out');
  at.paint([full(), other], 1009e3);
  assert.match(one.popup.html, /12 s ago/);
  two.el.click();
  assert.deepEqual([lit(), one.el.getAttribute('aria-expanded')], [[false, true], 'false']);
  two.el.click();
  assert.deepEqual(lit(), [false, false]);
  two.el.click();
  at.paint([full()]); // it left while its reading was open
  assert.deepEqual([two.gone, lit()], [true, [false]]);
});

test('an aircraft is brought so low in the map that all of its reading stands above it, and the note of the map makes way', async () => {
  // the map's height, the reading's, and where the aircraft then stands: on a desktop, on a phone with larger text, in too low a map
  for (const [high, tall, low] of [[240, 100, 180], [320, 212, 240], [254, 212, 232], [112, 105, 100]]) {
    const ml = fakeMaplibre();
    ml.made.tall = tall;
    const at = load({ maplibregl: ml }).make();
    const box = at.root.querySelector('[role=img]');
    Object.defineProperty(box, 'clientHeight', { value: high });
    box.innerHTML = '<details class="maplibregl-ctrl-attrib maplibregl-compact-show"></details>';
    await flush();
    at.paint([full()]);
    ml.made.markers[0].el.click();
    assert.deepEqual(ml.made.moves, [{ center: [14, 50], offset: [0, low - high / 2], animate: false }]);
    assert.equal(box.firstChild.className, 'maplibregl-ctrl-attrib');
  }
});

test('why there is none is said over the map, with a button where a tune puts it right', async () => {
  const reasons = [{ kind: 'centre', fix: true, text: 'tune there' }, { kind: 'quiet', fix: false, text: 'nobody' }, null];
  const { make, mended } = load({ maplibregl: fakeMaplibre(), why: () => reasons.shift() });
  const at = make();
  const button = at.why.querySelector('[data-mend]');
  await flush();
  at.paint(null);
  assert.deepEqual([at.why.dataset.why, at.why.classList.contains('hidden'), button.classList.contains('hidden')], ['centre', false, false]);
  button.click();
  assert.equal(mended.length, 1);
  at.paint([]);
  assert.deepEqual([at.why.firstElementChild.textContent, button.classList.contains('hidden')], ['nobody', true]);
  at.paint([full()]);
  assert.ok(at.why.classList.contains('hidden'));
});

test('the enlarge control toggles, Escape shrinks, a stray key does nothing', async () => {
  const ml = fakeMaplibre();
  const { make, window, doc } = load({ maplibregl: ml });
  const { root, grow } = make();
  await flush();
  const key = (k) => doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: k }));
  const max = () => root.classList.contains('wg-max');
  grow.click();
  assert.deepEqual([max(), grow.getAttribute('aria-label'), ml.made.maps[0].resized], [true, 'Shrink the map', 1]);
  key('Tab');
  assert.ok(max());
  key('Escape');
  assert.deepEqual([max(), grow.getAttribute('aria-label')], [false, 'Enlarge the map']);
  key('Escape');
  assert.ok(!max());
  grow.click();
  grow.click();
  assert.ok(!max());
});

test('a band that is left takes its map and an open reading along, and nothing more is drawn', async () => {
  const ml = fakeMaplibre();
  const { make } = load({ maplibregl: ml });
  const at = make();
  await flush();
  at.paint([full()]);
  ml.made.markers[0].el.click();
  at.panel.destroy();
  at.paint([full(), sparse]);
  assert.deepEqual([ml.made.maps[0].removed, ml.made.markers.length], [1, 1]);
  make().panel.destroy(); // left before the library came: no map is made
  await flush();
  assert.equal(ml.made.maps.length, 1);
});

test('with no library the loader injects one script, and what was heard meanwhile is drawn once it came', async () => {
  const ml = fakeMaplibre();
  const { make, doc, window, script } = load({ hash: '#map=1', muted: '' });
  const at = make();
  make(); // the second asks for the same one
  assert.equal(doc.head.querySelectorAll('script').length, 1);
  assert.match(script().src, /\/waveglass\/assets\/maplibre-gl\.js$/);
  at.paint([full()]);
  window.maplibregl = ml;
  script().onload();
  await flush();
  assert.equal(ml.made.markers.length, 1);
  ml.made.maps[0].fire('load');
  at.paint([full({ longitude: 20 })]);
  assert.deepEqual(ml.made.fits, [], 'the address says which part of the map to show');
  assert.deepEqual(ml.made.paint.at(-1), ['wg-trails', 'line-color', ['case', ['get', 'on'], '#ef4444', '#64748b']]);
  assert.equal(ml.made.maps.length, 2);
});

test('a library that brings nothing, and one that does not come, are said, and the reason still is', async () => {
  for (const [pathname, end] of [['/radio', 'onload'], ['/some/page.html', 'onerror']]) {
    const { make, script } = load({ pathname, why: () => ({ kind: 'quiet', fix: false, text: 'nobody' }) });
    const at = make();
    script()[end]();
    await flush();
    assert.match(at.note.textContent, /could not load here/);
    at.grow.click(); // there is no map to resize
    at.paint([full()]);
    assert.match(at.note.textContent, /could not load here/);
    assert.equal(at.why.dataset.why, 'quiet');
  }
});

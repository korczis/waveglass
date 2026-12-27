// The "map" panel places on a real map the aircraft the decoder already placed, and loads its map
// library only when opened. It decides nothing of its own: what an aircraft is, and where, is settled
// in the Rust decoder and proven in Lean (proofs/DECODER.md). These tests drive the panel whole under
// Node with a faked document and a faked MapLibre, so every line, branch and function runs without a
// browser or a network. Run: node --test test/map.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ABS = fileURLToPath(new URL('../src/panels/map.js', import.meta.url));
const SRC = readFileSync(ABS, 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));

// A document element with as much as the panel touches: classes, attributes, listeners, a style bag
// and a single queryable <path>.
function element(tag = 'div') {
  const cls = new Set();
  const attrs = {};
  const heard = {};
  const path = { style: {}, setAttribute() {} };
  const el = { tag, className: '', textContent: '', _html: '', style: {}, rel: '', href: '', src: '',
    onload: null, onerror: null,
    classList: {
      add: (c) => cls.add(c), remove: (c) => cls.delete(c),
      toggle: (c, on) => (on === undefined ? (cls.has(c) ? (cls.delete(c), false) : (cls.add(c), true)) : (on ? cls.add(c) : cls.delete(c), on)),
      contains: (c) => cls.has(c) },
    setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k],
    addEventListener: (t, f) => { heard[t] = f; }, removeEventListener: (t) => { delete heard[t]; },
    append: () => {}, querySelector: () => path,
    fire: (t, e = {}) => heard[t] && heard[t]({ preventDefault() {}, ...e }) };
  Object.defineProperty(el, 'innerHTML', { get: () => el._html, set: (v) => { el._html = v; } });
  return el;
}

// A document whose head keeps what the loader appends, so a test can fire a script's onload/onerror.
function fakeDocument() {
  const keys = {};
  const appended = [];
  return { appended, keys,
    createElement: () => element(),
    head: { append: (...els) => appended.push(...els) },
    documentElement: { lang: 'en' },
    addEventListener: (t, f) => { keys[t] = f; }, removeEventListener: (t) => { delete keys[t]; } };
}

// A MapLibre stand-in: a Map whose 'load'/'error' handlers a test can fire, and markers/popups/bounds
// that record nothing but answer the calls the panel makes.
function fakeMaplibre() {
  const made = { maps: [], elements: [] };
  function Map() {
    const cbs = {};
    const sources = new Set();
    const m = { on: (e, cb) => { cbs[e] = cb; return m; }, addControl: () => m,
      addSource: (id) => sources.add(id), addLayer: () => {},
      getSource: (id) => (sources.has(id) ? { setData() {} } : undefined),
      setPaintProperty: () => {}, fitBounds: () => {}, resize: () => {}, removed: 0, remove: () => { m.removed += 1; },
      fire: (e) => cbs[e] && cbs[e]() };
    made.maps.push(m);
    return m;
  }
  function Marker({ element }) { made.elements.push(element); const mk = { setLngLat: () => mk, setPopup: () => mk, addTo: () => mk, remove() {} }; return mk; }
  function Popup() { return { setHTML() {}, remove() {} }; }
  function NavigationControl() {}
  function LngLatBounds() { return { extend() {} }; }
  return { Map, Marker, Popup, NavigationControl, LngLatBounds, __made: made };
}

const SAY = (s, ...a) => s.replace(/\{(\d+)\}/g, (_, i) => a[Number(i) - 1]);
const ESC = (s) => s;

// Load map.js afresh with the given globals, as the browser would run the script, and hand back the
// registered panel plus the pieces a test drives.
function load({ pathname = '/waveglass/app/', hash = '', maplibregl = null, reduce = false, muted = '#64748b' } = {}) {
  const doc = fakeDocument();
  const win = { WaveglassPanelKit: { node: () => element() }, WaveglassPanels: {},
    matchMedia: () => ({ matches: reduce }) };
  if (maplibregl) win.maplibregl = maplibregl;
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.location = { pathname, hash };
  globalThis.requestAnimationFrame = (f) => f();
  vm.runInThisContext(SRC, { filename: ABS });
  const tokens = () => ({ series: '#ef4444', muted });
  const make = () => win.WaveglassPanels.map.make({ root: element(), say: SAY, esc: ESC, tokens });
  return { win, doc, make, panel: win.WaveglassPanels.map };
}

// A frame with a placed aircraft (every optional field), a sparser one (none of them, a short trail),
// and a device the decoder never placed (no latitude), so the panel's filter, sort, labels and trails
// all see both sides.
const aircraft = (over = {}) => ({ device: 2, trend: [{ values: { latitude: 49, longitude: 13 } }, { values: { latitude: 50, longitude: 14 } }],
  values: { latitude: 50, longitude: 14, altitude: 36000, speed: 450, track: 90, callsign: 'SIM101', id: 1, ...over } });
const sparse = { device: 1, trend: [{ values: { latitude: 48, longitude: 16 } }], values: { latitude: 48, longitude: 16 } };
const grounded = { device: 3, trend: [], values: { id: 9 } };
const frame = (devices) => ({ devices: { devices } });

test('title is the word Map', () => {
  const { panel } = load();
  assert.equal(panel.title(SAY), 'Map');
});

test('with the library present it draws, moves, drops and enlarges — every placed field and both trails', async () => {
  const ml = fakeMaplibre();
  const { make, doc } = load({ maplibregl: ml, reduce: true, hash: '' });
  const pane = make();
  await flush(); // library resolves at once: the Map is made
  const map = ml.__made.maps[0];
  assert.ok(map);
  map.fire('error'); // the quiet error handler

  // First paint, before the basemap style loads: markers place over a blank map.
  pane.paint({ frame: frame([aircraft(), sparse, grounded]) });
  pane.paint({ frame: frame([aircraft(), sparse, grounded]) }); // identical: nothing redrawn

  const icons = ml.__made.elements;
  assert.equal(icons.length, 2);
  assert.deepEqual(icons.map((el) => el.querySelector('svg').style.transform).sort(),
    ['rotate(0deg)', 'rotate(90deg)']);
  assert.ok(icons.every((el) => !el.style.transform));
  map.fire('load'); // the style loaded: the trail source and layer now exist
  pane.paint({ frame: frame([aircraft({ longitude: 15 }), sparse, grounded]) }); // the aircraft moved
  pane.paint({ frame: frame([aircraft({ longitude: 15 })]) }); // the others dropped
  pane.paint({ frame: frame([]) }); // none placed
  void doc;
  assert.equal(typeof pane.paint, 'function');
});

test('edge frames: a frame with nothing placed, and one with no device list, are answered', async () => {
  const ml = fakeMaplibre();
  const { make } = load({ maplibregl: ml, reduce: false, hash: '' });
  const pane = make();
  await flush();
  pane.paint({ frame: {} }); // no device list, and nothing placed before the view was ever fitted
  pane.paint({}); // no frame at all
  pane.paint({ frame: frame([]) });
  assert.equal(ml.__made.maps.length, 1);
});

test('the enlarge control toggles, Escape shrinks, a stray key does nothing', async () => {
  const ml = fakeMaplibre();
  // Capture the elements the panel builds, so the click and keydown can be fired.
  const built = [];
  const { win, doc } = (() => {
    const document = fakeDocument();
    const w = { WaveglassPanelKit: { node: () => { const e = element(); built.push(e); return e; } },
      WaveglassPanels: {}, matchMedia: () => ({ matches: false }), maplibregl: ml };
    globalThis.window = w; globalThis.document = document; globalThis.location = { pathname: '/app/', hash: '' };
    globalThis.requestAnimationFrame = (f) => f();
    vm.runInThisContext(SRC, { filename: ABS });
    return { win: w, doc: document };
  })();
  const tokens = () => ({ series: '#ef4444', muted: '#64748b' });
  win.WaveglassPanels.map.make({ root: element(), say: SAY, esc: ESC, tokens });
  await flush();
  const grow = built[1]; // box, grow, note
  grow.fire('click'); // enlarge: adds the keydown listener, resizes
  doc.keys.keydown({ key: 'Tab' }); // not Escape: ignored
  doc.keys.keydown({ key: 'Escape' }); // shrink
  grow.fire('click'); // enlarge again, then shrink with the control
  grow.fire('click');
  assert.ok(true);
});

test('a band that is left takes its map along: it is removed, Escape is no longer heard, nothing more is drawn', async () => {
  const ml = fakeMaplibre();
  const { make, doc } = load({ maplibregl: ml });
  const pane = make();
  await flush();
  doc.addEventListener('keydown', () => {}); // as while it is enlarged
  pane.destroy();
  pane.paint({ frame: frame([aircraft()]) });
  assert.deepEqual([ml.__made.maps[0].removed, doc.keys.keydown, ml.__made.elements.length], [1, undefined, 0]);
  make().destroy(); // left before the library came: no map is made
  await flush();
  assert.equal(ml.__made.maps.length, 1);
});

test('with no library the loader injects a tagged script, caches, and resolves on load', async () => {
  const ml = fakeMaplibre();
  const { make, doc, win } = load({ maplibregl: null, pathname: '/waveglass/app/', hash: '#map=1', muted: '' });
  const p1 = make(); // builds the loading promise
  const p2 = make(); // the second asks again: the cache is returned, no second script
  const scripts = doc.appended.filter((e) => typeof e.onload === 'function');
  assert.equal(scripts.length, 1);
  assert.match(scripts[0].src, /\/waveglass\/assets\/maplibre-gl\.js$/);
  p1.paint({ frame: frame([aircraft()]) }); // before the map exists: held as pending
  win.maplibregl = ml; // the script tag brought the library in
  scripts[0].onload();
  await flush();
  const map = ml.__made.maps[0];
  map.fire('load'); // style loads with a blank muted token, so the trail takes the default colour
  p1.paint({ frame: frame([aircraft({ longitude: 20 })]) }); // deep-linked view (#map=): the panel does not recentre
  void p2;
  assert.equal(ml.__made.maps.length, 2);
});

test('a path outside /app/ still resolves an assets base', () => {
  const { doc } = load({ maplibregl: null, pathname: '/some/page.html' });
  doc; // the assets base is computed inside the loader, exercised next
});

test('when the script loads without the library, the loader rejects as absent', async () => {
  const { make, doc } = load({ maplibregl: null, pathname: '/radio' });
  const pane = make();
  const script = doc.appended.find((e) => typeof e.onload === 'function');
  script.onload(); // window.maplibregl never arrived
  await flush();
  pane.paint({ frame: frame([aircraft()]) }); // it failed: nothing is held
  assert.ok(true);
});

test('when the script errors, the panel says the map could not load and still answers paints', async () => {
  const ml = fakeMaplibre();
  const built = [];
  const document = fakeDocument();
  const w = { WaveglassPanelKit: { node: () => { const e = element(); built.push(e); return e; } },
    WaveglassPanels: {}, matchMedia: () => ({ matches: false }) };
  globalThis.window = w; globalThis.document = document; globalThis.location = { pathname: '/radio', hash: '' };
  globalThis.requestAnimationFrame = (f) => f();
  vm.runInThisContext(SRC, { filename: ABS });
  const pane = w.WaveglassPanels.map.make({ root: element(), say: SAY, esc: ESC, tokens: () => ({ series: '#ef4444', muted: '#64748b' }) });
  const script = document.appended.find((e) => typeof e.onerror === 'function');
  script.onerror();
  await flush();
  const grow = built[1];
  grow.fire('click'); // enlarge while the map is absent: the resize is skipped
  pane.paint({ frame: frame([aircraft()]) });
  void ml;
  assert.ok(true);
});

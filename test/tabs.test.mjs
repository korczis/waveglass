// The view of a band as tabs (src/band-view.js) over jsdom, with panels and a card that write down what they
// are given. The real ones in a real browser: test/e2e.cjs. Run: node --test test/tabs.test.mjs
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/floor.js';
import '../src/activity.js';
import '../src/board.js';
import { guards } from './guards.mjs';

const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document });
window.WaveglassActivity = globalThis.WaveglassActivity;
await import('../src/band-view.js');
const $ = (id) => document.getElementById(id);
const frame = { freq: 446e6, rate: 1e6, bins: 4, floor: -90, simulated: true, db: [-90, -90, -90, -90], peaks: [] };
const band = (id, panels, more = {}) => ({ id, label: id, about: '', card: 'station', width: 12500, step: 12500, plan: [], panels, ...more });
mock.timers.enable({ apis: ['Date'], now: 1e6 });

function made() {
  document.body.innerHTML = '<h2 id="band-title"></h2><p id="band-about"></p><div id="now-playing">old</div><button id="btn-band-edit"></button><div id="band-tabs"></div><div id="band-panels"></div>';
  const w = { made: [], read: [], painted: [], cards: [], told: [] };
  const panel = (kind, counts) => ({ title: (say) => say(`T${kind}`), make: ({ root, extra }) => { w.made.push([kind, root.id, extra]); return { paint: (v) => w.painted.push([kind, v]), ...(counts ? { read: () => w.read.push(kind) } : {}) }; } });
  window.WaveglassPanels = Object.fromEntries(['p0', 'p1', 'p2', 'p3', 'p4'].map((k) => [k, panel(k, k === 'p1')]));
  window.WaveglassCards = Object.fromEntries(['station', 'traffic'].map((k) => [k, { make: () => { w.cards.push(k); return { paint: (v) => w.told.push([k, v]) }; } }]));
  w.board = globalThis.WaveglassBoard.create({ storage: { getItem: () => null, setItem() {}, removeItem() {} } });
  w.view = window.WaveglassBandView({ $, board: w.board, say: String, word: (t) => t.toUpperCase(), tools: { extra: 7 } });
  w.key = (key) => { const e = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); let out = 0; const up = () => { out += 1; }; document.addEventListener('keydown', up); document.activeElement.dispatchEvent(e); document.removeEventListener('keydown', up); return { stopped: e.defaultPrevented && !out }; };
  w.open = () => [...$('band-panels').children].filter((p) => !p.classList.contains('hidden')).map((p) => p.id);
  return w;
}

test('the arrows go to the tab beside, round the ends, and the dial does not move: the proven cases', () => {
  for (const [[n, i, step], to, line] of guards('Tabs', 'beside')) {
    const w = made();
    w.view.show(band('x', ['p0', 'p1', 'p2', 'p3', 'p4'].slice(0, n)));
    $(`tab-p${i}`).click();
    $(`tab-p${i}`).focus();
    assert.equal(w.key(step > 0 ? 'ArrowRight' : 'ArrowLeft').stopped, true);
    assert.deepEqual([w.view.open(), document.activeElement.id, w.open()], [`p${to}`, `tab-p${to}`, [`panel-p${to}`]], line);
    assert.deepEqual([...$('band-tabs').children].map((b) => [b.getAttribute('aria-selected'), b.tabIndex]), Array.from({ length: n }, (_, k) => [String(k === to), k === to ? 0 : -1]));
    assert.equal(w.key('a').stopped, false, 'another key is the page\'s');
  }
});
test('a panel is made when it is first opened, once, with the page\'s tools', () => {
  const w = made();
  w.view.show(band('x', ['p0', 'p1'], { about: 'words' }));
  $('tab-p1').click();
  $('tab-p0').click();
  $('band-tabs').click(); // beside the tabs
  assert.deepEqual(w.made, [['p0', 'panel-p0', 7], ['p1', 'panel-p1', 7]]);
  assert.deepEqual([$('band-title').textContent, $('band-about').textContent, $('btn-band-edit').hidden, $('tab-p0').textContent, w.view.band().id], ['X', 'WORDS', false, 'Tp0', 'x']);
});
test('each band opens on the panel left open there; an edited one keeps the open panel, and a lost one falls to the first', () => {
  const w = made();
  const [x, y] = [band('x', ['p0', 'p1', 'p2']), band('y', ['p1', 'p2'])];
  w.view.show(x);
  $('tab-p2').click();
  w.view.show(y);
  assert.equal(w.view.open(), 'p1');
  w.view.show(x);
  assert.equal(w.view.open(), 'p2');
  const { length } = w.made;
  w.view.show({ ...x });
  assert.equal(w.made.length, length, 'the same band is not drawn again');
  w.view.show({ ...x, label: 'edited' });
  assert.deepEqual([w.view.open(), $('band-title').textContent], ['p2', 'EDITED']);
  w.view.show({ ...x, panels: ['p0', 'p1'] });
  assert.equal(w.view.open(), 'p0');
  w.view.show(band('', ['p3', 'p4'])); // no band: nothing to edit, nothing to keep
  assert.deepEqual([w.view.open(), $('btn-band-edit').hidden, '' in w.board.get('panels')], ['p3', true, false]);
});
test('every frame is counted, and the open panel is painted three times a second', () => {
  const w = made();
  w.view.show(band('x', ['p0', 'p1']));
  $('tab-p1').click();
  $('tab-p0').click();
  for (let i = 0; i < 9; i += 1) { w.view.frame(frame, [], 446e6, true); mock.timers.tick(100); }
  assert.deepEqual([w.read.length, w.painted.map(([k]) => k)], [9, ['p0', 'p0', 'p0']]);
  const [, v] = w.painted[0];
  assert.deepEqual([v.dial, v.settled, v.band.id, v.now, v.channels, v.log], [446e6, true, 'x', 1e6, [], []]);
});
test('the card stays with bands of its kind, and is told what the receiver says', () => {
  const w = made();
  w.view.show(band('x', ['p0']));
  w.view.show(band('y', ['p0']));
  assert.deepEqual([w.cards, $('now-playing').textContent], [['station'], '']);
  w.view.show(band('z', ['p0'], { card: 'traffic' }));
  w.view.dialCard({ mode: 'am' });
  const [[kind, v]] = w.told;
  assert.deepEqual([w.cards, kind, v.mode, v.band.id, v.pulse.length], [['station', 'traffic'], 'traffic', 'am', 'z', 0]);
  assert.equal(w.view.activity.log().length, 0);
});

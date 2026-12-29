// The view of a band (src/band-view.js): which panels stand open, what is remembered and what is painted,
// with panels that only say what they were asked. The real panels run in test/e2e.cjs.
// Run: node --test test/band-view.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('<h2 id="band-title"></h2><button id="btn-band-edit"></button><div id="band-tabs"></div><div id="band-panels"></div><div id="now-playing"></div>');
Object.assign(globalThis, { window, document: window.document });
let asked;
const part = (kind, more = {}) => ({ title: (say) => say(kind), make: ({ word }) => { asked.push(`make ${word(kind)}`); return { paint: (now) => asked.push([kind, now]), ...more }; } });
Object.assign(window, {
  WaveglassActivity: { create: () => ({ read: (...what) => asked.push(['heard', ...what]), channels: () => 'channels', log: () => 'log', pulse: () => 'pulse' }) },
  WaveglassPanels: { log: part('log'), activity: part('activity'), density: part('density', { read: (f) => asked.push(['read', f]) }) },
  WaveglassCards: { channel: part('channel'), traffic: part('traffic') },
});
await import('../src/band-view.js');

const $ = (id) => document.getElementById(id);
const AIR = { id: 'air', label: 'Air', card: 'channel', panels: ['log', 'activity', 'density'] };
let kept;
let view;
const tab = (k) => $(`tab-${k}`);
const key = (name) => { const e = new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }); tab(view.open()).dispatchEvent(e); return e.defaultPrevented; };
const names = () => asked.filter((a) => typeof a === 'string');

beforeEach(() => {
  [asked, kept] = [[], {}];
  for (const id of ['band-tabs', 'band-panels', 'now-playing']) $(id).replaceWith(Object.assign(document.createElement('div'), { id })); // no listener of the view before
  view = window.WaveglassBandView({ $, say: (t) => t, word: (t) => `~${t}`, tools: {}, board: { get: () => kept, set: (_, v) => { kept = v; } } });
});

test('a band opens on its first panel, and a panel is made once, when it is first looked at', () => {
  view.show(AIR);
  assert.deepEqual([$('band-title').textContent, $('btn-band-edit').textContent, view.open(), view.band().id], ['~Air', 'Edit this view', 'log', 'air']);
  assert.deepEqual([tab('log').getAttribute('aria-selected'), tab('log').tabIndex, tab('density').getAttribute('aria-selected'), tab('density').tabIndex], ['true', 0, 'false', -1]);
  tab('density').click();
  tab('log').click();
  $('band-tabs').click(); // between the tabs
  assert.deepEqual(names(), ['make ~channel', 'make ~log', 'make ~density']);
  assert.deepEqual([$('panel-density').classList.contains('hidden'), $('panel-log').classList.contains('hidden'), $('panel-log').getAttribute('aria-labelledby')], [true, false, 'tab-log']);
});
test('the panel left open is remembered for each band, and kept while its script changes', () => {
  view.show(AIR);
  view.go('activity');
  view.show(AIR);
  assert.equal(names().length, 3, 'the same band again is no work');
  view.show({ ...AIR, label: 'Changed', card: 'traffic' });
  assert.deepEqual([view.open(), $('band-title').textContent, names().at(-1)], ['activity', '~Changed', 'make ~activity']);
  assert.ok(names().includes('make ~traffic'), 'another card');
  view.show({ ...AIR, id: 'sea', panels: ['log'] });
  assert.equal(view.open(), 'log');
  view.show(AIR);
  assert.equal(view.open(), 'activity');
  view.show({ ...AIR, panels: ['density'] });
  assert.equal(view.open(), 'density', 'one that is gone gives way');
});
test('the card stays for the next band of the same kind, with what it shows, and gives way to another kind', () => {
  view.show(AIR);
  $('now-playing').textContent = 'heard so far';
  view.show({ ...AIR, id: 'sea', label: 'Sea' });
  assert.deepEqual([names().filter((n) => n === 'make ~channel').length, $('now-playing').textContent], [1, 'heard so far']);
  view.show({ ...AIR, id: 'road', card: 'traffic' });
  view.dialCard({ snr: 3 });
  assert.deepEqual([names().filter((n) => n === 'make ~traffic').length, $('now-playing').textContent, asked.at(-1)[0], asked.at(-1)[1].band.id], [1, '', 'traffic', 'road']);
});
test('only a panel the reader chose is remembered: what was forgotten does not come back with the next band', () => {
  view.show(AIR);
  view.show({ ...AIR, id: 'sea' });
  assert.deepEqual(kept, {}, 'the radio was tuned, nobody chose a panel');
  view.go('density');
  key('ArrowLeft');
  assert.deepEqual(kept, { sea: 'activity' });
  tab('log').click();
  assert.deepEqual(kept, { sea: 'log' });
  kept = {};
  view.show(AIR);
  assert.deepEqual(kept, {});
});
test('a panel that holds something gives it back when the band is left', () => {
  let ended = 0;
  window.WaveglassPanels.map = part('map', { destroy: () => { ended += 1; } });
  view.show({ ...AIR, panels: ['map', 'log'] });
  view.go('log');
  assert.equal(ended, 0, 'a tab beside it is not leaving');
  view.show(AIR);
  assert.equal(ended, 1);
});
test('outside every band nothing is remembered, and the button offers to write a module', () => {
  view.show({ ...AIR, id: '' });
  assert.deepEqual([$('btn-band-edit').textContent, kept], ['Write a module', {}]);
});
test('the arrows walk the tabs in a circle and take the focus; other keys are the page\'s', () => {
  view.show(AIR);
  assert.deepEqual([key('ArrowLeft'), view.open(), document.activeElement.id], [true, 'density', 'tab-density']);
  assert.deepEqual([key('ArrowRight'), view.open(), key('m'), view.open()], [true, 'log', false, 'log']);
});
test('the arrows go to the tab beside, round the ends: the proven cases', () => {
  const five = ['p0', 'p1', 'p2', 'p3', 'p4'];
  Object.assign(window.WaveglassPanels, Object.fromEntries(five.map((k) => [k, part(k)])));
  for (const [[n, i, step], to, line] of guards('Tabs', 'beside')) {
    view.show({ ...AIR, id: `of-${n}`, panels: five.slice(0, n) });
    view.go(five[i]);
    assert.equal(key(step > 0 ? 'ArrowRight' : 'ArrowLeft'), true);
    assert.deepEqual([view.open(), tab(five[to]).tabIndex], [five[to], 0], line);
  }
});
test('a step of the way opens a panel by name, and the next one without', () => {
  view.show(AIR);
  const seen = ['density', undefined, 'nowhere'].map((k) => { view.go(k); return view.open(); });
  assert.deepEqual(seen, ['density', 'log', 'activity']);
});
test('each frame is heard and read, and the open panel painted three times a second', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  view.show(AIR);
  view.go('density');
  asked = [];
  view.frame('f1', 'signals', 1e6, true);
  view.frame('f2', 'signals', 1e6, true);
  t.mock.timers.tick(300);
  view.frame('f3', 'signals', 1e6, true);
  assert.deepEqual(asked.map((a) => a[0]), ['heard', 'read', 'density', 'heard', 'read', 'heard', 'read', 'density']);
  assert.deepEqual(asked[2][1], { frame: 'f1', band: AIR, signals: 'signals', channels: 'channels', log: 'log', dial: 1e6, now: 10000, settled: true });
  view.dialCard({ snr: 3 });
  assert.deepEqual(asked.at(-1), ['channel', { band: AIR, channels: 'channels', log: 'log', pulse: 'pulse', now: 10300, snr: 3 }]);
});
test('a long list of devices scrolls in its own rows and takes no height from the panels under it', () => {
  // jsdom lays nothing out: the box is held here, the height of the panel in test/e2e.cjs
  const { document: page } = new JSDOM(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8')).window;
  const list = page.getElementById('band-devices');
  const has = (el, ...names) => assert.deepEqual(names.filter((n) => !el.classList.contains(n)), []);
  has(list, 'shrink-0', 'max-h-28', 'lg:max-h-14', 'overflow-y-auto');
  has(page.getElementById('band-panels'), 'lg:flex-1');
  assert.equal(list.parentElement, page.getElementById('band-panels').parentElement, 'they share one column');
});

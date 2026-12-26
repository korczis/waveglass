// The switch between a burst's alternate readings (src/readings.js), on fixture candidates, since its
// callers (src/recording.js and the protocol-page figure) land with the 433 branches. Run:
//   node --test test/readings.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { element } from './fake-dom.mjs';

globalThis.document = { createElement: (tag) => element(tag) };
await import('../src/readings.js');
const Readings = globalThis.WaveglassReadings;
const say = (t, ...a) => t.replace(/\{(\d+)\}/g, (_, i) => a[i - 1]);

/** All the text under a fake element, its descendants included. */
function textOf(node) {
  let s = node.textContent || '';
  for (const k of node.kids || []) s += ` ${textOf(k)}`;
  return s;
}

test('switches between the readings, believes none, shows a numbered send', () => {
  const root = element('div');
  const ev = { protocol: 'ev1527', status: 'read', why: 'rivals pt2262', integrity: 'ok', count: 12, numbered: true, values: { address: '0x1A2B', data: 4 } };
  const pt = { protocol: 'pt2262', status: 'read', why: '', integrity: 'ok', count: 12, numbered: false, values: { tristate: '0FF1 0110' } };
  const r = Readings({ root, say, heard: { at: '12:00:01' }, protocol: 'ev1527', order: (c) => (c.protocol === 'ev1527' ? 0 : 1) });
  r.paint([pt, ev]); // order must put ev1527 first

  assert.ok(textOf(root).includes('heard 12:00:01'), 'the heard caption');
  assert.ok(textOf(root).includes('No reading here is believed'), 'none is believed');

  const [, tabs, body] = root.kids; // [caption, tabs, body, note]
  assert.equal(tabs.kids.length, 2, 'one tab per candidate');
  assert.equal(tabs.kids[0].textContent, 'ev1527', 'order sorted ev1527 first');
  assert.equal(tabs.kids[0].getAttribute('role'), 'tab');
  assert.equal(tabs.getAttribute('role'), 'tablist');

  // the first reading is shown: its own-page label, its values, its reason, its send button
  assert.ok(textOf(body).includes('ev1527 — this page'));
  assert.ok(textOf(body).includes('0x1A2B'));
  assert.ok(textOf(body).includes('rivals pt2262'));
  assert.ok(textOf(body).includes('Send this reading again'));
  assert.ok(tabs.kids[0].classList.contains('bg-brand'), 'the picked tab is marked');

  // move to the second reading: not the page's own, no reason line, not numbered -> no send
  tabs.kids[1].fire('click');
  assert.ok(textOf(body).includes('0FF1 0110'));
  assert.ok(!textOf(body).includes('this page'));
  assert.ok(!textOf(body).includes('Send this reading again'));
  assert.ok(tabs.kids[1].classList.contains('bg-brand'));
  assert.ok(!tabs.kids[0].classList.contains('bg-brand'), 'the earlier tab is unmarked');
});

test('without order, heard or a page protocol, and when nothing was read', () => {
  const root = element('div');
  const r = Readings({ root, say });
  r.paint([]);
  assert.equal(root.kids.length, 3, 'no caption without heard: [tabs, body, note]');
  assert.ok(textOf(root).includes('Nothing here was read'));
});

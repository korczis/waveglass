// The orders of a list of stations (src/order.js): by name first, the same every time, and still.
// Run: node --test test/order.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/order.js';

const { create, pick, hold, ORDERS, HOLD_DB } = globalThis.WaveglassOrder;
const hzs = (rows) => rows.map((r) => r.hz);
// what the owner saw on 2026-12-26: one name on three frequencies, and one with no name yet
const BRNO = [{ hz: 98900000, name: '', level: 30 }, { hz: 97700000, name: 'R-BRNO', level: 12 }, { hz: 97000000, name: 'R-BRNO', level: 9 },
  { hz: 101500000, name: 'Beat', level: 20 }, { hz: 97300000, name: 'R-BRNO', level: 41 }];

test('by name first; one name on several frequencies from the lowest up; no name yet comes last', () => {
  assert.equal(ORDERS[0].id, 'name');
  assert.deepEqual(hzs(create().arrange(BRNO, 'name')), [101500000, 97000000, 97300000, 97700000, 98900000]);
  assert.deepEqual(hzs(create().arrange(BRNO, 'gone')), hzs(create().arrange(BRNO, 'name')), 'an order that is no more is the default');
});
test('by frequency and by strength', () => {
  assert.deepEqual(hzs(create().arrange(BRNO, 'frequency')), hzs(BRNO).sort((a, b) => a - b));
  assert.deepEqual(create().arrange(BRNO, 'level').map((r) => r.level), [41, 30, 20, 12, 9]);
});
test('names stand as the reader\'s language has them, large and small alike, and numbers by their value', () => {
  const of = (lang, names) => create({ lang }).arrange(names.map((name, i) => ({ hz: i + 1, name, level: 0 })), 'name').map((r) => r.name);
  assert.deepEqual(of('cs', ['Ivan', 'Chlumec', 'Hana', 'čt', 'ct', 'DAB']), ['ct', 'čt', 'DAB', 'Hana', 'Chlumec', 'Ivan']);
  assert.deepEqual(of('en', ['FM 10', 'fm 9', 'FM 1']), ['FM 1', 'fm 9', 'FM 10']);
});
test('an order of your own is one entry more', () => {
  ORDERS.push({ id: 'far', title: () => 'Farthest', of: (r) => [-Math.abs(r.hz - 98000000)] });
  try { assert.equal(create().arrange(BRNO, 'far')[0].hz, 101500000); assert.equal(pick('far').title(), 'Farthest'); } finally { ORDERS.pop(); }
  assert.deepEqual(ORDERS.map((o) => o.title((t) => t)), ['Name', 'Frequency', 'Strongest first']);
});
test('two of one strength do not swap in the noise, and a real change does move a row', () => {
  const order = create();
  const at = (a, b) => hzs(order.arrange([{ hz: 1, name: 'a', level: a }, { hz: 2, name: 'b', level: b }], 'level'));
  assert.deepEqual(at(20, 19), [1, 2]);
  for (const [a, b] of [[19, 21], [18, 21], [21, 18], [18, 20]]) assert.deepEqual(at(a, b), [1, 2], `${a} and ${b}`);
  assert.deepEqual(at(20, 24), [2, 1]);
});
test('property: the same rows stand the same however they came, none is lost, and a wavering level moves none', () => {
  let s = 11;
  const pick_ = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
  for (let i = 0; i < 1500; i++) {
    const rows = Array.from({ length: pick_(12) }, (_, k) => ({ hz: 87500000 + k * 100000, name: ['', 'A', 'b', 'R-BRNO', 'r-brno', 'Č 2'][pick_(6)], level: pick_(40) }));
    const mixed = rows.map((r) => [pick_(1e6), r]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const { id } of ORDERS) {
      const order = create({ lang: 'cs' });
      const first = hzs(order.arrange(rows, id));
      assert.deepEqual([...first].sort((a, b) => a - b), hzs(rows), `case ${i}`);
      assert.deepEqual(hzs(create({ lang: 'cs' }).arrange(mixed, id)), first, `case ${i}: ${id}`);
      for (let k = 0; k < 4; k++) assert.deepEqual(hzs(order.arrange(mixed.map((r) => ({ ...r, level: r.level + pick_(2 * HOLD_DB - 1) - HOLD_DB + 1 })), id)), first, `case ${i}: ${id} in the noise`);
    }
    const [was, now] = [pick_(60), pick_(60)];
    assert.ok(Math.abs(hold(HOLD_DB, was, now) - now) < HOLD_DB, 'what counts is never far from what is');
  }
});

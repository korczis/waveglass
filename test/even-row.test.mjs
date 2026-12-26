// src/even-row.js: the row among lines, by itself: no spectrum, no radio.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/even-row.js';

const { find, isRow, off } = globalThis.WaveglassEvenRow;
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); } };
function random(seed) {
  let a = seed;
  return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
}

for (const c of JSON.parse(readFileSync(new URL('even-row-cases.json', import.meta.url), 'utf8')).find) {
  check(`as the server: ${c.what}`, () => assert.deepEqual(find(c.xs, c.tol, c.rasters), c.row));
}
check('a row with most places empty is none', () => {
  assert.equal(find([0, 1, 2, 3, 6].map((k) => k * 96000), 3000, []), null);
  assert.equal(find([0, 1, 2, 3, 5].map((k) => k * 96000), 3000, []).at.length, 5);
});
check('the distance to the row, and the row itself, as the proof defines them', () => {
  assert.deepEqual([off(100, 10, 103), off(100, 10, 98), off(100, 10, 120)], [3, 2, 0]);
  assert.equal(isRow(100, 3, [], [0, 100, 200, 300, 400]), true);
  assert.equal(isRow(100, 3, [50], [0, 100, 200, 300, 400]), false);
});
check('rooms full of random bare lines are not taken for rows', () => {
  const u = random(3);
  let rows = 0;
  for (let k = 0; k < 400; k++) {
    const xs = Array.from({ length: 12 }, () => Math.round(150e6 + u() * 2.2e6)).sort((a, b) => a - b);
    if (find(xs, 2930, [12500, 25000, 100000])) rows += 1;
  }
  console.log(`     random rows: ${rows} of 400`);
  assert.ok(rows <= 20, `${rows} of 400`);
});
process.exit(failed ? 1 : 0);

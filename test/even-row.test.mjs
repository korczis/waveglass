// src/even-row.js: the lines of a spectrum and the rows among them, by itself: no station, no dial.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/even-row.js';

const { find, isRow, off, lines, bareBins, READINGS } = globalThis.WaveglassEvenRow;
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); } };
function random(seed) {
  let a = seed;
  return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
}

const cases = JSON.parse(readFileSync(new URL('even-row-cases.json', import.meta.url), 'utf8'));
for (const c of cases.find) {
  check(`as the server: ${c.what}`, () => assert.deepEqual(find(c.xs, c.tol, c.rasters), c.row));
}
for (const c of cases.airs) {
  check(`as the server, off a spectrum: ${c.what}`, () => {
    const seen = lines();
    const frame = { freq: 151e6, rate: 2.4e6, fft: 16384, bins: 1024, floor: -60 };
    for (let t = 1; t <= c.looks; t++) {
      frame.db = new Array(1024).fill(-60);
      const there = c.lines.filter(([, , , gap]) => !gap || t === 1 || t % gap);
      for (const [bin, up, half] of there) frame.db.fill(up - 60, Math.max(0, bin - half), bin + half + 1);
      seen.look({ ...frame, peaks: there.map(([bin, up]) => ({ hz: 149.8e6 + (bin + 0.5) * 2343.75, db: up - 60 })) });
    }
    assert.equal(seen.settled(), c.looks >= READINGS);
    const rows = seen.rows(frame, { rasters: c.rasters, anyWidth: c.anyWidth, skip: (hz) => c.skip.some((x) => Math.abs(x - hz) < 5000) });
    assert.deepEqual(rows.map((r) => [r.spacing, r.at.length, r.blurred]), c.rows);
  });
}
check('asked for nothing special, a row is any row of narrow lines', () => {
  const seen = lines();
  const frame = { freq: 151e6, rate: 2.4e6, fft: 16384, bins: 1024, floor: -60, db: new Array(1024).fill(-60) };
  frame.peaks = [100, 141, 182, 223, 264].map((bin) => { frame.db[bin] = -40; return { hz: 149.8e6 + (bin + 0.5) * 2343.75, db: -40 }; });
  for (let t = 0; t < READINGS; t++) seen.look(frame);
  assert.deepEqual(seen.rows(frame).map((r) => r.at.length), [5]);
  assert.deepEqual(seen.rows(frame, {}).map((r) => r.at.length), [5]);
  assert.deepEqual(seen.rows(frame, { skip: () => true }), []);
  // a slope on the lower side alone makes a line wide too
  const sloped = lines();
  for (const bin of [100, 141, 182, 223, 264]) { frame.db[bin - 1] = -45; frame.db[bin - 2] = -48; }
  for (let t = 0; t < READINGS; t++) sloped.look(frame);
  assert.deepEqual([sloped.rows(frame).length, sloped.rows(frame, { anyWidth: true }).length], [0, 1]);
  assert.deepEqual([16384, 4096, 1024].map((fft) => bareBins({ bins: 1024, fft })), [2, 3, 6]);
});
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

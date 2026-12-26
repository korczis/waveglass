// src/interference.js: which lines look like interference, off spectra drawn here: 1024 bins of noise as the
// server's display has it (the most of 16 transform bins, 8 averages), and lines, voices and data on it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/interference.js';

const { create, find, why, isRow, off, OFF_BINS, READINGS } = globalThis.WaveglassInterference;
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); } };

const BINS = 1024;
const FLOOR = -60;
const NFM = { step: 12500, occupied: 12000, named: () => false };
const WFM = { step: 100000, occupied: 220000, named: () => false };
function random(seed) {
  let a = seed;
  return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
}
/** Looks at an air: `on` gives for look `t` what is sent, [Hz, dB over the noise, half its width in Hz]. */
function watch(on, { freq = 151e6, rate = 2.4e6, view = NFM, looks = 80, seed = 7, lines = create() } = {}) {
  const u = random(seed);
  const lo = freq - rate / 2;
  for (let t = 0; t < looks; t++) {
    const db = Array.from({ length: BINS }, () => FLOOR + (u() + u() + u() - 1.5) * 2);
    for (const [hz, up, half = 0] of on(t, u)) {
      const at = (f) => Math.max(0, Math.min(BINS - 1, Math.floor(((f - lo) * BINS) / rate)));
      for (let i = at(hz - half); i <= at(hz + half); i++) db[i] = Math.max(db[i], FLOOR + up + (u() - 0.5));
    }
    const peaks = db.map((v, i) => ({ db: v, hz: lo + ((i + 0.5) * rate) / BINS })).filter((p, i) => p.db - FLOOR >= 6 && p.db >= (db[i - 1] ?? -1e9) && p.db >= (db[i + 1] ?? -1e9));
    lines.read({ freq, rate, fft: 16384, bins: BINS, floor: FLOOR, simulated: false, db, peaks }, view);
  }
  return lines;
}
const row = (from, d, n, up = 10, half = 0) => Array.from({ length: n }, (_, k) => [from + k * d, up, half]);

// As the owner read them off the display on 2026-12-26: 2.4 MS/s, 151 MHz in the middle, NFM. The page shows a bin's
// middle, 2.34 kHz apart, which is where the unevenness comes from; 150.100 was the dial's step for the bin at 150.0988.
const OWNERS = [150.0027, 150.0988, 150.1902, 150.2863, 150.3848, 150.4809, 150.5770, 150.6730].map((m) => Math.round(m * 1e6));

check('the owner\'s eight lines are one row 96 kHz apart, each within the tolerance and one of them near it', () => {
  const bin = 2.4e6 / BINS;
  const found = find(OWNERS, Math.round(OFF_BINS * bin), [12500, 25000, 100000]);
  assert.deepEqual(found.at, OWNERS);
  assert.ok(Math.abs(found.spacing - 95900) < 300, String(found.spacing));
  const lines = watch(() => [...OWNERS.map((hz, k) => [hz, k ? 10 : 22]), [152e6, 21]]);
  assert.equal(lines.rows().length, 1);
  const note = lines.at(OWNERS[3], bin);
  assert.deepEqual([note.lines, note.coarse], [8, false]);
  assert.ok(Math.abs(note.spacing - 95900) < 300);
  assert.equal(lines.at(152e6, bin), null, 'the lone carrier beside them is not one of them');
  assert.equal(lines.at(150.24e6, bin), null, 'and between two lines there is none');
  const signals = [...OWNERS, 152e6].map((at) => ({ at }));
  assert.deepEqual(lines.split(signals, bin), { air: [{ at: 152e6 }], lines: signals.slice(0, 8) }, 'one counts, eight are named apart');
});
check('nothing is said before the lines have stood, and a retune starts over', () => {
  const lines = watch(() => row(150.1e6, 96e3, 8), { looks: READINGS - 1 });
  assert.deepEqual(lines.rows(), []);
  watch(() => row(150.1e6, 96e3, 8), { looks: 5, lines });
  assert.equal(lines.rows().length, 1);
  watch(() => row(150.1e6, 96e3, 8), { looks: 5, freq: 151.1e6, lines });
  assert.deepEqual(lines.rows(), []);
});
check('a lone carrier, and four lines, are no row', () => {
  assert.deepEqual(watch(() => [[150.4e6, 30]]).rows(), []);
  assert.deepEqual(watch(() => row(150.1e6, 96e3, 4, 20)).rows(), []);
});
check('two supplies are two rows, and a tooth may be missing', () => {
  const lines = watch(() => [...row(150.0e6, 96e3, 8).filter((_, k) => k !== 3), ...row(150.93e6, 141e3, 7, 14)]);
  assert.deepEqual(lines.rows().map((r) => r.at.length).sort(), [7, 7]);
});
check('a row with most places empty is none', () => {
  assert.equal(find([0, 1, 2, 3, 6].map((k) => k * 96000), 3000, []), null);
  assert.equal(find([0, 1, 2, 3, 5].map((k) => k * 96000), 3000, []).at.length, 5);
});
for (const [raster, freq, rate] of [[12500, 150e6, 2.4e6], [25000, 150e6, 2.4e6], [100000, 98e6, 2.4e6]]) {
  check(`always-on channels ${raster / 1000} kHz apart are none, modulated or bare, with a radio that is off too`, () => {
    const view = raster === 100000 ? WFM : NFM;
    const channels = (half, error = 0) => watch((t, u) => row(freq - 0.9e6 + error, raster * (raster < 1e5 ? 6 : 1), 10, 15, half * (0.7 + 0.3 * u())), { freq, rate, view }).rows();
    assert.deepEqual(channels(raster === 100000 ? 40000 : 5000), []);
    assert.deepEqual(channels(0), [], 'control carriers with nothing on them');
    assert.deepEqual(channels(0, 3100), [], 'a radio 20 ppm off');
  });
}
check('evenly spaced lines that carry something are none: data, a voice with pauses, keying, a peak that wanders', () => {
  const at = (k) => 150.1e6 + k * 96e3;
  const eight = [0, 1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(watch(() => row(at(0), 96e3, 8, 12, 4500)).rows(), [], 'data');
  assert.deepEqual(watch((t, u) => eight.map((k) => [at(k), 14, u() < 0.4 ? 5000 : 0])).rows(), [], 'a voice');
  assert.deepEqual(watch((t) => eight.map((k) => [at(k), 14]).filter(([, , ], k) => (t + k) % 5)).rows(), [], 'keying');
  assert.deepEqual(watch((t, u) => eight.map((k) => [at(k) + (u() - 0.5) * 14000, 14])).rows(), [], 'a peak that wanders');
});
check('a named station is not part of a row', () => {
  const view = { ...WFM, named: (hz) => Math.abs(hz - 97.292e6) < 5e4 };
  assert.deepEqual(watch(() => row(97.1e6, 96e3, 5, 20), { freq: 98e6, view }).rows(), []);
  assert.equal(watch(() => row(97.1e6, 96e3, 5, 20), { freq: 98e6, view: WFM }).rows().length, 1);
});
check('where a bin is as wide as the channel it says that it cannot tell', () => {
  const lines = watch(() => row(149.1e6, 330e3, 8, 12), { rate: 8e6 });
  assert.equal(lines.rows()[0].coarse, true);
  assert.equal(lines.at(149.1e6 + 330e3, 8e3).coarse, true);
  assert.equal(lines.split([{ at: 149.1e6 }], 8e3).air.length, 1, 'what it cannot tell still counts');
});
check('a line at the edge of the span, and one that ends, break nothing', () => {
  const lines = watch(() => [[149.8e6 + 100, 20], [149.8e6 + 100, 20], [152.2e6 - 100, 20]]);
  assert.deepEqual(lines.rows(), []);
  const ended = watch((t) => (t < 3 ? [[150.4e6, 30]] : []), { looks: 120 });
  assert.deepEqual(ended.rows(), []);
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
const cases = JSON.parse(readFileSync(new URL('interference-cases.json', import.meta.url), 'utf8'));
for (const c of cases.find) check(`as the server: ${c.what}`, () => assert.deepEqual(find(c.xs, c.tol, c.rasters), c.row));
for (const c of cases.airs) {
  check(`as the server: ${c.what}`, () => {
    const lines = create();
    for (let t = 1; t <= c.looks; t++) {
      const db = new Array(1024).fill(-60);
      const there = c.lines.filter(([, , , gap]) => !gap || t % gap);
      for (const [bin, up, half] of there) db.fill(up - 60, Math.max(0, bin - half), bin + half + 1);
      const peaks = there.map(([bin, up]) => ({ hz: c.freq - c.rate / 2 + ((bin + 0.5) * c.rate) / 1024, db: up - 60 }));
      lines.read({ freq: c.freq, rate: c.rate, fft: c.fft, bins: 1024, floor: -60, db, peaks }, { step: c.step, occupied: c.occupied, named: (hz) => c.named.some((n) => Math.abs(n - hz) < 5000) });
    }
    assert.equal(lines.judged(), !!c.rows);
    const rows = lines.rows();
    assert.deepEqual(rows.map((r) => [r.spacing, r.coarse, r.at.length]), (c.rows || []).map((r) => [r.spacing, r.coarse, r.lines]));
    for (const [i, r] of (c.rows || []).entries()) if (r.why) assert.equal(why(rows[i]), r.why);
  });
}
process.exit(failed ? 1 : 0);

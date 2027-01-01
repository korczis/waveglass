// The papers on QAM and on APSK held to the receiver of symbols itself (the wasm of src/dsp.js): each figure they give
// as measured is measured again beside the sentence that gives it, and each formula and lab is compared with noise
// that is drawn or with a search apart from it. Run: node --test test/tables.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { labs } from '../scripts/labs.mjs';
import { kinds } from './receivers.mjs';
import { RATE, air, heard, limitOf, near, noisy, turned } from './symbols-heard.mjs';
import { beside, evenness, labels, station, through } from './symbols-read.mjs';

const [QAM, APSK] = ['qam', 'apsk'].map((id) => readFileSync(new URL(`../docs/papers/${id}.md`, import.meta.url), 'utf8'));
const says = (text, what) => assert.ok(text.includes(what), `the article no longer says "${what}"`);
const kit = globalThis.WaveglassLabKit;
const ROWS = ['qam-16', 'qam-32', 'qam-64', 'apsk-16', 'apsk-32'];
const NAME = { 'qam-16': '16-QAM', 'qam-32': '32-QAM', 'qam-64': '64-QAM', 'apsk-16': '16-APSK', 'apsk-32': '32-APSK' };
const own = (row) => kinds.get(row).table.map(([i, q]) => [i / 1000, q / 1000]);
const nearest = (places, i, q) => { let [best, at] = [Infinity, 0]; places.forEach(([a, b], k) => { const d = (i - a) ** 2 + (q - b) ** 2; if (d < best) [best, at] = [d, k]; }); return at; };
const ones = (n) => n.toString(2).replace(/0/g, '').length;
/** The share of symbols the kit's sum gives for a table at a strength, by its exact regions. */
const computed = (row, db) => { const places = kit.table(row); return places.reduce((sum, p) => sum + kit.missed(kit.room(places, p, p), 10 ** (db / 10)), 0) / places.length; };

test('the tables of the labs are those of the profiles, and their sum over directions is the share of drawn noise', () => {
  for (const row of ROWS) {
    const places = kit.table(row);
    assert.equal(places.length, own(row).length);
    for (const [i, q] of own(row)) assert.ok(places.some(([a, b]) => Math.hypot(a - i, b - q) < 2e-3), `${row}: ${i} ${q}`);
  }
  for (const [row, db, turn, level] of [['qam-16', 14, 0, 1], ['qam-16', 16, 8, 1], ['qam-32', 18, 3, 1.05], ['qam-64', 20, 0, 0.9], ['apsk-16', 15, 10, 1], ['apsk-32', 18, 0, 1]]) {
    const places = kit.table(row);
    const [c, s] = [level * Math.cos((turn * Math.PI) / 180), level * Math.sin((turn * Math.PI) / 180)];
    const at = places.map(([i, q]) => [i * c - q * s, i * s + q * c]);
    const noise = kit.gauss(9);
    const sd = Math.sqrt(10 ** (-db / 10) / 2);
    const N = 200000;
    let wrong = 0;
    for (let k = 0; k < N; k++) { const [i, q] = at[k % at.length]; wrong += nearest(places, i + sd * noise(), q + sd * noise()) !== k % at.length; }
    const sum = at.reduce((a, p, k) => a + kit.missed(kit.room(places, places[k], p), 10 ** (db / 10)), 0) / at.length;
    near(wrong / N / sum, 1, 4 / Math.sqrt(wrong), `${row} at ${db} dB`);
  }
  // a point that stands in another region from the beginning is wrong the more often the stronger the signal
  const sixteen = kit.table('qam-16');
  assert.ok(kit.missed(kit.room(sixteen, sixteen[0], sixteen[1]), 1000) > 0.999);
});
test('the formulas of the paper on QAM: the distance, the share, the turn and the level at which a place leaves its region', () => {
  const tail = (v) => (v < 0 ? 1 - tail(-v) : 2 * kit.beyond((v * v) / 2, Math.PI / 2));
  for (const [row, m, turn] of [['qam-16', 16, 16.9], ['qam-64', 64, 7.7]]) {
    const axis = (db) => 2 * (1 - 1 / Math.sqrt(m)) * tail(Math.sqrt((3 / (m - 1)) * 10 ** (db / 10)));
    for (const db of [16, 20]) near((1 - (1 - axis(db)) ** 2) / computed(row, db), 1, 2e-3, `${row}: equation (4)`);
    near((Math.acos((Math.sqrt(m) - 2) / (Math.SQRT2 * (Math.sqrt(m) - 1))) * 180) / Math.PI - 45, turn, 0.05, `${row}: equation (6)`);
  }
  const least = (row) => { const p = kit.table(row); return Math.min(...p.flatMap(([a, b], k) => p.slice(k + 1).map(([c, d]) => Math.hypot(a - c, b - d)))); };
  for (const [row, d, leaves] of [['qam-16', 0.63, 16.9], ['qam-32', 0.45, 10.9], ['qam-64', 0.31, 7.7]]) {
    near(least(row), d, 0.005, `${row}: the distance`);
    const places = kit.table(row);
    const out = (deg, up = 1) => places.some(([i, q], k) => { const [c, s] = [up * Math.cos((deg * Math.PI) / 180), up * Math.sin((deg * Math.PI) / 180)]; return nearest(places, i * c - q * s, i * s + q * c) !== k; });
    assert.ok(!out(leaves - 0.1) && out(leaves + 0.1), `${row}: leaves at ${leaves} degrees`);
    if (row !== 'qam-32') { const missing = row === 'qam-16' ? 1 / 3 : 1 / 7; assert.ok(!out(0, 1 - missing + 1e-3) && out(0, 1 - missing - 1e-3), `${row}: the level`); }
  }
  near(2 * Math.sin(Math.PI / 16), 0.39, 0.003, 'sixteen on a circle');
  assert.ok(20 * Math.log10(least('qam-16') / (2 * Math.sin(Math.PI / 16))) > 4);
  // the level is a mean over the last symbols with a weight of a hundredth: how much it wavers with the symbols alone
  for (const row of ['qam-16', 'qam-64']) { const e = kit.table(row).map((p) => p[0] ** 2 + p[1] ** 2); near(Math.sqrt((e.reduce((a, v) => a + (v - 1) ** 2, 0) / e.length) * (0.01 / 1.99)) / 2, 0.02, 0.003, row); }
  const [inside, , corner] = labs.lattice.wrong('qam-16', [18], 0, 0)[0];
  near(1 / inside, 1300, 50, 'inside'); near(1 / corner, 2600, 100, 'in a corner');
});
/** A mode at 40,000 Bd for five seconds: the share of symbols wrong, in all and by the strength of the place, the bits wrong in each, and how long it was held. */
function shares(row, db) {
  const symbolRate = 40000;
  const places = own(row);
  const { points, held } = heard(row, noisy(air(row, { seconds: 5, symbolRate }), db, 5, symbolRate), { 'symbol-rate': symbolRate });
  const want = labels(row, 5 * symbolRate + 40);
  const count = (lag, turn, from, to, each = () => {}) => {
    const [c, s] = [Math.cos((turn * Math.PI) / 2), Math.sin((turn * Math.PI) / 2)];
    let wrong = 0;
    for (let k = from; k < to; k++) { const got = nearest(places, points[2 * k] * c - points[2 * k + 1] * s, points[2 * k] * s + points[2 * k + 1] * c); each(want[k + lag], got); wrong += got !== want[k + lag]; }
    return wrong;
  };
  const [, lag, turn] = Array.from({ length: 48 }, (_, k) => [(k >> 2) - 6, k % 4]).map(([l, t]) => [count(l, t, 20000, 20400), l, t]).sort((a, b) => a[0] - b[0])[0];
  const rings = {};
  let bits = 0;
  const [from, to] = [10000, points.length / 2 - 60];
  const wrong = count(lag, turn, from, to, (sentAs, got) => {
    const r = Math.hypot(...places[sentAs]).toFixed(2);
    rings[r] = rings[r] || [0, 0];
    rings[r][1] += 1;
    if (got !== sentAs) { rings[r][0] += 1; bits += ones(got ^ sentAs); }
  });
  return { held, wrong: (100 * wrong) / (to - from), bits: bits / wrong, counts: Object.keys(rings).sort().map((r) => rings[r]), rings: Object.keys(rings).sort().map((r) => (100 * rings[r][0]) / rings[r][1]) };
}
test('the shares of wrong symbols, computed and measured, in all and by ring', () => {
  for (const [row, db, by, got] of [['qam-16', 16, '0.71', '0.89'], ['qam-16', 18, '0.057', '0.077'], ['qam-32', 20, '0.25', '0.39'], ['qam-64', 22, '1.05', '1.77'], ['qam-64', 24, '0.10', '0.29'], ['apsk-16', 16, '1.24', '1.53'], ['apsk-16', 18, '0.18', '0.22'], ['apsk-32', 20, '0.68', '0.82'], ['apsk-32', 22, '0.09', '0.12']]) {
    says(row.startsWith('qam') ? QAM : APSK, `| ${NAME[row]}, ${db} dB | ${by} % | ${got} %`);
    const unit = 10 ** -by.split('.')[1].length;
    near(100 * computed(row, db), Number(by), 0.6 * unit, `${row} at ${db} dB, computed`);
    const all = shares(row, db);
    near(all.wrong, Number(got), 0.6 * unit, `${row} at ${db} dB, measured`);
    if (row === 'qam-64' && db === 24) { near(all.rings.at(-1), 0.54, 0.02, 'the corners'); near(all.rings[0], 0.22, 0.02, 'the inside'); near(all.held, 0.91, 0.01, 'held'); }
    if (row === 'apsk-16') { const [inner, outer] = db === 16 ? [2.4, 1.2] : [0.43, 0.15]; near(all.rings[0], inner, 0.06, 'inner'); near(all.rings[1], outer, 0.06, 'outer'); if (db === 18) assert.ok(all.held < 0.05, `${all.held}`); }
    if (row === 'apsk-32') { const [inner, outer] = db === 20 ? [1.8, 0.1] : [0.28, 0]; near(all.rings[0], inner, 0.06, 'inner'); near(all.rings[2], outer, 0.05, 'outer'); }
    if (row === 'apsk-32' && db === 22) { assert.deepEqual(all.counts.at(-1), [4, 94885], 'the outer ring, counted'); says(APSK, '| 0.28 % | 0.004 % |'); says(APSK, 'missed 4 times in 94,885 symbols at 22 dB'); says(APSK, 'over sixty times as often'); assert.ok(all.rings[0] / all.rings[2] > 60); }
  }
  says(QAM, 'In the run at 18 dB a wrong symbol cost 1.16 bits'); near(shares('qam-32', 18).bits, 1.16, 0.01, 'bits');
});
test('the lock of each table: its limit, the error at 30 dB, and where one symbol in 1,000 is wrong', () => {
  for (const [row, db, thousand] of [['qam-16', 16.3, 17.6], ['qam-32', 19.5, 20.7], ['qam-64', 22.6, 24], ['apsk-16', 18.5, 18.5], ['apsk-32', 21.2, 21.9]]) {
    near(-10 * Math.log10(limitOf(row)), db, 0.051, `${row}: the limit`);
    assert.ok(computed(row, thousand - 0.05) > 1e-3 && computed(row, thousand + 0.05) < 1e-3, `${row}: one in 1,000`);
    says(row.startsWith('qam') ? QAM : APSK, `${thousand.toFixed(1)} dB | ${db.toFixed(1)} dB |`);
  }
  says(QAM, 'The receiver showed 4 to 4.5 % for all three modes');
  for (const row of ['qam-16', 'qam-32', 'qam-64']) { const { errors } = heard(row, noisy(air(row), 30)); const late = errors.slice(-800); near(late.reduce((a, b) => a + b, 0) / late.length, 0.0425, 0.004, row); }
  const need = (f, p) => { let [a, b] = [5, 40]; for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; if (f(mid) > p) a = mid; else b = mid; } return a; };
  for (const [n, db] of [[16, 13.4], [64, 17.8]]) near(need((v) => { const w = labs.weakbit.wrong(n, v, 0); return w.reduce((a, b) => a + b, 0) / w.length; }, 1e-5) - 10 * Math.log10(Math.log2(n)), db, 0.05, `${n}-QAM for each bit`);
  assert.ok(computed('qam-64', 26) < 1e-4, 'the example');
  says(APSK, 'though only one symbol in 450 was wrong');
});
const runs = new Map();
/** What the receiver makes of a mode at 30 dB with the carrier `hz` off: each run is made once, whoever asks for it. */
const off = (row, hz, loop, seconds = 2, phase = 0, seed = 5) => {
  const key = [row, hz, loop, seconds, phase, seed].join();
  if (!runs.has(key)) runs.set(key, heard(row, noisy(turned(air(row, seconds === 2 ? {} : { seconds }), phase, hz), 30, seed), { 'carrier-loop': loop }));
  return runs.get(key);
};
const caught = (row, hz, loop, seconds = 2) => { const r = off(row, hz, loop, seconds); return r.late > 0.9 && Math.abs(r.carrier - hz) < 10; };
test('from how far off each table finds its carrier', () => {
  for (const [row, hz, loop, seconds, yes] of [['qam-16', 25, 10, 2, true], ['qam-16', 50, 10, 2, false], ['qam-16', 35, 10, 4, true], ['qam-16', 200, 50, 2, true], ['qam-32', 15, 10, 4, true], ['qam-32', 25, 10, 2, false], ['qam-32', 100, 50, 2, true],
    ['qam-64', 10, 10, 4, true], ['qam-64', 15, 10, 4, false], ['qam-32', 25, 10, 4, false], ['qam-64', 50, 50, 2, false], ['qam-64', 75, 50, 2, true], ['apsk-16', 15, 10, 4, true], ['apsk-16', 25, 10, 2, false], ['apsk-16', 150, 50, 2, true], ['apsk-32', 100, 50, 2, true], ['apsk-32', 150, 50, 2, false]]) {
    assert.equal(caught(row, hz, loop, seconds), yes, `${row} ${hz} Hz off with ${loop}, ${seconds} s`);
  }
  for (const [hz, shown] of [[200, -200], [400, 0]]) { const r = off('apsk-16', hz, 50); assert.ok(r.locked); near(r.carrier, shown, 8, `16-APSK at ${hz}`); }
  // at 400 Hz the four inner places come round as twelve
  const { points } = off('apsk-16', 400, 50);
  const seen = Array(36).fill(0);
  for (let k = points.length - 6000; k < points.length; k += 2) if (Math.hypot(points[k], points[k + 1]) < 0.6) seen[Math.floor(((Math.atan2(points[k + 1], points[k]) / (2 * Math.PI) + 1) % 1) * 36)] += 1;
  let peaks = 0; seen.forEach((v, k) => { if (v > seen[(k + 35) % 36] && v >= seen[(k + 1) % 36]) peaks += 1; });
  assert.equal(peaks, 12, seen.join(' '));
});
/** Four runs of four seconds at 30 dB with the carrier `hz` off, two to each side, each with its own beginning and its own noise: [the sign, the phase it begins at in degrees, and with 5 added the seed of the noise]. */
const FOUR = [[1, 0], [-1, 20], [1, 50], [-1, 70]];
const four = (row, hz, loop = 10) => FOUR.map(([side, phase]) => ({ hz: side * hz, ...off(row, side * hz, loop, 4, phase, 5 + phase) }));
test('four runs at each offset: how many were caught in time, and how many of 32-APSK stood beside their places', () => {
  for (const text of [QAM, APSK]) says(text, 'begun at 0, 20, 50 and 70 degrees');
  const intime = (runs) => runs.filter((r) => r.late > 0.9 && Math.abs(r.carrier - r.hz) < 1).length;
  says(QAM, 'In runs of four seconds it was caught in time from 15 Hz in all of four, from 20 in two of four, and from 25 in none, though all four were locked in the end');
  assert.deepEqual([15, 20].map((hz) => intime(four('qam-32', hz))), [4, 2]);
  const late = four('qam-32', 25); assert.deepEqual([intime(late), late.filter((r) => r.locked).length], [0, 4]);
  says(QAM, 'With 0, 5 and 10 Hz the carrier was caught in time in each of four runs'); assert.deepEqual([0, 5, 10].map((hz) => intime(four('qam-64', hz))), [4, 4, 4]);
  says(QAM, 'two locked only near the end, and two not at all');
  const far = four('qam-64', 15); assert.deepEqual([far.filter((r) => r.held === 0).length, far.filter((r) => r.locked && r.late < 0.2).length], [2, 2]);
  says(QAM, 'one run of four was locked for only 81 % of the second half'); const wide = four('qam-64', 0, 50); assert.equal(intime(wide), 3); near(Math.min(...wide.map((r) => r.late)), 0.81, 0.01, 'the fourth');
  assert.equal(intime(four('apsk-16', 15)), 4, '16-APSK');
  says(APSK, 'All twenty were called locked at the end and showed the right offset. But 13 of them stood beside the places: two, one, four, three and three');
  const three = [0, 5, 10, 15, 25].map((hz) => four('apsk-32', hz));
  assert.ok(three.flat().every((r) => r.locked && Math.abs(r.carrier - r.hz) < 0.5));
  assert.deepEqual(three.map((runs) => runs.filter((r) => askew('apsk-32', r.points) > 5).length), [2, 1, 4, 3, 3]);
});
test('the limit of the lock is no strength to work at: how long the word stands there, and above it', () => {
  says(QAM, 'it stood for 42 % of the second half, and one decibel higher for nearly all of it'); says(QAM, 'which is 22.55 dB before it is rounded, the lock stood for 6 % of the second half. One decibel more made it 69 %, and two made it 98'); says(APSK, 'the word stood for only 11 % of the second half of four seconds. One decibel higher it was 89');
  for (const [row, db, share] of [['qam-16', 0, 0.42], ['qam-16', 1, 1], ['qam-64', 0, 0.06], ['qam-64', 1, 0.69], ['qam-64', 2, 0.98], ['apsk-32', 0, 0.11], ['apsk-32', 1, 0.89]]) near(heard(row, noisy(air(row, { seconds: 4 }), db - 10 * Math.log10(limitOf(row)))).late, share, 0.005, `${row}, ${db} dB over its limit`);
  near(-10 * Math.log10(limitOf('qam-64')), 22.55, 0.005, 'the limit of 64-QAM');
});
test('wide, then the dial, then narrow: a loop made narrow before the dial is moved finds nothing', () => {
  says(QAM, 'Made narrow at once, it never locked in two seconds. Made narrow after the dial had been moved, it was locked for 89 % of them');
  const wide = off('qam-16', 200, 50); assert.ok(wide.locked); near(wide.carrier, 200, 1, 'the offset the page shows');
  assert.equal(off('qam-16', 200, 10).held, 0, 'narrowed at once');
  near(off('qam-16', 200 - Math.round(wide.carrier), 10).held, 0.89, 0.005, 'the dial first');
});
/** How many places of a table are the nearest to at least ten of the last thousand points. */
const filled = (row, points) => { const count = own(row).map(() => 0); for (let k = points.length - 2000; k < points.length; k += 2) count[nearest(own(row), points[k], points[k + 1])] += 1; return count.filter((n) => n >= 10).length; };
test('what else is called locked: simpler signals, and a bare carrier', () => {
  says(QAM, 'In these runs BPSK filled two, QPSK four and 8-PSK eight, and 16-QAM itself all sixteen');
  says(QAM, 'all sixteen are always drawn, whatever arrives. Count those in which dots gather');
  says(QAM, 'No bare carrier was called locked, and neither was BPSK, QPSK, 8-PSK, 16- or 32-QAM nor one of the two APSK'); says(QAM, 'It does not prove that the signal is 64-QAM');
  for (const [row, as, yes] of [['bpsk', 'qam-16', 2], ['qpsk', 'qam-16', 4], ['psk-8', 'qam-16', 8], ['qam-16', 'qam-16', 16], ['bpsk', 'qam-64', false], ['qpsk', 'qam-64', false], ['qam-16', 'qam-64', false], ['psk-8', 'qam-64', false], ['qam-32', 'qam-64', false], ['apsk-16', 'qam-64', false], ['apsk-32', 'qam-64', false]]) {
    const r = heard(as, noisy(air(row), 30));
    assert.equal(r.locked, Boolean(yes), `${row} as ${as}`);
    if (yes) { near(r.evm, { 'psk-8': 0.08, 'qam-16': 0.0425 }[row] ?? 0.036, 0.004, `${row} as ${as}`); assert.equal(filled(as, r.points), yes, `${row} as ${as}: places that hold points`); } else assert.equal(r.held, 0);
  }
  says(QAM, 'for each of six phases at the start, without noise and for two seconds each'); // and with noise, where the article says 30 dB
  const bare = Float32Array.from({ length: 4 * RATE }, (_, n) => (n % 2 ? 0 : 0.2));
  for (const deg of [0, 1, 10, 18.4, 40, 45]) {
    const r = heard('qam-16', turned(bare, deg));
    const [i, q] = r.points.slice(-2).map(Math.abs);
    assert.equal(r.held, 0); near(i, q, 0.01, `${deg}: on a diagonal`); near(r.evm, 0.34, 0.005, 'the error');
  }
  const cross = heard('qam-32', bare); assert.ok(cross.locked); near(cross.evm, 0.05, 0.003, 'the cross');
  for (const row of ['qam-64', 'apsk-16', 'apsk-32']) for (const iq of [bare, noisy(bare, 30)]) assert.equal(heard(row, iq).held, 0, row);
});
/** The turn, in degrees of a quarter circle and without its sign, that lays the 400 points before `end` best onto their places. */
function askew(row, points, end = points.length / 2) {
  const places = own(row);
  let best = [Infinity, 0];
  for (let n = 0; n < 90; n++) { // from no turn on, and a turn is given up once it is worse than the best
    const deg = n < 45 ? n : n - 90;
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    let e = 0;
    for (let k = 2 * (end - 400); k < 2 * end && e < best[0]; k += 2) { const [i, q] = [points[k] * c - points[k + 1] * s, points[k] * s + points[k + 1] * c]; const [a, b] = places[nearest(places, i, q)]; e += (i - a) ** 2 + (q - b) ** 2; }
    if (e < best[0]) best = [e, deg];
  }
  return Math.abs(best[1]);
}
const begun = {};
const phases = 24;
/** At which turn the last points stand, whether those before a symbol did so beside their places (`at`), and the lock, for a clear message begun at `phases` angles. */
function rests(row, loop, db) {
  begun[row] ??= (() => { const clear = station(row, 8000).map((v) => 0.1 * v); return Array.from({ length: phases }, (_, n) => turned(clear, (90 * n) / phases)); })();
  return Array.from({ length: phases }, (_, n) => {
    const iq = begun[row][n];
    const { points, locked, late, evm } = heard(row, db === null ? iq : noisy(iq, db, 5 + n, RATE / 32), { 'symbol-rate': RATE / 32, 'carrier-loop': loop });
    const by = askew(row, points);
    return { beside: by > 5, by, at: (end) => askew(row, points, end) > 5, locked, late, evm };
  });
}
test('where the loop comes to rest: computed by the lab, and found in the receiver', () => {
  const { sweep } = labs.resting;
  const at = (row, near45 = 22.6) => labs.resting.run({ table: row, turn: Math.round(near45) - 1 }).num;
  says(APSK, 'the error there is 14 % of the level. The limit for the lock is 12'); assert.equal(labs.resting.run({ table: 'apsk-16', turn: 20 }).out.error, '14 % (12 %)', 'the lab says the same'); near(at('apsk-16').error, 0.1449, 0.002, '16-APSK'); near(sweep('apsk-16').limit, 0.119, 0.001, 'its limit'); assert.ok(!at('apsk-16').locked);
  says(APSK, 'The error is only 6 %, and the limit is 9'); near(at('apsk-32').error, 0.064, 0.002, '32-APSK'); near(sweep('apsk-32').limit, 0.087, 0.001, 'its limit'); assert.ok(at('apsk-32').locked);
  for (const row of ROWS) near(sweep(row).limit, Math.sqrt(limitOf(row)), 1e-3, `${row}: the limit of the lab is the receiver's`);
  for (const row of ROWS) assert.ok(sweep(row).rests.some((r) => Math.abs(r) < 0.3), row);
  says(APSK, '32-APSK came to rest beside its places 5 times of 24 without noise and 7 times at 30 dB. At 25 dB it was twice');
  const count = (list) => list.filter((r) => r.beside).length;
  const clean = rests('apsk-32', 10, null);
  assert.equal(count(clean), 5); for (const r of clean) { assert.ok(r.locked); near(r.evm, r.beside ? 0.083 : 0.041, 0.006, 'the error'); if (r.beside) near(r.by, 22.5, 1.1, 'by 22 degrees'); }
  const noise = rests('apsk-32', 10, 30);
  assert.deepEqual([count(noise), noise.filter((r) => r.beside && r.locked).length], [7, 3]); for (const r of noise) near(r.evm, r.beside ? 0.088 : 0.053, 0.006, 'the error at 30 dB');
  says(APSK, 'all seven were called locked for between 62 and 73 % of the second half of the run, and three of them at its very end');
  const words = noise.filter((r) => r.beside).map((r) => r.late); near(Math.min(...words), 0.62, 0.006, 'least'); near(Math.max(...words), 0.73, 0.006, 'most');
  says(APSK, 'which still stood there after 3,000 symbols stood there to the end'); assert.ok(noise.every((r) => r.at(3000) === r.beside)); assert.ok(noise.some((r) => r.at(2000) && !r.beside), 'some passed by');
  // where the two rings balance, by equation (6), and that the inner one is no halfway there
  says(APSK, 'which is at 22.63 degrees'); says(APSK, 'would be halfway at 45');
  const sine = (deg) => Math.sin((deg * Math.PI) / 180);
  const pull = (deg) => 4 * sine(deg) + 12 * sine(deg - 30);
  assert.ok(pull(22.625) < 0 && pull(22.635) > 0); near(Math.abs(labs.resting.sweep('apsk-16').rests[0]), 22.63, 0.13, 'by the lab');
  assert.ok(4 * sine(22.63) > 1.5, 'the inner ring pulls');
  assert.equal(count(rests('apsk-32', 10, 25)), 2);
  for (const [loop, db] of [[25, null], [25, 30], [50, 30], [50, null]]) assert.equal(count(rests('apsk-32', loop, db)), 0, `${loop} ${db}`);
  for (const row of ['qam-16', 'qam-32', 'qam-64', 'apsk-16']) assert.equal(count(rests(row, 10, 30)), 0, row);
});
test('the rings: the best ratio, the distances, and the strongest place, against a search over all pairs', () => {
  const { wrong, all, measure } = labs.rings;
  for (const [n, row, second, third] of [[16, 'apsk-16', 3.15, 1], [32, 'apsk-32', 2.84, 5.27 / 2.84]]) {
    for (const db of [16, 20]) near(all(n, wrong(n, second, third, 10 ** (db / 10))) / computed(row, db), 1, 1e-6, `${row}: a quarter stands for the whole`);
    const places = own(row);
    const pairs = places.flatMap((a, k) => places.slice(k + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
    const [least, peak] = measure(n, second, third);
    near(least, Math.min(...pairs), 2e-3, 'the distance'); near(peak, 20 * Math.log10(Math.max(...places.map((p) => Math.hypot(...p)))), 0.02, 'the strongest');
  }
  const share = (r) => all(16, wrong(16, r, 1, 10 ** 1.8));
  says(APSK, 'it is 2.5, where one symbol in 1,100 is wrong. With the 3.15 of waveglass it is one in 570');
  for (let r = 1.5; r < 4.5; r += 0.1) if (Math.abs(r - 2.5) > 0.15) assert.ok(share(r) > share(2.5), `${r}`);
  near(1 / share(2.5), 1070, 30, 'the best'); near(1 / share(3.15), 566, 10, 'that of waveglass');
  const [inner, outer] = wrong(16, 3.15, 1, 10 ** 1.8); near(inner / outer, 4.35, 0.1, 'inner over outer');
  near(Math.min(...own('apsk-32').map((p) => Math.hypot(...p))), 0.24, 0.004, 'the inner radius'); near(measure(32, 2.84, 5.27 / 2.84)[0] / 2, 0.17, 0.003, 'the way to an edge');
});
test('the peaks and the amplifier: the stations themselves', () => {
  for (const [row, peak] of [['qam-16', 5.5], ['apsk-16', 4.7], ['qpsk', 3.7]]) near(evenness(station(row, 1024))[1], peak, 0.06, row);
  for (const [row, peak] of [['qam-16', 2.6], ['qam-32', 2.3], ['qam-64', 3.7], ['apsk-16', 1.1], ['apsk-32', 2.1]]) near(20 * Math.log10(Math.max(...own(row).map((p) => Math.hypot(...p)))), peak, 0.051, row);
  const tube = (back) => (r) => { const v = r * 10 ** (-back / 20); return [(2 * v) / (1 + v * v), ((Math.PI / 3) * v * v) / (1 + v * v)]; };
  const cells = { 3: [17.6, 13.7, null, null], 6: [11.8, 8.9, 12.3, 14.8], 10: [6.5, 5, 6.5, 8.4] };
  const locks = { 3: [false, false, false, false], 6: [true, true, false, false], 10: [true, true, true, true] };
  for (const back of [3, 6, 10]) {
    says(APSK, `| ${back} dB | ${cells[back].map((v, k) => (v === null ? 'no lock' : `${v.toFixed(1)} %, ${locks[back][k] ? 'locked' : 'no lock'}`)).join(' | ')} |`);
    ['qam-16', 'apsk-16', 'qam-32', 'apsk-32'].forEach((row, k) => {
      const r = heard(row, through(station(row, 6000), tube(back)).map((v) => 0.1 * v), { 'symbol-rate': RATE / 32 });
      assert.equal(r.locked, locks[back][k], `${row} ${back} dB below`);
      if (cells[back][k] !== null) near(100 * r.evm, cells[back][k], 0.15, `${row} ${back} dB below`);
    });
  }
  assert.ok(beside(station('qam-16', 6000)) < -40);
  // 32-APSK behind the amplifier, as a receiver sees it: the inner rings too far out, and the middle one misread first
  const bent = labs.squeeze.behind('apsk-32', 6);
  const ring = (r) => { const at = bent.places.findIndex((p) => Math.abs(Math.hypot(...p) - r) < 0.02); return [Math.hypot(...bent.out[at]) / r, kit.missed(kit.room(bent.places, bent.places[at], bent.out[at]), 10 ** 2.4)]; };
  const [inner, middle, outer] = [0.24, 0.69, 1.28].map(ring);
  assert.ok(inner[0] > 1.15 && middle[0] > 1.15 && Math.abs(outer[0] - 1) < 0.1, `${inner} ${middle} ${outer}`);
  assert.ok(middle[1] > 10 * inner[1] && inner[1] > 10 * outer[1], 'the middle ring first');
  // the lab: one factor brings the places nearest, so no other turn or size does better
  const { behind } = labs.squeeze;
  for (const row of ROWS) {
    const { places, out, error } = behind(row, 6);
    for (const [up, deg] of [[1.01, 0], [0.99, 0], [1, 0.5], [1, -0.5]]) {
      const [c, s] = [up * Math.cos((deg * Math.PI) / 180), up * Math.sin((deg * Math.PI) / 180)];
      const e = Math.sqrt(out.reduce((a, [i, q], k) => a + (i * c - q * s - places[k][0]) ** 2 + (i * s + q * c - places[k][1]) ** 2, 0) / places.length);
      assert.ok(e > error, row);
    }
  }
});
test('the bits of an axis: their names are those of the profiles, and their shares those of drawn noise', () => {
  for (const n of [16, 64]) {
    const { AXIS, wrong } = labs.weakbit;
    const width = Math.log2(n);
    const table = own(`qam-${n}`);
    const levels = [...new Set(table.map(([i]) => i))].sort((a, b) => a - b);
    table.forEach(([i, q], label) => {
      const bits = label.toString(2).padStart(width, '0');
      const of = (from) => [...bits].filter((_, k) => k % 2 === from).join('');
      assert.deepEqual([of(0), of(1)], [AXIS[n][levels.indexOf(i)], AXIS[n][levels.indexOf(q)]], `${n}: ${bits}`);
    });
    for (const [db, level] of [[12, 0], [16, -10], [18, 15]]) {
      const noise = kit.gauss(12);
      const sd = Math.sqrt(10 ** (-db / 10) / 2);
      const up = 1 + level / 100;
      const N = 200000;
      const bad = AXIS[n][0].split('').map(() => 0);
      for (let k = 0; k < N; k++) {
        const v = up * (levels[k % levels.length] + sd * noise());
        const got = levels.reduce((best, l, j) => (Math.abs(v - l) < Math.abs(v - levels[best]) ? j : best), 0);
        bad.forEach((_, b) => { bad[b] += AXIS[n][k % levels.length][b] !== AXIS[n][got][b]; });
      }
      wrong(n, db, level).forEach((p, b) => { if (bad[b] > 40) near(bad[b] / N / p, 1, 4 / Math.sqrt(bad[b]), `${n}-QAM at ${db} dB, bit ${b}`); });
    }
  }
  const [sign, far, fine] = labs.weakbit.wrong(64, 24, 0);
  near(far / sign, 2, 0.02, 'two edges'); near(fine / sign, 4, 0.02, 'four edges');
});

// The papers on phase keying by steps and on tables that turn, held to the receiver of symbols itself (the wasm of
// src/dsp.js): each figure they give as measured is measured again beside the sentence that gives it, and each formula
// is compared with noise that is drawn. Run: node --test test/turns.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { labs } from '../scripts/labs.mjs';
import { modes } from '../scripts/rust.mjs';
import { kinds } from './receivers.mjs';
import { sent } from './symbols-air.mjs';
import { BAUD, RATE, air, heard, limitOf, near, noisy, turned } from './symbols-heard.mjs';
import { beside, evenness, fit, labels, mod, numbers, placed, station, stepped, through } from './symbols-read.mjs';

const [STEPS, TURNS] = ['differential-psk', 'rotating-tables'].map((id) => readFileSync(new URL(`../docs/papers/${id}.md`, import.meta.url), 'utf8'));
const says = (text, what) => assert.ok(text.includes(what), `the article no longer says "${what}"`);
const size = (row) => kinds.get(row).table.length;
const kit = globalThis.WaveglassLabKit;
/** The steps a mode of steps sent, by number, and how the points heard differ from them: the lag, the places added at each symbol, the steps wrong. */
const steps = (row, points, at = 4000, span = 4000) => fit(stepped(points, size(row)), labels(row, points.length / 2 + 40).map((l) => numbers(row)[l]), size(row), at, span);

test('twelve turns of each mode of steps: all locked, no step wrong', () => {
  says(STEPS, 'All 48 runs locked, and in the 4,000 symbols that were compared in each, every step was right');
  for (const row of ['dbpsk', 'dqpsk', 'dqpsk-pi4', 'd8psk']) {
    const clear = noisy(air(row), 30);
    for (let deg = 0; deg < 360; deg += 30) {
      const { points, locked } = heard(row, turned(clear, deg));
      const { wrong, add } = steps(row, points);
      assert.deepEqual([locked, wrong, add], [true, 0, 0], `${row} at ${deg}`);
    }
  }
});
/** A mode at 40,000 Bd for five seconds, a symbol `db` over the noise: the share wrong of the steps between decided places and of those by the product, of the places with the turn of the beginning kept, how often the turn changed for good, and of the wrong steps those that follow one. */
function long(row, db, loop = 10) {
  const [m, symbolRate] = [size(row), 40000];
  const key = { seconds: 5, symbolRate };
  const { points, held } = heard(row, noisy(air(row, key), db, 5, symbolRate), { 'symbol-rate': symbolRate, 'carrier-loop': loop });
  const want = labels(row, 5 * symbolRate + 40).map((l) => numbers(row)[l]);
  const product = stepped(points, m); // the receiver has taken the turn of π/4-DQPSK back
  const { lag } = fit(product, want, m, 4000, 2000);
  const angles = kinds.get(row).table.map(([i, q]) => Math.atan2(q, i));
  const turn = placed(points, m, Math.min(...angles.filter((a) => a >= 0)));
  const sum = []; // the place by the steps sent, from the beginning
  for (let k = 0, at = 0; k < turn.length; k++) { at = mod(at + want[k + lag] || 0, m); sum.push(at); }
  const off = turn.map((p, k) => mod(p - sum[k], m));
  const count = { decided: 0, product: 0, places: 0, pairs: 0, all: 0, slips: 0 };
  const most = (from) => { const n = Array(m).fill(0); for (let k = from; k < from + 40; k++) n[off[k]] += 1; const best = Math.max(...n); return best > 32 ? n.indexOf(best) : null; };
  const began = most(4000);
  let was = began;
  for (let k = 4000; k + 60 < turn.length; k++) {
    const wrong = off[k] !== off[k - 1];
    count.all += 1; count.decided += wrong; count.product += product[k] !== want[k + lag]; count.places += off[k] !== began;
    if (wrong && off[k - 1] !== off[k - 2]) count.pairs += 1;
    if (k % 40 === 0) { const now = most(k); if (now !== null && now !== was) { count.slips += 1; was = now; } }
  }
  return { held, slips: count.slips, all: count.all, pairs: count.pairs / count.decided, ...Object.fromEntries(['decided', 'product', 'places'].map((k) => [k, count[k] / count.all])) };
}
test('the steps of 195,940 symbols the loop has corrected, decided and by the product, against the formulas', () => {
  says(STEPS, '195,940 steps in each run'); says(STEPS, 'The carrier loop had already turned these points'); says(STEPS, 'a receiver without a carrier was not');
  const { apart, spread, between } = labs.steps;
  const { beyond } = kit;
  for (const [row, db, name, d, dBy, p, pBy] of [['dbpsk', 6, 'DBPSK', 0.47, 0.48, 0.98, 0.93], ['dqpsk', 10, 'DQPSK', 0.32, 0.31, 1.78, 1.73], ['dqpsk-pi4', 10, 'π/4-DQPSK', 0.33, 0.31, 1.79, 1.73], ['d8psk', 16, 'D8PSK', 0.14, 0.13, 1.57, 1.41]]) {
    says(STEPS, `| ${name}, ${db} dB | ${d.toFixed(2)} % | ${dBy.toFixed(2)} % | ${p.toFixed(2)} % | ${pBy.toFixed(2)} % |`);
    const [m, es] = [size(row), 10 ** (db / 10)];
    near(100 * (1 - between(spread(m, (a) => beyond(es, a)))[0]), dBy, 0.005, `${row}: equation (3)`);
    near(200 * apart(es, Math.PI / m), pBy, 0.005, `${row}: equation (5)`);
    const got = long(row, db);
    assert.equal(got.all, 195940, `${row}: the steps compared`);
    near(100 * got.decided, d, 0.01, `${row}: decided`);
    near(100 * got.product, p, 0.03, `${row}: by the product`);
    near(got.pairs, 0.5, 0.06, `${row}: in pairs`);
    assert.ok(got.decided * got.all > 240, `${row}: ${got.decided * got.all} wrong steps`);
  }
});
test('slips: a wide loop loses its place at the edge of reception, and only the message in places is lost with it', () => {
  says(STEPS, 'In the 195,940 symbols that were compared it slipped eleven times. Read as steps, 6 % of the symbols were wrong. Read as places, 63 % were. With D8PSK at 13 dB it slipped nineteen times, and the two shares were 4.5 and 78 %');
  for (const [row, db, slips, decided, places] of [['dqpsk', 7, 11, 0.06, 0.63], ['d8psk', 13, 19, 0.045, 0.78]]) {
    const wide = long(row, db, 50);
    assert.deepEqual([wide.slips, wide.all], [slips, 195940], `${row}`);
    near(wide.decided, decided, 0.002, `${row}: as steps`);
    near(wide.places, places, 0.01, `${row}: as places`);
    const narrow = long(row, db, 10);
    assert.deepEqual([narrow.slips, wide.held < 0.01, narrow.held < 0.01], [0, true, true], `${row}: ${wide.held} ${narrow.held}`);
  }
});
test('the strengths of the papers: the limit of the lock, and the range of the carrier in two seconds', () => {
  for (const [row, db] of [['dbpsk', 7.6], ['dqpsk', 10], ['dqpsk-pi4', 10], ['d8psk', 16], ['bpsk-pi2', 7.6], ['psk-8-3pi8', 16]]) near(-10 * Math.log10(limitOf(row)), db, 0.051, row);
  says(STEPS, 'At that strength the word still comes and goes, and at 17 dB it stays');
  const late = (db) => heard('d8psk', noisy(air('d8psk', { seconds: 4 }), db)).late; near(late(16), 0.605, 0.01, 'at the limit'); assert.equal(late(17), 1);
  for (const [name, cells] of [['DBPSK', '4,800 | 7.6 dB | 9.9 dB | 10.3 dB | 200 Hz'], ['DQPSK', '9,600 | 10.0 dB | 9.9 dB | 12.0 dB | 100 Hz'], ['π/4-DQPSK', '9,600 | 10.0 dB | 9.9 dB | 12.0 dB | 100 Hz'], ['D8PSK', '14,400 | 16.0 dB | 13.3 dB | 15.8 dB | 50 Hz']]) says(STEPS, `| ${name} | ${cells} |`);
  const caught = (row, hz, loop) => { const r = heard(row, noisy(turned(air(row), 0, hz), 30), { 'carrier-loop': loop }); return r.locked && Math.abs(r.carrier - hz) < 10; };
  for (const [row, loop, yes, no] of [['dbpsk', 10, 200, 300], ['dqpsk', 10, 100, 150], ['dqpsk-pi4', 10, 100, 150], ['d8psk', 10, 50, 75], ['bpsk-pi2', 10, 200, 300], ['psk-8-3pi8', 10, 50, 75], ['d8psk', 50, 300, 400], ['psk-8-3pi8', 50, 200, 300]]) {
    assert.deepEqual([caught(row, yes, loop), caught(row, no, loop)], [true, false], `${row} with ${loop}`);
  }
  says(STEPS, 'At 400 Hz it did not go to the truth but to the false carrier next to it: it said locked and showed −200 Hz');
  const other = heard('d8psk', noisy(turned(air('d8psk'), 0, 400), 30), { 'carrier-loop': 50 });
  assert.ok(other.locked); near(other.carrier, -200, 5, 'the false one');
});
test('false carriers and false modes of steps: locked, and each step off by the same', () => {
  const at = (row, hz, as = row) => { const r = heard(as, noisy(turned(air(row), 0, hz), 30)); return { ...r, ...steps(row, r.points) }; };
  const eight = at('d8psk', 600);
  assert.ok(eight.locked && eight.first < BAUD / 5 && Math.abs(eight.carrier) < 1, `${eight.first}`);
  assert.ok(eight.add === 1 && eight.wrong < 40, `${eight.add} ${eight.wrong}`);
  says(STEPS, 'On the true carrier the error was 3.5 % at 30 dB, on the false one 7 to 8 %');
  near(at('d8psk', 0).evm, 0.035, 0.002, 'true'); assert.ok(eight.evm > 0.065 && eight.evm < 0.08, `${eight.evm}`);
  const four = at('dqpsk', 1200);
  says(STEPS, '47 % of the time in a run of two seconds'); near(four.held, 0.47, 0.01, 'DQPSK'); assert.ok(four.add === 1 && four.wrong < 400, `${four.wrong}`);
  for (const hz of [1200, 2400]) assert.equal(at('dbpsk', hz).held, 0, `DBPSK at ${hz}`);
  for (const [row, as] of [['dqpsk-pi4', 'dqpsk'], ['dqpsk', 'dqpsk-pi4']]) assert.equal(at(row, 0, as).held, 0, `${row} as ${as}`);
  for (const [row, as, hz, add] of [['dqpsk-pi4', 'dqpsk', -600, 0], ['dqpsk-pi4', 'dqpsk', 600, 1], ['dqpsk', 'dqpsk-pi4', 600, 0]]) {
    const r = at(row, hz, as);
    assert.deepEqual([r.locked, r.wrong, r.add], [true, 0, add], `${row} as ${as} at ${hz}`);
  }
  for (const [row, as, yes] of [['dbpsk', 'dqpsk', true], ['dbpsk', 'd8psk', true], ['dqpsk', 'd8psk', true], ['dqpsk-pi4', 'd8psk', true], ['dqpsk-pi4', 'psk-8', true], ['dqpsk', 'qpsk', true], ['qpsk', 'dqpsk', true], ['dqpsk', 'dbpsk', false], ['d8psk', 'dqpsk', false], ['d8psk', 'dbpsk', false]]) assert.equal(heard(as, noisy(air(row), 30)).locked, yes, `${row} as ${as}`);
});
test('the three ways of reading: the strengths of the table, and noise drawn for each of them', () => {
  const { wrong, apart } = labs.steps;
  const need = (m, way, p, slip = 0) => { let [a, b] = [0, 25]; for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; if (wrong(m, mid, slip)[way] > p) a = mid; else b = mid; } return a; };
  for (const [m, ...db] of [[2, 9.6, 9.9, 10.3], [4, 9.6, 9.9, 12], [8, 13, 13.3, 15.8]]) {
    says(STEPS, `| ${m} | ${db.map((v) => `${v.toFixed(1)} dB`).join(' | ')} |`);
    db.forEach((v, way) => near(need(m, way, 1e-5), v, 0.05, `${m} places, way ${way}`));
  }
  near(need(2, 2, 1e-3) - need(2, 0, 1e-3), 1.1, 0.05, 'two places at one in a thousand');
  assert.ok(need(4, 2, 1e-4, 10.8) - need(4, 2, 1e-4) > 1, 'Liu and Feher: 3 % of the symbol rate costs over 1 dB');
  for (const db of [4, 7, 10]) near(wrong(2, db, 0)[2] / (0.5 * Math.exp(-(10 ** (db / 10)))), 1, 1e-3, 'equation (4)');
  for (const [m, loss] of [[2, 1], [4, 1.71], [8, 1.92]]) near(Math.sin(Math.PI / m) ** 2 / (2 * Math.sin(Math.PI / m / 2) ** 2), loss, 0.005, 'equation (6)');
  near(1 / wrong(4, 10, 0)[1], 130000, 5000, 'the example, decided'); near(1 / wrong(4, 10, 0)[2], 2900, 60, 'the example, by the product');
  says(STEPS, 'the product has one wrong bit in 1,000, which is one wrong step in 340');
  near(1 / wrong(8, 16, 8)[2], 1000, 30, 'eight places and eight degrees, bits');
  const eight = 3 * 10 ** 1.6;
  near(1 / (apart(eight, ((22.5 - 8) * Math.PI) / 180) + apart(eight, ((22.5 + 8) * Math.PI) / 180)), 341, 2, 'the same, steps');
  // the integral where its peak is narrow: beside the edge, against a plain sum of ever so many parts
  for (const es of [1, 20, eight]) for (const deg of [0.5, 1, 2.5, 22.5, 60]) {
    const angle = (deg * Math.PI) / 180;
    const N = 20000;
    let sum = 0;
    for (let i = 0; i < N; i++) { const k = 1 - Math.cos(angle) * Math.cos(((i + 0.5) / N - 0.5) * Math.PI); sum += Math.exp(-es * k) / k; }
    near(apart(es, angle) / ((Math.sin(angle) * sum) / N / 4), 1, 1e-5, `${es} ${deg}: the integral`);
  }
  near(100 * wrong(8, 16, 22)[2], 15.4, 0.01, 'half a degree from the edge');
  const names = labs.stumble.LABELS;
  const ones = (n) => n.toString(2).replace(/0/g, '').length;
  for (const [m, db, slip] of [[2, 4, 0], [2, 3, 12], [4, 5, 0], [4, 6, 10], [8, 9, 0], [8, 10, 6]]) {
    const noise = kit.gauss(3);
    const sd = Math.sqrt(1 / (2 * Math.log2(m) * 10 ** (db / 10)));
    const N = 200000;
    const bad = [0, 0, 0];
    let was = [1, 0];
    let last = 0;
    for (let k = 0; k < N; k++) { // the place 0 each time, and the step 0: by symmetry all are alike in a Gray code but for the bits, so the label of each is taken in turn
      const now = [1 + sd * noise(), sd * noise()];
      const decided = placed(now, m)[0];
      const by = placed([now[0] * was[0] + now[1] * was[1], now[1] * was[0] - now[0] * was[1]], m, (-slip * Math.PI) / 180)[0];
      const cost = (d) => ones(names[m][k % m] ^ names[m][(k + d) % m]);
      bad[0] += cost(decided); bad[1] += cost(mod(decided - last, m)); bad[2] += cost(by);
      [was, last] = [now, decided];
    }
    wrong(m, db, slip).forEach((p, way) => near(bad[way] / N / Math.log2(m) / p, 1, 5 / Math.sqrt(bad[way]) + 0.01, `${m} places at ${db} dB, way ${way}`));
  }
  assert.ok(apart(0, 1) > 0 && Math.abs(apart(1e-9, Math.PI / 2) - 0.25) < 1e-3, 'no signal: every angle alike');
});
test('one accident: the names of the lab are those of the profiles, and a slip costs one step', () => {
  for (const [m, row] of [[2, 'dbpsk'], [4, 'dqpsk'], [8, 'd8psk']]) assert.deepEqual(labs.stumble.LABELS[m].map((l) => numbers(row)[l]), Array.from({ length: m }, (_, k) => k), row);
  assert.deepEqual(numbers('dqpsk-pi4'), numbers('dqpsk'));
  for (const m of [2, 4, 8]) for (let at = 1; at < 23; at++) for (let by = 1; by < m; by++) {
    const count = (kind, way) => labs.stumble.costs(m, kind, at, by)[way].filter(Boolean).length;
    assert.deepEqual([count('slip', 1), count('point', 1), count('point', 0), count('slip', 0)], [1, 2, 1, 24 - at], `${m} ${at} ${by}`);
  }
});
test('how even a signal is: the station of each mode, an amplifier of one strength, and the lab beside them', () => {
  says(TURNS, 'Before the amplifier the neighbour had −41 dB or less in all four cases');
  const hard = () => [1, 0];
  const clipped = (r) => [Math.min(r, 10 ** 0.05), 0];
  for (const [row, name, least, peak, behind, turn] of [['bpsk', 'BPSK', 0, 3.8, -13.6, 0], ['bpsk-pi2', 'π/2-BPSK', 62, 1.8, -22.3, 90], ['psk-8', '8-PSK', 1, 3.3, -16.6, 0], ['psk-8-3pi8', '3π/8-8-PSK', 2, 3.5, -16.7, 67.5]]) {
    says(TURNS, `| ${name} | ${least} % | ${peak} dB | −${-behind} dB |`);
    const iq = station(row, 6000);
    const [low, high] = evenness(station(row, 1024));
    near(100 * low, least, 0.9, `${name}: the weakest`); near(high, peak, 0.06, `${name}: the strongest`);
    near(beside(through(iq, hard)), behind, 0.1, `${name}: behind the amplifier`);
    assert.ok(beside(iq) < -40.95, `${name}: ${beside(iq)}`);
    const lab = labs.passage.run({ m: String(size(row)), turn, roll: 35 }).num;
    near(lab.most, high, 0.06, `${name}: the lab sends the message of the station`); near(lab.least, low, 0.012, `${name}: the lab, the weakest`); near(lab.hard, behind, 0.6, `${name}: the lab, behind`);
  }
  // one strength at all times is no bound: an amplifier that also turns the phase is worse
  says(TURNS, 'left the neighbour −21.9 dB of π/2-BPSK with the mean power at its limit, and −18.1 when driven 6 dB beyond it. Of BPSK it left −15.6 and −10.5');
  const tube = (over) => (r) => { const v = r * 10 ** (over / 20); return [(2 * v) / (1 + v * v), ((Math.PI / 3) * v * v) / (1 + v * v)]; };
  for (const [row, over, db] of [['bpsk-pi2', 0, -21.9], ['bpsk-pi2', 6, -18.1], ['bpsk', 0, -15.6], ['bpsk', 6, -10.5]]) near(beside(through(station(row, 6000), tube(over))), db, 0.06, `${row}, ${over} dB over the limit`);
  says(TURNS, 'the neighbouring channel gets −38 dB from π/2-BPSK and −26 from BPSK');
  near(beside(through(station('bpsk-pi2', 6000), clipped)), -38, 0.6, 'clipped'); near(beside(through(station('bpsk', 6000), clipped)), -26, 0.5, 'clipped');
  for (const [roll, low, high] of [[0.2, 45, 2.4], [0.5, 68, 2]]) { const [a, b] = evenness(station('bpsk-pi2', 1024, roll)); near(100 * a, low, 0.6, `${roll}`); near(b, high, 0.06, `${roll}`); }
  says(STEPS, 'the strength falls to 17 % of its mean level at the weakest moment, and to zero with DQPSK');
  near(evenness(station('dqpsk-pi4', 1024))[0], 0.17, 0.005, 'π/4-DQPSK'); assert.ok(evenness(station('qpsk', 1024))[0] < 0.005);
  says(TURNS, 'gave the same peaks to within a tenth of a decibel for two places, 3.8 and 1.8 dB');
  for (const [row, peak] of [['bpsk', 3.8], ['bpsk-pi2', 1.8]]) {
    const iq = sent({ row, table: kinds.get(row).table, rate: RATE, seconds: 4, noise: 0, symbolRate: 12500 }).subarray(6400, 2 * (4 * RATE - 3200));
    const level = Math.sqrt(iq.reduce((a, v) => a + v * v, 0) / (iq.length / 2));
    near(evenness(iq.map((v) => v / level))[1], peak, 0.1, `${row}: a long message`);
  }
});
const mirrored = (iq) => iq.map((v, n) => (n % 2 ? -v : v));
/** What a mode sent and heard as another reads like: locked or not, the error, and of 4,000 symbols how many are wrong once the same number of places is added at each (`add`, by the change from symbol to symbol). A mirror counts the places backwards, so they are compared that way, unless `count` is 1. */
function read(row, as, hz, mirror = false, count = -1) {
  const shifted = noisy(turned(air(row), 0, hz), 30);
  const r = heard(as, mirror ? mirrored(shifted) : shifted);
  const m = size(row);
  const place = labels(row, r.points.length / 2 + 40).map((l) => numbers(row)[l] * (mirror ? count : 1));
  const change = (list) => list.map((v, k) => mod(v - (list[k - 1] || 0), m));
  return { ...r, ...fit(change(placed(r.points, m)), change(place), m, 4000, 4000) };
}
/** A mode in the mirror, compared with its message as it was sent (1) or with its places counted backwards (-1). */
const backwards = (row, count) => read(row, row, 0, true, count);
test('the wrong turn taken back: not locked, or locked with a place more at each symbol, and the mirror locks in every mode', () => {
  for (const [row, as, hz] of [['bpsk-pi2', 'bpsk', 0], ['bpsk', 'bpsk-pi2', 0], ['psk-8-3pi8', 'psk-8', 0], ['psk-8', 'psk-8-3pi8', 0]]) assert.equal(read(row, as, hz).held, 0, `${row} as ${as}`);
  for (const [row, as, hz, mirror, add, most] of [['bpsk-pi2', 'bpsk', -1200, false, 0, 0], ['bpsk-pi2', 'bpsk', 1200, false, 1, 0], ['bpsk-pi2', 'bpsk-pi2', 0, true, 1, 0], ['psk-8-3pi8', 'psk-8-3pi8', 0, true, 5, 0],
    ['psk-8-3pi8', 'psk-8', -300, false, 1, 0], ['psk-8-3pi8', 'psk-8', 300, false, 2, 0], ['psk-8', 'psk-8-3pi8', 300, false, 7, 0], ['psk-8-3pi8', 'psk-8-3pi8', 600, false, 1, 40]]) {
    const r = read(row, as, hz, mirror);
    assert.ok(r.locked && r.wrong <= most && r.add === add, `${row} as ${as} at ${hz}${mirror ? ', mirrored' : ''}: ${r.locked} ${r.wrong} wrong, ${r.add} more`);
  }
  says(TURNS, 'more than two symbols in three are wrong whatever you add. Compared with the message counted backwards, all 4,000 were right once five were taken off at each');
  const plain = backwards('psk-8-3pi8', 1); assert.ok(plain.wrong > 2667, `${plain.wrong}`);
  assert.deepEqual([backwards('psk-8-3pi8', -1), backwards('bpsk-pi2', 1)].map(({ wrong, add }) => [wrong, add]), [[0, 5], [0, 1]], 'two places stay where they are');
  says(TURNS, 'It was 26 to 29 %, where noise alone would have given 3');
  for (const hz of [1200, -1200]) { const { evm } = read('bpsk-pi2', 'bpsk', hz); assert.ok(evm > 0.255 && evm < 0.295, `${evm}`); }
  says(TURNS, 'said locked for only a fifth of the time');
  const low = read('psk-8-3pi8', 'psk-8', -900);
  near(low.held, 0.2, 0.03, 'at -900 Hz'); assert.ok(low.add === 0 && low.wrong < 200, `${low.add} ${low.wrong}`);
  near(read('psk-8-3pi8', 'psk-8-3pi8', 600).carrier, 0, 1, 'the offset shown');
  const all = modes(new URL('..', import.meta.url).pathname).filter((m) => m.table);
  says(TURNS, 'all fifteen modes'); assert.equal(all.length, 15);
  for (const { id } of all) assert.ok(heard(id, mirrored(noisy(air(id), 30))).locked, `${id} mirrored`);
});
/** MSK, or with a `bt` GMSK, of random bits: a 1 moves the phase a quarter of a turn forward, a 0 back. With `coded` as GSM codes them first (3GPP TS 45.004, 2.3): forward for two equal bits in a row. */
function shifted(bt, seconds, coded = false) {
  const [per, n] = [RATE / BAUD, seconds * RATE];
  const noise = kit.gauss(6);
  const bits = Array.from({ length: Math.ceil(n / per) + 8 }, () => Number(noise() > 0));
  const keyed = coded ? bits.map((b, k) => Number(b === (bits[k - 1] ?? 1))) : bits;
  const wide = bt ? (Math.sqrt(Math.log(2)) / (2 * Math.PI * bt)) * per : 0; // the Gaussian filter, in samples
  const half = Math.ceil(3 * wide);
  const taps = Array.from({ length: 2 * half + 1 }, (_, k) => (wide ? Math.exp(-((k - half) ** 2) / (2 * wide * wide)) : 1));
  const all = taps.reduce((a, b) => a + b, 0);
  const iq = new Float32Array(2 * n);
  for (let k = 0, phase = 0; k < n; k++) {
    let f = 0;
    taps.forEach((h, i) => { f += h * (keyed[Math.max(0, Math.floor((k + i - half) / per))] ? 1 : -1); });
    phase += ((f / all) * Math.PI) / 2 / per;
    iq[2 * k] = 0.2 * Math.cos(phase); iq[2 * k + 1] = 0.2 * Math.sin(phase);
  }
  return { iq, bits };
}
test('MSK and GMSK read as π/2-BPSK: the word, the error, and six thousand bits, each of them inverted', () => {
  says(TURNS, 'Write a 1 where the place stays and a 0 where it changes, and 6,000 of 6,000 bits were right. Read the other way, all 6,000 were wrong');
  const changes = (place) => place.map((p, k) => mod(p - (place[k - 1] || 0), 2));
  for (const [bt, error, low, high] of [[0, 0.26, 0.9, 1], [0.5, 0.34, 0.7, 1], [0.3, 0.45, 0, 0.1]]) {
    const { iq, bits } = shifted(bt, 2);
    const r = heard('bpsk-pi2', noisy(iq, 25));
    assert.ok(r.held >= low && r.held <= high, `${bt}: held ${r.held}`); near(r.evm, error, 0.015, `${bt}: the error`);
    const place = placed(r.points, 2);
    // the receiver takes a quarter of a turn back at each symbol, so a 1 leaves the place and a 0 changes it: one more than the bit, modulo two
    const { wrong, lag, add } = fit(changes(place), bits, 2, 3000, 6000);
    assert.deepEqual([wrong, add], [0, 1], `${bt}: each change is the bit inverted`);
    const same = changes(place).slice(3000, 9000).filter((c, k) => c === bits[3000 + k + lag]).length;
    assert.equal(same, 0, `${bt}: no change is the bit itself`);
  }
  // as GSM codes its bits, the message stands in the places
  says(TURNS, 'Coded so, the message stands in the places and no longer in the changes');
  const gsm = shifted(0.3, 2, true);
  const at = placed(heard('bpsk-pi2', noisy(gsm.iq, 25)).points, 2);
  assert.equal(fit(at, gsm.bits, 2, 3000, 6000).wrong, 0, 'the places'); assert.ok(fit(changes(at), gsm.bits, 2, 3000, 6000).wrong > 2500, 'not the changes');
  says(TURNS, 'the setting of this mode ends at 40,000'); assert.equal(kinds.get('psk-8-3pi8').parameters['symbol-rate'].max, 40000); assert.deepEqual(Object.keys(kinds.get('bpsk-pi2').parameters).sort(), ['carrier-loop', 'rolloff', 'symbol-rate']);
  near(Math.sqrt(limitOf('bpsk-pi2')), 0.42, 0.003, 'the limit of the mode');
});
test('the turn that is left: equation (5) in the lab, over every setting of its controls', () => {
  const message = Object.fromEntries([['bpsk', 'bpsk-pi2'], ['psk', 'psk-8-3pi8']].map(([mode, row]) => { let seed = 11; return [mode, Array.from({ length: 64 }, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return numbers(row)[(seed >>> 16) % size(row)]; })]; })); // as native/symbols.rs draws it
  for (const [mode, m, turn] of [['bpsk', 2, 90], ['psk', 8, 67.5]]) for (const side of ['as', 'mirror']) for (let taken = -90; taken <= 90; taken += 22.5) for (let off = -1200; off <= 1200; off += 300) {
    const { num, rows } = labs.untwist.run({ mode, taken, off, side });
    const whole = (side === 'mirror' ? -turn : turn) + (off / BAUD) * 360 - taken;
    near(mod(num.left - whole + 180, 360), 180, 1e-9, 'what is left');
    assert.equal(num.on === 64, Number.isInteger(whole / (360 / m)), `${mode} ${side} ${taken} ${off}`);
    if (side === 'as' && mod(whole, 360) === 0) assert.equal(num.wrong, 0);
    // each point and each reading, by equation (5) from the message of the station: a mirror turns the angle of the message round too
    const sector = 360 / m;
    let wrong = 0;
    rows.forEach(({ point }, k) => {
      const angle = (side === 'mirror' ? -1 : 1) * message[mode][k] * sector + whole * k;
      near(point[0], Math.cos((angle * Math.PI) / 180), 1e-6, 'I'); near(point[1], Math.sin((angle * Math.PI) / 180), 1e-6, 'Q');
      if (num.on === 64) wrong += mod(Math.round(angle / sector), m) !== message[mode][k];
    });
    if (num.on === 64) assert.equal(num.wrong, wrong, `${mode} ${side} ${taken} ${off}: read wrong`);
  }
  // a carrier and a wrong turn give the same points; the middle of the spectrum is moved by the one and not by the other
  says(TURNS, 'a carrier 600 Hz off at 4800 Bd and a turn that is wrong by 45 degrees give the very same points in the lab above');
  const points = (taken, off) => labs.untwist.run({ mode: 'psk', taken, off, side: 'as' }).rows.flatMap((r) => r.point);
  const by = points(67.5, 600); points(22.5, 0).forEach((v, k) => near(v, by[k], 1e-9, 'the same points'));
  says(TURNS, 'A turn leaves the middle of the signal where it is'); says(TURNS, 'Whether it is the table or the carrier, only the spectrum shows');
  const middle = (iq) => { const N = 65536; const [re, im] = [0, 1].map((c) => Float64Array.from({ length: N }, (_, n) => iq[2 * (n + 20000) + c])); const lines = kit.ordered(kit.spectrum(re, im), RATE); return lines.reduce((a, [f, p]) => a + f * p, 0) / lines.reduce((a, [, p]) => a + p, 0); };
  for (const row of ['psk-8', 'psk-8-3pi8']) { near(middle(air(row)), 0, 60, `${row}: on the dial`); near(middle(turned(air(row), 0, 600)), 600, 60, `${row}: 600 Hz off`); }
  says(TURNS, 'at 30 dB the error was 7 % and not 3'); for (const [hz, error] of [[600, 0.07], [0, 0.03]]) near(read('psk-8-3pi8', 'psk-8-3pi8', hz).evm, error, 0.005, `${hz} Hz`);
  near(2 * Math.cos(Math.PI / 4) / 2, 0.71, 0.003, 'equation (3): a right angle'); near(Math.cos((157.5 / 2) * (Math.PI / 180)), 0.195, 0.001, 'a fifth');
  near(Math.cos((135 / 2) * (Math.PI / 180)), 0.38, 0.003, 'the paper on steps: 135 degrees'); says(STEPS, 'The nearest it comes is 38 % of the level');
});
test('a chart of each lab says what it shows when a pointer stands on it', () => {
  const ui = { axis: (o) => o, color: ['a', 'b', 'c'], say: (s) => s, width: 300, height: 300 };
  const tip = (id, own, param) => { const s = { ...Object.fromEntries(labs[id].controls.map((c) => [c.name, c.value])), ...own }; return labs[id].option(labs[id].run(s), s, ui).tooltip.formatter(param); };
  assert.equal(tip('passage', {}, [{ data: [0.6, 0.8] }]), '100 %');
  assert.equal(tip('untwist', {}, [{ data: [0, 1] }]), '90°');
  assert.equal(tip('steps', {}, [{ data: [8, -3], seriesName: 'x' }]), '8 dB<br>x: 1.0e-3');
  const s = { m: '4', ebn0: 8, slip: 0 };
  assert.equal(labs.steps.option(labs.steps.run(s), s, ui).yAxis.axisLabel.formatter(-3), '10^-3');
});

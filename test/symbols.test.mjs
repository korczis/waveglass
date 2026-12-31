// The receiver of symbols held to what the site says of it: the message on the page of each mode against the real station
// and the real receiver (the wasm of src/dsp.js), and each figure of docs/stages/symbols.md and docs/papers/coherent-psk.md
// that was measured on it, measured again beside the sentence that gives it. The sender is test/symbols-air.mjs.
// Run: node --test test/symbols.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { labs } from '../scripts/labs.mjs';
import { modes } from '../scripts/rust.mjs';
import { TURN, keyed, sequenceSpecs } from '../scripts/sequence.mjs';
import { how, kinds } from './receivers.mjs';
import { sent } from './symbols-air.mjs';

globalThis.window = globalThis;
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
globalThis.document = { getElementById: (id) => id === 'agdsp-wasm' && { textContent: read('src/wasm/agdsp.wasm').toString('base64') } };
await import('../src/dsp.js');
const Dsp = globalThis.WaveglassDsp;
const x = await Dsp.load();
const RATE = 400000;
const BAUD = 4800;
const { gauss } = globalThis.WaveglassLabKit;
const [STAGE, PAPER] = ['docs/stages/symbols.md', 'docs/papers/coherent-psk.md'].map((f) => String(read(f)));
const says = (text, what) => assert.ok(text.includes(what), `the article no longer says "${what}"`);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
const symbolic = modes(new URL('..', import.meta.url).pathname).filter((m) => m.table);

const turned = (iq, deg, hz = 0) => {
  const out = new Float32Array(iq.length);
  for (let n = 0; n < iq.length / 2; n++) {
    const a = 2 * Math.PI * (deg / 360 + (hz * n) / RATE);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    out[2 * n] = iq[2 * n] * c - iq[2 * n + 1] * s;
    out[2 * n + 1] = iq[2 * n] * s + iq[2 * n + 1] * c;
  }
  return out;
};
/** The same with noise, a symbol `db` over it. */
const noisy = (iq, db, seed = 5) => {
  const g = gauss(seed);
  const power = iq.reduce((a, v) => a + v * v, 0) / (iq.length / 2);
  const sd = Math.sqrt((power * RATE) / BAUD / 10 ** (db / 10) / 2);
  return iq.map((v) => v + sd * g());
};
const made = {};
/** Two seconds of a mode at 4800 Bd, by the sender of the tests. */
const air = (row, more = {}) => {
  const key = JSON.stringify([row, more]);
  made[key] = made[key] || sent({ row, table: kinds.get(row).table, rate: RATE, seconds: 2, noise: 0, ...more });
  return made[key];
};
/** What the receiver of a mode makes of it, in blocks of a millisecond: its points, when it first said locked, how often, and its last word. */
function heard(row, iq, parameters = {}, rx = Dsp.receiver(x, how(row, parameters), RATE, 0)) {
  const [points, errors] = [[], []];
  let [first, held] = [null, 0];
  for (let i = 0; i < iq.length; i += 800) {
    points.push(...rx.process(iq.subarray(i, i + 800)));
    const s = rx.status();
    if (s.locked) { held += 1; errors.push(s.evm); first = first ?? points.length / 2; }
  }
  return { points, first, held: held / (iq.length / 800), errors, ...rx.status() };
}

test('the message on the page of each mode is the one its station sends, and the receiver has the places and the turn of it', () => {
  assert.equal(symbolic.length, 15);
  const { sequence, bitsOf } = labs.sequence;
  assert.deepEqual(Object.keys(TURN).filter((id) => !symbolic.some((m) => m.id === id)), []);
  for (const m of symbolic) {
    const mode = keyed(m);
    const station = Dsp.sender(x, RATE, 0, -20, { row: m.id, symbolRate: 12500, rolloff: 0.35 }); // 32 samples a symbol, as it is made
    const { points, locked } = heard(m.id, station.make(32 * 6000), { 'symbol-rate': 12500 });
    station.free();
    assert.ok(locked, m.id);
    // the points as the page's own model has them, at whatever turn the receiver holds: 32-APSK is held beside its places
    const rows = sequence(mode, 1023, 0, 0);
    const wrong = [];
    for (let deg = 0; deg < 360; deg += 7.5) for (let lag = -12; lag <= -8; lag++) {
      let off = 0;
      for (let i = 4000; i < 4200; i++) {
        const at = (n) => { const a = (deg * Math.PI) / 180; const [p, q] = [points[2 * n], points[2 * n + 1]]; return [p * Math.cos(a) - q * Math.sin(a), p * Math.sin(a) + q * Math.cos(a)]; };
        const row = rows[(i + lag) % 1024];
        if (!row) continue;
        // a mode of steps gives the points of its places: the page takes the step from one to the next
        const [p, q] = at(mode.steps ? i + 1 : i);
        const [a, b] = at(i);
        const got = mode.steps ? [p * a + q * b, q * a - p * b] : [p, q];
        off = Math.max(off, Math.hypot(got[0] - row.point[0], got[1] - row.point[1]));
      }
      wrong.push(off);
    }
    assert.ok(Math.min(...wrong) < 0.12, `${m.id}: ${Math.min(...wrong)}`);
    // and what the page prints: eight rows, right in a mode of steps and wrong in every other
    const [, table, lab] = sequenceSpecs(m);
    const cells = table.rows.map((r) => r.map((c) => c.html));
    assert.ok(cells.length === 8 && cells.every((r) => r.length === table.columns.length));
    if (!mode.steps && !mode.turn) assert.equal(table.columns.length, 4, 'nothing is said twice');
    const same = cells.filter((r) => r[0] === r.at(-1)).length;
    assert.ok(mode.steps ? same === 8 : same < 5, `${m.id}: ${same}`);
    const bits = bitsOf(m.table.length);
    assert.deepEqual(cells.map((r) => r[0]), rows.slice(0, 8).map((r) => bits(r.label)));
    assert.deepEqual(lab.props.given, mode);
  }
  assert.deepEqual(sequenceSpecs({ id: 'am' }), [], 'a mode that gives sound has no message');
});
test('every task of the lab is open at first and solved by its answer, in each of the fifteen modes', () => {
  const { bitsOf } = labs.sequence;
  for (const m of symbolic) {
    const lab = labs.sequence.of(keyed(m));
    const run = (s) => lab.run(s);
    const [open, over] = [{ phase: '0', slip: '0' }, { phase: '-180', slip: '100' }];
    assert.equal(run(open).num.wrong, 0, m.id);
    assert.ok(Object.values(run(over).out).every((v) => v && !/NaN|undefined/.test(v)));
    // drawn on a wide box: a step along one axis is as long as along the other, a place has its bits and a point says both
    const { xAxis, yAxis, series: [places, points], tooltip } = lab.option(run(over), over, { axis: (o) => o, say: (o) => o, color: ['a', 'b'], ink: 'i', muted: 'm', width: 840, height: 468 });
    assert.deepEqual([xAxis.max, yAxis.max], [3.2, 1.6]);
    assert.equal(places.label.formatter({ data: places.data[0] }), bitsOf(m.table.length)(0));
    assert.match(tooltip.formatter([{ data: points.data[0] }, { data: points.data[0] }]), /^[01]+ → [01]+$/);
    for (const { done, solution, ask } of lab.tasks) {
      const s = Object.fromEntries(Object.entries(solution).map(([k, v]) => [k, String(v)]));
      assert.deepEqual([done(run(open).num, open), done(run(s).num, s)], [false, true], `${m.id}: ${ask}`);
      const back = { phase: String(-s.phase), slip: String(-s.slip) };
      assert.ok(done(run(back).num, back) || m.id !== 'qpsk', `${ask}: the other way round as well`);
    }
  }
});
test('the carrier is caught from as far off as the article says, and no farther', () => {
  const rows = { 10: [[200, 300], [100, 150], [50, 100]], 50: [[600, 700], [600, null], [200, 300]] };
  for (const [loop, ranges] of Object.entries(rows)) {
    says(STAGE, `| ${loop} ‰ | ${ranges.map(([hz]) => `${hz} Hz`).join(' | ')} |`);
    ranges.forEach(([yes, no], i) => {
      const row = ['bpsk', 'qpsk', 'psk-8'][i];
      const at = (hz) => heard(row, noisy(turned(air(row), 0, hz), 30), { 'carrier-loop': Number(loop) });
      const got = at(yes);
      assert.ok(got.locked, `${row} ${yes}`);
      near(got.carrier, yes, 3, row);
      if (no) assert.ok(!at(no).locked, `${row} ${no}`);
    });
  }
  // ten times calmer when it is narrow
  says(STAGE, 'wavers by 0.1 Hz with 10 ‰ and by 1 Hz with 50');
  for (const [loop, wavers] of [[10, 0.1], [50, 1]]) {
    const rx = Dsp.receiver(x, how('qpsk', { 'carrier-loop': loop }), RATE, 0);
    const iq = noisy(air('qpsk'), 20);
    const seen = [];
    for (let i = 0; i < iq.length; i += 800) { rx.process(iq.subarray(i, i + 800)); if (i > iq.length / 2) seen.push(rx.status().carrier); }
    near(Math.sqrt(seen.reduce((a, v) => a + v * v, 0) / seen.length), wavers, 0.3 * wavers, `${loop}`);
  }
});
test('a false carrier, a bare one, a wrong rate and a larger table are called locked, as the article warns', () => {
  const eight = heard('psk-8', noisy(turned(air('psk-8'), 0, 600), 30));
  assert.ok(eight.locked && Math.abs(eight.carrier) < 1 && eight.first < BAUD / 5, `${eight.first}`);
  says(STAGE, 'this is 600 Hz. A signal that far from the dial is locked within a fifth of a second, and the page shows an offset of 0 Hz');
  const four = heard('qpsk', noisy(turned(air('qpsk'), 0, 1200), 30));
  assert.ok(four.held > 0.1 && four.held < 0.8 && Math.abs(four.carrier) < 5, `${four.held}`);
  const pulled = heard('qpsk', noisy(turned(air('qpsk'), 0, 700), 30), { 'carrier-loop': 50 });
  near(pulled.carrier, -500, 5, 'to the other side');
  const bare = heard('qpsk', Float32Array.from({ length: 2 * RATE }, (_, i) => (i % 2 ? 0 : 0.2)));
  assert.ok(bare.locked && bare.evm < 0.001);
  const other = heard('bpsk', noisy(air('bpsk'), 30), { 'symbol-rate': 9600 });
  assert.ok(other.held > 0.3 && Math.min(...other.errors) > 0.25, `${other.held} ${Math.min(...other.errors)}`);
  for (const [sentAs, readAs, yes] of [['bpsk', 'qpsk', true], ['bpsk', 'psk-8', true], ['qpsk', 'psk-8', true], ['qpsk', 'bpsk', false], ['psk-8', 'qpsk', false], ['psk-8', 'bpsk', false]]) {
    assert.equal(heard(readAs, noisy(air(sentAs), 25)).locked, yes, `${sentAs} read as ${readAs}`);
  }
});
test('32-APSK comes to rest beside its places now and then, and a wider loop does not', () => {
  const station = Dsp.sender(x, RATE, 0, -20, { row: 'apsk-32', symbolRate: 12500, rolloff: 0.35 });
  const clear = station.make(32 * 6000);
  station.free();
  const beside = (loop) => Array.from({ length: 12 }, (_, i) => heard('apsk-32', turned(clear, 7.5 * i), { 'symbol-rate': 12500, 'carrier-loop': loop }))
    .map((r) => { assert.ok(r.locked && r.evm < 0.09, `${r.evm}`); return r.evm > 0.07; }).filter(Boolean).length;
  assert.deepEqual([beside(10), beside(25)], [3, 0]);
});
test('locked is said from the strength the papers give, after as many symbols, and the error is that of the noise', () => {
  for (const [row, no, yes, limit, least, first] of [['bpsk', 6, 8, 0.42, 174, 450], ['qpsk', 8, 10, 0.32, 230, 510], ['psk-8', 14, 16, 0.16, 366, 690]]) {
    const at = (db) => heard(row, noisy(air(row), db));
    assert.deepEqual([at(no).locked, at(yes).locked], [false, true], row);
    const { held } = labs.turning;
    const m = kinds.get(row).table.length;
    near(Math.sqrt(held(m)), limit, 0.005, `${row}: the limit`);
    near(Math.log(held(m)) / Math.log(0.99), least, 1, `${row}: the least`);
    const clear = at(30);
    near(clear.first, first, 25, `${row}: the first lock`);
    const db = -10 * Math.log10(held(m));
    says(PAPER, `${db.toFixed(1)} dB`);
    says(STAGE, `| ${db.toFixed(1)} dB | 1 in ${{ bpsk: 2800, qpsk: 650, 'psk-8': 1400 }[row]} |`);
    near(1 / labs.sector.wrong(m, db, 0), { bpsk: 2800, qpsk: 650, 'psk-8': 1400 }[row], 60, `${row}: wrong at the limit`);
  }
  for (const db of [20, 25]) near(heard('qpsk', noisy(air('qpsk'), db)).evm, 10 ** (-db / 20), 0.01, `${db} dB`);
});
test('the strength, the roll-off and the symbol rate: what the receiver bears, and what it does not', () => {
  const tail = ({ points }) => { // the error of the last thousand points
    let e = 0;
    for (let i = points.length - 2000; i < points.length; i += 2) e += Math.min(...kinds.get('qpsk').table.map(([a, b]) => (points[i] - a / 1000) ** 2 + (points[i + 1] - b / 1000) ** 2));
    return Math.sqrt(e / 1000);
  };
  const iq = noisy(air('qpsk'), 20);
  for (const by of [0.001, 4]) near(tail(heard('qpsk', iq.map((v) => v * by))), tail(heard('qpsk', iq)), 1e-3, `${by} times the level`);
  says(STAGE, 'At 10 it is about 5 %');
  for (const [roll, most, least] of [[10, 0.06, 0.045], [20, 0.02, 0], [35, 0.02, 0.01], [50, 0.02, 0]]) {
    const e = tail(heard('qpsk', air('qpsk'), { rolloff: roll }));
    assert.ok(e <= most && e >= least, `${roll} %: ${e}`);
  }
  says(STAGE, 'signals that were 7 Bd off, which is 0.15 %. With 12 it did not find them within four seconds');
  for (const [symbolRate, seconds, yes] of [[4793, 4, true], [4807, 4, true], [4788, 4, false], [4812, 4, false]]) {
    const got = heard('qpsk', noisy(air('qpsk', { symbolRate, seconds }), 25));
    assert.equal(got.locked, yes, `${symbolRate} Bd`);
    if (yes) near(got.rate, symbolRate, 1, 'and the rate it reports');
  }
});
test('the example of the article: 100 Hz off at 20 dB, and a fading that takes the word and not the loop', () => {
  const off = turned(air('qpsk', { seconds: 3 }), 0, 100);
  const at = (loop) => heard('qpsk', noisy(off, 20), { 'carrier-loop': loop }).first / BAUD;
  near(at(10), 1.5, 0.1, 'a second and a half');
  near(at(25), 1 / 6, 0.02, 'a sixth of a second');
  const rx = Dsp.receiver(x, how('qpsk', { 'carrier-loop': 25 }), RATE, 0);
  const part = (i, db) => heard('qpsk', noisy(off.subarray(2 * RATE * i, 2 * RATE * (i + 1)), db, 5 + i), {}, rx);
  assert.ok(part(0, 20).locked);
  const faded = part(1, 9);
  assert.ok(!faded.locked && Math.abs(faded.carrier - 100) < 5, `${faded.carrier}`);
  const back = part(2, 20);
  assert.ok(back.locked && back.first < 60, `${back.first}`);
});
test('one message, twelve turns: it comes out in two ways, in four, and in all eight', () => {
  says(PAPER, 'BPSK came out in two ways, QPSK and 4-QAM in four, and 8-PSK in all eight');
  for (const [row, ways] of [['bpsk', 2], ['qpsk', 4], ['qam-4', 4], ['psk-8', 8]]) {
    const { table } = kinds.get(row);
    const clear = noisy(air(row, { seconds: 0.5 }), 30);
    const read = Array.from({ length: 12 }, (_, i) => {
      const { points, locked } = heard(row, turned(clear, 30 * i));
      assert.ok(locked, row);
      return Array.from({ length: 40 }, (__, k) => { const [p, q] = points.slice(2 * (2000 + k), 2 * (2001 + k)); return table.map(([a, b]) => Math.hypot(p - a / 1000, q - b / 1000)).reduce((best, d, l, all) => (d < all[best] ? l : best), 0); }).join(' ');
    });
    assert.equal(new Set(read).size, ways, row);
  }
});

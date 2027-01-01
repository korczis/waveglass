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
/** The same with noise, a symbol of `baud` `db` over it. */
const noisy = (iq, db, seed = 5, baud = BAUD) => {
  const g = gauss(seed);
  const power = iq.reduce((a, v) => a + v * v, 0) / (iq.length / 2);
  const sd = Math.sqrt((power * RATE) / baud / 10 ** (db / 10) / 2);
  return iq.map((v) => v + sd * g());
};
const made = {};
/** Two seconds of a mode at 4800 Bd, by the sender of the tests. */
const air = (row, more = {}) => {
  const key = JSON.stringify([row, more]);
  made[key] = made[key] || sent({ row, table: kinds.get(row).table, rate: RATE, seconds: 2, noise: 0, ...more });
  return made[key];
};
/** What the receiver of a mode makes of it, in blocks of a millisecond: its points, when it first said locked, how often (`late`: in the second half), with which errors, the least error without it, and its last word. */
function heard(row, iq, parameters = {}, rx = Dsp.receiver(x, how(row, parameters), RATE, 0)) {
  const [points, errors] = [[], []];
  let [first, held, late, free, since, longest] = [null, 0, 0, 9, 0, 0];
  for (let i = 0; i < iq.length; i += 800) {
    points.push(...rx.process(iq.subarray(i, i + 800)));
    const s = rx.status();
    if (!s.locked) since = i + 800;
    longest = Math.max(longest, i + 800 - since);
    if (s.locked) { held += 1; errors.push(s.evm); first = first ?? points.length / 2; if (i >= iq.length / 2) late += 1; } else if (points.length) free = Math.min(free, s.evm);
  }
  return { points, first, held: held / (iq.length / 800), late: late / (iq.length / 1600), errors, free, since: since / 2 / RATE, longest: longest / 2 / RATE, ...rx.status() };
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
test('the lab decides as a search over the whole table does, in every mode, at every turn and slip, and an edge is said to be one', () => {
  for (const m of symbolic) {
    const mode = keyed(m);
    // the places of a mode of steps are taken as angles alone, as the lab takes them
    const places = m.table.map(([i, q]) => { const r = mode.steps ? Math.hypot(i, q) : 1000; return [i / r, q / r]; });
    const bits = Math.log2(places.length);
    const lab = labs.sequence.of(mode);
    let edges = 0;
    for (let phase = -180; phase <= 180; phase += 7.5) for (const slip of [-100, -45, -5, -1, 0, 1, 5, 22.5, 90]) {
      const { rows, num } = lab.run({ phase, slip });
      let [wrong, edge] = [0, 0];
      for (const r of rows) {
        let [best, least, ties] = [0, Infinity, 0];
        places.forEach(([i, q], l) => {
          const d = Math.sqrt((r.point[0] - i) ** 2 + (r.point[1] - q) ** 2);
          if (d < least - 1e-9) [best, least, ties] = [l, d, 1]; else if (d < least + 1e-9) ties += 1;
        });
        assert.equal(r.read, best, `${m.id}, ${phase}°, ${slip}°`);
        assert.equal(r.edge, ties > 1);
        for (let b = 0; b < bits; b++) wrong += ((r.label ^ best) >> b) & 1;
        edge += ties > 1 ? 1 : 0;
      }
      assert.deepEqual([num.wrong, num.edge], [wrong, edge], `${m.id}, ${phase}°, ${slip}°`);
      edges += edge;
    }
    assert.ok(edges > 0 || ['psk-8', 'psk-8-3pi8', 'apsk-32'].includes(m.id), `${m.id}: an edge was met`);
  }
  const at = (id, phase, slip) => labs.sequence.of(keyed(symbolic.find((m) => m.id === id))).run({ phase, slip });
  assert.equal(at('qam-64', 0, 5).num.wrong, 201, 'it was 203 while a farther place could win');
  const half = at('qpsk', 45, 0);
  assert.deepEqual([half.num.edge, half.out.edge], [64, '64 / 64']);
  assert.ok(half.num.wrong > 0 && half.num.wrong < 64, 'an edge is not an error in itself');
  // each turn onto the places solves the first task, and a half turn of a table of four as well as a quarter
  const [turns] = labs.sequence.of(keyed(symbolic.find((m) => m.id === 'qpsk'))).tasks;
  for (const [phase, yes] of [[90, true], [-90, true], [180, true], [-180, true], [0, false], [45, false]]) assert.equal(turns.done(at('qpsk', phase, 0).num, { phase: String(phase), slip: '0' }), yes, `${phase}`);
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
  // a new width begins the receiver again: the wide loop holds 250 Hz, the narrow one does not find it before the dial is moved
  says(STAGE, 'QPSK was caught 250 Hz off with 50 ‰. With the loop then set to 10 ‰ it was not found again in two seconds');
  const off = noisy(turned(air('qpsk', { seconds: 4 }), 0, 250), 30);
  const [begins, goes] = [off.subarray(0, 4 * RATE), off.subarray(4 * RATE)];
  const wide = heard('qpsk', begins, { 'carrier-loop': 50 });
  assert.ok(wide.locked);
  near(wide.carrier, 250, 3, 'what the page shows');
  const narrow = (dial) => heard('qpsk', goes, {}, Dsp.receiver(x, how('qpsk', { 'carrier-loop': 10 }), RATE, dial));
  assert.equal(narrow(0).held, 0);
  assert.ok(narrow(Math.round(wide.carrier)).late === 1);
  // the memory ends at a quarter of a turn
  says(STAGE, 'a quarter of a turn for each symbol, which is 1200 Hz at 4800 Bd');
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
  says(STAGE, 'BPSK, QPSK, 8-PSK and the modes of steps without a turn say locked, with an error of zero, and 32-QAM does with one of 5 %. 16-QAM and 64-QAM have no place at the mean level');
  const alone = Object.fromEntries(symbolic.map((m) => [m.id, heard(m.id, Float32Array.from({ length: 2 * RATE }, (_, i) => (i % 2 ? 0 : 0.2)))]));
  assert.deepEqual(Object.keys(alone).filter((id) => alone[id].locked).sort(), ['bpsk', 'd8psk', 'dbpsk', 'dqpsk', 'psk-8', 'qam-32', 'qam-4', 'qpsk']);
  for (const [id, r] of Object.entries(alone)) if (r.locked) near(r.evm, id === 'qam-32' ? 0.05 : 0, 0.002, id); else assert.equal(r.held, 0, id);
  const other = heard('bpsk', noisy(air('bpsk'), 30), { 'symbol-rate': 9600 });
  assert.ok(other.held > 0.3 && Math.min(...other.errors) > 0.25, `${other.held} ${Math.min(...other.errors)}`);
  for (const [sentAs, readAs, yes] of [['bpsk', 'qpsk', true], ['bpsk', 'psk-8', true], ['qpsk', 'psk-8', true], ['qpsk', 'bpsk', false], ['psk-8', 'qpsk', false], ['psk-8', 'bpsk', false]]) {
    assert.equal(heard(readAs, noisy(air(sentAs), 25)).locked, yes, `${sentAs} read as ${readAs}`);
  }
});
/** By how many degrees, of the 90 after which a table of rings looks the same, points stand beside its places. */
const besideBy = (row, points) => {
  const places = kinds.get(row).table.map((p) => p.map((v) => v / 1000));
  let best = [Infinity, 0];
  for (let deg = -45; deg < 45; deg += 0.5) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    let e = 0;
    for (let i = points.length - 600; i < points.length; i += 2) e += Math.min(...places.map(([a, b]) => (points[i] * c - points[i + 1] * s - a) ** 2 + (points[i] * s + points[i + 1] * c - b) ** 2));
    if (e < best[0]) best = [e, deg];
  }
  return Math.abs(best[1]);
};
test('32-APSK comes to rest beside its places now and then, and a wider loop does not', () => {
  says(STAGE, 'it settled about 22 degrees beside a right phase three times');
  const station = Dsp.sender(x, RATE, 0, -20, { row: 'apsk-32', symbolRate: 12500, rolloff: 0.35 });
  const clear = station.make(32 * 6000);
  station.free();
  const beside = (loop) => Array.from({ length: 12 }, (_, i) => heard('apsk-32', turned(clear, 7.5 * i), { 'symbol-rate': 12500, 'carrier-loop': loop }))
    .map((r) => {
      assert.ok(r.locked && r.evm < 0.09, `${r.evm}`);
      const by = besideBy('apsk-32', r.points);
      near(by, r.evm > 0.07 ? 22 : 0, 1.5, 'degrees');
      return by > 5;
    }).filter(Boolean).length;
  assert.deepEqual([beside(10), beside(25)], [3, 0]);
});
/** The mean squared error under which the receiver says locked, as its source has it (algoglyph's modem/sync.rs, `unheld`), from the table of the profile, whose places all lie at 1: written here apart from the lab. */
const limitOf = (row) => {
  const places = kinds.get(row).table.map(([i, q]) => [i / Math.hypot(i, q), q / Math.hypot(i, q)]);
  let sum = 0;
  for (const [i, q] of places) for (let k = 0; k < 64; k++) {
    const [c, s] = [Math.cos((2 * Math.PI * (k + 0.5)) / 64), Math.sin((2 * Math.PI * (k + 0.5)) / 64)];
    sum += Math.min(...places.map(([a, b]) => (i * c - q * s - a) ** 2 + (i * s + q * c - b) ** 2));
  }
  return Math.min(sum / (64 * places.length) / 2, 0.35 / Math.max(places.length - 1, 2));
};
test('locked is said under the limit the papers give, by the receiver itself, and comes and goes at that strength', () => {
  says(PAPER, 'In runs of four seconds BPSK stayed locked at 9 dB and was hardly ever locked at 6, QPSK stayed so at 11 and never was at 8, and 8-PSK stayed so at 17 and never was at 15');
  for (const [row, no, between, yes, limit, least, first, one] of [['bpsk', 6, 7, 9, 0.42, 174, 450, 2800], ['qpsk', 8, 10, 11, 0.32, 230, 510, 660], ['psk-8', 15, 16, 17, 0.16, 367, 690, 1600]]) {
    const at = (db) => heard(row, noisy(air(row, { seconds: 4 }), db));
    const [never, comes, stays] = [no, between, yes].map(at);
    assert.ok(never.held < 0.005 && comes.late > 0.2 && comes.late < 0.9 && stays.late === 1, `${row}: ${never.held} ${comes.late} ${stays.late}`);
    // where the receiver changes its mind: under the limit it always says locked, over it never
    const held = limitOf(row);
    const [under, over] = [Math.max(...comes.errors), comes.free];
    assert.ok(under <= Math.sqrt(held) * 1.0005 && over >= Math.sqrt(held) * 0.9995, `${row}: ${under} ${Math.sqrt(held)} ${over}`);
    near(under, over, 0.002, `${row}: the limit as the receiver shows it`);
    near(labs.turning.held(kinds.get(row).table.length), held, 1e-9, `${row}: the lab has the receiver's`);
    near(Math.sqrt(held), limit, 0.005, `${row}: the limit`);
    assert.equal(Math.ceil(Math.log(held) / Math.log(0.99)), least, `${row}: the least`);
    says(STAGE, `${least} for ${{ bpsk: 'BPSK', qpsk: 'QPSK', 'psk-8': '8-PSK' }[row]}`);
    near(heard(row, noisy(air(row), 30)).first, first, 25, `${row}: the first lock`);
    const db = -10 * Math.log10(held);
    says(PAPER, `${db.toFixed(1)} dB`);
    says(STAGE, `| ${db.toFixed(1)} dB | 1 in ${one} |`);
    near(1 / labs.sector.wrong(kinds.get(row).table.length, db, 0), one, 0.03 * one, `${row}: wrong at the limit`);
  }
  says(PAPER, 'In a run of four seconds it said locked a little less than half of the time');
  near(heard('psk-8', noisy(air('psk-8', { seconds: 4 }), 16)).held, 0.43, 0.06, '8-PSK at its limit');
  says(STAGE, 'in a run of four seconds for a hundredth of the time');
  near(heard('qpsk', noisy(air('qpsk', { seconds: 4 }), 9)).held, 0.01, 0.007, 'QPSK at 9 dB');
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
  says(STAGE, 'In runs with QPSK at 4800 Bd and 25 dB, a signal 7 Bd off, which is 0.15 %, was held for good after less than three seconds, one 9 Bd off after about five, and one 12 Bd off after about ten');
  for (const [by, seconds, most, least] of [[7, 4, 3, 2], [9, 7, 5.8, 4], [12, 13, 11.5, 8]]) {
    for (const symbolRate of [BAUD - by, BAUD + by]) {
      const got = heard('qpsk', noisy(sent({ row: 'qpsk', table: kinds.get('qpsk').table, rate: RATE, seconds, noise: 0, symbolRate }), 25));
      assert.ok(got.locked && got.since < most && got.since > least, `${symbolRate} Bd: held from ${got.since} s`);
      near(got.rate, symbolRate, 1, 'and the rate it reports');
    }
  }
  says(STAGE, 'A signal 1 % off was not found in four seconds with any mode at 4800 Bd. BPSK and DBPSK say locked there too, but never for a tenth of a second');
  for (const { id } of symbolic) {
    for (const symbolRate of [BAUD * 0.99, BAUD * 1.01]) {
      const got = heard(id, noisy(air(id, { symbolRate, seconds: 4 }), 25));
      assert.ok(['bpsk', 'dbpsk'].includes(id) ? got.longest > 0 && got.longest < 0.1 : got.held === 0, `${id} at ${symbolRate} Bd: ${got.held} of the time, ${got.longest} s at most`);
    }
  }
  says(STAGE, 'with 37,500 Bd set, QPSK at 37,875 Bd, 25 dB and a roll-off of 50 % was held for good after about 14 seconds');
  const fast = heard('qpsk', noisy(sent({ row: 'qpsk', table: kinds.get('qpsk').table, rate: RATE, seconds: 16, noise: 0, symbolRate: 37875, rolloff: 0.5 }), 25, 5, 37875), { 'symbol-rate': 37500, rolloff: 50 });
  assert.ok(fast.locked && fast.longest > 1, `37875 Bd: held from ${fast.since} s`);
  near(fast.since, 14.4, 0.4, 'when it is held');
  says(STAGE, '64-QAM at 30 dB was not found in four seconds with 7 Bd either');
  for (const symbolRate of [4793, 4807]) assert.equal(heard('qam-64', noisy(air('qam-64', { symbolRate, seconds: 4 }), 30)).held, 0);
  // the page's words for every mode, and the panel's, promise no more than that
  const [help, ...others] = new Set(JSON.parse(read('native/profile/live.json')).filter((b) => b.table).map((b) => b.parameters['symbol-rate'].help));
  assert.deepEqual([others, /as exactly as you know it: one per cent off it may not be found\.$/.test(help)], [[], true]);
  for (const f of ['src/panels/constellation.js', 'native/receiver.rs']) assert.match(String(read(f)), /as exactly as you know it: one per cent off it may not be found\./, f);
  // at another rate the samples do not fall evenly, and the margin is not the same on both sides
  says(STAGE, 'with 2442 Bd set, QPSK 0.05 % slower at 27 dB was not yet held in the second half of a run of six seconds');
  const told = (symbolRate) => heard('qpsk', noisy(air('qpsk', { symbolRate, seconds: 6 }), 27, 5, 2442), { 'symbol-rate': 2442 }).late;
  assert.ok(told(2442) === 1 && told(2442 * 1.0005) === 1 && told(2442 * 0.9995) < 0.5);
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
  assert.ok(faded.held < 0.1 && Math.abs(faded.carrier - 100) < 5, `${faded.held} ${faded.carrier}`);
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

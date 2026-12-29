// The air of the browser step about interference (test/supply.cjs), drawn by the page's own simulator (src/demo.js) and
// judged by the page's own rule at each of the step's tunings, without a browser. A step that waits for a sentence the
// rule never says fails here, in a second. Run: node test/supply.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import supply from './supply.cjs';
import '../src/floor.js';
import '../src/even-row.js';
import '../src/interference.js';
import '../src/steady.js';
import '../src/stations.js';
import '../src/band-list.js';
import '../src/band-tree.js';

globalThis.window = globalThis;
await import('../src/demo.js');
const { synthSpectrum, findPeaks, rng, DEFAULTS } = globalThis.WaveglassDemo;
const { create, plan } = globalThis.WaveglassInterference;
const { READINGS, bareBins } = globalThis.WaveglassEvenRow;
const BANDS = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8')).bands;
const bands = plan(BANDS);
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); } };

const NFM = { step: 12500, occupied: 12500 };
const WFM = { step: 100000, occupied: 220000 };
const LOOKING = { step: 100000, occupied: 100000 };
/** What the page says after each look at a tuning; `pause(n)` is the seconds to the next one. */
function watch(freq, rate, view, { seed = 7, looks = 300, pause = () => 0.1 } = {}) {
  const r = rng(seed); const lines = create(); let t = 0;
  const air = globalThis.WaveglassStations.create({ now: () => t * 1000 });
  const params = { ...DEFAULTS, freq, rate };
  return Array.from({ length: looks }, (_, n) => {
    t += pause(n);
    const db = synthSpectrum(supply.stations, params, 1024, r, t);
    const frame = { freq, rate, fft: params.fft, bins: db.length, simulated: true, db, ...findPeaks(db, freq, rate) };
    const signals = air.signals(frame, view);
    lines.read(frame, { ...view, bands, named: () => false });
    return { t, rows: lines.rows().map((x) => [x.at.length, (x.spacing / 1e3).toFixed(1), x.coarse]), on: lines.split(signals).air.map((s) => s.hz), folded: lines.split(signals).lines.length, marks: lines.marks(), count: lines.count(), looks: lines.looks() };
  });
}

// f, sr and m as the step opens them; the lines it waits for, and who else is on the air
const CASES = [
  ['145.100 at 2 MS/s', 145.1e6, 2e6, NFM, false, [145.7e6]], ['145.100 at 4 MS/s, too coarse', 145.1e6, 4e6, NFM, true, null],
  ['434.100 at 2 MS/s, a band of devices', 434.1e6, 2e6, LOOKING, false, []], ['942.600 at 2 MS/s', 942.6e6, 2e6, LOOKING, false, []],
  ['98.100 at 2 MS/s, stations', 98.1e6, 2e6, WFM, false, []], ['98.100 at 8 MS/s, the span the page opens with', 98.1e6, 8e6, WFM, false, []],
  ['446.100 at 2 MS/s', 446.1e6, 2e6, NFM, false, []],
];
for (const [name, freq, rate, view, coarse, others] of CASES) {
  check(`${name}: the eight lines are one row from the first judgement on`, () => {
    for (let seed = 1; seed <= 10; seed++) {
      const said = watch(freq, rate, view, { seed });
      assert.ok(said.slice(0, READINGS - 1).every((s) => !s.rows.length), 'nothing before it has looked long enough');
      const odd = said.findIndex((s, n) => n >= READINGS - 1 && JSON.stringify(s.rows) !== JSON.stringify([[8, '140.6', coarse]]));
      assert.equal(odd, -1, `seed ${seed}, look ${odd + 1}: ${JSON.stringify(said[odd]?.rows)}`);
      assert.equal(said.at(-1).count, coarse ? 0 : 8, 'the notice of a step with nowhere to go names them all');
      if (others) assert.deepEqual(said.at(-1).on, others, 'who else is on the air');
    }
  });
}
for (const [mhz, rate, view, id] of [[98.1, 2e6, WFM, 'fm-broadcast'], [98.1, 8e6, WFM, 'fm-broadcast'], [145.1, 2e6, NFM, '2-m-amateur']]) {
  check(`${mhz} at ${rate / 1e6} MS/s: the band and its branch count the eight lines of the note, whatever the list folds`, () => {
    const { folded, marks, count } = watch(mhz * 1e6, rate, view).at(-1);
    const band = BANDS.find((b) => b.id === id);
    if (view === WFM) assert.ok(folded < 8, `the list folds them into ${folded}`);
    const seen = { freq: mhz * 1e6, rate };
    assert.deepEqual([count, globalThis.WaveglassBandList.heard(band, marks, seen), globalThis.WaveglassBandTree.heard([band, band], marks, seen)], [8, 8, 8]);
    assert.equal(globalThis.WaveglassBandList.heard({ ...band, parts: [{ from: mhz, to: mhz + 0.3 }], plan: [] }, marks, seen), 2, 'a band that ends among them counts its own');
  });
}
check('it counts looks and no seconds: a computer that gives two uneven looks a second has its answer within half a minute', () => {
  const u = rng(3).u;
  for (const [, freq, rate, view, coarse] of CASES) {
    const said = watch(freq, rate, view, { looks: 60, pause: () => 0.05 + 0.9 * u() });
    const first = said.findIndex((s) => s.rows.length);
    assert.equal(first, READINGS - 1);
    assert.ok(said[first].t < 30, `${said[first].t} s`);
    assert.equal(said.at(-1).looks, 60);
    assert.deepEqual(said[first].rows, [[8, '140.6', coarse]]);
  }
});
check('a carrier nobody modulates fills no more bins than a bare line may, wherever between two it stands', () => {
  for (const fft of [1024, 2048, 4096, 8192, 16384]) for (const rate of [2e6, 8e6, 20e6]) for (let k = 0; k < 10; k++) {
    const p = { ...DEFAULTS, freq: 100e6, rate, fft };
    const at = 100e6 + (rate / 1024) * (100 + k / 10);
    const quiet = { u: () => 0.5, g: () => 0 };
    const db = synthSpectrum([{ kind: 'nfm', mhz: at / 1e6, dbfs: -20, tone_hz: 0 }], p, 1024, quiet);
    const top = Math.max(...db.slice(600, 640));
    const wide = db.slice(600, 640).filter((v) => v >= top - 20).length;
    assert.ok(wide >= 1 && wide <= bareBins({ bins: 1024, fft }), `fft ${fft}, ${rate} Hz, ${k}: ${wide} bins`);
  }
});
process.exit(failed ? 1 : 0);

// src/interference.js: which lines look like interference, off spectra drawn here: 1024 bins of noise as the
// server's display has it (the most of 16 transform bins, 8 averages), and lines, voices and data on it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/floor.js';
import '../src/even-row.js';
import '../src/interference.js';
import '../src/steady.js';
import '../src/stations.js';
import '../src/activity.js';
import '../src/pan.js';
import '../src/scanner.js';
import '../src/band-list.js';

const { create, plan, rasters, why } = globalThis.WaveglassInterference;
const { READINGS } = globalThis.WaveglassEvenRow;
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); } };

const BINS = 1024;
const FLOOR = -60;
const NFM = { bands: [], step: 12500, occupied: 12000, named: () => false };
const WFM = { bands: [], step: 100000, occupied: 220000, named: () => false };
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

check('eight lines read off a display are one row 96 kHz apart, each within the tolerance and one of them near it', () => {
  const lines = watch(() => [...OWNERS.map((hz, k) => [hz, k ? 10 : 22]), [152e6, 21]]);
  assert.equal(lines.rows().length, 1);
  const note = lines.at(OWNERS[3]);
  assert.deepEqual([note.lines, note.coarse], [8, false]);
  assert.ok(Math.abs(note.spacing - 95900) < 300);
  assert.equal(lines.at(152e6), null, 'the lone carrier beside them is not one of them');
  assert.equal(lines.at(150.24e6), null, 'and between two lines there is none');
  const signals = [...OWNERS, 152e6].map((at) => ({ at }));
  assert.deepEqual(lines.split(signals), { air: [{ at: 152e6 }], lines: signals.slice(0, 8) }, 'one counts, eight are named apart');
});
check('it says how many lines it found and in how many looks; what it cannot tell is not among them', () => {
  const nobody = watch(() => row(150.1e6, 96e3, 8), { looks: READINGS - 1 });
  assert.deepEqual([nobody.count(), nobody.looks()], [0, READINGS - 1]);
  // of stations 200 kHz wide the list has one signal for several lines, and the count is of the lines
  const lines = watch(() => row(97.6068359e6, 140625, 8), { freq: 98.1e6, rate: 2e6, view: WFM });
  assert.deepEqual([lines.count(), lines.looks()], [8, 80]);
  assert.deepEqual(lines.marks(), lines.rows()[0].at.map((hz) => ({ hz })));
  assert.deepEqual([lines.among([{ at: 98.05e6 }, { at: lines.marks()[2].hz }]), lines.among([{ at: 98.05e6 }]), lines.among([])], [8, 0, 0], 'a list narrowed to other signals says nothing of them');
  const coarse = watch(() => row(144.6068359e6, 140625, 8), { freq: 145.1e6, rate: 4e6, view: { ...NFM, occupied: 12500 } });
  assert.deepEqual([coarse.rows()[0].coarse, coarse.count()], [true, 0]);
  assert.deepEqual(coarse.marks(), []);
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
  assert.equal(lines.at(149.1e6 + 330e3).coarse, true);
  assert.equal(lines.split([{ at: 149.1e6 }]).air.length, 1, 'what it cannot tell still counts');
});
check('a line at the edge of the span, and one that ends, break nothing', () => {
  const lines = watch(() => [[149.8e6 + 100, 20], [149.8e6 + 100, 20], [152.2e6 - 100, 20]]);
  assert.deepEqual(lines.rows(), []);
  const ended = watch((t) => (t < 3 ? [[150.4e6, 30]] : []), { looks: 120 });
  assert.deepEqual(ended.rows(), []);
});
// ---- the owner's CB, 2026-12-27: 42 lines 47.63 kHz apart, 9 to 12.5 dB up, over the whole of 2 MHz ----------------
const { bands } = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8'));
const CB = bands.find((b) => b.id === 'cb-radio');
const COMB = Array.from({ length: 42 }, (_, k) => 26e6 + k * (1953000 / 41));
/** What a page knows after `looks` at that air, as a radio shows it: 4096 bins of a Blackman-Harris window, averaged,
 *  the most of each four, and the sixteen strongest peaks. `voices`: [Hz, dB over the noise, from which look]. */
function cb({ seed = 1, looks = 100, comb = COMB, voices = [] } = {}) {
  const [freq, rate, N, AVG] = [26.98e6, 2e6, 4096, 24];
  const [lo, noise, u] = [freq - rate / 2, 1e-6, random(seed * 7919)];
  const gauss = () => Math.sqrt(-2 * Math.log(u() + 1e-10)) * Math.cos(2 * Math.PI * u());
  const sinc = (x) => (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  const lobe = (x) => sinc(x) + [0.48829, 0.14128, 0.01168].reduce((sum, c, k) => sum + (c / 0.71750) * (sinc(x - k - 1) + sinc(x + k + 1)), 0);
  const lines = [...comb.map((hz) => [((hz - lo) * N) / rate, 11 + (u() * 2 - 1) * 1.5]), [N / 2, 45]].map(([at, up]) => [at, Math.sqrt(noise) * 10 ** ((up + 1.2) / 20)]);
  let t = 0;
  const now = () => t;
  const page = { lines: create(), air: globalThis.WaveglassStations.create({ now }), act: globalThis.WaveglassActivity.create({ now }), signals: [] };
  for (let n = 0; n < looks; n++) {
    t += 100;
    const p = Array.from({ length: N }, () => { let s = 0; for (let i = 0; i < AVG; i++) s -= Math.log(u() + 1e-10); return (noise * s) / AVG; });
    for (const [at, a] of lines) for (let k = Math.max(0, Math.round(at) - 5); k <= Math.min(N - 1, Math.round(at) + 5); k++) {
      const w = a * lobe(k - at);
      p[k] += w * w + 2 * w * gauss() * Math.sqrt(noise / 2 / AVG);
    }
    for (const [hz, up, from = 0] of voices) if (n >= from) for (let k = Math.round(((hz - 3500 - lo) * N) / rate); k <= ((hz + 3500 - lo) * N) / rate; k++) {
      p[k] += noise * 10 ** (up / 10) * (0.3 + 1.4 * u()) * Math.exp(-((lo + (k * rate) / N - hz) ** 2) / 1500 ** 2); // most of a voice is near its middle
    }
    const db = Array.from({ length: BINS }, (_, b) => 10 * Math.log10(Math.max(...p.slice(4 * b, 4 * b + 4))));
    const floor = [...db].sort((a, b) => a - b)[BINS / 2];
    const top = [];
    for (const i of db.map((_, k) => k).filter((k) => db[k] >= floor + 6 && Math.abs(k - BINS / 2) > 1 && db[k] >= (db[k - 1] ?? -1e9) && db[k] >= (db[k + 1] ?? -1e9)).sort((a, b) => db[b] - db[a])) {
      if (top.length < 16 && top.every((j) => Math.abs(i - j) >= 8)) top.push(i);
    }
    const frame = { freq, rate, fft: N, bins: BINS, floor, simulated: false, db, peaks: top.map((i) => ({ hz: lo + ((i + 0.5) * rate) / BINS, db: db[i] })) };
    page.signals = page.air.signals(frame, { step: CB.step, occupied: CB.width });
    page.lines.read(frame, { bands: plan(bands), step: CB.step, occupied: CB.width, named: () => false });
    page.act.read(frame, CB, page.signals);
  }
  const on = page.act.channels().filter((c) => c.open);
  /** Where a scan goes first, and whom a band's count takes for a transmitter. */
  const scan = (channels, signals) => {
    const s = globalThis.WaveglassScanner.create({ now });
    s.start(CB);
    const move = s.step({ channels, signals, dial: 0, freq, rate, settled: true });
    return move && move.listen;
  };
  return { ...page, on, scan, heard: (signals) => globalThis.WaveglassBandList.heard(CB, signals, { freq, rate }), left: page.lines.split(on).air };
}
for (const seed of [1, 2, 3]) {
  check(`a CB band full of lines, seed ${seed}: one row of 42, and no channel, signal, count or scan takes a line for a transmitter`, () => {
    const { lines, signals, act, on, left, scan, heard } = cb({ seed });
    assert.deepEqual(lines.rows().map((r) => [r.at.length, r.coarse]), [[42, false]]);
    assert.ok(Math.abs(lines.rows()[0].spacing - 47634) < 100);
    assert.ok(on.filter((c) => c.planned).length >= 15 && signals.length >= 12 && heard(signals) > 0, 'the lines do open channels');
    assert.notEqual(scan(act.channels(), signals), null, 'and a scan that did not ask would stop at one');
    assert.deepEqual(left.map((c) => c.name || c.hz), []);
    assert.deepEqual(lines.split(act.log()).air, []);
    assert.equal(heard(lines.split(signals).air), 0);
    assert.equal(scan(lines.split(act.channels()).air, lines.split(signals).air), null);
  });
}
check('real stations beside the comb stay heard, also on a channel that a line stands in, and a scan goes to them', () => {
  // between two lines, on two channels, and 3 kHz beside a line inside the same channel
  const [beside, line] = [[26.975e6, 27.165e6], COMB.find((hz) => hz > 27.23e6 && hz < 27.3e6)];
  const shared = CB.plan.map((c) => Math.round(c.mhz * 1e6)).sort((a, b) => Math.abs(a - line) - Math.abs(b - line))[0];
  assert.ok(Math.abs(shared - line) < CB.width / 2);
  for (const from of [0, 60]) { // there from the start, and coming on beside lines already known
    const { lines, left, signals, act, scan } = cb({ voices: [...beside, shared].map((hz) => [hz, 25, from]) });
    assert.ok(lines.rows()[0].at.length >= 40);
    // a voice hides the line two bins beside it, so a channel next to it that this line had opened is no longer told
    // from one with somebody on it: the empty place of a row is never marked, or a station there would be hidden
    const next = (hz) => from > 0 && Math.abs(hz - shared) === CB.step;
    assert.deepEqual(left.filter((c) => c.planned && !next(c.hz)).map((c) => c.hz), [...beside, shared], `from look ${from}`);
    assert.equal(lines.split(signals).air.length, 3);
    assert.equal(scan(lines.split(act.channels()).air, lines.split(signals).air), beside[0]);
  }
});
check('without the comb the same band is as it was: voices only', () => {
  const { lines, left, on } = cb({ comb: [], voices: [[27.065e6, 20], [27.185e6, 12]] });
  assert.deepEqual([lines.rows(), left.length], [[], on.length]);
  assert.deepEqual(left.map((c) => c.hz), [27.065e6, 27.185e6]);
});
check('the evidence on the dial\'s card is short enough to be read whole, in both languages', () => {
  // four lines of at least 24 letters on the narrowest card: test/e2e.cjs measures them in a browser
  const of = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const said = [...of('../src/app.js').match(/function lineBrief[\s\S]*?\n {2}\}/)[0].matchAll(/say\('([^']+)'/g)].map((m) => m[1]);
  assert.equal(said.length, 2);
  const czech = JSON.parse(of('../i18n/cs.json')).messages;
  for (const text of said.flatMap((t) => [t, czech[t]])) {
    const full = text.replace('{1}', '42').replace('{2}', '1,250.5');
    assert.ok(full.length <= 4 * 24, `${full.length} letters: ${full}`);
  }
  // with the name's line they fill the card's row and no more
  const css = of('../styles/app.css');
  const [, height, rows] = css.match(/min-height: ([\d.]+)rem; font-size: \.75rem; line-height: \.9375rem; -webkit-line-clamp: (\d)/);
  assert.equal(Number(height), rows * 0.9375);
  assert.equal(Number(height) + 1.5, Number(css.match(/grid-template-rows: ([\d.]+)rem 2\.5rem/)[1]));
});
const cases = JSON.parse(readFileSync(new URL('interference-cases.json', import.meta.url), 'utf8'));
for (const c of cases.airs) {
  check(`as the server: ${c.what}`, () => {
    const lines = create();
    const place = { freq: c.freq, rate: c.rate, fft: c.fft, bins: 1024, floor: -60, floors: c.floors };
    const under = globalThis.WaveglassFloor.bins(place);
    for (let t = 1; t <= c.looks; t++) {
      const db = [...under];
      const there = c.lines.filter(([, , , gap]) => !gap || t % gap);
      for (const [bin, up, half] of there) db.fill(under[bin] + up, Math.max(0, bin - half), bin + half + 1);
      const peaks = there.map(([bin, up]) => ({ hz: c.freq - c.rate / 2 + ((bin + 0.5) * c.rate) / 1024, db: under[bin] + up }));
      lines.read({ ...place, db, peaks }, { bands: plan(c.bands || []), step: c.step, occupied: c.occupied, named: (hz) => c.named.some((n) => Math.abs(n - hz) < 5000) });
    }
    assert.equal(lines.judged(), !!c.rows);
    const rows = lines.rows();
    assert.deepEqual(rows.map((r) => [r.spacing, r.coarse, r.at.length]), (c.rows || []).map((r) => [r.spacing, r.coarse, r.lines]));
    for (const [i, r] of (c.rows || []).entries()) if (r.why) assert.equal(why(rows[i]), r.why);
  });
}
for (const c of cases.rasters) check(`as the server, the rasters of a view: ${c.what}`, () => assert.deepEqual(rasters(plan(c.bands), c, c.step), c.rasters));
process.exit(failed ? 1 : 0);

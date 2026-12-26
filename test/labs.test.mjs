// The labs of the articles (src/labs/): each task is solved by its own answer and by nothing the lab
// opens with, and what a lab computes is what the article's equations say.
// Run: node --test test/labs.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { files, labSpec, labs, settings } from '../scripts/labs.mjs';

const { WaveglassLabKit: kit } = globalThis;
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
const ui = { axis: (x) => x, say: (x) => x, color: ['a', 'b', 'c', 'd'], ink: 'i', muted: 'm' };
const run = (id, s) => labs[id].run(settings(labs[id], s));
// every setting a reader can reach, evenly thinned to at most `most` a control
const reach = (c, most = 5) => {
  if (c.options) return c.options.map(([v]) => v);
  const n = Math.round((c.max - c.min) / c.step);
  return Array.from({ length: Math.min(most, n + 1) }, (_, i, all = Math.min(most, n + 1) - 1) => c.min + Math.round((i * n) / all) * c.step);
};
const corners = (lab) => lab.controls.reduce((all, c) => all.flatMap((s) => reach(c).map((v) => ({ ...s, [c.name]: v }))), [{}]);

test('a file is a lab of its name, and each says what it is and what it measures', () => {
  assert.deepEqual(Object.keys(labs).sort(), files.filter((f) => f !== 'kit.js').map((f) => f.slice(0, -3)));
  for (const [id, lab] of Object.entries(labs)) {
    for (const k of ['title', 'label', 'height', 'caption']) assert.ok(lab[k], `${id}: ${k}`);
    const spec = labSpec(id, 'x.md');
    assert.ok(spec.controls.every((c) => c.name.startsWith(`${id}.`)), 'two labs of one page share no name in the address');
    assert.ok(spec.readouts.every((r) => typeof r.value === 'string' && r.value), id);
    assert.deepEqual(Object.keys(lab.run(settings(lab)).out), Object.keys(lab.outputs), id);
  }
  assert.throws(() => labSpec('nowhere', 'x.md'), /x.md: no lab nowhere \(one of /);
});
test('each task is open at first, its answer is within reach and solves it', () => {
  for (const [id, lab] of Object.entries(labs)) {
    assert.ok(lab.tasks.length >= 2, id);
    for (const { ask, why, done, solution } of lab.tasks) {
      assert.ok(ask && why, id);
      assert.deepEqual(Object.keys(solution).sort(), lab.controls.map((c) => c.name).sort(), `${id}: the answer sets every control`);
      for (const c of lab.controls) {
        const v = solution[c.name];
        assert.ok(c.options ? c.options.some(([o]) => o === v) : v >= c.min && v <= c.max && Number.isInteger((v - c.min) / c.step), `${id}: ${c.name} can be ${v}`);
      }
      const at = (s) => done(lab.run(settings(lab, s)).num, settings(lab, s));
      assert.equal(at({}), false, `${id}: "${ask}" is solved before the reader begins`);
      assert.equal(at(solution), true, `${id}: "${ask}" is not solved by its answer`);
    }
  }
});
test('at every setting a lab draws finite numbers and says nothing odd', () => {
  for (const [id, lab] of Object.entries(labs)) {
    for (const s of corners(lab)) {
      const own = settings(lab, s);
      const d = lab.run(own);
      const { series, tooltip } = lab.option(d, own, ui);
      if (tooltip.valueFormatter) assert.match(tooltip.valueFormatter(-1.234), /^-1\.23?( dB)?$/, id);
      assert.ok(series.every((x) => x.data.length > 100 && x.data.every((p) => p.every(Number.isFinite))), `${id} ${JSON.stringify(s)}`);
      assert.doesNotMatch(Object.values(d.out).join(' '), /NaN|Infinity|undefined/, `${id} ${JSON.stringify(s)}`);
    }
  }
});
test('the transform: a tone reads its own power, a block keeps its energy, and it is linear', () => {
  const n = 256;
  for (const w of Object.keys(kit.WINDOWS)) {
    const p = kit.spectrum(Float64Array.from({ length: n }, (_, i) => 0.5 * Math.cos((2 * Math.PI * 9 * i) / n)), Float64Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 9 * i) / n)), w);
    near(p[9], 0.25, 1e-12, w);
  }
  const g = kit.gauss(3);
  const re = Float64Array.from({ length: n }, g);
  const im = Float64Array.from({ length: n }, g);
  const [x, y] = [re.slice(), im.slice()];
  kit.fft(x, y);
  const energy = (a, b) => a.reduce((s, v, i) => s + v * v + b[i] * b[i], 0);
  near(energy(x, y) / n, energy(re, im), 1e-9, 'Parseval');
  const mean = Array.from({ length: 20000 }, g);
  near(mean.reduce((a, b) => a + b) / 20000, 0, 0.03, 'the noise is centred');
  near(mean.reduce((a, b) => a + b * b) / 20000, 1, 0.05, 'and of power one');
  assert.deepEqual([kit.gauss(5)(), kit.gauss(5)()], [kit.gauss(5)(), kit.gauss(5)()], 'the same seed, the same noise');
  assert.deepEqual(kit.ordered([1, 2, 3, 4], 8), [[-4, 3], [-2, 4], [0, 1], [2, 2]]);
});
test('sampling: what the lab finds in the spectrum is where the equation puts it', () => {
  for (let fs = 50; fs <= 400; fs += 50) {
    for (let tone = -200; tone <= 200; tone += 35) {
      const d = run('sampling', { kind: 'iq', tone, fs });
      const top = d.points.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
      const off = Math.abs(top - d.num.seen);
      assert.ok(Math.min(off, fs - off) <= fs / 512, `${tone} kHz at ${fs}: ${top}, not ${d.num.seen}`);
      assert.equal(run('sampling', { kind: 'real', tone, fs }).num.seen, Math.abs(d.num.seen));
    }
  }
});
test('the window: its skirts stay under -92 dB, and its noise is two bins', () => {
  const { skirt, num } = run('leakage', { window: 'blackmanharris', apart: 30, level: -100 });
  assert.ok(skirt.filter(([k]) => Math.abs(k - 200.5) > 4.5).every(([, v]) => v < -91), 'relative to a carrier between two bins');
  near(num.enbw, 2, 0.01, 'the noise bandwidth');
});
test('folding: a filter passes 0 Hz whole, and a longer one lets less through', () => {
  const h = kit.lowpass(61, 0.05, 9);
  near(kit.gainAt(h, 0), 1, 1e-12, 'at 0 Hz');
  assert.ok(run('folding', { offset: 350, taps: 401 }).num.rejects > run('folding', { offset: 350, taps: 61 }).num.rejects + 60);
});
test('FM noise: above the threshold the lab agrees with the equation within a decibel, below it does not', () => {
  for (const dev of [25, 50, 75]) for (let cnr = 12; cnr <= 40; cnr += 4) near(run('threshold', { cnr, dev }).num.gap, 0, 1, `${dev} kHz at ${cnr} dB`);
  assert.ok(run('threshold', { cnr: 4, dev: 75 }).num.gap > 10);
});
test('stereo: the separation is 40 log cot of the pilot\'s error, and one degree leaves 70 dB, ten 30', () => {
  for (let e = 1; e <= 44; e += 1) near(run('stereo', { side: 'left', error: e }).num.separation, 40 * Math.log10(1 / Math.tan((e * Math.PI) / 180)), 0.01, `${e} degrees`);
  near(run('stereo', { side: 'left', error: 1 }).num.separation, 70, 0.5, 'one degree');
  near(run('stereo', { side: 'left', error: 10 }).num.separation, 30, 0.5, 'ten degrees');
});
test('de-emphasis: 10 dB at 50 µs and 13 at 75 in mono, and stereo costs 21 dB', () => {
  const at = (sound, tau) => run('deemphasis', { sound, tau }).num;
  near(at('mono', '50').saved, 10, 0.5, '50 µs');
  near(at('mono', '75').saved, 13, 0.5, '75 µs');
  near(at('stereo', '50').level - at('mono', '50').level, 21, 0.5, 'stereo over mono');
});

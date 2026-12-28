// src/activity.js: who transmitted, where and for how long, read from frames by a clock the test holds.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import '../src/floor.js';
import '../src/activity.js';
import { guards } from './guards.mjs';

const { create, density, strongest, HANG_MS, KEPT } = globalThis.WaveglassActivity;
let failed = 0;
let held = 0;
const check = (name, fn) => {
  try { fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); }
};
const PMR = { id: 'pmr446', width: 12500, step: 12500, plan: [{ name: '1', mhz: 446.00625, about: 'calling' }, { name: '5', mhz: 446.05625 }, { name: 'far', mhz: 470 }] };
const FREE = { id: '', width: 12500, step: 12500, plan: [] };
/** A frame of 1 MHz in 1000 bins of 1 kHz, 60 dB down, with `on` = [[hz, dB over the noise]]. */
function frame(on = [], o = {}) {
  const f = { freq: 446e6, rate: 1e6, bins: 1000, floor: -60, simulated: true, ...o };
  f.db = new Array(1000).fill(-60);
  for (const [hz, up] of on) f.db[Math.round((hz - f.freq + 5e5) / 1000 - 0.5)] = -60 + up;
  f.peaks = on.map(([hz, up]) => ({ hz, db: -60 + up }));
  return f;
}
function watched(band) {
  const w = { t: 1000 };
  w.act = create({ now: () => w.t });
  w.see = (on, n = 1, o = {}) => { for (let i = 0; i < n; i++) { w.t += 100; w.act.read(frame(on, o), band, []); } };
  return w;
}

check('a planned channel opens, lasts and closes; a pause in speech does not cut it', () => {
  const w = watched(PMR);
  w.see([], 5);
  assert.deepEqual(w.act.channels().map((c) => [c.name, c.open]), [['1', false], ['5', false]], 'only what the span holds');
  w.see([[446056250, 30]], 10);
  assert.equal(w.act.channels()[1].open, true);
  w.see([], HANG_MS / 100 - 1);
  w.see([[446056250, 20]], 5);
  assert.equal(w.act.log().length, 1, 'one transmission');
  w.see([], 10);
  const [e] = w.act.log();
  assert.deepEqual([e.name, e.snr, e.to - e.from], ['5', 30, 1800]);
  assert.equal(w.act.channels()[1].open, false);
  assert.ok(Math.abs(w.act.channels()[1].duty - 0.55) < 0.05, `duty ${w.act.channels()[1].duty}`);
});
check('a channel and its transmission say where the strongest bin stood, not where the plan has the channel', () => {
  const w = watched(PMR);
  assert.deepEqual(strongest(frame([[446060500, 30]]), 446056250, 12500), { at: 446060500, db: -30 });
  assert.deepEqual(strongest(frame([[446000500, 30]], { db: null }), 446000500, 0), { at: 446000500, db: -200 }, 'the spike alone is nothing');
  w.see([[446060500, 20]], 5);
  w.see([[446053500, 30]], 5); // a louder one in the same channel
  w.see([[446053500, 25]], 5);
  assert.deepEqual([w.act.channels()[1].at, w.act.log()[0].at, w.act.log()[0].snr], [446053500, 446053500, 30]);
  w.see([], HANG_MS / 100 - 1);
  assert.equal(w.act.channels()[1].at, 446053500, 'in a pause it is still who spoke');
  // a louder neighbour's skirt reaches into the open channel: that is not who opened it
  const two = watched({ ...PMR, plan: [{ name: '1', mhz: 446.1 }, { name: '2', mhz: 446.1125 }] });
  two.see([[446103500, 15]], 5);
  two.see([[446103500, 15], [446112500, 40], [446105500, 20]], 5);
  assert.deepEqual(two.act.channels().map((c) => [c.name, c.open, c.at]), [['1', true, 446103500], ['2', true, 446112500]]);
});
check('a burst seen in one look is written down, and a weak peak is not', () => {
  const w = watched(FREE);
  w.see([[446200000, 9]], 3);
  assert.equal(w.act.log().length, 0);
  w.see([[446200000, 25]]);
  w.see([], 10);
  w.see([[446203000, 25]]); // the same transmitter, a bin or three beside
  w.see([], 10);
  assert.deepEqual(w.act.log().map((e) => e.hz), [446200000, 446200000]);
  assert.equal(w.act.channels().length, 1);
});
check('the radio\'s own spike at the centre is no channel', () => {
  const w = watched({ ...PMR, plan: [{ name: 'c', mhz: 446 }] });
  w.see([[446000500, 40]], 5);
  assert.equal(w.act.log().length, 0);
});
check('the receiver\'s echoes of a strong carrier are nobody\'s transmission', () => {
  const w = watched(FREE);
  // 220 kHz above the centre: its image, and its third and fifth harmonics folded into the span
  w.see([[446.22e6, 40], [445.78e6, 15], [446.34e6, 14], [446.1e6, 13], [445.9e6, 14]], 5);
  assert.deepEqual(w.act.log().map((e) => e.hz).sort(), [445.9e6, 446.22e6], 'a weak one elsewhere counts');
  // both places are read to a bin, and the fifth harmonic moves five times as far as its carrier does:
  // measured on the page, 446.056 on air and its echo at 445.878, 3.3 bins from where it was due
  const wandered = watched(FREE);
  wandered.see([[446.05625e6, 40], [445.878e6, 14]], 5, { freq: 446.1e6 });
  assert.deepEqual(wandered.act.log().map((e) => e.hz), [446.05625e6]);
  const even = watched(FREE);
  even.see([[446.22e6, 40], [445.78e6, 30]], 5);
  assert.equal(even.act.log().length, 2, 'as does a strong one where an echo would be');
});
check('a strong carrier opens its own channel, not the ones its skirt reaches', () => {
  const w = watched({ ...PMR, plan: [{ name: '4', mhz: 446.04375 }, { name: '5', mhz: 446.05625 }, { name: '6', mhz: 446.06875 }] });
  w.see([[446.04375e6, 14], [446.05625e6, 40], [446.06875e6, 14]], 5);
  assert.deepEqual(w.act.channels().filter((c) => c.open).map((c) => c.name), ['5']);
  assert.deepEqual(w.act.log().map((e) => e.name), ['5']);
});
check('the pulse is the most of the span in use in each second, for two minutes', () => {
  const w = watched(FREE);
  w.see([], 5);
  w.see([[446.1e6, 30], [446.2e6, 30]], 1);
  w.see([[446.1e6, 30]], 14);
  assert.deepEqual(w.act.pulse().map((v) => Math.round(v * 1000)), [2, 1, 1]);
  w.see([[446e6, 60]], 10);
  assert.equal(w.act.pulse().at(-1), 0, 'the radio\'s own spike is no use of the band');
  w.see([], 1300);
  assert.equal(w.act.pulse().length, 120);
});
check('a retune starts again, and the log and the channels are bounded', () => {
  const w = watched(FREE);
  for (let i = 0; i < KEPT + 50; i++) { w.see([[446200000, 25]]); w.see([], 6); }
  assert.equal(w.act.log().length, KEPT);
  for (let i = 0; i < 30; i++) w.see(Array.from({ length: 16 }, (_, k) => [445510000 + ((i * 16 + k) % 480) * 1000, 25]));
  assert.ok(w.act.channels().length <= KEPT);
  const before = w.act.since();
  w.see([], 1, { freq: 447e6 });
  assert.equal(w.act.log().length, 0);
  assert.ok(w.act.since() > before);
});
check('the density darkens where a level stays and fades where it left', () => {
  const d = density({ columns: 10, rows: 10 });
  const top = () => Math.max(...d.cells.slice(0, 50).map((_, i) => d.share(i)));
  for (let i = 0; i < 50; i++) d.read(frame([[446200000, 40]]));
  const seen = top();
  assert.ok(seen > 0);
  for (let i = 0; i < 200; i++) d.read(frame());
  assert.ok(top() < seen / 5);
  d.read(frame([], { freq: 447e6 }));
  assert.equal(top(), 0, 'another span starts empty');
});
check('the simulated band without a station is quiet for five minutes: its noise is no transmission', () => {
  globalThis.window = globalThis;
  createRequire(import.meta.url)('../src/demo.js');
  const { synthSpectrum, findPeaks, rng, DEFAULTS: p } = globalThis.WaveglassDemo;
  const [r, w] = [rng(7), watched(FREE)];
  for (let i = 0; i < 3000; i++) {
    const db = synthSpectrum([], p, 1024, r);
    w.t += 100;
    w.act.read({ freq: p.freq, rate: p.rate, bins: 1024, simulated: true, db, ...findPeaks(db, p.freq, p.rate) }, FREE, []);
  }
  assert.deepEqual(w.act.log().map((e) => e.snr), []);
});
check('a channel opens and closes as it is proven to, and its share of the time is the proven one', () => {
  const hz = 446056250;
  for (const [[levels], open, line] of guards('Activity', 'opened')) {
    const w = watched(PMR);
    const seen = levels.map((up) => { w.see(up ? [[hz, up]] : []); return w.act.channels().find((c) => c.hz === hz).open; });
    assert.deepEqual(seen, open, line);
  }
  for (const [[since, log], used, line] of guards('Activity', 'used')) {
    const w = watched(PMR);
    w.t = 0;
    const end = (log[0] ? log[0][1] : 3000) + 500;
    while (w.t < end) w.see(log.some(([a, b]) => w.t + 100 >= a && w.t + 100 < b) ? [[hz, 30]] : []);
    assert.deepEqual(w.act.log().map((e) => [e.from, e.to]), log, line);
    const from = Math.max(w.act.since(), w.t - globalThis.WaveglassActivity.WINDOW_MS);
    assert.equal(from, since, line);
    assert.equal(Math.round(w.act.channels().find((c) => c.hz === hz).duty * (w.t - from)), used, line);
  }
});
check('the page\'s own clock and measures, and a band without words for its channels', () => {
  const act = create();
  act.read(frame([[446006250, 30]]), PMR, []);
  assert.deepEqual([act.channels()[0].open, act.channels()[1].about, act.log().length], [true, '', 1]);
  assert.equal(density().cells.length, 256 * 48);
});
console.log(failed ? `activity: ${failed} failed` : `activity: ${held} cases held`);
process.exitCode = failed ? 1 : 0;

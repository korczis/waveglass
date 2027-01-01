// What the points of the symbol receiver say when they are read, for the tests of the papers: the places the test's sender
// sent, the nearest place of a table, the turn that fits best, and a signal as an amplifier leaves it.
import { kinds } from './receivers.mjs';
import { Dsp, RATE, x } from './symbols-heard.mjs';

const CIRCLE = 2 * Math.PI;
export const mod = (a, m) => ((a % m) + m) % m;
/** The labels test/symbols-air.mjs sends for a mode: its own generator again. */
export const labels = (row, count) => {
  let seed = 7;
  return Array.from({ length: count }, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * kinds.get(row).table.length); });
};
/** The places of a circle by number, in steps of a place from the angle of the first: `of[label]`. */
export const numbers = (row) => {
  const angles = kinds.get(row).table.map(([i, q]) => Math.atan2(q, i));
  return angles.map((a) => mod(Math.round(((a - Math.min(...angles.map((v) => mod(v, CIRCLE)))) * angles.length) / CIRCLE), angles.length));
};
/** Each point of `points` as the number of the nearest of `m` places on a circle whose first place lies at `from`. */
export const placed = (points, m, from = 0) => Array.from({ length: points.length / 2 }, (_, k) => mod(Math.round(((Math.atan2(points[2 * k + 1], points[2 * k]) - from) * m) / CIRCLE), m));
/** The angle from each point to the next as the number of the nearest of `m` steps. */
export const stepped = (points, m) => placed(points.flatMap((_, n) => {
  if (n % 2) return [];
  const [a, b, c, d] = n ? [points[n], points[n + 1], points[n - 2], points[n - 1]] : [1, 0, 1, 0];
  return [a * c + b * d, b * c - a * d];
}), m);
/** The lag and the number of places added at each symbol with which `got` fits `want` best over `span` symbols from `at`, and how many of them are wrong. */
export function fit(got, want, m, at, span) {
  let best = { wrong: Infinity };
  for (let lag = -12; lag <= 12; lag++) for (let add = 0; add < m; add++) {
    let wrong = 0;
    for (let k = at; k < at + span && wrong < best.wrong; k++) wrong += got[k] !== mod(want[k + lag] + add, m);
    if (wrong < best.wrong) best = { wrong, lag, add };
  }
  return best;
}
/** What the simulated station of a mode puts out in `symbols` symbols of 32 samples, with a mean power of 1. */
export function station(row, symbols, rolloff = 0.35) {
  const made = Dsp.sender(x, RATE, 0, -20, { row, symbolRate: RATE / 32, rolloff });
  const iq = made.make(32 * symbols);
  made.free();
  const level = Math.sqrt(iq.reduce((a, v) => a + v * v, 0) / (iq.length / 2));
  return iq.map((v) => v / level);
}
/** The least level, of the mean one, and the peak over the mean power in dB, of a signal with a mean power of 1. */
export function evenness(iq) {
  let [least, most] = [Infinity, 0];
  for (let n = 0; n < iq.length; n += 2) { const r = Math.hypot(iq[n], iq[n + 1]); least = Math.min(least, r); most = Math.max(most, r); }
  return [least, 20 * Math.log10(most)];
}
/** An amplifier: `curve` gives for a level [the level that comes out, the angle added]. */
export const through = (iq, curve) => iq.map((_, n) => {
  const at = n - (n % 2);
  const r = Math.hypot(iq[at], iq[at + 1]);
  const [out, angle] = curve(r);
  const [i, q] = [iq[at] / r, iq[at + 1] / r];
  return out * (n % 2 ? i * Math.sin(angle) + q * Math.cos(angle) : i * Math.cos(angle) - q * Math.sin(angle));
});
/** The power one width of the signal beside it over its own, in dB, of a station at RATE / 32: the stronger side. */
export function beside(iq, rolloff = 0.35) {
  const { ordered, spectrum } = globalThis.WaveglassLabKit;
  const N = 32768;
  const sum = Array(N).fill(0);
  for (let o = 0; o + N <= iq.length / 2; o += N / 2) {
    const [re, im] = [0, 1].map((k) => Float64Array.from({ length: N }, (_, n) => iq[2 * (o + n) + k]));
    ordered(spectrum(re, im), RATE).forEach(([, v], n) => { sum[n] += v; });
  }
  const wide = ((1 + rolloff) * N) / 32;
  const power = (from, to) => sum.slice(Math.round(N / 2 + from * wide), Math.round(N / 2 + to * wide)).reduce((a, b) => a + b, 0);
  return 10 * Math.log10(Math.max(power(0.5, 1.5), power(-1.5, -0.5)) / power(-0.5, 0.5));
}

// What the tests of the symbol receiver share: the receiver as the page has it (the wasm of src/dsp.js), the sender of the
// tests (test/symbols-air.mjs) with noise and a turn added, and what the receiver makes of them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../scripts/labs.mjs';
import { how, kinds } from './receivers.mjs';
import { sent } from './symbols-air.mjs';

globalThis.window = globalThis;
export const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
globalThis.document = { getElementById: (id) => id === 'agdsp-wasm' && { textContent: read('src/wasm/agdsp.wasm').toString('base64') } };
await import('../src/dsp.js');
export const Dsp = globalThis.WaveglassDsp;
export const x = await Dsp.load();
export const RATE = 400000;
export const BAUD = 4800;
const { gauss } = globalThis.WaveglassLabKit;
export const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);

export const turned = (iq, deg, hz = 0) => {
  const out = new Float32Array(iq.length);
  for (let n = 0; n < iq.length / 2; n++) {
    const a = 2 * Math.PI * (deg / 360 + (hz * n) / RATE);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    out[2 * n] = iq[2 * n] * c - iq[2 * n + 1] * s;
    out[2 * n + 1] = iq[2 * n] * s + iq[2 * n + 1] * c;
  }
  return out;
};
const drawn = new Map();
/** The first `count` numbers of the noise of a seed, drawn once for all who ask. */
const noiseOf = (seed, count) => {
  if (!(drawn.get(seed)?.length >= count)) { const g = gauss(seed); drawn.set(seed, Float64Array.from({ length: count }, () => g())); }
  return drawn.get(seed);
};
/** The same with noise, a symbol of `baud` `db` over it. */
export const noisy = (iq, db, seed = 5, baud = BAUD) => {
  const g = noiseOf(seed, iq.length);
  const power = iq.reduce((a, v) => a + v * v, 0) / (iq.length / 2);
  const sd = Math.sqrt((power * RATE) / baud / 10 ** (db / 10) / 2);
  return iq.map((v, n) => v + sd * g[n]);
};
const made = {};
/** Two seconds of a mode at 4800 Bd, by the sender of the tests. */
export const air = (row, more = {}) => {
  const key = JSON.stringify([row, more]);
  made[key] = made[key] || sent({ row, table: kinds.get(row).table, rate: RATE, seconds: 2, noise: 0, ...more });
  return made[key];
};
/** What the receiver of a mode makes of it, in blocks of a millisecond: its points, when it first said locked, how often (`late`: in the second half), with which errors, the least error without it, and its last word. */
export function heard(row, iq, parameters = {}, rx = Dsp.receiver(x, how(row, parameters), RATE, 0)) {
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
/** The mean squared error under which the receiver says locked, as its source has it (algoglyph's modem/sync.rs, `unheld`), from the table of the profile, whose places all lie at 1: written here apart from the lab. */
export const limitOf = (row) => {
  const places = kinds.get(row).table.map(([i, q]) => { const r = Math.hypot(i, q); const one = Math.abs(r - 1000) < 2 ? r : 1000; return [i / one, q / one]; }); // on the circle exactly, where the table's thousandths mean it
  let sum = 0;
  for (const [i, q] of places) for (let k = 0; k < 64; k++) {
    const [c, s] = [Math.cos((2 * Math.PI * (k + 0.5)) / 64), Math.sin((2 * Math.PI * (k + 0.5)) / 64)];
    sum += Math.min(...places.map(([a, b]) => (i * c - q * s - a) ** 2 + (i * s + q * c - b) ** 2));
  }
  return Math.min(sum / (64 * places.length) / 2, 0.35 / Math.max(places.length - 1, 2));
};

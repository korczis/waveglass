// A sender of symbols for tests, written here and not taken from algoglyph, so its receiver is held to
// somebody else's reading of the same modulations: random points of a profile's own table under a root raised
// cosine, `turn` radians more each symbol; a differential row sends each point as a step from the last.
const TURN = { 'bpsk-pi2': Math.PI / 2, 'psk-8-3pi8': (3 * Math.PI) / 8, 'dqpsk-pi4': Math.PI / 4 };
const steps = (row) => /^d\d*[bq]?psk/.test(row);
const SPAN = 8;

function rrc(t, a) {
  if (Math.abs(t) < 1e-9) return 1 - a + (4 * a) / Math.PI;
  const d = 1 - (4 * a * t) ** 2;
  if (Math.abs(d) < 1e-9) {
    const q = Math.PI / (4 * a);
    return (a / Math.SQRT2) * ((1 + 2 / Math.PI) * Math.sin(q) + (1 - 2 / Math.PI) * Math.cos(q));
  }
  return (Math.sin(Math.PI * t * (1 - a)) + 4 * a * t * Math.cos(Math.PI * t * (1 + a))) / (Math.PI * t * d);
}
/** `seconds` of IQ: { row, table (thousandths), symbolRate, rolloff, off (Hz), noise (each axis) }. */
export function sent({ row, table, rate, seconds, symbolRate = 4800, rolloff = 0.35, off = 0, level = 0.2, noise = 0.002 }) {
  let seed = 7;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const count = Math.ceil(seconds * symbolRate) + 2 * SPAN;
  const symbols = new Float64Array(2 * count);
  let was = [1, 0];
  for (let k = 0; k < count; k++) {
    const [i, q] = table[Math.floor(next() * table.length)].map((v) => v / 1000);
    const turn = (TURN[row] || 0) * (steps(row) ? 1 : k);
    const p = [i * Math.cos(turn) - q * Math.sin(turn), i * Math.sin(turn) + q * Math.cos(turn)];
    if (steps(row)) {
      was = [was[0] * p[0] - was[1] * p[1], was[0] * p[1] + was[1] * p[0]];
      was = was.map((v) => v / Math.hypot(...was)); // the table is told in thousandths: its rounding must not add up
    }
    symbols.set(steps(row) ? was : p, 2 * k);
  }
  // the pulse, read off a table fine enough that its steps are far under the noise
  const FINE = 256;
  const pulse = Float64Array.from({ length: SPAN * FINE + 1 }, (_, i) => rrc(i / FINE - SPAN / 2, rolloff));
  const iq = new Float32Array(2 * Math.round(seconds * rate));
  for (let n = 0; n < iq.length / 2; n++) {
    const t = (n * symbolRate) / rate + SPAN / 2;
    let i = 0; let q = 0;
    for (let k = Math.ceil(t - SPAN / 2); k <= t + SPAN / 2; k++) {
      const h = pulse[Math.round((t - k + SPAN / 2) * FINE)] || 0;
      i += h * symbols[2 * k]; q += h * symbols[2 * k + 1];
    }
    const a = (2 * Math.PI * off * n) / rate;
    iq[2 * n] = level * (i * Math.cos(a) - q * Math.sin(a)) + noise * 2 * (next() - 0.5);
    iq[2 * n + 1] = level * (i * Math.sin(a) + q * Math.cos(a)) + noise * 2 * (next() - 0.5);
  }
  return iq;
}

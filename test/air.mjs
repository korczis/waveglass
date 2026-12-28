// Frames made as the server makes them, from samples: transmitters with the spectra they really have,
// a Blackman-Harris window, eight transforms to a look, and a longer transform reduced to 1024 levels
// by the greatest under each (native/spectrum.rs). What a transmitter leaves beside its channel, and
// what a transform cannot tell apart, is in them; no level is drawn by hand.
//
//   frame({ freq, rate, fft, on, look })   on: [{ hz, kind, db }], db its power over the noise of one kHz
//   kinds: 'nfm' (speech on a carrier), 'gmsk' (a GSM carrier), 'ofdm' (Wi-Fi, 17.6 MHz wide), 'hop' (1 MHz)
export const BINS = 1024;
const AVERAGES = 8;

export function rng(seed) {
  let s = seed;
  const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; };
  return { u, g: () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()) };
}
const turned = new Map();
function turns(n) {
  if (!turned.has(n)) turned.set(n, { cos: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / n)), sin: Float64Array.from({ length: n / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / n)) });
  return turned.get(n);
}
/** In place, for a length that is a power of two. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  const { cos, sin } = turns(n);
  for (let len = 2; len <= n; len *= 2) {
    const half = len / 2;
    for (let k = 0; k < half; k++) {
      const [c, s] = [cos[k * (n / len)], sin[k * (n / len)]];
      for (let a = k; a < n; a += len) {
        const b = a + half;
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}
const windows = new Map();
function blackmanHarris(n) {
  if (!windows.has(n)) windows.set(n, Float64Array.from({ length: n }, (_, i) => { const x = (2 * Math.PI * i) / n; return 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x); }));
  return windows.get(n);
}
/** The phase of a transmitter, or its samples, `n` of them at `rate`, around its own frequency. */
const AIR = {
  // three voices' worth of tones inside 300 to 3000 Hz, 2.5 kHz of deviation in all
  nfm(n, rate, r) {
    const tones = Array.from({ length: 3 }, () => [300 + 2700 * r.u(), 2 * Math.PI * r.u()]);
    return (i) => { let p = 0; for (const [f, a] of tones) p += (2500 / 3 / f) * Math.sin((2 * Math.PI * f * i) / rate + a); return [Math.cos(p), Math.sin(p)]; };
  },
  // 270.833 kbit/s, each bit a quarter turn, smoothed by a Gauss of BT 0.3
  gmsk(n, rate, r) {
    const bit = rate / 270833;
    const bits = Array.from({ length: Math.ceil(n / bit) + 6 }, () => (r.u() < 0.5 ? -1 : 1));
    const erf = (x) => Math.tanh(1.202 * x + 0.12 * x ** 3); // close enough for a pulse's edge
    const k = (Math.PI * 0.3 * Math.SQRT2) / Math.sqrt(Math.log(2));
    let p = 2 * Math.PI * r.u();
    return (i) => {
      const at = i / bit + 2; const j = Math.floor(at);
      let f = 0;
      for (let b = Math.max(0, j - 2); b <= j + 2; b++) f += bits[b] * 0.5 * (erf(k * (at - b)) - erf(k * (at - b - 1)));
      p += (f * Math.PI) / 2 / bit;
      return [Math.cos(p), Math.sin(p)];
    };
  },
};
/** Noise as wide as `width`, flat, with the shoulders a Wi-Fi sender may have: made in the spectrum. */
function flat(re, im, n, rate, width, power, off, r, shoulder) {
  const each = Math.sqrt((power * n * n) / ((width / rate) * n) / 2);
  const [a, b] = [new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) {
    const f = ((i + n / 2) % n) / n * rate - rate / 2 - off;
    const past = Math.abs(f) - width / 2;
    const db = past <= 0 ? 0 : shoulder ? -20 - 8 * Math.min(1, past / 9e6) : -60;
    const m = each * 10 ** (db / 20);
    a[i] = m * r.g(); b[i] = -m * r.g(); // conjugate in, conjugate out: the forward transform is its own inverse
  }
  fft(a, b);
  for (let i = 0; i < n; i++) { re[i] += a[i] / n; im[i] -= b[i] / n; }
}
const LONGEST = 16384 * AVERAGES;
const made = new Map();
/** Kept by what it is made from: every transform's length then reads the same samples. */
function kept(key, make) {
  if (!made.has(key)) {
    if (made.size > 12) made.delete(made.keys().next().value);
    made.set(key, make());
  }
  return made.get(key);
}
export function frame({ freq, rate, fft: size = 4096, on = [], look = 0, simulated = true }) {
  const n = size * AVERAGES;
  const noise = kept(['noise', look].join(), () => { const r = rng(97 + look * 7919); return [0, 1].map(() => Float64Array.from({ length: LONGEST }, () => r.g())); });
  const sd = Math.sqrt(rate / 1000 / 2); // the noise of one kHz has a power of one
  const [re, im] = noise.map((x) => Float64Array.from(x.subarray(0, n), (v) => v * sd));
  on.forEach(({ hz, kind, db }, nth) => {
    const [power, off] = [10 ** (db / 10), hz - freq];
    if (!AIR[kind]) { flat(re, im, n, rate, kind === 'ofdm' ? 17.6e6 : 1e6, power, off, rng(5 + look * 7919 + nth), kind === 'ofdm'); return; }
    const [x, y] = kept([kind, rate, look, nth].join(), () => {
      const wave = AIR[kind](LONGEST, rate, rng(5 + look * 7919 + nth * 104729));
      const all = [new Float64Array(LONGEST), new Float64Array(LONGEST)];
      for (let i = 0; i < LONGEST; i++) [all[0][i], all[1][i]] = wave(i);
      return all;
    });
    const amp = Math.sqrt(power);
    const [tc, ts] = [Math.cos((2 * Math.PI * off) / rate), Math.sin((2 * Math.PI * off) / rate)];
    for (let i = 0, c = amp, s = 0; i < n; i++) { re[i] += x[i] * c - y[i] * s; im[i] += x[i] * s + y[i] * c; [c, s] = [c * tc - s * ts, c * ts + s * tc]; }
  });
  const w = blackmanHarris(size);
  const sum = new Float64Array(size);
  for (let k = 0; k < AVERAGES; k++) {
    const a = re.slice(k * size, (k + 1) * size).map((x, i) => x * w[i]);
    const b = im.slice(k * size, (k + 1) * size).map((x, i) => x * w[i]);
    fft(a, b);
    for (let i = 0; i < size; i++) sum[(i + size / 2) % size] += a[i] * a[i] + b[i] * b[i];
  }
  const under = size / BINS;
  const db = Array.from({ length: BINS }, (_, i) => { let top = 0; for (let k = 0; k < under; k++) top = Math.max(top, sum[i * under + k]); return Math.round((10 * Math.log10(top / AVERAGES) - 150) * 10) / 10; });
  const floor = [...db].sort((x, y) => x - y)[BINS / 2];
  return { freq, rate, fft: size, bins: BINS, simulated, stations: [], db, floor, peaks: peaks(db, freq, rate, floor) };
}
/** The peaks of a frame, by the rules of the server: sixteen, six dB up, eight bins apart. */
function peaks(db, freq, rate, floor) {
  const found = [];
  for (const i of db.map((_, i) => i).sort((a, b) => db[b] - db[a])) {
    if (db[i] < floor + 6 || found.length >= 16) break;
    if (Math.abs(i - BINS / 2) <= 1 || db[i] < Math.max(db[i - 1] ?? -1e9, db[i + 1] ?? -1e9) || found.some((p) => Math.abs(p.bin - i) < 8)) continue;
    found.push({ hz: freq - rate / 2 + (rate / BINS) * (i + 0.5), db: db[i], bin: i });
  }
  return found;
}

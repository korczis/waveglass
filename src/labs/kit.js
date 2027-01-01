// The labs' shared arithmetic: what a model of src/labs/ computes with, in the page and in Node alike.
//
// A lab is one file, src/labs/<id>.js, and one entry of WaveglassLabs: a model the reader drives.
//   title, label, height, caption   what the page says of it, in English (i18n/cs.json translates)
//   controls   [{ name, type, label, value, … }]   as scripts/components.mjs draws them
//   outputs    { name: label }       what it measures
//   run(s)     the model: from the controls' values to { out: { name: text }, num: { … }, … }
//   option(d, s, ui)   the ECharts option that draws what run() gave
//              (ui: the page's axis, colours, words, and the width and height of the drawing in pixels)
//   square     optional: its axes share a scale, so it is drawn again when its box changes its shape
//   of(given)  optional: the lab made for one page of many, of what that page gives (src/labs/sequence.js)
//   uses       modules of src/ the model runs, when it runs the page's own code
//   tasks      [{ ask, why, done(num, s), solution }]   what to find; the lab itself tells when it is found
// To add one: write the file, and place it in an article as <!-- lab:<id> -->. scripts/labs.mjs reads
// it at build time, src/entity.js runs it, test/labs.test.mjs solves each of its tasks.
(function (g) {
  'use strict';
  /** A seeded Gaussian (mulberry32, Box-Muller): the same settings give the same noise. */
  function gauss(seed) {
    let a = seed >>> 0;
    const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  }
  /** The FFT in place, for a length that is a power of two (Cooley and Tukey, decimation in time). */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      for (let k = 0; k < len / 2; k++) {
        const [wr, wi] = [Math.cos((-2 * Math.PI * k) / len), Math.sin((-2 * Math.PI * k) / len)];
        for (let i = k; i < n; i += len) {
          const h = i + len / 2;
          const xr = re[h] * wr - im[h] * wi;
          const xi = re[h] * wi + im[h] * wr;
          re[h] = re[i] - xr; im[h] = im[i] - xi; re[i] += xr; im[i] += xi;
        }
      }
    }
  }
  const cosines = (a) => (i, n) => a.reduce((sum, c, k) => sum + (k % 2 ? -c : c) * Math.cos((2 * Math.PI * k * i) / n), 0);
  const WINDOWS = { rect: () => 1, hann: cosines([0.5, 0.5]), blackmanharris: cosines([0.35875, 0.48829, 0.14128, 0.01168]) };
  /** Power per bin of a complex block under a window, normalised so that a tone of amplitude 1 on a bin reads 1. */
  function spectrum(re, im, window = 'blackmanharris') {
    const n = re.length;
    const w = Array.from({ length: n }, (_, i) => WINDOWS[window](i, n));
    const gain = w.reduce((a, b) => a + b, 0);
    const [x, y] = [Float64Array.from(re, (v, i) => v * w[i]), Float64Array.from(im, (v, i) => v * w[i])];
    fft(x, y);
    return Float64Array.from(x, (v, i) => (v * v + y[i] * y[i]) / (gain * gain));
  }
  /** Bins in order of frequency, from -fs/2 up: [[frequency, value], …]. */
  const ordered = (power, fs, value = (p) => p) => Array.from(power, (_, k) => { const n = power.length; const i = (k + n / 2) % n; return [(k - n / 2) * (fs / n), value(power[i])]; });
  const db = (p, floor = -160) => Math.max(floor, 10 * Math.log10(p + 1e-30));
  /** The modified Bessel function I0, by its series. */
  function bessel(x) { let [sum, term] = [1, 1]; for (let k = 1; term > sum * 1e-12; k++) { term *= (x / (2 * k)) ** 2; sum += term; } return sum; }
  /** A low-pass FIR by the window method: `taps` long, cut at `cut` of the sample rate, Kaiser's window of `beta`; its gain at 0 Hz is 1. */
  function lowpass(taps, cut, beta) {
    const mid = (taps - 1) / 2;
    const h = Array.from({ length: taps }, (_, i) => {
      const t = i - mid;
      return (t === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * t) / (Math.PI * t)) * (bessel(beta * Math.sqrt(1 - (t / mid) ** 2)) / bessel(beta));
    });
    const sum = h.reduce((a, b) => a + b, 0);
    return h.map((v) => v / sum);
  }
  /** The power gain of a symmetric FIR at `f` of the sample rate. */
  function gainAt(h, f) { const mid = (h.length - 1) / 2; return h.reduce((a, v, i) => a + v * Math.cos(2 * Math.PI * f * (i - mid)), 0) ** 2; }
  /** Where a tone of `f` appears among samples taken at `rate`: the alias in [-rate/2, rate/2) (proofs/Waveglass/Alias.lean). */
  const alias = (f, rate) => f - Math.floor((2 * f + rate) / (2 * rate)) * rate;
  /** How light a colour of three bytes looks: L* of CIELAB, from 0 for black to 100 for white. */
  function lightness(rgb) {
    const [r, gr, b] = Array.from(rgb, (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    const y = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (y * 24389) / 27;
  }
  const PARTS = 400;
  /** The chance that noise carries a symbol of energy `es` over the noise past a line that lies `angle` away from it, on that side alone (Craig's integral). */
  function beyond(es, angle) {
    const end = Math.PI - angle;
    let sum = 0;
    for (let i = 0; i < PARTS; i++) sum += Math.exp(-(es * Math.sin(angle) ** 2) / Math.sin(((i + 0.5) * end) / PARTS) ** 2);
    return (sum * end) / PARTS / (2 * Math.PI);
  }
  g.WaveglassLabKit = { alias, lightness, gauss, fft, WINDOWS, spectrum, ordered, db, bessel, lowpass, gainAt, beyond };
  g.WaveglassLabs = g.WaveglassLabs || {};
})(globalThis);

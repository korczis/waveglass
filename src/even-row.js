// The fullest row of evenly spaced places among lines, and nothing else: a pure function of whole Hz that knows no
// radio, no spectrum and no station. What a row means is src/interference.js's to say.
//
//   WaveglassEvenRow.find(xs, tol, rasters)   xs: lines, lowest first; tol: how far one may stand from its place;
//                                             rasters: spacings whose places make no row → { spacing, at } or null
//
// This is signal processing, so its place is algoglyph (https://github.com/korczis/algoglyph/issues/204). Until it
// is there, the page has it here and the server in native/core/even_row.rs; test/even-row-cases.json holds the two
// together, and proofs/Waveglass/EvenRow.lean proves that a row needs its five lines, that a frequency error
// changes no answer, and that a raster is never a row.
(function (g) {
  const LINES = 5;        // of a row, at least
  const FAR = 20;         // a spacing is at least so many times OFF_BINS, or any lines would fit it
  const FULL = [4, 5];    // the share of a row's places that must be taken

  /** How far `x` is from the nearest place of a row that starts at `from`. */
  function off(from, d, x) {
    const r = x - from - d * Math.floor((x - from) / d); // `%` on numbers this large costs ten times as much
    return Math.min(r, d - r);
  }
  const fits = (from, d, tol, xs) => xs.filter((x) => off(from, d, x) <= tol);
  /** Whether lines stand as channels of a raster do, all shifted alike by the radio's own error. */
  const onRaster = (r, tol, xs) => xs.every((x) => off(xs[0], r, x) <= tol);
  /** Whether few places between the first line and the last are empty. */
  const full = (d, tol, xs) => FULL[1] * xs.length >= FULL[0] * (Math.floor((xs[xs.length - 1] - xs[0] + tol) / d) + 1);
  /** Without the strangers far outside that happen to stand on its places: the end with the wider gap goes first. */
  function trim(d, tol, xs) {
    const row = [...xs];
    while (row.length >= LINES && !full(d, tol, row)) row.splice(row[1] - row[0] > row[row.length - 1] - row[row.length - 2] ? 0 : row.length - 1, 1);
    return row;
  }
  /** Whether `xs`, lowest first, are a row: enough lines, few places empty, and no raster. */
  function isRow(d, tol, rasters, xs) {
    if (xs.length < LINES) return false;
    return full(d, tol, xs) && !rasters.some((r) => onRaster(r, tol, xs));
  }

  /** The straight line through a row's places: { from, d }. */
  function through(from, d, xs) {
    const k = xs.map((x) => Math.round((x - from) / d));
    const mk = k.reduce((a, b) => a + b, 0) / k.length;
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const slope = k.reduce((s, v, i) => s + (v - mk) * (xs[i] - mx), 0) / k.reduce((s, v) => s + (v - mk) ** 2, 0);
    return { from: Math.round(mx - slope * mk), d: Math.round(slope) };
  }
  /** The fullest row among `xs` (whole Hz, lowest first), or null; of two as full, the wider spacing. */
  function find(xs, tol, rasters) {
    let best = null;
    for (let i = 0; i < xs.length; i++) {
      for (let j = i + 1; j < xs.length; j++) {
        for (let m = 1; (xs[j] - xs[i]) / m >= FAR * tol; m++) {
          let row = { from: xs[i], d: Math.round((xs[j] - xs[i]) / m) };
          let near = 0; // both ends may be off: the line through all is not
          for (const x of xs) if (off(row.from, row.d, x) <= 2 * tol) near += 1;
          if (near < LINES || (best && near < best.at.length)) continue;
          let at = trim(row.d, 2 * tol, fits(row.from, row.d, 2 * tol, xs));
          for (let pass = 0; pass < 2 && at.length >= LINES; pass++) { // the second without the strangers of the first
            row = through(at[0], row.d, at);
            at = trim(row.d, tol, fits(row.from, row.d, tol, xs));
          }
          if ((!best || at.length > best.at.length || (at.length === best.at.length && row.d > best.spacing)) && isRow(row.d, tol, rasters, at)) best = { spacing: row.d, at };
        }
      }
    }
    return best;
  }
  g.WaveglassEvenRow = { find, off, isRow };
})(globalThis);

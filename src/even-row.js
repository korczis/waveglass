// Rows of evenly spaced, steady, narrow lines in a spectrum: signal processing, and nothing else. It knows no
// station, no channel and no dial; what a row means is src/interference.js's to say.
//
//   WaveglassEvenRow.find(xs, tol, rasters)   the fullest row among places alone, whole Hz, lowest first. tol: how far
//                                             one may stand from its place; rasters: spacings whose places make no
//                                             row → { spacing, at } or null
//   const lines = WaveglassEvenRow.lines()    follows the lines of one tuning
//   lines.look(frame)     one look: { freq, rate, fft, bins, db, floor or floors }, as src/floor.js reads them. It finds the lines in `db` itself: a frame's
//                         list of peaks has the sixteen strongest only
//   lines.rows(frame, { rasters, anyWidth, skip })   every row of its steady lines. anyWidth: wide ones too;
//                         skip(hz): a line to leave out. `fine`: the rasters too fine for this display to
//                         tell on which the row may stand; whether channels are there is not known here
//   lines.settled()       whether it has looked long enough for a line to count as steady
//   WaveglassEvenRow.bareBins(frame)   the bins of the display a bare line may fill
//
// The place of all this is algoglyph (https://github.com/korczis/algoglyph/issues/204). Until it is there, the page
// has it here and the server in native/core/even_row.rs; test/even-row-cases.json holds the two together, and
// proofs/Waveglass/EvenRow.lean proves that a row needs its five lines and more among more lines, that a frequency
// error changes no answer, and that a raster is never a row.
(function (g) {
  const LINES = 5;        // of a row, at least
  const CROWD = 6;        // and one more for every so many lines in view: among 42 random ones some five always
                          // stand evenly. Of 1000 random sets of 5 to 52 lines at most 12 have a row this way
  const FAR = 20;         // a spacing of so many tolerances and more: strangers seldom fit it
  const CLOSE = 9;        // the closest that is searched; between the two a fifth of all places fits by chance, so
  const CLOSE_LINES = 7;  // a row needs more lines there: seven, and one more than a far one among many
  const FULL = [4, 5];    // the share of a row's places that must be taken
  const READINGS = 50;    // looks before a line counts as steady: five seconds of the display
  const ALWAYS = 0.95;    // of the looks a line stood in
  const WIDE = 0.1;       // of the looks it may seem wider in: noise beside a weak line
  const OFF_BINS = 1.25;  // how far from its place in the row a line's mean may be: half a bin for the bin itself, and
                          // what a free-running supply wanders. The row this was made for needs 1.02
  const HELD_BINS = 1;    // how much its place may scatter from look to look
  const CLEAR = 4;        // and a raster so many times OFF_BINS, or any row would fit it
  const LOBE = 5;         // transform bins a bare line fills 20 dB down: the window's own width (Blackman-Harris)
  const ENTER_DB = 8;     // a line is followed from here (src/stations.js)
  const KEEP_DB = 6;      // and is there while it stands so high
  const APART = 4;        // bins to each side a line is the highest of
  const MOST = 64;        // lines searched, the most lasting first: twice what a supply of 47 kHz puts into 2 MHz, less
  const MEMORY = 100;     // looks a mean reaches back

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
  /** The lines a row of this spacing needs `among` so many: chance makes longer rows of more lines. */
  const needed = (d, tol, among) => {
    const crowd = LINES - 1 + Math.ceil(among / CROWD);
    return d >= FAR * tol ? Math.max(LINES, crowd) : Math.max(CLOSE_LINES, crowd + 1);
  };
  /** Whether `xs`, lowest first, are a row: enough lines, few places empty, and no raster. */
  function isRow(d, tol, rasters, xs, among = xs.length) {
    if (xs.length < needed(d, tol, among)) return false;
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
  /** The fullest row among `xs` (whole Hz, lowest first), or null; of two as full, the wider spacing. It is searched
   *  from its two ends: with few places empty, enough of the lines between them stand on it. */
  function find(xs, tol, rasters) {
    let best = null;
    for (let i = 0; i < xs.length; i++) {
      for (let j = i + 1; j < xs.length; j++) {
        const least = Math.max(needed(Infinity, tol, xs.length), best ? best.at.length : 0); // so many lines, so many places
        for (let m = least - 1; FULL[0] * (m + 1) <= FULL[1] * (j - i + 1) && xs[j] - xs[i] >= m * CLOSE * tol; m++) {
          let row = { from: xs[i], d: Math.round((xs[j] - xs[i]) / m) };
          let spare = j - i + 1 - Math.max(least, Math.ceil((FULL[0] * (m + 1)) / FULL[1])); // strangers there may be
          // both ends may be off: the line through all is not
          for (let k = i + 1; k < j && spare >= 0; k++) if (off(row.from, row.d, xs[k]) > 2 * tol) spare -= 1;
          if (spare < 0) continue;
          let at = trim(row.d, 2 * tol, fits(row.from, row.d, 2 * tol, xs));
          for (let pass = 0; pass < 2 && at.length >= LINES; pass++) { // the second without the strangers of the first
            row = through(at[0], row.d, at);
            at = trim(row.d, tol, fits(row.from, row.d, tol, xs));
          }
          if ((!best || at.length > best.at.length || (at.length === best.at.length && row.d > best.spacing)) && isRow(row.d, tol, rasters, at, xs.length)) best = { spacing: row.d, at };
        }
      }
    }
    return best;
  }

  // ---- the lines of a spectrum, look by look -----------------------------------------------------------
  /** The bins of the display a bare line may fill: one more than its lobe, since it may stand between two. */
  const bareBins = (frame) => 1 + Math.ceil((LOBE * frame.bins) / frame.fft);

  /** Follows the lines of one tuning; a new tuning needs a new one. */
  function lines() {
    let tracks = [];
    let looks = 0;

    function measure(frame, under, t) {
      const c = Math.round(t.bin);
      let top = Math.max(0, c - 2);
      for (let i = top; i <= Math.min(frame.bins - 1, c + 2); i++) if (frame.db[i] > frame.db[top]) top = i;
      const up = frame.db[top] - under[top];
      const there = up >= KEEP_DB;
      t.n += 1;
      const share = 1 / Math.min(t.n, MEMORY);
      t.present += ((there ? 1 : 0) - t.present) * share;
      if (!there) return;
      // what stands beside a line falls to the noise at once; modulation is what does not
      const edge = frame.db[top] - Math.max(6, Math.min(20, 0.6 * up));
      let wide = 1;
      for (let i = top - 1; i >= 0 && frame.db[i] >= edge; i--) wide += 1;
      for (let i = top + 1; i < frame.bins && frame.db[i] >= edge; i++) wide += 1;
      t.wide += ((wide > bareBins(frame) ? 1 : 0) - t.wide) * share;
      const d = top - t.bin;
      t.bin += d * share;
      t.scatter += (d * d - t.scatter) * share;
    }
    /** Whether a bin is the highest of those beside it, the first of as high ones. */
    function tops({ db, bins }, b) {
      for (let i = Math.max(0, b - APART); i <= Math.min(bins - 1, b + APART); i++) if (i < b ? db[i] >= db[b] : db[i] > db[b]) return false;
      return true;
    }
    function look(frame) {
      const under = g.WaveglassFloor.bins(frame); // the noise does not stand equally high all along a band
      for (let b = 0; b < frame.bins; b++) {
        if (frame.db[b] - under[b] < ENTER_DB || Math.abs(b - frame.bins / 2) <= 1) continue; // the radio's own spike is in the middle
        if (tops(frame, b) && !tracks.some((t) => Math.abs(t.bin - b) <= 3)) tracks.push({ bin: b, n: 0, present: 0, wide: 0, scatter: 0 });
      }
      for (const t of tracks) measure(frame, under, t);
      tracks = tracks.filter((t) => t.n < READINGS || t.present >= 0.5); // it came and went: no line
      looks += 1;
    }
    function rows(frame, { rasters = [], anyWidth = false, skip = () => false } = {}) {
      const bin = frame.rate / frame.bins;
      const hz = (t) => Math.round(frame.freq - frame.rate / 2 + (t.bin + 0.5) * bin);
      const tol = Math.round(OFF_BINS * bin);
      const clear = rasters.filter((r) => r >= CLEAR * tol);
      const fine = rasters.filter((r) => r > 0 && r < CLEAR * tol);
      let xs = tracks.filter((t) => t.n >= READINGS && t.present >= ALWAYS && t.scatter <= HELD_BINS ** 2 && (anyWidth || t.wide <= WIDE) && !skip(hz(t)))
        .sort((a, b) => b.n - a.n).slice(0, MOST).map(hz).sort((a, b) => a - b);
      const all = [];
      for (let row = find(xs, tol, clear); row; row = find(xs, tol, clear)) {
        const { at } = row;
        all.push({ ...row, fine: fine.filter((r) => onRaster(r, tol, at)) });
        xs = xs.filter((x) => !at.includes(x));
      }
      return all;
    }
    return { look, rows, settled: () => looks >= READINGS };
  }
  g.WaveglassEvenRow = { find, off, isRow, lines, bareBins, READINGS };
})(globalThis);

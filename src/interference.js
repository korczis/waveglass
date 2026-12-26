// Which lines of the spectrum look like interference, and why. A switching supply or a USB cable puts a row
// of lines on the air: evenly spaced, always there, and nothing on any of them. The detector (src/stations.js)
// asks only for a level, so it takes each for a transmitter. No DOM, no clock: it counts readings.
//
//   const lines = WaveglassInterference.create()
//   lines.read(frame, { step, occupied, named })   one look; `named(hz)` says that a known station is there
//   lines.at(hz, reach)   what stands there: null, or { spacing, lines, coarse }: one of so many `lines`,
//                         `spacing` Hz apart. `coarse`: an even row, but the display is too coarse to
//                         tell a bare line from a modulated one, so it is not called interference
//   lines.rows()          every row: [{ spacing, coarse, at: [Hz], bin }]
//   lines.split(signals, reach)   { air, lines }: the signals ([{ at: Hz }]) that may be somebody, and those that look
//                         like interference, for a count that leaves these out and says so
//   lines.judged()        whether it has looked long enough to say anything
//   WaveglassInterference.why(row)   the evidence in English, as the server says it to a program
//
// The server judges by the same rule (native/core/interference.rs): test/interference-cases.json holds the two together.
// All of this is asked for together, and one alone says nothing: a steady carrier may be a transmitter, and
// real channels stand evenly too. At least LINES lines fit one spacing; each was there in nearly every look
// of the last seconds, held its place and was never wider than a bare line is; no known station is among them; and
// the row does not follow a channel raster, whatever the radio's own frequency error, since a data or a
// control channel may be always on. It judges what the display shows, a bin at a time: what is inside a
// bin (a slow keying, a narrow shift) it cannot see.
// Finding the row is src/even-row.js; here stands only what a list may call a station. A stranger that happens to
// stand on a place of a row is taken with it.
(function (g) {
  const { find } = g.WaveglassEvenRow;
  const READINGS = 50;    // before anything is said of a line: five seconds
  const ALWAYS = 0.95;    // of the looks a line stood in
  const WIDE = 0.1;       // of the looks it may seem wider in: noise beside a weak line
  const OFF_BINS = 1.25;  // how far from its place in the row a line's mean may be: half a bin for the bin itself, and
                          // what a free-running supply wanders. The row this was made for needs 1.02 (test/even-row.test.mjs)
  const HELD_BINS = 1;    // how much its place may scatter from look to look
  const CLEAR = 4;        // and a raster so many times OFF_BINS, or any row would fit it
  const LOBE = 5;         // transform bins a bare line fills 20 dB down: the window's own width (Blackman-Harris)
  const SHOWS = 2;        // bins a channel must be wider than a bare line, or it shows no modulation
  const RASTERS = [12500, 25000, 100000]; // Hz: the usual ones, besides the band's own step
  const ENTER_DB = 8;     // a line is followed from here (src/stations.js)
  const KEEP_DB = 6;      // and is there while it stands so high
  const EVERY = 5;        // looks between two searches
  const MOST = 24;        // lines searched, the most lasting first
  const MEMORY = 100;     // looks a mean reaches back

  /** The bins of the display a bare line may fill: one more than its lobe, since it may stand between two. */
  const bareBins = (frame) => 1 + Math.ceil((LOBE * frame.bins) / frame.fft);

  function create() {
    let place = '';
    let tracks = [];
    let looks = 0;
    let found = [];

    function follow(frame, t) {
      const c = Math.round(t.bin);
      let top = Math.max(0, c - 2);
      for (let i = top; i <= Math.min(frame.bins - 1, c + 2); i++) if (frame.db[i] > frame.db[top]) top = i;
      const up = frame.db[top] - frame.floor;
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
    function search(frame, { step, occupied, named }) {
      const bin = frame.rate / frame.bins;
      const hz = (t) => Math.round(frame.freq - frame.rate / 2 + (t.bin + 0.5) * bin);
      const tol = Math.round(OFF_BINS * bin);
      const rasters = [...new Set([step, ...RASTERS])].filter((r) => r >= CLEAR * tol);
      const coarse = occupied < (bareBins(frame) + SHOWS) * bin;
      let xs = tracks.filter((t) => t.n >= READINGS && t.present >= ALWAYS && t.scatter <= HELD_BINS ** 2 && (coarse || t.wide <= WIDE) && !named(hz(t)))
        .sort((a, b) => b.n - a.n).slice(0, MOST).map(hz).sort((a, b) => a - b);
      found = [];
      for (let row = find(xs, tol, rasters); row; row = find(xs, tol, rasters)) {
        found.push({ ...row, coarse, bin });
        const { at } = row;
        xs = xs.filter((x) => !at.includes(x));
      }
    }
    function read(frame, view) {
      const key = [frame.freq, frame.rate, frame.fft, frame.bins, view.step, view.occupied, frame.simulated].join();
      if (key !== place) { place = key; tracks = []; looks = 0; found = []; }
      const at = (hz) => ((hz - (frame.freq - frame.rate / 2)) * frame.bins) / frame.rate - 0.5;
      for (const p of frame.peaks) {
        const b = at(p.hz);
        if (p.db - frame.floor >= ENTER_DB && !tracks.some((t) => Math.abs(t.bin - b) <= 3)) tracks.push({ bin: b, n: 0, present: 0, wide: 0, scatter: 0 });
      }
      for (const t of tracks) follow(frame, t);
      tracks = tracks.filter((t) => t.n < READINGS || t.present >= 0.5); // it came and went: no line
      looks += 1;
      if (looks % EVERY === 0) search(frame, view);
    }
    const rows = () => found;
    const judged = () => looks >= READINGS;
    /** The line nearest to `hz` within `reach`; a row beside another signal says nothing of that signal. */
    function noteAt(hz, reach) {
      const near = found.flatMap((r) => r.at.map((x) => ({ r, off: Math.abs(x - hz) }))).sort((a, b) => a.off - b.off)[0];
      return near && near.off <= reach ? { spacing: near.r.spacing, lines: near.r.at.length, coarse: near.r.coarse } : null;
    }
    function split(signals, reach) {
      const bare = (s) => { const n = noteAt(s.at, reach); return !!n && !n.coarse; };
      return { air: signals.filter((s) => !bare(s)), lines: signals.filter(bare) };
    }
    return { read, rows, judged, split, at: noteAt };
  }
  function why({ spacing, coarse, at, bin }) {
    const khz = (hz) => (Math.round(hz / 100) / 10).toFixed(1);
    const row = `${at.length} steady lines ${khz(spacing)} kHz apart`;
    const bins = `bins of ${khz(bin)} kHz`;
    return coarse ? `${row}; ${bins} are too coarse to show modulation: cannot tell` : `${row}, none wider than a bare line in ${bins}: looks like interference`;
  }
  g.WaveglassInterference = { create, why, OFF_BINS, READINGS };
})(globalThis);

// Which lines of the spectrum look like interference, and why. A switching supply or a USB cable puts a row
// of lines on the air: evenly spaced, always there, and nothing on any of them. The detector (src/stations.js)
// asks only for a level, so it takes each for a transmitter. No DOM, no clock: it counts readings.
//
//   const lines = WaveglassInterference.create()
//   lines.read(frame, { bands, step, occupied, named })   one look; `named(hz)` says that a known station is there
//   WaveglassInterference.plan(bands)   server/bands.json as `bands`: [{ step, from, to }], Hz
//   WaveglassInterference.rasters(bands, frame, step)   the channel rasters there: of the bands in view,
//                         of the receiver (`step`) and the usual ones. The dial's own step is
//                         none: what a line is does not depend on how somebody tunes
//   lines.at(hz, reach)   what stands there: null, or { spacing, lines, coarse }: one of so many `lines`,
//                         `spacing` Hz apart. `coarse`: an even row, but the display is too coarse to
//                         tell a bare line from a modulated one, or its places from a channel raster, so it is
//                         not called interference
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
// This is a rule of the receiver and not signal processing: it reads no spectrum. Measuring the lines and finding the
// row is src/even-row.js; here stands what a list may call a station: that a named one never counts, which channel
// rasters are never marked, whether this dial could show modulation at all, and what is said of it. A stranger that happens to
// stand on a place of a row is taken with it.
(function (g) {
  const { lines: follow, bareBins } = g.WaveglassEvenRow;
  const SHOWS = 2;        // bins a channel must be wider than a bare line, or it shows no modulation
  const RASTERS = [12500, 25000, 100000]; // Hz: the usual ones, besides the bands' own
  const EVERY = 5;        // looks between two searches

  const plan = (bands) => bands.map((b) => {
    const edges = [...b.parts.flatMap((p) => [p.from, p.to]), ...b.plan.map((c) => c.mhz)];
    if (!edges.length) edges.push(b.mhz);
    return { step: b.step, from: Math.round(Math.min(...edges) * 1e6), to: Math.round(Math.max(...edges) * 1e6) };
  });
  function rasters(bands, { freq, rate }, step) {
    const here = bands.filter((b) => b.from <= freq + rate / 2 && b.to >= freq - rate / 2);
    return [...new Set([step, ...here.map((b) => b.step), ...RASTERS])];
  }

  /** Whether a row may be channels the display is too coarse to show: `fine` are the rasters it may stand on. In a
   *  band only the band's own counts; where no band is known, nor what is sent there, the usual ones do. */
  function maybeChannels(bands, { at, fine }) {
    const own = bands.filter((b) => at.some((x) => x >= b.from && x <= b.to)).map((b) => b.step);
    return fine.some((r) => (own.length ? own : RASTERS).includes(r));
  }

  function create() {
    let place = '';
    let lines = follow();
    let looks = 0;
    let found = [];

    function read(frame, view) {
      const key = [frame.freq, frame.rate, frame.fft, frame.bins, view.step, view.occupied, frame.simulated].join();
      if (key !== place) { place = key; lines = follow(); looks = 0; found = []; }
      lines.look(frame);
      looks += 1;
      if (looks % EVERY) return;
      const bin = frame.rate / frame.bins;
      const coarse = view.occupied < (bareBins(frame) + SHOWS) * bin;
      found = lines.rows(frame, { rasters: rasters(view.bands, frame, view.step), anyWidth: coarse, skip: view.named })
        .map((r) => ({ spacing: r.spacing, at: r.at, coarse: coarse || maybeChannels(view.bands, r), bin }));
    }
    const rows = () => found;
    const judged = () => lines.settled();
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
    return coarse ? `${row}; ${bins} are too coarse to tell them from channels: cannot tell` : `${row}, none wider than a bare line in ${bins}: looks like interference`;
  }
  g.WaveglassInterference = { create, plan, rasters, why };
})(globalThis);

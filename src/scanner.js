// The scan: from one transmission to the next, through the whole band. No DOM, no clock of its own.
//
//   const scan = WaveglassScanner.create({ now })
//   scan.start(band)              scan.stop()              scan.skip()   never this one again
//   scan.step(view)               once a reading; what to do, or null:
//                                 { listen: hz } or { freq: hz, listen: hz } for the next window
//   scan.state()                  { on, hz, looking }
//
// The radio sees its whole window at once, so the scan never waits on an empty channel: it goes
// straight to who transmits. It stays while they do, waits a moment for the answer, and moves on;
// from one that never stops it moves after the band's `stay`. A band wider than the window is
// walked window by window. A tune by anybody else ends the scan.
(function (g) {
  const HANG_MS = 2500; // after the last word, for the reply
  const LOOK_MS = 3000; // in a new window, before it counts as empty

  /** The windows that cover the band, lowest first, each { freq: its centre, from: where its part
   *  begins }; none when the band fits in one. */
  function windows(band, rate) {
    const edges = [...band.parts.flatMap((p) => [p.from, p.to]), ...band.plan.map((c) => c.mhz)].map((m) => m * 1e6);
    if (!edges.length) return [];
    const [lo, hi] = [Math.min(...edges), Math.max(...edges)];
    const count = Math.ceil((hi - lo) / (2 * g.WaveglassPan.reach(rate) - 1000)); // the centre is rounded to a kHz, and the edge must stay in reach
    if (count < 2) return [];
    const stride = (hi - lo) / count;
    return Array.from({ length: count }, (_, i) => ({ freq: Math.round((lo + stride * (i + 0.5)) / 1000) * 1000, from: Math.round(lo + stride * i) }));
  }
  function create({ now = () => Date.now() } = {}) {
    let on = false;
    let band = null;
    let target = null; // where the scan put the dial
    let pos = 0;       // the next one lies above this
    let since = 0;
    let quiet = null;
    let looking = false;
    const skipped = new Set();

    const near = (a, b) => Math.abs(a - b) < Math.max(band.width, band.step) * 0.75;
    function heard({ channels, signals }) {
      const planned = channels.filter((c) => c.planned && c.open).map((c) => c.hz);
      const rest = signals.filter((s) => s.live && !planned.some((hz) => near(hz, s.hz))).map((s) => s.hz);
      return [...planned, ...rest].filter((hz) => ![...skipped].some((x) => near(x, hz))).sort((a, b) => a - b);
    }
    function go(hz, more) {
      [target, pos, since, quiet] = [hz, hz, now(), null];
      looking = !!more;
      return { ...more, listen: hz };
    }
    function step(view) {
      if (!on) return null;
      if (target !== null && view.dial !== target) { on = false; return null; }
      const t = now();
      const open = heard(view);
      const wide = windows(band, view.rate);
      if (looking) {
        // a new window is read once the radio has settled there, and left once nobody showed up
        if (!view.settled || (!open.some((hz) => hz > view.freq - view.rate / 2) && t - since < LOOK_MS)) return null;
      } else if (target !== null) {
        if (open.some((hz) => near(hz, target))) {
          quiet = null;
          if (t - since < band.stay * 1000) return null;
        } else {
          quiet = quiet === null ? t : quiet;
          if (t - quiet < HANG_MS && !skipped.has(target)) return null;
        }
      }
      const next = open.find((hz) => hz > pos && (looking || target === null || !near(hz, target)));
      if (next) return go(next);
      if (wide.length) {
        const { freq, from } = wide.find((w) => w.from > pos + 1) || wide[0];
        const move = go(from, { freq });
        pos = from - 1; // one that stands on the edge is still to come
        return move;
      }
      const first = open.find((hz) => target === null || !near(hz, target));
      return first ? go(first) : null;
    }
    return {
      step,
      start(b) { [on, band, target, pos, looking] = [true, b, null, 0, false]; skipped.clear(); },
      stop() { on = false; },
      skip() { if (on && target !== null && !looking) skipped.add(target); },
      state: () => ({ on, hz: on && !looking ? target : null, looking: on && (looking || target === null) }),
    };
  }
  g.WaveglassScanner = { create, windows, HANG_MS, LOOK_MS };
})(globalThis);

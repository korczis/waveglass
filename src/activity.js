// Who transmitted, where and for how long: one derived reading of the spectrum that every panel of
// a band's view shows. No DOM.
//
//   const act = WaveglassActivity.create({ now })
//   act.read(frame, band, signals)   once a frame: the band's planned channels, and a channel for
//                                    every other signal or strong peak heard
//   act.channels()   [{ hz, at, name, about, planned, seen, snr, open, last, looked, duty }] by frequency,
//                    those in the span; act.known() has those of the band outside it too (seen: false).
//                    at: where its strongest bin stands, Hz, which is what opened it and may be beside
//                    its middle
//   act.pulse()      the share of the band's part of the span in use, the most of each of the last
//                    120 seconds, oldest first
//   act.log()        [{ hz, at, name, from, to, snr }] newest first; to: null while it lasts
//   act.since()      when the band was opened
//   WaveglassActivity.strongest(frame, hz, width)   { at, db } of the strongest bin of a channel
//
// All of it stays while the centre or the rate moves within a band; a channel's share of the time
// (duty) is of the time the radio looked at it (looked, ms, of the last two minutes).
//
// It sees what the frames show: ten looks a second. A burst between two looks is not in it, and a
// duration is as exact as the looks are.
//
// Two channels in use side by side are told from one transmitter and its skirt by how far that skirt
// can reach: the window of the transform, whose length the frame says, and what a transmitter leaves
// beside its channel. A channel louder than that is in use itself; one that is not, or that the
// transform cannot tell from its neighbour, counts as silent. Channels wider than the gaps between
// them (Wi-Fi) are not judged one by one: a wide sender is found whole and given to the one channel
// whose middle is nearest to its own.
(function (g) {
  const OPEN_DB = 10;       // a channel opens this far above the noise
  const CLOSE_DB = 7;       // and closes below this
  const HANG_MS = 400;      // once it has stayed below for this long: speech pauses
  const WINDOW_MS = 120000; // what a duty cycle is measured over
  const GAP_MS = 1000;      // without a frame for longer, nobody looked
  const KEPT = 200;         // transmissions remembered
  const SMOOTH = 0.2;
  // What an 8-bit receiver makes of one strong carrier, as multiples of its distance from the centre:
  // its mirror image (I and Q are never quite equal) and the converter's odd harmonics, folded back.
  const ECHOES = [-1, -3, 5];
  const ECHO_DB = 18;       // how far below the carrier they stand at least
  // How far below a transmitter its own skirt stands (measured in test/activity.test.mjs, on frames
  // made from samples): nothing within the part of the channel its power fills, then the fall of the
  // window by the square of the bins of the transform, and never more than a transmitter keeps to.
  const FILLED = 0.28;      // of the channel's width, to each side of its middle
  const FALL_DB = 1.5;      // at one bin of the transform
  const MASK_DB = 25;       // for each channel's width of distance
  const DEEPEST_DB = 60;
  const RIPPLE_DB = 3;      // what one look's levels waver by
  // A sender in channels that overlap.
  const SENDER = 0.88;      // of the channel's width is what it fills: 17.6 of 20 MHz
  const WHOLE = 0.6;        // of the width: narrower is no sender of these channels
  const CUT = 0.4;          // or this much, where the span's end cuts it
  const WAVER_DB = 12;      // its lowest bin is no further below its highest

  /** Which of rows [{ top, core, open }] are in use themselves: the loudest first, each unless a
   *  louder one explains its level at its middle: one in use by the strongest of its levels, one that
   *  is not (it may hold what the transform cannot tell from its neighbour) by that at its own middle.
   *  spill(i, j): dB the skirt of i is down at j. */
  function lit(rows, spill) {
    const rank = (i) => rows[i].top + (rows[i].open ? RIPPLE_DB : 0); // of two alike the one that is on stays
    const louder = [];
    const on = rows.map(() => false);
    for (const j of rows.map((_, i) => i).filter((i) => rows[i].top >= CLOSE_DB).sort((i, k) => rank(k) - rank(i))) {
      on[j] = louder.every((i) => {
        const up = on[i] ? rows[i].top : rows[i].core;
        return rows[j].core >= up - DEEPEST_DB + RIPPLE_DB && rows[j].core >= up - spill(i, j) + RIPPLE_DB;
      });
      louder.push(j);
    }
    return on;
  }
  /** The middle of a sender that fills `full` and is seen from lo to hi; an end that is null lies
   *  outside the span. Null when both do. */
  function middle(lo, hi, full) {
    if (lo === null) return hi === null ? null : hi - full / 2;
    return hi === null ? lo + full / 2 : (lo + hi) / 2;
  }
  /** The bins from `half` below hz to `half` above it that the frame has: always the one at hz. */
  function ends(frame, hz, half) {
    const at = (f) => ((f - frame.freq + frame.rate / 2) * frame.bins) / frame.rate - 0.5;
    const mid = Math.max(0, Math.min(frame.bins - 1, Math.round(at(hz))));
    return [Math.max(0, Math.min(mid, Math.ceil(at(hz - half)))), Math.min(frame.bins - 1, Math.max(mid, Math.floor(at(hz + half))))];
  }
  /** The strongest bin inside the channel, without the radio's own spike at the centre. */
  function strongest(frame, hz, width) {
    const [a, b] = ends(frame, hz, width / 2);
    let top = { at: hz, db: -200 };
    for (let i = a; i <= b; i++) {
      if (Math.abs(i - frame.bins / 2) > 1 && frame.db[i] > top.db) top = { at: frame.freq - frame.rate / 2 + ((i + 0.5) * frame.rate) / frame.bins, db: frame.db[i] };
    }
    return top;
  }
  /** How long of the time since `since` the looks [[from, to]] lasted. */
  const looking = (looks, since) => looks.reduce((sum, [from, to]) => sum + Math.max(0, to - Math.max(from, since)), 0);

  /** The senders as wide as `width` in the levels `up` (dB over the noise): [{ at, peak, lo, hi, top }],
   *  `at` null for one wider than the span, `peak` its strongest bin. The loudest first, each whole before the next. */
  function senders(up, frame, width) {
    const n = frame.bins;
    const bin = frame.rate / n;
    const hz = (i) => frame.freq - frame.rate / 2 + i * bin;
    const gap = Math.ceil((width / 20) / bin);
    const rim = Math.ceil(n / 50);
    const NARROW = 1;
    const WIDE = 2;
    const done = new Uint8Array(n); // a narrow one inside a sender is stepped over
    for (let i = -1; i <= 1; i++) done[n / 2 + i] = NARROW;
    const order = Array.from(up.keys()).filter((i) => up[i] >= OPEN_DB).sort((i, j) => up[j] - up[i]);
    const found = [];
    for (const i of order) {
      if (done[i]) continue;
      const least = Math.max(CLOSE_DB, up[i] - WAVER_DB);
      const end = (step) => {
        let last = i;
        for (let k = i + step, miss = 0; k >= 0 && k < n && done[k] !== WIDE && miss <= gap; k += step) {
          if (done[k] === NARROW) continue;
          if (up[k] >= least) { last = k; miss = 0; } else miss += 1;
        }
        return last;
      };
      const [a, b] = [end(-1), end(1)];
      const [lo, hi] = [a <= rim ? null : hz(a), b >= n - 1 - rim ? null : hz(b + 1)];
      const wide = (b + 1 - a) * bin >= width * (lo === null || hi === null ? CUT : WHOLE);
      for (let k = a; k <= b; k++) done[k] = Math.max(done[k], wide ? WIDE : NARROW);
      if (wide) found.push({ at: middle(lo, hi, width * SENDER), peak: hz(i + 0.5), lo: hz(a), hi: hz(b + 1), top: up[i] });
    }
    return found;
  }

  function create({ now = () => Date.now() } = {}) {
    let place = '';
    let began = 0;
    let channels = new Map();
    let log = [];
    let pulse = [];
    let second = 0;
    let looks = [];     // [{ freq, rate, from, to }]: where the radio looked, and when
    let quiet = null;   // { key, floors }: the lowest noise of this tuning, at each place it is given at

    /** Of the bins inside the channel, without the radio's own spike at the centre: the strongest
     *  (top), the strongest at its middle (core), the middle of its power (at), and the ends of the
     *  bins `core` was read in. */
    function level(up, frame, c) {
      const bin = frame.rate / frame.bins;
      const low = frame.freq - frame.rate / 2;
      const [a, b] = ends(frame, c.hz, c.width / 2);
      const [p, q] = ends(frame, c.hz, c.width / 8);
      let [top, core, sum, power] = [0, 0, 0, 0];
      const spike = frame.bins / 2;
      for (let i = a; i <= b; i++) {
        if (Math.abs(i - spike) <= 1) continue;
        top = Math.max(top, up[i]);
        if (i >= p && i <= q) core = Math.max(core, up[i]);
      }
      // what is 20 dB down moves the middle by nothing
      for (let i = a; i <= b; i++) {
        if (up[i] < top - 20 || Math.abs(i - spike) <= 1) continue;
        const w = 10 ** (up[i] / 10);
        sum += w * (i + 0.5);
        power += w;
      }
      return { top, core, at: power ? low + (sum / power) * bin : c.hz, lo: low + p * bin, hi: low + (q + 1) * bin };
    }
    /** How far below transmitter `o` its skirt stands at the middle of channel `c`. */
    function spill(frame, o, c) {
      if (c.lo <= o.hi && o.lo <= c.hi) return 0; // no bin of the frame stands between them
      const far = (x) => Math.max(0, c.lo - x, x - c.hi);
      const bins = Math.max(0, Math.min(far(o.hz), far(o.at)) - o.width * FILLED) / (frame.rate / (frame.fft || frame.bins));
      return Math.min(FALL_DB * bins * bins, (MASK_DB * Math.abs(c.hz - o.hz)) / o.width, DEEPEST_DB);
    }
    /** Whether a peak is only the receiver's echo of a far stronger one. */
    function echo(frame, s) {
      return frame.peaks.some((p) => p.db - s.db >= ECHO_DB && ECHOES.some((k) => {
        const off = (s.hz - frame.freq - k * (p.hz - frame.freq)) / frame.rate;
        return Math.abs(off - Math.round(off)) * frame.bins <= Math.max(3, 1 + Math.abs(k)); // a harmonic wanders k times as far
      }));
    }
    function add(hz, name, about, planned, width, shared) {
      channels.set(hz, { hz, at: hz, name, about, planned, width, shared, snr: 0, open: null, below: 0, last: null, met: now() });
    }
    const inside = (v, hz) => Math.abs(hz - v.freq) < v.rate / 2;
    const view = () => looks[looks.length - 1];
    function start(band, t) {
      [began, channels, log, pulse, second, looks, quiet] = [t, new Map(), [], [], 0, [], null];
      const plan = band.plan.map((c) => ({ ...c, hz: Math.round(c.mhz * 1e6), width: c.width || band.width }));
      for (const c of plan) {
        const shared = plan.some((o) => o.width === c.width && o.hz !== c.hz && Math.abs(o.hz - c.hz) < c.width * 0.7);
        add(c.hz, c.name, c.about || '', true, c.width, shared);
      }
    }
    /** The look goes on, or a new one begins; whoever is out of sight now is on the air no more. */
    function look(frame, t) {
      const v = view();
      const gone = !v || t - v.to > GAP_MS;
      if (!gone && v.freq === frame.freq && v.rate === frame.rate) { v.to = t; return; }
      looks.push({ freq: frame.freq, rate: frame.rate, from: gone ? t : v.to, to: t });
      looks = looks.filter((x) => x.to > t - WINDOW_MS);
      for (const c of channels.values()) {
        if (!gone && inside(view(), c.hz)) continue;
        if (c.open) c.open.to = c.below || v.to;
        [c.open, c.below, c.snr] = [null, 0, 0];
      }
    }
    /** The frame with the noise under its channels (src/floor.js). Under channels as wide as the span a
     *  sender passes for the noise, so there it is the lowest since the tuning, place by place. */
    function noise(frame, shared) {
      const floors = g.WaveglassFloor.given(frame);
      const key = [frame.freq, frame.rate, JSON.stringify(frame.gain), floors.length].join();
      if (!quiet || quiet.key !== key) quiet = { key, floors };
      quiet.floors = quiet.floors.map((v, i) => Math.min(v, floors[i]));
      return shared ? { ...frame, floors: quiet.floors } : frame;
    }
    /** The share of the band's part of the span that is in use. */
    function use(up, frame, parts) {
      const bin = frame.rate / frame.bins;
      const at = (mhz) => (mhz * 1e6 - frame.freq + frame.rate / 2) / bin - 0.5;
      let [all, on, next] = [0, 0, 0]; // parts that overlap count once
      for (const [from, to] of parts.length ? parts.map((p) => [at(p.from), at(p.to)]).sort((a, b) => a[0] - b[0]) : [[0, frame.bins]]) {
        for (let i = Math.max(next, Math.ceil(from)); i < frame.bins && i <= to; i++) {
          all += 1;
          if (up[i] >= OPEN_DB && Math.abs(i - frame.bins / 2) > 1) on += 1;
          next = i + 1;
        }
      }
      return all ? on / all : 0;
    }
    /** Of each channel in sight, by its frequency: its level (snr, 0 when nobody uses it) and where its
     *  strongest bin stands (at). */
    function levels(up, frame, seen, width) {
      const own = new Map(seen.map((c) => [c.hz, { snr: 0, at: strongest(frame, c.hz, c.width).at }]));
      const shared = [...channels.values()].filter((c) => c.shared);
      const wide = shared.length ? senders(up, frame, width) : [];
      const rows = wide.map((w) => ({ hz: (w.lo + w.hi) / 2, at: (w.lo + w.hi) / 2, width, lo: w.lo, hi: w.hi, top: w.top, core: w.top, open: true }));
      for (const w of wide) {
        if (w.at === null) continue;
        const { hz } = shared.reduce((a, b) => (Math.abs(b.hz - w.at) < Math.abs(a.hz - w.at) ? b : a));
        if (own.has(hz) && w.top > own.get(hz).snr) own.set(hz, { snr: w.top, at: w.peak });
      }
      for (const c of seen) {
        if (c.shared || wide.some((w) => c.hz >= w.lo && c.hz <= w.hi)) continue;
        rows.push({ hz: c.hz, width: c.width, open: !!c.open, channel: true, ...level(up, frame, c) });
      }
      const on = lit(rows, (i, j) => spill(frame, rows[i], rows[j]));
      const used = rows.filter((_, i) => on[i]);
      for (const r of rows) {
        if (!r.channel || !used.includes(r)) continue;
        // beside a louder one the edge of the channel is that one's
        const beside = used.some((o) => o.top > r.top && Math.abs(o.hz - r.hz) < 1.5 * o.width);
        own.set(r.hz, beside ? { snr: r.core, at: strongest(frame, r.hz, r.width / 4).at } : { ...own.get(r.hz), snr: r.top });
      }
      return own;
    }
    function read(frame, band, signals) {
      const t = now();
      // outside every band there is no band to stay in: another place is another view
      const key = [band.id, band.width, band.plan.length, frame.simulated, ...(band.id ? [] : [frame.freq, frame.rate])].join();
      if (key !== place) { place = key; start(band, t); }
      look(frame, t);
      // one that nobody planned and nobody used for a whole window is nothing any more
      for (const [hz, c] of channels) if (!c.planned && !c.open && t - Math.max(c.last || 0, c.met) > WINDOW_MS) channels.delete(hz);
      const over = noise(frame, [...channels.values()].some((c) => c.shared));
      const under = g.WaveglassFloor.bins(over);
      const up = new Float64Array(frame.bins);
      for (let i = 0; i < up.length; i++) up[i] = Math.max(0, frame.db[i] - under[i]);
      const used = use(up, frame, band.parts || []);
      const s = Math.floor(t / 1000);
      if (s !== second) { second = s; pulse.push(used); pulse = pulse.slice(-WINDOW_MS / 1000); }
      else pulse[pulse.length - 1] = Math.max(pulse[pulse.length - 1], used);
      // The listed signals have lasted; a peak strong enough to open a channel needs no more proof, so
      // a burst seen in a single look is written down.
      const heard = signals.concat(frame.peaks.filter((p) => p.db - g.WaveglassFloor.at(over, p.hz) >= OPEN_DB));
      for (const s of heard) {
        const taken = [...channels.values()].some((c) => Math.abs(c.hz - s.hz) < Math.max(c.width, band.step));
        if (!taken && channels.size < KEPT + band.plan.length && !echo(frame, s)) add(s.hz, '', '', false, band.width, false);
      }
      const seen = [...channels.values()].filter((c) => inside(view(), c.hz));
      const own = levels(up, frame, seen, band.width);
      for (const c of seen) {
        const { snr, at } = own.get(c.hz);
        c.snr += (snr - c.snr) * (snr > c.snr ? 1 : SMOOTH); // up at once, down slowly: a burst is seen
        if (snr >= CLOSE_DB) c.below = 0; else c.below = c.below || t;
        if (!c.open || !c.below) c.at = at; // in a pause, and under the skirt of a louder neighbour, it is still who opened it
        if (!c.open && snr >= OPEN_DB) {
          c.open = { hz: c.hz, at, name: c.name, from: t, to: null, snr };
          log.unshift(c.open);
          log.length = Math.min(log.length, KEPT);
        } else if (c.open && c.below && t - c.below >= HANG_MS) {
          c.open.to = c.below;
          c.open = null;
        }
        if (c.open) {
          if (snr > c.open.snr) [c.open.snr, c.open.at] = [snr, at];
          c.last = t;
        }
      }
    }
    /** Of the last two minutes: how long the radio looked at a channel, and the share of it it was open. */
    function time(hz) {
      const end = view().to;
      const since = end - WINDOW_MS;
      const looked = looking(looks.filter((v) => inside(v, hz)).map((v) => [v.from, v.to]), since);
      const on = looking(log.filter((e) => e.hz === hz).map((e) => [e.from, e.to || end]), since);
      return { looked, duty: looked ? Math.min(1, on / looked) : 0 };
    }
    const known = () => [...channels.values()].sort((a, b) => a.hz - b.hz)
      .map((c) => ({ hz: c.hz, at: c.at, name: c.name, about: c.about, planned: c.planned, seen: inside(view(), c.hz), snr: c.snr, open: !!c.open, last: c.last, ...time(c.hz) }));
    return {
      read,
      known,
      channels: () => known().filter((c) => c.seen),
      log: () => log,
      pulse: () => pulse,
      since: () => began,
    };
  }

  // How often each level was seen at each frequency: columns of the span, rows of level, each cell
  // fading, so what is always there stands dark and what comes and goes leaves a trace.
  function density({ columns = 256, rows = 48, span = 60, fade = 0.985 } = {}) {
    const cells = new Float32Array(columns * rows);
    let place = '';
    return {
      columns, rows, span, cells,
      read(frame) {
        const key = [frame.freq, frame.rate].join();
        if (key !== place) { place = key; cells.fill(0); }
        for (let i = 0; i < cells.length; i++) cells[i] *= fade;
        const under = g.WaveglassFloor.bins(frame);
        for (let i = 0; i < frame.bins; i++) {
          const up = (frame.db[i] - (under[i] - 6)) / span;
          const row = Math.max(0, Math.min(rows - 1, Math.floor((1 - up) * rows)));
          cells[row * columns + Math.floor((i * columns) / frame.bins)] += columns / frame.bins;
        }
      },
      /** 0 to 1 of the darkest a cell can get. */
      share: (i) => cells[i] * (1 - fade),
    };
  }
  g.WaveglassActivity = { create, density, strongest, lit, middle, looking, OPEN_DB, HANG_MS, WINDOW_MS, KEPT };
})(globalThis);

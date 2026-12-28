// Who transmitted, where and for how long: one derived reading of the spectrum that every panel of
// a band's view shows. No DOM.
//
//   const act = WaveglassActivity.create({ now })
//   act.read(frame, band, signals)   once a frame: the band's planned channels in the span, and a
//                                    channel for every other signal or strong peak heard
//   act.channels()   [{ hz, at, name, about, planned, snr, open, last, duty }] by frequency; at: where its
//                    strongest bin stands, Hz, which is what opened it and may be beside its middle
//   act.pulse()      the share of the span in use, the most of each of the last 120 seconds, oldest first
//   act.log()        [{ hz, at, name, from, to, snr }] newest first; to: null while it lasts
//   WaveglassActivity.strongest(frame, hz, width)   { at, db } of the strongest bin of a channel
//
// It sees what the frames show: ten looks a second. A burst between two looks is not in it, and a
// duration is as exact as the looks are.
(function (g) {
  const OPEN_DB = 10;       // a channel opens this far above the noise
  const CLOSE_DB = 7;       // and closes below this
  const HANG_MS = 400;      // once it has stayed below for this long: speech pauses
  const WINDOW_MS = 120000; // what a duty cycle is measured over
  const KEPT = 200;         // transmissions remembered
  const SMOOTH = 0.2;
  // What an 8-bit receiver makes of one strong carrier, as multiples of its distance from the centre:
  // its mirror image (I and Q are never quite equal) and the converter's odd harmonics, folded back.
  const ECHOES = [-1, -3, 5];
  const ECHO_DB = 18;       // how far below the carrier they stand at least

  /** The strongest bin inside the channel, without the radio's own spike at the centre. */
  function strongest(frame, hz, width) {
    const bin = frame.rate / frame.bins;
    const lo = frame.freq - frame.rate / 2;
    const at = (f) => (f - lo) / bin - 0.5;
    const a = Math.max(0, Math.min(Math.round(at(hz)), Math.ceil(at(hz - width / 2))));
    const b = Math.min(frame.bins - 1, Math.max(Math.round(at(hz)), Math.floor(at(hz + width / 2))));
    let top = { at: hz, db: -200 };
    for (let i = a; i <= b; i++) if (Math.abs(i - frame.bins / 2) > 1 && frame.db[i] > top.db) top = { at: lo + (i + 0.5) * bin, db: frame.db[i] };
    return top;
  }

  function create({ now = () => Date.now() } = {}) {
    let place = '';
    let began = 0;
    let channels = new Map();
    let log = [];
    let pulse = [];
    let second = 0;

    /** Whether a peak is only the receiver's echo of a far stronger one. */
    function echo(frame, s) {
      return frame.peaks.some((p) => p.db - s.db >= ECHO_DB && ECHOES.some((k) => {
        const off = (s.hz - frame.freq - k * (p.hz - frame.freq)) / frame.rate;
        return Math.abs(off - Math.round(off)) * frame.bins <= Math.max(3, 1 + Math.abs(k)); // a harmonic wanders k times as far
      }));
    }
    function add(hz, name, about, planned) {
      channels.set(hz, { hz, at: hz, name, about, planned, snr: 0, open: null, below: 0, last: null, met: now() });
    }
    function read(frame, band, signals) {
      const t = now();
      const key = [band.id, band.width, band.plan.length, frame.freq, frame.rate, frame.simulated].join();
      if (key !== place) {
        [place, began, channels, log, pulse, second] = [key, t, new Map(), [], [], 0];
        const half = frame.rate / 2;
        for (const c of band.plan) {
          const hz = Math.round(c.mhz * 1e6);
          if (Math.abs(hz - frame.freq) < half) add(hz, c.name, c.about || '', true);
        }
      }
      // one that nobody planned and nobody used for a whole window is nothing any more
      for (const [hz, c] of channels) if (!c.planned && !c.open && t - Math.max(c.last || 0, c.met) > WINDOW_MS) channels.delete(hz);
      const under = g.WaveglassFloor.bins(frame);
      let used = 0;
      for (let i = 0; i < frame.bins; i++) if (frame.db[i] - under[i] >= OPEN_DB && Math.abs(i - frame.bins / 2) > 1) used += 1 / frame.bins;
      const s = Math.floor(t / 1000);
      if (s !== second) { second = s; pulse.push(used); pulse = pulse.slice(-WINDOW_MS / 1000); }
      else pulse[pulse.length - 1] = Math.max(pulse[pulse.length - 1], used);
      // The listed signals have lasted; a peak strong enough to open a channel needs no more proof, so
      // a burst seen in a single look is written down.
      const heard = signals.concat(frame.peaks.filter((p) => g.WaveglassFloor.above(frame, p) >= OPEN_DB));
      for (const s of heard) {
        const taken = [...channels.values()].some((c) => Math.abs(c.hz - s.hz) < Math.max(band.width, band.step));
        if (!taken && channels.size < KEPT + band.plan.length && !echo(frame, s)) add(s.hz, '', '', false);
      }
      const tops = new Map([...channels.values()].map((c) => [c.hz, strongest(frame, c.hz, band.width)]));
      const levels = new Map([...tops].map(([hz, { db }]) => [hz, Math.max(0, db - g.WaveglassFloor.at(frame, hz))]));
      // a carrier's skirt reaches the channels beside it: only the strongest of neighbours opens
      const reach = Math.max(band.step, (3 * frame.rate) / frame.bins) * 1.01;
      const top = (hz, snr) => ![...levels].some(([x, up]) => up > snr && Math.abs(x - hz) <= reach);
      for (const c of channels.values()) {
        const snr = levels.get(c.hz);
        c.snr += (snr - c.snr) * (snr > c.snr ? 1 : SMOOTH); // up at once, down slowly: a burst is seen
        if (snr >= CLOSE_DB) c.below = 0; else c.below = c.below || t;
        // in a pause, and under the skirt of a louder neighbour, it is still who opened it
        if (!c.open || (!c.below && top(c.hz, snr))) c.at = tops.get(c.hz).at;
        if (!c.open && snr >= OPEN_DB && top(c.hz, snr)) {
          c.open = { hz: c.hz, at: c.at, name: c.name, from: t, to: null, snr };
          log.unshift(c.open);
          log.length = Math.min(log.length, KEPT);
        } else if (c.open && c.below && t - c.below >= HANG_MS) {
          c.open.to = c.below;
          c.open = null;
        }
        if (c.open) {
          if (snr > c.open.snr) [c.open.snr, c.open.at] = [snr, c.at];
          c.last = t;
        }
      }
    }
    /** The share of the last two minutes, or of the time since the band was opened, a channel was open. */
    function duty(hz, t) {
      const from = Math.max(began, t - WINDOW_MS);
      const on = log.filter((e) => e.hz === hz).reduce((sum, e) => sum + Math.max(0, (e.to || t) - Math.max(e.from, from)), 0);
      return t > from ? Math.min(1, on / (t - from)) : 0;
    }
    return {
      read,
      channels() {
        const t = now();
        return [...channels.values()].sort((a, b) => a.hz - b.hz)
          .map((c) => ({ hz: c.hz, at: c.at, name: c.name, about: c.about, planned: c.planned, snr: c.snr, open: !!c.open, last: c.last, duty: duty(c.hz, t) }));
      },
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
  g.WaveglassActivity = { create, density, strongest, OPEN_DB, HANG_MS, WINDOW_MS, KEPT };
})(globalThis);

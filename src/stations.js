// The stations on the air, as every part of the page shows them: one derived reading of each
// frame, no DOM. The signal list, the spectrum's labels, the now-playing card and the memories all
// read a station's name here, so they cannot disagree.
//
//   const air = WaveglassStations.create({ now })
//   air.hear(frame)              what this frame says: the server's stations, and the RDS of the
//                                channel it demodulated, at the frequency it was demodulated at
//   air.at(hz)                   { hz, name, pi, pty, rt, at } or null
//   air.signals(frame, o)        the signals in view, lowest frequency first, each with its station
//   air.settled()                false for the first moment of a band, when no signal is listed yet
//
// Frames come ten a second and a weak signal crosses the detector's threshold many times a minute.
// The rows must not: a signal enters once it has stood a moment, stays a while after its last
// reading (longer each time it came back; a named one for good), keeps its channel while its peak wanders beside it, and its level moves when it moved.
// A band's first signals come together: a known name would otherwise stand first and be pushed down
// by its neighbours a moment later.
(function (g) {
  const RASTER = 100000; // the server's (native/stations.rs STEP_HZ): broadcast channels stand on it
  const ENTER = 5;          // readings before a signal gets a row
  const SETTLE = 8;         // readings of a new band before its first rows, all at once
  const ENTER_DB = 8;       // and how far above the noise it must stand; the detector's 6 dB keep it
  const LIVE_MS = 3000;     // a row is dimmed when it was not heard for so long; how long it stays: src/steady.js
  const KEEP = 0.75;        // of a step: how far a peak may wander and still be the same row
  const MOVE = 0.6;         // of a step: how far its average must be before a shown row changes channel
  const SMOOTH = 0.15;      // of each new level that reaches the shown one
  const DEAD_DB = 0.8;      // a shown level moves once the smoothed one is this far from it
  const CONFIRM_S = 0.75;   // a name this page heard itself counts once it stood this long
  // The tuning grid: a step, and where it starts. CB's channels stand 10 kHz apart at 26.965, 26.975,
  // so a grid that starts at zero meets none of them (proofs/Waveglass/Raster.lean).
  const snap = (hz, step, from = 0) => Math.round((hz - from) / step) * step + from;
  /** The nearest place of the grid strictly above (`dir` 1) or below (-1). */
  const next = (hz, step, from, dir) => (dir > 0 ? Math.floor((hz - from) / step) + 1 : Math.ceil((hz - from) / step) - 1) * step + from;
  /** Where the grid of a band starts: the place its channels share on this step, zero when they share none. */
  function origin(plan, step) {
    const rest = new Set((plan || []).map((c) => Math.round(c.mhz * 1e6) % step));
    return rest.size === 1 ? [...rest][0] : 0;
  }

  function create({ now = () => Date.now() } = {}) {
    let heard = new Map();
    let shown = new Map();
    let simulated = null;
    const steady = g.WaveglassSteady();
    let band = '';
    let looks = 0; // readings of this band

    // The name that stood longest, as the server's own store decides it (native/stations.rs).
    function standing(own, ps, t) {
      const names = new Map(own.names);
      if (ps) names.set(ps, (names.get(ps) || 0) + (own.ps === ps ? Math.min(0.5, t - own.at) : 0));
      const [name, stood] = [...names].sort((a, b) => b[1] - a[1])[0] || [null, 0];
      return { names, name: stood >= CONFIRM_S ? name : null };
    }
    function hear(frame) {
      if (frame.simulated !== simulated) { simulated = frame.simulated; heard = new Map(); shown = new Map(); steady.forget(); }
      for (const s of frame.stations || []) heard.set(s.hz, s);
      // a page that demodulates by itself hears what the server does not
      const rds = frame.channel && frame.channel.rds;
      if (!rds || !rds.pi || (frame.stations || []).some((s) => s.hz === frame.listen)) return;
      const t = now() / 1000;
      const was = heard.get(frame.listen);
      const own = was && was.pi === rds.pi ? was : { pty: 0, rt: '', at: t };
      const ps = (rds.ps || '').trim();
      heard.set(frame.listen, { hz: frame.listen, pi: rds.pi, pty: rds.pty || own.pty, rt: (rds.rt || '').trim() || own.rt,
        at: t, ps, ...standing(own, ps, t) });
    }
    const at = (hz) => heard.get(hz) || heard.get(snap(hz, RASTER)) || null;

    // Detected peaks as signals: a peak within half a channel of a stronger one is that station's
    // own lobe or sideband (a WFM station is 200 kHz wide and its pilot and RDS sidebands reach
    // past the next 100 kHz step), so it folds into it; then each takes the row it wanders from,
    // or the channel step nearest to it, which its average may still correct.
    function signals(frame, { step, occupied, from = 0 }) {
      const half = occupied / 2;
      const key = [frame.freq, frame.rate, step, occupied, from].join();
      if (key !== band) { band = key; shown = new Map(); looks = 0; }
      looks += 1;
      const t = now();
      const kept = [];
      for (const p of [...frame.peaks].sort((a, b) => b.db - a.db)) {
        const row = [...shown.values()].find((s) => Math.abs(s.hz - p.hz) < step * KEEP && !kept.some((k) => k.hz === s.hz));
        const hz = row ? row.hz : snap(p.hz, step, from);
        if (kept.some((k) => Math.abs(k.at - p.hz) < half || Math.abs(k.hz - hz) < half)) continue;
        kept.push({ hz, at: p.hz, db: p.db, snr: g.WaveglassFloor.above(frame, p) });
      }
      for (const k of kept) {
        const s = shown.get(k.hz);
        if (!s && k.snr < ENTER_DB) continue;
        if (!s) { shown.set(k.hz, { ...k, level: Math.round(k.snr), count: 1, seen: t, in: false }); continue; }
        for (const f of ['at', 'db', 'snr']) s[f] += (k[f] - s[f]) * Math.max(SMOOTH, 1 / (s.count + 1)); // a plain mean at first
        if (Math.abs(s.snr - s.level) > DEAD_DB) s.level = Math.round(s.snr);
        s.count += 1;
        s.in = s.in || (s.count >= ENTER && s.snr >= ENTER_DB); // in for good, by its average and not one peak
        s.seen = t;
      }
      // One reading of a flat or weak carrier can lie a step off, so the average names the channel:
      // freely until the row is shown, and afterwards only when it stands clearly in the next one.
      for (const [hz, s] of [...shown]) {
        const right = snap(s.at, step, from);
        if (right === hz || (s.in && Math.abs(s.at - hz) < step * MOVE)) continue;
        shown.delete(hz);
        if (!shown.has(right)) shown.set(right, { ...s, hz: right });
      }
      for (const [hz, s] of shown) {
        const named = at(hz) && at(hz).name;
        const beside = s.seen !== t && kept.some((k) => Math.abs(k.hz - hz) < half); // one station, not two
        if (beside || (s.seen !== t && !s.in) || (!named && steady.gone(hz, t - s.seen))) shown.delete(hz);
      }
      if (!settled()) return [];
      return [...shown.values()].filter((s) => s.in || (at(s.hz) || {}).name).sort((a, b) => a.hz - b.hz)
        .map((s) => ({ ...s, live: t - s.seen < LIVE_MS, station: at(s.hz) }));
    }
    const settled = () => looks >= SETTLE;
    return { hear, at, signals, settled };
  }

  // The scale of the level axis: whole tens, moved only when the band no longer fits or has left
  // more than a step empty, so the curve does not breathe with the noise.
  function scale(was, floor, top) {
    const want = [Math.floor((floor - 8) / 10) * 10, Math.ceil((Math.max(top, floor + 30) + 4) / 10) * 10 || 0];
    if (!was) return want;
    const min = floor - 3 < was[0] || want[0] - was[0] > 10 ? want[0] : was[0];
    const max = top + 1 > was[1] || was[1] - want[1] > 10 ? want[1] : was[1];
    return [min, max];
  }
  g.WaveglassStations = { create, snap, next, origin, scale, RASTER, ENTER, SETTLE };
})(globalThis);

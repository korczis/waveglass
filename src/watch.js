// What came and went on a band while somebody watched: the digest of the tool watch, as
// native/server/watch.rs makes it. test/watch-cases.json holds both to the same answers.
(function (g) {
  const MOST = 24; // signals told, the strongest first
  const WANDER = 4; // bins a peak may wander and still be the same signal
  const SWING = 150000; // Hz a named station's peak may swing with its sound; another transmitter of that name is further
  const near = (v, places) => (Math.sign(v) * Math.round(Math.abs(v) * 10 ** places)) / 10 ** places || 0;

  function create() {
    let s;
    const fresh = (retuned) => { s = { retuned, frames: 0, signals: [] }; };
    fresh(false);
    return {
      /** The next frame. One of another tuning starts again: signals of two bands are not one answer. */
      take(f) {
        if (s.frames && (f.freq !== s.freq || f.rate !== s.rate)) fresh(true);
        s.lowest = s.frames ? Math.min(s.lowest, f.floor) : f.floor;
        s.highest = s.frames ? Math.max(s.highest, f.floor) : f.floor;
        [s.freq, s.rate, s.simulated] = [f.freq, f.rate, f.simulated];
        s.frames += 1;
        for (const p of f.peaks) {
          let one = s.signals.find((x) => Math.abs(x.hz - p.hz) <= (p.name && p.name === x.station ? SWING : WANDER * f.rbw));
          if (!one) s.signals.push(one = { hz: p.hz, db: p.db, above: g.WaveglassFloor.above(f, p), frames: 0, last: 0, station: null });
          if (one.last !== s.frames) { one.last = s.frames; one.frames += 1; }
          if (p.db > one.db) [one.hz, one.db] = [p.hz, p.db];
          one.above = Math.max(one.above, g.WaveglassFloor.above(f, p));
          if (p.name) one.station = p.name;
        }
      },
      told() {
        const all = [...s.signals].sort((a, b) => b.db - a.db || a.hz - b.hz);
        return { centre_mhz: s.freq / 1e6, span_mhz: s.rate / 1e6, simulated: s.simulated, frames: s.frames, retuned: s.retuned,
          floor_dbfs: { lowest: near(s.lowest, 1), highest: near(s.highest, 1) },
          signals: all.slice(0, MOST).map((x) => ({ mhz: near(x.hz / 1e6, 4), dbfs: near(x.db, 1), above_floor_db: near(x.above, 1),
            present_percent: near((100 * x.frames) / s.frames, 0), station: x.station })),
          more: Math.max(0, all.length - MOST) };
      },
    };
  }
  g.WaveglassWatch = { create };
})(globalThis);

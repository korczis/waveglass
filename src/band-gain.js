// The gain a band asks for (`gain` of bands/<id>.rhai): dB for the gain stages of drivers/*.json, by their
// ids. A stage the radio has not is left out, a number past what it has is its most, and the steps are the
// radio's. Only stages are named here: a switch, which may power an antenna or an amplifier, never moves.
//
//   wanted(band, stages)     { <stage>: dB } of this radio; stages are its limits.gains
//   change({ band, stages, now, kept, own })   when another band opens: { gains, kept }
//          gains  what to tune, {} for nothing          now   the gains in force
//          kept   { set, was }: what a band set and what stood before it; null when no band did
//          own    the stages a link sets itself: they are its own
// A band without a gain gets back what stood before the last one, stage by stage, where no hand moved it since.
(function (g) {
  const wanted = (band, stages) => Object.fromEntries(stages.filter((s) => band && band.gain && s.id in band.gain).map((s) => {
    const db = Math.max(s.min, Math.min(s.max, band.gain[s.id]));
    return [s.id, s.min + Math.floor((db - s.min) / s.step) * s.step];
  }));
  function change({ band, stages, now, kept, own = {} }) {
    const still = kept ? Object.keys(kept.set).filter((id) => now[id] === kept.set[id]) : [];
    const was = Object.fromEntries(still.map((id) => [id, kept.was[id]]));
    const set = Object.fromEntries(Object.entries(wanted(band, stages)).filter(([id]) => !(id in own)));
    const ids = Object.keys(set);
    if (!ids.length) return { gains: Object.fromEntries(Object.entries(was).filter(([id]) => !(id in own))), kept: null };
    return { gains: set, kept: { set, was: Object.fromEntries(ids.map((id) => [id, id in was ? was[id] : now[id]])) } };
  }
  g.WaveglassBandGain = { wanted, change };
})(globalThis);

// The gain a band asks for (`gain` of bands/<id>.rhai): dB for the gain stages of drivers/*.json, by their
// ids. A stage the radio has not is left out, a number past what it has is its most, and the steps are the
// radio's. Only stages are named here: a switch, which may power an antenna or an amplifier, never moves.
//
//   wanted(band, stages)     { <stage>: dB } of this radio; stages are its limits.gains
//   change({ band, stages, now, kept, own })   when another band opens: { gains, kept }
//          gains  what to tune, {} for nothing          now   the gains in force
//          kept   { set, was }: what a band set and what stood before it; null when no band did
//          own    the stages a link sets itself: they are its own. One it sets as the band did stays the band's:
//                 it is the address of this page, loaded again
//   standing(kept, now)      what of `kept` still stands: a stage somebody moved is that hand's; null for none
//   found(band, stages, now)     the same for a radio that already stands in that band with all of its gain, set
//                            by another page or a link: what stood before is unknown, so it is the radio's own start
// A band without a gain gets back what stood before the last one, stage by stage, where no hand moved it since.
(function (g) {
  const wanted = (band, stages) => Object.fromEntries(stages.filter((s) => band && band.gain && s.id in band.gain).map((s) => {
    const db = Math.max(s.min, Math.min(s.max, band.gain[s.id]));
    return [s.id, s.min + Math.floor((db - s.min) / s.step) * s.step];
  }));
  function change({ band, stages, now, kept, own = {} }) {
    const { set: held, was } = standing(kept, { ...now, ...own }) || { set: {}, was: {} };
    const free = (gains) => Object.fromEntries(Object.entries(gains).filter(([id]) => !(id in own)));
    const all = wanted(band, stages);
    const set = free(all);
    const mine = { ...set, ...Object.fromEntries(Object.entries(held).filter(([id]) => id in own && id in all)) };
    const ids = Object.keys(mine);
    if (!ids.length) return { gains: free(was), kept: null };
    return { gains: set, kept: { set: mine, was: Object.fromEntries(ids.map((id) => [id, id in was ? was[id] : now[id]])) } };
  }
  function standing(kept, now) {
    const ids = kept ? Object.keys(kept.set).filter((id) => now[id] === kept.set[id]) : [];
    const only = (gains) => Object.fromEntries(ids.map((id) => [id, gains[id]]));
    return ids.length ? { set: only(kept.set), was: only(kept.was) } : null;
  }
  function found(band, stages, now) {
    const set = wanted(band, stages.filter((s) => Number.isFinite(s.default)));
    const all = Object.keys(set).length && standing({ set, was: Object.fromEntries(stages.map((s) => [s.id, s.default])) }, now);
    return all && Object.keys(all.set).length === Object.keys(set).length ? all : null;
  }
  g.WaveglassBandGain = { wanted, change, standing, found };
})(globalThis);

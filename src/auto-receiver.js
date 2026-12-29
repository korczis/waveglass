// The receiver follows the frequency until the reader picks one by hand. What to do at a frequency is
// said by its module (src/modules.js); here is only when its receiver is taken. No DOM, no state.
//
//   picked(query)                 whether the receiver a link names was picked by hand
//   next({ hand, now, band }, kinds)   the receiver to go over to, or null to stay with `now`
//   theirs({ radio, now, band }, kinds)  whether the receiver a radio runs is the choice of somebody on it
//   over(update, given)           a tune that goes over to another receiver, without what waited for the one before
//   silent({ hand, now, band }, kinds)  whether there is nothing to listen to: noise is not played
(function (g) {
  // Until 2026-12-27 the page wrote `m` into every link, picked or not, and these three beside it always.
  const WRITTEN = ['de', 'hb', 'st'];
  /** `hand=1` says it; a link with `m` that the page did not write was written by somebody, on purpose. */
  const picked = (query) => query.has('m') && (query.get('hand') === '1' || !WRITTEN.every((k) => query.has(k)));

  const same = (kinds, a, b) => kinds.has(a) && kinds.get(a).id === kinds.get(b).id;
  function next({ hand, now, band }, kinds) {
    if (hand || !band || !kinds.has(band.mode) || same(kinds, now, band.mode)) return null;
    return kinds.name(band.mode);
  }
  /** The width and the settings of one receiver are not another's: a squelch moved just before would stand in for
   *  the new one's own. What `given`, the tune as it was asked for, says itself stays. */
  const over = (update, given) => Object.fromEntries(Object.entries(update).filter(([k]) => !['width', 'parameters'].includes(k) || k in given));
  /** How many are on a radio, by its status read before the page joins it. A program that says no number has nobody,
   *  and the radio's own job, which reads it too, picks no receiver. */
  const others = ({ viewers = 0, listeners = 0, job_viewers: jobs = 0 } = {}) => viewers - jobs + listeners;
  /** Not the band's own, and somebody else is there: it stays. With nobody there it was only left behind. */
  const theirs = ({ radio, now, band }, kinds) => others(radio) > 0 && next({ hand: false, now, band }, kinds) !== null;
  /** A radio older than the profile that only looks goes on in NFM: the band still has nothing to hear. */
  const silent = ({ hand, now, band }, kinds) => !kinds.hears(now) || (!hand && !!band && !band.audible);
  g.WaveglassAutoReceiver = { picked, next, theirs, over, silent };
})(globalThis);

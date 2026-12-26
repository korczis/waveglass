// The silence between two stations. After a change of frequency a radio still hands over what its buffers
// hold of the old one (0.12 s, measured), and a receiver set to the new station plays that as noise. So
// what arrives from the change until the new station is really there is silence, and then the sound rises.
// Who retuned does not matter: this page (`tuned`) or another one, seen in a frame (`heard`).
//
//   const hush = WaveglassHush({ rate, now })
//   hush.tuned(key)      the radio took a new station; true: what waits to be played is of the old one
//   hush.heard(key)      a frame says which station it is of; true as above
//   hush.pass(samples)   left and right interleaved, muted or raised in place
//
// proofs/Waveglass/Hush.lean: nothing sounds before the station was seen and settled, and no silence is
// longer than LIMIT_MS, whatever comes or stays away.
(function (g) {
  const SETTLE_MS = 150; // after the first frame of the new station
  const LIMIT_MS = 2000; // without a frame of it
  const RISE_S = 0.02;

  g.WaveglassHush = ({ rate, now = () => performance.now() }) => {
    const rise = Math.round(rate * RISE_S);
    let station = null;
    let from = null;    // the station before, whose last frames may still come
    let seen = true;
    let opens = -1;     // when the sound may return; -1: it sounds
    let risen = rise;
    function tuned(key) {
      if (key === station) return false;
      const first = station === null;
      from = station;
      station = key;
      if (first) return false; // nothing was playing before it
      seen = false;
      opens = now() + LIMIT_MS;
      return true;
    }
    return { tuned,
      heard(key) {
        if (!seen && key === from) return false;
        const other = tuned(key); // somebody else took the radio there
        if (!seen) { seen = true; opens = Math.min(opens, now() + SETTLE_MS); }
        return other;
      },
      pass(x) {
        if (opens >= 0) {
          if (now() < opens) { x.fill(0); return x; }
          opens = -1;
          seen = true;
          risen = 0;
        }
        for (let i = 0; i + 1 < x.length && risen < rise; i += 2, risen++) { x[i] *= risen / rise; x[i + 1] *= risen / rise; }
        return x;
      } };
  };
  Object.assign(g.WaveglassHush, { SETTLE_MS, LIMIT_MS, RISE_S });
})(globalThis);

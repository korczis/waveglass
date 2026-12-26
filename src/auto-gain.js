// The gain the antenna asks for. A receiver hears best where the noise off the antenna stands over
// the converter's own: from there more gain lifts the signals and the noise alike and only takes
// headroom. Under that gain the floor lies flat, over it the floor rises with every decibel, so the
// search climbs from the least gain and stops where the floor stands clear of the flat part, or before
// a signal comes near full scale. The flat part is the median of the levels passed, never the lowest:
// at the least gain a converter can give plain zeros. It names no radio: the stages and their steps
// are what the radio says it has.
(function () {
  const LEVELS = 13;
  const RISE_DB = 6; // the antenna's noise is then three times the converter's
  const FLAT = 3; // so many levels make a flat part to compare with
  const TOP_DBFS = -10; // room for a station that fades up
  const WAIT_MS = 4000; // a slow frame rate or a far radio
  const SETTLE_MS = 700; // samples of the gain before are still on their way: a radio's buffers can hold half a second at 2 MS/s
  const FRAMES = 3; // that many frames of a gain are read before it is judged

  /** Every stage at the same share of its range, from none to all, on the steps it has. */
  function levels(gains) {
    const out = [];
    for (let i = 0; i <= LEVELS; i++) {
      const at = Object.fromEntries(gains.map((g) => [g.id, g.min + Math.round(((g.max - g.min) * i) / LEVELS / g.step) * g.step]));
      if (!out.length || JSON.stringify(at) !== JSON.stringify(out[out.length - 1])) out.push(at);
    }
    return out;
  }
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

  /** Climbs the levels: `set(gains)` tunes and answers whether it was taken, `read(gains)` waits for a
   *  frame of that gain and answers its { floor, top }, `settle(ms)` waits. Answers { gains, top, why } or null. */
  async function search(gains, { set, read, settle }) {
    let best = null;
    const floors = [];
    for (const at of levels(gains)) {
      if (!await set(at)) return null;
      await settle(SETTLE_MS);
      const seen = [];
      while (seen.length < FRAMES) {
        const f = await read(at);
        if (!f) return null;
        seen.push(f);
      }
      const floor = median(seen.map((f) => f.floor));
      const top = Math.max(...seen.map((f) => f.top));
      if (best && top > TOP_DBFS) { best.why = 'strong'; break; }
      best = { gains: at, top, why: 'most' };
      if (floors.length >= FLAT && floor - median(floors) >= RISE_DB) { best.why = 'noise'; break; }
      floors.push(floor);
    }
    if (best && !await set(best.gains)) return null;
    return best;
  }
  globalThis.WaveglassAutoGain = { levels, search, WAIT_MS };
})();

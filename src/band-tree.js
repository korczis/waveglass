// @ts-check
// What a band says of itself in the tree (src/tree.js): its kind, its use, its place. The kinds and
// the uses are the frequency plan's; of a band written by hand the plan's nearest use says the kind.
//
//   WaveglassBandTree.source(plan, { lang, word, modes })   the bands' TreeSource
//   WaveglassBandTree.kindOf(plan, band)                    the kind a band stands in
//   WaveglassBandTree.sum(bands, range)                     what a branch says while it is closed
//   WaveglassBandTree.heard(bands, signals, view)           the signals in it now; null where nobody looks
(function () {
  const { edges, reach } = globalThis.WaveglassBandList;
  const HZ = 1e6;
  const FAR = 1e15; // more than any plan is wide

  /** @type {typeof WaveglassBandTree.kindOf} */
  function kindOf(plan, band) {
    if (band.kind) return band.kind;
    const { from, to } = edges(band);
    /** One that lies over the band comes before one beside it. @param {FrequencyPlan['places'][number]} place */
    const far = ([a, b]) => (a <= to && b >= from ? 0 : FAR) + Math.abs(a - from) + Math.abs(b - to);
    return plan.uses[plan.places.reduce((best, p) => (far(p) < far(best) ? p : best))[2]].kind;
  }

  /** @type {typeof WaveglassBandTree.source} */
  function source(plan, { lang, word = (/** @type {string} */ text) => text, modes = {} }) {
    return {
      id: (b) => b.id,
      label: (b) => word(b.label),
      order: (b) => edges(b).from,
      path(b) {
        const kind = kindOf(plan, b);
        const steps = [{ id: kind, label: plan.kinds[kind][lang] }];
        return b.use ? [...steps, { id: b.use, label: b.label }] : steps;
      },
      // in both languages: the mode, the kind and what its author said of it
      words: (b) => [b.label, b.about, word(b.about), modes[b.mode]?.label ?? b.mode, ...Object.values(plan.kinds[kindOf(plan, b)])],
      holds(b, from, to) { const e = edges(b); return e.from <= to * HZ && e.to >= from * HZ; },
    };
  }

  /** @type {typeof WaveglassBandTree.sum} */
  const sum = (bands, range) => ({ count: bands.length, out: bands.filter((b) => reach(b, range) === 'no').length,
    from: Math.min(...bands.map((b) => edges(b).from)), to: Math.max(...bands.map((b) => edges(b).to)) });

  /** Bands lie over each other: a signal is counted once. @type {typeof WaveglassBandTree.heard} */
  function heard(bands, signals, view) {
    const seen = bands.filter((b) => globalThis.WaveglassBandList.heard(b, [], view) !== null).map(edges);
    return seen.length ? signals.filter((s) => seen.some((e) => s.hz >= e.from && s.hz <= e.to)).length : null;
  }
  globalThis.WaveglassBandTree = { source, kindOf, sum, heard };
})();

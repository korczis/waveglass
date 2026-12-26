// A device burst drawn from its runs (ADR 0009): the carrier keyed on and off over time (OOK).
// Pure and dependency-free, so the same function draws a record's waveform in the page, on each
// protocol's entity page and in a test. `runs` is on, off, on, ... in microseconds, starting on
// (the shape server/protocols.json already carries in every record's `example.runs`). Derived from
// the record alone: no protocol is named here, so a new record draws itself.

/** The step line of a burst: points [x, y], y high while the carrier is on, low while it is off. */
export function burstPoints(runs, { width = 720, height = 60, pad = 4 } = {}) {
  const total = runs.reduce((sum, r) => sum + r, 0);
  const scale = total > 0 ? (width - 2 * pad) / total : 0;
  const hi = pad;
  const lo = height - pad;
  const level = (on) => (on ? hi : lo);
  let x = pad;
  let on = true;
  const points = [[x, level(on)]];
  runs.forEach((run, i) => {
    x += run * scale;
    points.push([x, level(on)]); // hold the level for the length of the run
    if (i < runs.length - 1) {
      on = !on;
      points.push([x, level(on)]); // step to the next level between two runs
    }
  });
  return { points, totalUs: total, width, height };
}

/** An inline SVG of a burst: one path in the current colour, labelled with what it shows. */
export function burstSvg(runs, options = {}) {
  const { points, totalUs, width, height } = burstPoints(runs, options);
  const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const label = runs.length === 0
    ? 'an empty burst'
    : `an on-off-keyed burst of ${runs.length} runs over ${(totalUs / 1000).toFixed(2)} ms`;
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${label}">`
    + `<title>${label}</title>`
    + `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    + '</svg>';
}

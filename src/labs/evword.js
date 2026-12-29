// Lab: one press of an EV1527 as the receiver takes it. The burst is keyed, covered with noise and drawn through the
// receiver's filter; then its pulses and gaps are measured, splinters are given back, the chip's clock is taken from the
// shortest length three pulses share, and each pair is held against the three shapes of the record
// (protocols/ev1527.rhai, native/rhai/protocol/coding/pairs.rs).
(function (g) {
  const { gauss } = g.WaveglassLabKit;
  const [STEP, OVER, WORD, ROWS] = [5, 4, 0x5a5a58, 4]; // µs a step, steps averaged twice, the number sent, words a press
  const [ZERO, ONE, MARK, NEAR, UNIT] = [[1, 3], [3, 1], [1, 31], 0.35, [150, 600]];
  const bits = Array.from({ length: 24 }, (_, i) => (WORD >> (23 - i)) & 1);
  /** The height of the wave behind the filter, a value each 5 µs, for pulses of height 1. */
  function heard(runs, over) {
    const lead = 500 / STEP; // it looks half a millisecond back, and 25 ms on, to be sure that the burst is over
    const wave = new Float64Array(lead + 25000 / STEP + Math.ceil(runs.reduce((a, b) => a + b, 0) / STEP));
    let at = lead;
    runs.forEach((long, i) => { const to = at + long / STEP; if (i % 2 === 0) for (let k = Math.floor(at); k < to; k++) wave[k] = Math.min(k + 1, to) - Math.max(k, at); at = to; });
    const loud = Math.sqrt(10 ** (-over / 10) / 0.171875 / 2); // the filter lets 0.172 of a step's noise through
    const noise = gauss(11);
    const twice = (x) => { for (let k = 0; k < 2; k++) { let sum = 0; const was = x.slice(); for (let i = 0; i < x.length; i++) { sum += was[i] - (i >= OVER ? was[i - OVER] : 0); x[i] = sum / OVER; } } return x; };
    const [re, im] = [twice(wave.map((v) => v + loud * noise())), twice(wave.map(() => loud * noise()))];
    return re.map((v, i) => Math.hypot(v, im[i]));
  }
  /** The two levels a burst keeps to, as the means of what lies under and over their middle. */
  function levels(a) {
    let [low, high] = [0, a.reduce((m, v) => Math.max(m, v), 0)];
    for (let k = 0; k < 12; k++) { const mid = (low + high) / 2; const [s, n] = [[0, 0], [0, 0]]; for (const v of a) { const up = v > mid ? 1 : 0; s[up] += v; n[up]++; } [low, high] = [s[0] / n[0], s[1] / n[1]]; }
    return [low, high];
  }
  /** The lengths of pulses and gaps in µs, cut at half height; shorter than 40 µs is a splinter and joins its neighbours. */
  function measure(a, [low, high]) {
    const [mid, dead] = [(low + high) / 2, 0.12 * (high - low)];
    const edges = []; let [on, crossed] = [false, 0];
    for (let i = 1; i < a.length; i++) {
      if ((a[i - 1] > mid) !== (a[i] > mid)) crossed = i - 1 + (mid - a[i - 1]) / (a[i] - a[i - 1]);
      if (on ? a[i] < mid - dead : a[i] > mid + dead) { on = !on; edges.push(crossed); }
    }
    const runs = []; let join = false;
    for (let i = 1; i < edges.length; i++) {
      const us = (edges[i] - edges[i - 1]) * STEP;
      if (join) { runs[runs.length - 1] += us; join = false; } else if (us >= 40) { if (runs.length || i % 2) runs.push(us); } else if (runs.length) { runs[runs.length - 1] += us; join = true; }
    }
    return runs;
  }
  /** The burst with what is too short for the chip at its fastest clock given back to the time before it, with the one
   *  after. One that would lose more than a quarter that way is another device's and stays as it came. */
  function mended(runs) {
    const out = []; let given = false;
    for (const us of runs) if (out.length && (given || us < UNIT[0] * (1 - NEAR))) { out[out.length - 1] += us; given = !given; } else out.push(us);
    return (runs.length - out.length) * 4 > runs.length ? runs : out;
  }
  /** The unit: the shortest pulses that at least three have in common; in a press of four words there are always three. */
  function clock(runs) {
    const on = runs.filter((_, i) => i % 2 === 0).sort((a, b) => a - b);
    const [least] = on.filter((v, i) => on[i + 2] < 1.6 * v);
    const short = on.filter((v) => v >= least && v < 1.6 * least);
    return short.reduce((a, b) => a + b, 0) / short.length;
  }
  const fits = ([on, off], [p, q]) => Math.abs(on - p) <= NEAR * p && Math.abs(off - q) <= NEAR * q;
  g.WaveglassLabs.evword = {
    title: 'Read a word without knowing its clock', height: 'h-96',
    label: 'Each pulse with the gap after it, both in units of the clock the receiver has measured, and the three shapes it accepts',
    caption: 'One press: the number 5a5a58 four times, received in your browser with the steps of waveglass. Each dot is a pulse with its gap. A dot in no box spoils its word.',
    controls: [
      { type: 'range', name: 'unit', label: 'The clock of the chip', min: 100, max: 700, step: 25, value: 300, unit: ' µs' },
      { type: 'range', name: 'over', label: 'The pulses over the noise', min: 6, max: 30, step: 1, value: 24, unit: ' dB' },
      { type: 'range', name: 'wide', label: 'Each pulse too long by', min: 0, max: 200, step: 10, value: 0, unit: ' µs' }],
    outputs: { unit: 'the clock as measured', words: 'whole words', says: 'what the receiver says' },
    run({ unit, over, wide }) {
      const [u, w] = [Number(unit), Number(wide)];
      const key = ([p, q]) => [p * u + w, Math.max(q * u - w, 1)];
      const sent = Array.from({ length: ROWS }, () => [MARK, ...bits.map((b) => (b ? ONE : ZERO))].flatMap(key)).flat();
      const a = heard([...sent, u + w], Number(over));
      const runs = mended(measure(a, levels(a)));
      const found = clock(runs);
      const known = found >= UNIT[0] && found <= UNIT[1];
      const pairs = []; const rows = []; let row = [];
      for (let i = 0; i + 1 < runs.length; i += 2) {
        const p = [runs[i] / found, runs[i + 1] / found];
        const kind = fits(p, MARK) ? 'mark' : fits(p, ZERO) ? 0 : fits(p, ONE) ? 1 : 'none';
        pairs.push(p);
        if (kind === 0 || kind === 1) row.push(kind); else { rows.push(row); row = []; }
      }
      rows.push(row);
      const whole = known ? rows.filter((r) => r.length === 24) : [];
      const right = whole.filter((r) => r.every((b, i) => b === bits[i])).length;
      const seen = pairs.filter(([x, y]) => x < 6 && y > 0.2 && y < 90);
      return { num: { unit: found, known, whole: whole.length, right, runs: runs.length }, pairs: seen,
        out: { unit: `${found.toFixed(0)} µs`, words: `${whole.length} / ${ROWS}`, says: right >= 3 ? WORD.toString(16) : '–' } };
    },
    option: (d, s, ui) => {
      const box = ([p, q], name) => [{ name, coord: [p * (1 - NEAR), q * (1 - NEAR)] }, { coord: [p * (1 + NEAR), q * (1 + NEAR)] }];
      return { grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', formatter: ([p]) => `${p.data[0].toFixed(2)} : ${p.data[1].toFixed(2)}` },
        xAxis: ui.axis({ min: 0, max: 6, name: ui.say('pulse') }), yAxis: ui.axis({ type: 'log', min: 0.2, max: 90, name: ui.say('gap'), axisLabel: { color: ui.muted, formatter: (v) => String(v) } }),
        series: [{ type: 'scatter', name: ui.say('a pulse and its gap'), symbolSize: 7, data: d.pairs, itemStyle: { color: ui.color[0], opacity: 0.6 },
          markArea: { silent: true, itemStyle: { color: ui.color[2], opacity: 0.18 }, label: { color: ui.ink, position: 'insideTopRight' }, data: [box(ZERO, '0'), box(ONE, '1'), box(MARK, ui.say('start'))] } }] };
    },
    tasks: [
      { ask: 'Lengthen the pulses until no word is left, with the clock at 300 µs and the noise 24 dB down.', why: 'The receiver takes its unit from the shortest pulses, so a pulse that is too long also makes the unit too long, and the gap beside it too short. With a tolerance of 35 % it ends at about a fifth of a unit.',
        done: (n, s) => Number(s.unit) === 300 && Number(s.over) === 24 && n.known && n.whole === 0, solution: { unit: 300, over: 24, wide: 80 } },
      { ask: 'Find a clock at which all dots lie in their boxes and still nothing is read.', why: 'The record says that the unit of such a chip lies between 150 and 600 µs. A burst with another unit comes from something else.',
        done: (n) => n.runs > 190 && !n.known && n.unit > 0, solution: { unit: 650, over: 24, wide: 0 } },
      { ask: 'With pulses of the right length, weaken the signal until the receiver no longer knows the clock.', why: 'Splinters of noise are joined to the gaps they broke, and the clock is taken from a length that three pulses share. Now there are too many: more than a quarter of the times would have to go, so the burst is left as it came, and splinters are what most pulses have in common.',
        done: (n, s) => Number(s.wide) === 0 && Number(s.unit) >= 150 && Number(s.unit) <= 600 && !n.known, solution: { unit: 300, over: 6, wide: 0 } }],
  };
})(globalThis);

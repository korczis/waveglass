// A lab for the paper on APSK: the radii of the rings decide which places are read wrong, and how strong the strongest
// place is. Exact for one symbol in white noise, like the lab on QAM (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { room, missed, table } = g.WaveglassLabKit;
  const RATIOS = Array.from({ length: 31 }, (_, i) => 1.5 + i / 10);
  const SIZES = { 16: [4, 12], 32: [4, 12, 16] };
  const radii = (n, second, third) => (n === 16 ? [1, second] : [1, second, second * third]);
  /** The share of symbols read wrong on each ring, `es` the energy of a mean symbol over the noise. Every quarter of a turn the table is the same, so a quarter of it is enough. */
  function wrong(n, second, third, es) {
    const places = table(`apsk-${n}`, radii(n, second, third));
    let from = 0;
    return SIZES[n].map((size) => {
      const own = places.slice(from, from += size).filter(([i, q]) => i > 1e-9 && q > -1e-9);
      return own.reduce((sum, p) => sum + missed(room(places, p, p), es), 0) / own.length;
    });
  }
  /** The least distance of two places, in roots of the mean energy, and the strongest place over the mean power in dB. */
  function measure(n, second, third) {
    const places = table(`apsk-${n}`, radii(n, second, third));
    let least = Infinity;
    places.forEach((a, i) => places.slice(i + 1).forEach((b) => { least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
    return [least, 20 * Math.log10(Math.max(...places.map((p) => Math.hypot(...p))))];
  }
  const all = (n, each) => each.reduce((sum, p, k) => sum + p * SIZES[n][k], 0) / n;
  const say = (p) => (p < 1e-9 ? '< 1 : 10⁹' : p > 0.1 ? `${(100 * p).toFixed(0)} %` : `1 : ${Number((1 / p).toPrecision(2)).toLocaleString('en').replace(/,/g, ' ')}`);
  g.WaveglassLabs.rings = {
    title: 'How far apart the rings', height: 'h-80',
    label: 'The share of symbols read wrong on each ring, over the ratio of the second radius to the first',
    caption: 'One symbol in white noise, computed and not simulated. The mean power stays the same: what one ring gains the others lose. Each line down is ten times fewer errors.',
    controls: [
      { type: 'select', name: 'n', label: 'The table', options: [['16', '16-APSK'], ['32', '32-APSK']], value: '16' },
      { type: 'range', name: 'second', label: 'Second ring over the first', min: 1.5, max: 4.5, step: 0.01, value: 3.15, unit: '' },
      { type: 'range', name: 'third', label: 'Third ring over the second (32-APSK)', min: 1.2, max: 2.6, step: 0.01, value: 1.86, unit: '' },
      { type: 'range', name: 'esn0', label: 'A symbol over the noise', min: 10, max: 26, step: 0.5, value: 18, unit: ' dB' }],
    outputs: { least: 'least distance of two places', peak: 'strongest place, over the mean', inner: 'inner ring, read wrong', outer: 'outer ring', all: 'all symbols' },
    run(s) {
      const [n, second, third, es] = [Number(s.n), Number(s.second), Number(s.third), 10 ** (Number(s.esn0) / 10)];
      const each = wrong(n, second, third, es);
      const [least, peak] = measure(n, second, third);
      const rows = RATIOS.map((r) => wrong(n, r, third, es));
      const num = { least, peak, inner: each[0], outer: each[each.length - 1], all: all(n, each) };
      return { num, curves: each.map((_, k) => RATIOS.map((r, i) => [r, Math.log10(Math.max(rows[i][k], 1e-9))])),
        out: { least: least.toFixed(3), peak: `${peak.toFixed(1)} dB`, inner: say(num.inner), outer: say(num.outer), all: say(num.all) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: (ps) => `${ps[0].data[0].toFixed(1)}<br>${ps.map((p) => `${p.seriesName}: ${(10 ** p.data[1]).toExponential(1)}`).join('<br>')}` },
      xAxis: ui.axis({ min: 1.5, max: 4.5 }), yAxis: ui.axis({ min: -8, max: 0, axisLabel: { color: ui.muted, formatter: (v) => `10^${v}` } }),
      series: d.curves.map((data, i) => ({ type: 'line', name: i === 0 ? ui.say('inner ring') : i === d.curves.length - 1 ? ui.say('outer ring') : ui.say('middle ring'), showSymbol: false, data: data.map(([x, y]) => [x, Math.max(y, -8)]), itemStyle: { color: ui.color[i] }, lineStyle: { width: 2, color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted }, data: [{ xAxis: Number(s.second) }] } }) })),
    }),
    tasks: [
      { ask: 'Find a ratio of 16-APSK at which, at 18 dB, fewer than one symbol in 1,000 is wrong.', why: 'Near 2.5 the inner ring has room among its four places and the gap to the outer ring is still wide. The table of waveglass has 3.15 and is a little worse in plain noise, since it was chosen for a code and an amplifier.',
        done: (n, s) => s.n === '16' && Number(s.esn0) === 18 && n.all < 1e-3, solution: { n: '16', second: 2.5, third: 1.86, esn0: 18 } },
      { ask: 'Find a ratio of 16-APSK at which both rings are read wrong about equally often at 18 dB, within a quarter.', why: 'A smaller ratio pushes the two rings together, and the outer places suffer. A larger one leaves the four inner places too little of the power.',
        done: (n, s) => s.n === '16' && Number(s.esn0) === 18 && Math.abs(Math.log(n.inner / n.outer)) < Math.log(1.25), solution: { n: '16', second: 2.7, third: 1.86, esn0: 18 } },
      { ask: 'Set 32-APSK to the radii of waveglass, 2.84 and 1.86, and find a strength at which the inner ring is wrong more than ten times as often as the outer one.', why: 'The sixteen outer places stand apart as wide as the others, and nobody lies beyond them. The inner ring gives in first, and the stronger the signal, the further the two lie apart: 12 times at 18 dB, and 260 times at 22.',
        done: (n, s) => s.n === '32' && Number(s.second) === 2.84 && Number(s.third) === 1.86 && n.inner > 10 * n.outer, solution: { n: '32', second: 2.84, third: 1.86, esn0: 18 } }],
  };
  Object.assign(g.WaveglassLabs.rings, { wrong, measure, all });
})(globalThis);

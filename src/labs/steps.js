// A lab for the paper on differential phase keying: how many bits are wrong when the message stands in the places, when
// it stands in the steps and each place is decided first, and when two points are multiplied without deciding. Computed
// for white noise; the last way by the integral of Pawula, Rice and Roberts (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { beyond } = g.WaveglassLabKit;
  const PARTS = 200;
  const TAU = 2 * Math.PI;
  /** The bits that differ between two places so many sectors apart, on average, in a Gray code of two, four or eight places. */
  const COST = { 2: [0, 1], 4: [0, 1, 2, 1], 8: [0, 1, 2, 2, 2, 2, 2, 1] };
  const memo = {};
  /** The parts of the integral for an angle, whatever the noise: [the exponent over the strength, the weight]. Its integrand is a peak about as wide as the angle: t = near sinh(v) gives a narrow one as many parts as a wide one. */
  function parts(angle) {
    if (!memo[angle]) {
      const near = 2 * Math.tan(angle / 2);
      const end = Math.asinh(Math.PI / 2 / near);
      memo[angle] = Array.from({ length: PARTS }, (_, i) => { const v = ((2 * i + 1) / PARTS - 1) * end; const k = 1 - Math.cos(angle) * Math.cos(near * Math.sinh(v)); return [k, (Math.sin(angle) * near * end * Math.cosh(v)) / k / PARTS / TAU]; });
    }
    return memo[angle];
  }
  /** The chance that the angle between two points, each with its own noise, is more than `angle` off on one side; 0 < angle <= 180 degrees. */
  function apart(es, angle) {
    let sum = 0;
    for (const [k, weight] of parts(angle)) sum += weight * Math.exp(-es * k);
    return sum;
  }
  /** The chance of each error of so many sectors, 0 to m - 1, when a tail gives how often an angle is passed and the angle is wrong by `off`. */
  function spread(m, tail, off = 0) {
    const more = (a) => (a > 0 ? tail(a) : 1 - tail(-a)); // than the angle a, which may be negative and is never zero: the edges lie further out than the widest slip
    const edges = Array.from({ length: m }, (_, k) => more(((k - m / 2 + 0.5) * TAU) / m - off)); // from the far side round
    const list = Array(m);
    for (let k = 1; k < m; k++) list[(k - m / 2 + m) % m] = edges[k - 1] - edges[k];
    list[m / 2] = 1 - edges[0] + edges[m - 1];
    return list;
  }
  /** The chance of each error of the step between two places that were decided one by one. */
  const between = (p) => p.map((_, d) => p.reduce((sum, v, j) => sum + v * p[(j + d) % p.length], 0));
  const bits = (m, p) => p.reduce((sum, v, d) => sum + v * COST[m][d], 0) / Math.log2(m);
  /** Bits wrong for each bit sent, `db` the energy of a bit over the noise: as places, as steps after the decision, as steps by the product, the last with the carrier off by `slip` degrees a symbol. */
  function wrong(m, db, slip) {
    const es = Math.log2(m) * 10 ** (db / 10);
    const places = spread(m, (a) => beyond(es, a));
    return [places, between(places), spread(m, (a) => apart(es, a), (slip * TAU) / 360)].map((p) => bits(m, p));
  }
  const DB = Array.from({ length: 41 }, (_, i) => i / 2);
  const say = (p) => (p < 1e-8 ? '< 1 : 10⁸' : p > 0.1 ? `${(100 * p).toFixed(0)} %` : `1 : ${Number((1 / p).toPrecision(2)).toLocaleString('en').replace(/,/g, ' ')}`);
  g.WaveglassLabs.steps = {
    title: 'The price of a step', height: 'h-80',
    label: 'Bits read wrong over the energy of a bit, for a message in the places and for one in the steps, read in two ways',
    caption: 'White noise, computed and not simulated. "By the product" takes the angle between two points as they are and needs no carrier. Each line down is ten times fewer errors.',
    controls: [
      { type: 'select', name: 'm', label: 'Places on the circle', options: [['2', '2 (DBPSK)'], ['4', '4 (DQPSK)'], ['8', '8 (D8PSK)']], value: '4' },
      { type: 'range', name: 'ebn0', label: 'A bit over the noise', min: 0, max: 20, step: 0.5, value: 8, unit: ' dB' },
      { type: 'range', name: 'slip', label: 'The carrier turns on at each symbol by', min: 0, max: 22, step: 1, value: 0, unit: '°' }],
    outputs: { places: 'bits wrong, read as places', decided: 'as steps between decided places', product: 'as steps by the product' },
    run(s) {
      const [m, slip] = [Number(s.m), Number(s.slip)];
      const [places, decided, product] = wrong(m, Number(s.ebn0), slip);
      const all = DB.map((x) => wrong(m, x, slip));
      return { num: { places, decided, product }, curves: [0, 1, 2].map((k) => DB.map((x, i) => [x, Math.log10(Math.max(all[i][k], 1e-9))]).filter(([, y]) => y > -8)),
        out: { places: say(places), decided: say(decided), product: say(product) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: ui.width < 480 ? 84 : 56, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: (ps) => `${ps[0].data[0]} dB<br>${ps.map((p) => `${p.seriesName}: ${(10 ** p.data[1]).toExponential(1)}`).join('<br>')}` },
      xAxis: ui.axis({ min: 0, max: 20, name: 'dB' }), yAxis: ui.axis({ min: -8, max: 0, axisLabel: { color: ui.muted, formatter: (v) => `10^${v}` } }),
      series: [[ui.say('read as places'), 'dashed'], [ui.say('steps between decided places'), 'solid'], [ui.say('steps by the product'), 'solid']].map(([name, type], i) => ({ type: 'line', name, showSymbol: false, data: d.curves[i], itemStyle: { color: ui.color[i] }, lineStyle: { width: 2, type, color: ui.color[i] },
        ...(i === 1 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted }, data: [{ xAxis: Number(s.ebn0) }] } }) })),
    }),
    tasks: [
      { ask: 'Without a slip, find a strength at which DBPSK by the product has one wrong bit in 100,000 or a little fewer, and no stronger than needed.', why: 'Ten and a half decibels are enough. BPSK read by its places needs 9.6, so with two places the convenience of having no carrier costs less than a decibel.',
        done: (n, s) => s.m === '2' && Number(s.slip) === 0 && n.product <= 1e-5 && n.product > 2e-6, solution: { m: '2', ebn0: 10.5, slip: 0 } },
      { ask: 'With four places and no slip, make the product at least ten times worse than the steps between decided places.', why: 'With more than two places the noise of the second point counts fully: it is as large as that of the first, so the same share of errors needs over two decibels more. The stronger the signal, the further apart the two curves lie.',
        done: (n, s) => s.m === '4' && Number(s.slip) === 0 && n.product >= 10 * n.decided, solution: { m: '4', ebn0: 10, slip: 0 } },
      { ask: 'Give D8PSK 16 dB a bit and find a slip at which the product has more than one wrong bit in 1,000.', why: 'The slip stands in every step, and the edge of a step is only 22.5 degrees away. A carrier loop takes it out before the decision, so the other two curves do not move.',
        done: (n, s) => s.m === '8' && Number(s.ebn0) === 16 && n.product > 1e-3, solution: { m: '8', ebn0: 16, slip: 9 } }],
  };
  Object.assign(g.WaveglassLabs.steps, { wrong, apart, spread, between });
})(globalThis);

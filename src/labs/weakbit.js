// A lab for the paper on QAM: the bits of one axis are not equally safe, and a wrong level hurts only some of them. Exact
// sums of error functions over the levels, with the names of the profiles (test/labs.test.mjs reads them back; kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { beyond } = g.WaveglassLabKit;
  /** The chance that a normal number of spread 1 is over x. */
  const tail = (x) => (x < 0 ? 1 - tail(-x) : 2 * beyond((x * x) / 2, Math.PI / 2));
  /** The levels of an axis from low to high with their bits, first bit first: the sign, then the distance from the middle, as 3GPP TS 38.211 names them. */
  const AXIS = { 16: ['11', '10', '00', '01'], 64: ['111', '110', '100', '101', '001', '000', '010', '011'] };
  /** How often each bit of an axis is wrong in n-QAM, `db` the energy of a symbol over the noise, the level off by `level` per cent. */
  function wrong(n, db, level) {
    const names = AXIS[n];
    const m = names.length;
    const unit = Math.sqrt((3 * 10 ** (db / 10)) / (n - 1)); // half the distance of two levels, in spreads of the noise of one axis
    const up = 1 + level / 100;
    const bits = names[0].split('').map(() => 0);
    names.forEach((name, k) => names.forEach((got, j) => {
      const at = up * (2 * k - m + 1);
      const over = (edge) => tail(((edge - at) * unit) / up);
      const p = (j === 0 ? 1 : over(2 * j - m)) - (j === m - 1 ? 0 : over(2 * j - m + 2));
      bits.forEach((_, b) => { if (name[b] !== got[b]) bits[b] += p / m; });
    }));
    return bits;
  }
  const DB = Array.from({ length: 41 }, (_, i) => 10 + i / 2);
  const say = (p) => (p < 1e-9 ? '< 1 : 10⁹' : p > 0.1 ? `${(100 * p).toFixed(0)} %` : `1 : ${Number((1 / p).toPrecision(2)).toLocaleString('en').replace(/,/g, ' ')}`);
  g.WaveglassLabs.weakbit = {
    title: 'Which bit gives in first', height: 'h-80',
    label: 'The share of wrong bits over the strength of the signal, for each bit of an axis',
    caption: 'One axis of the table in white noise, computed and not simulated. The other axis is the same. The first bit is the sign, the others tell how far from the middle.',
    controls: [
      { type: 'select', name: 'n', label: 'The table', options: [['16', '16-QAM'], ['64', '64-QAM']], value: '16' },
      { type: 'range', name: 'esn0', label: 'A symbol over the noise', min: 10, max: 30, step: 0.5, value: 20, unit: ' dB' },
      { type: 'range', name: 'level', label: 'The level is off by', min: -25, max: 25, step: 1, value: 0, unit: ' %' }],
    outputs: { sign: 'the sign, wrong', far: 'the next bit', fine: 'the last bit of 64-QAM' },
    run(s) {
      const [n, level] = [Number(s.n), Number(s.level)];
      const [sign, far, fine] = wrong(n, Number(s.esn0), level);
      const rows = DB.map((db) => wrong(n, db, level));
      return { num: { sign, far, fine }, curves: rows[0].map((_, b) => DB.map((db, i) => [db, Math.log10(Math.max(rows[i][b], 1e-9))]).filter(([, y], i) => i < 2 || y > -8)),
        out: { sign: say(sign), far: say(far), fine: fine === undefined ? '–' : say(fine) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: (ps) => `${ps[0].data[0]} dB<br>${ps.map((p) => `${p.seriesName}: ${(10 ** p.data[1]).toExponential(1)}`).join('<br>')}` },
      xAxis: ui.axis({ min: 10, max: 30, name: 'dB' }), yAxis: ui.axis({ min: -8, max: 0, axisLabel: { color: ui.muted, formatter: (v) => `10^${v}` } }),
      series: d.curves.map((data, i) => ({ type: 'line', name: [ui.say('the sign'), ui.say('the next bit'), ui.say('the last bit')][i], showSymbol: false, data, itemStyle: { color: ui.color[i] }, lineStyle: { width: 2, color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted }, data: [{ xAxis: Number(s.esn0) }] } }) })),
    }),
    tasks: [
      { ask: 'Take 64-QAM with the right level and a strength at which the last bit is wrong more than three times as often as the sign, and less than once in a thousand.', why: 'The sign is at stake only for the two levels next to the middle. The last bit changes at four of the seven edges.',
        done: (n, s) => s.n === '64' && Number(s.level) === 0 && n.fine > 3 * n.sign && n.fine < 1e-3, solution: { n: '64', esn0: 24, level: 0 } },
      { ask: 'Make the level wrong so that the last bit of 64-QAM at 30 dB is wrong more than once in twenty, and the sign less than once in ten thousand.', why: 'A wrong level moves the far levels most, and the sign not at all. A receiver that only needs the signs needs no level.',
        done: (n, s) => s.n === '64' && Number(s.esn0) === 30 && n.fine > 0.05 && n.sign < 1e-4, solution: { n: '64', esn0: 30, level: 22 } },
      { ask: 'Find the same kind of error for 16-QAM: at 20 dB the second bit is wrong a hundred times as often as the sign.', why: 'The second bit has two edges, and both depend on the level. Too low a level brings the outer places to them.',
        done: (n, s) => s.n === '16' && Number(s.esn0) === 20 && n.far > 100 * n.sign, solution: { n: '16', esn0: 20, level: -20 } }],
  };
  Object.assign(g.WaveglassLabs.weakbit, { wrong, AXIS });
})(globalThis);

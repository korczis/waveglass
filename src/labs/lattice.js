// A lab for the paper on QAM: how often a place inside the square, at its edge and in its corner is read wrong, when the
// receiver's phase or its level is off. Exact for one symbol in white noise, by a sum over the directions from the place
// to the edges of its region (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { room, missed, table } = g.WaveglassLabKit;
  const DB = Array.from({ length: 41 }, (_, i) => 10 + i / 2);
  const KINDS = ['inside', 'edge', 'corner'];
  /** Each place with its kind: one with four neighbours lies inside, one with three at an edge, one with two in a corner. */
  function kinds(name) {
    const places = table(name);
    const step = Math.min(...places.slice(1).map(([i, q]) => Math.hypot(i - places[0][0], q - places[0][1])));
    return places.map((p, at) => ({ p, at, kind: KINDS[4 - places.filter(([i, q]) => Math.abs(Math.hypot(i - p[0], q - p[1]) - step) < 1e-9).length] }));
  }
  /** The share of symbols read wrong at each strength `dbs`, for each kind and for all, with the phase off by `turn` degrees and the level by `level` per cent. */
  function wrong(name, dbs, turn, level) {
    const places = table(name);
    const list = kinds(name).filter(({ p }) => p[0] > 0 && p[1] > 0); // every quarter of the square is the same
    const [c, s, up] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180), 1 + level / 100];
    const rooms = list.map(({ p: [i, q], at }) => room(places, places[at], [up * (i * c - q * s), up * (i * s + q * c)]));
    return dbs.map((db) => {
      const each = rooms.map((r) => missed(r, 10 ** (db / 10) / up ** 2)); // the noise is made larger with the signal
      const mean = (kind) => { const own = each.filter((_, k) => !kind || list[k].kind === kind); return own.reduce((a, b) => a + b, 0) / own.length; };
      return [...KINDS.map(mean), mean()];
    });
  }
  const say = (p) => (p < 1e-9 ? '< 1 : 10⁹' : p > 0.1 ? `${(100 * p).toFixed(0)} %` : `1 : ${Number((1 / p).toPrecision(2)).toLocaleString('en').replace(/,/g, ' ')}`);
  g.WaveglassLabs.lattice = {
    title: 'Inside, at the edge, in the corner', height: 'h-80',
    label: 'The share of symbols read wrong over the strength of the signal, for places inside the square, at its edge and in its corners',
    caption: 'One symbol in white noise, computed and not simulated. The phase and the level are wrong by what you set, and stay so. Each line down is ten times fewer errors.',
    controls: [
      { type: 'select', name: 'table', label: 'The table', options: [['qam-16', '16-QAM'], ['qam-32', '32-QAM'], ['qam-64', '64-QAM']], value: 'qam-16' },
      { type: 'range', name: 'esn0', label: 'A symbol over the noise', min: 10, max: 30, step: 0.5, value: 18, unit: ' dB' },
      { type: 'range', name: 'turn', label: 'The phase is off by', min: 0, max: 15, step: 0.5, value: 0, unit: '°' },
      { type: 'range', name: 'level', label: 'The level is off by', min: -25, max: 25, step: 1, value: 0, unit: ' %' }],
    outputs: { inside: 'inside, read wrong', edge: 'at the edge', corner: 'in a corner', all: 'all symbols' },
    run(s) {
      const [turn, level] = [Number(s.turn), Number(s.level)];
      const [[inside, edge, corner, all]] = wrong(s.table, [Number(s.esn0)], turn, level);
      const rows = wrong(s.table, DB, turn, level);
      return { num: { inside, edge, corner, all }, curves: KINDS.map((_, k) => DB.map((db, i) => [db, Math.log10(Math.max(rows[i][k], 1e-9))]).filter(([, y], i) => i < 2 || y > -8)),
        out: { inside: say(inside), edge: say(edge), corner: say(corner), all: say(all) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: (ps) => `${ps[0].data[0]} dB<br>${ps.map((p) => `${p.seriesName}: ${(10 ** p.data[1]).toExponential(1)}`).join('<br>')}` },
      xAxis: ui.axis({ min: 10, max: 30, name: 'dB' }), yAxis: ui.axis({ min: -8, max: 0, axisLabel: { color: ui.muted, formatter: (v) => `10^${v}` } }),
      series: [ui.say('inside'), ui.say('edge'), ui.say('corner')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.curves[i], itemStyle: { color: ui.color[i] }, lineStyle: { width: 2, color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted }, data: [{ xAxis: Number(s.esn0) }] } }) })),
    }),
    tasks: [
      { ask: 'Keep 16-QAM at 18 dB and the level right, and turn the phase until the corners are read wrong more often than the places inside.', why: 'With the right phase a corner is the safest place, since it has neighbours on two sides only. A turn moves a place by its distance from the middle, and the corners lie three times as far out as the places inside.',
        done: (n, s) => s.table === 'qam-16' && Number(s.esn0) === 18 && Number(s.level) === 0 && n.corner > n.inside, solution: { table: 'qam-16', esn0: 18, turn: 8, level: 0 } },
      { ask: 'With the right phase, find a level error that spoils more than one symbol of 64-QAM in fifty at 24 dB, and fewer than one in 1,000 in the corners.', why: 'Too high a level pushes the corners outwards, where nobody is. The places next to them are pushed over an edge.',
        done: (n, s) => s.table === 'qam-64' && Number(s.esn0) === 24 && Number(s.turn) === 0 && n.corner < 1e-3 && n.all > 0.02, solution: { table: 'qam-64', esn0: 24, turn: 0, level: 14 } },
      { ask: 'With the right level, find a phase error at which 64-QAM has more than one wrong symbol in twenty even at 30 dB.', why: 'The outermost places now stand near or beyond their edges. More power makes the picture sharper and not better.',
        done: (n, s) => s.table === 'qam-64' && Number(s.esn0) === 30 && Number(s.level) === 0 && n.all > 0.05, solution: { table: 'qam-64', esn0: 30, turn: 8, level: 0 } }],
  };
  Object.assign(g.WaveglassLabs.lattice, { wrong, kinds });
})(globalThis);

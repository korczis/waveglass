// A lab for the paper on coherent phase keying: how often a symbol is taken for another when the receiver's phase is wrong
// by a fixed angle. Exact for one symbol in white noise, by Craig's integral on each side of the sector (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const PARTS = 400;
  /** The chance that noise carries a point over a boundary that lies `angle` away from it, on that side alone. */
  function beyond(es, angle) {
    const end = Math.PI - angle;
    let sum = 0;
    for (let i = 0; i < PARTS; i++) sum += Math.exp(-(es * Math.sin(angle) ** 2) / Math.sin(((i + 0.5) * end) / PARTS) ** 2);
    return (sum * end) / PARTS / (2 * Math.PI);
  }
  /** Symbols read wrong, of `m` phases, at `db` over the noise, with the receiver's phase off by `error` degrees, less than half a sector. */
  function wrong(m, db, error) {
    const [half, off, es] = [Math.PI / m, (error * Math.PI) / 180, 10 ** (db / 10)];
    return beyond(es, half + off) + beyond(es, half - off);
  }
  const DB = Array.from({ length: 61 }, (_, i) => i / 2);
  const shown = (p) => Math.log10(Math.max(p, 1e-8));
  g.WaveglassLabs.sector = {
    title: 'How much room a phase has', height: 'h-80',
    label: 'The share of symbols read wrong over the strength of the signal, with the phase right and with the phase wrong',
    caption: 'One symbol in white noise, computed and not simulated. The dashed curve has the phase right, the other has it wrong by the angle you set. Each line down is ten times fewer errors.',
    controls: [
      { type: 'select', name: 'm', label: 'Places on the circle', options: [['2', '2 (BPSK)'], ['4', '4 (QPSK)'], ['8', '8 (8-PSK)']], value: '4' },
      { type: 'range', name: 'error', label: 'The phase is wrong by', min: 0, max: 22, step: 1, value: 0, unit: '°' },
      { type: 'range', name: 'esn0', label: 'A symbol over the noise', min: 0, max: 30, step: 0.5, value: 12, unit: ' dB' }],
    outputs: { right: 'wrong symbols with the phase right', wrong: 'with the phase wrong', room: 'room to the edge of the sector' },
    run(s) {
      const [m, error, db] = [Number(s.m), Number(s.error), Number(s.esn0)];
      const num = { right: wrong(m, db, 0), wrong: wrong(m, db, error), room: 180 / m - error };
      const say = (p) => (p < 1e-8 ? '< 1 : 10⁸' : p > 0.1 ? `${(100 * p).toFixed(0)} %` : `1 : ${Number((1 / p).toPrecision(2)).toLocaleString('en').replace(/,/g, ' ')}`);
      return { num, curves: [0, error].map((e) => DB.map((x) => [x, shown(wrong(m, x, e))]).filter(([, y]) => y > -8)), out: { right: say(num.right), wrong: say(num.wrong), room: `${num.room.toFixed(1)}°` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: (ps) => `${ps[0].data[0]} dB<br>${ps.map((p) => `${p.seriesName}: ${(10 ** p.data[1]).toExponential(1)}`).join('<br>')}` },
      xAxis: ui.axis({ min: 0, max: 30, name: 'dB' }), yAxis: ui.axis({ min: -8, max: 0, axisLabel: { color: ui.muted, formatter: (v) => `10^${v}` } }),
      series: [[ui.say('phase right'), 'dashed', 2], [ui.say('phase wrong'), 'solid', 0]].map(([name, type, c], i) => ({ type: 'line', name, showSymbol: false, data: d.curves[i], itemStyle: { color: ui.color[c] }, lineStyle: { width: 2, type, color: ui.color[c] },
        ...(i && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted }, data: [{ xAxis: Number(s.esn0) }] } }) })),
    }),
    tasks: [
      { ask: 'At 18 dB, find a phase error that makes 8-PSK wrong a hundred times as often.', why: 'Half a sector of 8-PSK is 22.5 degrees. A few degrees are taken from the side the noise needs to cross, and the errors grow with the square of what is left.',
        done: (n, s) => s.m === '8' && Number(s.esn0) === 18 && n.wrong >= 100 * n.right, solution: { m: '8', error: 9, esn0: 18 } },
      { ask: 'Give QPSK the same error of at least 9 degrees and find a strength at which it is still wrong less than once in a million.', why: 'The sector of QPSK reaches 45 degrees to each side. The error takes a fifth of it, and one and a half decibels more make up for that.',
        done: (n, s) => s.m === '4' && Number(s.error) >= 9 && n.wrong < 1e-6, solution: { m: '4', error: 9, esn0: 15.5 } },
      { ask: 'Take 22 degrees from 8-PSK and see that 25 dB and more do not help.', why: 'The point now stands half a degree from the edge, and nearly half of the noise carries it over. A receiver with such a phase needs a better carrier and not more power.',
        done: (n, s) => s.m === '8' && Number(s.error) === 22 && Number(s.esn0) >= 25 && n.wrong > 0.3, solution: { m: '8', error: 22, esn0: 30 } }],
  };
  g.WaveglassLabs.sector.wrong = wrong;
})(globalThis);

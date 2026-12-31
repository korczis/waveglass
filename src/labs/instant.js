// A lab for the article on the receiver of symbols: what the neighbours of a symbol leave in it when it is read a little
// late. The pulse is the raised cosine that the sender's filter and the matched filter make together, whole and without
// noise; the receiver's own filters are cut to eight symbols, as the article says (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const REACH = 40; // neighbours counted on each side
  /** The raised cosine at `t` symbols from its middle, with the roll-off `a`. */
  function pulse(t, a) {
    if (Math.abs(t) < 1e-9) return 1;
    const sinc = Math.sin(Math.PI * t) / (Math.PI * t);
    const under = 1 - (2 * a * t) ** 2;
    return Math.abs(under) < 1e-9 ? (Math.PI / 4) * sinc : (sinc * Math.cos(Math.PI * a * t)) / under;
  }
  const near = (late, a) => Array.from({ length: 2 * REACH + 1 }, (_, i) => i - REACH).filter((k) => k).map((k) => pulse(late - k, a));
  g.WaveglassLabs.instant = {
    title: 'Read the symbol at the right moment', height: 'h-80',
    label: 'The pulse of one symbol, with the moments at which it is read itself and at which its neighbours are read',
    caption: 'The curve is the pulse of one symbol after the matched filter. The dots are what it leaves in the readings: in its own, in the middle, and in those of its neighbours. The worst case is when all neighbours push the same way.',
    controls: [
      { type: 'range', name: 'late', label: 'The reading is late by', min: 0, max: 50, step: 1, value: 0, unit: ' %' },
      { type: 'range', name: 'roll', label: 'Roll-off', min: 10, max: 50, step: 5, value: 35, unit: ' %' }],
    outputs: { own: 'left of the symbol itself', mean: 'the neighbours, on average', worst: 'the neighbours, at worst' },
    run(s) {
      const [late, roll] = [Number(s.late) / 100, Number(s.roll) / 100];
      const rest = near(late, roll);
      const num = { own: pulse(late, roll), mean: Math.sqrt(rest.reduce((a, v) => a + v * v, 0)), worst: rest.reduce((a, v) => a + Math.abs(v), 0) };
      const say = (v) => `${(100 * v).toFixed(1)} %`;
      return { num, curve: Array.from({ length: 241 }, (_, i) => [(i - 120) / 30, pulse((i - 120) / 30, roll)]),
        read: Array.from({ length: 7 }, (_, i) => [i - 3 + late, pulse(i - 3 + late, roll)]), out: { own: say(num.own), mean: say(num.mean), worst: say(num.worst) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) },
      xAxis: ui.axis({ min: -4, max: 4, name: ui.say('symbols') }), yAxis: ui.axis({ min: -0.4, max: 1.1 }),
      series: [{ type: 'line', name: ui.say('the pulse'), showSymbol: false, data: d.curve, itemStyle: { color: ui.color[0] }, lineStyle: { width: 2, color: ui.color[0] } },
        { type: 'scatter', name: ui.say('what is read'), symbolSize: 10, data: d.read, itemStyle: { color: ui.color[1] } }],
    }),
    tasks: [
      { ask: 'With a roll-off of 10 %, find how late a reading may be until the neighbours can outweigh the symbol at worst.', why: 'A steep filter saves width and pays for it here: its pulse swings long, so many neighbours reach into a reading that is late.',
        done: (n, s) => Number(s.roll) === 10 && n.worst >= n.own, solution: { late: 25, roll: 10 } },
      { ask: 'Read 20 % late or more and choose a roll-off with which the neighbours together stay under 65 % of the symbol at worst.', why: 'A wider roll-off lets the pulse die sooner. The price is the width of the channel, which grows by the same share.',
        done: (n, s) => Number(s.late) >= 20 && n.worst < 0.65 * n.own, solution: { late: 20, roll: 50 } }],
  };
})(globalThis);

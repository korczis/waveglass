// Lab: an antenna much shorter than its wave. How much of the power leaves a whip on 27 MHz, how much
// warms the ground and the coil, and what that does to the reach.
(function (g) {
  const [WAVE, SPREAD, GOOD] = [299.792458 / 27.2, 350, 200]; // m; ohms of a thin rod; the quality of the coil
  const QUARTER = WAVE / 4;
  function whip(m, ground) {
    const turn = (2 * Math.PI * Math.min(m, QUARTER)) / WAVE;
    const sent = 40 * Math.tan(turn / 2) ** 2;
    const coil = (SPREAD / Math.tan(turn)) / GOOD;
    return { sent, coil, part: sent / (sent + ground + Math.max(coil, 0)) };
  }
  const LONG = Array.from({ length: 27 }, (_, i) => 0.15 + i / 10);
  g.WaveglassLabs.whip = {
    title: 'The short whip', height: 'h-80',
    label: 'The part of the power that leaves the antenna, against its length',
    caption: 'A rod on 27.2 MHz with a coil at its foot, from the equations of this article. A quarter of the wave is 2.76 m.',
    controls: [
      { type: 'range', name: 'long', label: 'Length of the whip', min: 0.15, max: 2.75, step: 0.05, value: 1, unit: ' m' },
      { type: 'range', name: 'ground', label: 'Lost in the ground', min: 1, max: 50, step: 1, value: 20, unit: ' Ω' }],
    outputs: { sent: 'radiation resistance', part: 'leaves the antenna', reach: 'reach, of a whole whip\'s' },
    run({ long, ground }) {
      const [m, r] = [Number(long), Number(ground)];
      const [own, whole] = [whip(m, r), whip(QUARTER, r)];
      const num = { sent: own.sent, part: 100 * own.part, reach: 100 * (own.part / whole.part) ** 0.25 };
      return { num, line: LONG.map((x) => [Number(x.toFixed(2)), 100 * whip(x, r).part]), at: m, out: { sent: `${num.sent.toFixed(1)} Ω`, part: `${num.part.toFixed(0)} %`, reach: `${num.reach.toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} %` },
      xAxis: ui.axis({ min: 0, max: 2.8, name: 'm' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [{ type: 'line', name: ui.say('leaves the antenna'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('yours') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'A handheld radio has a whip of 30 cm or less. See how much leaves it, and get less than 5 %.', why: 'So short a rod hardly holds on to the air. Nearly all of the power warms the coil and what stands in for the ground, which is your hand.',
        done: (n, s) => Number(s.long) <= 0.3 && n.part < 5, solution: { long: 0.3, ground: 20 } },
      { ask: 'With a whip of 1.5 m or less, let at least half of the power leave.', why: 'The length is given by the car, but the ground is not. A magnet foot in the middle of a steel roof loses much less than one on the edge of a door.',
        done: (n, s) => Number(s.long) <= 1.5 && n.part >= 50, solution: { long: 1.5, ground: 4 } },
      { ask: 'With 20 Ω lost in the ground, find the shortest whip that still reaches at least four fifths as far as a whole one.', why: 'Near the ground the reach goes only with the fourth root of the power. A whip a little over half as long sends less than half as much and still comes four fifths of the way.',
        done: (n, s) => Number(s.ground) === 20 && n.reach >= 80 && Number(s.long) <= 1.6, solution: { long: 1.55, ground: 20 } }],
  };
})(globalThis);

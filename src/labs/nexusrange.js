// Lab: from the power of a sensor to the distance at which its words are still read. The strength needed is the one
// measured with the receiver of waveglass: 55.4 dB over the noise in one hertz, 10 dB behind the filter.
(function (g) {
  const [HEAT, NEED, MHZ] = [-174, 55.4, 433.92]; // dBm in a hertz, dB, MHz
  const free = 20 * Math.log10(MHZ) - 27.55; // the loss over the first metre, dB
  g.WaveglassLabs.nexusrange = {
    title: 'How far does a thermometer reach?', height: 'h-80',
    label: 'The strength at the receiver over what it needs, against the distance, in free space and in your surroundings',
    caption: 'From the formulas of this article, for 433.92 MHz and plain antennas. Above zero the words are read.',
    controls: [
      { type: 'range', name: 'power', label: 'The sensor sends', min: -20, max: 10, step: 1, value: 0, unit: ' dBm' },
      { type: 'range', name: 'fall', label: 'The strength falls with the power of the distance', min: 2, max: 4, step: 0.1, value: 2.8, unit: '' },
      { type: 'range', name: 'walls', label: 'Lost in walls', min: 0, max: 50, step: 1, value: 20, unit: ' dB' },
      { type: 'range', name: 'noise', label: 'Noise over that of heat', min: 3, max: 40, step: 1, value: 15, unit: ' dB' }],
    outputs: { least: 'the weakest signal that is read', far: 'it reaches', spare: 'to spare at 30 m' },
    run({ power, fall, walls, noise }) {
      const [p, n, w, f] = [power, fall, walls, noise].map(Number);
      const least = HEAT + f + NEED;
      const over = (d, k, lost) => p - free - 10 * k * Math.log10(d) - lost - least;
      const far = 10 ** ((p - free - w - least) / (10 * n));
      const curve = (k, lost) => Array.from({ length: 101 }, (_, i) => { const d = 10 ** (i / 25); return [d, over(d, k, lost)]; });
      return { num: { least, far, spare: over(30, n, w) }, space: curve(2, 0), here: curve(n, w),
        out: { least: `${least.toFixed(0)} dBm`, far: far >= 1e4 ? '> 10 km' : far >= 1e3 ? `${(far / 1e3).toFixed(1)} km` : `${far.toFixed(0)} m`, spare: `${over(30, n, w).toFixed(0)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ type: 'log', min: 1, max: 1e4, name: 'm', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -60, max: 120, name: 'dB' }),
      series: [
        { type: 'line', name: ui.say('in free space'), showSymbol: false, data: d.space, lineStyle: { width: 2, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('in your surroundings'), showSymbol: false, data: d.here, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { color: ui.ink, position: 'insideStartTop', formatter: ui.say('it needs this much') }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ yAxis: 0 }] } }],
    }),
    tasks: [
      { ask: 'Put the sensor behind walls that take 40 dB or more, and still reach 30 m, with a power of 0 dBm.', why: 'The strength of the noise counts as much as the strength of the sensor. An antenna away from computers and power supplies is worth as much as a wall less.',
        done: (n, s) => Number(s.walls) >= 40 && Number(s.power) === 0 && n.far >= 30, solution: { power: 0, fall: 2.4, walls: 40, noise: 5 } },
      { ask: 'Find a sensor that sends 0 dBm and is not heard at 10 m.', why: 'Reinforced concrete, a noisy place and an antenna behind a metal cupboard are enough. A sensor in a refrigerator is such a case.',
        done: (n, s) => Number(s.power) === 0 && n.far < 10, solution: { power: 0, fall: 3.5, walls: 45, noise: 30 } }],
  };
})(globalThis);

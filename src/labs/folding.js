// Lab: one decimating filter, 8 MS/s to 400 kS/s, and the neighbour that folds into the channel.
(function (g) {
  const { alias, lowpass, gainAt, db } = g.WaveglassLabKit;
  const [RATE, FACTOR] = [8000, 20]; // kS/s
  const OUT = RATE / FACTOR;
  const HALF = 110; // kHz: half of the channel a broadcast station fills
  g.WaveglassLabs.folding = {
    title: 'Keep the neighbour out of the channel', height: 'h-96',
    label: 'The response of the decimating filter from 0 Hz to half the input rate, the bands that fold onto the channel shaded, and the neighbour marked',
    caption: 'One stage from 8 MS/s to 400 kS/s, a windowed-sinc filter with Kaiser\'s window. Each shaded band lands on the channel once the rate is reduced.',
    controls: [
      { type: 'range', name: 'offset', label: 'Neighbour', min: 200, max: 3900, step: 50, value: 1900, unit: ' kHz' },
      { type: 'range', name: 'taps', label: 'Coefficients of the filter', min: 21, max: 401, step: 20, value: 61, unit: '' }],
    outputs: { lands: 'where the neighbour lands', rejects: 'how much weaker it gets', work: 'multiplications a second, for I and Q' },
    run({ offset, taps }) {
      const [f, n] = [Number(offset), Number(taps)];
      const h = lowpass(n, 200 / RATE, 9);
      const lands = alias(f, OUT);
      const rejects = -db(gainAt(h, f / RATE), -140);
      const response = Array.from({ length: 401 }, (_, i) => [i * 10, db(gainAt(h, (i * 10) / RATE), -140)]);
      return { num: { lands, rejects, taps: n, inside: Math.abs(lands) <= HALF }, response, f,
        out: { lands: `${lands} kHz`, rejects: `${rejects.toFixed(0)} dB`, work: `${((2 * n * OUT) / 1000).toFixed(0)} M` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: RATE / 2, name: 'kHz' }), yAxis: ui.axis({ min: -140, max: 5, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('filter'), showSymbol: false, data: d.response, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markArea: { silent: true, itemStyle: { color: ui.color[1], opacity: 0.12 }, data: Array.from({ length: 9 }, (_, i) => [{ xAxis: (i + 1) * OUT - HALF }, { xAxis: (i + 1) * OUT + HALF }]) },
        markLine: { symbol: 'none', silent: true, data: [{ xAxis: d.f, lineStyle: { type: 'solid', width: 2, color: ui.color[2] }, label: { formatter: ui.say('neighbour'), color: ui.ink } }] } }],
    }),
    tasks: [
      { ask: 'Find a neighbour that lands in the channel less than 60 dB weaker.', why: 'A short filter still passes much of the first band that folds, around 400 kHz.',
        done: (n) => n.inside && n.rejects < 60, solution: { offset: 350, taps: 61 } },
      { ask: 'Keep a neighbour at 350 kHz at least 90 dB down.', why: 'The transition from the channel\'s edge to the folding band is narrow against 8 MS/s, so one stage needs hundreds of taps. Stages reach the same with far fewer multiplications.',
        done: (n, s) => Number(s.offset) === 350 && n.rejects >= 90, solution: { offset: 350, taps: 401 } }],
  };
})(globalThis);

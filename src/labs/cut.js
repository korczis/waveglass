// Lab: the edge of a filter. How long it is and how it is faded out decide how steep and how clean it falls.
(function (g) {
  const { lowpass, gainAt, db } = g.WaveglassLabKit;
  const [RATE, PASS, STOP] = [400, 110, 170]; // kS/s and kHz: the channel filter of a broadcast station
  const [STEP, LOW] = [0.5, -140];
  g.WaveglassLabs.cut = {
    title: 'Shape the edge of a filter', height: 'h-96', label: 'What the filter lets through, from the middle of the channel to the end of the band',
    caption: 'A low-pass filter for 400 kS/s, cut at 140 kHz, computed in your browser. The station lies in the shaded part. From the line on, everything has to be held back.',
    controls: [
      { type: 'range', name: 'taps', label: 'Coefficients', min: 11, max: 201, step: 2, value: 35, unit: '' },
      { type: 'range', name: 'beta', label: 'How strongly the ends are faded', min: 0, max: 12, step: 0.1, value: 0, unit: '' }],
    outputs: { ripple: 'the highest ripple past the edge', held: 'held back from 170 kHz on', delay: 'delay' },
    run(s) {
      const [taps, beta] = [Number(s.taps), Number(s.beta)];
      const h = lowpass(taps, (PASS + STOP) / 2 / RATE, beta);
      const line = Array.from({ length: RATE / 2 / STEP + 1 }, (_, i) => [i * STEP, db(gainAt(h, (i * STEP) / RATE), LOW)]);
      let i = line.findIndex(([f]) => f >= (PASS + STOP) / 2);
      while (i + 1 < line.length && line[i + 1][1] < line[i][1]) i++;
      const top = (from) => Math.max(...line.slice(from).map(([, v]) => v));
      const num = { taps, beta, ripple: top(i), held: -top(STOP / STEP), delay: ((taps - 1) / 2 / RATE) * 1000 };
      return { num, line, out: { ripple: `${num.ripple.toFixed(0)} dB`, held: `${num.held.toFixed(0)} dB`, delay: `${num.delay.toFixed(0)} µs` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 36, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: RATE / 2, name: 'kHz', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: LOW, max: 10, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('filter'), showSymbol: false, data: d.line, itemStyle: { color: ui.color[0] }, lineStyle: { width: 2, color: ui.color[0] },
        markArea: { silent: true, itemStyle: { color: ui.color[0], opacity: 0.12 }, data: [[{ xAxis: 0 }, { xAxis: PASS }]] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: '170 kHz' }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: STOP }] } }],
    }),
    tasks: [
      { ask: 'Leave the ends as they are, take at least 151 coefficients, and look at the highest ripple.', why: 'It is still about 21 dB down. A longer filter pushes the ripples together towards the edge, but it does not make the first one lower.',
        done: (n) => n.beta === 0 && n.taps >= 151, solution: { taps: 151, beta: 0 } },
      { ask: 'Bring the highest ripple under -80 dB.', why: 'Fading the ends takes the ripples away and makes the edge wider. How strongly to fade depends only on how low the ripples have to be.',
        done: (n) => n.ripple < -80, solution: { taps: 101, beta: 8.2 } },
      { ask: 'Hold back 80 dB from 170 kHz on, with no more than 37 coefficients.', why: 'This is nearly the filter waveglass uses for broadcast, which has 35 and holds back 78 dB. Fade the ends more and the edge becomes too wide, fade them less and the ripples stand too high.',
        done: (n) => n.held >= 79.5 && n.taps <= 37, solution: { taps: 37, beta: 7.9 } }],
  };
})(globalThis);

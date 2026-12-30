// Lab: the stereo decoder with a pilot whose phase is read wrong, and what is left of the separation.
(function (g) {
  const N = 480; // 10 ms of audio at 48 kS/s
  g.WaveglassLabs.stereo = {
    title: 'Turn the pilot and lose the stereo', height: 'h-96',
    label: 'Two charts: the left and the right loudspeaker over ten milliseconds, for the chosen programme and pilot error',
    caption: 'The multiplex is decoded exactly, but for the pilot\'s phase, which you set. The decoder doubles the pilot, and with it the error.',
    controls: [
      { type: 'radio', name: 'side', label: 'The studio plays', options: [['left', 'On the left only'], ['both', 'A tone on each side']], value: 'left' },
      { type: 'range', name: 'error', label: 'Pilot phase error', min: 0, max: 90, step: 0.5, value: 0, unit: '°' }],
    outputs: { separation: 'separation of the channels', carrier: 'phase error of the 38 kHz carrier', difference: 'what is left of L-R' },
    run({ side, error }) {
      const twice = 2 * Number(error);
      const k = Math.cos((twice * Math.PI) / 180);
      const separation = Math.min(99, 20 * Math.log10((1 + Math.abs(k)) / Math.max(1e-9, 1 - Math.abs(k))));
      const [left, right] = [[], []];
      for (let i = 0; i < N; i++) {
        const t = i / 48;
        const l = Math.sin(2 * Math.PI * 0.4 * t);
        const r = side === 'both' ? 0.7 * Math.sin(2 * Math.PI * 1.1 * t) : 0;
        const [sum, difference] = [(l + r) / 2, ((l - r) / 2) * k];
        left.push([t, sum + difference]); right.push([t, sum - difference]);
      }
      return { num: { separation, k }, left, right, out: { separation: separation >= 99 ? '> 99 dB' : `${separation.toFixed(1)} dB`, carrier: `${twice}°`, difference: `${(k * 100).toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) },
      grid: [{ left: 52, right: 20, top: 28, height: '34%' }, { left: 52, right: 20, bottom: 44, height: '34%' }],
      xAxis: [0, 1].map((i) => ui.axis({ gridIndex: i, min: 0, max: 10, name: 'ms' })), yAxis: [ui.say('left'), ui.say('right')].map((name, i) => ui.axis({ gridIndex: i, min: -1.2, max: 1.2, name })),
      series: [d.left, d.right].map((data, i) => ({ type: 'line', name: i ? ui.say('right') : ui.say('left'), xAxisIndex: i, yAxisIndex: i, showSymbol: false, data, lineStyle: { width: 1.5, color: ui.color[i] }, itemStyle: { color: ui.color[i] } })),
    }),
    tasks: [
      { ask: 'How far may the pilot be off before the separation falls to 20 dB?', why: 'About 17.5 degrees of the pilot, which is 35 degrees of the 38 kHz carrier.',
        done: (n) => n.separation > 19 && n.separation < 21, solution: { side: 'left', error: 17.5 } },
      { ask: 'Make the stereo set play mono.', why: 'At 45 degrees the doubled carrier is a quarter turn off, L-R vanishes and both loudspeakers play L+R.',
        done: (n) => Math.abs(n.k) < 0.02, solution: { side: 'left', error: 45 } },
      { ask: 'Swap the loudspeakers.', why: 'At 90 degrees the doubled carrier is upside down: L-R changes its sign, and left becomes right.',
        done: (n) => n.k < -0.98, solution: { side: 'left', error: 90 } }],
  };
})(globalThis);

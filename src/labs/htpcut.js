// Lab: where to cut between a pulse and a gap. The height of the wave behind the filter follows Rayleigh's law in a gap
// and Rice's in a pulse; the cut decides which is which (algoglyph dsp/burst.rs cuts halfway between the two levels).
(function (g) {
  const { bessel } = g.WaveglassLabKit;
  const N = 1200; const TOP = 2.4; // heights up to 2.4 pulses, in as many steps
  g.WaveglassLabs.htpcut = {
    title: 'Move the cut', height: 'h-80',
    label: 'How often each height is met in a gap and in a pulse, with the place where the receiver cuts',
    caption: 'From the formulas of this article. The height 1 is that of a pulse without noise. One look at one moment; a pulse is many of them.',
    controls: [
      { type: 'range', name: 'over', label: 'The pulses over the noise', min: 3, max: 18, step: 1, value: 8, unit: ' dB' },
      { type: 'range', name: 'cut', label: 'The cut at', min: 10, max: 90, step: 1, value: 30, unit: ' %' }],
    outputs: { gap: 'gaps taken for a pulse', pulse: 'pulses taken for a gap', both: 'wrong in all', own: 'waveglass cuts at' },
    run({ over, cut }) {
      const r = 10 ** (Number(over) / 10); const c = Number(cut) / 100;
      const rayleigh = (h) => 2 * r * h * Math.exp(-r * h * h);
      const rice = (h) => 2 * r * h * Math.exp(-r * (h * h + 1)) * bessel(2 * r * h);
      const at = (i) => (i * TOP) / N;
      let miss = 0; for (let i = 0; i < N; i++) { const h = (at(i) + at(i + 1)) / 2; if (h < c) miss += (rice(h) * TOP) / N; }
      const num = { gap: 100 * Math.exp(-r * c * c), pulse: 100 * miss };
      num.both = (num.gap + num.pulse) / 2;
      // waveglass cuts halfway between the two levels it measures, and noise lifts the lower one off the ground
      const low = Math.sqrt(Math.PI / r) / 2; let high = 0; for (let i = 0; i < N; i++) { const h = (at(i) + at(i + 1)) / 2; high += (h * rice(h) * TOP) / N; }
      num.own = 50 * (low + high);
      const curve = (f) => Array.from({ length: 121 }, (_, i) => [i / 50, f(i / 50)]);
      const say = (v) => (v < 0.01 ? '< 0.01 %' : `${v.toFixed(2)} %`);
      return { num, gap: curve(rayleigh), pulse: curve(rice), cut: c, out: { gap: say(num.gap), pulse: say(num.pulse), both: say(num.both), own: `${num.own.toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 36, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) },
      xAxis: ui.axis({ min: 0, max: 2.4, name: '' }), yAxis: ui.axis({ min: 0, name: '', axisLabel: { show: false } }),
      series: [
        { type: 'line', name: ui.say('in a gap'), showSymbol: false, data: d.gap, areaStyle: { opacity: 0.15 }, lineStyle: { width: 2, color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('in a pulse'), showSymbol: false, data: d.pulse, areaStyle: { opacity: 0.15 }, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('the cut') }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.cut }] } }],
    }),
    tasks: [
      { ask: 'With the pulses 8 dB over the noise, find the cut with the fewest errors, to within a tenth of them.', why: 'The best place lies over the middle, because a gap can only err upwards. waveglass cuts halfway between the levels it measures. Noise lifts the lower one, and so its cut moves up by itself.',
        done: (n, s) => { const best = Math.min(...Array.from({ length: 81 }, (_, i) => g.WaveglassLabs.htpcut.run({ over: 8, cut: 10 + i }).num.both)); return Number(s.over) === 8 && n.both <= 1.1 * best; }, solution: { over: 8, cut: 66 } },
      { ask: 'With a cut at half height, have fewer than one wrong look in a thousand.', why: 'Every decibel more makes a far bigger difference than the one before. Between hardly ever and nearly always lie only a few of them.',
        done: (n, s) => Number(s.cut) === 50 && n.both < 0.1, solution: { over: 15, cut: 50 } }],
  };
})(globalThis);

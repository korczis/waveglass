// Lab: a window of one's own. Up to four cosines, and what their spectrum does beside a carrier.
(function (g) {
  const HARRIS = [0.35875, 0.48829, 0.14128, 0.01168];
  /** The spectrum of a long window of cosines `a`, `x` bins from its middle, as a share of the middle. */
  function shape(a, x) {
    const k = Math.round(x);
    if (Math.abs(x - k) < 1e-9) return k < a.length ? (k ? a[k] / 2 : a[0]) / a[0] : 0;
    return ((x * Math.sin(Math.PI * x)) / Math.PI) * a.reduce((sum, c, i) => sum + ((i % 2 ? -c : c) / (x * x - i * i)), 0) / a[0];
  }
  const [STEP, MOST] = [0.02, 40];
  const level = (a, x) => 20 * Math.log10(Math.abs(shape(a, x)) + 1e-9);
  /** Where the main lobe ends, and the highest of what follows. */
  function lobes(a) {
    let i = 1;
    while (level(a, (i + 1) * STEP) < level(a, i * STEP)) i++;
    let top = -180;
    for (let k = i; k * STEP <= MOST; k++) top = Math.max(top, level(a, k * STEP));
    return { edge: i * STEP, top };
  }
  g.WaveglassLabs.taper = {
    title: 'Build a window of your own', height: 'h-96', shape, label: 'The level a carrier leaves in the bins beside it under your window, and under the one waveglass uses',
    caption: 'Computed in your browser from the equation of the article. The part that does not move is what is left to one, so the middle of the window stays 1. Dashed is the window waveglass uses.',
    controls: [
      { type: 'range', name: 'one', label: 'First cosine', min: 0, max: 0.5, step: 0.001, value: 0, unit: '' },
      { type: 'range', name: 'two', label: 'Second cosine', min: 0, max: 0.2, step: 0.001, value: 0, unit: '' },
      { type: 'range', name: 'three', label: 'Third cosine', min: 0, max: 0.03, step: 0.0005, value: 0, unit: '' }],
    outputs: { top: 'highest skirt', edge: 'the main lobe ends at', noise: 'the noise one bin gathers, in bins' },
    run(s) {
      const own = [Number(s.one), Number(s.two), Number(s.three)];
      const a = [1 - own[0] - own[1] - own[2], ...own];
      const num = { ...lobes(a), noise: 1 + own.reduce((sum, c) => sum + c * c, 0) / (2 * a[0] * a[0]), two: own[1], three: own[2] };
      const line = (w) => Array.from({ length: 401 }, (_, i) => [i / 25, Math.max(-150, level(w, i / 25))]);
      return { num, lines: [line(a), line(HARRIS)], out: { top: `${num.top.toFixed(1)} dB`, edge: num.edge.toFixed(1), noise: num.noise.toFixed(2) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: 16, name: ui.say('bins'), axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: -150, max: 0, name: 'dB' }),
      series: [ui.say('your window'), ui.say('Blackman-Harris')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i], itemStyle: { color: ui.color[i] },
        lineStyle: { width: i ? 1.5 : 2, type: i ? 'dashed' : 'solid', color: ui.color[i] } })),
    }),
    tasks: [
      { ask: 'With the first cosine alone, bring the highest skirt under -40 dB.', why: 'Near 0.46 the skirts of the cosine cancel the nearest one of the plain block. That is the window named after Hamming. At exactly 0.5 the near skirt is higher, but the far ones fall away faster.',
        done: (n) => n.two === 0 && n.three === 0 && n.top < -40, solution: { one: 0.46, two: 0, three: 0 } },
      { ask: 'With two cosines, get under -69 dB.', why: 'Each cosine more can cancel one skirt more, and widens the main lobe by a bin on each side.',
        done: (n) => n.three === 0 && n.top < -69, solution: { one: 0.497, two: 0.077, three: 0 } },
      { ask: 'With all three, get under -85 dB.', why: 'You are beside the window waveglass uses. The last decibels hang on the fourth decimal place, which is why such numbers are found by a computer and not by hand.',
        done: (n) => n.top < -85, solution: { one: 0.488, two: 0.142, three: 0.012 } }],
  };
})(globalThis);

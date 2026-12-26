// Lab: a tone goes from 80 to 48 thousand samples a second, and what else comes out of it. Three ways to fill the
// places between the samples: the last one again, a straight line, and the filter of waveglass.
(function (g) {
  const { lowpass, gainAt, db } = g.WaveglassLabKit;
  const [IN, UP, OUT] = [80, 3, 48]; // kS/s
  const FAST = IN * UP;
  const taps = lowpass(307, 16.75 / FAST, 6.98);
  const box = (f) => { const x = (Math.PI * f) / FAST; return Math.abs(Math.sin(UP * x) / (UP * Math.sin(x))); };
  const gain = { hold: (f) => box(f) ** 2, line: (f) => box(f) ** 4, // powers
    filter: (f) => gainAt(taps, f / FAST) };
  const heard = (f) => { const r = f % OUT; return Math.min(r, OUT - r); };
  g.WaveglassLabs.images = {
    title: 'What else comes out?', height: 'h-80',
    label: 'The tones that come out at 48 thousand samples a second when one tone goes in at 80 thousand',
    caption: 'Computed in your browser. The tone that was meant is drawn in the first colour, everything else in the second.',
    controls: [
      { type: 'range', name: 'tone', label: 'The tone', min: 1, max: 39, step: 1, value: 10, unit: ' kHz' },
      { type: 'select', name: 'how', label: 'Between the samples', value: 'hold', options: [['hold', 'the last one again'], ['line', 'a straight line'], ['filter', 'the filter of waveglass']] }],
    outputs: { kept: 'the tone itself', worst: 'the strongest false tone', at: 'it is heard at' },
    run({ tone, how }) {
      const f = Number(tone);
      const h = gain[how];
      const all = [f, IN - f, IN + f].map((x) => [heard(x), db(h(x), -100)]);
      const right = [f < OUT / 2 ? all[0] : [0, -100], [OUT / 2, -100]]; // nothing at the edge: a series of one bar has no width
      const false_ = f < OUT / 2 ? all.slice(1) : all;
      const worst = false_.reduce((a, b) => (b[1] > a[1] ? b : a));
      return { num: { kept: f < OUT / 2 ? all[0][1] : -100, worst: worst[1], at: worst[0] }, right, wrong: false_,
        out: { kept: f < OUT / 2 ? `${all[0][1].toFixed(1)} dB` : '–', worst: `${worst[1].toFixed(0)} dB`, at: `${worst[0]} kHz` } };
    },
    option: (d, s, ui) => {
      const bars = (name, data, color) => ({ type: 'bar', name, barWidth: 8, barGap: '-100%', data, itemStyle: { color } });
      return {
        grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
        xAxis: ui.axis({ min: 0, max: 24, name: 'kHz' }), yAxis: ui.axis({ min: -100, max: 5, startValue: -100, name: 'dB' }),
        series: [bars(ui.say('the tone that was meant'), d.right, ui.color[0]), bars(ui.say('false tones'), d.wrong, ui.color[1])],
      };
    },
    tasks: [
      { ask: 'Get every false tone at least 60 dB down with a tone of 10 kHz or more.', why: 'Only the filter does this. It takes a hundred samples into account for each new one, and not one or two.',
        done: (n, s) => Number(s.tone) >= 10 && n.worst <= -60 && n.kept > -1, solution: { tone: 10, how: 'filter' } },
      { ask: 'Find a tone for which a straight line is as good as 60 dB.', why: 'A slow wave is nearly straight between two samples. This is why a line does for the lowest tones and for nothing else.',
        done: (n, s) => s.how === 'line' && n.worst <= -60, solution: { tone: 2, how: 'line' } },
      { ask: 'Make a tone sound that nobody can hear in the original.', why: 'A tone above 24 kHz has no place at the new rate. If nothing takes it out first, it is heard as another one.',
        done: (n, s) => Number(s.tone) > 24 && n.worst > -30, solution: { tone: 30, how: 'hold' } }],
  };
})(globalThis);

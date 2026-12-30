// Lab: how far an oscillator strays. The same frequency made in four ways, against the exact one.
(function (g) {
  const [TURN, RATE, BLOCK, SPAN, EVERY] = [2 * Math.PI, 8e6, 32768, 2 ** 20, 61];
  const same = (x) => x;
  const LOW = -260; // the chart's floor: under it the reference itself is no better
  /** The oscillators: each gives at(i), its [cos, -sin] at sample i, asked for in order. */
  const MADE = {
    table: (step) => (i) => { const p = Math.round(((step * i) % 1) * 1024) / 1024; return [Math.cos(TURN * p), -Math.sin(TURN * p)]; },
    single: (step) => turned(step, Math.fround, Infinity),
    double: (step) => turned(step, same, Infinity),
    restart: (step) => turned(step, same, BLOCK),
  };
  /** A number turned by one multiplication a sample, each result rounded by `r`, set anew every `block` samples. */
  function turned(step, r, block) {
    const [sr, si] = [r(Math.cos(TURN * step)), r(-Math.sin(TURN * step))];
    let [re, im, phase, n] = [1, 0, 0, 0];
    return (i) => {
      for (; n < i; n++) {
        const next = r(r(re * sr) - r(im * si));
        im = r(r(re * si) + r(im * sr)); re = next;
        if ((n + 1) % block === 0) { phase = (phase + step * block) % 1; re = Math.cos(TURN * phase); im = -Math.sin(TURN * phase); }
      }
      return [re, im];
    };
  }
  g.WaveglassLabs.drift = {
    title: 'How far does an oscillator stray?', height: 'h-96', label: 'The largest error of the oscillator so far, against the number of samples since it began',
    caption: 'An oscillator for a radio at 8 MS/s, computed in your browser and compared with the exact one. 0 dB would be an error as large as the oscillator itself. The line stops at a million samples, an eighth of a second.',
    controls: [
      { type: 'radio', name: 'made', label: 'How it is made', value: 'double', options: [['table', 'A table of 1,024 angles'], ['single', 'Turned, 32 bits'], ['double', 'Turned, 64 bits'], ['restart', 'As in waveglass']] },
      { type: 'range', name: 'at', label: 'Frequency', min: -3600, max: 3600, step: 1, value: 777, unit: ' kHz' }],
    outputs: { block: 'after one block', end: 'after a million samples', grown: 'grown by' },
    run(s) {
      const hz = Number(s.at) * 1e3;
      const step = hz / RATE;
      const own = MADE[s.made](step);
      const [line, level] = [[], (e) => Math.max(LOW, 20 * Math.log10(e + 1e-30))];
      let [most, next, block] = [0, 64, 0];
      for (let i = 0; i < SPAN + EVERY; i += EVERY) {
        const [a, b] = own(i);
        const p = (TURN * ((hz * i) % RATE)) / RATE; // whole numbers, so nothing is rounded before the division
        most = Math.max(most, Math.hypot(a - Math.cos(p), b + Math.sin(p)));
        if (i < BLOCK) block = level(most);
        if (i >= next) { line.push([next, level(most)]); next *= 2; }
      }
      const num = { made: s.made, at: Number(s.at), block, end: level(most), grown: level(most) - block };
      const say = (v) => (v <= LOW ? `< ${LOW} dB` : `${v.toFixed(0)} dB`);
      return { num, line, out: { block: say(block), end: say(num.end), grown: `${num.grown.toFixed(0)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: { ...ui.axis({ name: 'n', min: 64, max: SPAN, axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), type: 'log', logBase: 2 }, yAxis: ui.axis({ min: LOW, max: 0, name: 'dB' }),
      series: [{ type: 'line', data: d.line, itemStyle: { color: ui.color[0] }, lineStyle: { width: 2, color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('one block') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: BLOCK }] } }],
    }),
    tasks: [
      { ask: 'Find the oscillator that is wrong from the start and never gets worse.', why: 'A table rounds every angle, but each one anew, so nothing adds up. The price is an error that stays, about 50 dB under the signal.',
        done: (n) => n.made === 'table' && n.block > -60 && n.grown < 3, solution: { made: 'table', at: 300 } },
      { ask: 'Turn a number of 32 bits, and find a frequency at which it ends worse than -50 dB.', why: 'How the step is rounded depends on the frequency. Some fall well and some badly, so a test with one frequency proves little.',
        done: (n) => n.made === 'single' && n.end > -50, solution: { made: 'single', at: -1234 } },
      { ask: 'At 300 kHz, keep the error under -210 dB to the end.', why: 'The number is set anew at every block, so the errors of its turning do not add up. What still grows is the rounding of the frequency itself. It misses by less than a billionth of a hertz.',
        done: (n) => n.at === 300 && n.end < -210, solution: { made: 'restart', at: 300 } }],
  };
})(globalThis);

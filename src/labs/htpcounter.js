// Lab: three ways to know a remote, and what an old message is worth in each. A model of the idea only: the lab counts
// presses and holds no code of any device.
(function (g) {
  const PRESSES = 40; // the presses the receiver has heard before the reader begins
  g.WaveglassLabs.htpcounter = {
    title: 'A message that is worth nothing the second time', height: 'h-80',
    label: 'The number each press carries, against the numbers the receiver would accept at that moment',
    caption: 'A model of the idea. The receiver has heard 40 presses. Some more were made out of its reach.',
    controls: [
      { type: 'select', name: 'kind', label: 'The remote sends', value: 'fixed', options: [['fixed', 'the same word each time'], ['count', 'a sealed number, one higher each time'], ['ask', 'the answer to a question of the receiver']] },
      { type: 'range', name: 'missed', label: 'Presses out of reach', min: 0, max: 60, step: 1, value: 5, unit: '' },
      { type: 'range', name: 'window', label: 'Numbers ahead that the receiver accepts', min: 1, max: 60, step: 1, value: 16, unit: '' },
      { type: 'range', name: 'old', label: 'The repeated message is older by', min: 1, max: 40, step: 1, value: 10, unit: '' }],
    outputs: { own: 'the real remote', again: 'an old message, repeated', guess: 'one guess of 32 bits is right' },
    run({ kind, missed, window, old }) {
      const [m, w, back] = [Number(missed), Number(window), Number(old)];
      const own = kind !== 'count' || m < w;
      const again = kind === 'fixed';
      const open = kind === 'count' ? w : 1; // how many numbers would do right now
      const carried = Array.from({ length: PRESSES + m + 1 }, (_, i) => [i + 1, kind === 'fixed' ? 1 : i + 1]);
      const wants = PRESSES + 1;
      const [lo, hi] = kind === 'fixed' ? [0.5, 1.5] : kind === 'count' ? [wants - 0.5, wants + w - 0.5] : [PRESSES + m + 0.5, PRESSES + m + 1.5];
      return { num: { own, again, open }, carried, lo, hi, top: Math.max(hi, PRESSES + m + 1) + 5, at: PRESSES + 1 - back,
        // the two words are drawn by the chart, which translates them; here they only say yes or no
        out: { own: own ? '✓' : '✗', again: again ? '✓' : '✗', guess: `${open} : 2³²` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(0) },
      xAxis: ui.axis({ min: 0, max: d.carried.length + 2, name: ui.say('press') }), yAxis: ui.axis({ min: 0, max: Math.ceil(d.top / 10) * 10, name: ui.say('number') }),
      series: [{ type: 'line', name: ui.say('the number in the message'), showSymbol: false, data: d.carried, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markArea: { silent: true, itemStyle: { color: ui.color[2], opacity: 0.25 }, label: { color: ui.ink, position: 'top' }, data: [[{ name: ui.say('accepted now'), yAxis: d.lo }, { yAxis: d.hi }]] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('the old one') }, lineStyle: { color: ui.color[1], type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'Make the old message worthless while the real remote still works.', why: 'The receiver keeps the last number it has seen and takes only higher ones. What was sent once is always lower. The seal, computed with a secret both sides hold, keeps anyone from writing a higher number.',
        done: (n) => n.own && !n.again, solution: { kind: 'count', missed: 5, window: 16, old: 10 } },
      { ask: 'With the counted number, press so often out of reach that the real remote is refused.', why: 'The receiver must allow for lost presses, and somewhere it must stop. This is why such a remote sometimes has to be introduced again.',
        done: (n, s) => s.kind === 'count' && !n.own, solution: { kind: 'count', missed: 30, window: 16, old: 10 } }],
  };
})(globalThis);

// Lab: the fast transform, one pass at a time. Sixteen samples of a tone, and where its energy lies after each pass.
(function (g) {
  const [N, PASSES] = [16, 4];
  /** One pass over blocks of `len` places: sums into the upper half, turned differences into the lower. */
  function pass(re, im, len) {
    const h = len / 2;
    for (let i = 0; i < N; i++) {
      if (i % len >= h) continue;
      const [a, b, t] = [[re[i], im[i]], [re[i + h], im[i + h]], (-2 * Math.PI * (i % len)) / len];
      const [x, y] = [a[0] - b[0], a[1] - b[1]];
      re[i] = a[0] + b[0]; im[i] = a[1] + b[1];
      re[i + h] = x * Math.cos(t) - y * Math.sin(t); im[i + h] = x * Math.sin(t) + y * Math.cos(t);
    }
  }
  g.WaveglassLabs.butterfly = {
    title: 'Watch the energy gather', height: 'h-80', pass, label: 'The strength of the value in each of sixteen places of memory, after the chosen number of passes',
    caption: 'Sixteen samples of one tone, transformed in place by the pass of the article. Before the first pass the places hold samples, after the fourth they hold bins, though not in order.',
    controls: [
      { type: 'range', name: 'tone', label: 'Turns of the tone in the block', min: 0, max: 15, step: 1, value: 4, unit: '' },
      { type: 'range', name: 'passes', label: 'Passes done', min: 0, max: PASSES, step: 1, value: 0, unit: '' }],
    outputs: { used: 'places with energy', first: 'the first of them', pairs: 'pairs computed so far' },
    run(s) {
      const [tone, passes] = [Number(s.tone), Number(s.passes)];
      const turn = Array.from({ length: N }, (_, n) => (2 * Math.PI * tone * n) / N);
      const [re, im] = [turn.map(Math.cos), turn.map(Math.sin)];
      for (let p = 0; p < passes; p++) pass(re, im, N >> p);
      const bars = re.map((x, i) => [i, Math.hypot(x, im[i])]);
      const lit = bars.filter(([, v]) => v > 1e-6);
      const num = { tone, passes, used: lit.length, first: lit[0][0], pairs: (passes * N) / 2 };
      return { num, bars, out: { used: String(num.used), first: String(num.first), pairs: String(num.pairs) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 40, top: 32, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(1) },
      xAxis: ui.axis({ type: 'category', name: ui.say('place'), data: d.bars.map(([i]) => String(i)) }), yAxis: ui.axis({ min: 0, max: N, interval: 4, name: ui.say('strength') }),
      series: [{ type: 'bar', name: ui.say('strength'), data: d.bars, barWidth: '60%', itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'Do as many passes as it takes to gather the tone in one place.', why: 'Each pass halves the number of places and doubles the value in them. Sixteen is two to the fourth, so four passes are enough.',
        done: (n) => n.used === 1, solution: { tone: 4, passes: 4 } },
      { ask: 'After one pass, have the whole tone in the lower half, in places 8 to 15.', why: 'The first pass sorts by the last binary digit of the frequency: even ones go to the upper half, odd ones to the lower.',
        done: (n) => n.passes === 1 && n.first >= 8, solution: { tone: 5, passes: 1 } },
      { ask: 'Find a tone between 1 and 14 whose energy ends in the place of its own number.', why: 'The place is the frequency with its binary digits read backwards. 6 is 0110 and 9 is 1001, the same from both ends.',
        done: (n) => n.passes === PASSES && n.tone > 0 && n.tone < N - 1 && n.first === n.tone, solution: { tone: 6, passes: 4 } }],
  };
})(globalThis);

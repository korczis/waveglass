// Lab: what a word of 28 bits can prove by itself. A wrong word that passes, for a fixed tail (the chip's 0101), for four
// bits computed from the others (x^4 + x + 1), and for three words in a row that must be equal.
(function (g) {
  const [ALL, TAIL] = [28, 4];
  // how many ones each of the sixteen sums of the four checks has: from them follows what they miss (MacWilliams)
  const weights = (() => {
    const col = []; let r = 1; for (let i = 0; i < ALL; i++) { col.push(r); r = (r << 1) ^ (r & 8 ? 0b10011 : 0); }
    const odd = (v) => (v ^ (v >> 1) ^ (v >> 2) ^ (v >> 3)) & 1;
    return Array.from({ length: 16 }, (_, m) => col.filter((c) => odd(c & m)).length);
  })();
  const passes = {
    none: (p) => 1 - (1 - p) ** ALL,
    tail: (p) => (1 - p) ** TAIL * (1 - (1 - p) ** (ALL - TAIL)),
    sum: (p) => weights.reduce((a, w) => a + (1 - 2 * p) ** w, 0) / 16 - (1 - p) ** ALL,
    three: (p) => (p ** 3 + (1 - p) ** 3) ** ALL - (1 - p) ** (3 * ALL),
  };
  const read = (p) => ({ none: 1, tail: (1 - p) ** TAIL, sum: weights.reduce((a, w) => a + (1 - 2 * p) ** w, 0) / 16, three: (p ** 3 + (1 - p) ** 3) ** ALL });
  g.WaveglassLabs.htpguard = {
    title: 'How does a word prove itself?', height: 'h-80',
    label: 'The share of wrong words that a receiver would believe, against how often a single bit is wrong, for four kinds of proof',
    caption: 'From the formulas of this article, for a word of 28 bits whose bits fail one by one and by chance.',
    controls: [
      { type: 'range', name: 'wrong', label: 'Wrong bits', min: 0.1, max: 10, step: 0.1, value: 2, unit: ' %' },
      { type: 'select', name: 'proof', label: 'The receiver asks for', value: 'none', options: [['none', 'no proof'], ['tail', 'the fixed end 0101'], ['sum', 'four bits computed from the others'], ['three', 'three equal words']] }],
    outputs: { all: 'words with a fault', pass: 'wrong ones that are believed', given: 'what is believed is wrong' },
    run({ wrong, proof }) {
      const p = Number(wrong) / 100;
      const pass = Math.max(0, passes[proof](p));
      const num = { all: 100 * passes.none(p), pass: 100 * pass, given: (100 * pass) / read(p)[proof] };
      const curve = (k) => Array.from({ length: 100 }, (_, i) => { const x = (i + 1) / 10; return [x, Math.max(1e-6, 100 * passes[k](x / 100))]; });
      const say = (v) => (v < 0.001 ? '< 0.001 %' : `${v.toPrecision(2)} %`);
      return { num, curves: { none: curve('none'), tail: curve('tail'), sum: curve('sum'), three: curve('three') }, at: Number(wrong), out: { all: say(num.all), pass: say(num.pass), given: say(num.given) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: 72, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toPrecision(2)} %` },
      xAxis: ui.axis({ min: 0, max: 10, name: '%' }), yAxis: ui.axis({ type: 'log', min: 1e-6, max: 100, name: '%', axisLabel: { color: ui.muted, formatter: (v) => String(v) } }),
      series: [['none', ui.say('no proof')], ['tail', ui.say('the fixed end 0101')], ['sum', ui.say('four computed bits')], ['three', ui.say('three equal words')]].map(([k, name], i) => ({ type: 'line', name, showSymbol: false, data: d.curves[k],
        lineStyle: { width: k === s.proof ? 3 : 1.5, type: k === s.proof ? 'solid' : 'dashed', color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'With 2 % wrong bits, find the proof that lets through fewer wrong words than one in ten thousand.', why: 'For three words to be equal and wrong, the same bit must fail three times. That is far rarer than any fault inside one word.',
        done: (n, s) => Number(s.wrong) === 2 && n.pass < 0.01, solution: { wrong: 2, proof: 'three' } },
      { ask: 'With the fixed end, find the place where more than a third of the words are wrong and still believed.', why: 'The end only shows faults that hit the end. The 24 bits that carry the message have no guard at all.',
        done: (n, s) => s.proof === 'tail' && n.pass > 100 / 3, solution: { wrong: 3, proof: 'tail' } },
      { ask: 'Let four bits be computed from the others, and see that with 1 % wrong bits fewer than one word in a hundred passes wrongly.', why: 'The same four bits, used otherwise. Every single wrong bit is noticed now, and of the rest about one in sixteen slips through.',
        done: (n, s) => s.proof === 'sum' && Number(s.wrong) >= 1 && n.pass < 1, solution: { wrong: 1, proof: 'sum' } }],
  };
})(globalThis);

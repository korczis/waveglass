// Lab: what saying it several times is good for. Another sender talks into a press now and then; a word is whole when
// none of it is touched, and the receiver wants a number of equal words before it believes one.
(function (g) {
  const [UNIT, UNITS] = [0.3, 128]; // ms, and the units of a word with its start
  const word = UNIT * UNITS;
  const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; };
  const atLeast = (n, k, q) => { let sum = 0; for (let i = k; i <= n; i++) sum += choose(n, i) * q ** i * (1 - q) ** (n - i); return sum; };
  const whole = (often, long) => Math.exp((-often * (word + long)) / 1e3);
  g.WaveglassLabs.evrepeat = {
    title: 'Why four times?', height: 'h-80',
    label: 'The share of presses that are read, against how often another sender talks into them, for one, two and three equal words',
    caption: 'From the formulas of this article, for a clock of 300 µs, where a word lasts 38 ms.',
    controls: [
      { type: 'range', name: 'words', label: 'The remote says it', min: 1, max: 12, step: 1, value: 4, unit: ' ×' },
      { type: 'range', name: 'often', label: 'Others talk into it', min: 0, max: 20, step: 0.5, value: 6, unit: ' / s' },
      { type: 'range', name: 'long', label: 'Each time for', min: 1, max: 60, step: 1, value: 10, unit: ' ms' },
      { type: 'select', name: 'need', label: 'The receiver believes', value: '3', options: [['1', 'one word'], ['2', 'two equal words'], ['3', 'three equal words']] }],
    outputs: { one: 'a single word stays whole', read: 'presses that are read', time: 'a press takes' },
    run({ words, often, long, need }) {
      const [n, k, d] = [Number(words), Number(need), Number(long)];
      const q = whole(Number(often), d);
      const read = atLeast(n, k, q);
      const line = (m) => Array.from({ length: 81 }, (_, i) => [i / 4, 100 * atLeast(n, m, whole(i / 4, d))]);
      return { num: { q, read: 100 * read, ms: n * word }, lines: [1, 2, 3].map(line), at: Number(often),
        out: { one: `${(100 * q).toFixed(0)} %`, read: `${(100 * read).toFixed(0)} %`, time: `${(n * word).toFixed(0)} ms` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} %` },
      xAxis: ui.axis({ min: 0, max: 20, name: '1/s' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [ui.say('one word'), ui.say('two equal words'), ui.say('three equal words')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i],
        lineStyle: { width: String(i + 1) === s.need ? 3 : 1.5, type: String(i + 1) === s.need ? 'solid' : 'dashed', color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'With others talking six times a second for 10 ms, have nine presses in ten read, and still ask for three equal words.', why: 'More words give more chances, but the press takes longer. Six words are not enough here, and a finger stays on a button for about as long as eight.',
        done: (n, s) => Number(s.often) === 6 && Number(s.long) === 10 && s.need === '3' && n.read >= 90, solution: { words: 6, often: 6, long: 10, need: '3' } },
      { ask: 'Find a place where one word would do for nine presses in ten, and three equal words come in less than half.', why: 'This is the price of being careful. Whoever believes a single word reads more, and among it are words that were damaged into other words.',
        done: (n, s) => { const [k, q] = [Number(s.words), n.q]; return atLeast(k, 1, q) >= 0.9 && atLeast(k, 3, q) < 0.5; }, solution: { words: 4, often: 14, long: 10, need: '1' } }],
  };
})(globalThis);

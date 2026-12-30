// Lab: what a change of the rate to 48 thousand costs, for several rates that come in. The work depends on how
// steep the filter is, and the length of the stored list on the whole numbers of the ratio.
(function (g) {
  const [OUT, PASS] = [48, 15]; // kS/s, kHz
  const common = (a, b) => (b ? common(b, a % b) : a);
  const plan = (rate, stop, atten) => {
    const [a, b] = [Math.round(rate * 10), OUT * 10];
    const up = b / common(a, b);
    const stored = Math.ceil(((atten - 7.95) * rate * up) / (14.36 * (stop - PASS))) + 1;
    return { up, down: a / common(a, b), stored, each: Math.ceil(stored / up) };
  };
  g.WaveglassLabs.ratio = {
    title: 'What does it cost?', height: 'h-80',
    label: 'The multiplications a second, against the frequency from which on the filter must hold back everything',
    caption: 'The filter passes everything up to 15 kHz. The length follows from the rule of Kaiser. The pilot of a station in stereo lies at 19 kHz.',
    controls: [
      { type: 'select', name: 'rate', label: 'Samples a second coming in', value: '80', options: [['44.1', '44,100'], ['64', '64,000'], ['80', '80,000'], ['96', '96,000'], ['250', '250,000']] },
      { type: 'range', name: 'stop', label: 'Nothing gets through from', min: 16, max: 33, step: 0.5, value: 18.5, unit: ' kHz' },
      { type: 'select', name: 'atten', label: 'Held back by', value: '72', options: [['50', '50 dB'], ['72', '72 dB'], ['96', '96 dB']] }],
    outputs: { ratio: 'up by / down by', stored: 'numbers to store', work: 'multiplications a second' },
    run({ rate, stop, atten }) {
      const at = (x) => plan(Number(rate), x, Number(atten));
      const p = at(Number(stop));
      const work = (q) => (q.each * OUT) / 1000; // millions
      return { num: { ...p, work: work(p) }, line: Array.from({ length: 69 }, (_, i) => [16 + i / 4, work(at(16 + i / 4))]), at: Number(stop),
        out: { ratio: `${p.up} / ${p.down}`, stored: String(p.stored), work: `${work(p).toFixed(1)} M` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} M` },
      xAxis: ui.axis({ min: 16, max: 33, name: 'kHz' }), yAxis: ui.axis({ min: 0, name: 'M' }),
      series: [{ type: 'line', name: ui.say('multiplications a second'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { symbol: 'none', silent: true, label: { color: ui.ink }, data: [{ xAxis: d.at, label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' } }, { xAxis: 19, label: { formatter: ui.say('pilot') }, lineStyle: { color: ui.color[1], type: 'solid' } }] } }],
    }),
    tasks: [
      { ask: 'Find a rate that needs more than ten thousand stored numbers for a filter down to 72 dB.', why: 'From 44,100 the ratio is 160 to 147, so there are 160 short lists instead of three. The work for each sample is no larger, only the memory.',
        done: (n, s) => s.atten === '72' && n.stored > 1e4, solution: { rate: '44.1', stop: 17, atten: '72' } },
      { ask: 'From 80,000, do it with less than 2 million multiplications a second and hold back 72 dB.', why: 'If only folding counted, the filter would have time until 33 kHz. But then the pilot at 19 kHz would be in the sound.',
        done: (n, s) => s.rate === '80' && s.atten === '72' && n.work < 2, solution: { rate: '80', stop: 27, atten: '72' } },
      { ask: 'From 80,000, hold the pilot back by 96 dB with less than 9 million multiplications a second.', why: 'Every decibel costs the same. A hundred of them are a little more than twice as hard as fifty.',
        done: (n, s) => s.rate === '80' && s.atten === '96' && Number(s.stop) <= 19 && n.work < 9, solution: { rate: '80', stop: 18.5, atten: '96' } }],
  };
})(globalThis);

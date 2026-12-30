// Lab: the long silence before each word, and when a receiver takes it for the end. The words of one press stay together
// only while the pilot is shorter than the quiet the receiver waits for (algoglyph dsp/burst.rs: QUIET_S, LONGEST_S).
(function (g) {
  const [PILOT, REST, LONGEST, SLOWEST] = [36, 37, 1250, 650]; // units of silence, units of start pulse and bits, ms, µs (protocols/ht12e.rhai)
  g.WaveglassLabs.htpilot = {
    title: 'Is it a pause, or is it the end?', height: 'h-80',
    label: 'The words the receiver finds in one burst against the clock of the chip, for the quiet it waits for',
    caption: 'From the formulas of this article. A burst is over when its frequency has been quiet for the time you choose; waveglass waits 25 ms.',
    controls: [
      { type: 'range', name: 'unit', label: 'The clock of the chip', min: 150, max: 1000, step: 10, value: 330, unit: ' µs' },
      { type: 'range', name: 'quiet', label: 'The receiver waits for', min: 5, max: 60, step: 1, value: 25, unit: ' ms' },
      { type: 'range', name: 'words', label: 'Words while the button is down', min: 4, max: 60, step: 1, value: 4, unit: '' }],
    outputs: { pilot: 'the pilot lasts', words: 'words in one burst', late: 'the reading comes after' },
    run({ unit, quiet, words }) {
      const [u, w, n] = [Number(unit) / 1e3, Number(quiet), Number(words)];
      // a burst is cut at its longest, and what is left begins a new one
      const inOne = (clock) => (PILOT * clock >= w ? 1 : Math.min(n, 1 + Math.floor((LONGEST - REST * clock) / ((PILOT + REST) * clock))));
      const got = inOne(u);
      const long = (got * (PILOT + REST) - PILOT) * u;
      // one word a burst: equal ones are counted together, and the third is believed (native/devices.rs)
      const alone = (3 * (PILOT + REST) - PILOT) * u + w;
      const late = got === 1 ? alone : got < n ? Math.min(long, LONGEST) : long + w;
      const curve = Array.from({ length: 171 }, (_, i) => [150 + 5 * i, inOne((150 + 5 * i) / 1e3)]);
      return { num: { pilot: PILOT * u, words: got, late }, curve, at: Number(unit),
        out: { pilot: `${(PILOT * u).toFixed(1)} ms`, words: String(got), late: Number(unit) <= SLOWEST ? `${late.toFixed(0)} ms` : '–' } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 32, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(0) },
      xAxis: ui.axis({ min: 150, max: 1000, name: 'µs', axisLine: { onZero: false } }), yAxis: ui.axis({ min: 0, max: Math.max(5, Math.ceil(Math.max(...d.curve.map(([, v]) => v)) * 1.1)), name: ui.say('words') }),
      series: [{ type: 'line', name: ui.say('words in one burst'), step: 'end', showSymbol: false, data: d.curve, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, position: 'insideEndTop', formatter: (p) => (p.data.yAxis ? ui.say('three words') : '') }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ yAxis: 3 }, { xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'With the 25 ms of waveglass, find a clock so slow that each word becomes a burst of its own.', why: 'The pilot is 36 units long. From about 700 µs on it is longer than the wait, and the words come one by one. waveglass counts equal words of several bursts together, but it takes no clock of this chip slower than 650 µs, so nothing is read.',
        done: (n, s) => Number(s.quiet) === 25 && n.words === 1, solution: { unit: 700, quiet: 25, words: 4 } },
      { ask: 'Keep the words of a clock of 900 µs or slower in one burst.', why: 'A longer wait keeps the words together. The record would have to take such a clock as well. A longer wait also joins two devices that send one after the other, and each reading comes later.',
        done: (n, s) => Number(s.unit) >= 900 && n.words >= 3, solution: { unit: 900, quiet: 35, words: 4 } },
      { ask: 'Keep the button down until the burst is cut in parts.', why: 'No burst is followed for longer than 1.25 s. Each part has many words, so the press is read again and again while it lasts.',
        done: (n, s) => n.words > 1 && n.words < Number(s.words), solution: { unit: 330, quiet: 25, words: 60 } }],
  };
})(globalThis);

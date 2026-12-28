// Lab: a radio that goes through a range window by window. How long a pass takes, and how likely it is to
// be looking when a sender speaks.
(function (g) {
  const LENGTHS = Array.from({ length: 41 }, (_, i) => 10 ** (-1 + i / 10)); // s, 0.1 to 1000
  /** How many windows a pass has: over the range once, and once more half a window aside (native/core/sweep.rs). */
  const windows = (range, rate) => 2 * Math.ceil((range / rate) * 1.25) + 1;
  g.WaveglassLabs.rounds = {
    title: 'Was it looking?', height: 'h-80',
    label: 'How likely a scan is to have seen a sender once within an hour, against how long the sender speaks',
    caption: 'From the equations of this guide. A sender that speaks at its own time, on a frequency that two windows of a pass see.',
    controls: [
      { type: 'range', name: 'range', label: 'The range', min: 1, max: 100, step: 1, value: 40, unit: ' MHz' },
      { type: 'select', name: 'rate', label: 'Width of a window', value: '2', options: [['1', '1 MHz'], ['2', '2 MHz'], ['8', '8 MHz'], ['20', '20 MHz']] },
      { type: 'range', name: 'look', label: 'It looks at each for', min: 200, max: 5000, step: 100, value: 500, unit: ' ms' },
      { type: 'range', name: 'speaks', label: 'The sender speaks for', min: 0.1, max: 30, step: 0.1, value: 1, unit: ' s' },
      { type: 'range', name: 'every', label: 'It speaks every', min: 1, max: 60, step: 1, value: 30, unit: ' min' }],
    outputs: { pass: 'a pass takes', once: 'seen in one pass', hour: 'seen within an hour' },
    run({ range, rate, look, speaks, every }) {
      const [l, t] = [Number(look) / 1000, 60 * Number(every)];
      const pass = windows(Number(range), Number(rate)) * l;
      const chance = (b, looks) => 1 - (1 - Math.min(1, (b + l) / t)) ** looks;
      const hour = (b) => 100 * chance(b, (2 * 3600) / pass);
      const num = { pass, once: 100 * chance(Number(speaks), 2), hour: hour(Number(speaks)) };
      return { num, line: LENGTHS.map((b) => [b, hour(b)]), at: Number(speaks), out: { pass: `${pass.toFixed(0)} s`, once: `${num.once.toFixed(1)} %`, hour: `${num.hour.toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} %` },
      xAxis: ui.axis({ type: 'log', min: 0.1, max: 1000, name: 's' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [{ type: 'line', name: ui.say('seen within an hour'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('yours') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'Go through 40 MHz in no more than 8 s, and still look at each window for half a second.', why: 'Only a wider window makes a pass shorter without shortening the look. A radio that takes in 8 MHz at once has a quarter of the way to go.',
        done: (n, s) => Number(s.range) === 40 && Number(s.look) >= 500 && n.pass <= 8, solution: { range: 40, rate: '8', look: 500, speaks: 1, every: 30 } },
      { ask: 'A sender speaks for 1 s every 30 minutes. See it within an hour with a chance of at least 90 %, on whatever range you like.', why: 'So rare a sender is caught by standing still, not by going about. If the range is one window, use a job that watches or decodes.',
        done: (n, s) => Number(s.speaks) <= 1 && Number(s.every) === 30 && n.hour >= 90, solution: { range: 1, rate: '2', look: 500, speaks: 1, every: 30 } },
      { ask: 'Keep the 40 MHz and windows of 2 MHz, and find a sender with calls of 10 s or less that is seen within an hour almost surely, 95 % or more.', why: 'A sender that speaks for ten seconds every few minutes is on the air often enough. A scan shows who is there again and again, and it misses who comes once.',
        done: (n, s) => Number(s.range) === 40 && s.rate === '2' && Number(s.speaks) <= 10 && n.hour >= 95, solution: { range: 40, rate: '2', look: 500, speaks: 10, every: 5 } }],
  };
})(globalThis);

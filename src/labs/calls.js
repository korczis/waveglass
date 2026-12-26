// Lab: when a call begins and when it is over. The rule is the one of src/activity.js: open, close, wait.
(function (g) {
  const { gauss } = g.WaveglassLabKit;
  const [EVERY, LONG] = [0.1, 40]; // s from look to look, s in all
  const SAID = [[3, 11], [15, 21], [26, 36]]; // the calls there were
  const levels = (strong) => {
    const noise = gauss(3);
    return Array.from({ length: LONG / EVERY }, (_, i) => {
      const t = i * EVERY;
      const wave = 4 * Math.sin(2.1 * t) + 1.5 * noise(); // it fades and comes back
      return Math.max(0, SAID.some(([a, b]) => t >= a && t < b) ? strong + wave : 2 + 0.7 * noise());
    });
  };
  /** The calls a log would hold: opens at `open`, closes once under `close` for `hang` s. */
  function log(seen, open, close, hang) {
    const calls = [];
    let [now, below] = [null, null];
    seen.forEach((level, i) => {
      const t = i * EVERY;
      if (level >= close) below = null; else below = below ?? t;
      if (!now && level >= open) { now = [t, LONG]; calls.push(now); }
      else if (now && below !== null && t - below >= hang - 1e-9) { now[1] = below; now = null; }
    });
    return calls;
  }
  g.WaveglassLabs.calls = {
    title: 'Write down three calls as three', height: 'h-96', label: 'The level of a channel over forty seconds, the calls there were and the calls the log would hold', EVERY, levels, log,
    caption: 'A model of a fading signal, read ten times a second by the rule the page uses. The page opens at 10 dB, closes at 7 dB and waits 0.4 s.',
    controls: [
      { type: 'range', name: 'open', label: 'Opens at', min: 3, max: 20, step: 0.5, value: 10, unit: ' dB' },
      { type: 'range', name: 'gap', label: 'Closes lower by', min: 0, max: 12, step: 0.5, value: 0, unit: ' dB' },
      { type: 'range', name: 'hang', label: 'Waits before it closes', min: 0, max: 6, step: 0.1, value: 0, unit: ' s' },
      { type: 'range', name: 'strong', label: 'The signal stands over the noise by', min: 6, max: 30, step: 1, value: 12, unit: ' dB' }],
    outputs: { calls: 'calls in the log, of 3', time: 'time on the air in the log', truth: 'time on the air in truth' },
    run(s) {
      const [open, strong, hang] = [Number(s.open), Number(s.strong), Number(s.hang)];
      const seen = levels(strong);
      const found = log(seen, open, open - Number(s.gap), hang);
      const sum = (xs) => xs.reduce((t, [a, b]) => t + b - a, 0);
      const num = { calls: found.length, time: sum(found), truth: sum(SAID), strong, gap: Number(s.gap), hang };
      const bar = (xs, y) => [[0, null], ...xs.flatMap(([a, b]) => [[a, y], [b, y], [b, null]]), [LONG, null]];
      return { num, seen: seen.map((v, i) => [i * EVERY, v]), bars: [bar(SAID, -2), bar(found, -5)], open, close: open - num.gap,
        out: { calls: String(num.calls), time: `${num.time.toFixed(1)} s`, truth: `${num.truth.toFixed(1)} s` } };
    },
    option: (d, s, ui) => {
      const thick = (name, data, color) => ({ type: 'line', name, data, showSymbol: false, silent: true, tooltip: { show: false }, lineStyle: { width: 8, color, cap: 'butt' }, itemStyle: { color } });
      const mark = (yAxis, type) => ({ yAxis, lineStyle: { type, color: ui.muted }, label: { show: false } });
      return { grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` }, legend: { top: 0, textStyle: { color: ui.ink } },
        xAxis: ui.axis({ min: 0, max: LONG, name: 's', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: -8, max: 40, name: 'dB' }),
        series: [{ type: 'line', name: ui.say('level'), data: d.seen, showSymbol: false, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { symbol: 'none', silent: true, data: [mark(d.open, 'dashed'), mark(d.close, 'dotted')] } },
        thick(ui.say('the calls'), d.bars[0], ui.color[2]), thick(ui.say('the log'), d.bars[1], ui.color[1])] };
    },
    tasks: [
      { ask: 'With a signal of 12 dB, get exactly three calls into the log.', why: 'With one threshold and no wait every dip ends a call. A lower threshold for closing and a short wait bridge the dips.',
        done: (n) => n.strong === 12 && n.calls === 3, solution: { open: 10, gap: 3, hang: 0.4, strong: 12 } },
      { ask: 'Make the log take separate calls for one.', why: 'A wait longer than the silence between two calls joins them. The log then holds fewer calls and too much time.',
        done: (n) => n.calls > 0 && n.calls < 3 && n.time > n.truth, solution: { open: 10, gap: 3, hang: 6, strong: 12 } },
      { ask: 'With a signal of 8 dB or less, still get three calls.', why: 'A weak signal needs a lower threshold, close to the noise. It works here because one channel is watched; over thousands of bins the noise would open some.',
        done: (n) => n.strong <= 8 && n.calls === 3, solution: { open: 7, gap: 3, hang: 1.5, strong: 8 } }],
  };
})(globalThis);

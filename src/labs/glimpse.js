// Lab: a radio that looks for a moment, many times a second, and a sender that speaks for a moment.
(function (g) {
  const EVERY = 100; // ms from one look to the next
  const OPENS = 10; // dB over the noise
  const TRIALS = 4000;
  /** How much of a burst has to fall into a look of `look` ms for it to open a channel, in ms. */
  const least = (look, strong) => (look * (10 ** (OPENS / 10) - 1)) / 10 ** (strong / 10);
  /** The chance that a burst of `long` ms is seen by one of the looks. */
  const chance = (long, look, strong) => { const m = least(look, strong); return m > Math.min(long, look) ? 0 : Math.min(1, (long + look - 2 * m) / EVERY); };
  /** The same, counted: bursts that begin at places spread evenly between two looks. */
  function counted(long, look, strong) {
    let seen = 0;
    for (let i = 0; i < TRIALS; i++) {
      const from = ((i + 0.5) / TRIALS) * EVERY;
      const inside = [0, 1, 2, 3].map((k) => Math.min(from + long, k * EVERY + look) - Math.max(from, k * EVERY));
      if (Math.max(...inside) >= least(look, strong)) seen++;
    }
    return seen / TRIALS;
  }
  g.WaveglassLabs.glimpse = {
    title: 'Catch a burst between two looks', height: 'h-96', label: 'The chance to see a burst against its length, for one burst and for a sender that repeats it',
    caption: 'Computed in your browser for ten looks a second and a channel that opens 10 dB over the noise. The first number is counted from 4000 bursts.',
    controls: [
      { type: 'range', name: 'long', label: 'The burst lasts', min: 0.5, max: 150, step: 0.5, value: 20, unit: ' ms' },
      { type: 'range', name: 'times', label: 'It is sent', min: 1, max: 30, step: 1, value: 3, unit: '×' },
      { type: 'range', name: 'strong', label: 'It stands over the noise by', min: 10, max: 50, step: 1, value: 25, unit: ' dB' },
      { type: 'range', name: 'look', label: 'One look lasts', min: 1, max: 100, step: 1, value: 4, unit: ' ms' }],
    outputs: { one: 'bursts seen', any: 'chance that at least one is seen', lost: 'level lost in a look' },
    run(s) {
      const [long, times, strong, look] = [Number(s.long), Number(s.times), Number(s.strong), Number(s.look)];
      const any = (p) => 1 - (1 - p) ** times;
      const num = { one: counted(long, look, strong), any: any(chance(long, look, strong)), lost: 10 * Math.log10(Math.min(long, look) / look), long, times, look };
      const line = (f) => Array.from({ length: 300 }, (_, i) => [(i + 1) / 2, 100 * f(chance((i + 1) / 2, look, strong))]);
      const pct = (p) => `${(100 * p).toFixed(0)} %`;
      return { num, lines: [line((p) => p), line(any)], out: { one: pct(num.one), any: pct(num.any), lost: `${(num.lost + 0).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} %` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: 150, name: 'ms' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [ui.say('one burst'), ui.say('at least one of them')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i], lineStyle: { width: 2, color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        markPoint: { symbol: 'circle', symbolSize: 12, silent: true, label: { show: false }, data: [{ coord: [d.num.long, 100 * [d.num.one, d.num.any][i]] }] } })),
    }),
    tasks: [
      { ask: 'With looks of 5 ms or less, see a burst of 20 ms or less with a chance of 90 %.', why: 'One burst is easily missed. Senders that matter repeat theirs, and each repetition is a new chance.',
        done: (n) => n.look <= 5 && n.long <= 20 && n.any >= 0.9, solution: { long: 20, times: 10, strong: 25, look: 4 } },
      { ask: 'Find a burst that no look ever sees, however often it is sent.', why: 'A burst much shorter than the look fills only a part of it, and the rest is noise. Averaged over the look it stays under the threshold.',
        done: (n) => n.any === 0 && n.times >= 10, solution: { long: 0.5, times: 30, strong: 15, look: 20 } },
      { ask: 'Find the shortest burst that is never missed, to within 10 ms, with looks of 5 ms or less.', why: 'It has to reach from one look to the next. What is shorter can fall between them.',
        done: (n, s) => n.look <= 5 && n.one === 1 && n.long <= EVERY + 10 && Number(s.times) === 1, solution: { long: 100, times: 1, strong: 30, look: 4 } }],
  };
})(globalThis);

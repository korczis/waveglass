// Lab: many thermometers that do not listen before they speak. The chance that a burst of twelve equal words keeps three
// of them free of all others (proved in the article from two gaps of a random sequence; Abramson's channel, 1970).
(function (g) {
  const [WORD, WORDS] = [0.0785, 12]; // s for a word at 21.5 °C and 45 % with its start, words a burst
  const chance = (n, every, need) => {
    const [l, rate] = [WORD * WORDS, (n - 1) / every];
    const spare = l - need * WORD; // how much of the burst may be lost
    return Math.exp(-2 * rate * l + rate * spare) * (1 + rate * spare);
  };
  g.WaveglassLabs.nexusair = {
    title: 'How many can talk at once?', height: 'h-80',
    label: 'The share of readings that get through, against the number of thermometers in reach, for one and for all twelve words needed',
    caption: 'From the formula of this article: all are equally strong, on the same frequency, and send at moments of their own.',
    controls: [
      { type: 'range', name: 'devices', label: 'Thermometers in reach', min: 1, max: 100, step: 1, value: 30, unit: '' },
      { type: 'range', name: 'every', label: 'Each sends every', min: 10, max: 120, step: 5, value: 60, unit: ' s' },
      { type: 'range', name: 'need', label: 'Equal words needed', min: 1, max: 12, step: 1, value: 12, unit: '' }],
    outputs: { busy: 'the air is in use', read: 'a reading gets through', wait: 'from one reading to the next' },
    run({ devices, every, need }) {
      const [n, t, k] = [Number(devices), Number(every), Number(need)];
      const p = chance(n, t, k);
      const curve = (m) => Array.from({ length: 100 }, (_, i) => [i + 1, 100 * chance(i + 1, t, m)]);
      const load = (n * WORD * WORDS) / t;
      return { num: { read: 100 * p, load: 100 * load, wait: t / p }, own: curve(k), all: curve(12), at: n,
        out: { busy: `${(100 * (1 - Math.exp(-load))).toFixed(0)} %`, read: `${(100 * p).toFixed(0)} %`, wait: t / p > 3600 ? '> 1 h' : `${(t / p).toFixed(0)} s` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} %` },
      xAxis: ui.axis({ min: 0, max: 100, name: '' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [
        { type: 'line', name: ui.say('all twelve words'), showSymbol: false, data: d.all, lineStyle: { width: 2, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('as many as you ask for'), showSymbol: false, data: d.own, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'With 30 thermometers that send once a minute, have more than half of the readings get through.', why: 'If all twelve words had to come through, four readings in ten would. Three words are enough, so a burst may lose most of itself and still be read.',
        done: (n, s) => Number(s.devices) === 30 && Number(s.every) === 60 && n.read > 50, solution: { devices: 30, every: 60, need: 3 } },
      { ask: 'Find a crowd in which even three words out of twelve get through less than one time in ten.', why: 'Nobody listens before speaking. The more they talk, the less is understood, and past a point more senders give fewer readings in all.',
        done: (n, s) => Number(s.need) === 3 && n.read < 10, solution: { devices: 100, every: 20, need: 3 } }],
  };
})(globalThis);

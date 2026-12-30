// Lab: a shelf for readings, bounded in number and in age. How far back it reaches, how full it is, and how
// many messages never come to it because two devices spoke at once.
(function (g) {
  const [KEEP, DAY] = [[250, 500, 1000, 2000, 4000], 24];
  g.WaveglassLabs.shelf = {
    title: 'How far back does it reach?', height: 'h-80',
    label: 'How many readings the job holds, against the time since it began',
    caption: 'From the equations of this guide. The devices send at their own times, and two at once are both lost.',
    controls: [
      { type: 'range', name: 'devices', label: 'Devices in reach', min: 1, max: 60, step: 1, value: 12, unit: '' },
      { type: 'range', name: 'every', label: 'Each sends every', min: 10, max: 600, step: 10, value: 60, unit: ' s' },
      { type: 'range', name: 'long', label: 'A message lasts', min: 20, max: 1000, step: 20, value: 200, unit: ' ms' },
      { type: 'select', name: 'keep', label: 'The job keeps', value: '1000', options: KEEP.map((n) => [String(n), String(n)]) },
      { type: 'range', name: 'age', label: 'None older than', min: 1, max: 168, step: 1, value: DAY, unit: ' h' }],
    outputs: { lost: 'lost to one another', back: 'it reaches back', held: 'readings held' },
    run({ devices, every, long, keep, age }) {
      const [n, t, most, old] = [Number(devices), Number(every), Number(keep), Number(age)];
      const kept = Math.exp((-2 * (n - 1) * (Number(long) / 1000)) / t);
      const hourly = ((n * 3600) / t) * kept;
      const back = Math.min(old, most / hourly);
      const num = { lost: 100 * (1 - kept), back, held: Math.min(most, hourly * old) };
      return { num, most, line: Array.from({ length: 73 }, (_, h) => [h, Math.min(most, hourly * Math.min(h, old))]),
        out: { lost: `${num.lost.toFixed(1)} %`, back: `${back.toFixed(1)} h`, held: num.held.toFixed(0) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(0) },
      xAxis: ui.axis({ min: 0, max: 72, name: 'h' }), yAxis: ui.axis({ min: 0, max: 4200 }),
      series: [{ type: 'line', name: ui.say('readings held'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ yAxis: d.most }] } }],
    }),
    tasks: [
      { ask: 'Twelve devices send every minute. Let the job reach back at least five hours.', why: 'The number runs out long before the age does. The most a job keeps is 4000 readings, and with twelve devices a minute that is between five and six hours.',
        done: (n, s) => Number(s.devices) === 12 && Number(s.every) === 60 && n.back >= 5, solution: { devices: 12, every: 60, long: 200, keep: '4000', age: 24 } },
      { ask: 'Reach back a whole day with 1000 readings, with at least two devices.', why: 'Two thermometers that send every three minutes fill the shelf in just over a day. Name the protocols you want, and the neighbours\' devices no longer take the place.',
        done: (n, s) => Number(s.devices) >= 2 && s.keep === '1000' && n.back >= 24, solution: { devices: 2, every: 180, long: 200, keep: '1000', age: 24 } },
      { ask: 'Find a crowd of devices in which more than a third of the messages are lost.', why: 'Nobody asks whether the channel is free. Two messages collide if they begin within one length of each other, before or after, and it takes only some dozens of talkative devices.',
        done: (n) => n.lost > 100 / 3, solution: { devices: 60, every: 30, long: 200, keep: '1000', age: 24 } }],
  };
})(globalThis);

// Lab: eight switches in a street. The chance that somebody in reach has set the same address, when some never touched
// the switches at all.
(function (g) {
  const ALL = 256;
  g.WaveglassLabs.htneighbours = {
    title: 'Whose bell is ringing?', height: 'h-80',
    label: 'The chance that somebody in reach has the same address, for switches left as they came and for switches set by chance',
    caption: 'From the formulas of this article, for an address of eight bits.',
    controls: [
      { type: 'range', name: 'others', label: 'Other devices in reach', min: 1, max: 100, step: 1, value: 12, unit: '' },
      { type: 'range', name: 'lazy', label: 'Never set by their owners', min: 0, max: 80, step: 5, value: 30, unit: ' %' },
      { type: 'select', name: 'mine', label: 'My switches', value: 'factory', options: [['factory', 'are as they came'], ['own', 'are set by chance']] }],
    outputs: { each: 'one of them has my address', any: 'at least one of them has it', free: 'addresses in all' },
    run({ others, lazy, mine }) {
      const [n, u] = [Number(others), Number(lazy) / 100];
      const each = { factory: u + (1 - u) / ALL, own: (1 - u) / ALL };
      const any = (p, k) => 1 - (1 - p) ** k;
      const curve = (p) => Array.from({ length: 101 }, (_, k) => [k, 100 * any(p, k)]);
      const num = { each: 100 * each[mine], any: 100 * any(each[mine], n) };
      return { num, factory: curve(each.factory), own: curve(each.own), at: n, out: { each: `${num.each.toFixed(1)} %`, any: `${num.any.toFixed(0)} %`, free: String(ALL) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} %` },
      xAxis: ui.axis({ min: 0, max: 100, name: '' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [['factory', ui.say('as they came'), 0], ['own', ui.say('set by chance'), 1]].map(([k, name, c]) => ({ type: 'line', name, showSymbol: false, data: d[k],
        lineStyle: { width: k === s.mine ? 3 : 1.5, color: ui.color[c] }, itemStyle: { color: ui.color[c] },
        ...(c === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'With twelve devices in reach and 30 % never set, get the chance under 5 %.', why: 'Setting the switches by chance is all it takes. The address is then shared with one device in 366, and no longer with one in three.',
        done: (n, s) => Number(s.others) === 12 && Number(s.lazy) === 30 && n.any < 5, solution: { others: 12, lazy: 30, mine: 'own' } },
      { ask: 'With your own switches set by chance, find a place where a shared address is still more likely than one in four.', why: 'Only 256 addresses exist. In a block of flats they run out, whatever you set.',
        done: (n, s) => s.mine === 'own' && n.any > 25, solution: { others: 90, lazy: 0, mine: 'own' } }],
  };
})(globalThis);

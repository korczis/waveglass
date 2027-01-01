// A lab for the paper on coherent phase keying: how many bits are wrong when a place is taken for another one, by the
// labels of the places. The labels are those of the profiles by angle; "counted" is the plain numbering nobody sends
// (test/labs.test.mjs reads them back from server/profiles.json; kit: src/labs/kit.js).
(function (g) {
  'use strict';
  /** The labels of each table, by angle from the first place on. */
  const LABELS = { bpsk: [0, 1], qpsk: [0, 1, 3, 2], qam: [0, 2, 3, 1], psk: [0, 1, 3, 2, 6, 7, 5, 4], counted: [0, 1, 2, 3, 4, 5, 6, 7] };
  const ones = (n) => n.toString(2).replace(/0/g, '').length;
  g.WaveglassLabs.naming = {
    title: 'What a wrong place costs', height: 'h-72',
    label: 'For each place of the circle, how many bits are wrong when the message is read some places further',
    caption: 'A bar for each place, in the order of the angle, with its bits under it. It is as high as the number of bits that are wrong if the receiver takes the place you set in its stead.',
    controls: [
      { type: 'select', name: 'table', label: 'The table', options: [['bpsk', 'BPSK'], ['qpsk', 'QPSK'], ['qam', '4-QAM'], ['psk', '8-PSK'], ['counted', '8 places, numbered in order']], value: 'psk' },
      { type: 'range', name: 'by', label: 'Read so many places further', min: 0, max: 7, step: 1, value: 1, unit: '' }],
    outputs: { turn: 'that is a turn of', bits: 'bits wrong for each symbol', share: 'of all bits' },
    run(s) {
      const labels = LABELS[s.table];
      const n = labels.length;
      const by = Number(s.by) % n;
      const cost = labels.map((l, i) => ones(l ^ labels[(i + by) % n]));
      const mean = cost.reduce((a, b) => a + b, 0) / n;
      const width = Math.log2(n);
      return { names: labels.map((l) => l.toString(2).padStart(width, '0')), cost, num: { by, mean, share: mean / width, least: Math.min(...cost) },
        out: { turn: `${(360 * by) / n}°`, bits: mean.toFixed(2), share: `${((100 * mean) / width).toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', formatter: ([p]) => `${d.names[p.data[0]]} → ${d.names[(p.data[0] + d.num.by) % d.names.length]}: ${p.data[1]}` },
      xAxis: { ...ui.axis({ type: 'category', data: d.names }), axisLabel: { color: ui.muted, interval: 0 } }, yAxis: ui.axis({ min: 0, max: 3, interval: 1, name: ui.say('bits wrong') }),
      series: [{ type: 'bar', name: ui.say('bits wrong'), data: d.cost.map((v, i) => [i, v]), itemStyle: { color: ui.color[0] }, barMaxWidth: 48 }],
    }),
    tasks: [
      { ask: 'Find a turn of QPSK after which every single bit is wrong.', why: 'Half a circle inverts both bits, as it does with BPSK. A message that is wrong in every bit has lost nothing: inverted, it is right.',
        done: (n, s) => s.table === 'qpsk' && n.share === 1, solution: { table: 'qpsk', by: 2 } },
      { ask: 'Make the most frequent mistake of eight places, that of one place, cost more than one bit and a half.', why: 'Noise carries a point over the nearest edge far more often than any farther. With the labels of Gray that costs one bit, with a plain numbering 1.75 on average.',
        done: (n, s) => s.table === 'counted' && n.by === 1 && n.mean > 1.5, solution: { table: 'counted', by: 1 } }],
  };
  g.WaveglassLabs.naming.LABELS = LABELS;
})(globalThis);

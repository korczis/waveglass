// Lab: numbers given out at random, and the chance that two devices got the same one.
(function (g) {
  const same = (n, bits) => { let none = 0; for (let i = 1; i < n; i++) none += Math.log1p(-Math.min(i / 2 ** bits, 1 - 1e-16)); return 1 - Math.exp(none); };
  g.WaveglassLabs.evtwins = {
    title: 'Two with one number', height: 'h-80',
    label: 'The chance that some two of the devices carry the same number, and the chance that one of them carries mine',
    caption: 'From the formulas of this article. Each device drew its number once, at random.',
    controls: [
      { type: 'range', name: 'devices', label: 'Devices', min: 2, max: 3000, step: 2, value: 200, unit: '' },
      { type: 'select', name: 'bits', label: 'The number has', value: '20', options: [['8', '8 bits'], ['12', '12 bits'], ['16', '16 bits'], ['20', '20 bits'], ['24', '24 bits'], ['32', '32 bits']] }],
    outputs: { space: 'different numbers', two: 'some two are equal', mine: 'one is equal to mine' },
    run({ devices, bits }) {
      const [n, b] = [Number(devices), Number(bits)];
      const mine = (k) => 1 - (1 - 2 ** -b) ** (k - 1);
      const curve = (f) => Array.from({ length: 101 }, (_, i) => { const k = 2 + Math.round((i * 2998) / 100); return [k, 100 * f(k)]; });
      const num = { two: 100 * same(n, b), mine: 100 * mine(n) };
      const say = (v) => (v > 0 && v < 0.01 ? '< 0.01 %' : `${v.toFixed(v < 10 ? 2 : 0)} %`);
      return { num, two: curve((k) => same(k, b)), mine: curve(mine), at: n, out: { space: (2 ** b).toLocaleString('en-US').replaceAll(',', ' '), two: say(num.two), mine: say(num.mine) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(2)} %` },
      xAxis: ui.axis({ min: 0, max: 3000, name: '' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [
        { type: 'line', name: ui.say('some two are equal'), showSymbol: false, data: d.two, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } },
        { type: 'line', name: ui.say('one is equal to mine'), showSymbol: false, data: d.mine, lineStyle: { width: 2, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } }],
    }),
    tasks: [
      { ask: 'With numbers of 20 bits, find how many devices make two equal ones as likely as not, to within three in a hundred.', why: 'About 1200 are enough, and not half a million. Each new device can meet all those before it, so the chances grow with the square.',
        done: (n, s) => s.bits === '20' && Math.abs(n.two - 50) <= 3, solution: { devices: 1206, bits: '20' } },
      { ask: 'Have at least 2000 devices with less than one chance in a hundred that any two are equal.', why: 'Twelve more bits make a number longer by half and the chance four thousand times smaller. In a chip they cost almost nothing.',
        done: (n, s) => Number(s.devices) >= 2000 && n.two < 1, solution: { devices: 2000, bits: '32' } }],
  };
})(globalThis);

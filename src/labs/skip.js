// Lab: which frequency comes back from the sky, and where. One layer over a round earth, and the frequency
// it just returns straight up.
(function (g) {
  const [EARTH, HEIGHT] = [6371, 300]; // km
  /** How slanting the wave meets the layer at half of `km`: one over the cosine of its angle. */
  function slant(km) {
    const half = km / 2 / EARTH;
    return 1 / Math.cos(Math.atan2(EARTH * Math.sin(half), EARTH + HEIGHT - EARTH * Math.cos(half)));
  }
  const MOST = 2 * EARTH * Math.acos(EARTH / (EARTH + HEIGHT)); // where the wave leaves along the ground
  const WAY = Array.from({ length: 77 }, (_, i) => i * 50).filter((km) => km <= MOST);
  g.WaveglassLabs.skip = {
    title: 'What comes back from the sky', height: 'h-80',
    label: 'The highest frequency that comes back from the sky, against the distance of the sender',
    caption: 'One layer 300 km up over a round earth. The real sky has several layers, and they move.',
    controls: [
      { type: 'range', name: 'top', label: 'Straight up it returns up to', min: 2, max: 13, step: 0.5, value: 6, unit: ' MHz' },
      { type: 'select', name: 'mhz', label: 'You listen at', value: '14.2', options: [['3.7', '3.7 MHz'], ['7.1', '7.1 MHz'], ['14.2', '14.2 MHz'], ['27.2', '27.2 MHz']] },
      { type: 'range', name: 'km', label: 'The sender is away', min: 50, max: 3800, step: 50, value: 500, unit: ' km' }],
    outputs: { most: 'from there comes back up to', skip: 'the silent ring ends at' },
    run({ top, mhz, km }) {
      const [f0, f] = [Number(top), Number(mhz)];
      const ring = f <= f0 ? 0 : WAY.find((x) => f0 * slant(x) >= f);
      const num = { most: f0 * slant(Number(km)), skip: ring ?? Infinity };
      return { num, line: WAY.map((x) => [x, f0 * slant(x)]), f, at: Number(km), out: { most: `${num.most.toFixed(1)} MHz`, skip: ring === undefined ? '—' : `${ring} km` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 48, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} MHz` },
      xAxis: ui.axis({ min: 0, max: 3800, name: 'km' }), yAxis: ui.axis({ min: 0, max: 45, name: 'MHz' }),
      series: [{ type: 'line', name: ui.say('comes back up to'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ yAxis: d.f }, { xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'It is night, and straight up only 4 MHz come back or less. Hear a sender 300 km away.', why: 'Only the lowest of these bands still returns so steeply. This is why neighbours a few hundred kilometres apart meet there in the evening.',
        done: (n, s) => Number(s.top) <= 4 && Number(s.km) === 300 && n.most >= Number(s.mhz), solution: { top: 4, mhz: '3.7', km: 300 } },
      { ask: 'At 14.2 MHz by day, with 10 MHz straight up, stand just at the inner edge of where it is heard.', why: 'Nearer than this the wave goes through the layer and is lost. A sender in the next town is silent while one abroad is loud.',
        done: (n, s) => s.mhz === '14.2' && Number(s.top) === 10 && Number(s.km) === n.skip, solution: { top: 10, mhz: '14.2', km: 650 } },
      { ask: 'Find the lowest value straight up with which the citizens\' band at 27.2 MHz comes back from anywhere.', why: 'It takes a little over 8 MHz, which is common around noon in the years when the sun is active and rare otherwise. Then the channels fill with voices from 2000 km and more.',
        done: (n, s) => s.mhz === '27.2' && Number(s.top) <= 8.5 && n.skip < Infinity, solution: { top: 8.5, mhz: '27.2', km: 3000 } }],
  };
})(globalThis);

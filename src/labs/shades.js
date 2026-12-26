// Lab: colours that keep the order. A ramp of colours, and how light each level looks under it.
(function (g) {
  const { WaveglassLabKit: kit } = g;
  const OTHERS = { rainbow: ['#00007f', '#0000ff', '#00ffff', '#ffff00', '#ff0000', '#7f0000'], grey: ['#000000', '#ffffff'] };
  g.WaveglassLabs.shades = {
    title: 'Read a level from its colour', height: 'h-80', uses: ['ramp.js'], label: 'How light each level over the noise looks in the chosen colours',
    caption: 'Each bar has the colour the waterfall gives that level. Its height is how light the colour looks, from 0 for black to 100 for white.',
    controls: [
      { type: 'radio', name: 'ramp', label: 'Colours', value: 'dark', options: [['dark', 'The dark page'], ['light', 'The light page'], ['rainbow', 'Rainbow'], ['grey', 'Grey']] },
      { type: 'range', name: 'level', label: 'A signal over the noise', min: 0, max: 39, step: 1, value: 20, unit: ' dB' }],
    outputs: { light: 'its lightness', more: 'change when it is 6 dB stronger', back: 'the most the ramp turns back' },
    run(s) {
      const ramp = g.WaveglassRamp;
      const colours = ramp.table({ ...ramp.RAMPS, ...OTHERS }[s.ramp]);
      const at = (db) => { const k = ramp.step(db, 0) * 3; return colours.subarray(k, k + 3); };
      const bars = Array.from({ length: ramp.RANGE_DB + 1 }, (_, i) => i - ramp.UNDER_DB).map((db) => [db, kit.lightness(at(db))]);
      const way = Math.sign(bars.at(-1)[1] - bars[0][1]);
      let [top, back] = [-Infinity, 0];
      for (const [, v] of bars) { top = Math.max(top, v * way); back = Math.max(back, top - v * way); }
      const light = kit.lightness(at(Number(s.level)));
      const num = { light, more: Math.abs(kit.lightness(at(Number(s.level) + 6)) - light), back };
      return { num, bars, css: bars.map(([db]) => `rgb(${at(db).join(',')})`), out: { light: light.toFixed(0), more: num.more.toFixed(1), back: back.toFixed(1) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(1) },
      xAxis: ui.axis({ min: d.bars[0][0] - 1, max: d.bars.at(-1)[0] + 1, name: 'dB' }), yAxis: ui.axis({ min: 0, max: 100, name: ui.say('lightness') }),
      series: [{ type: 'bar', name: ui.say('lightness'), data: d.bars, barWidth: '90%', itemStyle: { color: (p) => d.css[p.dataIndex] },
        markLine: { symbol: 'none', silent: true, data: [{ xAxis: Number(s.level) }], lineStyle: { color: ui.color[1], type: 'dashed' }, label: { formatter: ui.say('the signal'), color: ui.ink } } }],
    }),
    tasks: [
      { ask: 'Find colours in which a stronger signal can look weaker.', why: 'A rainbow is lightest in the middle, at cyan and yellow. Its two ends are equally dark, so a glance cannot tell the strongest signal from the noise.',
        done: (n) => n.back > 10, solution: { ramp: 'rainbow', level: 20 } },
      { ask: 'In those colours, find a signal whose lightness hardly changes when it is 6 dB stronger.', why: 'Four times the power, and only the hue tells it. Who does not see the hues well sees nothing.',
        done: (n) => n.back > 10 && n.more < 2, solution: { ramp: 'rainbow', level: 21 } }],
  };
})(globalThis);

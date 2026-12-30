// Lab: a voice on channels 10 kHz apart. How loud a small swing comes out, what a channel cuts off it, and
// what it lets in of the next one.
(function (g) {
  const { lowpass, gainAt } = g.WaveglassLabKit;
  const [FS, TONE, BESIDE] = [80, 1, 10]; // kS/s, the voice and the distance of the channels in kHz
  const WIDTHS = Array.from({ length: 13 }, (_, i) => 4 + i / 2);
  const shapes = WIDTHS.map((w) => lowpass(175, (w / 2 + 1) / FS, 0.1102 * 61.3)); // passes half the width, stops 2 kHz further
  /** The Bessel function of the first kind, of a whole order: a mean over one turn. */
  const line = (n, x) => { let sum = 0; for (let i = 0; i < 64; i++) { const t = (2 * Math.PI * i) / 64; sum += Math.cos(n * t - x * Math.sin(t)); } return sum / 64; };
  /** The part of a voice's power that a channel takes in, with the sender `at` kHz from its middle. */
  function taken(h, swing, at) {
    let sum = 0;
    for (let n = -12; n <= 12; n++) sum += line(n, swing / TONE) ** 2 * gainAt(h, (at + n * TONE) / FS);
    return sum;
  }
  g.WaveglassLabs.tenth = {
    title: 'Ten kilohertz to the next', height: 'h-80',
    label: 'The station and its neighbour in the channel, against the width of the channel',
    caption: 'A tone of 1 kHz on both channels, through the channel filter of waveglass. The neighbour swings by 2 kHz.',
    controls: [
      { type: 'range', name: 'swing', label: 'The sender swings by', min: 0.5, max: 5, step: 0.5, value: 2, unit: ' kHz' },
      { type: 'select', name: 'scale', label: 'Full loudness is a swing of', value: '5', options: [['2.5', '2.5 kHz'], ['5', '5 kHz']] },
      { type: 'range', name: 'width', label: 'Width of the channel', min: 4, max: 10, step: 0.5, value: 10, unit: ' kHz' },
      { type: 'range', name: 'level', label: 'The neighbour against the station', min: 0, max: 70, step: 5, value: 40, unit: ' dB' }],
    outputs: { loud: 'the loudness', kept: 'of the sender comes in', next: 'the neighbour in the channel' },
    run({ swing, scale, width, level }) {
      const [f, l] = [Number(swing), Number(level)];
      const all = shapes.map((h) => [taken(h, f, 0), taken(h, 2, BESIDE)]);
      const i = WIDTHS.indexOf(Number(width));
      const db = (x) => 10 * Math.log10(Math.max(x, 1e-12));
      const num = { loud: 20 * Math.log10(f / Number(scale)), kept: 100 * all[i][0], next: l + db(all[i][1] / all[i][0]) };
      return { num, at: Number(width), lines: [all.map(([own], k) => [WIDTHS[k], db(own)]), all.map(([, next], k) => [WIDTHS[k], l + db(next)])],
        out: { loud: `${num.loud.toFixed(1)} dB`, kept: `${num.kept.toFixed(1)} %`, next: `${num.next.toFixed(0)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 4, max: 10, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -80, max: 40, name: 'dB' }),
      series: [ui.say('the station'), ui.say('the neighbour')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i], lineStyle: { width: 2, color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('your width') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'A radio on this band swings by 2 kHz at most. Bring it to within 2 dB of full loudness.', why: 'The receiver has to know what full loudness is. Measured by 5 kHz, as for handheld radios, the same voice comes out at two fifths of it.',
        done: (n, s) => Number(s.swing) === 2 && n.loud >= -2, solution: { swing: 2, scale: '2.5', width: 10, level: 40 } },
      { ask: 'The next channel is 40 dB stronger. Keep it at least 20 dB under your station, and lose no more than 1 % of the station.', why: 'At 8 kHz, where waveglass begins, a little of so strong a neighbour still comes in. At 6 kHz he is 24 dB down, and the small swing of this band loses nearly nothing.',
        done: (n, s) => Number(s.swing) === 2 && Number(s.level) === 40 && n.next <= -20 && n.kept >= 99, solution: { swing: 2, scale: '2.5', width: 6, level: 40 } },
      { ask: 'Find a swing of which a channel of 8 kHz takes in less than 90 %.', why: 'A sender made for channels of 25 kHz does not fit in here. What is cut off comes back as roughness, and on the next channel others hear it.',
        done: (n, s) => Number(s.width) === 8 && n.kept < 90, solution: { swing: 5, scale: '5', width: 8, level: 40 } }],
  };
})(globalThis);

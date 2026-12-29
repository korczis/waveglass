// Lab: the treble raised by the transmitter and lowered by the receiver. The two curves have to match, and
// the receiver's has to be drawn at a rate high enough for it.
(function (g) {
  const TOP = 15e3;
  const raise = (f, tau) => 1 + (2 * Math.PI * f * tau) ** 2; // power
  const lower = (f, tau, rate) => { if (!tau) return 1; const a = Math.exp(-1 / (rate * tau)); return (1 - a) ** 2 / (1 - 2 * a * Math.cos((2 * Math.PI * f) / rate) + a * a); };
  g.WaveglassLabs.treble = {
    title: 'Do the two curves match?', height: 'h-80',
    label: 'What is left of each tone after the transmitter has raised it and the receiver has lowered it',
    caption: 'From 100 Hz to 15 kHz, computed in your browser from the filter waveglass uses. A flat line at zero is right.',
    controls: [
      { type: 'select', name: 'sent', label: 'The transmitter raises by', value: '50', options: [['50', '50 µs'], ['75', '75 µs'], ['0', '0 µs']] },
      { type: 'select', name: 'read', label: 'The receiver lowers by', value: '50', options: [['50', '50 µs'], ['75', '75 µs'], ['0', '0 µs']] },
      { type: 'select', name: 'rate', label: 'The filter runs at', value: '400', options: [['400', '400 kS/s'], ['48', '48 kS/s']] }],
    outputs: { mid: 'at 10 kHz', top: 'at 15 kHz', hiss: 'less noise in the sound' },
    run({ sent, read, rate }) {
      const [p, q, r] = [Number(sent) / 1e6, Number(read) / 1e6, Number(rate) * 1e3];
      const at = (f) => 10 * Math.log10(raise(f, p) * lower(f, q, r));
      let [plain, held] = [0, 0];
      for (let f = 25; f < TOP; f += 50) { plain += f * f; held += f * f * lower(f, q, r); }
      const num = { mid: at(1e4), top: at(TOP), hiss: 10 * Math.log10(plain / held) };
      const say = (v) => `${v > 0.05 ? '+' : ''}${(Math.round(v * 10) / 10 + 0).toFixed(1)} dB`;
      return { num, line: Array.from({ length: 150 }, (_, i) => [(i + 1) / 10, at((i + 1) * 100)]),
        out: { mid: say(num.mid), top: say(num.top), hiss: `${num.hiss.toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: 15, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -20, max: 20, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('the tone'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ yAxis: 0 }] } }],
    }),
    tasks: [
      { ask: 'Tune in an American station with a receiver from Europe, and look at 10 kHz.', why: 'About 3 dB too loud, and it stays so up to the top. Nothing in the signal says how the treble was raised, so somebody has to know it.',
        done: (n, s) => s.sent === '75' && s.read === '50' && n.mid > 3, solution: { sent: '75', read: '50', rate: '400' } },
      { ask: 'With both sides at the same time, find a filter that is still off by more than 1 dB at 15 kHz.', why: 'At 48 kS/s there are only three samples to a wave of 15 kHz, and the little filter no longer does what the resistor and the capacitor did.',
        done: (n, s) => s.sent === s.read && Math.abs(n.top) > 1, solution: { sent: '50', read: '50', rate: '48' } },
      { ask: 'Take away as much of the noise as you can and keep the line flat.', why: 'With 75 µs on both sides it is 13 dB, 3 more than in Europe. The transmitter pays for it with more swing.',
        done: (n) => n.hiss > 13 && Math.abs(n.mid) < 0.1 && Math.abs(n.top) < 0.1, solution: { sent: '75', read: '75', rate: '400' } }],
  };
})(globalThis);

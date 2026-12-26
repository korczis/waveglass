// Lab: how fast the treble may come and go. A programme with loud and quiet bars over a steady noise: the
// reading goes up and down with it, and a corner that followed at once would let the hiss breathe.
(function (g) {
  const [STEP, LONG, TOP, FLOOR, TARGET, TAU, MEAN] = [0.02, 24, 15e3, 3e3, 38, 50e-6, 0.3]; // s, s, Hz, Hz, dB, s, s
  const under = (f) => { const b = 2 * Math.PI * TAU; return f / (b * b) - Math.atan(b * f) / b ** 3; };
  const wanted = (snr) => {
    if (snr >= TARGET) return TOP;
    const want = 10 ** ((snr - TARGET) / 10) * under(TOP);
    let [lo, hi] = [FLOOR, TOP];
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (under(mid) > want) hi = mid; else lo = mid; }
    return lo;
  };
  g.WaveglassLabs.breath = {
    title: 'Let it not breathe', height: 'h-80',
    label: 'Where the treble ends over the last twelve seconds, for a programme with loud and quiet bars',
    caption: 'The loud bars stand 40 dB over the noise, the quiet ones 28. Computed in your browser with the times you set.',
    controls: [
      { type: 'select', name: 'cut', label: 'The treble goes within', value: '0.1', options: [['0.1', '0.1 s'], ['0.5', '0.5 s'], ['2', '2 s']] },
      { type: 'select', name: 'open', label: 'It comes back within', value: '0.1', options: [['0.1', '0.1 s'], ['0.5', '0.5 s'], ['2', '2 s'], ['8', '8 s']] },
      { type: 'range', name: 'bar', label: 'A bar lasts', min: 0.5, max: 4, step: 0.5, value: 1, unit: ' s' }],
    outputs: { swing: 'the end of the treble moves by', low: 'lowest', high: 'highest' },
    run({ cut, open, bar }) {
      const n = LONG / STEP;
      const ease = (s) => 1 - Math.exp(-STEP / s);
      let [power, fc] = [10 ** 4, TOP];
      const all = Array.from({ length: n }, (_, i) => {
        const loud = Math.floor((i * STEP) / Number(bar) + 1e-9) % 2 === 0;
        power += ease(MEAN) * ((loud ? 1e4 : 10 ** 2.8) - power);
        const aim = wanted(10 * Math.log10(power));
        fc *= (aim / fc) ** ease(Number(aim < fc ? cut : open));
        return fc / 1e3;
      });
      const late = all.slice(n / 2);
      const [low, high] = [Math.min(...late), Math.max(...late)];
      return { num: { low, high, swing: Math.log2(high / low) }, line: late.map((v, i) => [i * STEP, v]),
        out: { swing: `× ${(high / low).toFixed(1)}`, low: `${low.toFixed(1)} kHz`, high: `${high.toFixed(1)} kHz` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} kHz` },
      xAxis: ui.axis({ min: 0, max: LONG / 2, name: 's' }), yAxis: ui.axis({ min: 0, max: 15, name: 'kHz' }),
      series: [{ type: 'line', name: ui.say('the treble ends at'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.12, color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'With bars of 1 s, keep the end of the treble within half an octave.', why: 'The hiss now stays nearly the same through loud and quiet bars, and the ear stops noticing it.',
        done: (n, s) => Number(s.bar) === 1 && n.swing <= 0.55, solution: { cut: '0.5', open: '2', bar: 1 } },
      { ask: 'With bars of 4 s, make it move by more than an octave and a half although it comes back slowly.', why: 'No time is right for every kind of music. With long bars the treble has time to go all the way down.',
        done: (n, s) => Number(s.bar) === 4 && Number(s.open) >= 2 && n.swing > 1.5, solution: { cut: '0.5', open: '2', bar: 4 } },
      { ask: 'Keep the treble above 9 kHz at all times with bars of 1 s.', why: 'If it goes slowly, it hardly goes at all. But a station that suddenly gets weak would hiss for seconds.',
        done: (n, s) => Number(s.bar) === 1 && n.low > 9, solution: { cut: '2', open: '2', bar: 1 } }],
  };
})(globalThis);

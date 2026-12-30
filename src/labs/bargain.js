// Lab: what the raised treble costs. It takes swing, so the whole programme has to be sent quieter; the
// receiver gives back less noise. What is left depends on how much treble the programme has.
(function (g) {
  const [TOP, STEP, KNEE] = [15e3, 50, 1e3]; // Hz
  const tones = Array.from({ length: TOP / STEP }, (_, i) => (i + 0.5) * STEP);
  const weigh = (tau, fall) => {
    let [plain, held, voice, raised] = [0, 0, 0, 0];
    for (const f of tones) {
      const h = 1 + (2 * Math.PI * f * tau) ** 2;
      const s = f > KNEE ? (f / KNEE) ** (-fall / (10 * Math.log10(2))) : 1;
      plain += f * f; held += (f * f) / h; voice += s; raised += s * h;
    }
    const [gain, cost] = [10 * Math.log10(plain / held), 10 * Math.log10(raised / voice)];
    return { gain, cost, left: gain - cost };
  };
  g.WaveglassLabs.bargain = {
    title: 'Is it worth it?', height: 'h-80',
    label: 'How much better the sound gets over the noise, against how strongly the treble is raised',
    caption: 'For a programme that is even up to 1 kHz and falls above it, sent with the same swing in every case. Computed in your browser.',
    controls: [
      { type: 'range', name: 'fall', label: 'The programme falls per octave by', min: 0, max: 15, step: 1, value: 0, unit: ' dB' },
      { type: 'range', name: 'tau', label: 'The treble is raised by', min: 0, max: 200, step: 5, value: 50, unit: ' µs' }],
    outputs: { gain: 'less noise', cost: 'the programme has to be quieter by', left: 'gained in all' },
    run({ fall, tau }) {
      const num = weigh(Number(tau) / 1e6, Number(fall));
      return { num, line: Array.from({ length: 41 }, (_, i) => [i * 5, weigh((i * 5) / 1e6, Number(fall)).left]), at: [Number(tau), num.left],
        out: { gain: `${num.gain.toFixed(1)} dB`, cost: `${num.cost.toFixed(1)} dB`, left: `${(Math.round(num.left * 10) / 10 + 0).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: 200, name: 'µs', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -10, max: 20, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('gained in all'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('your choice') }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at[0] }] } }],
    }),
    tasks: [
      { ask: 'With 50 µs, gain at least 9 dB in all.', why: 'An orchestra falls by about so much per octave. It has hardly any treble to raise, so the raising costs next to nothing.',
        done: (n, s) => n.left >= 9 && Number(s.tau) === 50, solution: { fall: 9, tau: 50 } },
      { ask: 'Make the programme quieter by at least 10 dB and gain less than 1 dB.', why: 'A programme as strong at the top as at the bottom needs all the swing for its treble. What the receiver saves in noise, the transmitter has lost in loudness.',
        done: (n) => n.cost >= 10 && n.left < 1, solution: { fall: 0, tau: 75 } },
      { ask: 'With a programme that falls by 6 dB per octave, gain at least 9.5 dB.', why: 'It takes 105 µs and costs 6 dB of loudness. From there on the curve is nearly level, and only the price goes up.',
        done: (n, s) => n.left >= 9.5 && Number(s.fall) === 6, solution: { fall: 6, tau: 105 } }],
  };
})(globalThis);

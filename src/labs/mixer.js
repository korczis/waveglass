// Lab: bring a station to zero. Multiplying by a turning number moves the band, by a cosine it folds it.
(function (g) {
  const { gauss, spectrum, ordered, db, alias } = g.WaveglassLabKit;
  const [N, RATE, HALF] = [1024, 1024, 20]; // samples, and kHz: a bin is 1 kHz wide
  const STATIONS = [{ at: 200, level: -40 }, { at: -200, level: -20 }]; // the wanted one, and a strong one as far on the other side
  /** A station `at` kHz: 31 lines a kilohertz apart with phases of their own, `level` dBFS together. */
  function station({ at, level }, seed) {
    const noise = gauss(seed);
    const phase = Array.from({ length: 31 }, () => 2 * Math.PI * noise());
    const amp = Math.sqrt(10 ** (level / 10) / 31);
    const [re, im] = [new Float64Array(N), new Float64Array(N)];
    phase.forEach((p, k) => { for (let i = 0; i < N; i++) { const w = p + (2 * Math.PI * (at + k - 15) * i) / RATE; re[i] += amp * Math.cos(w); im[i] += amp * Math.sin(w); } });
    return [re, im];
  }
  /** x times the oscillator of `f` kHz: e^(-j 2 pi f t), or its real part alone. */
  function mix([re, im], f, by) {
    const turn = (i) => (2 * Math.PI * f * i) / RATE;
    const s = (i) => (by === 'cosine' ? 0 : Math.sin(turn(i)));
    return [re.map((v, i) => v * Math.cos(turn(i)) + im[i] * s(i)), im.map((v, i) => v * Math.cos(turn(i)) - re[i] * s(i))];
  }
  /** The power within the channel: every line lies on a bin, so without a window it is exact. */
  const inChannel = (x) => db(ordered(spectrum(...x, 'rect'), RATE).reduce((sum, [f, p]) => sum + (Math.abs(f) <= HALF ? p : 0), 0));
  g.WaveglassLabs.mixer = {
    title: 'Bring a station to zero', height: 'h-96', mix, station, label: 'The spectrum of a band with two stations, before and after the oscillator',
    caption: 'Two stations in a band of 1,024 kHz, computed in your browser. You want the weak one. The channel is what lies within 20 kHz of zero.',
    controls: [
      { type: 'radio', name: 'by', label: 'Multiply by', value: 'turning', options: [['turning', 'A turning number'], ['cosine', 'A cosine']] },
      { type: 'range', name: 'osc', label: 'Oscillator', min: -500, max: 500, step: 10, value: 0, unit: ' kHz' }],
    outputs: { place: 'the weak station is at', weak: 'the weak one in the channel', strong: 'the strong one in the channel' },
    run(s) {
      const osc = Number(s.osc);
      const own = STATIONS.map(station);
      const mixed = own.map((x) => mix(x, osc, s.by));
      const [weak, strong] = mixed.map(inChannel);
      const power = mixed.map((x) => ordered(spectrum(...x), RATE));
      const before = own.map((x) => ordered(spectrum(...x), RATE));
      const num = { osc, turning: s.by === 'turning', place: alias(STATIONS[0].at - osc, RATE), weak, strong };
      const level = (v) => (v < -100 ? '—' : `${v.toFixed(0)} dBFS`);
      return { num, before: before[0].map(([f, p], i) => [f, db(p + before[1][i][1])]), after: power.map((line) => line.map(([f, p]) => [f, db(p)])),
        out: { place: `${num.place} kHz`, weak: level(weak), strong: level(strong) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: -512, max: 512, name: 'kHz', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: -120, max: 0, name: 'dB' }),
      series: [[ui.say('before'), d.before, ui.muted], [ui.say('the weak station'), d.after[0], ui.color[0]], [ui.say('the strong station'), d.after[1], ui.color[1]]].map(([name, data, color], i) => ({
        type: 'line', name, data, showSymbol: false, itemStyle: { color }, lineStyle: { width: i ? 1.5 : 1, type: i ? 'solid' : 'dashed', color },
        ...(i === 1 && { markArea: { silent: true, itemStyle: { color, opacity: 0.15 }, data: [[{ xAxis: -HALF }, { xAxis: HALF }]] } }) })),
    }),
    tasks: [
      { ask: 'Bring the weak station into the channel, and nothing else.', why: 'The oscillator turns 200,000 times a second backwards, so what turned at that rate stands still. The other station moves by as much, further away.',
        done: (n) => n.turning && n.place === 0, solution: { by: 'turning', osc: 200 } },
      { ask: 'Do the same with a cosine, and see who else comes.', why: 'A cosine turns both ways at once. One half brings the weak station from the right and the other half the strong one from the left. Both lie on zero, and no filter can part them again.',
        done: (n) => !n.turning && Math.abs(n.osc) === 200, solution: { by: 'cosine', osc: 200 } },
      { ask: 'With a turning number, push the strong station out at the left edge.', why: 'It comes back at the right. Sampled frequencies lie on a circle, so nothing is lost and nothing is added when they are turned.',
        done: (n) => n.turning && n.osc > 320, solution: { by: 'turning', osc: 400 } }],
  };
})(globalThis);

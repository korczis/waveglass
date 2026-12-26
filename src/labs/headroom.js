// Lab: a weak carrier, two strong stations and a converter of so many bits. The samples are really rounded and cut.
(function (g) {
  const { gauss, spectrum, ordered, db } = g.WaveglassLabKit;
  const [N, BLOCKS, RATE] = [2048, 8, 2000]; // kS/s
  const NOISE = -101; // dBm in 2 MHz: heat, and a receiver that adds 10 dB
  const WEAK = -120; // dBm
  const PLACE = { weak: -400, one: 300, two: 500 }; // kHz; what the two make together lies at 100 and 700
  const GHOST = 2 * PLACE.one - PLACE.two;
  const bin = (khz) => Math.round((khz / RATE) * N);
  g.WaveglassLabs.headroom = {
    title: 'Set the gain between noise and clipping', height: 'h-96', label: 'The spectrum a converter gives of one weak carrier and two strong stations, with the places of the weak carrier and of a ghost marked',
    caption: 'Computed in your browser: 16384 samples, rounded to the converter\'s steps and cut at its limits. At no gain, full scale is 0 dBm in this model.',
    controls: [
      { type: 'range', name: 'gain', label: 'Gain', min: 0, max: 100, step: 2, value: 20, unit: ' dB' },
      { type: 'range', name: 'strong', label: 'Each strong station', min: -90, max: -20, step: 5, value: -70, unit: ' dBm' },
      { type: 'radio', name: 'bits', label: 'Bits of the converter', options: [['8', '8'], ['12', '12'], ['16', '16']], value: '8' }],
    outputs: { weak: 'the weak carrier over the noise', ghost: 'the ghost over the noise', cut: 'samples cut off', used: 'peak against full scale' },
    run(s) {
      const [gain, strong, step] = [Number(s.gain), Number(s.strong), 2 / 2 ** Number(s.bits)];
      const amp = (dbm) => 10 ** ((dbm + gain) / 20);
      const noise = gauss(7);
      const power = new Float64Array(N);
      const tones = [[PLACE.weak, amp(WEAK)], [PLACE.one, amp(strong)], [PLACE.two, amp(strong)]].map(([f, a]) => [(2 * Math.PI * bin(f)) / N, a]);
      let [cut, peak] = [0, 0];
      const convert = (x) => { peak = Math.max(peak, Math.abs(x)); if (Math.abs(x) > 1) cut++; return Math.max(-1, Math.min(1, Math.round(x / step) * step)); };
      for (let b = 0; b < BLOCKS; b++) {
        const [re, im] = [new Float64Array(N), new Float64Array(N)];
        for (let i = 0; i < N; i++) {
          let [x, y] = [noise() * amp(NOISE) * Math.SQRT1_2, noise() * amp(NOISE) * Math.SQRT1_2];
          for (const [w, a] of tones) { x += a * Math.cos(w * i + w * b); y += a * Math.sin(w * i + w * b); }
          re[i] = convert(x); im[i] = convert(y);
        }
        spectrum(re, im).forEach((p, k) => { power[k] += p / BLOCKS; });
      }
      const floor = db([...power].sort((a, b) => a - b)[N / 2]);
      const over = (khz) => db(power[(bin(khz) + N) % N]) - floor;
      const num = { weak: over(PLACE.weak), ghost: over(GHOST), cut: cut / (2 * N * BLOCKS), strong, used: db(peak * peak) };
      return { num, points: ordered(power, RATE, (p) => db(p, -140)),
        out: { weak: `${num.weak.toFixed(0)} dB`, ghost: `${num.ghost.toFixed(0)} dB`, cut: `${(num.cut * 100).toFixed(1)} %`, used: `${num.used.toFixed(0)} dB` } };
    },
    option: (d, s, ui) => {
      const axisLine = { onZero: false, lineStyle: { color: ui.muted } }; // the level 0 is not where the frequencies stand
      return {
      grid: { left: 52, right: 24, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: -RATE / 2, max: RATE / 2, name: 'kHz', axisLine }), yAxis: ui.axis({ min: -140, max: 10, name: 'dBFS', axisLine }),
      series: [{ type: 'line', name: ui.say('spectrum'), showSymbol: false, data: d.points, lineStyle: { width: 1, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.12, origin: 'start' },
        markLine: { symbol: 'none', silent: true, data: [[PLACE.weak, ui.say('weak'), 2, 'dashed'], [GHOST, ui.say('ghost'), 1, 'dotted']].map(([xAxis, formatter, c, type]) => (
          { xAxis, lineStyle: { type, color: ui.color[c], width: 1.5 }, label: { formatter, color: ui.ink } })) } }],
      };
    },
    tasks: [
      { ask: 'Lift the weak carrier at least 8 dB over the noise.', why: 'At a low gain the steps of the converter are coarser than the noise of the antenna. Gain helps until the antenna\'s noise is the louder one, and no further.',
        done: (n) => n.weak >= 8, solution: { gain: 60, strong: -70, bits: '8' } },
      { ask: 'Cut the strong stations until a third one appears where there is none, at least 20 dB over the noise.', why: 'Cut samples are no longer the sum of the two stations. What is left over lands at twice the one frequency less the other, and looks like a station.',
        done: (n) => n.cut > 0 && n.ghost >= 20, solution: { gain: 60, strong: -50, bits: '8' } },
      { ask: 'With strong stations of -40 dBm or more, see the weak carrier 8 dB over the noise.', why: 'With 8 bits no gain does both: what shows the weak one cuts the strong ones. More bits widen the room between the two.',
        done: (n) => n.strong >= -40 && n.weak >= 8, solution: { gain: 32, strong: -40, bits: '12' } }],
  };
})(globalThis);

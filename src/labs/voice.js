// Lab: a voice read from the length of the number. One tone, noise that fills the channel, and two ways to
// read it: the length, as waveglass does, and the part along the carrier, for a receiver that knows it.
(function (g) {
  const { gauss, fft, db } = g.WaveglassLabKit;
  const [N, FS, TONE, EDGE] = [8192, 32e3, 128, 1280]; // samples, S/s, the tone's bin (500 Hz), the channel's edge (5 kHz)
  g.WaveglassLabs.voice = {
    title: 'Read a voice from the length', height: 'h-80',
    label: 'The sound that was sent and the one read from the length of the samples, over eight milliseconds',
    caption: 'A 500 Hz tone in a channel 10 kHz wide, with noise, read in your browser. The noise is the same each time.',
    controls: [
      { type: 'range', name: 'depth', label: 'Modulation', min: 10, max: 150, step: 5, value: 50, unit: ' %' },
      { type: 'range', name: 'cn', label: 'The carrier over the noise', min: -6, max: 40, step: 1, value: 30, unit: ' dB' }],
    outputs: { length: 'the sound over the rest, from the length', known: 'the same with the carrier known', carrier: 'of the power is in the carrier' },
    run({ depth, cn }) {
      const [m, sigma] = [Number(depth) / 100, 10 ** (-Number(cn) / 20)];
      const noise = gauss(11);
      const [re, im] = [new Float64Array(N), new Float64Array(N)];
      const each = sigma / Math.sqrt(4 * EDGE);
      for (let k = -EDGE; k < EDGE; k++) { re[(k + N) % N] = each * noise(); im[(k + N) % N] = each * noise(); }
      fft(re, im);
      const sent = Float64Array.from({ length: N }, (_, i) => m * Math.cos((2 * Math.PI * TONE * i) / N));
      const long = sent.map((s, i) => Math.hypot(1 + s + re[i], im[i]));
      const along = sent.map((s, i) => 1 + s + re[i]);
      const clean = (x) => {
        const [a, b] = [Float64Array.from(x), new Float64Array(N)];
        fft(a, b);
        const p = (k) => a[k] ** 2 + b[k] ** 2;
        let rest = 0;
        for (let k = 1; k < EDGE; k++) if (k !== TONE) rest += p(k);
        return db(p(TONE) / rest);
      };
      const mean = long.reduce((a, b) => a + b, 0) / N;
      const num = { length: clean(long), known: clean(along), carrier: 100 / (1 + (m * m) / 2) };
      const line = (x) => Array.from({ length: 257 }, (_, i) => [(1e3 * i) / FS, x(i)]);
      return { num, sent: line((i) => 100 * sent[i]), read: line((i) => 100 * (long[i] - mean)),
        out: { length: `${num.length.toFixed(0)} dB`, known: `${Math.min(num.known, 99).toFixed(0)} dB`, carrier: `${num.carrier.toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 56, right: 24, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} %` },
      xAxis: ui.axis({ min: 0, max: 8, name: 'ms', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -200, max: 200, name: '%' }),
      series: [
        { type: 'line', name: ui.say('sent'), showSymbol: false, data: d.sent, lineStyle: { width: 5, opacity: 0.35, color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('read'), showSymbol: false, data: d.read, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'With a carrier no more than 30 dB over the noise, bring the sound to at least 29 dB.', why: 'Only the modulation carries the voice. At 100 % the sound comes out as far over the noise as the carrier went in, and at half of it 6 dB less.',
        done: (n, s) => n.length >= 29 && Number(s.cn) <= 30, solution: { depth: 100, cn: 30 } },
      { ask: 'With a carrier at least 30 dB over the noise and a modulation of at least 50 %, spoil the sound to under 20 dB.', why: 'Past 100 % the length folds what should be negative back up. No stronger station helps against that, only a receiver that knows the carrier.',
        done: (n, s) => n.length < 20 && Number(s.cn) >= 30 && Number(s.depth) >= 50, solution: { depth: 120, cn: 30 } },
      { ask: 'With no more than 100 %, find where reading the length loses at least 3 dB against knowing the carrier.', why: 'It happens only when the noise is stronger than the carrier. By then the sound lies under the noise in both, so for a voice the simple way loses next to nothing.',
        done: (n, s) => n.known - n.length >= 3 && Number(s.depth) <= 100, solution: { depth: 80, cn: -6 } }],
  };
})(globalThis);

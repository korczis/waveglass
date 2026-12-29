// Lab: a voice channel fitted to the transmitter. How far the transmitter swings, the channel's width, a
// neighbour one or two places on and noise, received as waveglass does it at 80 kS/s.
(function (g) {
  const { gauss, fft, lowpass } = g.WaveglassLabKit;
  const [N, FS, VOICE] = [2048, 80, [[26, 0.6], [66, 0.4]]]; // samples, kS/s, the voice: 1.0 and 2.6 kHz and their part of the swing
  const [LOW, HIGH] = [8, 90]; // the bins heard: 0.3 to 3.5 kHz
  const WIDTHS = Array.from({ length: 13 }, (_, i) => 4 + i);
  const back = (re, im) => { fft(im, re); for (let i = 0; i < re.length; i++) { re[i] /= N; im[i] /= N; } };
  /** What a channel `width` kHz wide lets through of each bin: it passes half of it and stops 2 kHz further, by 70 dB. */
  const channels = WIDTHS.map((width) => {
    const h = lowpass(175, (width / 2 + 1) / FS, 0.1102 * 61.3);
    const [a, b] = [new Float64Array(N), new Float64Array(N)];
    h.forEach((v, i) => { a[(i - 87 + N) % N] = v; });
    fft(a, b);
    return a;
  });
  /** A transmitter on the bin `at`, its voice swinging it by `far` kHz. */
  function sent(at, voice, far) {
    const [re, im] = [new Float64Array(N), new Float64Array(N)];
    for (let i = 0; i < N; i++) {
      const w = (2 * Math.PI * i) / N;
      const turned = at * w - voice.reduce((sum, [k, part]) => sum + ((part * far * N) / (k * FS)) * Math.cos(k * w), 0);
      re[i] = Math.cos(turned); im[i] = Math.sin(turned);
    }
    return [re, im];
  }
  function heard(re, im, channel) {
    const [a, b] = [re.map((v, i) => v * channel[i]), im.map((v, i) => v * channel[i])];
    back(a, b);
    const d = new Float64Array(N);
    for (let i = 0; i < N; i++) { const j = (i + N - 1) % N; d[i] = Math.atan2(b[i] * a[j] - a[i] * b[j], a[i] * a[j] + b[i] * b[j]); }
    const none = new Float64Array(N);
    fft(d, none);
    let [own, rest] = [0, 0];
    for (let k = LOW; k < HIGH; k++) { const p = d[k] ** 2 + none[k] ** 2; if (VOICE.some(([v]) => v === k)) own += p; else rest += p; }
    return 10 * Math.log10(own / rest);
  }
  g.WaveglassLabs.fit = {
    title: 'Fit the channel to the transmitter', height: 'h-80',
    label: 'How far the voice stands over noise, distortion and the neighbour, against the width of the channel',
    caption: 'A voice of two tones through the channel filter and the FM receiver of waveglass, in your browser. The dots are the widths it was computed for.',
    controls: [
      { type: 'select', name: 'far', label: 'The voice swings by', value: '5', options: [['1.5', '1.5 kHz'], ['2.5', '2.5 kHz'], ['5', '5 kHz']] },
      { type: 'range', name: 'width', label: 'Width of the channel', min: 4, max: 16, step: 1, value: 12, unit: ' kHz' },
      { type: 'select', name: 'next', label: 'The neighbour is away', value: '12.5', options: [['12.5', '12.5 kHz'], ['25', '25 kHz']] },
      { type: 'range', name: 'level', label: 'The neighbour against the station', min: -40, max: 50, step: 5, value: -40, unit: ' dB' },
      { type: 'range', name: 'cn', label: 'The station over the noise of 12 kHz', min: 0, max: 50, step: 1, value: 40, unit: ' dB' }],
    outputs: { voice: 'the voice over the rest', best: 'the best width', gain: 'more with that width' },
    run({ far, width, next, level, cn }) {
      const [f, near, hiss] = [Number(far), 10 ** (Number(level) / 20), 10 ** (-Number(cn) / 20) * Math.sqrt(FS / 12 / 2)];
      const own = sent(0, VOICE, f);
      const other = sent((Number(next) * N) / FS, [[43, 1]], f);
      const noise = gauss(3);
      const [re, im] = [0, 1].map((c) => own[c].map((v, i) => v + near * other[c][i] + hiss * noise()));
      fft(re, im);
      const all = channels.map((c) => heard(re, im, c));
      const top = all.reduce((t, v, i) => (v > all[t] ? i : t), 0);
      const voice = all[WIDTHS.indexOf(Number(width))];
      const num = { voice, best: WIDTHS[top], gain: all[top] - voice };
      return { num, line: all.map((v, i) => [WIDTHS[i], v]), at: Number(width), out: { voice: `${voice.toFixed(0)} dB`, best: `${num.best} kHz`, gain: `${num.gain.toFixed(0)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 4, max: 16, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -20, max: 60, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('voice'), symbolSize: 7, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('your width') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'A ship swings by 5 kHz and nothing disturbs it. Get at least 5 dB more out of it than with 12 kHz.', why: 'A voice of 2.6 kHz with a swing of 5 kHz needs about 15 kHz. A channel of 12 kHz cuts off its outermost swings, and what is cut off comes back as roughness.',
        done: (n, s) => s.far === '5' && Number(s.level) === -40 && Number(s.cn) <= 40 && n.voice >= 48, solution: { far: '5', width: 16, next: '12.5', level: -40, cn: 40 } },
      { ask: 'A handheld radio swings by 2.5 kHz, and the next channel, 12.5 kHz away, is 30 dB stronger. Get its voice at least 30 dB over the rest.', why: 'With 12 kHz the filter still lets a little of the neighbour through. A narrower channel cuts it off, and the voice of so small a swing loses little by it.',
        done: (n, s) => s.far === '2.5' && s.next === '12.5' && Number(s.level) === 30 && n.voice >= 30, solution: { far: '2.5', width: 6, next: '12.5', level: 30, cn: 40 } },
      { ask: 'A handheld radio at the edge of its range, 6 dB over the noise: get its voice at least 8 dB over the rest.', why: 'A narrower channel holds less noise. Close to the point where FM breaks down each decibel counts, and here it is worth more than the loss at the edges.',
        done: (n, s) => s.far === '2.5' && Number(s.cn) === 6 && n.voice >= 8, solution: { far: '2.5', width: 7, next: '12.5', level: -40, cn: 6 } }],
  };
})(globalThis);

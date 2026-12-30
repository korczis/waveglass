// Lab: how wide a channel. A broadcast station with stereo, a neighbour 200 kHz away and noise, received whole.
(function (g) {
  const { lowpass, gauss, fft, WINDOWS } = g.WaveglassLabKit;
  const [TURN, FAST, RATE, N, M] = [2 * Math.PI, 800, 400, 4096, 2048]; // kS/s before the last halving and after it
  const WIDTHS = Array.from({ length: 9 }, (_, i) => 100 + 20 * i);
  const length = (atten, width) => (Math.ceil((atten - 7.95) / (14.36 * width)) + 1) | 1;
  /** A transmitter `at` kHz: swings [kHz, how often in kHz] together, from the angle `from`. */
  function sent(at, swings, from) {
    const n = 2 * N + 200;
    const [re, im] = [new Float64Array(n), new Float64Array(n)];
    let turned = from;
    for (let i = 0; i < n; i++) {
      turned += (TURN * swings.reduce((f, [far, often]) => f + far * Math.sin((TURN * often * i) / FAST + from), at)) / FAST;
      re[i] = Math.cos(turned); im[i] = Math.sin(turned);
    }
    return [re, im];
  }
  /** The filter `h` over `x`, every `down`-th result. */
  function filtered(x, h, down) {
    const out = new Float64Array(Math.floor((x.length - h.length) / down) + 1);
    for (let m = 0; m < out.length; m++) { let sum = 0; for (let k = 0; k < h.length; k++) sum += h[k] * x[m * down + k]; out[m] = sum; }
    return out;
  }
  let scene = null;
  // sound of 1 kHz, a stereo difference at 39 kHz (1 kHz beside its carrier) and the pilot: 74 kHz of swing at most
  const air = () => { scene = scene || { own: sent(0, [[45, 1], [22, 39], [7, 19]], 0), other: sent(200, [[60, 0.4], [15, 3]], 1.3), noise: [gauss(4), gauss(5)].map((own) => Float64Array.from({ length: 2 * N + 200 }, own)) }; return scene; };
  /** How far the sound and the stereo stand over what does not belong to them, in dB, through a channel `width` kHz wide. */
  function heard(mix, width) {
    const [pass, stop] = [width / 2, width / 2 + 60];
    const edge = RATE - stop;
    const last = lowpass(length(90, (edge - pass) / FAST), (pass + edge) / 2 / FAST, 0.1102 * 81.3);
    const channel = lowpass(length(80, 60 / RATE), (pass + stop) / 2 / RATE, 0.1102 * 71.3);
    const [a, b] = mix.map((x) => filtered(filtered(x, last, 2), channel, 1));
    const [re, im] = [new Float64Array(M), new Float64Array(M)];
    for (let i = 0; i < M; i++) re[i] = Math.atan2(b[i + 1] * a[i] - a[i + 1] * b[i], a[i + 1] * a[i] + b[i + 1] * b[i]) * WINDOWS.blackmanharris(i, M);
    fft(re, im);
    const over = (tone, from, to) => {
      let [own, rest] = [0, 0];
      for (let k = Math.ceil((from * M) / RATE); k < (to * M) / RATE; k++) { const p = re[k] ** 2 + im[k] ** 2; if (Math.abs((k * RATE) / M - tone) < 0.9) own += p; else rest += p; }
      return 10 * Math.log10(own / rest);
    };
    return { sound: over(1, 0.4, 15), stereo: over(39, 23, 53) };
  }
  g.WaveglassLabs.width = {
    title: 'How wide a channel?', height: 'h-96', label: 'How far the sound and the stereo stand over noise and disturbance, against the width of the channel',
    caption: 'A station with stereo sound, a neighbour 200 kHz away and even noise go through the last halving of the rate, the channel filter and an FM receiver, all in your browser. The dots are the widths it was computed for.',
    controls: [
      { type: 'range', name: 'width', label: 'Width of the channel', min: 100, max: 260, step: 20, value: 220, unit: ' kHz' },
      { type: 'range', name: 'level', label: 'The neighbour against the station', min: -40, max: 30, step: 5, value: -40, unit: ' dB' },
      { type: 'range', name: 'snr', label: 'The station over the noise of 800 kHz', min: 0, max: 40, step: 2, value: 30, unit: ' dB' }],
    outputs: { sound: 'the sound over the rest', stereo: 'the stereo over the rest', best: 'the best width for the stereo' },
    run(s) {
      const { own, other, noise } = air();
      const [near, hiss] = [10 ** (Number(s.level) / 20), 10 ** (-Number(s.snr) / 20) / Math.SQRT2];
      const mix = own.map((x, c) => x.map((v, i) => v + near * other[c][i] + hiss * noise[c][i]));
      const all = WIDTHS.map((w) => heard(mix, w));
      const at = WIDTHS.indexOf(Number(s.width));
      const best = WIDTHS[all.reduce((top, x, i) => (x.stereo > all[top].stereo ? i : top), 0)];
      const num = { width: Number(s.width), level: Number(s.level), snr: Number(s.snr), ...all[at], best };
      return { num, lines: ['sound', 'stereo'].map((k) => all.map((x, i) => [WIDTHS[i], x[k]])), out: { sound: `${num.sound.toFixed(0)} dB`, stereo: `${num.stereo.toFixed(0)} dB`, best: `${best} kHz` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 100, max: 260, name: 'kHz', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: -10, max: 80, name: 'dB' }),
      series: [ui.say('sound'), ui.say('stereo')].map((name, i) => ({ type: 'line', name, symbolSize: 7, data: d.lines[i], itemStyle: { color: ui.color[i] }, lineStyle: { width: 2, color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('your width') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.num.width }] } }) })),
    }),
    tasks: [
      { ask: 'With a neighbour 20 dB stronger, get the stereo more than 30 dB over the rest.', why: 'At 220 kHz the edge of the channel lies in the middle of the neighbour, and the receiver follows the stronger of the two. A channel of 140 to 160 kHz leaves it outside and still takes in nearly the whole station.',
        done: (n) => n.level === 20 && n.stereo > 30, solution: { width: 160, level: 20, snr: 30 } },
      { ask: 'With the neighbour at -40 dB and the noise as it was, spoil the stereo by the width alone, to under 30 dB.', why: 'A narrow channel cuts off the outermost swings. The sound hardly shows it, but the stereo, which is carried further out, loses 10 to 20 dB.',
        done: (n) => n.level === -40 && n.snr >= 30 && n.stereo < 30, solution: { width: 100, level: -40, snr: 30 } },
      { ask: 'A station no stronger than the noise: get its sound more than 20 dB over the rest.', why: 'An FM receiver gives way suddenly when the noise in its channel comes near to the station. A narrower channel holds less noise and keeps it just over that point.',
        done: (n) => n.snr === 0 && n.level === -40 && n.sound > 20, solution: { width: 120, level: -40, snr: 0 } }],
  };
})(globalThis);

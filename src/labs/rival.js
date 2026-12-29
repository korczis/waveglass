// Lab: one transmitter's power, three ways to use it for a voice. AM, FM with a small swing and FM with twice
// that, each through the channel waveglass gives it, against the same noise.
(function (g) {
  const { gauss, fft, lowpass } = g.WaveglassLabKit;
  const [N, FS, TONE, LOW, HIGH] = [4096, 80, 51, 15, 179]; // samples, kS/s, the tone's bin (1 kHz), the bins heard: 0.3 to 3.5 kHz
  const WAYS = [['am', 5, 8], ['small', 6, 8, 2.5], ['large', 8, 10, 5]]; // half the channel, where it stops, the swing: all kHz
  const STEPS = Array.from({ length: 21 }, (_, i) => 2 * i);
  const shapes = WAYS.map(([, pass, stop]) => {
    const h = lowpass(((Math.ceil(62.05 / (14.36 * ((stop - pass) / FS))) + 1) | 1), (pass + stop) / 2 / FS, 0.1102 * 61.3);
    const [a, b] = [new Float64Array(N), new Float64Array(N)];
    h.forEach((v, i) => { a[(i - (h.length - 1) / 2 + N) % N] = v; });
    fft(a, b);
    return a;
  });
  const back = (re, im) => { fft(im, re); for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; } };
  let hiss = null;
  const air = () => { if (!hiss) { const own = gauss(21); hiss = [0, 1].map(() => Float64Array.from({ length: N }, own)); fft(...hiss); } return hiss; };
  /** The sent signals as bins, for a voice that drives the transmitter by `drive` of the most. */
  const sent = (drive) => WAYS.map(([, , , far]) => {
    const [re, im] = [new Float64Array(N), new Float64Array(N)];
    for (let i = 0; i < N; i++) {
      const w = (2 * Math.PI * TONE * i) / N;
      if (!far) { re[i] = 1 + drive * Math.cos(w); continue; }
      const turned = ((drive * far * N) / (TONE * FS)) * Math.sin(w);
      re[i] = Math.cos(turned); im[i] = Math.sin(turned);
    }
    fft(re, im);
    return [re, im];
  });
  function heard([re, im], shape, far, cn) {
    const each = 10 ** (-cn / 20) * Math.sqrt(FS / 10 / 2); // `cn` holds for the noise of 10 kHz
    const [nr, ni] = air();
    const [a, b] = [re.map((v, i) => (v + each * nr[i]) * shape[i]), im.map((v, i) => (v + each * ni[i]) * shape[i])];
    back(a, b);
    const [d, none] = [new Float64Array(N), new Float64Array(N)];
    for (let i = 0; i < N; i++) { const j = (i + N - 1) % N; d[i] = far ? Math.atan2(b[i] * a[j] - a[i] * b[j], a[i] * a[j] + b[i] * b[j]) : Math.hypot(a[i], b[i]); }
    fft(d, none);
    let [own, rest] = [0, 0];
    for (let k = LOW; k <= HIGH; k++) { const p = d[k] ** 2 + none[k] ** 2; if (k === TONE) own += p; else rest += p; }
    return 10 * Math.log10(own / rest);
  }
  const kept = new Map();
  const lines = (drive) => { if (!kept.has(drive)) { const all = sent(drive / 100); kept.set(drive, WAYS.map(([, , , far], w) => STEPS.map((cn) => [cn, heard(all[w], shapes[w], far, cn)]))); } return kept.get(drive); };
  g.WaveglassLabs.rival = {
    title: 'One transmitter, three ways', height: 'h-80',
    label: 'How far a voice stands over the noise in AM, in FM with 2.5 kHz and in FM with 5 kHz, against the strength of the station',
    caption: 'The same carrier and the same noise, received in your browser through the three channels of waveglass. The voice is a tone of 1 kHz.',
    controls: [
      { type: 'range', name: 'cn', label: 'The carrier over the noise of 10 kHz', min: 0, max: 40, step: 2, value: 8, unit: ' dB' },
      { type: 'range', name: 'drive', label: 'The voice drives the transmitter to', min: 20, max: 100, step: 10, value: 80, unit: ' %' }],
    outputs: { am: 'in AM', small: 'in FM with 2.5 kHz', large: 'in FM with 5 kHz' },
    run({ cn, drive }) {
      const all = lines(Number(drive));
      const num = Object.fromEntries(WAYS.map(([id], w) => [id, all[w][Number(cn) / 2][1]]));
      return { num, all, at: Number(cn), out: Object.fromEntries(Object.entries(num).map(([k, v]) => [k, `${v.toFixed(0)} dB`])) };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 0, max: 40, name: 'dB', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -20, max: 60, name: 'dB' }),
      series: ['AM', 'FM 2.5 kHz', 'FM 5 kHz'].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.all[i], lineStyle: { width: 2, color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('you') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'Find a station weak enough that AM is better than both kinds of FM by at least 3 dB.', why: 'FM needs the carrier well above all the noise in its channel. Below that it breaks down, while AM only gets worse and worse. Neither is a pleasure here.',
        done: (n) => n.am - Math.max(n.small, n.large) >= 3, solution: { cn: 2, drive: 80 } },
      { ask: 'Find where the large swing is at least 7 dB better than AM.', why: 'Twice the swing is 6 dB more, at every strength above the threshold. This is what the old channels of 25 kHz gave away when they were cut in half.',
        done: (n) => n.large - n.am >= 7 && n.large > 10, solution: { cn: 30, drive: 80 } },
      { ask: 'With a carrier at 24 dB, bring all three under 20 dB without touching the station.', why: 'A quiet voice does not use what the transmitter could do. Holding the microphone closer is worth as much as a transmitter many times stronger, in all three.',
        done: (n, s) => Number(s.cn) === 24 && Math.max(n.am, n.small, n.large) < 20, solution: { cn: 24, drive: 20 } }],
  };
})(globalThis);

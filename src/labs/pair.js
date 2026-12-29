// Lab: two transmitters speak at once. The same two calls are received in AM and in FM, and it is measured
// how much of the weaker one is left in each.
(function (g) {
  const { fft, db } = g.WaveglassLabKit;
  // samples, S/s, the voices' bins (699 and 1102 Hz), AM's depth, FM's swing in Hz
  const [N, FS, ONE, TWO, DEPTH, SWING] = [8192, 32e3, 179, 282, 0.8, 2.5e3];
  const [LOW, HIGH] = [77, 897]; // the bins FM is judged on: 0.3 to 3.5 kHz
  const HZ = FS / N;
  /** Only what lies within `pass` Hz, falling to nothing 3 kHz further on. */
  function channel(re, im, pass) {
    fft(re, im);
    for (let k = 0; k < N; k++) { const f = Math.abs(k < N / 2 ? k : k - N) * HZ; const h = f <= pass ? 1 : Math.max(0, 0.5 + 0.5 * Math.cos((Math.PI * Math.min(f - pass, 3e3)) / 3e3)); re[k] *= h / N; im[k] *= h / N; }
    fft(im, re);
  }
  /** The sound of one way: the strength of each of its bins up to 6 kHz. */
  function sound(fm, weak, apart) {
    const [re, im] = [new Float64Array(N), new Float64Array(N)];
    for (const [tone, a, off] of [[ONE, 1, 0], [TWO, weak, apart]]) for (let i = 0; i < N; i++) {
      const w = (2 * Math.PI * tone * i) / N;
      const [long, turned] = fm ? [a, (SWING / (tone * HZ)) * Math.sin(w)] : [a * (1 + DEPTH * Math.sin(w)), 0];
      const at = turned + (2 * Math.PI * ((off * i) % N)) / N;
      re[i] += long * Math.cos(at); im[i] += long * Math.sin(at);
    }
    channel(re, im, fm ? 6e3 : 5e3);
    const [d, none] = [new Float64Array(N), new Float64Array(N)];
    for (let i = 0; i < N; i++) { const j = (i + N - 1) % N; d[i] = fm ? Math.atan2(im[i] * re[j] - re[i] * im[j], re[i] * re[j] + im[i] * im[j]) : Math.hypot(re[i], im[i]); }
    fft(d, none);
    return Float64Array.from({ length: Math.ceil(6e3 / HZ) }, (_, k) => d[k] ** 2 + none[k] ** 2);
  }
  g.WaveglassLabs.pair = {
    title: 'Two calls at once', height: 'h-80',
    label: 'The sound of two calls at once up to 6 kHz, received in AM and in FM, over the first voice',
    caption: 'The first voice is a tone of 700 Hz, the second one of 1100 Hz. Both ways are computed in your browser.',
    controls: [
      { type: 'range', name: 'weak', label: 'The second call against the first', min: -30, max: 0, step: 1, value: -12, unit: ' dB' },
      { type: 'range', name: 'apart', label: 'Their carriers are apart by', min: 0, max: 5000, step: 100, value: 0, unit: ' Hz' }],
    outputs: { am: 'the second voice in AM', whistle: 'the whistle in AM', fm: 'the second voice in FM', rest: 'all that disturbs the first in FM' },
    run({ weak, apart }) {
      const [a, off] = [10 ** (Number(weak) / 20), Math.round(Number(apart) / HZ)];
      const both = [false, true].map((fm) => { const p = sound(fm, a, off); return p.map((v) => v / p[ONE]); });
      // beside another carrier the second voice stands around that one, so it is heard moved, in two places
      const second = (w) => [...new Set([TWO, Math.abs(off - TWO), off + TWO])].reduce((sum, k) => sum + (w[k] || 0), 0);
      const rest = both[1].slice(LOW, HIGH).reduce((sum, v, i) => sum + (i + LOW === ONE ? 0 : v), 0);
      const ways = both.map((w) => Array.from(w, (v) => db(v)));
      const num = { am: db(second(both[0])), fm: db(second(both[1])), rest: db(rest), whistle: off ? ways[0][off] : -Infinity };
      const group = 8;
      const lines = ways.map((w) => Array.from({ length: Math.floor((w.length - 1) / group) }, (_, i) => [((i + 0.5) * group + 1) * HZ / 1e3, Math.max(-70, ...w.slice(1 + i * group, 1 + (i + 1) * group))]));
      return { num, lines, out: { am: `${num.am.toFixed(0)} dB`, whistle: off ? `${num.whistle.toFixed(0)} dB` : '–', fm: `${num.fm.toFixed(0)} dB`, rest: `${num.rest.toFixed(0)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 0, max: 6, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -70, max: 20, name: 'dB' }),
      series: ['AM', 'FM'].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i], z: 3 - i, lineStyle: { width: 1.5, color: ui.color[i] }, itemStyle: { color: ui.color[i] } })),
    }),
    tasks: [
      { ask: 'Find two calls whose second voice is within 10 dB of the first in AM and at least 12 dB lower than that in FM.', why: 'AM adds the two up, so what is said twice is heard twice. FM follows the stronger one, and of the other only a roughness is left.',
        done: (n) => n.am >= -10 && n.am - n.fm >= 12, solution: { weak: -6, apart: 0 } },
      { ask: 'With a second carrier no more than 6 dB weaker, move the whistle above the voice, past 3.5 kHz.', why: 'This is done on purpose where one region is covered from several places: the carriers are set so far apart that the whistle falls where no voice is.',
        done: (n, s) => Number(s.weak) >= -6 && Number(s.apart) > 3500, solution: { weak: -6, apart: 4000 } },
      { ask: 'Now spoil FM: let what disturbs the first voice be at least as strong as it.', why: 'If both are equally strong, no one wins. The receiver jumps from one to the other many times a second, and neither can be understood.',
        done: (n) => n.rest >= 0, solution: { weak: 0, apart: 1000 } }],
  };
})(globalThis);

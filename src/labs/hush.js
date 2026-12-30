// Lab: the treble of a weak station taken away just as far as its noise asks. The rule is the library's: the
// corner moves down until the noise left under it meets the target, but never below 3 kHz.
(function (g) {
  const [LOW, TOP, FLOOR, TARGET] = [30, 15e3, 3e3, 38];
  const under = (f, tau) => { const b = 2 * Math.PI * tau; return f / (b * b) - Math.atan(b * f) / b ** 3; };
  const part = (f, tau) => (under(f, tau) - under(LOW, tau)) / (under(TOP, tau) - under(LOW, tau));
  const corner = (snr, tau) => {
    if (snr >= TARGET) return TOP;
    const want = 10 ** ((snr - TARGET) / 10);
    let [lo, hi] = [FLOOR, TOP];
    if (part(lo, tau) >= want) return FLOOR;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (part(mid, tau) > want) hi = mid; else lo = mid; }
    return lo;
  };
  g.WaveglassLabs.hush = {
    title: 'Take away as much as needed', height: 'h-80',
    label: 'The noise in the sound of a weak station before the treble is taken away and after',
    caption: 'Computed in your browser with the rule and the filter of waveglass, against the strongest noise without it.',
    controls: [
      { type: 'range', name: 'snr', label: 'The sound over the noise', min: 20, max: 45, step: 0.5, value: 40, unit: ' dB' },
      { type: 'select', name: 'tau', label: 'De-emphasis', value: '50', options: [['50', '50 µs'], ['75', '75 µs']] }],
    outputs: { corner: 'the treble ends at', gain: 'less noise', after: 'the sound over the noise, after' },
    run({ snr, tau }) {
      const [s, t] = [Number(snr), Number(tau) / 1e6];
      const fc = corner(s, t);
      const noise = (f) => (f * f) / (1 + (2 * Math.PI * f * t) ** 2);
      const cut = (f) => (fc >= TOP ? 1 : 1 / (1 + (f / fc) ** 4));
      let [before, after] = [0, 0];
      for (let f = 35; f < TOP; f += 10) { before += noise(f); after += noise(f) * cut(f); }
      const gain = 10 * Math.log10(before / after);
      const line = (h) => Array.from({ length: 150 }, (_, i) => { const f = (i + 1) * 100; return [f / 1e3, 10 * Math.log10((noise(f) * h(f)) / noise(TOP))]; });
      return { num: { corner: fc, gain, after: s + gain }, before: line(() => 1), after: line(cut), at: fc / 1e3,
        out: { corner: `${(fc / 1e3).toFixed(1)} kHz`, gain: `${gain.toFixed(1)} dB`, after: `${(s + gain).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: 15, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -40, max: 5, name: 'dB' }),
      series: [
        { type: 'line', name: ui.say('before'), showSymbol: false, data: d.before, lineStyle: { width: 1.5, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('after'), showSymbol: false, data: d.after, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'Find a station of 30 dB or less that still reaches 36 dB.', why: 'The treble ends near 5 kHz then. Most of the noise lay above that, and a voice hardly suffers.',
        done: (n, s) => Number(s.snr) <= 30 && n.after >= 36, solution: { snr: 30, tau: '50' } },
      { ask: 'Find a station so weak that the rule can do no more.', why: 'At 3 kHz it stops. To go lower would take the words from the voice, and hiss is better than that.',
        done: (n) => n.corner <= 3000, solution: { snr: 22, tau: '50' } },
      { ask: 'Take away between 1 and 2 dB of noise, no more.', why: 'Two decibels under the target already cost the treble above 11 kHz. The last thousands of hertz are the noisiest.',
        done: (n) => n.gain >= 1 && n.gain <= 2, solution: { snr: 36, tau: '50' } }],
  };
})(globalThis);

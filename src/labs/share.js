// Lab: how much stereo a noisy station can bear. The stereo part brings about a hundred times the noise of
// the mono part, so it is let in only as far as the sound stays good enough.
(function (g) {
  const TARGET = 38; // dB, what the receiver wants to keep
  const [PILOT, TOP, TAU] = [19e3, 15e3, 50e-6];
  const ratio = (() => { // the noise of the stereo part over that of the mono part, both de-emphasised
    let [side, mono] = [0, 0];
    for (let f = 35; f < TOP; f += 10) { const h = 1 / (1 + (2 * Math.PI * f * TAU) ** 2); side += ((2 * PILOT + f) ** 2 + (2 * PILOT - f) ** 2) * h; mono += f * f * h; }
    return side / mono;
  })();
  const left = (snr, part) => snr - 10 * Math.log10(1 + ratio * part * part);
  const own = (snr) => Math.min(1, Math.sqrt(Math.max(0, 10 ** ((snr - TARGET) / 10) - 1) / ratio));
  g.WaveglassLabs.share = {
    title: 'How much stereo can it bear?', height: 'h-80',
    label: 'How far the sound stands over the noise, against how much of the stereo part is let in',
    caption: 'From the formulas of this article, for 50 µs. The dashed line is where waveglass wants to stay.',
    controls: [
      { type: 'range', name: 'snr', label: 'The sound in mono over the noise', min: 30, max: 70, step: 1, value: 50, unit: ' dB' },
      { type: 'range', name: 'part', label: 'How much of the stereo part', min: 0, max: 100, step: 1, value: 100, unit: ' %' }],
    outputs: { left: 'the sound over the noise', apart: 'left and right are apart by', own: 'waveglass would take' },
    run({ snr, part }) {
      const [s, p] = [Number(snr), Number(part) / 100];
      const num = { left: left(s, p), apart: Math.min(99, 20 * Math.log10((1 + p) / Math.max(1 - p, 1e-9))), own: 100 * own(s) };
      return { num, line: Array.from({ length: 101 }, (_, i) => [i, left(s, i / 100)]), at: Number(part),
        out: { left: `${num.left.toFixed(1)} dB`, apart: p === 1 ? '∞ dB' : `${num.apart.toFixed(0)} dB`, own: `${num.own.toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: 100, name: '%', axisLine: { onZero: false } }), yAxis: ui.axis({ min: 0, max: 80, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('the sound over the noise'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ yAxis: TARGET }, { xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'With a station at 50 dB in mono, stay at 38 dB or more and take in at least a third of the stereo part.', why: 'A third of the difference brings a ninth of its noise. To the ear left and right are still apart, and the hiss is gone.',
        done: (n, s) => n.left >= 38 && Number(s.snr) <= 50 && Number(s.part) >= 33, solution: { snr: 50, part: 35 } },
      { ask: 'Find the weakest station that bears the whole stereo part at 38 dB.', why: 'It takes 59 dB in mono, 21 more than the target. So much worse is the noise around 38 kHz.',
        done: (n, s) => n.left >= 38 && Number(s.part) === 100 && Number(s.snr) <= 59, solution: { snr: 59, part: 100 } },
      { ask: 'With a station at 50 dB or less, keep left and right 10 dB apart without taking everything.', why: 'It takes about half of the stereo part, and the sound is then 15 dB worse than in mono. For a quiet piece that is too much, for a loud one it may be fine.',
        done: (n, s) => n.apart >= 10 && Number(s.snr) <= 50 && Number(s.part) < 100, solution: { snr: 50, part: 52 } }],
  };
})(globalThis);

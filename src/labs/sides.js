// Lab: the sideband detector's two sums. How well it tells one side of the carrier from the other, for the
// filter waveglass uses and for shorter and longer ones.
(function (g) {
  const { bessel } = g.WaveglassLabKit;
  const [RATE, REJECT] = [48000, 66]; // samples a second, dB: the filter's design, algoglyph's
  const made = new Map();
  /** The filter that turns every tone by a quarter, for a lowest tone of `edge` Hz: its taps to one side of the middle, by twos. */
  function filter(edge) {
    if (!made.has(edge)) {
      const taps = (Math.ceil((REJECT - 7.95) / (14.36 * ((2 * edge) / RATE))) + 1) | 1;
      const [mid, beta] = [(taps - 1) / 2, 0.1102 * (REJECT - 8.7)];
      const h = [];
      for (let k = 1; k <= mid; k += 2) h.push([k, ((2 / (Math.PI * k)) * bessel(beta * Math.sqrt(1 - (k / mid) ** 2))) / bessel(beta)]);
      made.set(edge, { mid, h });
    }
    return made.get(edge);
  }
  /** What the filter makes of a tone: 1 when it is turned and keeps its size. */
  const turned = (h, f) => h.reduce((sum, [k, v]) => sum + 2 * v * Math.sin((2 * Math.PI * k * f) / RATE), 0);
  const db = (x) => 20 * Math.log10(Math.max(Math.abs(x), 1e-6));
  const FS = Array.from({ length: 121 }, (_, i) => i * 25);
  g.WaveglassLabs.sides = {
    title: 'Tell one side from the other', height: 'h-80',
    label: 'What is left of a tone of the wanted side and of the other side, against its distance from the carrier',
    caption: 'The filter of the sideband detector, computed in your browser. waveglass begins its lowest tone at 300 Hz.',
    controls: [
      { type: 'range', name: 'edge', label: 'The filter is made for tones from', min: 100, max: 600, step: 50, value: 300, unit: ' Hz' },
      { type: 'range', name: 'tone', label: 'The tone', min: 25, max: 3000, step: 25, value: 1000, unit: ' Hz' }],
    outputs: { own: 'left of it on the wanted side', other: 'left of it on the other side', late: 'the sound comes later by' },
    run({ edge, tone }) {
      const { mid, h } = filter(Number(edge));
      const at = (f, sign) => db((1 + sign * turned(h, f)) / 2);
      const num = { own: at(Number(tone), 1), other: at(Number(tone), -1), late: (1000 * mid) / RATE, taps: 2 * mid + 1 };
      return { num, lines: [1, -1].map((sign) => FS.map((f) => [f, at(f, sign)])), at: Number(tone),
        out: { own: `${num.own.toFixed(1)} dB`, other: `${num.other.toFixed(0)} dB`, late: `${num.late.toFixed(1)} ms` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 0, max: 3000, name: 'Hz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -120, max: 10, name: 'dB' }),
      series: [ui.say('the wanted side'), ui.say('the other side')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i], lineStyle: { width: 2, color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('the tone') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'With the filter for 300 Hz, find a tone of the other side that is still heard, less than 20 dB down.', why: 'Below its lowest tone the filter turns a tone too little, and the two sums no longer cancel. Close to the carrier both sides are heard.',
        done: (n, s) => Number(s.edge) === 300 && n.other > -20, solution: { edge: 300, tone: 100 } },
      { ask: 'Bring the sound in less than 2 ms and keep the other side at 1 kHz at least 60 dB down.', why: 'A filter for higher tones is shorter. What it costs is the deep part of the voice, where both sides are now mixed.',
        done: (n, s) => n.late < 2 && Number(s.tone) === 1000 && n.other <= -60, solution: { edge: 550, tone: 1000 } },
      { ask: 'Tell the sides of a tone of 100 Hz apart by at least 60 dB.', why: 'It can be done, with a filter three times as long. The sound then comes 10 ms later. A voice sent this way has nothing below 300 Hz, so waveglass does without.',
        done: (n, s) => Number(s.tone) === 100 && n.other <= -60, solution: { edge: 100, tone: 100 } }],
  };
})(globalThis);

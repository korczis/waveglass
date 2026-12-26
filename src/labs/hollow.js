// Lab: a station on short wave that comes over two ways. The second way is longer, so it takes away some
// frequencies more than others, and when it takes the carrier the voice is torn.
(function (g) {
  const [N, TOP] = [1024, 5]; // points of one wave of the tone, kHz drawn to either side
  g.WaveglassLabs.hollow = {
    title: 'A station over two ways', height: 'h-80',
    label: 'What the two ways together leave of each frequency within 5 kHz of the carrier, with the carrier and the two sides of the tone marked',
    caption: 'Computed in your browser from the formulas of this article. The angle turns by itself when the height of the upper air changes.',
    controls: [
      { type: 'range', name: 'late', label: 'The second way is later by', min: 0, max: 3, step: 0.1, value: 0.3, unit: ' ms' },
      { type: 'range', name: 'weak', label: 'It is weaker by', min: 0, max: 20, step: 1, value: 1, unit: ' dB' },
      { type: 'range', name: 'angle', label: 'It meets the carrier at', min: 0, max: 360, step: 15, value: 0, unit: '°' },
      { type: 'range', name: 'tone', label: 'Tone', min: 100, max: 3000, step: 100, value: 500, unit: ' Hz' },
      { type: 'range', name: 'depth', label: 'Modulation', min: 10, max: 100, step: 10, value: 60, unit: ' %' }],
    outputs: { carrier: 'the carrier changes by', loud: 'the voice changes by', harm: 'of the sound is not the tone' },
    run({ late, weak, angle, tone, depth }) {
      const [ms, a, turn, khz, m] = [Number(late), 10 ** (-Number(weak) / 20), (Number(angle) * Math.PI) / 180, Number(tone) / 1e3, Number(depth) / 100];
      const through = (f) => { const at = turn - 2 * Math.PI * f * ms; return [1 + a * Math.cos(at), a * Math.sin(at)]; };
      const level = (f) => Math.max(-40, 20 * Math.log10(Math.hypot(...through(f)) + 1e-9));
      const [low, mid, high] = [-khz, 0, khz].map(through);
      const e = Float64Array.from({ length: N }, (_, i) => {
        const [c, s] = [Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N)];
        const re = mid[0] + (m / 2) * (high[0] * c - high[1] * s + low[0] * c + low[1] * s);
        const im = mid[1] + (m / 2) * (high[1] * c + high[0] * s + low[1] * c - low[0] * s);
        return Math.hypot(re, im);
      });
      const mean = e.reduce((x, y) => x + y, 0) / N;
      const part = (h) => { let [c, s] = [0, 0]; e.forEach((v, i) => { c += v * Math.cos((2 * Math.PI * h * i) / N); s += v * Math.sin((2 * Math.PI * h * i) / N); }); return (2 * Math.hypot(c, s)) / N / mean; };
      const own = part(1);
      // what is over 6 kHz the receiver does not let through
      const rest = Math.hypot(...[2, 3, 4, 5, 6].map((h) => (h * khz <= 6 ? part(h) : 0)));
      const harm = (100 * rest) / Math.hypot(own, rest);
      const num = { carrier: 20 * Math.log10(Math.hypot(...mid) + 1e-9), loud: 20 * Math.log10(own / m), harm };
      return { num, line: Array.from({ length: 401 }, (_, i) => { const f = -TOP + (i * TOP) / 200; return [f, level(f)]; }), marks: [-khz, 0, khz].map((f) => [f, level(f)]),
        out: { carrier: `${num.carrier.toFixed(0)} dB`, loud: `${num.loud.toFixed(0)} dB`, harm: `${harm.toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: -TOP, max: TOP, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -40, max: 10, name: 'dB' }),
      series: [
        { type: 'line', name: ui.say('left by the two ways'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] } },
        { type: 'scatter', name: ui.say('carrier and voice'), symbolSize: 12, data: d.marks, itemStyle: { color: ui.color[1] } }],
    }),
    tasks: [
      { ask: 'Leave the carrier as it is or stronger, and make the voice at least 20 dB weaker.', why: 'With a way longer by 1 ms, 500 Hz beside the carrier the two ways are against each other while they agree on the carrier. The meter shows a strong station, and one part of the voice is missing.',
        done: (n) => n.carrier >= 0 && n.loud <= -20, solution: { late: 1, weak: 1, angle: 0, tone: 500, depth: 60 } },
      { ask: 'Weaken the carrier by at least 6 dB and tear the voice: a third or more of the sound is no longer the tone.', why: 'The two sides of the voice stay and the carrier between them is gone. For the receiver the voice is now deeper than 100 %, and the length folds it.',
        done: (n) => n.carrier <= -6 && n.harm >= 33, solution: { late: 1, weak: 1, angle: 180, tone: 500, depth: 60 } },
      { ask: 'Weaken the carrier by at least 15 dB again, but keep the tone clean, to under 1 %, with a tone of 500 Hz.', why: 'If both ways are equally long, the whole channel fades together. Then it is only the strength that changes, and dividing by the carrier mends it. This is how it is with aircraft, where the ways differ by millionths of a second.',
        done: (n, s) => n.carrier <= -15 && n.harm < 1 && Number(s.tone) === 500, solution: { late: 0, weak: 1, angle: 180, tone: 500, depth: 60 } }],
  };
})(globalThis);

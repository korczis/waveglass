// Lab: a carrier between two bins. What level and what frequency a spectrum reads, by the strongest bin and by a parabola.
(function (g) {
  const { spectrum, db } = g.WaveglassLabKit;
  const [N, AT, SHOWN] = [256, 64, 6];
  g.WaveglassLabs.between = {
    title: 'Read a carrier that lies between two bins', height: 'h-96', label: 'The bins around a carrier, the parabola through the strongest three and the place where the carrier is',
    caption: 'A block of 256 samples of one carrier of 0 dB. The parabola goes through the strongest bin and its two neighbours.',
    controls: [
      { type: 'radio', name: 'window', label: 'Window', options: [['rect', 'None'], ['hann', 'Hann'], ['blackmanharris', 'Blackman-Harris']], value: 'rect' },
      { type: 'range', name: 'off', label: 'The carrier lies beside its bin by', min: -0.5, max: 0.5, step: 0.01, value: 0, unit: '' }],
    outputs: { level: 'level read, true is 0 dB', bin: 'error of the strongest bin, in bins', curve: 'error of the parabola, in bins' },
    run(s) {
      const off = Number(s.off);
      const tone = (f) => Float64Array.from({ length: N }, (_, i) => f((2 * Math.PI * (AT + off) * i) / N));
      const read = Array.from(spectrum(tone(Math.cos), tone(Math.sin), s.window), (p) => db(p, -120));
      const k = read.indexOf(Math.max(...read));
      const [a, b, c] = [read[k - 1], read[k], read[k + 1]];
      const bend = a - 2 * b + c;
      const shift = (0.5 * (a - c)) / bend;
      const num = { level: b, bin: k - AT - off, curve: k - AT + shift - off, off: Math.abs(off) };
      const curve = Array.from({ length: 81 }, (_, i) => { const x = (i - 40) / 27; return [k - AT + x, b + ((c - a) / 2) * x + (bend / 2) * x * x]; });
      return { num, off, bins: Array.from({ length: 2 * SHOWN + 1 }, (_, i) => [i - SHOWN, read[AT + i - SHOWN]]), curve,
        out: { level: `${b.toFixed(2)} dB`, bin: num.bin.toFixed(2), curve: num.curve.toFixed(3) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: -SHOWN, max: SHOWN, name: ui.say('bins'), axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: -120, max: 10, startValue: -120, // a bar grows from the bottom, not from 0 dB down
         name: 'dB', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }),
      series: [{ type: 'bar', name: ui.say('bins'), data: d.bins, barWidth: 8, itemStyle: { color: ui.color[0] }, markLine: { symbol: 'none', silent: true, data: [{ xAxis: d.off }], lineStyle: { type: 'dashed', color: ui.color[2], width: 1.5 }, label: { formatter: ui.say('the carrier'), color: ui.ink } } },
      { type: 'line', name: ui.say('parabola'), data: d.curve, showSymbol: false, lineStyle: { width: 2, color: ui.color[1] }, itemStyle: { color: ui.color[1] } }],
    }),
    tasks: [
      { ask: 'Make the spectrum read a level at least 3 dB too low.', why: 'Halfway between two bins neither of them sees the carrier whole. Without a window that costs up to 3.9 dB.',
        done: (n) => n.level <= -3, solution: { window: 'rect', off: 0.45 } },
      { ask: 'With the carrier at least 0.4 of a bin aside, read its level to within 1 dB.', why: 'A wide main lobe is flat on top, so the two nearest bins still see nearly all of the carrier. What looks like a loss of sharpness is a gain in truth.',
        done: (n) => n.off >= 0.4 && n.level >= -1, solution: { window: 'blackmanharris', off: 0.45 } },
      { ask: 'With the carrier at least 0.2 of a bin aside, find its place to within 0.01 of a bin by the parabola.', why: 'The top of this window\'s lobe is nearly a parabola in decibels, so three bins are enough to find a place between them.',
        done: (n) => n.off >= 0.2 && Math.abs(n.curve) <= 0.01, solution: { window: 'blackmanharris', off: 0.45 } }],
  };
})(globalThis);

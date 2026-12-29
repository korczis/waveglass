// Lab: a tone, a sample rate, and where the tone appears. Real samples fold the band onto itself; IQ samples only wrap it.
(function (g) {
  const { alias, spectrum, ordered, db } = g.WaveglassLabKit;
  const N = 512;
  g.WaveglassLabs.sampling = {
    title: 'Sample a tone and see where it lands', height: 'h-96',
    label: 'The spectrum of a sampled tone, with the tone\'s true frequency marked beside the frequency it appears at',
    caption: 'Computed in your browser from 512 samples. The dashed line is the tone that was sent, the solid one is where the samples put it.',
    controls: [
      { type: 'radio', name: 'kind', label: 'What is sampled', options: [['real', 'Real samples'], ['iq', 'IQ pairs']], value: 'real' },
      { type: 'range', name: 'tone', label: 'Tone', min: -200, max: 200, step: 5, value: 40, unit: ' kHz' },
      { type: 'range', name: 'fs', label: 'Sample rate', min: 50, max: 400, step: 10, value: 200, unit: ' kS/s' }],
    outputs: { seen: 'where the tone appears', span: 'the band these samples can tell apart', wraps: 'times the band was wrapped around' },
    run({ kind, tone, fs }) {
      const [f, rate] = [Number(tone), Number(fs)];
      const at = alias(f, rate);
      const wraps = (f - at) / rate;
      const seen = kind === 'real' ? Math.abs(at) : at;
      const re = Float64Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * f * i) / rate));
      const im = kind === 'real' ? new Float64Array(N) : Float64Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * f * i) / rate));
      return { num: { seen, f, rate, wraps: Math.abs(wraps) }, points: ordered(spectrum(re, im), rate, (p) => db(p, -120)),
        out: { seen: `${seen} kHz`, span: kind === 'real' ? `0 … ${rate / 2} kHz` : `±${rate / 2} kHz`, wraps: String(Math.abs(wraps)) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 32, bottom: 44 }, tooltip: { trigger: 'axis' },
      xAxis: ui.axis({ min: -220, max: 220, name: 'kHz' }), yAxis: ui.axis({ min: -120, max: 10, name: 'dB', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }),
      series: [{ type: 'line', name: ui.say('spectrum'), showSymbol: false, data: d.points, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.12 },
        markLine: { symbol: 'none', silent: true, data: [
          { xAxis: d.num.f, lineStyle: { type: 'dashed', color: ui.color[1], width: 2 }, label: { formatter: ui.say('sent'), color: ui.ink } },
          { xAxis: d.num.seen, lineStyle: { type: 'solid', color: ui.color[2], width: 2 }, label: { formatter: ui.say('seen'), color: ui.ink, position: 'insideEndTop' } }] } }],
    }),
    tasks: [
      { ask: 'With real samples, make a 150 kHz tone appear at 50 kHz.', why: 'At 200 kS/s the tone lies 50 kHz below the sample rate, and real samples cannot tell the two apart.',
        done: (n, s) => s.kind === 'real' && n.f === 150 && n.seen === 50, solution: { kind: 'real', tone: 150, fs: 200 } },
      { ask: 'Find a tone below 0 Hz that IQ pairs show where it really is.', why: 'A pair keeps the direction in which the phasor turns, so -60 kHz and 60 kHz are two different tones.',
        done: (n, s) => s.kind === 'iq' && n.f < 0 && n.seen === n.f, solution: { kind: 'iq', tone: -60, fs: 200 } },
      { ask: 'Deceive the IQ pairs too: make a positive tone appear below 0 Hz.', why: 'Above half the sample rate the phasor turns more than half a circle between two samples, and that looks like a smaller turn the other way.',
        done: (n, s) => s.kind === 'iq' && n.f > 0 && n.seen < 0, solution: { kind: 'iq', tone: 120, fs: 200 } }],
  };
})(globalThis);

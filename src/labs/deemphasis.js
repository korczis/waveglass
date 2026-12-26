// Lab: the noise a discriminator leaves in the audio, mono and stereo, and what de-emphasis takes away.
(function (g) {
  const TOP = 15; // kHz
  const SUB = 38;
  const cut = (f, tau) => 1 / (1 + (2 * Math.PI * f * 1e3 * tau * 1e-6) ** 2);
  const mono = (f) => f * f;
  const stereo = (f) => f * f + (SUB - f) ** 2 + (SUB + f) ** 2; // L+R's own noise and L-R's from both its sidebands, in one loudspeaker
  const sum = (density, tau) => { let a = 0; for (let f = 0.005; f < TOP; f += 0.01) a += density(f) * cut(f, tau) * 0.01; return a; };
  const plain = sum(mono, 0);
  g.WaveglassLabs.deemphasis = {
    title: 'Hear less hiss, in mono and in stereo', height: 'h-80',
    label: 'The density of the noise over the audio band, before and after de-emphasis',
    caption: 'From the formulas of this section, relative to mono without de-emphasis. The areas under the curves, not their heights, are the noise you hear.',
    controls: [
      { type: 'radio', name: 'sound', label: 'Reception', options: [['mono', 'Mono'], ['stereo', 'Stereo']], value: 'mono' },
      { type: 'radio', name: 'tau', label: 'De-emphasis', options: [['0', 'none'], ['50', '50 µs'], ['75', '75 µs']], value: '0' }],
    outputs: { noise: 'noise against plain mono', saved: 'what de-emphasis saves here', treble: 'the programme at 10 kHz, if it was not boosted' },
    run({ sound, tau }) {
      const density = sound === 'mono' ? mono : stereo;
      const t = Number(tau);
      const level = 10 * Math.log10(sum(density, t) / plain);
      const saved = 10 * Math.log10(sum(density, 0) / sum(density, t));
      const line = (k) => Array.from({ length: 151 }, (_, i) => { const f = Math.max(0.1, i / 10); return [f, 10 * Math.log10((density(f) * cut(f, k)) / mono(TOP))]; });
      return { num: { level, saved }, before: line(0), after: line(t),
        out: { noise: `${level.toFixed(1)} dB`, saved: `${saved.toFixed(1)} dB`, treble: `${(10 * Math.log10(cut(10, t))).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 36, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` }, legend: { top: 0, textStyle: { color: ui.muted } },
      xAxis: ui.axis({ min: 0, max: TOP, name: 'kHz' }), yAxis: ui.axis({ min: -50, max: 15, name: 'dB' }),
      series: [[ui.say('before'), d.before, 1, 'dashed'], [ui.say('after'), d.after, 0, 'solid']].map(([name, data, slot, type]) => ({ type: 'line', name, showSymbol: false, data, lineStyle: { width: 1.5, type, color: ui.color[slot] }, itemStyle: { color: ui.color[slot] } })),
    }),
    tasks: [
      { ask: 'What does stereo cost? Compare it with mono, both with 50 µs.', why: 'About 21 dB: the L-R sidebands sit around 38 kHz, where the discriminator is loudest.',
        done: (n, s) => s.sound === 'stereo' && s.tau === '50', solution: { sound: 'stereo', tau: '50' } },
      { ask: 'Find the setting that saves the most.', why: 'Mono with 75 µs: mono noise lies in the treble, where de-emphasis cuts, while stereo noise is nearly even over the band.',
        done: (n) => n.saved > 12.5, solution: { sound: 'mono', tau: '75' } }],
  };
})(globalThis);

// Lab: a station that fades, held at one loudness by dividing with its carrier. How fast the carrier is
// followed decides what is taken for fading and what for a voice.
(function (g) {
  const [RATE, FADE, DEPTH, PART] = [8e3, 12, 0.6, 160]; // S/s, dB, the modulation, samples a loudness is taken over (20 ms)
  const follow = (tone, beat, tau) => {
    const n = RATE * (beat === 1 ? 2 : 1);
    const k = 1 - Math.exp(-1 / (RATE * tau));
    const level = (i) => 10 ** ((-FADE / 40) * (1 - Math.cos((2 * Math.PI * beat * i) / RATE)));
    const y = new Float64Array(n);
    let c = level(0);
    const warm = RATE * Math.ceil(5 * tau); // whole seconds, so whole fades and whole waves
    for (let i = -warm; i < n; i++) {
      const e = level(i) * (1 + DEPTH * Math.sin((2 * Math.PI * tone * i) / RATE));
      c += k * (e - c);
      if (i >= 0) y[i] = (e - c) / (2 * c);
    }
    return { y, level, n };
  };
  const loud = (y, from, tone, harmonic = 1) => {
    let [a, b] = [0, 0];
    for (let i = 0; i < PART; i++) { const w = (2 * Math.PI * harmonic * tone * (from + i)) / RATE; a += y[from + i] * Math.cos(w); b += y[from + i] * Math.sin(w); }
    return (2 * Math.hypot(a, b)) / PART;
  };
  g.WaveglassLabs.carrier = {
    title: 'Hold a fading station', height: 'h-80',
    label: 'The strength of a station that fades and the loudness of its tone after dividing by the carrier',
    caption: 'A station that fades by 12 dB, with a tone at 60 % of modulation, held in your browser as waveglass does it.',
    controls: [
      { type: 'select', name: 'tau', label: 'The carrier is followed within', value: '1000', options: [['2', '2 ms'], ['5', '5 ms'], ['20', '20 ms'], ['50', '50 ms'], ['200', '200 ms'], ['1000', '1000 ms']] },
      { type: 'range', name: 'beat', label: 'Fades a second', min: 1, max: 10, step: 1, value: 1, unit: '' },
      { type: 'range', name: 'tone', label: 'Tone', min: 50, max: 500, step: 50, value: 100, unit: ' Hz' }],
    outputs: { wander: 'the loudness still changes by', harm: 'distortion of the tone', lost: 'the tone is weaker by' },
    run({ tau, beat, tone }) {
      const [t, b, f] = [Number(tau) / 1e3, Number(beat), Number(tone)];
      const { y, level, n } = follow(f, b, t);
      const held = Array.from({ length: Math.floor(n / PART) }, (_, i) => [((i + 0.5) * PART) / RATE, 20 * Math.log10(loud(y, i * PART, f) / (DEPTH / 2))]);
      const still = follow(f, 0, t).y; // without a fade: what the following itself does to the tone
      const own = loud(still, 0, f);
      const values = held.map(([, v]) => v);
      const num = { wander: Math.max(...values) - Math.min(...values), harm: (100 * Math.hypot(loud(still, 0, f, 2), loud(still, 0, f, 3))) / own, lost: 20 * Math.log10(DEPTH / 2 / own) };
      return { num, held, station: held.map(([x]) => [x, 20 * Math.log10(level(x * RATE))]), end: n / RATE,
        out: { wander: `${num.wander.toFixed(1)} dB`, harm: `${num.harm.toFixed(1)} %`, lost: `${Math.abs(num.lost).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 56, right: 24, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: d.end, name: 's', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -15, max: 10, name: 'dB' }),
      series: [
        { type: 'line', name: ui.say('the station'), showSymbol: false, data: d.station, lineStyle: { width: 5, opacity: 0.35, color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('its loudness'), showSymbol: false, data: d.held, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'With one fade a second, hold the loudness to within 2 dB and keep the distortion of a tone of 100 Hz or less under 5 %.', why: 'Following within 20 ms is fast enough for the fade and still slow against the tone. waveglass takes 50 ms, lets a little more of the fade through and is gentler to the voice.',
        done: (n, s) => n.wander < 2 && n.harm < 5 && Number(s.beat) === 1 && Number(s.tone) <= 100, solution: { tau: '20', beat: 1, tone: 100 } },
      { ask: 'With ten fades a second, hold the loudness to within 4 dB.', why: 'Whatever follows so fast also follows a low tone. The fade is gone, and the voice has paid for it with distortion.',
        done: (n, s) => n.wander < 4 && Number(s.beat) === 10, solution: { tau: '5', beat: 10, tone: 100 } },
      { ask: 'Keep the distortion of a tone of 50 Hz under 1 %.', why: 'For so low a tone the carrier has to be followed within 200 ms or more, and then most of each fade is heard. A voice has no such tones, so waveglass need not go so far.',
        done: (n, s) => n.harm < 1 && Number(s.tone) === 50, solution: { tau: '200', beat: 1, tone: 50 } }],
  };
})(globalThis);

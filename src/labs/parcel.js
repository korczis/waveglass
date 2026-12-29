// Lab: what a broadcast station puts into its swing. Sound, stereo part, pilot and text share 75 kHz, and
// together they decide how wide the station is on the air.
(function (g) {
  const { spectrum, ordered, db } = g.WaveglassLabKit;
  const [N, FS, PILOT, HALF] = [8192, 800, 6.75, 110]; // samples, kS/s, kHz of swing, half the channel in kHz
  const WAVE = Float64Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * i) / N));
  const bin = (khz) => Math.round((khz * N) / FS);
  g.WaveglassLabs.parcel = {
    title: 'Share out the swing', height: 'h-80',
    label: 'The spectrum of the station on the air, 200 kHz to either side, with the channel of the receiver shaded',
    caption: 'A station with one tone, made and measured in your browser. The channel is the 220 kHz waveglass begins with.',
    controls: [
      { type: 'range', name: 'mono', label: 'Both sides together', min: 0, max: 75, step: 5, value: 30, unit: ' kHz' },
      { type: 'range', name: 'side', label: 'Their difference', min: 0, max: 75, step: 5, value: 10, unit: ' kHz' },
      { type: 'range', name: 'text', label: 'The text of RDS', min: 0, max: 7.5, step: 0.5, value: 2, unit: ' kHz' },
      { type: 'range', name: 'tone', label: 'Tone', min: 1, max: 15, step: 1, value: 1, unit: ' kHz' }],
    outputs: { peak: 'swing at most', carson: 'width by the rule', wide: 'width that holds 99 % of the power', lost: 'of the power falls outside the channel' },
    run({ mono, side, text, tone }) {
      const [m, d, r] = [Number(mono), Number(side), Number(text)];
      const a = bin(Number(tone));
      const [p, s, w] = [bin(19), 2 * bin(19), 3 * bin(19)];
      // each part: how far it swings and on which bin
      const parts = [[m, a], [PILOT, p], [d / 2, s - a], [-d / 2, s + a], [r / 2, w - 12], [r / 2, w + 12]];
      const [re, im] = [new Float64Array(N), new Float64Array(N)];
      let peak = 0;
      for (let i = 0; i < N; i++) {
        let [f, turned] = [0, 0];
        for (const [far, k] of parts) { const at = k * i; f += far * WAVE[at % N]; turned -= ((far * N) / (k * FS)) * WAVE[(at + N / 4) % N]; }
        peak = Math.max(peak, Math.abs(f)); re[i] = Math.cos(turned); im[i] = Math.sin(turned);
      }
      const line = ordered(spectrum(re, im), FS);
      const all = line.reduce((sum, [, v]) => sum + v, 0);
      let [half, held] = [0, line[N / 2][1]];
      while (held < 0.99 * all) { half += 1; held += line[N / 2 + half][1] + line[N / 2 - half][1]; }
      const inside = line.reduce((sum, [f, v]) => sum + (Math.abs(f) <= HALF ? v : 0), 0);
      const top = Math.max(...parts.filter(([far]) => far).map(([, k]) => (k * FS) / N));
      const num = { peak, carson: 2 * (peak + top), wide: (2 * half * FS) / N, lost: 100 * (1 - inside / all) };
      const group = 8;
      const drawn = Array.from({ length: N / group }, (_, i) => { const x = line.slice(i * group, (i + 1) * group); return [x[group / 2][0], db(x.reduce((sum, [, v]) => sum + v, 0) / all, -90)]; }).filter(([f]) => Math.abs(f) <= 200);
      return { num, line: drawn, out: { peak: `${peak.toFixed(0)} kHz`, carson: `${num.carson.toFixed(0)} kHz`, wide: `${num.wide.toFixed(0)} kHz`, lost: `${num.lost.toFixed(2)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: -200, max: 200, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -90, max: 0, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('the station'), showSymbol: false, data: d.line, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markArea: { silent: true, itemStyle: { color: ui.color[2], opacity: 0.12 }, label: { color: ui.ink, position: 'insideTop', formatter: ui.say('channel') }, data: [[{ xAxis: -HALF }, { xAxis: HALF }]] } }],
    }),
    tasks: [
      { ask: 'Use the swing well: between 70 and 75 kHz at most, with stereo of at least 20 kHz and a text of at least 2 kHz.', why: 'All parts share one limit. The pilot and the text take nine of the 75 kHz, and what the difference takes is no longer there for the two sides together.',
        done: (n, s) => n.peak >= 70 && n.peak <= 75 && Number(s.side) >= 20 && Number(s.text) >= 2, solution: { mono: 40, side: 25, text: 2, tone: 1 } },
      { ask: 'Within 75 kHz of swing, make the station as wide as you can: at least 190 kHz for 99 % of its power.', why: 'Swinging far makes a station wide, and swinging fast makes it wider. The difference of the two sides swings 38,000 times a second and more. Without it, with the same high tone, the station would fit into 180 kHz.',
        done: (n) => n.peak <= 75 && n.wide >= 190, solution: { mono: 0, side: 65, text: 2, tone: 15 } },
      { ask: 'Drive the station so far that more than 1 % of its power falls outside the channel.', why: 'It takes far more than the swing that is allowed. Of a station that keeps to the 75 kHz the channel leaves out half a per cent at most.',
        done: (n) => n.lost > 1, solution: { mono: 75, side: 75, text: 2, tone: 15 } }],
  };
})(globalThis);

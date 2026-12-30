// Lab: FM against noise, measured. A tone is sent, noise added, the discriminator run, and the audio's
// signal to noise compared with what the theory promises above the threshold.
(function (g) {
  const { gauss, fft, db } = g.WaveglassLabKit;
  const [N, FS, AUDIO] = [16384, 240e3, 15e3];
  const TONE = (68 * FS) / N; // on a bin, about 1 kHz
  g.WaveglassLabs.threshold = {
    title: 'Trade bandwidth for quiet, until the threshold', height: 'h-96',
    label: 'The spectrum of the discriminator\'s output up to 60 kHz, the audio band shaded: a tone over noise that rises with the frequency',
    caption: 'A 1 kHz tone, demodulated from noisy IQ in your browser. The noise is the same for the same settings.',
    controls: [
      { type: 'range', name: 'cnr', label: 'Carrier to noise', min: 0, max: 40, step: 1, value: 25, unit: ' dB' },
      { type: 'range', name: 'dev', label: 'Deviation', min: 5, max: 75, step: 5, value: 25, unit: ' kHz' }],
    outputs: { measured: 'audio signal to noise, measured', theory: 'the same by the theory', gap: 'lost to the threshold' },
    run({ cnr, dev }) {
      const [c, d] = [Number(cnr), Number(dev) * 1e3];
      const noise = gauss(7);
      const sigma = 10 ** (-c / 20) / Math.SQRT2;
      const [re, im] = [new Float64Array(N), new Float64Array(N)];
      let [pr, pi] = [1, 0];
      for (let i = 0; i < N; i++) {
        const phase = (d / TONE) * Math.sin((2 * Math.PI * TONE * (i + 1)) / FS);
        const [x, y] = [Math.cos(phase) + sigma * noise(), Math.sin(phase) + sigma * noise()];
        re[i] = (Math.atan2(y * pr - x * pi, x * pr + y * pi) * FS) / (2 * Math.PI);
        [pr, pi] = [x, y];
      }
      fft(re, im);
      const power = Float64Array.from({ length: N / 2 }, (_, k) => 2 * (re[k] ** 2 + im[k] ** 2) / N ** 2);
      const last = Math.floor((AUDIO * N) / FS);
      let [signal, rest] = [0, 0];
      for (let k = 1; k <= last; k++) if (Math.abs(k - 68) <= 1) signal += power[k]; else rest += power[k];
      const measured = db(signal / rest);
      const theory = 10 * Math.log10(1.5 * (d / AUDIO) ** 2 * (FS / AUDIO)) + c;
      const step = 16;
      const points = Array.from({ length: Math.floor((60e3 * N) / FS / step) }, (_, i) => [((i + 0.5) * step * FS) / N / 1e3, db(power.slice(i * step, (i + 1) * step).reduce((x, y) => x + y, 0) / d ** 2)]);
      return { num: { measured, theory, gap: theory - measured }, points,
        out: { measured: `${measured.toFixed(1)} dB`, theory: `${theory.toFixed(1)} dB`, gap: `${Math.max(0, theory - measured).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 0, max: 60, name: 'kHz' }), yAxis: ui.axis({ min: -80, max: 5, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('discriminator'), showSymbol: false, data: d.points, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.12, origin: 'start' },
        markArea: { silent: true, itemStyle: { color: ui.color[2], opacity: 0.12 }, label: { color: ui.ink, formatter: ui.say('audio') }, data: [[{ xAxis: 0 }, { xAxis: AUDIO / 1e3 }]] } }],
    }),
    tasks: [
      { ask: 'Reach 55 dB of audio signal to noise with no more than 30 dB of carrier to noise.', why: 'The audio improves with the square of the deviation: three times the deviation is 9.5 dB, paid for in bandwidth.',
        done: (n, s) => n.measured >= 55 && Number(s.cnr) <= 30, solution: { cnr: 30, dev: 75 } },
      { ask: 'Find the threshold: lose at least 6 dB against the theory.', why: 'When the noise is now and then longer than the carrier, the phasor slips around the origin. Each slip is a click, and the clicks fill the audio band.',
        done: (n) => n.gap >= 6, solution: { cnr: 5, dev: 75 } }],
  };
})(globalThis);

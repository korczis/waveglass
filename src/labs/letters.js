// Lab: from the strength of a station to its name. What is left for each bit of the text at 57 kHz, how often a
// block of 26 gets through, and how long it takes until the eight letters are complete.
(function (g) {
  const [TAU, SUBCARRIER, RATE, FULL, SHARE] = [50e-6, 57e3, 1187.5, 75e3, 0.4]; // s, Hz, bit/s, Hz, of the groups
  const erfc = (x) => { // good to 1e-7 for x >= 0 (Abramowitz and Stegun 7.1.26)
    const t = 1 / (1 + 0.3275911 * x);
    return t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  };
  const a = 2 * Math.PI * TAU;
  const NOISE = 15e3 / a ** 2 - Math.atan(a * 15e3) / a ** 3; // of the sound in mono, for a density of f^2
  // the energy of a bit over the density of the noise, for a full tone `snr` dB over it in mono
  const energy = (snr, swing) => ((swing ** 2 / 4 / RATE) * 10 ** (snr / 10) * NOISE) / ((FULL ** 2 / 2) * SUBCARRIER ** 2);
  const wrong = (e) => 0.5 * erfc(Math.sqrt(e));
  // 27 decisions make the 26 bits of a block, as each is the change from the one before
  const block = (p, mend) => (1 - p) ** 27 + (mend ? 27 * p * (1 - p) ** 26 : 0);
  // four pieces take turns and each comes with the chance q: the mean number of rounds until all are there
  const rounds = (q) => [4, -6, 4, -1].reduce((all, c, i) => all + c / (1 - (1 - q) ** (i + 1)), 0);
  g.WaveglassLabs.letters = {
    title: 'How long until the name is there?', height: 'h-80',
    label: 'The share of blocks that get through, against how far the sound of the station stands over the noise, with and without mending',
    caption: 'From the formulas of this article, for 50 µs and a station that sends its name in four groups of ten.',
    controls: [
      { type: 'range', name: 'snr', label: 'The sound in mono over the noise', min: 40, max: 70, step: 1, value: 54, unit: ' dB' },
      { type: 'range', name: 'swing', label: 'The text swings by', min: 1, max: 7.5, step: 0.5, value: 2, unit: ' kHz' },
      { type: 'select', name: 'mend', label: 'The receiver', value: 'no', options: [['no', 'only throws away'], ['yes', 'mends what it can']] }],
    outputs: { bit: 'each bit over the noise', blocks: 'blocks get through', name: 'until the name is complete' },
    run({ snr, swing, mend }) {
      const hz = Number(swing) * 1e3;
      const e = energy(Number(snr), hz);
      const q = block(wrong(e), mend === 'yes');
      const seconds = (rounds(q * q) * 4 * (104 / RATE)) / SHARE;
      const line = (m) => Array.from({ length: 121 }, (_, i) => [40 + i / 4, 100 * block(wrong(energy(40 + i / 4, hz)), m)]);
      return { num: { over: 10 * Math.log10(e), p: wrong(e), blocks: 100 * q, name: seconds }, plain: line(false), mended: line(true), at: Number(snr),
        out: { bit: `${(10 * Math.log10(e)).toFixed(1)} dB`, blocks: `${(100 * q).toFixed(0)} %`, name: seconds > 600 ? '> 600 s' : `${seconds.toFixed(1)} s` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} %` },
      xAxis: ui.axis({ min: 40, max: 70, name: 'dB' }), yAxis: ui.axis({ min: 0, max: 100, name: '%' }),
      series: [
        { type: 'line', name: ui.say('whole'), showSymbol: false, data: d.plain, lineStyle: { width: 2, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('whole or mended'), showSymbol: false, data: d.mended, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'With a station at 54 dB or less and a swing of 2 kHz, have the name in less than 1.5 s.', why: 'Mending turns 71 whole blocks of a hundred into 95. That is worth more than two decibels, for nothing but arithmetic.',
        done: (n, s) => Number(s.snr) <= 54 && Number(s.swing) === 2 && n.name < 1.5, solution: { snr: 54, swing: 2, mend: 'yes' } },
      { ask: 'With a station at 48 dB or less, have the name in less than 2 s.', why: 'The station can do more for its text than any receiver. Twice the swing is worth 6 dB. But the swing is taken from the sound.',
        done: (n, s) => Number(s.snr) <= 48 && n.name < 2, solution: { snr: 48, swing: 4, mend: 'yes' } },
      { ask: 'Find a station with more than 45 dB in mono whose name takes over a minute.', why: 'The sound is good, and yet the text does not come. At 57 kHz the noise is far stronger than anywhere in the sound.',
        done: (n, s) => Number(s.snr) > 45 && n.name > 60, solution: { snr: 48, swing: 2, mend: 'no' } }],
  };
})(globalThis);

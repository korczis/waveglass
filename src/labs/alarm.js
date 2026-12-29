// Lab: where to put the threshold. The averaged power of a bin with noise alone, and with a weak carrier in it.
(function (g) {
  const [BINS, LOOKS] = [4096, 600]; // of one spectrum, and in a minute
  /** The chances of a Poisson count of mean `x` to be at most 0, 1, … n - 1. */
  function atMost(x, n) {
    const out = new Float64Array(n);
    let [log, sum] = [-x, 0];
    for (let k = 0; k < n; k++) { if (k) log += Math.log(x / k); sum += Math.exp(log); out[k] = Math.min(1, sum); }
    return out;
  }
  /** The chance that the mean power of `m` spectra passes `level` times the noise, with a carrier of `carrier` times the noise. */
  function passes(level, m, carrier) {
    const mean = m * carrier;
    const most = Math.ceil(mean + 10 * Math.sqrt(mean) + 10);
    const tail = atMost(m * level, m + most);
    if (!carrier) return tail[m - 1];
    const count = atMost(mean, most);
    let sum = 0;
    for (let j = 0; j < most; j++) sum += (count[j] - (j ? count[j - 1] : 0)) * tail[m + j - 1];
    return sum;
  }
  const ratio = (d) => 10 ** (d / 10);
  g.WaveglassLabs.alarm = {
    title: 'Put the threshold between noise and signal', height: 'h-96', label: 'How often each level is read in a bin with noise alone and in one with a weak carrier, with the threshold marked',
    caption: 'Computed in your browser for 4096 bins and ten looks a second. Levels are measured from the mean of the noise.',
    controls: [
      { type: 'range', name: 'threshold', label: 'Threshold', min: 0, max: 15, step: 0.5, value: 4, unit: ' dB' },
      { type: 'radio', name: 'averages', label: 'Spectra averaged in a look', options: ['1', '2', '4', '8', '16', '32'].map((x) => [x, x]), value: '1' },
      { type: 'range', name: 'carrier', label: 'The carrier in its bin', min: -5, max: 15, step: 1, value: 8, unit: ' dB' }],
    outputs: { alarms: 'false signals in a minute', missed: 'looks that miss the carrier' },
    run(s) {
      const [m, level, carrier] = [Number(s.averages), ratio(Number(s.threshold)), ratio(Number(s.carrier))];
      const num = { alarms: passes(level, m, 0) * BINS * LOOKS, missed: 1 - passes(level, m, carrier), averages: m, carrier: Number(s.carrier) };
      const curve = (c) => Array.from({ length: 121 }, (_, i) => { const at = -12 + i / 4; return [at, 100 * Math.max(0, passes(ratio(at - 0.125), m, c) - passes(ratio(at + 0.125), m, c))]; });
      const [n, miss] = [num.alarms, 100 * num.missed];
      return { num, curves: [curve(0), curve(carrier)], out: { alarms: n >= 10 ? String(Math.round(n)) : n >= 0.01 ? n.toFixed(2) : '< 0.01', missed: `${miss.toFixed(miss < 10 ? 1 : 0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} %` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: -12, max: 18, name: 'dB', axisLine: { lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: 0, name: '%', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }),
      series: [ui.say('noise alone'), ui.say('with the carrier')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.curves[i], lineStyle: { width: 2, color: ui.color[i] }, itemStyle: { color: ui.color[i] }, areaStyle: { opacity: 0.12 },
        ...(!i && { markLine: { symbol: 'none', silent: true, data: [{ xAxis: Number(s.threshold) }], lineStyle: { type: 'dashed', color: ui.color[2], width: 1.5 }, label: { formatter: ui.say('threshold'), color: ui.ink } } }) })),
    }),
    tasks: [
      { ask: 'With a single spectrum in a look, get under one false signal in a minute.', why: 'One spectrum of noise scatters widely, and there are thousands of bins. The threshold has to stand high, and weak signals are lost under it.',
        done: (n) => n.averages === 1 && n.alarms < 1, solution: { threshold: 12, averages: '1', carrier: 8 } },
      { ask: 'See a carrier of 5 dB or less in 99 of 100 looks, with under one false signal in a minute.', why: 'Averaging pulls both curves together, so a threshold fits between them. It costs time: each spectrum needs its own samples.',
        done: (n) => n.carrier <= 5 && n.missed <= 0.01 && n.alarms < 1, solution: { threshold: 3.5, averages: '32', carrier: 5 } },
      { ask: 'With 8 spectra, as the radio takes, find a carrier that is missed half the time or more without a false signal in a minute.', why: 'There is always a carrier too weak for the threshold. A lower threshold finds it, and with it peaks of the noise.',
        done: (n) => n.averages === 8 && n.missed >= 0.5 && n.alarms < 1, solution: { threshold: 10, averages: '8', carrier: 8 } }],
  };
})(globalThis);

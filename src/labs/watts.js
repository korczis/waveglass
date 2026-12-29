// Lab: where the power goes. A voice in AM and in single sideband over the same way and against the same
// noise, with the transmitters set as one likes.
(function (g) {
  const [HISS, AM, SSB] = [-174 + 30, 6000, 2800]; // dBm on each hertz, 30 dB over what cannot be avoided; Hz of each channel
  const dbm = (w) => 10 * Math.log10(w * 1000);
  const amAt = (carrier, m, loss) => dbm(carrier) - loss + 20 * Math.log10(m) - HISS - 10 * Math.log10(AM);
  const ssbAt = (peak, m, loss) => dbm(peak) - loss + 20 * Math.log10(m) - HISS - 10 * Math.log10(SSB);
  const LOSS = Array.from({ length: 41 }, (_, i) => 100 + i);
  g.WaveglassLabs.watts = {
    title: 'Where the watts go', height: 'h-80',
    label: 'How far a voice stands over the noise in AM and in single sideband, against what the way takes',
    caption: 'From the equations of this article, for a tone. The noise is 30 dB over the least there can be, as on shortwave on a quiet day.',
    controls: [
      { type: 'range', name: 'carrier', label: 'Carrier in AM', min: 1, max: 20, step: 1, value: 4, unit: ' W' },
      { type: 'range', name: 'peak', label: 'Peak in single sideband', min: 1, max: 100, step: 1, value: 40, unit: ' W' },
      { type: 'range', name: 'drive', label: 'The voice drives the transmitter to', min: 10, max: 100, step: 10, value: 100, unit: ' %' },
      { type: 'range', name: 'loss', label: 'The way takes', min: 100, max: 140, step: 1, value: 120, unit: ' dB' }],
    outputs: { am: 'in AM', ssb: 'in single sideband', used: 'power sent, AM and sideband' },
    run({ carrier, peak, drive, loss }) {
      const [c, p, m, l] = [Number(carrier), Number(peak), Number(drive) / 100, Number(loss)];
      const num = { am: amAt(c, m, l), ssb: ssbAt(p, m, l), amUsed: c * (1 + (m * m) / 2), ssbUsed: p * m * m };
      return { num, at: l, lines: [amAt.bind(null, c), ssbAt.bind(null, p)].map((of) => LOSS.map((x) => [x, of(m, x)])),
        out: { am: `${num.am.toFixed(1)} dB`, ssb: `${num.ssb.toFixed(1)} dB`, used: `${num.amUsed.toFixed(1)} · ${num.ssbUsed.toFixed(1)} W` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: 100, max: 140, name: 'dB', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -20, max: 60, name: 'dB' }),
      series: ['AM', 'SSB'].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i], lineStyle: { width: 2, color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('you') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } }) })),
    }),
    tasks: [
      { ask: 'AM has a carrier of 20 W. Find the peak power with which single sideband is as good, to within half a decibel.', why: 'It takes about half of the carrier. The transmitter in AM must also be able to send four times its carrier in the loudest moments, so its last stage is eight times as large.',
        done: (n, s) => Number(s.carrier) === 20 && Math.abs(n.am - n.ssb) <= 0.5, solution: { carrier: 20, peak: 9, drive: 100, loss: 120 } },
      { ask: 'Take what the rules allow on the citizens\' band, 4 W of carrier or 12 W of peak, and find a way on which AM gives less than 5 dB and single sideband at least 10.', why: 'The limits are three to one, and the voice stands 8 dB higher. On a way like this one of them is noise and the other is hard work.',
        done: (n, s) => Number(s.carrier) === 4 && Number(s.peak) === 12 && n.am < 5 && n.ssb >= 10, solution: { carrier: 4, peak: 12, drive: 100, loss: 138 } },
      { ask: 'Speak quietly, at 30 % or less, so that single sideband draws a quarter of the power of AM or less and is still the better one.', why: 'In AM the carrier is there whether anybody speaks or not. In single sideband silence costs nothing, and in a talk one is silent more than half of the time.',
        done: (n, s) => Number(s.drive) <= 30 && n.ssbUsed <= n.amUsed / 4 && n.ssb > n.am, solution: { carrier: 4, peak: 10, drive: 30, loss: 120 } }],
  };
})(globalThis);

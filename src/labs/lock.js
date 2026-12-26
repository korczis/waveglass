// Lab: a loop finds the pilot. The angle between the pilot and the loop's own wave, over the first second:
// a slow loop comes late, a fast one trembles with the noise. The loop is the one of the library, the
// pilot is taken as standing still, so 8,000 steps a second are enough.
(function (g) {
  const { gauss } = g.WaveglassLabKit;
  const [RATE, DAMP, HELD] = [8e3, Math.SQRT1_2, 10]; // steps/s, damping, degrees
  const DEG = 180 / Math.PI;
  const round = (e) => Math.atan2(Math.sin(e), Math.cos(e)); // the angle the short way
  const loop = (hz, off, over) => {
    const w = (2 * Math.PI * hz) / RATE;
    const [kp, ki] = [2 * DAMP * w, w * w];
    const noise = gauss(3);
    const sigma = over === null ? 0 : Math.sqrt((RATE / 2 / 1e3) * 10 ** (-over / 10)); // over: the pilot against the noise in 1 kHz
    const most = (2 * Math.PI * 19) / RATE;
    let [error, held] = [Math.PI / 2, 0];
    return Float64Array.from({ length: RATE }, () => {
      const now = error;
      const seen = Math.sin(now) + sigma * noise();
      held = Math.max(-most, Math.min(most, held + ki * seen));
      error += (2 * Math.PI * off) / RATE - held - kp * seen;
      return now;
    });
  };
  g.WaveglassLabs.lock = {
    title: 'Catch the pilot', height: 'h-80',
    label: 'The angle between the pilot and the loop in the first second',
    caption: 'The loop starts a quarter of a turn off. Computed in your browser with the equations of this article.',
    controls: [
      { type: 'select', name: 'hz', label: 'The speed of the loop', value: '2', options: [['1', '1 Hz'], ['2', '2 Hz'], ['5', '5 Hz'], ['20', '20 Hz'], ['50', '50 Hz'], ['200', '200 Hz']] },
      { type: 'range', name: 'off', label: 'The pilot is off by', min: 0, max: 10, step: 1, value: 2, unit: ' Hz' },
      { type: 'range', name: 'over', label: 'The pilot over the noise of 1 kHz', min: 0, max: 40, step: 2, value: 20, unit: ' dB' }],
    outputs: { time: 'until it holds within 10°', shake: 'it trembles by', apart: 'left and right are apart by' },
    run({ hz, off, over }) {
      const clean = loop(Number(hz), Number(off), null);
      let last = clean.findLastIndex((e) => Math.abs(e) * DEG > HELD);
      last = last === RATE - 1 ? Infinity : ((last + 1) / RATE) * 1e3;
      const real = loop(Number(hz), Number(off), Number(over));
      const late = real.subarray(RATE / 2);
      const square = late.reduce((a, e) => a + round(e) ** 2, 0) / late.length;
      const c = Math.abs(late.reduce((a, e) => a + Math.cos(2 * e), 0) / late.length);
      const num = { time: last, shake: Math.sqrt(square) * DEG, apart: 20 * Math.log10((1 + c) / (1 - c)) };
      return { num, line: Array.from({ length: 401 }, (_, i) => [i / 400, round(real[Math.min(RATE - 1, i * 20)]) * DEG]),
        out: { time: last === Infinity ? '> 1000 ms' : `${last.toFixed(0)} ms`, shake: `${num.shake.toFixed(1)}°`, apart: num.apart > 60 ? '> 60 dB' : `${num.apart.toFixed(0)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 28, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)}°` },
      xAxis: ui.axis({ min: 0, max: 1, name: 's', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -180, max: 180, interval: 90, name: '°' }),
      series: [{ type: 'line', name: ui.say('the angle'), showSymbol: false, data: d.line, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markArea: { silent: true, itemStyle: { color: ui.color[2], opacity: 0.15 }, data: [[{ yAxis: -HELD }, { yAxis: HELD }]] } }],
    }),
    tasks: [
      { ask: 'With the pilot 2 Hz off and 20 dB over the noise, hold it within 50 ms and tremble by less than 2°.', why: 'This is the speed waveglass uses. A slower loop comes later, a faster one lets more of the noise in.',
        done: (n, s) => n.time <= 50 && n.shake < 2 && Number(s.off) >= 2 && Number(s.over) <= 20, solution: { hz: '20', off: 2, over: 20 } },
      { ask: 'With the pilot no stronger than the noise of 1 kHz, keep left and right at least 35 dB apart.', why: 'A slow loop averages over a longer time and is hardly disturbed. It takes a tenth of a second or more to get there.',
        done: (n, s) => n.apart >= 35 && Number(s.over) === 0, solution: { hz: '2', off: 2, over: 0 } },
      { ask: 'Find a pilot that the loop does not catch within a second.', why: 'If the pilot is further off than the loop is fast, the error goes round and round and pushes as often forwards as back.',
        done: (n) => n.time === Infinity, solution: { hz: '2', off: 10, over: 20 } }],
  };
})(globalThis);

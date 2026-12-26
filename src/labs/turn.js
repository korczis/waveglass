// Lab: how far the number may turn between two samples. One millisecond of a 1 kHz tone, sent and read
// back from the steps of the angle: a step past half a turn is read as one the other way.
(function (g) {
  const TONE = 1e3;
  g.WaveglassLabs.turn = {
    title: 'How far may it turn?', height: 'h-80',
    label: 'The frequency that was sent and the one read from the steps of the angle, over a millisecond',
    caption: 'A 1 kHz tone, sent and read in your browser without noise. Zero is the middle of the channel.',
    controls: [
      { type: 'select', name: 'rate', label: 'Samples a second', value: '400', options: [['400', '400 kS/s'], ['200', '200 kS/s'], ['100', '100 kS/s']] },
      { type: 'range', name: 'swing', label: 'Swing to each side', min: 5, max: 100, step: 5, value: 75, unit: ' kHz' },
      { type: 'range', name: 'off', label: 'The station off the middle', min: 0, max: 150, step: 5, value: 0, unit: ' kHz' }],
    outputs: { step: 'the largest step', wrong: 'samples read wrong', mean: 'the middle of what is read' },
    run({ rate, swing, off }) {
      const [r, d, o] = [Number(rate) * 1e3, Number(swing) * 1e3, Number(off) * 1e3];
      const n = r / TONE;
      const phase = (i) => 2 * Math.PI * o * (i / r) + (d / TONE) * (1 - Math.cos((2 * Math.PI * i) / n));
      const [sent, read] = [[], []];
      let [wrong, sum, most] = [0, 0, 0];
      for (let i = 1; i <= n; i++) {
        const turn = phase(i) - phase(i - 1);
        const seen = Math.atan2(Math.sin(turn), Math.cos(turn));
        if (Math.abs(turn - seen) > 1) wrong++;
        sum += seen; most = Math.max(most, Math.abs(turn));
        sent.push([i / r * 1e3, (turn * r) / (2e3 * Math.PI)]); read.push([i / r * 1e3, (seen * r) / (2e3 * Math.PI)]);
      }
      const num = { step: (most * 180) / Math.PI, wrong: (100 * wrong) / n, mean: (sum * r) / (2e3 * Math.PI * n) };
      return { num, sent, read, half: r / 2e3, out: { step: `${num.step.toFixed(0)}°`, wrong: `${num.wrong.toFixed(0)} %`, mean: `${(Math.round(num.mean) + 0).toFixed(0)} kHz` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 56, right: 24, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} kHz` },
      xAxis: ui.axis({ min: 0, max: 1, name: 'ms', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -300, max: 300, interval: 100, name: 'kHz' }),
      series: [
        { type: 'line', name: ui.say('sent'), showSymbol: false, data: d.sent, lineStyle: { width: 5, opacity: 0.35, color: ui.color[1] }, itemStyle: { color: ui.color[1] },
          markLine: { silent: true, symbol: 'none', label: { color: ui.ink, position: 'insideEndTop', formatter: ui.say('half a turn') }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ yAxis: d.half }, { yAxis: -d.half }] } },
        { type: 'line', name: ui.say('read'), showSymbol: false, data: d.read, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'At 400 kS/s and a swing of at least 75 kHz, move the station so far off the middle that the reading jumps.', why: 'The swing and the distance from the middle add up. Past 200 kHz the step is more than half a turn, and the shorter way round is the wrong one.',
        done: (n, s) => n.wrong > 0 && s.rate === '400' && Number(s.swing) >= 75, solution: { rate: '400', swing: 75, off: 130 } },
      { ask: 'At 200 kS/s, read a station 40 kHz off the middle cleanly, with a swing of at least 50 kHz.', why: 'Half the rate leaves half the room, 100 kHz to each side. A full swing of 75 kHz would still fit, but only if the station is tuned to within 25 kHz.',
        done: (n, s) => n.wrong === 0 && s.rate === '200' && Number(s.off) >= 40 && Number(s.swing) >= 50, solution: { rate: '200', swing: 50, off: 40 } },
      { ask: 'Find a station that is read wrong all the time and still looks like a clean one.', why: 'A station a whole sample rate away turns once between two samples, and that looks like standing still. Nothing in the samples can tell the two apart, so it has to be filtered out before.',
        done: (n) => n.wrong === 100, solution: { rate: '100', swing: 5, off: 100 } }],
  };
})(globalThis);

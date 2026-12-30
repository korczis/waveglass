// Lab: a station and its echo. The sum of the two is read as the receiver reads it, and what the echo did
// to a 1 kHz tone is measured in the audio band. All of it repeats each millisecond, so one is enough.
(function (g) {
  const [RATE, N, SWING, WAVE, LIGHT] = [400e3, 400, 75, 3.03, 299792.458]; // S/s, samples a ms, kHz, m at 99.1 MHz, km/s
  g.WaveglassLabs.echo = {
    title: 'A station and its echo', height: 'h-80',
    label: 'The frequency that was sent and the one read from the station and its echo together, over a millisecond',
    caption: 'A 1 kHz tone at full swing on 99.1 MHz and its reflection, read at 400 kS/s in your browser, without noise.',
    controls: [
      { type: 'range', name: 'strength', label: 'The echo against the station', min: -20, max: 0, step: 1, value: -6, unit: ' dB' },
      { type: 'range', name: 'way', label: 'Its longer way', min: 0, max: 30, step: 0.5, value: 3, unit: ' km' },
      { type: 'range', name: 'move', label: 'A little further still', min: 0, max: 3, step: 0.1, value: 0, unit: ' m' }],
    outputs: { harm: 'distortion of the tone', dip: 'the level falls by up to', spike: 'the largest false frequency' },
    run({ strength, way, move }) {
      const [a, late, shift] = [10 ** (Number(strength) / 20), Number(way) / LIGHT, (2 * Math.PI * Number(move)) / WAVE];
      const phase = (t) => -SWING * Math.cos(2 * Math.PI * 1e3 * t);
      const at = (i) => { const [p, q] = [phase(i / RATE), phase(i / RATE - late) - shift]; return [Math.cos(p) + a * Math.cos(q), Math.sin(p) + a * Math.sin(q)]; };
      const [sent, read, level] = [[], [], []];
      let [x, y] = at(0);
      let spike = 0;
      for (let i = 1; i <= N; i++) {
        const [u, v] = at(i);
        const f = (Math.atan2(v * x - u * y, u * x + v * y) * RATE) / (2e3 * Math.PI);
        const f0 = ((phase(i / RATE) - phase((i - 1) / RATE)) * RATE) / (2e3 * Math.PI);
        sent.push([i / N, f0]); read.push([i / N, f]); level.push(Math.hypot(u, v)); spike = Math.max(spike, Math.abs(f - f0));
        [x, y] = [u, v];
      }
      const part = (k) => { let [c, s] = [0, 0]; read.forEach(([, f], i) => { c += f * Math.cos((2 * Math.PI * k * i) / N); s += f * Math.sin((2 * Math.PI * k * i) / N); }); return c * c + s * s; };
      let rest = 0;
      for (let k = 2; k <= 15; k++) rest += part(k);
      const num = { harm: 100 * Math.sqrt(rest / part(1)), dip: 20 * Math.log10(Math.max(...level) / Math.max(Math.min(...level), 1e-3)), spike };
      return { num, sent, read, out: { harm: `${num.harm.toFixed(1)} %`, dip: `${num.dip.toFixed(0)} dB`, spike: `${num.spike.toFixed(0)} kHz` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 56, right: 24, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} kHz` },
      xAxis: ui.axis({ min: 0, max: 1, name: 'ms', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -200, max: 200, name: 'kHz' }),
      series: [
        { type: 'line', name: ui.say('sent'), showSymbol: false, data: d.sent, lineStyle: { width: 5, opacity: 0.35, color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('read'), showSymbol: false, data: d.read, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'With an echo 1 dB weaker and a way longer by no more than half a kilometre, get more than 2 % of distortion.', why: 'Half a wave further, about a metre and a half, the two arrive against each other and hardly anything is left of the station. A step back with the antenna, and the fault is gone.',
        done: (n, s) => n.harm > 2 && Number(s.strength) === -1 && Number(s.way) <= 0.5, solution: { strength: -1, way: 0.5, move: 1.5 } },
      { ask: 'With a way longer by at least 3 km, get the distortion under 1 %.', why: 'So far away a step to the side no longer helps, because the swing itself brings the two waves together and apart. Only a weaker echo does, and that takes an antenna which hears mainly from one side.',
        done: (n, s) => n.harm < 1 && Number(s.way) >= 3, solution: { strength: -15, way: 3, move: 0 } },
      { ask: 'Make the false frequency larger than 100 kHz with an echo that is weaker than the station.', why: 'At 1 dB weaker the difference of the two frequencies is read up to eight times too large. It lasts only for a moment, so the sound suffers less than the picture suggests.',
        done: (n, s) => n.spike > 100 && Number(s.strength) < 0, solution: { strength: -1, way: 20, move: 0 } }],
  };
})(globalThis);

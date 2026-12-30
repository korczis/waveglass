// Lab: a loudness held at the peak of the sound. A loud voice, a pause and a faint voice, through the level
// follower of the sideband receiver: up at once, down slowly.
(function (g) {
  const [STEP, LOUD, FAINT, SPEECH] = [0.02, 1, 4, 0.5]; // s a step, s of the loud and of the faint voice, the level it is held at
  g.WaveglassLabs.held = {
    title: 'Loud, silent, faint', height: 'h-80',
    label: 'How loud the sound is behind the follower, while somebody loud speaks, nobody speaks, and somebody faint speaks',
    caption: 'The follower of waveglass on the power of the sound, without the voice itself. Its own time is 0.5 s.',
    controls: [
      { type: 'range', name: 'time', label: 'The follower lets go in', min: 0.1, max: 3, step: 0.1, value: 0.5, unit: ' s' },
      { type: 'range', name: 'pause', label: 'The pause', min: 0, max: 5, step: 0.5, value: 1, unit: ' s' },
      { type: 'range', name: 'noise', label: 'The loud voice over the noise', min: 10, max: 50, step: 1, value: 30, unit: ' dB' },
      { type: 'range', name: 'faint', label: 'The second voice is fainter by', min: 0, max: 40, step: 1, value: 15, unit: ' dB' }],
    outputs: { hiss: 'the noise at the end of the pause', wait: 'the faint voice is whole after' },
    run({ time, pause, noise, faint }) {
      const fall = 1 - Math.exp(-STEP / Number(time));
      const [quiet, second, gap] = [10 ** (-Number(noise) / 10), 10 ** (-Number(faint) / 10), Number(pause)];
      const [begins, ends] = [LOUD + gap, LOUD + gap + FAINT].map((t) => Math.round(t / STEP));
      let peak = 0;
      const line = [];
      for (let i = 0; i <= ends; i++) {
        const now = i <= LOUD / STEP ? 1 : i <= begins ? quiet : Math.max(second, quiet);
        peak = Math.max(now, peak + fall * (now - peak));
        line.push([i * STEP, 20 * Math.log10(SPEECH) + 10 * Math.log10(now / peak)]);
      }
      const top = 20 * Math.log10(SPEECH);
      const whole = line.findIndex(([, v], i) => i > begins && v >= top - 3);
      const num = { hiss: line[begins][1] - top, wait: whole < 0 ? Infinity : whole * STEP - begins * STEP };
      return { num, line, spans: [LOUD, LOUD + gap], out: { hiss: `${num.hiss.toFixed(0)} dB`, wait: whole < 0 ? `> ${FAINT} s` : `${num.wait.toFixed(1)} s` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 0, max: Math.ceil(d.spans[1] + 4), name: 's', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -60, max: 0, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('the sound'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted, type: 'dashed' }, data: d.spans.map((x) => ({ xAxis: x })) } }],
    }),
    tasks: [
      { ask: 'With the time waveglass uses, find a pause after which the noise is as loud as the voice was, to within 1 dB.', why: 'The follower cannot know that nobody speaks. It lets go until what is left fills the range, and what is left is the noise. This is what the squelch is for.',
        done: (n, s) => Number(s.time) === 0.5 && n.hiss >= -1, solution: { time: 0.5, pause: 5, noise: 30, faint: 15 } },
      { ask: 'Two people talk with pauses of 2 s, at 30 dB over the noise. Keep the noise in the pause at least 20 dB down.', why: 'A slow follower holds on through the pause. It is what one wants for a talk between two who are heard equally well.',
        done: (n, s) => Number(s.pause) === 2 && Number(s.noise) === 30 && n.hiss <= -20, solution: { time: 1, pause: 2, noise: 30, faint: 15 } },
      { ask: 'Somebody 20 dB fainter breaks in at once. Let the voice be whole within half a second.', why: 'It takes a fast follower, and a fast one lifts the noise between the words of everybody else. There is no time that is right for both.',
        done: (n, s) => Number(s.pause) === 0 && Number(s.faint) === 20 && n.wait <= 0.5, solution: { time: 0.1, pause: 0, noise: 30, faint: 20 } }],
  };
})(globalThis);

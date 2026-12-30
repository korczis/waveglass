// Lab: a voice in single sideband with the dial beside the missing carrier. Every tone moves by the same
// number of hertz, so tones that belonged together no longer do.
(function (g) {
  const [LOW, HIGH] = [300, 2700]; // Hz: what a transmitter sends of a voice
  g.WaveglassLabs.offset = {
    title: 'Beside the carrier', height: 'h-80',
    label: 'The tones of a voice as they were spoken and as they are heard',
    caption: 'The upper sideband. A dial that stands too low lifts every tone, one too high lowers it. What falls below zero lies on the other side and is gone.',
    controls: [
      { type: 'range', name: 'pitch', label: 'The pitch of the voice', min: 80, max: 260, step: 5, value: 120, unit: ' Hz' },
      { type: 'range', name: 'off', label: 'The dial is too low by', min: -600, max: 600, step: 10, value: 200, unit: ' Hz' }],
    outputs: { octave: 'an octave is now, in semitones', lost: 'tones lost', beside: 'from the voice\'s own series' },
    run({ pitch, off }) {
      const [p, e] = [Number(pitch), Number(off)];
      const spoken = [];
      for (let f = p * Math.ceil(LOW / p); f <= HIGH; f += p) spoken.push(f);
      const heard = spoken.map((f) => f + e);
      const kept = heard.filter((f) => f > 0 && f <= 2800);
      // the tones of 500 and 1000 Hz, an octave as sung
      const semitones = 12 * Math.log2((1000 + e) / Math.max(500 + e, 1));
      const rest = ((e % p) + p) % p;
      const num = { octave: semitones, lost: spoken.length - kept.length, beside: Math.min(rest, p - rest) };
      return { num, spoken, heard, out: { octave: e <= -500 ? '—' : `${semitones.toFixed(1)} / 12`, lost: `${num.lost} / ${spoken.length}`, beside: `${num.beside} Hz` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 24, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', formatter: (tones) => tones.map((p) => `${p.seriesName}: ${p.value[0].toFixed(0)} Hz`).join('<br>') } /* the nearest tone: a thin mark is hard to hit */,
      xAxis: ui.axis({ min: -400, max: 3400, name: 'Hz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: 0, max: 3, show: false }),
      series: [[ui.say('spoken'), d.spoken, 2], [ui.say('heard'), d.heard, 1]].map(([name, tones, y], i) => ({ type: 'scatter', name, symbol: 'rect', symbolSize: [3, 60], itemStyle: { color: ui.color[i] },
        data: tones.map((f) => ({ value: [f, y], itemStyle: { opacity: i && (f <= 0 || f > 2800) ? 0.25 : 1 } })) })),
    }),
    tasks: [
      { ask: 'Tune until an octave is right to within half a semitone, but not exactly.', why: 'Twenty hertz are enough to hear that something is wrong with a song, and not enough to hurt a sentence. This is why music is not sent this way.',
        done: (n, s) => Number(s.off) !== 0 && Math.abs(n.octave - 12) <= 0.5, solution: { pitch: 120, off: 10 } },
      { ask: 'Find a wrong dial, at least 100 Hz off, with which the tones are again a series of the voice.', why: 'If the error is as large as the pitch, every tone falls on the place of its neighbour. The voice sounds clean and a little strange. The ear alone cannot tell that the dial is wrong.',
        done: (n, s) => Math.abs(Number(s.off)) >= 100 && n.beside === 0, solution: { pitch: 120, off: 120 } },
      { ask: 'Set the dial so far wrong that at least four tones of a voice of 100 Hz are lost at the bottom.', why: 'What falls below the carrier is on the other side, and the detector takes it for somebody else. A voice that is thin and dark at once has lost its lower part.',
        done: (n, s) => Number(s.pitch) === 100 && Number(s.off) < 0 && n.lost >= 4, solution: { pitch: 100, off: -600 } }],
  };
})(globalThis);

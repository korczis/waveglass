// Lab: a voice sent in the lower sideband, heard with a receiver for either side and a dial that may stand
// anywhere near it.
(function (g) {
  const VOWEL = [[500, 1], [1500, 0.5], [2500, 0.25]]; // Hz and strength: three tones that stand for a voice
  const WIDTH = 2800;
  g.WaveglassLabs.mirror = {
    title: 'The voice in the mirror', height: 'h-80',
    label: 'Three tones of a voice sent in the lower sideband, where the receiver puts them',
    caption: 'The sender\'s missing carrier is at 0. The dial and the side are yours. The receiver hears 2.8 kHz to its side of the dial.',
    controls: [
      { type: 'select', name: 'side', label: 'The receiver', value: 'usb', options: [['usb', 'USB'], ['lsb', 'LSB']] },
      { type: 'range', name: 'dial', label: 'The dial beside the carrier', min: -3500, max: 3500, step: 100, value: 0, unit: ' Hz' }],
    outputs: { low: 'the tone of 500 Hz is heard at', high: 'the tone of 2500 Hz is heard at', count: 'tones heard' },
    run({ side, dial }) {
      const [d, sign] = [Number(dial), side === 'usb' ? 1 : -1];
      const heard = VOWEL.map(([f, a]) => [sign * (-f - d), a]).map(([f, a]) => (f > 0 && f <= WIDTH ? [f, a] : null));
      const said = (h) => (h ? `${h[0]} Hz` : '—');
      const num = { tones: heard.map((h) => h && h[0]), count: heard.filter(Boolean).length };
      return { num, heard, out: { low: said(heard[0]), high: said(heard[2]), count: `${num.count} / 3` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 24, right: 40, top: 64, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', formatter: (tones) => tones.map((p) => `${p.seriesName}: ${p.value[0].toFixed(0)} Hz`).join('<br>') } /* the nearest tone: a thin mark is hard to hit */,
      xAxis: ui.axis({ min: 0, max: 3000, name: 'Hz' }), yAxis: ui.axis({ min: 0, max: 1.1, show: false }),
      series: [[ui.say('spoken'), VOWEL], [ui.say('heard'), d.heard]].map(([name, tones], i) => ({ type: 'bar', name, barWidth: 8, barGap: '10%', itemStyle: { color: ui.color[i] },
        data: tones.filter(Boolean) })),
    }),
    tasks: [
      { ask: 'Hear all three tones where they belong.', why: 'The right side and the right dial. In the lower sideband a higher tone lies at a lower frequency, and the receiver for it turns that back.',
        done: (n) => n.tones[0] === 500 && n.tones[2] === 2500, solution: { side: 'lsb', dial: 0 } },
      { ask: 'Stay with the receiver for the upper sideband and hear all three tones all the same.', why: 'With the dial 3 kHz lower the whole voice falls into its channel, upside down: the deep tone is high and the high one deep. It is as loud as it should be, and nobody understands a word.',
        done: (n, s) => s.side === 'usb' && n.count === 3, solution: { side: 'usb', dial: -3000 } },
      { ask: 'Take the right side and a dial with which just one tone is lost at the bottom.', why: 'With the dial 1 kHz too low the deep tone is on the wrong side and gone, and the others come 1 kHz too deep. This is the usual mistake on the way to the right place.',
        done: (n, s) => s.side === 'lsb' && n.count === 2 && n.tones[0] === null, solution: { side: 'lsb', dial: -1000 } }],
  };
})(globalThis);

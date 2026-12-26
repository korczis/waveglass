// Lab: where an amplifier belongs. The noise of stages in a row, by the formula of Friis.
(function (g) {
  const [RECEIVER, NEEDS, WIDTH] = [10, 12, 200e3]; // dB the receiver adds, dB a station has to stand over the noise, Hz of its channel
  const ratio = (d) => 10 ** (d / 10);
  /** The noise figure in dB of stages in a row, each [gain, noise figure] in dB. */
  const friis = (stages) => {
    let [total, before] = [1, 1];
    for (const [gain, figure] of stages) { total += (ratio(figure) - 1) / before; before *= ratio(gain); }
    return 10 * Math.log10(total);
  };
  const chain = { none: (cable) => [[-cable, cable], [0, RECEIVER]],
    receiver: (cable, amp) => [[-cable, cable], amp, [0, RECEIVER]], antenna: (cable, amp) => [amp, [-cable, cable], [0, RECEIVER]] };
  g.WaveglassLabs.cascade = {
    title: 'Put the amplifier where it helps', height: 'h-96', label: 'The noise a receiver adds against the loss of its cable, with no amplifier, with one at the receiver and with one at the antenna',
    caption: 'Computed in your browser for a receiver that adds 10 dB of its own noise, and a channel of 200 kHz that needs 12 dB over the noise.',
    controls: [
      { type: 'radio', name: 'where', label: 'An amplifier', options: [['none', 'no amplifier'], ['receiver', 'at the receiver'], ['antenna', 'at the antenna']], value: 'none' },
      { type: 'range', name: 'cable', label: 'The cable loses', min: 0, max: 12, step: 0.5, value: 6, unit: ' dB' },
      { type: 'range', name: 'gain', label: 'The amplifier gives', min: 0, max: 30, step: 1, value: 15, unit: ' dB' },
      { type: 'range', name: 'own', label: 'It adds noise of', min: 0.5, max: 8, step: 0.5, value: 2, unit: ' dB' }],
    outputs: { figure: 'noise added in all', weakest: 'weakest station heard', saved: 'better than without the amplifier' },
    run(s) {
      const [cable, amp] = [Number(s.cable), [Number(s.gain), Number(s.own)]];
      const at = (where, loss) => friis(chain[where](loss, amp));
      const figure = at(s.where, cable);
      const num = { figure, saved: at('none', cable) - figure, weakest: -174 + 10 * Math.log10(WIDTH) + figure + NEEDS, cable };
      return { num, lines: Object.keys(chain).map((where) => Array.from({ length: 49 }, (_, i) => [i / 4, at(where, i / 4)])),
        out: { figure: `${figure.toFixed(1)} dB`, weakest: `${num.weakest.toFixed(1)} dBm`, saved: `${(num.saved + 0).toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 64, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: 12, name: 'dB' }), yAxis: ui.axis({ min: 0, max: 24, name: 'dB' }),
      series: [ui.say('no amplifier'), ui.say('at the receiver'), ui.say('at the antenna')].map((name, i) => ({ type: 'line', name, showSymbol: false, data: d.lines[i],
        lineStyle: { width: Object.keys(chain)[i] === s.where ? 3 : 1.5, type: Object.keys(chain)[i] === s.where ? 'solid' : 'dashed', color: ui.color[i] }, itemStyle: { color: ui.color[i] },
        ...(Object.keys(chain)[i] === s.where && { markPoint: { symbol: 'circle', symbolSize: 12, silent: true, data: [{ coord: [d.num.cable, d.num.figure] }] } }) })),
    }),
    tasks: [
      { ask: 'With a cable that loses 6 dB or more, bring the noise added in all under 4 dB.', why: 'At the antenna the signal is amplified before the cable weakens it, so what the cable and the receiver add counts for little.',
        done: (n) => n.cable >= 6 && n.figure < 4, solution: { where: 'antenna', cable: 6, gain: 20, own: 2 } },
      { ask: 'Find an amplifier that makes reception worse.', why: 'One that gives little and adds much costs more than it brings. Gain alone is no use: the noise is amplified with the signal.',
        done: (n) => n.saved < -0.5, solution: { where: 'receiver', cable: 6, gain: 0, own: 5 } },
      { ask: 'Put a good amplifier at the wrong end: gain 10 dB or more, a cable of 6 dB or more, and still over 8 dB added.', why: 'What the cable has lost is lost before the amplifier. Its loss stands in the sum in full.',
        done: (n, s) => s.where === 'receiver' && Number(s.gain) >= 10 && n.cable >= 6 && n.figure > 8, solution: { where: 'receiver', cable: 8, gain: 15, own: 2 } }],
  };
})(globalThis);

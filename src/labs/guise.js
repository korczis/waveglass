// Lab: an unknown signal in the spectrum. The reader builds one of three keyings over it and sees what
// the picture tells apart, and what a coarse view hides.
(function (g) {
  const { WaveglassLabKit: kit } = g;
  const [RATE, TOTAL, SPAN] = [256e3, 1 << 15, 32]; // samples a second, samples looked at, half the picture in kHz
  const [LOW, SHARE] = [-40, 0.99]; // the levels compared, dB under the top; the share of the power that is the width
  const UNKNOWN = { kind: 'fsk', baud: 4, swing: 9 };
  /** The keyed signal: a bit a symbol, with edges a quarter of a symbol long, as a transmitter's filter leaves them. */
  function keyed({ kind, baud, swing }) {
    const [re, im, noise, long] = [new Float64Array(TOTAL), new Float64Array(TOTAL), kit.gauss(11), RATE / (baud * 1e3)];
    const bits = Array.from({ length: Math.ceil(TOTAL / long) + 1 }, () => (noise() > 0 ? 1 : -1));
    let turned = 0;
    for (let i = 0; i < TOTAL; i++) {
      const at = Math.floor(i / long);
      const edge = (i / long - at) / 0.25;
      const was = at ? bits[at - 1] : bits[0];
      const v = edge < 1 ? was + ((bits[at] - was) * (1 - Math.cos(Math.PI * edge))) / 2 : bits[at];
      if (kind === 'fsk') turned += (2 * Math.PI * swing * 1e3 * v) / RATE;
      const strength = kind === 'fsk' ? 1 : kind === 'ook' ? (1 + v) / 2 : v;
      re[i] = strength * Math.cos(turned); im[i] = strength * Math.sin(turned);
    }
    return [re, im];
  }
  /** Its averaged spectrum in blocks of `n`: [kHz, power], and the width in kHz that holds 99 % of the power. */
  function seen([re, im], n) {
    const power = new Float64Array(n);
    for (let from = 0; from < TOTAL; from += n) kit.spectrum(re.subarray(from, from + n), im.subarray(from, from + n)).forEach((p, k) => { power[k] += p; });
    const line = kit.ordered(power, RATE / 1e3);
    const all = power.reduce((a, b) => a + b, 0);
    const edge = (bins) => { let sum = 0; return Math.abs(bins.find(([, p]) => { sum += p; return sum >= (all * (1 - SHARE)) / 2; })[0]); };
    const top = Math.max(...power);
    return { wide: edge(line) + edge([...line].reverse()), line: line.filter(([f]) => Math.abs(f) <= SPAN).map(([f, p]) => [f, Math.max(LOW, kit.db(p / top))]) };
  }
  const unknown = keyed(UNKNOWN);
  const shown = new Map(); // its spectrum in each size of block, made when first asked for
  g.WaveglassLabs.guise = {
    title: 'Which signal is it?', height: 'h-80', label: 'The spectrum of an unknown signal and of the one you build over it',
    caption: 'An eighth of a second of each, computed in your browser. Both are drawn so that their highest point is at 0 dB. The width is that which holds 99 % of the power.',
    controls: [
      { type: 'select', name: 'kind', label: 'What the bits change', value: 'ook', options: [['ook', 'on and off'], ['psk', 'the phase'], ['fsk', 'the frequency']] },
      { type: 'range', name: 'baud', label: 'Speed of the bits', min: 1, max: 15, step: 1, value: 2, unit: ' kbit/s' },
      { type: 'range', name: 'swing', label: 'The frequency moves by', min: 1, max: 20, step: 1, value: 3, unit: ' kHz' },
      { type: 'select', name: 'size', label: 'A bin is wide', value: '512', options: [['2048', '125 Hz'], ['512', '500 Hz'], ['128', '2 kHz'], ['16', '16 kHz']] }],
    outputs: { off: 'the two pictures differ by', wide: 'yours is wide', theirs: 'the unknown is wide' },
    run(s) {
      const n = Number(s.size);
      if (!shown.has(n)) shown.set(n, seen(unknown, n));
      const [own, other] = [seen(keyed({ kind: s.kind, baud: Number(s.baud), swing: Number(s.swing) }), n), shown.get(n)];
      const num = { off: Math.sqrt(own.line.reduce((sum, [, v], i) => sum + (v - other.line[i][1]) ** 2, 0) / own.line.length), wide: own.wide, theirs: other.wide };
      return { num, own: own.line, other: other.line, out: { off: `${num.off.toFixed(1)} dB`, wide: `${num.wide.toFixed(1)} kHz`, theirs: `${num.theirs.toFixed(1)} kHz` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: -SPAN, max: SPAN, name: 'kHz', axisLine: { onZero: false } }), yAxis: ui.axis({ min: LOW, max: 0, name: 'dB', axisLine: { onZero: false } }),
      series: [[ui.say('the unknown'), d.other, 2], [ui.say('yours'), d.own, 0]].map(([name, data, c]) => ({ type: 'line', name, showSymbol: false, data, lineStyle: { width: 1.5, color: ui.color[c] }, itemStyle: { color: ui.color[c] } })),
    }),
    tasks: [
      { ask: 'Find out what the unknown is: bring the two pictures within 2 dB of each other, with bins of 500 Hz or narrower.', why: 'Two humps with a hollow between them are a frequency that jumps between two places. Their distance is twice the swing, and the width of each comes from the speed of the bits.',
        done: (n, s) => Number(s.size) >= 512 && n.off < 2, solution: { kind: 'fsk', baud: 4, swing: 9, size: '512' } },
      { ask: 'With bins of 500 Hz, change only the phase and make your signal as wide as the unknown, within 5 %.', why: 'The same width, and yet nothing about them is alike. The width says how much room a signal takes. What it is, the shape says.',
        done: (n, s) => s.kind === 'psk' && s.size === '512' && Math.abs(n.wide / n.theirs - 1) < 0.05, solution: { kind: 'psk', baud: 5, swing: 3, size: '512' } },
      { ask: 'Now let the picture lie: with a signal that only changes its phase, come within 3.5 dB of the unknown.', why: 'If a bin is wider than the signal, the picture shows the bin. All signals look alike in it, and only their strength and their place are left.',
        done: (n, s) => s.kind === 'psk' && n.off < 3.5, solution: { kind: 'psk', baud: 5, swing: 3, size: '16' } }],
  };
})(globalThis);

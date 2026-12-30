// Lab: a message of an aircraft as a radio samples it, and two ways to read its bits: by comparing the halves of each
// microsecond, and with the trellis of the receiver (algoglyph dsp/mode_s.rs), which knows that a sample may hold a
// part of two pulses. The start is taken as known, which a receiver has to find first.
(function (g) {
  const { gauss } = g.WaveglassLabKit;
  const [PULSES, LEAD, BITS, FRAMES] = [[0, 2, 7, 9], 16, 112, 6]; // half microseconds of the preamble, bits, frames a run
  const hex = '8df00001234c9371c31820eb04f8';
  const bits = [...hex].flatMap((h) => [3, 2, 1, 0].map((i) => (parseInt(h, 16) >> i) & 1));
  const chips = [...Array.from({ length: LEAD }, (_, i) => (PULSES.includes(i) ? 1 : 0)), ...bits.flatMap((b) => (b ? [1, 0] : [0, 1])), 0, 0];
  /** How much of sample i, the mean over `len` samples, lies in a chip. */
  const share = (i, len, a, b) => Math.max(0, Math.min(i + 1, b) - Math.max(i + 1 - len, a)) / len;
  function read(x, edge, len, chip) {
    // costs[k][p][b]: bit k is b after a bit p; a zero ends in a pulse, a one begins with it
    const costs = Array.from({ length: BITS }, () => [[0, 0], [0, 0]]); const halves = new Float64Array(BITS);
    for (let i = Math.floor(edge(LEAD)); i < x.length; i++) {
      const k = Math.min(BITS - 1, Math.max(0, Math.floor((i + 1 - 1e-9 - edge(LEAD)) / (2 * chip))));
      const c = LEAD + 2 * k; const [before, one, two] = [c - 1, c, c + 1].map((j) => share(i, len, edge(j), edge(j + 1)));
      for (const p of [0, 1]) for (const b of [0, 1]) costs[k][p][b] += (x[i] - (p ? 0 : before) - (b ? one : two)) ** 2;
      halves[k] += x[i] * (one - two);
    }
    let way = [Infinity, 0]; const from = [];
    for (const c of costs) { const next = [0, 1].map((b) => (way[0] + c[0][b] < way[1] + c[1][b] ? [way[0] + c[0][b], 0] : [way[1] + c[1][b], 1])); from.push(next.map((n) => n[1])); way = next.map((n) => n[0]); }
    const best = new Array(BITS); let b = way[1] < way[0] ? 1 : 0;
    for (let k = BITS - 1; k >= 0; k--) { best[k] = b; b = from[k][b]; }
    return { halves: Array.from(halves, (v) => (v > 0 ? 1 : 0)), best };
  }
  g.WaveglassLabs.modeswave = {
    title: 'Half by half, or all together', height: 'h-80',
    label: 'The first 24 microseconds of a message: the pulses as they were sent, and the samples the radio takes of them',
    caption: 'An invented aircraft. Four pulses open the message, then each microsecond is a bit: the pulse in its first half is a one, in its second a zero. The errors are counted over six messages.',
    controls: [
      { type: 'select', name: 'rate', label: 'Samples a second', value: '2', options: [['2', '2 MS/s'], ['2.4', '2.4 MS/s'], ['8', '8 MS/s']] },
      { type: 'range', name: 'late', label: 'Samples the message comes late by', min: 0, max: 0.9, step: 0.1, value: 0.5, unit: '' },
      { type: 'range', name: 'over', label: 'The pulses over the noise in 2 MHz', min: 4, max: 24, step: 1, value: 14, unit: ' dB' }],
    outputs: { halves: 'wrong bits, comparing halves', best: 'wrong bits, with the trellis', whole: 'whole messages of six' },
    run({ rate, late, over }) {
      const [fs, d] = [Number(rate), Number(late)];
      const chip = fs / 2; const len = Math.max(1, Math.floor(chip / 2)); // the receiver averages over a quarter of a microsecond
      const edge = (c) => d + chip * c;
      const n = Math.ceil(edge(chips.length));
      const loud = Math.sqrt((10 ** (-Number(over) / 10) * (fs / 2)) / 2);
      const noise = gauss(5);
      // a sample is the mean of the wave since the one before; then `len` of them are averaged, before the height is taken
      const mean = (x, i) => { let s = 0; for (let k = 0; k < len; k++) s += i - k >= 0 ? x[i - k] : 0; return s / len; };
      const clean = Array.from({ length: n }, (_, i) => chips.reduce((s, v, c) => (v ? s + share(i, 1, edge(c), edge(c + 1)) : s), 0));
      const num = { halves: 0, best: 0, whole: 0 }; let first;
      for (let f = 0; f < FRAMES; f++) {
        const [re, im] = [clean.map((v) => v + loud * noise()), clean.map(() => loud * noise())];
        const x = re.map((_, i) => Math.hypot(mean(re, i), mean(im, i)));
        first = first || x;
        const got = read(x, edge, len, chip);
        const off = (a) => a.filter((b, i) => b !== bits[i]).length;
        num.halves += off(got.halves); num.best += off(got.best); if (!off(got.best)) num.whole++;
      }
      const wave = []; for (let c = 0; c < 48; c++) wave.push([c / 2, chips[c]], [(c + 1) / 2, chips[c]]);
      const seen = first.map((v, i) => [(i + 1 - len / 2 - d) / fs, Math.min(v, 1.8)]).filter(([t]) => t >= 0 && t <= 24);
      return { num, wave, seen, out: { halves: `${num.halves} / ${BITS * FRAMES}`, best: `${num.best} / ${BITS * FRAMES}`, whole: String(num.whole) } };
    },
    option: (d, s, ui) => ({
      grid: { left: 36, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) },
      xAxis: ui.axis({ min: 0, max: 24, interval: 4, name: 'µs' }), yAxis: ui.axis({ min: 0, max: 1.8, name: '' }),
      series: [
        { type: 'line', name: ui.say('sent'), showSymbol: false, data: d.wave, lineStyle: { width: 0.5, color: ui.color[1] }, itemStyle: { color: ui.color[1] }, areaStyle: { opacity: 0.25 },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: 8 }] } },
        { type: 'line', name: ui.say('sampled'), symbolSize: 6, data: d.seen, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'At 2 MS/s, move the message until comparing halves makes no error at all, with 14 dB or more.', why: 'If each sample falls on one half, every bit is plain to see. Aircraft do not wait for your clock, though, so most messages come at a place between.',
        done: (n, s) => s.rate === '2' && Number(s.over) >= 14 && n.halves === 0, solution: { rate: '2', late: 0, over: 20 } },
      { ask: 'With the message late by half a sample at 2 MS/s, have the trellis read all six messages.', why: 'Each sample then holds half of one pulse and half of the next. The trellis asks which row of bits explains all samples together. It needs more strength for that, not another radio.',
        done: (n, s) => s.rate === '2' && Number(s.late) === 0.5 && n.whole === 6, solution: { rate: '2', late: 0.5, over: 24 } },
      { ask: 'Read all six messages with a signal of 13 dB or less.', why: 'With four samples for each half the place no longer matters, and more of the noise is averaged away. This is why the view of the band asks for 8 MS/s.',
        done: (n, s) => Number(s.over) <= 13 && n.whole === 6, solution: { rate: '8', late: 0.5, over: 13 } }],
  };
})(globalThis);

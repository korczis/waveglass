// Lab: a word of the HT12E as it stands on the air, and what comes of it when the reader takes its runs in pairs from
// the right place or from one run too early (protocols/ht12e.rhai: first is the gap; native/rhai/protocol.rs).
(function (g) {
  const [ZERO, ONE, PILOT] = [[1, 2], [2, 1], 36];
  const NEAR = 0.3;
  const symbol = ([a, b]) => { const is = (s) => Math.abs(a - s[0]) <= NEAR * s[0] && Math.abs(b - s[1]) <= NEAR * s[1]; return is(ZERO) ? '0' : is(ONE) ? '1' : '–'; };
  g.WaveglassLabs.htword = {
    title: 'Set the switches and read the word', height: 'h-64',
    label: 'One word of the chip on the air: the end of the pilot, the start pulse and twelve bits, in units of its clock',
    caption: 'High is a pulse, low is a gap. The marks stand where a bit ends. Computed in your browser.',
    controls: [
      { type: 'range', name: 'address', label: 'The switches as a number', min: 0, max: 255, step: 1, value: 163, unit: '' },
      { type: 'range', name: 'buttons', label: 'The buttons as a number', min: 0, max: 15, step: 1, value: 14, unit: '' },
      { type: 'select', name: 'first', label: 'The reader takes', value: 'gap', options: [['gap', 'the gap, then its pulse'], ['pulse', 'the pulse, then its gap']] }],
    outputs: { sent: 'bits sent', read: 'bits read', on: 'time with the carrier on', says: 'what waveglass says' },
    run({ address, buttons, first }) {
      const word = (Number(address) << 4) | Number(buttons);
      const bits = Array.from({ length: 12 }, (_, i) => (word >> (11 - i)) & 1);
      const runs = [1, ...bits.flatMap((b) => (b ? ONE : ZERO))]; // the start pulse, then gap and pulse for each bit
      const pairs = []; for (let i = first === 'gap' ? 1 : 0; i + 1 < runs.length; i += 2) pairs.push([runs[i], runs[i + 1]]);
      const read = pairs.map(symbol).join('');
      // the ends of its pulses and gaps as a line that jumps
      const wave = [[-4, 0], [0, 0]]; const ends = [1]; let at = 0;
      runs.forEach((long, i) => { const high = i % 2 === 0 ? 1 : 0; wave.push([at, high], [at + long, high]); at += long; if (i && i % 2 === 0) ends.push(at); });
      wave.push([at, 0], [at + 4, 0]);
      const on = runs.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) / (PILOT + at);
      const whole = /^[01]{12}$/.test(read) && new Set(read).size > 1;
      const hex = parseInt(read, 2).toString(16).padStart(3, '0');
      return { num: { on: 100 * on, whole, right: whole && read === bits.join(''), unread: read.replace(/[01]/g, '').length }, wave, ends,
        out: { sent: bits.join(''), read, on: `${(100 * on).toFixed(0)} %`, says: whole ? hex : '–' } };
    },
    option: (d, s, ui) => ({
      grid: { left: 24, right: 28, top: 20, bottom: 40 }, tooltip: { trigger: 'axis', formatter: ([p]) => `${p.data[0]}: ${p.data[1]}` },
      xAxis: ui.axis({ min: -4, max: 42, interval: 6, name: '', axisLine: { onZero: false } }), yAxis: ui.axis({ min: 0, max: 1.2, interval: 1, name: '', axisLabel: { show: false } }),
      series: [{ type: 'line', name: ui.say('the carrier'), showSymbol: false, data: d.wave, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.2 },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted, type: 'dotted' }, data: d.ends.map((x) => ({ xAxis: x })) } }],
    }),
    tasks: [
      { ask: 'Read the word from the wrong side and see at least three pairs that are no bit.', why: 'A pair then holds the end of one bit and the beginning of the next. Where two neighbours are different, both parts are equally long, and that is no bit at all.',
        done: (n, s) => s.first === 'pulse' && n.unread >= 3, solution: { address: 163, buttons: 14, first: 'pulse' } },
      { ask: 'Find a word that arrives without a fault and that waveglass still refuses, read from the right side.', why: 'If all twelve bits are equal it could be a real remote with all switches one way, or a sender that hangs, or a disturbance with an even beat. waveglass says nothing then.',
        done: (n, s) => s.first === 'gap' && !n.whole, solution: { address: 255, buttons: 15, first: 'gap' } },
      { ask: 'Find the word that keeps the carrier on the longest.', why: 'A zero is one unit of gap and two of pulse, a one the other way round. The battery and the rules for the band both care how long a sender is on.',
        done: (n) => n.on > 34, solution: { address: 0, buttons: 0, first: 'gap' } }],
  };
})(globalThis);

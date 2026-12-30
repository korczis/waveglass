// Lab: a block of RDS, its check word and what errors do to it. The block is the library's: 16 bits of data,
// 10 bits of check, the generator x^10 + x^8 + x^7 + x^5 + x^4 + x^3 + 1, and bursts of one or two bits mended.
(function (g) {
  const [POLY, LONG, OFFSET] = [0x5b9, 26, 0x0fc];
  const rest = (word) => { let r = word; for (let i = LONG - 1; i >= 10; i--) if (r & (1 << i)) r ^= POLY << (i - 10); return r; };
  const seal = (data) => { const w = data << 10; return w | (rest(w) ^ OFFSET); };
  const cure = new Map();
  for (const p of [1, 3]) for (let at = 0; at + (p === 3 ? 1 : 0) < LONG; at++) cure.set(rest(p << at), p << at);
  const read = (word) => { const s = rest(word) ^ OFFSET; if (!s) return ['whole', word]; const e = cure.get(s); return e ? ['mended', word ^ e] : ['lost', word]; };
  g.WaveglassLabs.block = {
    title: 'Break a block', height: 'h-64',
    label: 'The 26 bits of a block as they were sent, with the ones the air has turned over',
    caption: 'The block carries the two letters "OK". Left the 16 bits of the text, right the 10 bits that guard it. Up is one, down is zero. Computed in your browser.',
    controls: [
      { type: 'select', name: 'hits', label: 'The air hits', value: '0', options: [['0', 'nothing'], ['1', 'once'], ['2', 'twice']] },
      { type: 'range', name: 'at', label: 'The first hit at bit', min: 1, max: 25, step: 1, value: 5, unit: '' },
      { type: 'range', name: 'and', label: 'The second hit at bit', min: 1, max: 25, step: 1, value: 16, unit: '' },
      { type: 'select', name: 'mend', label: 'The receiver', value: 'yes', options: [['yes', 'mends what it can'], ['no', 'only throws away']] }],
    outputs: { rest: 'the remainder, zero if nothing is wrong', left: 'wrong bits after mending', text: 'the text that is read' },
    run({ hits, at, and, mend }) {
      const sent = seal((79 << 8) | 75);
      let air = 0;
      // a bit is sent as a change from the one before, so one hit turns over two neighbours
      for (const b of [at, and].slice(0, Number(hits))) air ^= 3 << (LONG - 1 - Number(b));
      const got = sent ^ air;
      let [state, word] = read(got);
      if (mend === 'no' && state === 'mended') [state, word] = ['lost', got];
      const show = (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '?');
      const right = word >> 10 === sent >> 10;
      const text = state === 'lost' ? '–' : show((word >> 18) & 255) + show((word >> 10) & 255);
      const bit = (w, i) => (w >> (LONG - 1 - i)) & 1;
      return { num: { state, right, false: state !== 'lost' && !right }, state, bits: Array.from({ length: LONG }, (_, i) => [i + 1, bit(got, i) ? 1 : -1]), hurt: Array.from({ length: LONG }, (_, i) => bit(air, i)),
        out: { rest: (rest(got) ^ OFFSET).toString(2).padStart(10, '0'), left: String((word ^ sent).toString(2).replaceAll('0', '').length), text } };
    },
    option: (d, s, ui) => ({
      grid: { left: 24, right: 24, top: 40, bottom: 20 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: ([p]) => `${p.data[0]}: ${p.data[1] > 0 ? 1 : 0}` },
      xAxis: ui.axis({ min: 0, max: 27, interval: 1, name: '', axisLine: { onZero: true }, axisLabel: { show: false } }), yAxis: ui.axis({ min: -1.2, max: 1.2, name: '', axisLabel: { show: false } }),
      series: [{ type: 'bar', name: { whole: ui.say('the block is whole'), mended: ui.say('the block was mended'), lost: ui.say('the block is thrown away') }[d.state], barWidth: '70%', data: d.bits, itemStyle: { color: (p) => (d.hurt[p.dataIndex] ? ui.color[1] : ui.color[0]) },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [{ xAxis: 16.5 }] } }],
    }),
    tasks: [
      { ask: 'Let the air hit once and see the text come out right.', why: 'One hit turns over two bits side by side, because each bit is sent as a change from the one before. This is just the error the receiver mends.',
        done: (n) => n.state === 'mended' && n.right, solution: { hits: '1', at: 5, and: 16, mend: 'yes' } },
      { ask: 'Break the block so that it is thrown away.', why: 'Two hits leave a remainder that belongs to no single one. The receiver knows that something is wrong, and no text is better than a wrong one.',
        done: (n) => n.state === 'lost', solution: { hits: '2', at: 5, and: 16, mend: 'yes' } },
      { ask: 'Find a block that is mended and still wrong.', why: 'Some pairs of hits leave the same remainder as one hit somewhere else. The receiver then mends the wrong place and is sure of it. About one pair in nine does this.',
        done: (n) => n.state === 'mended' && n.false, solution: { hits: '2', at: 1, and: 10, mend: 'yes' } }],
  };
})(globalThis);

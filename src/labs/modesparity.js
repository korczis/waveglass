// Lab: the 24 bits of parity of a message, and what a receiver may mend with them (algoglyph dsp/squitter.rs: the
// generator 0x1FFF409, damaged_bit). waveglass mends one bit; the lab can also mend two, to show what that would cost.
(function (g) {
  const [LONG, GENERATOR] = [112, 0x1fff409];
  const hex = '8df00001234c9371c31820eb04f8';
  const sent = [...hex].flatMap((h) => [3, 2, 1, 0].map((i) => (parseInt(h, 16) >> i) & 1));
  const next = (r) => { const v = r << 1; return v & 0x1000000 ? v ^ GENERATOR : v; };
  // the remainder each bit leaves when it alone is wrong: the last leaves 1, each before it the next power of x
  const left = new Array(LONG); left[LONG - 1] = 1; for (let i = LONG - 2; i >= 0; i--) left[i] = next(left[i + 1]);
  const cures = [new Map([[0, []]]), new Map()];
  left.forEach((r, i) => cures[0].set(r, [i])); for (let a = 0; a < LONG; a++) for (let b = a + 1; b < LONG; b++) cures[1].set(left[a] ^ left[b], [a, b]);
  const rest = (b) => b.reduce((r, x, i) => (x ? r ^ left[i] : r), 0);
  const PATTERNS = [1, 1 + LONG, 1 + LONG + (LONG * (LONG - 1)) / 2];
  g.WaveglassLabs.modesparity = {
    title: 'Mend a message, or drop it', height: 'h-64',
    label: 'The 112 bits of a message with those the air has turned over, and those the receiver turned back',
    caption: 'Up is one, down is zero. The lines part the kind of message, the address of the aircraft, what it says and the parity. Computed in your browser.',
    controls: [
      { type: 'range', name: 'hits', label: 'Wrong bits', min: 0, max: 6, step: 1, value: 0, unit: '' },
      { type: 'range', name: 'at', label: 'The first at', min: 1, max: 60, step: 1, value: 34, unit: '' },
      { type: 'range', name: 'apart', label: 'From one to the next', min: 1, max: 10, step: 1, value: 7, unit: '' },
      { type: 'select', name: 'mend', label: 'The receiver mends', value: '1', options: [['0', 'no bit'], ['1', 'one bit'], ['2', 'up to two bits']] }],
    outputs: { rest: 'the remainder, zero if nothing is wrong', left: 'wrong bits after mending', chance: 'of pure noise it would believe' },
    run({ hits, at, apart, mend }) {
      const [n, a, d, m] = [hits, at, apart, mend].map(Number);
      const hurt = new Set(Array.from({ length: n }, (_, i) => a - 1 + i * d));
      const got = sent.map((b, i) => (hurt.has(i) ? 1 - b : b));
      const r = rest(got);
      const cure = r === 0 ? [] : (m >= 1 && cures[0].get(r)) || (m >= 2 && cures[1].get(r)) || null;
      const now = [...got]; for (const i of cure || []) now[i] = 1 - now[i];
      const wrong = now.filter((b, i) => b !== sent[i]).length;
      const state = r === 0 ? 'whole' : cure ? 'mended' : 'lost';
      return { num: { state, wrong, believed: state !== 'lost', patterns: PATTERNS[m] }, state, bits: got.map((b, i) => [i + 1, b ? 1 : -1]), hurt: got.map((_, i) => (hurt.has(i) ? 1 : 0)), turned: got.map((_, i) => ((cure || []).includes(i) ? 1 : 0)),
        out: { rest: r.toString(16).padStart(6, '0'), left: state === 'lost' ? '–' : String(wrong), chance: `1 : ${Math.round(2 ** 24 / PATTERNS[m]).toLocaleString('en-US').replaceAll(',', ' ')}` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 16, right: 16, top: 40, bottom: 20 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: ([p]) => `${p.data[0]}: ${p.data[1] > 0 ? 1 : 0}` },
      xAxis: ui.axis({ min: 0, max: 113, interval: 1, name: '', axisLine: { onZero: true }, axisLabel: { show: false }, splitLine: { show: false } }), yAxis: ui.axis({ min: -1.2, max: 1.2, name: '', axisLabel: { show: false } }),
      series: [{ type: 'bar', name: { whole: ui.say('the message is whole'), mended: ui.say('the message was mended'), lost: ui.say('the message is thrown away') }[d.state], barWidth: '70%', data: d.bits,
        itemStyle: { color: (p) => (d.turned[p.dataIndex] ? ui.color[2] : d.hurt[p.dataIndex] ? ui.color[1] : ui.color[0]) },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.ink, type: 'dashed' }, data: [8.5, 32.5, 88.5].map((x) => ({ xAxis: x })) } }],
    }),
    tasks: [
      { ask: 'Let one bit go wrong and see the message come out whole.', why: 'Each of the 112 bits leaves a remainder of its own, so the remainder says which one it was.',
        done: (n, s) => Number(s.hits) === 1 && n.state === 'mended' && n.wrong === 0, solution: { hits: 1, at: 34, apart: 7, mend: '1' } },
      { ask: 'With a receiver that mends one bit, find a message that is thrown away.', why: 'Two wrong bits never look like one. The receiver knows that something is wrong and not what, and the aircraft will speak again in half a second.',
        done: (n, s) => s.mend === '1' && n.state === 'lost', solution: { hits: 2, at: 34, apart: 7, mend: '1' } },
      { ask: 'Let the receiver mend two wrong bits.', why: 'The parity can do that too. But now 6329 remainders are taken for something known, and of pure noise 56 times as much becomes an aircraft that is not there.',
        done: (n, s) => Number(s.hits) === 2 && n.state === 'mended' && n.wrong === 0, solution: { hits: 2, at: 34, apart: 7, mend: '2' } }],
  };
})(globalThis);

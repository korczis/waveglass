// Lab: longer or more. A carrier weaker than the noise, and what a longer block and more blocks do for it.
(function (g) {
  const { WaveglassLabKit: kit } = g;
  const [CARRIER_DB, RATE, PLACE] = [-20, 8e6, 0.125];
  g.WaveglassLabs.patience = {
    title: 'Dig a carrier out of the noise', height: 'h-96', label: 'The spectrum of noise with a carrier hidden in it',
    caption: 'A carrier 20 dB weaker than all the noise together, at 8 MS/s. The noise is drawn from a fixed seed, so the same settings always give the same picture. 0 dB is the mean of the noise.',
    controls: [
      { type: 'select', name: 'size', label: 'Samples in a block', value: '64', options: [['64', '64'], ['256', '256'], ['1024', '1024'], ['4096', '4096']] },
      { type: 'select', name: 'blocks', label: 'Blocks averaged', value: '1', options: [['1', '1'], ['4', '4'], ['16', '16'], ['64', '64']] }],
    outputs: { over: 'the carrier over the mean of the noise', clear: 'the carrier over the highest noise', took: 'of signal used' },
    run(s) {
      const [n, blocks] = [Number(s.size), Number(s.blocks)];
      const [noise, amp, power] = [kit.gauss(7), 10 ** (CARRIER_DB / 20), new Float64Array(n)];
      for (let b = 0; b < blocks; b++) {
        const [re, im] = [new Float64Array(n), new Float64Array(n)];
        for (let i = 0; i < n; i++) {
          const t = 2 * Math.PI * PLACE * i;
          re[i] = amp * Math.cos(t) + noise() * Math.SQRT1_2; im[i] = amp * Math.sin(t) + noise() * Math.SQRT1_2;
        }
        kit.spectrum(re, im).forEach((p, k) => { power[k] += p / blocks; });
      }
      const at = n * PLACE;
      const others = Array.from(power).filter((_, k) => Math.abs(k - at) > 4);
      const mean = others.reduce((a, p) => a + p, 0) / others.length;
      const dbs = (p) => kit.db(p / mean);
      const num = { n, blocks, samples: n * blocks, over: dbs(power[at]), clear: dbs(power[at]) - dbs(Math.max(...others)) };
      return { num, line: kit.ordered(power, RATE / 1e6, dbs), out: { over: `${num.over.toFixed(1)} dB`, clear: `${num.clear.toFixed(1)} dB`, took: `${((num.samples / RATE) * 1e3).toFixed(2)} ms` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 48, right: 40, top: 40, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      xAxis: ui.axis({ min: -4, max: 4, name: 'MHz', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }), yAxis: ui.axis({ min: -20, max: 20, name: 'dB', axisLine: { onZero: false, lineStyle: { color: ui.muted } } }),
      series: [{ type: 'line', name: ui.say('spectrum'), data: d.line, showSymbol: false, lineStyle: { width: 1, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { symbol: 'none', silent: true, data: [{ xAxis: PLACE * (RATE / 1e6) }], lineStyle: { color: ui.color[2], type: 'dashed' }, label: { formatter: ui.say('the carrier'), color: ui.ink } } }],
    }),
    tasks: [
      { ask: 'With blocks of 256 samples, lift the carrier over the highest noise.', why: 'Averaging does not raise the carrier. It calms the noise, until its highest peak is lower than the carrier.',
        done: (n) => n.n === 256 && n.clear > 0, solution: { size: '256', blocks: '64' } },
      { ask: 'With at most 16384 samples in all, have the carrier 3 dB over the highest noise.', why: 'A longer block raises the carrier, more blocks calm the noise. With a given time it takes some of both.',
        done: (n) => n.samples <= 16384 && n.clear >= 3, solution: { size: '1024', blocks: '16' } }],
  };
})(globalThis);

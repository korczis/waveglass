// Lab: one long filter or several short ones. What it costs to come from 8 MS/s down to 400 kS/s.
(function (g) {
  const [RATE, PASS, STOP] = [8000, 110, 170]; // kS/s, and kHz: what a broadcast station needs and where its channel filter stops
  /** How long a filter with Kaiser's window has to be: odd, for `atten` dB over `width` of its sample rate. */
  const length = (atten, width) => (Math.ceil((atten - 7.95) / (14.36 * width)) + 1) | 1;
  /** The stages of `factors`, in order: their rates, filters and millions of multiplications a second. */
  function plan(factors, atten) {
    let rate = RATE;
    return factors.map((down) => {
      const out = rate / down;
      const stop = Math.min(out - STOP, rate / 2);
      const taps = length(atten, (stop - PASS) / rate);
      const stage = { down, rate, out, stop, taps, work: (2 * taps * out) / 1000 };
      rate = out;
      return stage;
    });
  }
  const total = (stages) => stages.reduce((sum, x) => sum + x.work, 0);
  const ORDERS = ['20', '10-2', '5-4', '5-2-2', '2-5-2', '2-2-5', '2-10'];
  g.WaveglassLabs.stages = {
    title: 'One long filter, or several short ones', height: 'h-80', plan, label: 'The multiplications a second each stage of the decimation takes',
    caption: 'From 8 MS/s to 400 kS/s for a broadcast station, by the equations of the article. Every order lets through and holds back the same.',
    controls: [
      { type: 'select', name: 'order', label: 'Factors, in this order', value: '20', options: ORDERS.map((o) => [o, o.replaceAll('-', ' × ')]) },
      { type: 'range', name: 'atten', label: 'What folds is weakened by', min: 40, max: 110, step: 5, value: 90, unit: ' dB' }],
    outputs: { work: 'multiplications a second', taps: 'coefficients of the filters', against: 'against a single stage' },
    run(s) {
      const stages = plan(s.order.split('-').map(Number), Number(s.atten));
      const work = total(stages);
      const num = { order: s.order, atten: Number(s.atten), work, share: work / total(plan([20], Number(s.atten))), stages: stages.length };
      return { num, stages, out: { work: `${work.toFixed(0)} M`, taps: stages.map((x) => x.taps).join(' + '), against: `${(num.share * 100).toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 24, top: 36, bottom: 44 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${v.toFixed(0)} M` },
      xAxis: { ...ui.axis({ name: 'kS/s', data: [...d.stages.map((x) => `${x.rate} → ${x.out}`), ui.say('together')] }), type: 'category' }, yAxis: ui.axis({ min: 0, max: 450, name: 'M' }),
      series: [{ type: 'bar', barMaxWidth: 90, data: [...d.stages.map((x) => x.work), d.num.work].map((v, i) => [i, v]), itemStyle: { color: (p) => ui.color[p.dataIndex === d.stages.length ? 1 : 0] }, label: { show: true, position: 'top', color: ui.ink, formatter: (p) => p.value[1].toFixed(0) } }],
    }),
    tasks: [
      { ask: 'At 90 dB, get by with less than two thirds of the work of a single stage.', why: 'While the rate is high there is much room between the channel and what folds on it, so a short filter does. The steep one comes last, where samples are few.',
        done: (n) => n.atten === 90 && n.share < 2 / 3, solution: { order: '5-2-2', atten: 90 } },
      { ask: 'With three stages, find the order that costs the most.', why: 'The filter of the first stage meets every sample. If it only halves the rate, the next one still has a great deal to do.',
        done: (n) => n.stages === 3 && n.order === '2-2-5', solution: { order: '2-2-5', atten: 90 } },
      { ask: 'At 90 dB, beat the order waveglass uses, 5 × 2 × 2.', why: 'Ten and two is cheaper by a few per cent. The program does not look for the best order. It takes the prime factors from the largest down, which is simple and close enough at every rate.',
        done: (n) => n.atten === 90 && n.work < 180, solution: { order: '10-2', atten: 90 } }],
  };
})(globalThis);

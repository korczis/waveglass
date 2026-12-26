// Lab: a block of samples has as long to be worked through as it took to arrive. The wait follows Lindley's recursion.
(function (g) {
  const SPECTRA = 8; // spectra in one read of the radio: native/radio/engine.rs
  const EACH = 0.05; // ms a block costs whatever its length
  const SECONDS = 10;
  g.WaveglassLabs.budget = {
    title: 'Keep up with the radio', height: 'h-96', label: 'How far the receiver is behind the radio over ten seconds, and the samples the device can hold meanwhile',
    caption: 'A model computed in your browser. Once a second the computer does something else for the length of the pause.',
    controls: [
      { type: 'radio', name: 'rate', label: 'Sample rate, MS/s', options: [['2', '2'], ['4', '4'], ['8', '8'], ['16', '16'], ['20', '20']], value: '8' },
      { type: 'radio', name: 'fft', label: 'Samples in a spectrum', options: [['2048', '2048'], ['4096', '4096'], ['8192', '8192'], ['16384', '16384']], value: '4096' },
      { type: 'range', name: 'cost', label: 'Work per sample', min: 10, max: 150, step: 5, value: 60, unit: ' ns' },
      { type: 'range', name: 'pause', label: 'Pause of the computer', min: 0, max: 150, step: 10, value: 20, unit: ' ms' },
      { type: 'range', name: 'hold', label: 'The device can hold', min: 10, max: 200, step: 10, value: 50, unit: ' ms' }],
    outputs: { block: 'time to fill one block', load: 'share of the time spent working', behind: 'furthest behind', lost: 'samples lost' },
    run(s) {
      const [rate, n, cost, pause, hold] = [Number(s.rate) * 1e6, Number(s.fft) * SPECTRA, Number(s.cost), Number(s.pause), Number(s.hold)];
      const block = (n / rate) * 1e3;
      const work = EACH + (n * cost) / 1e6;
      const points = [];
      let [wait, lost, behind] = [0, 0, 0];
      for (let k = 0, t = 0; t < SECONDS * 1e3; k++, t = k * block) {
        const paused = Math.floor((t + block) / 1e3) > Math.floor(t / 1e3) ? pause : 0;
        const next = Math.max(0, wait + work + paused - block);
        lost += Math.max(0, next - hold);
        wait = Math.min(hold, next);
        behind = Math.max(behind, wait);
        points.push([(t + block) / 1e3, wait]);
      }
      const num = { block, load: work / block, behind, lost: lost / (SECONDS * 1e3), rate: rate / 1e6 };
      return { num, points, out: { block: `${block.toFixed(1)} ms`, load: `${(num.load * 100).toFixed(0)} %`, behind: `${behind.toFixed(1)} ms`, lost: `${(num.lost * 100).toFixed(1)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 32, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(1) },
      xAxis: ui.axis({ min: 0, max: SECONDS, name: 's' }), yAxis: ui.axis({ min: 0, max: Math.ceil((Number(s.hold) * 1.2) / 10) * 10, name: 'ms' }),
      series: [{ type: 'line', name: ui.say('behind the radio'), showSymbol: false, data: d.points, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.12 },
        markLine: { symbol: 'none', silent: true, data: [{ yAxis: Number(s.hold), lineStyle: { type: 'dashed', color: ui.color[1], width: 2 }, label: { formatter: ui.say('full'), color: ui.ink, position: 'insideEndTop' } }] } }],
    }),
    tasks: [
      { ask: 'Ask for more than the receiver can do: let the work take longer than the block.', why: 'Above 100 % no buffer helps. It only decides how soon the first sample is lost.',
        done: (n) => n.load > 1, solution: { rate: '20', fft: '8192', cost: 60, pause: 20, hold: 50 } },
      { ask: 'Survive a pause of 60 ms or more without losing a sample.', why: 'The device has to hold the whole pause, and what is left of each block then works the debt off.',
        done: (n, s) => Number(s.pause) >= 60 && n.lost === 0, solution: { rate: '8', fft: '8192', cost: 60, pause: 60, hold: 100 } },
      { ask: 'At 8 MS/s, have a block ready in under 2.5 ms.', why: 'A shorter block comes sooner, but its spectrum tells apart only frequencies further from each other.',
        done: (n) => n.rate === 8 && n.block < 2.5, solution: { rate: '8', fft: '2048', cost: 60, pause: 20, hold: 50 } }],
  };
})(globalThis);

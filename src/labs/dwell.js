// Lab: in time or in frequency. Two tones and two pulses in one waterfall, and the block that tells them apart.
(function (g) {
  const { WaveglassLabKit: kit } = g;
  const [RATE, SPAN, ROWS, COLUMNS] = [1e6, 4096, 32, 64]; // samples a second, samples in the picture, its rows and columns
  const [LEFT, RIGHT, LONG] = [-120e3, 120e3, 100]; // the pulses, the middle of the tones, samples of a pulse
  const OPEN_DB = 3;
  g.WaveglassLabs.dwell = {
    title: 'Tell two tones and two pulses apart', height: 'h-96', uses: ['ramp.js'], label: 'A waterfall of two pulses on the left and two tones on the right',
    caption: 'Four milliseconds of a signal without noise, sampled at 1 MS/s and drawn as the radio does it: a column shows the highest of its bins. Two of a pair are told apart when the level between them is 3 dB lower.',
    controls: [
      { type: 'select', name: 'size', label: 'Samples in a block', value: '32', options: [32, 64, 128, 256, 512, 1024, 2048].map((n) => [String(n), String(n)]) },
      { type: 'range', name: 'tones', label: 'The tones are apart', min: 2, max: 40, step: 2, value: 20, unit: ' kHz' },
      { type: 'range', name: 'pulses', label: 'The pulses are apart', min: 0.2, max: 1, step: 0.1, value: 0.3, unit: ' ms' }],
    outputs: { bin: 'the bin is wide', long: 'the block lasts', tones: 'dip between the tones', pulses: 'dip between the pulses' },
    run(s) {
      const [n, tones, gap] = [Number(s.size), Number(s.tones) * 1e3, Number(s.pulses) * 1e-3 * RATE];
      const starts = [-1, 1].map((k) => Math.round(SPAN / 2 + (k * gap) / 2 - LONG / 2));
      const [re, im] = [new Float64Array(SPAN + 2 * n), new Float64Array(SPAN + 2 * n)]; // silence before and after
      const add = (hz, from, to, amp) => { for (let i = from; i < to; i++) { const t = (2 * Math.PI * hz * i) / RATE; re[i + n] += amp * Math.cos(t); im[i + n] += amp * Math.sin(t); } };
      for (const k of [-1, 1]) add(RIGHT + (k * tones) / 2, 0, SPAN, 0.5);
      for (const from of starts) add(LEFT, from, from + LONG, 1);
      const w = Array.from({ length: n }, (_, i) => kit.WINDOWS.blackmanharris(i, n));
      /** The power at one frequency, in a block around sample `mid`. */
      const power = (hz, mid) => {
        let [x, y] = [0, 0];
        for (let i = 0; i < n; i++) { const at = Math.round(mid - n / 2) + i + n; const t = (2 * Math.PI * hz * i) / RATE; x += w[i] * (re[at] * Math.cos(t) + im[at] * Math.sin(t)); y += w[i] * (im[at] * Math.cos(t) - re[at] * Math.sin(t)); }
        return x * x + y * y;
      };
      // the tones beat, so their power is the mean over one beat
      const steady = (hz) => { let sum = 0; for (let k = 0; k < 8; k++) sum += power(hz, SPAN / 2 + ((k - 3.5) * RATE) / tones / 8); return sum; };
      const num = { n, apart: Number(s.tones), gap: Number(s.pulses),
        tones: kit.db(steady(RIGHT + tones / 2) / steady(RIGHT)), pulses: kit.db(power(LEFT, starts[0] + LONG / 2) / power(LEFT, SPAN / 2), -99) };
      num.pulses = Math.min(99, num.pulses);
      const cells = [];
      for (let row = 0; row < ROWS; row++) {
        const from = Math.round(((row + 0.5) * SPAN) / ROWS - n / 2) + n;
        const p = kit.ordered(kit.spectrum(re.subarray(from, from + n), im.subarray(from, from + n)), RATE);
        for (let c = 0; c < COLUMNS; c++) {
          const of = n < COLUMNS ? [p[Math.floor((c * n) / COLUMNS)]] : p.slice((c * n) / COLUMNS, ((c + 1) * n) / COLUMNS);
          cells.push([c, row, Math.round(kit.db(Math.max(...of.map(([, v]) => v)), -60))]);
        }
      }
      return { num, cells, out: { bin: `${(RATE / n / 1e3).toFixed(1)} kHz`, long: `${((n / RATE) * 1e3).toFixed(2)} ms`, tones: `${num.tones.toFixed(1)} dB`, pulses: `${num.pulses.toFixed(1)} dB` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 32, bottom: 44 }, tooltip: { trigger: 'item', formatter: (p) => `${p.data[2]} dBFS` },
      xAxis: ui.axis({ type: 'category', name: 'kHz', data: Array.from({ length: COLUMNS }, (_, c) => String(Math.round((((c + 0.5) / COLUMNS - 0.5) * RATE) / 1e3))) }),
      yAxis: ui.axis({ type: 'category', inverse: true, name: 'ms', nameLocation: 'start', data: Array.from({ length: ROWS }, (_, r) => (((r + 0.5) * SPAN) / ROWS / RATE * 1e3).toFixed(1)) }),
      visualMap: { show: false, min: -60, max: 0, dimension: 2, inRange: { color: ui.ramp } },
      series: [{ type: 'heatmap', name: ui.say('level'), data: d.cells }],
    }),
    tasks: [
      { ask: 'Tell the two tones from each other.', why: 'Two tones are told apart when they are more than about 2.7 bins from each other. A longer block has narrower bins.',
        done: (n) => n.tones >= OPEN_DB, solution: { size: '256', tones: 20, pulses: 0.3 } },
      { ask: 'Make the two pulses melt into one.', why: 'A block sees everything within its length at once. Pulses closer than about half of it fall into the same rows.',
        done: (n) => n.pulses < OPEN_DB, solution: { size: '2048', tones: 20, pulses: 0.3 } },
      { ask: 'With tones 6 kHz apart and pulses 0.3 ms apart, tell both pairs apart at once.', why: 'Only one length does it here. Bring either pair a little closer and none will.',
        done: (n) => n.apart <= 6 && n.gap <= 0.3 && n.tones >= OPEN_DB && n.pulses >= OPEN_DB, solution: { size: '512', tones: 6, pulses: 0.3 } }],
  };
})(globalThis);

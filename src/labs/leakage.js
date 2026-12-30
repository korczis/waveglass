// Lab: a weak carrier beside a strong one, seen through three windows.
(function (g) {
  const { WINDOWS, spectrum, db } = g.WaveglassLabKit;
  const N = 1024;
  const STRONG = 200.5; // between two bins, where a window leaks most
  const tone = (bin, level) => { const a = 10 ** (level / 20); return [Float64Array.from({ length: N }, (_, i) => a * Math.cos((2 * Math.PI * bin * i) / N)), Float64Array.from({ length: N }, (_, i) => a * Math.sin((2 * Math.PI * bin * i) / N))]; };
  g.WaveglassLabs.leakage = {
    title: 'Find the weak carrier beside the strong one', height: 'h-96',
    label: 'The spectrum of a strong and a weak carrier under the chosen window, and the skirt the strong one alone would leave',
    caption: 'A block of 1024 samples without noise. The strong carrier stands between two bins, the worst place for leakage. The dashed curve is the strong carrier alone.',
    controls: [
      { type: 'radio', name: 'window', label: 'Window', options: [['rect', 'None'], ['hann', 'Hann'], ['blackmanharris', 'Blackman-Harris']], value: 'rect' },
      { type: 'range', name: 'apart', label: 'Distance in bins', min: 1, max: 60, step: 0.5, value: 30, unit: '' },
      { type: 'range', name: 'level', label: 'Weak carrier', min: -100, max: 0, step: 1, value: -60, unit: ' dB' }],
    outputs: { margin: 'the weak carrier over the strong one\'s skirt', noise: 'the noise one bin gathers, in bins', seen: 'does it stand out by 6 dB?' },
    run({ window, apart, level }) {
      const at = STRONG + Number(apart);
      const [a, b] = [tone(STRONG, 0), tone(at, Number(level))];
      const skirt = spectrum(a[0], a[1], window);
      const both = spectrum(a[0].map((v, i) => v + b[0][i]), a[1].map((v, i) => v + b[1][i]), window);
      const own = spectrum(b[0], b[1], window);
      const k = Math.floor(at);
      const best = Math.max(...[k, k + 1].map((i) => db(own[i]) - db(skirt[i])));
      const w = Array.from({ length: N }, (_, i) => WINDOWS[window](i, N));
      const enbw = (N * w.reduce((x, y) => x + y * y, 0)) / w.reduce((x, y) => x + y, 0) ** 2;
      const near = (p) => Array.from({ length: 160 }, (_, i) => [i + 140, db(p[i + 140])]);
      return { num: { margin: best, enbw }, both: near(both), skirt: near(skirt), at,
        out: { margin: `${best.toFixed(1)} dB`, noise: enbw.toFixed(2), seen: best >= 6 ? '✓' : '✗' } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 60, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(1)} dB` },
      legend: { top: 0, textStyle: { color: ui.muted } },
      xAxis: ui.axis({ min: 140, max: 299, name: ui.say('bin') }), yAxis: ui.axis({ min: -160, max: 5, name: 'dB' }),
      series: [{ type: 'line', name: ui.say('both carriers'), showSymbol: false, data: d.both, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { symbol: 'none', silent: true, data: [{ xAxis: d.at, lineStyle: { type: 'solid', color: ui.color[2] }, label: { formatter: ui.say('weak'), color: ui.ink } }] } },
      { type: 'line', name: ui.say('the strong one alone'), showSymbol: false, data: d.skirt, lineStyle: { width: 1, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } }],
    }),
    tasks: [
      { ask: 'Uncover a carrier 60 dB weaker, 30 bins away.', why: 'Without a window the strong carrier\'s skirt is still about 40 dB down there. Hann and Blackman-Harris fall below the weak carrier.',
        done: (n, s) => Number(s.level) <= -60 && Number(s.apart) <= 30 && n.margin >= 6, solution: { window: 'blackmanharris', apart: 30, level: -60 } },
      { ask: 'Uncover a carrier 80 dB weaker within 8 bins.', why: 'Only Blackman-Harris falls that far that fast: its sidelobes stay under -92 dB from the edge of its main lobe on.',
        done: (n, s) => Number(s.level) <= -80 && Number(s.apart) <= 8 && n.margin >= 6, solution: { window: 'blackmanharris', apart: 8, level: -80 } },
      { ask: 'Find the case where no window at all is the best choice.', why: 'Two carriers of one level a bin or two apart: a window widens the main lobe, and the two merge into one.',
        done: (n, s) => s.window === 'rect' && Number(s.apart) <= 1.5 && n.margin >= 6, solution: { window: 'rect', apart: 1.5, level: 0 } }],
  };
})(globalThis);

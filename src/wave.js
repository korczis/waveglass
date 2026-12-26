// The wave of a record of the knowledge base, drawn: what native/waves answers (as wasm32, in the page
// and in the tests) read into numbers, and those numbers as an ECharts option with three parts: the
// samples on the plane with the points a receiver decides by, what carries the message over time, and
// the spectrum with the width that holds 99 % of the power. src/entity.js drives it; the build says the
// readouts with it (scripts/knowledge.mjs), so the page reads the same before a script runs and after.
(function () {
  'use strict';
  const NUMBERS = ['states', 'index', 'bt', 'roll'];
  const CARRIES = ['envelope', 'phase', 'frequency', 'inphase']; // Carries of native/waves/lib.rs
  const DECIDED = /^(?:keyed|position|phase|turning|quadrature|offset|rings|pam)$/; // the kinds whose symbol is read off the plane

  /** The drawing of a wave: `wasm` the exports of native/waves, `w` its numbers, `snr` in decibels. */
  function ask(wasm, w, snr) {
    const at = wasm.wg_wave(w.code, w.states, w.index, w.bt, w.roll, snr);
    const all = new Float32Array(wasm.memory.buffer, at, wasm.wg_wave_len());
    const [rate, low, high, crest, carries, dt, cloud, points, trace] = all;
    let from = 9;
    const pairs = (n) => { const out = Array.from({ length: n }, (_, i) => [all[from + 2 * i], all[from + 2 * i + 1]]); from += 2 * n; return out; };
    const iq = pairs(cloud);
    const decided = pairs(points);
    return { rate, low, high, occupied: Math.round((high - low) * 1000) / 1000, crest, carries: CARRIES[carries], dt, iq, points: decided, trace: Array.from(all.subarray(from, from + trace)), spectrum: Array.from(all.subarray(from + trace)) };
  }

  /** A quantity to three digits with the prefix it reads best in: 245 kHz, 73.8 µs. */
  function short(v, unit) {
    const [by, p] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']].find(([k]) => Math.abs(v) >= k * 0.9995) || [1, ''];
    return `${Number((v / by).toPrecision(3))} ${p}${unit}`;
  }
  /** What is read off a wave: its width in hertz where the record says how fast it is, else in its own units. */
  const read = (d, hertz) => ({ occupied: hertz ? short(d.occupied * hertz, 'Hz') : d.occupied.toFixed(2), crest: `${(Math.round(d.crest * 10) / 10 || 0).toFixed(1)} dB` });

  /** The scale of an axis that reaches `most`: what to divide by, and the unit. */
  function scale(most, unit) {
    const [by, p] = (unit === 's' ? [[1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']] : [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, '']]).find(([k]) => most >= k) || [1, ''];
    return { by, name: p + unit };
  }

  /** The option. `p` the figure's props, `look` { colours, ink, muted, grid }, `box` { width, height }. */
  function option(d, p, look, box) {
    const reach = Math.min(d.rate / 2, Math.max(0.8, d.high - d.low) + Math.abs(d.high + d.low) / 2);
    const hz = p.hertz ? scale(reach * p.hertz, 'Hz') : { by: 1, name: p.labels.frequency };
    const length = d.dt * d.trace.length;
    const time = p.hertz ? scale(length / p.hertz, 's') : { by: 1, name: p.labels.time };
    const f = (v) => (v * (p.hertz || 1)) / hz.by;
    const t = (v) => v / (p.hertz || 1) / time.by;
    const swings = d.carries === 'frequency';
    const most = Math.max(...d.iq.map(([i, q]) => Math.hypot(i, q)));
    const plane = Math.ceil(most * 1.1 * 2) / 2;
    const narrow = box.width < 560;
    const side = narrow ? Math.min(box.width - 72, box.height * 0.34) : box.height * 0.42;
    const grid = narrow
      ? [{ left: 44, top: 24, width: side, height: side }, { left: 52, right: 16, top: side + 72, height: box.height * 0.18 }, { left: 52, right: 16, top: side + 132 + box.height * 0.18, bottom: 40 }]
      : [{ left: 44, top: 24, width: side, height: side }, { left: side + 124, right: 24, top: 24, height: side }, { left: 56, right: 24, top: side + 88, bottom: 40 }];
    const axis = (extra) => ({ nameTextStyle: { color: look.muted }, axisLabel: { color: look.muted, hideOverlap: true }, axisLine: { onZero: false, lineStyle: { color: look.grid } }, splitLine: { lineStyle: { color: look.grid } }, ...extra });
    const under = (name, gridIndex, min, max) => axis({ gridIndex, min, max, name, nameLocation: 'middle', nameGap: 24, axisLabel: { color: look.muted, showMinLabel: false, showMaxLabel: false } });
    const [a, b, c] = look.colours;
    const line = (i, colour, data, more) => ({ type: 'line', xAxisIndex: i, yAxisIndex: i, showSymbol: false, lineStyle: { width: 1.5, color: colour }, itemStyle: { color: colour }, data, ...more });
    const bin = d.rate / d.spectrum.length;
    return {
      tooltip: { trigger: 'axis', valueFormatter: (v) => String(Number(Number(v).toPrecision(3))) },
      grid,
      xAxis: [axis({ gridIndex: 0, min: -plane, max: plane, name: 'I', nameGap: 6 }), under(time.name, 1, 0, t(length)), under(hz.name, 2, -f(reach), f(reach))],
      yAxis: [axis({ gridIndex: 0, min: -plane, max: plane, name: 'Q', nameGap: 6 }),
        axis({ gridIndex: 1, scale: true, name: swings ? `${p.labels.frequency_word}, ${hz.name}` : p.labels[d.carries], nameTextStyle: { color: look.muted, align: 'left' }, nameGap: 8, ...(d.carries === 'phase' ? { min: -180, max: 180, interval: 90 } : {}) }),
        axis({ gridIndex: 2, min: -80, max: 0, interval: 20, name: 'dB', nameGap: 10 })],
      series: [
        { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, silent: true, symbolSize: 2, itemStyle: { color: a, opacity: 0.45 }, data: d.iq },
        { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, silent: true, symbolSize: 6, itemStyle: { color: b }, data: DECIDED.test(p.kind) ? d.points : [] },
        line(1, b, d.trace.map((v, i) => [t(i * d.dt), swings ? f(v) : v])),
        line(2, a, d.spectrum.map((v, k) => [f((k - d.spectrum.length / 2) * bin), v]), { areaStyle: { opacity: 0.12 },
          markArea: { silent: true, itemStyle: { color: c, opacity: 0.15 }, label: { color: look.ink, formatter: '99 %' }, data: [[{ xAxis: f(d.low) }, { xAxis: f(d.high) }]] },
          ...(p.channel && p.channel / 2 / hz.by <= f(reach) ? { markLine: { silent: true, symbol: 'none', lineStyle: { color: look.ink, type: 'dashed' }, label: { color: look.ink, formatter: p.labels.channel, position: 'insideEndTop' },
            data: [{ xAxis: -p.channel / 2 / hz.by, label: { show: false } }, { xAxis: p.channel / 2 / hz.by }] } } : {}) }),
      ],
    };
  }

  /** The numbers a figure's controls say, over the record's own. */
  const set = (w, s) => ({ ...w, ...Object.fromEntries(NUMBERS.filter((k) => s[k] !== undefined).map((k) => [k, Number(s[k])])) });

  globalThis.WaveglassWave = { ask, short, read, option, set };
})();

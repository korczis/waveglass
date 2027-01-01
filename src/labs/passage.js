// A lab for the paper on rotating tables: the way a signal takes from place to place, with the table standing still or
// turning on at each symbol, how its strength changes on the way, and what an amplifier that puts out one strength only
// makes of it next door. The sender's pulse, a root raised cosine of eight symbols, over the first 1024 symbols the
// simulated station sends (native/symbols.rs); test/symbols.test.mjs holds it to that station (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { fft, placeOf } = g.WaveglassLabKit;
  const [LONG, SPS, SPAN, DRAWN] = [1024, 8, 8, 96]; // symbols of the message, samples each, symbols a pulse lasts, symbols drawn
  const RAD = Math.PI / 180;
  /** The sender's pulse at `t` symbols from its middle, for a roll-off `a`. */
  function pulse(t, a) {
    if (Math.abs(t) < 1e-9) return 1 - a + (4 * a) / Math.PI;
    const d = 1 - (4 * a * t) ** 2;
    if (Math.abs(d) < 1e-9) return (a / Math.SQRT2) * ((1 + 2 / Math.PI) * Math.sin(Math.PI / (4 * a)) + (1 - 2 / Math.PI) * Math.cos(Math.PI / (4 * a)));
    return (Math.sin(Math.PI * t * (1 - a)) + 4 * a * t * Math.cos(Math.PI * t * (1 + a))) / (Math.PI * t * d);
  }
  /** The signal of `m` places that turn on by `turn` degrees, as [I, Q] with a mean power of 1. It closes on itself: every turn here is back after the message. */
  function signal(m, turn, a) {
    let seed = 11;
    const angles = Array.from({ length: LONG }, (_, k) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (2 * Math.PI * placeOf((seed >>> 16) % m)) / m + (k * turn % 360) * RAD; });
    const taps = Array.from({ length: SPAN * SPS + 1 }, (_, i) => pulse(i / SPS - SPAN / 2, a));
    const out = Array.from({ length: LONG * SPS }, () => [0, 0]);
    angles.forEach((angle, k) => taps.forEach((h, i) => { const to = out[(k * SPS + i) % out.length]; to[0] += h * Math.cos(angle); to[1] += h * Math.sin(angle); }));
    const scale = Math.sqrt(out.reduce((sum, [i, q]) => sum + i * i + q * q, 0) / out.length);
    return out.map(([i, q]) => [i / scale, q / scale]);
  }
  /** The power in a channel as wide as the signal, one width beside it, over the power in its own, in dB: the stronger of the two sides. */
  function beside(x, a) {
    const [re, im] = [0, 1].map((k) => Float64Array.from(x, (v) => v[k]));
    fft(re, im);
    const n = x.length;
    const wide = (1 + a) * LONG; // in lines of the spectrum, LONG of which are one symbol rate
    const sum = (from, to) => { let s = 0; for (let k = Math.ceil(from); k < to; k++) { const i = (k + n) % n; s += re[i] ** 2 + im[i] ** 2; } return s; };
    return 10 * Math.log10(Math.max(sum(wide / 2, 1.5 * wide), sum(-1.5 * wide, -wide / 2)) / sum(-wide / 2, wide / 2));
  }
  const even = (x) => x.map(([i, q]) => { const r = Math.hypot(i, q); return [i / r, q / r]; });
  g.WaveglassLabs.passage = {
    title: 'The way between two places', height: 'h-96',
    label: 'The way of the signal on the plane over the first 96 symbols, and the circle of its mean strength',
    caption: 'What the sender puts out, before the filter of the receiver. Near the middle the signal is weak, far outside it is strong. The amplifier of the last readout keeps the phase and puts out one strength at all times: a hard case, and not the worst.',
    controls: [
      { type: 'select', name: 'm', label: 'Places on the circle', options: [['2', '2'], ['4', '4'], ['8', '8']], value: '2' },
      { type: 'range', name: 'turn', label: 'The table turns on at each symbol by', min: 0, max: 90, step: 22.5, value: 0, unit: '°' },
      { type: 'range', name: 'roll', label: 'Roll-off', min: 10, max: 50, step: 5, value: 35, unit: ' %' }],
    outputs: { least: 'weakest, of the mean level', most: 'strongest, over the mean power', linear: 'next door, over its own channel', hard: 'the same after the amplifier' },
    run(s) {
      const a = Number(s.roll) / 100;
      const x = signal(Number(s.m), Number(s.turn), a);
      const levels = x.map(([i, q]) => Math.hypot(i, q));
      const num = { least: Math.min(...levels), most: 20 * Math.log10(Math.max(...levels)), linear: beside(x, a), hard: beside(even(x), a) };
      return { num, way: x.slice(0, DRAWN * SPS), out: { least: `${(100 * num.least).toFixed(0)} %`, most: `${num.most.toFixed(1)} dB`, linear: `${num.linear.toFixed(1)} dB`, hard: `${num.hard.toFixed(1)} dB` } };
    },
    square: true,
    option(d, s, ui) {
      const ratio = (ui.width - 40) / (ui.height - 68);
      const axis = (name, r) => { const most = 1.8 * Math.max(1, r); return ui.axis({ min: -most, max: most, name, nameGap: 4, axisLabel: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLine: { show: true, onZero: true, lineStyle: { color: ui.muted } } }); };
      return {
        grid: { left: 20, right: 20, top: 48, bottom: 20, outerBoundsMode: 'none' }, legend: { top: 0, textStyle: { color: ui.ink } },
        tooltip: { trigger: 'axis', formatter: ([p]) => `${(100 * Math.hypot(...p.data)).toFixed(0)} %` },
        xAxis: axis('I', ratio), yAxis: axis('Q', 1 / ratio),
        series: [
          { type: 'line', name: ui.say('the signal'), showSymbol: false, data: d.way, itemStyle: { color: ui.color[0] }, lineStyle: { width: 1, color: ui.color[0] } },
          { type: 'line', name: ui.say('its mean level'), showSymbol: false, data: Array.from({ length: 73 }, (_, k) => [Math.cos(k * 5 * RAD), Math.sin(k * 5 * RAD)]), itemStyle: { color: ui.color[2] }, lineStyle: { width: 2, type: 'dashed', color: ui.color[2] } }],
      };
    },
    tasks: [
      { ask: 'Take two places and find a turn with which the signal never falls below half of its mean level.', why: 'With a quarter of a turn two symbols that follow each other always stand at a right angle. The way between them passes the middle at a distance.',
        done: (n, s) => s.m === '2' && n.least > 0.5, solution: { m: '2', turn: 90, roll: 35 } },
      { ask: 'Find a table with a turn that does not keep the signal away from the middle: with four or eight places, below a tenth of the level.', why: 'With eight places some steps remain that lead almost to the other side, whatever the turn. Four places that turn by a quarter stand on themselves again, so that turn changes nothing at all.',
        done: (n, s) => Number(s.m) > 2 && Number(s.turn) > 0 && n.least < 0.1, solution: { m: '8', turn: 67.5, roll: 35 } },
      { ask: 'Make the sharpest spectrum, and keep the strongest moment of two places less than 4 dB over the mean.', why: 'A small roll-off means long pulses that add up. Without a turn two places reach over 6 dB there; the quarter turn takes more than two decibels from that.',
        done: (n, s) => s.m === '2' && Number(s.roll) === 10 && n.most < 4, solution: { m: '2', turn: 90, roll: 10 } }],
  };
  Object.assign(g.WaveglassLabs.passage, { signal, beside, even });
})(globalThis);

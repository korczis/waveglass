// A lab for the article on the receiver of symbols: the loop that follows the carrier by its own decisions, with the
// receiver's equations (algoglyph's modem/sync.rs): the gains from the loop's width, the correction of phase and speed at
// each symbol, the mean of the squared error over a hundred symbols, and the limit under which it says "locked". The
// symbols come to it one by one, without the filters and the timing loop (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { gauss } = g.WaveglassLabKit;
  const BAUD = 4800;
  const COUNT = 4800; // a second
  const TAU = 2 * Math.PI;
  /** The two gains of a loop as wide as this share of the symbol rate. */
  function gains(width) {
    const z = Math.SQRT1_2;
    const t = width / (z + 1 / (4 * z));
    const d = 1 + 2 * z * t + t * t;
    return [(4 * z * t) / d, (4 * t * t) / d];
  }
  const TURNS = 64; // at which the receiver looks at a table whose carrier turns freely
  /** The mean squared error under which a table of `m` phases is called locked: half of what it is at the receiver's own
   *  64 turns of the table, not over the whole circle, or 0.35 shared among the other places if that is less. */
  const limit = (m) => {
    const free = Array.from({ length: TURNS }, (_, k) => { const a = (TAU * (k + 0.5)) / TURNS; return 2 - 2 * Math.cos(a - (TAU * Math.round((a * m) / TAU)) / m); });
    return Math.min(free.reduce((s, v) => s + v, 0) / TURNS / 2, 0.35 / Math.max(m - 1, 2));
  };
  const LIMITS = Object.fromEntries([2, 4, 8].map((m) => [m, limit(m)]));
  const held = (m) => LIMITS[m];
  function follow(m, off, width, esn0) {
    const most = held(m);
    const [kp, ki] = gains(width);
    const noise = gauss(9);
    const sd = Math.sqrt(10 ** (-esn0 / 10) / 2);
    let [seed, phase, step, error, first] = [11, 0, 0, 1, null];
    const speed = [];
    for (let k = 0; k < COUNT; k++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const a = TAU * (((seed >>> 16) % m) / m + (off / BAUD) * k - phase);
      const [i, q] = [Math.cos(a) + sd * noise(), Math.sin(a) + sd * noise()];
      const near = (TAU * Math.round((Math.atan2(q, i) * m) / TAU)) / m;
      const e = Math.max(-1, Math.min(1, q * Math.cos(near) - i * Math.sin(near))) / TAU;
      step = Math.max(-0.25, Math.min(0.25, step + ki * e));
      phase += step + kp * e;
      error += 0.01 * ((i - Math.cos(near)) ** 2 + (q - Math.sin(near)) ** 2 - error);
      if (error < most && first === null) first = k + 1;
      if (k % 20 === 0) speed.push([k, step * BAUD]);
    }
    return { speed, locked: error < most, first, carrier: step * BAUD, evm: Math.sqrt(error) };
  }
  g.WaveglassLabs.turning = {
    title: 'Catch the carrier', height: 'h-80',
    label: 'The carrier as the loop has it, over the first second of symbols, beside the carrier that is sent',
    caption: 'The loop of the receiver, one second long at 4,800 symbols a second. The level line is the carrier as it is, the other the one the loop has found. "Locked" is what the receiver would say, by the same rule.',
    controls: [
      { type: 'select', name: 'm', label: 'Places on the circle', options: [['2', '2 (BPSK)'], ['4', '4 (QPSK)'], ['8', '8 (8-PSK)']], value: '4' },
      { type: 'range', name: 'off', label: 'The carrier lies off by', min: 0, max: 700, step: 10, value: 50, unit: ' Hz' },
      { type: 'range', name: 'width', label: 'Carrier loop', min: 2, max: 50, step: 1, value: 10, unit: ' ‰' },
      { type: 'range', name: 'esn0', label: 'A symbol over the noise', min: 4, max: 40, step: 1, value: 25, unit: ' dB' }],
    outputs: { locked: 'the receiver says', first: 'locked for the first time after', carrier: 'the carrier as it has it', evm: 'the points lie off by' },
    run(s) {
      const off = Number(s.off);
      const r = follow(Number(s.m), off, Number(s.width) / 1000, Number(s.esn0));
      return { ...r, num: { locked: r.locked, first: r.first, carrier: r.carrier, evm: r.evm, wrong: Math.abs(r.carrier - off) },
        out: { locked: r.locked ? '✓' : '✗', first: r.first === null ? '–' : `${((1000 * r.first) / BAUD).toFixed(0)} ms`, carrier: `${r.carrier.toFixed(0)} Hz`, evm: `${(100 * r.evm).toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 60, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} Hz` },
      xAxis: ui.axis({ min: 0, max: COUNT, name: ui.say('symbols') }), yAxis: ui.axis({ name: 'Hz' }),
      series: [[ui.say('as the loop has it'), d.speed, 0, 'solid'], [ui.say('as it is sent'), [[0, Number(s.off)], [COUNT, Number(s.off)]], 2, 'dashed']]
        .map(([name, data, c, type]) => ({ type: 'line', name, showSymbol: false, data, itemStyle: { color: ui.color[c] }, lineStyle: { width: 2, color: ui.color[c], type } })),
    }),
    tasks: [
      { ask: 'Take QPSK 200 Hz off and find a loop that catches it within the second.', why: 'A narrow loop hears little noise and sees little of a carrier that runs past it. The pull towards the right speed grows with the width, so a wide loop finds a carrier. Put the dial on it before you narrow the loop: the receiver begins anew, and has to find the carrier again.',
        done: (n, s) => s.m === '4' && Number(s.off) === 200 && n.locked && n.wrong < 10, solution: { m: '4', off: 200, width: 40, esn0: 25 } },
      { ask: 'Find a carrier at least 400 Hz off that the receiver calls locked and names wrong by hundreds of hertz.', why: 'With eight places, 600 Hz is an eighth of a turn at each symbol, just from one place to the next. Seen once a symbol, that is no turn at all, and every step of the message comes out wrong.',
        done: (n, s) => Number(s.off) >= 400 && n.locked && n.wrong > 300, solution: { m: '8', off: 600, width: 10, esn0: 25 } },
      { ask: 'Bring the carrier of QPSK within 10 Hz and weaken the signal until the receiver no longer says locked.', why: 'It happens at about 10 dB. The loop itself still follows there. The receiver judges by the distance of the points, and the noise alone now makes that as large as a carrier that turns freely.',
        done: (n, s) => s.m === '4' && Number(s.off) <= 10 && !n.locked && n.wrong < 60, solution: { m: '4', off: 0, width: 10, esn0: 8 } }],
  };
  g.WaveglassLabs.turning.held = held;
  g.WaveglassLabs.turning.gains = gains;
})(globalThis);

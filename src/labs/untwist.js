// A lab for the paper on rotating tables: a table that the sender turns on at each symbol, turned back by a receiver that
// takes another turn, or whose carrier is off. Points without noise; the receiver's loop is left out, so the lab shows
// what it has to work with (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { placeOf } = g.WaveglassLabKit;
  const [LONG, BAUD] = [64, 4800];
  const SENT = { bpsk: [2, 90], psk: [8, 67.5] }; // places, and the turn in degrees
  const wrap = (a) => a - 360 * Math.round(a / 360);
  /** The message as numbers of places, that of the simulated station. */
  function message(m) { let seed = 11; return Array.from({ length: LONG }, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return placeOf((seed >>> 16) % m); }); }
  /** What is left of the turn at each symbol, in degrees: the sender's, with the spectrum as it is or mirrored, and the carrier's, less the receiver's. */
  const left = (turn, mirrored, off, taken) => wrap((mirrored ? -turn : turn) + (360 * off) / BAUD - taken);
  g.WaveglassLabs.untwist = {
    title: 'Turned back by the wrong amount', height: 'h-96',
    label: 'The points of 64 symbols after the receiver has turned its table back, over the places of the table',
    caption: 'No noise, 4,800 symbols a second, and no loop that follows the carrier. What is left of the turn shows at once: the points stand on the places, halfway between them, or wander.',
    controls: [
      { type: 'select', name: 'mode', label: 'The sender\'s mode', options: [['bpsk', 'π/2-BPSK'], ['psk', '3π/8-8-PSK']], value: 'psk' },
      { type: 'range', name: 'taken', label: 'The receiver takes a turn of', min: -90, max: 90, step: 7.5, value: 0, unit: '°' },
      { type: 'range', name: 'off', label: 'The carrier lies off by', min: -1200, max: 1200, step: 50, value: 0, unit: ' Hz' },
      { type: 'select', name: 'side', label: 'The spectrum', options: [['as', 'as it was sent'], ['mirror', 'mirrored']], value: 'as' }],
    outputs: { left: 'left of the turn at each symbol', stands: 'points on places of the table', wrong: 'symbols read wrong' },
    run(s) {
      const [m, turn] = SENT[s.mode];
      const rest = left(turn, s.side === 'mirror', Number(s.off), Number(s.taken));
      const list = message(m);
      const sector = 360 / m;
      const rows = list.map((a, k) => {
        const angle = (s.side === 'mirror' ? -a : a) * sector + rest * k;
        const near = Math.round(angle / sector);
        return { point: [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)], on: Math.abs(angle - near * sector) < 1e-6, wrong: (((near - a) % m) + m) % m !== 0 };
      });
      const [on, wrong] = ['on', 'wrong'].map((key) => rows.filter((r) => r[key]).length);
      return { rows, m, num: { left: rest, on, wrong }, out: { left: `${rest.toFixed(1)}°`, stands: `${on} / ${LONG}`, wrong: `${wrong} / ${LONG}` } };
    },
    square: true,
    option(d, s, ui) {
      const ratio = (ui.width - 40) / (ui.height - 68);
      const axis = (name, r) => { const most = 1.3 * Math.max(1, r); return ui.axis({ min: -most, max: most, name, nameGap: 4, axisLabel: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLine: { show: true, onZero: true, lineStyle: { color: ui.muted } } }); };
      const places = Array.from({ length: d.m }, (_, k) => [Math.cos((2 * Math.PI * k) / d.m), Math.sin((2 * Math.PI * k) / d.m)]);
      return {
        grid: { left: 20, right: 20, top: 48, bottom: 20, outerBoundsMode: 'none' }, legend: { top: 0, textStyle: { color: ui.ink } },
        tooltip: { trigger: 'axis', formatter: ([p]) => `${Math.round((Math.atan2(p.data[1], p.data[0]) * 180) / Math.PI)}°` },
        xAxis: axis('I', ratio), yAxis: axis('Q', 1 / ratio),
        series: [{ type: 'scatter', name: ui.say('a place of the table'), symbol: 'emptyCircle', symbolSize: 18, itemStyle: { color: ui.muted }, data: places },
          { type: 'scatter', name: ui.say('a point received'), symbolSize: 8, itemStyle: { color: ui.color[0] }, data: d.rows.map((r) => r.point) }],
      };
    },
    tasks: [
      { ask: 'The receiver is set to plain 8-PSK, with no turn. Move the carrier until every point of 3π/8-8-PSK stands on a place.', why: 'A turn at each symbol is a carrier that lies off. 300 Hz either way, or 900, make up for what is missing to the next place, and a receiver of 8-PSK then says locked.',
        done: (n, s) => s.mode === 'psk' && Number(s.taken) === 0 && n.on === 64, solution: { mode: 'psk', taken: 0, off: 300, side: 'as' } },
      { ask: 'Leave the carrier on the dial, mirror the spectrum, give the receiver the turn of the standard, and see that every point of 3π/8-8-PSK stands on a place and the message is wrong.', why: 'The mirror turns the sender\'s table the other way, and counts the places themselves backwards. What is left of the turn is twice 67.5 degrees, three places exactly, so the lock cannot show it.',
        done: (n, s) => s.mode === 'psk' && s.side === 'mirror' && Number(s.taken) === 67.5 && Number(s.off) === 0 && n.on === 64 && n.wrong > 0, solution: { mode: 'psk', taken: 67.5, off: 0, side: 'mirror' } },
      { ask: 'Read π/2-BPSK, its spectrum as it was sent, without an error by a receiver that turns nothing back.', why: 'At 4,800 symbols a second a quarter of a turn is 1200 Hz. Put the carrier that much lower, and plain BPSK reads every symbol. With real pulses the filter then stands beside the signal, and the points are far less sharp.',
        done: (n, s) => s.mode === 'bpsk' && s.side === 'as' && Number(s.taken) === 0 && n.on === 64 && n.wrong === 0, solution: { mode: 'bpsk', taken: 0, off: -1200, side: 'as' } }],
  };
  g.WaveglassLabs.untwist.left = left;
})(globalThis);

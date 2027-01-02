// A lab for the paper on differential phase keying: what one accident does to a message in the places and to the same
// message in the steps. The accident is a point that noise has carried to another place, or a receiver that has slipped
// by some places and stays there (kit: src/labs/kit.js). Labels by angle as in the profiles; test/labs.test.mjs reads them back.
(function (g) {
  'use strict';
  const LONG = 24; // symbols of the message
  const LABELS = { 2: [0, 1], 4: [0, 1, 3, 2], 8: [0, 1, 3, 2, 6, 7, 5, 4] };
  const ones = (n) => n.toString(2).replace(/0/g, '').length;
  /** The message as numbers of places, the same each time. */
  function message(m) { let seed = 11; return Array.from({ length: LONG }, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 16) % m; }); }
  /** For each symbol how many bits are wrong: [as places, as steps]. */
  function costs(m, kind, at, by) {
    const sent = message(m);
    const hit = (k) => (kind === 'slip' ? k >= at : k === at) * by; // places the receiver is wrong by at symbol k
    const cost = (a, b) => ones(LABELS[m][a] ^ LABELS[m][(((a + b) % m) + m) % m]);
    return [sent.map((a, k) => cost(a, hit(k))), sent.map((a, k) => cost(a, hit(k) - hit(k - 1)))];
  }
  g.WaveglassLabs.stumble = {
    title: 'One accident, two messages', height: 'h-72',
    label: 'For each symbol of a message, how many of its bits are wrong when it is read as places and when it is read as steps',
    caption: 'The same 24 symbols, sent once in the places and once in the steps between them. Choose what happens, when, and by how many places. There is no other noise.',
    controls: [
      { type: 'select', name: 'm', label: 'Places on the circle', options: [['2', '2 (DBPSK)'], ['4', '4 (DQPSK)'], ['8', '8 (D8PSK)']], value: '4' },
      { type: 'select', name: 'kind', label: 'What happens', options: [['point', 'noise moves one point'], ['slip', 'the receiver slips and stays so']], value: 'slip' },
      { type: 'range', name: 'at', label: 'At the symbol', min: 1, max: 24, step: 1, value: 20, unit: '' },
      { type: 'range', name: 'by', label: 'By so many places', min: 1, max: 7, step: 1, value: 1, unit: '' }],
    outputs: { places: 'bits wrong, read as places', steps: 'bits wrong, read as steps', hit: 'steps that are wrong' },
    run(s) {
      const m = Number(s.m);
      const rows = costs(m, s.kind, Number(s.at) - 1, Number(s.by) % m);
      const [places, steps] = rows.map((r) => r.reduce((a, b) => a + b, 0));
      const all = LONG * Math.log2(m);
      const [lost, hit] = rows.map((r) => r.filter(Boolean).length);
      return { rows, num: { places, steps, lost, hit }, out: { places: `${places} / ${all}`, steps: `${steps} / ${all}`, hit: `${hit} / ${LONG}` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 28, top: ui.width < 480 ? 64 : 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis' },
      xAxis: ui.axis({ type: 'category', data: d.rows[0].map((_, k) => String(k + 1)), name: ui.say('symbol') }), yAxis: ui.axis({ min: 0, max: 3, interval: 1 }),
      series: [ui.say('bits wrong, as places'), ui.say('bits wrong, as steps')].map((name, i) => ({ type: 'bar', name, data: d.rows[i].map((v, k) => [k, v]), itemStyle: { color: ui.color[i === 0 ? 2 : 0] } })),
    }),
    tasks: [
      { ask: 'Find an accident after which more than half of the symbols of the message in places are wrong, and only one step of the message in steps.', why: 'After a slip every place is read wrong, until something known arrives. The step across the slip is the only one whose two ends were turned differently.',
        done: (n, s) => n.hit === 1 && n.lost > LONG / 2, solution: { m: '4', kind: 'slip', at: 2, by: 1 } },
      { ask: 'Find an accident that costs the message in steps more bits than the one in places.', why: 'A point that noise has moved is the end of one step and the beginning of the next. Its neighbours are right, and both steps are wrong.',
        done: (n) => n.steps > n.places, solution: { m: '4', kind: 'point', at: 10, by: 1 } },
      { ask: 'Move one point so that the message in steps loses only one step.', why: 'Only the last point of a message has no step after it. Everywhere else a wrong symbol spoils two.',
        done: (n, s) => s.kind === 'point' && n.hit === 1, solution: { m: '4', kind: 'point', at: 24, by: 1 } }],
  };
  Object.assign(g.WaveglassLabs.stumble, { LABELS, costs });
})(globalThis);

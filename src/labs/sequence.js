// A lab for the page of every mode of symbols (scripts/sequence.mjs), one for all of them: a message as bits, as places
// of the mode's own table, and as bits again, with the phase of the carrier wrong by what the reader sets. `of()` makes
// it for a mode: { table, steps, turn }, the places in thousandths by their bits (server/profiles.json), whether a symbol
// is the step from the one before it, and the share of a circle the table turns on from symbol to symbol. The message is
// the one the simulated station of the mode sends (native/symbols.rs). test/symbols.test.mjs holds each of them to the
// real station and the real receiver (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const SHOWN = 64; // symbols of the message
  const SAID = 4; // of them in the readouts
  const TAU = 2 * Math.PI;
  const RAD = TAU / 360;
  const times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
  const at = (angle, r = 1) => [r * Math.cos(angle), r * Math.sin(angle)];
  /** The first `n` labels of the station's message, of `m` there are. */
  function message(m, n) {
    let seed = 11;
    return Array.from({ length: n }, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 16) % m; });
  }
  const SAME = 1e-9; // two distances that differ by less are one: what a computer rounds
  /** The label whose place is nearest to a point, how far away it is, and whether another is as near: on such an edge the
   *  first of them in the table is taken, whatever was sent. */
  function nearest(places, [i, q]) {
    const far = places.map(([a, b]) => Math.hypot(i - a, q - b));
    const off = Math.min(...far);
    const as = far.flatMap((d, l) => (d <= off + SAME ? [l] : []));
    return { label: as[0], off, edge: as.length > 1 };
  }
  const placesOf = (table) => table.map((p) => p.map((v) => v / 1000));
  /** The least turn, in degrees, that puts every place of a table on a place. */
  function symmetry(table) {
    const places = placesOf(table);
    for (let k = places.length; k > 1; k--) if (places.every((p) => nearest(places, times(p, at(TAU / k))).off < 0.01)) return 360 / k;
    return 360;
  }
  /** `n` symbols of the message: each with its label, its point on the air, the point that is decided on, and the label it is read as.
   *  `phase`: how far the receiver's carrier is wrong at the first symbol, in degrees; `slip`: how much more at each next one. */
  function sequence({ table, steps, turn }, n, phase, slip) {
    const places = placesOf(table).map(([i, q]) => (steps ? at(Math.atan2(q, i)) : [i, q])); // the rounding of the table must not add up
    // the station puts out the places of its message in every mode; where bits stand in the steps, they are those from each place to the next
    const put = message(table.length, n + 1).map((label) => places[label]);
    const air = put.map((p, k) => times(p, at(TAU * turn * k)));
    const got = air.map((p, k) => times(p, at((phase + slip * k) * RAD)));
    return Array.from({ length: n }, (_, k) => {
      const i = steps ? k + 1 : k;
      const from = (list) => (steps ? times(list[i], [list[k][0], -list[k][1]]) : list[i]);
      const label = nearest(places, from(put)).label;
      const point = times(from(got), at(-TAU * turn * (steps ? 1 : k)));
      const { label: read, off, edge } = nearest(places, point);
      return { label, sent: air[i], got: got[i], point, read, off, edge };
    });
  }
  const bitsOf = (m) => (label) => label.toString(2).padStart(Math.log2(m), '0');

  /** An axis of a plane whose two axes share a scale: `ratio` is its length over the other's, and the shorter reaches to 1.6. */
  const plane = (ui, name, ratio) => { const most = 1.6 * Math.max(1, ratio); return ui.axis({ min: -most, max: most, name, nameGap: 4, axisLabel: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLine: { show: true, onZero: true, lineStyle: { color: ui.muted } } }); };
  /** The lab of one mode. */
  function of(mode) {
    const m = mode.table.length;
    const bits = bitsOf(m);
    const same = symmetry(mode.table);
    const wrong = (rows) => rows.reduce((n, r) => n + [...bits(r.label)].filter((b, i) => b !== bits(r.read)[i]).length, 0);
    /** Whether all of it is read right, and nothing of it only by the choice made on an edge. */
    const sure = (rows) => !wrong(rows) && !rows.some((r) => r.edge);
    /** The largest error of a kind, in whole degrees, with which the whole message is read. */
    const most = (rows) => { let d = 0; while (sure(rows(d + 1))) d += 1; return d; };
    const largest = mode.steps ? most((d) => sequence(mode, SHOWN, 0, d)) : most((d) => sequence(mode, SHOWN, d, 0));
    const whole = (n) => n.wrong === 0 && n.edge === 0;
    const breaks = (s, key) => !sure(sequence(mode, SHOWN, key === 'phase' ? Number(s.phase) + Math.sign(s.phase) : 0, key === 'slip' ? Number(s.slip) + Math.sign(s.slip) : 0));
    const tasks = mode.steps ? [
      { ask: 'Turn the carrier by 60° or more, without a slip, and see that no bit changes.', why: 'A bit stands in the step from one symbol to the next, and both were turned alike. The first symbol has none before it, so it only begins the first step.',
        done: (n, s) => Math.abs(s.phase) >= 60 && Number(s.slip) === 0 && whole(n), solution: { phase: 90, slip: 0 } },
      { ask: 'Without a turn, find the largest slip, either way round, with which all 64 symbols are still read right and none stands halfway.', why: 'The slip is added to every step and does not add up, so the limit is the place where a step comes nearer to its neighbour. The carrier loop takes most of it out before.',
        done: (n, s) => Number(s.phase) === 0 && Number(s.slip) !== 0 && whole(n) && breaks(s, 'slip'), solution: { phase: 0, slip: largest } }]
      : [
        { ask: 'Without a slip, turn the carrier until every point stands on a place again and the message is wrong. Every turn that does this counts.', why: 'The table looks the same after such a turn, so the points cannot show it. A receiver locks at any of these turns, and only bits it knows beforehand tell it which one it has.',
          done: (n, s) => Number(s.slip) === 0 && n.off < 0.01 && n.wrong > 0, solution: { phase: same, slip: 0 } },
        { ask: 'Without a slip, find the largest turn, either way round, with which all 64 symbols are still read right and none stands halfway.', why: 'The receiver takes the nearest place, so a turn does harm once a point comes nearer to another one. In a table of rings or of a square the outer places move the farthest and give out first.',
          done: (n, s) => Number(s.slip) === 0 && Number(s.phase) !== 0 && whole(n) && breaks(s, 'phase'), solution: { phase: largest, slip: 0 } },
        { ask: 'Begin with no turn and let the carrier slip until bits are wrong.', why: 'What is left of the carrier adds up from symbol to symbol. A few degrees each are enough, so a receiver has a loop that follows the carrier.',
          done: (n, s) => Number(s.phase) === 0 && Number(s.slip) !== 0 && n.wrong > 0, solution: { phase: 0, slip: 5 } }];
    return {
      title: 'The message with a wrong carrier', height: 'h-96',
      label: 'The points the receiver decides on, over the places of the table; those read as other bits than were sent are marked',
      caption: 'The first 64 symbols the simulated station of this mode sends, with no noise. Turn the receiver\'s carrier away from the sender\'s, once or a little more at each symbol. Rings are the places; a point that is read wrong is a diamond. A point halfway between two places could be read either way: here it is read as the first of the two in the table, and counted.',
      controls: [
        { type: 'range', name: 'phase', label: 'The carrier is turned by', min: -180, max: 180, step: 1, value: 0, unit: '°' },
        { type: 'range', name: 'slip', label: 'and by so much more at each symbol', min: -100, max: 100, step: 1, value: 0, unit: '°' }],
      outputs: { sent: 'the first four symbols sent', read: 'and as they are read', wrong: 'bits read wrong', edge: 'points halfway between two places', off: 'the points lie off their places by' },
      run({ phase, slip }) {
        const rows = sequence(mode, SHOWN, Number(phase), Number(slip));
        const off = Math.sqrt(rows.reduce((a, r) => a + r.off * r.off, 0) / rows.length);
        const n = wrong(rows);
        const edge = rows.filter((r) => r.edge).length;
        const spell = (key) => rows.slice(0, SAID).map((r) => bits(r[key])).join(' ');
        return { rows, num: { wrong: n, edge, off }, out: { sent: spell('label'), read: spell('read'), wrong: `${n} / ${rows.length * Math.log2(m)}`, edge: `${edge} / ${rows.length}`, off: `${(100 * off).toFixed(1)} %` } };
      },
      square: true, // an angle must look like itself: drawn again when its box changes
      option: (d, s, ui) => ({
        grid: { left: 20, right: 20, top: 48, bottom: 20, outerBoundsMode: 'none' }, legend: { top: 0, textStyle: { color: ui.ink } },
        tooltip: { trigger: 'axis', formatter: (ps) => [...new Set(ps.map((p) => p.data.name))].join('<br>') },
        xAxis: plane(ui, 'I', (ui.width - 40) / (ui.height - 68)), yAxis: plane(ui, 'Q', (ui.height - 68) / (ui.width - 40)),
        series: [
          { type: 'scatter', name: ui.say('a place of the table'), symbol: 'emptyCircle', symbolSize: 16, itemStyle: { color: ui.muted }, label: { show: m <= 8, position: 'top', color: ui.ink, formatter: (p) => p.data.name },
            data: placesOf(mode.table).map((value, l) => ({ value, name: bits(l) })) },
          { type: 'scatter', name: ui.say('a point received'), symbolSize: 8, itemStyle: { color: ui.color[0] },
            data: d.rows.map((r) => ({ value: r.point, name: `${bits(r.label)} → ${bits(r.read)}`, ...(r.read !== r.label && { symbol: 'diamond', symbolSize: 12, itemStyle: { color: ui.color[1] } }) })) }],
      }),
      tasks,
    };
  }
  // QPSK stands for the lab where no mode is named, as in the tests of every lab
  g.WaveglassLabs.sequence = Object.assign(of({ table: [[707, 707], [-707, 707], [707, -707], [-707, -707]], steps: false, turn: 0 }), { of, sequence, symmetry, message, bitsOf });
})(globalThis);

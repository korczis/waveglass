// A lab for the paper on APSK: where a carrier loop that decides for itself comes to rest. The detector and the rule of
// the lock are those of the receiver (algoglyph's modem/sync.rs), for a strong signal without noise;
// test/tables.test.mjs holds the places of rest to the receiver itself (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { table } = g.WaveglassLabKit;
  const TURNS = 64; // of the table, over which the receiver takes the error of a loop that holds nothing
  const LEAST = 0.05; // of the mean power, below which the detector divides by no less
  /** For a table turned by `deg` degrees: what the detector says on average, and the mean squared distance to the nearest places. */
  function at(places, deg) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    let [push, error] = [0, 0];
    for (const [a, b] of places) {
      const [i, q] = [a * c - b * s, a * s + b * c];
      let [best, near] = [Infinity, null];
      for (const p of places) { const d = (i - p[0]) ** 2 + (q - p[1]) ** 2; if (d < best - 1e-12) [best, near] = [d, p]; }
      push += Math.max(-1, Math.min(1, (q * near[0] - i * near[1]) / Math.max(LEAST, near[0] ** 2 + near[1] ** 2)));
      error += best;
    }
    return [push / places.length, error / places.length];
  }
  /** The error below which the receiver says locked, as a share of the level. */
  const limit = (places) => Math.sqrt(Math.min(Array.from({ length: TURNS }, (_, k) => at(places, (360 * (k + 0.5)) / TURNS)[1]).reduce((a, b) => a + b, 0) / TURNS / 2, 0.35 / (places.length - 1)));
  const STEP = 0.25;
  const memo = {};
  /** A table over a quarter of a turn: [degrees, what the detector says, the error as a share of the level], its places of rest and its limit. */
  function sweep(name) {
    if (!memo[name]) {
      const places = table(name);
      const rows = Array.from({ length: 90 / STEP }, (_, k) => { const deg = -45 + STEP * (k + 0.5); const [push, error] = at(places, deg); return [deg, push, Math.sqrt(error)]; });
      // at rest: turned on a little it is pushed back, from either side
      const rests = rows.slice(1).flatMap(([deg, push], k) => (rows[k][1] < 0 && push >= 0 ? [deg - STEP / 2] : []));
      memo[name] = { rows, rests, limit: limit(places), places };
    }
    return memo[name];
  }
  g.WaveglassLabs.resting = {
    title: 'Turn the table and let go', height: 'h-80',
    label: 'What the detector of the carrier loop says, and the error of the points, over the angle by which the table is turned',
    caption: 'A strong signal without noise, computed with the detector of the receiver. Above the line it turns the table back, below it on. It comes to rest where the curve goes up through zero. Every quarter of a turn is alike.',
    controls: [
      { type: 'select', name: 'table', label: 'The table', options: [['qam-16', '16-QAM'], ['qam-32', '32-QAM'], ['qam-64', '64-QAM'], ['apsk-16', '16-APSK'], ['apsk-32', '32-APSK']], value: 'qam-64' },
      { type: 'range', name: 'turn', label: 'The table begins turned by', min: -44, max: 44, step: 1, value: 4, unit: '°' }],
    outputs: { rests: 'places of rest in a quarter turn', ends: 'from here it comes to rest at', error: 'error there, of the level', word: 'the receiver then says locked' },
    run(s) {
      const { rows, rests, limit: most, places } = sweep(s.table);
      let k = Math.floor((Number(s.turn) + 45) / STEP);
      const way = rows[k][1] > 0 ? -1 : 1; // positive: the points are turned too far
      for (let n = 0; n < rows.length && rows[k][1] * way < 0; n++) k = (k + way + rows.length) % rows.length;
      const end = rows[k][0] - (way * STEP) / 2;
      const rest = rests.reduce((a, b) => (Math.abs(b - end) < Math.abs(a - end) ? b : a));
      const ends = Math.abs(rest) < STEP ? 0 : rest;
      const error = Math.sqrt(at(places, ends)[1]);
      const locked = error < most;
      return { rows, num: { rests: rests.length, ends, error, locked },
        out: { rests: String(rests.length), ends: `${ends.toFixed(0)}°`, error: `${(100 * error).toFixed(0)} % (${(100 * most).toFixed(0)} %)`, word: locked ? '✓' : '–' } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 28, top: 40, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => Number(v).toFixed(2) },
      xAxis: ui.axis({ min: -45, max: 45, interval: 15, name: '°' }), yAxis: ui.axis({}),
      series: [[ui.say('the detector'), 1, 'solid'], [ui.say('the error'), 2, 'dashed']].map(([name, k, type], i) => ({ type: 'line', name, showSymbol: false, data: d.rows.map((r) => [r[0], r[k]]), itemStyle: { color: ui.color[i] }, lineStyle: { width: 2, type, color: ui.color[i] },
        ...(i === 0 && { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: ui.muted }, data: [{ xAxis: Number(s.turn) }, { yAxis: 0 }] } }) })),
    }),
    tasks: [
      { ask: 'Find a beginning from which 32-APSK comes to rest beside its places, and the receiver says locked.', why: 'At 22 degrees two rings fit onto other places of theirs, and the inner ring does not. The detector is content, and the error stays under the limit. Nothing but the error itself tells you, and the symbols are wrong.',
        done: (n, s) => s.table === 'apsk-32' && n.ends !== 0 && n.locked, solution: { table: 'apsk-32', turn: 20 } },
      { ask: 'Find such a beginning for 16-APSK, where the receiver does not say locked.', why: 'The loop stands just as fast as at the right place, but the error is over the limit. You see a still picture and no lock.',
        done: (n, s) => s.table === 'apsk-16' && n.ends !== 0 && !n.locked, solution: { table: 'apsk-16', turn: 20 } },
      { ask: 'Find a table with more than three places of rest in a quarter of a turn.', why: 'The more rings a table has, the more turns there are at which some of them fit. 64-QAM has so many places close together that none of its wrong turns holds.',
        done: (n) => n.rests > 3, solution: { table: 'qam-32', turn: 20 } }],
  };
  Object.assign(g.WaveglassLabs.resting, { sweep });
})(globalThis);

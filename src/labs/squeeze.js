// A lab for the paper on APSK: what an amplifier near its limit does to the places of a table. Saleh's model of 1981 with
// both curves at their largest at the input 1: a level r comes out as 2r / (1 + r^2), turned by 60 degrees times
// r^2 / (1 + r^2). Only the places, not the way between them (kit: src/labs/kit.js).
(function (g) {
  'use strict';
  const { table } = g.WaveglassLabKit;
  const NAMES = [['qam-16', '16-QAM'], ['apsk-16', '16-APSK'], ['qam-32', '32-QAM'], ['apsk-32', '32-APSK'], ['qam-64', '64-QAM']];
  /** The places behind the amplifier, `back` dB of mean power below its limit at the input, turned and scaled to lie as near to their own as they can. */
  function behind(name, back) {
    const places = table(name);
    const drive = 10 ** (-back / 20);
    const raw = places.map(([i, q]) => {
      const r = drive * Math.hypot(i, q);
      const [up, turn] = [2 / (1 + r * r), ((Math.PI / 3) * r * r) / (1 + r * r)];
      return [up * (i * Math.cos(turn) - q * Math.sin(turn)), up * (i * Math.sin(turn) + q * Math.cos(turn))];
    });
    let [re, im, all] = [0, 0, 0]; // the one factor that brings them nearest
    raw.forEach(([x, y], k) => { const [i, q] = places[k]; re += i * x + q * y; im += q * x - i * y; all += x * x + y * y; });
    const out = raw.map(([x, y]) => [(x * re - y * im) / all, (x * im + y * re) / all]);
    return { places, out, error: Math.sqrt(out.reduce((a, [x, y], k) => a + (x - places[k][0]) ** 2 + (y - places[k][1]) ** 2, 0) / places.length) };
  }
  g.WaveglassLabs.squeeze = {
    title: 'The amplifier presses the rings', height: 'h-96',
    label: 'The places of a table as they were sent and as they leave an amplifier near its limit',
    caption: 'Only the places, without noise and without the way between them, where the signal is stronger still. The points are turned and scaled as a whole to fit as well as they can, as a receiver would.',
    controls: [
      { type: 'select', name: 'table', label: 'The table', options: NAMES, value: 'qam-16' },
      { type: 'range', name: 'back', label: 'The mean power at the input, below the limit', min: 0, max: 20, step: 0.5, value: 8, unit: ' dB' }],
    outputs: { peak: 'strongest place, over the mean', error: 'error, of the level', wrong: 'places read as another' },
    run(s) {
      const { places, out, error } = behind(s.table, Number(s.back));
      const nearest = ([x, y]) => places.map(([i, q]) => (x - i) ** 2 + (y - q) ** 2).reduce((best, d, k, all) => (d < all[best] ? k : best), 0);
      const num = { peak: 20 * Math.log10(Math.max(...places.map((p) => Math.hypot(...p)))), error: 100 * error, wrong: out.filter((p, k) => nearest(p) !== k).length };
      return { places, points: out, num, out: { peak: `${num.peak.toFixed(1)} dB`, error: `${num.error.toFixed(1)} %`, wrong: `${num.wrong} / ${places.length}` } };
    },
    square: true,
    option(d, s, ui) {
      const ratio = (ui.width - 40) / (ui.height - 68);
      const axis = (name, r) => { const most = 1.7 * Math.max(1, r); return ui.axis({ min: -most, max: most, name, nameGap: 4, axisLabel: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLine: { show: true, onZero: true, lineStyle: { color: ui.muted } } }); };
      return {
        grid: { left: 20, right: 20, top: 48, bottom: 20, outerBoundsMode: 'none' }, legend: { top: 0, textStyle: { color: ui.ink } },
        tooltip: { trigger: 'axis', formatter: ([p]) => `${(100 * Math.hypot(...p.data)).toFixed(0)} %` },
        xAxis: axis('I', ratio), yAxis: axis('Q', 1 / ratio),
        series: [{ type: 'scatter', name: ui.say('as sent'), symbol: 'emptyCircle', symbolSize: 14, itemStyle: { color: ui.muted }, data: d.places },
          { type: 'scatter', name: ui.say('behind the amplifier'), symbolSize: 7, itemStyle: { color: ui.color[0] }, data: d.points }],
      };
    },
    tasks: [
      { ask: 'Find how close to the limit 16-APSK can go with an error of less than 5 %, and no more than half a decibel further away than needed.', why: 'With the same distance from the limit 16-QAM has more: its corners are the strongest places, and they are pressed and turned most.',
        done: (n, s) => s.table === 'apsk-16' && n.error < 5 && n.error > 4.5, solution: { table: 'apsk-16', back: 7.5 } },
      { ask: 'Drive 64-QAM so hard that at least one place is read as another, though there is no noise.', why: 'The corners have been pressed inwards and turned over the edge of a neighbour. No filter and no power brings them back. The sender has to bend its table beforehand.',
        done: (n, s) => s.table === 'qam-64' && n.wrong > 0, solution: { table: 'qam-64', back: 2 } }],
  };
  g.WaveglassLabs.squeeze.behind = behind;
})(globalThis);

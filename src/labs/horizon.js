// Lab: how far a broadcast station is heard. Its power, its mast and your antenna give the strength over the
// noise at each distance, up to the radio horizon, where this simple law ends.
(function (g) {
  const [WAVE, HISS, MID, STEREO] = [3, 17, 10, 33]; // m, dB over the thermal noise, C/N for a whole sound and for full stereo
  const PLACES = { roof: [10, 0], window: [4, 6], room: [2, 20] }; // m over the ground, dB lost
  const NOISE = -174 + 10 * Math.log10(220e3) + HISS; // dBm in a channel of 220 kHz
  const horizon = (mast, own) => 4.12 * (Math.sqrt(mast) + Math.sqrt(own)); // km
  /** The station over the noise of its channel at `km`, in dB, between two half-wave dipoles. */
  function over(km, kw, mast, place) {
    const [own, lost] = PLACES[place];
    const m = km * 1e3;
    const free = 20 * Math.log10(WAVE / (4 * Math.PI * m));
    const ground = 20 * Math.log10((mast * own) / m ** 2);
    return 10 * Math.log10(kw * 1e6) + 4.3 + Math.min(free, ground) - lost - NOISE;
  }
  g.WaveglassLabs.horizon = {
    title: 'How far does a station reach?', height: 'h-80',
    label: 'How far a station stands over the noise in its channel, against the distance, up to the radio horizon',
    caption: 'From the formulas of this article, for 100 MHz over flat ground and the noise of a small town.',
    controls: [
      { type: 'select', name: 'power', label: 'The station radiates', value: '10', options: [['0.1', '0.1 kW'], ['1', '1 kW'], ['10', '10 kW'], ['100', '100 kW']] },
      { type: 'range', name: 'mast', label: 'Its antenna stands', min: 50, max: 500, step: 50, value: 200, unit: ' m' },
      { type: 'select', name: 'place', label: 'Your antenna', value: 'window', options: [['roof', 'on the roof'], ['window', 'at a window'], ['room', 'in a room']] },
      { type: 'range', name: 'away', label: 'You are away', min: 5, max: 150, step: 5, value: 40, unit: ' km' }],
    outputs: { here: 'over the noise, where you are', full: 'full stereo as far as', whole: 'without crackling as far as', edge: 'to the horizon' },
    run({ power, mast, place, away }) {
      const [kw, high, at] = [Number(power), Number(mast), Number(away)];
      const edge = horizon(high, PLACES[place][0]);
      const far = (need) => { let [a, b] = [0.1, edge]; if (over(b, kw, high, place) >= need) return edge; for (let i = 0; i < 40; i++) { const c = (a + b) / 2; if (over(c, kw, high, place) >= need) a = c; else b = c; } return a; };
      const num = { here: at <= edge ? over(at, kw, high, place) : -Infinity, full: far(STEREO), whole: far(MID), edge };
      const line = Array.from({ length: 120 }, (_, i) => { const km = 1 + ((edge - 1) * i) / 119; return [km, over(km, kw, high, place)]; });
      return { num, line, at, out: { here: at <= edge ? `${num.here.toFixed(0)} dB` : '–', full: `${num.full.toFixed(0)} km`, whole: `${num.whole.toFixed(0)} km`, edge: `${edge.toFixed(0)} km` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 80, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } },
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(0)} dB` },
      xAxis: ui.axis({ min: 0, max: 150, name: 'km', axisLine: { onZero: false } }), yAxis: ui.axis({ min: -20, max: 120, name: 'dB' }),
      series: [
        { type: 'line', name: ui.say('the station'), showSymbol: false, data: d.line, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
          markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('you') }, lineStyle: { color: ui.muted, type: 'dashed' }, data: [{ xAxis: d.at }] } },
        ...[[ui.say('needed for full stereo'), STEREO, 1], [ui.say('needed for the sound'), MID, 2]].map(([name, y, c]) => ({ type: 'line', name, showSymbol: false, data: [[0, y], [150, y]], lineStyle: { width: 1.5, type: 'dashed', color: ui.color[c] }, itemStyle: { color: ui.color[c] } }))],
    }),
    tasks: [
      { ask: 'With 1 kW and a mast of 200 m, get full stereo 60 km away.', why: 'On the roof the antenna stands higher and no wall is in the way. That is 14 dB more than at the window, as if the station had 25 times the power.',
        done: (n, s) => s.power === '1' && Number(s.mast) === 200 && Number(s.away) === 60 && n.here >= STEREO, solution: { power: '1', mast: 200, place: 'roof', away: 60 } },
      { ask: 'Hear a station more than 100 km away without crackling, with no more than 10 kW.', why: 'Up to the horizon the power is enough. So it is height that carries further, and that is why the transmitters stand on mountains.',
        done: (n, s) => n.here >= MID && Number(s.away) > 100 && Number(s.power) <= 10, solution: { power: '10', mast: 500, place: 'roof', away: 105 } },
      { ask: 'Find a place within the horizon where the sound is whole and full stereo is out of reach.', why: 'Between the two lines lie 23 decibels. On this stretch the receiver brings the two sides together and later takes away treble, so that you hear music and not hiss.',
        done: (n) => n.here >= MID && n.here < STEREO, solution: { power: '1', mast: 200, place: 'room', away: 40 } }],
  };
})(globalThis);

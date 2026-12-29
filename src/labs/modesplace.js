// Lab: a place from two halves. An aircraft says where in its zone it is, once for zones of 6 degrees and once for zones
// a little wider; only one zone of each fits both (algoglyph dsp/squitter.rs: position, longitude_zones, PAIRING_S).
(function (g) {
  const [STEPS, PAIRING] = [2 ** 17, 10];
  const mod = (a, b) => a - b * Math.floor(a / b);
  const part = (v, zone) => mod(Math.floor((STEPS * mod(v, zone)) / zone + 0.5), STEPS) / STEPS;
  /** The number of longitude zones at a latitude. */
  function zones(lat) {
        return Math.min(59, Math.floor((2 * Math.PI) / Math.acos(Math.max(-1, 1 - (1 - Math.cos(Math.PI / 30)) / Math.cos((lat * Math.PI) / 180) ** 2))));
  }
  g.WaveglassLabs.modesplace = {
    title: 'Where is it, really?', height: 'h-80',
    label: 'For each of the zones from the south to the north, how far apart the latitudes are that the two reports allow',
    caption: 'An aircraft flies north. Its even report comes first, the odd one some seconds later. Where the line touches zero, both agree. Computed in your browser as the receiver does it.',
    controls: [
      { type: 'range', name: 'lat', label: 'Its latitude', min: 0, max: 80, step: 0.1, value: 50.1, unit: '°' },
      { type: 'range', name: 'speed', label: 'It flies north at', min: 0, max: 600, step: 10, value: 450, unit: ' kt' },
      { type: 'range', name: 'wait', label: 'Between the two reports', min: 0.5, max: 60, step: 0.5, value: 0.5, unit: ' s' }],
    outputs: { zones: 'zones around the globe there', read: 'the latitude read', off: 'wrong by' },
    run({ lat, speed, wait }) {
      const [a, t] = [Number(lat), Number(wait)];
      const b = a + (Number(speed) * t) / 3600 / 60; // a knot is a minute of latitude in an hour
      const [even, odd] = [part(a, 6), part(b, 360 / 59)];
      const j = Math.floor(59 * even - 60 * odd + 0.5);
      const [le, lo] = [6 * (mod(j, 60) + even), (360 / 59) * (mod(j, 59) + odd)].map((v) => (v >= 270 ? v - 360 : v));
      const [ze, zo] = [zones(le), zones(lo)];
      const state = t > PAIRING ? 'old' : ze !== zo ? 'torn' : 'read';
      // each even zone beside the odd zone that is nearest to it: how far the two places lie from each other
      const gap = Array.from({ length: 30 }, (_, k) => { const at = 6 * (k - 15 + even); const w = 360 / 59; const near = w * (Math.round(at / w - odd) + odd); return [at, Math.abs(at - near)]; }).filter(([x]) => Math.abs(x) <= 90);
      const km = state === 'read' ? Math.abs(lo - b) * 111195 : 0;
      return { num: { state, km, zones: ze, lat: lo }, gap, at: le,
        out: { zones: String(zones(a)), read: state === 'read' ? `${lo.toFixed(4)}°` : '–', off: state === 'read' ? `${km.toFixed(1)} m` : '–' } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 28, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', valueFormatter: (v) => `${v.toFixed(2)}°` },
      xAxis: ui.axis({ min: -90, max: 90, interval: 30, name: '°', axisLine: { onZero: false } }), yAxis: ui.axis({ min: 0, name: '°' }),
      series: [{ type: 'line', name: ui.say('how far the two reports disagree'), symbolSize: 6, data: d.gap, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] },
        markLine: { silent: true, symbol: 'none', label: { color: ui.ink, formatter: ui.say('here') }, lineStyle: { color: ui.color[1], type: 'dashed' }, data: [{ xAxis: d.at }] } }],
    }),
    tasks: [
      { ask: 'Let the receiver refuse the pair because the reports are too far apart in time.', why: 'In ten seconds an airliner flies more than two kilometres. After a longer time it could stand in another zone, and the two halves would name a place it never was at.',
        done: (n) => n.state === 'old', solution: { lat: 50.1, speed: 450, wait: 20 } },
      { ask: 'With reports at most ten seconds apart, find an aircraft whose pair is still refused.', why: 'It has just crossed a line where the number of zones around the globe changes. The two reports then count longitude with different rulers. The next pair will do.',
        done: (n, s) => Number(s.wait) <= 10 && n.state === 'torn', solution: { lat: 49.4, speed: 600, wait: 10 } }],
  };
})(globalThis);

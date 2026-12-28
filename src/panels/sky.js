// The aircraft heard, as a map around them: where each is, where it heads, and the way it came.
(function () {
  const { node, because } = window.WaveglassPanelKit;
  const KM = 111.2; // a degree of latitude
  /** Longitude `a` as counted from `b` the short way round: over the date line 179.9 and -179.9 are neighbours. */
  const near = (a, b) => a - 360 * Math.round((a - b) / 360);
  /** Half of each axis, in km, for a drawing `wide` by `high`: `reach` fits both ways at one scale,
   *  or a course would not look like its number. */
  function axes(reach, wide, high) {
    const per = reach / Math.min(wide, high);
    return [Math.ceil(per * wide), Math.ceil(per * high)];
  }
  window.WaveglassPanels.sky = { title: (say) => say('Sky'), near, axes, make({ root, say, esc, tokens, chart, aircraft }) {
    const box = node('<div class="w-full h-64 lg:h-[calc(100%-2.5rem)] lg:min-h-28" role="img"></div>');
    box.setAttribute('aria-label', say('The aircraft heard, by place: north is up, each arrow points along its course'));
    const note = node('<p class="mt-1 text-xs text-body"></p>');
    const none = because(say, aircraft.mend);
    root.append(none.root, box, note);
    const axis = (name) => ({ type: 'value', name, nameLocation: 'end', nameTextStyle: { color: tokens().muted }, axisLabel: { color: tokens().muted, showMinLabel: false, showMaxLabel: false },
      axisLine: { show: false }, splitLine: { lineStyle: { color: tokens().grid } } });
    const said = ({ callsign, altitude, speed }, n) => [callsign || say('device {1}', n), altitude === undefined ? '' : `${altitude.toLocaleString(document.documentElement.lang)} ft`,
      speed === undefined ? '' : `${speed} kt`].filter(Boolean);
    let drawn = '';
    const c = chart(box, () => {
      drawn = ''; // a new theme draws it again
      return { backgroundColor: 'transparent', animation: false, grid: { left: 44, right: 44, top: 24, bottom: 24 },
        tooltip: { trigger: 'item', formatter: (p) => said(p.data.values, p.data.device).map(esc).join('<br>') }, xAxis: axis('km'), yAxis: axis('km') };
    });
    return { paint({ frame }) {
      none.set(aircraft.why(frame));
      const placed = (frame.devices ? frame.devices.devices : []).filter((d) => 'latitude' in d.values).sort((a, b) => a.device - b.device);
      const key = JSON.stringify(placed.map((d) => [d.device, d.values]));
      if (key === drawn) return;
      drawn = key;
      const text = placed.length ? say('Aircraft with a known place: {1}. The middle of the map is the middle of them, not this radio.', placed.length) : '';
      if (note.textContent !== text) note.textContent = text;
      const mean = (of) => placed.reduce((n, d) => n + of(d.values), 0) / Math.max(1, placed.length);
      const [lat, lon] = [mean((v) => v.latitude), mean((v) => near(v.longitude, placed[0].values.longitude))];
      const at = (v) => [near(v.longitude - lon, 0) * KM * Math.cos((lat * Math.PI) / 180), (v.latitude - lat) * KM].map((x) => Math.round(x * 10) / 10);
      const ways = placed.map((d) => d.trend.filter((t) => 'latitude' in t.values).map((t) => at(t.values)));
      const reach = Math.max(10, ...ways.flat(2).map(Math.abs)) * 1.15;
      const [x, y] = axes(reach, c.getWidth() - 88, c.getHeight() - 48);
      const { series, muted } = tokens();
      c.setOption({ xAxis: { min: -x, max: x }, yAxis: { min: -y, max: y }, series: [
        ...ways.map((way, i) => ({ id: `way-${placed[i].device}`, type: 'line', data: way, showSymbol: false, silent: true, lineStyle: { width: 1.5, color: muted, opacity: 0.6 } })),
        { id: 'aircraft', type: 'scatter', symbol: 'path://M0,-10 L6,8 L0,4 L-6,8 Z', symbolSize: [12, 18], itemStyle: { color: series },
          data: placed.map((d) => ({ value: at(d.values), device: d.device, values: d.values, symbolRotate: -(d.values.track || 0) })),
          label: { show: true, position: 'right', color: tokens().ink || muted, fontSize: 11, formatter: (p) => said(p.data.values, p.data.device).slice(0, 2).join('\n') } }] }, { replaceMerge: ['series'] });
    } };
  } };
})();

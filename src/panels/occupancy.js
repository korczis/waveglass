// How busy each channel is: the share of the last two minutes it was on the air.
(function () {
  const { mhz, node } = window.WaveglassPanelKit;
  /** A share of the time in whole percent, and whether it is more than half of it. */
  const percent = (duty) => Math.round(duty * 100);
  const busy = (duty) => duty > 0.5;
  window.WaveglassPanels.occupancy = { title: (say) => say('Occupancy'), percent, busy, make({ root, say, word, esc, tokens, chart, listen, lineAt, lineWords, split, lineCount }) {
    const box = node('<div class="w-full h-64 lg:h-[calc(100%-2.5rem)] lg:min-h-28" role="img"></div>');
    box.setAttribute('aria-label', say('Share of the last two minutes each channel was on the air, by frequency'));
    const note = node('<p class="mt-1 text-xs text-body"></p>');
    root.append(box, note);
    let shown = [];
    const c = chart(box, () => ({
      backgroundColor: 'transparent',
      grid: { left: 40, right: 8, top: 10, bottom: 24 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ([p]) => {
        const at = shown[p.dataIndex];
        const line = lineAt(at);
        return `${esc(at.name ? word(at.name) : '')}<br>${mhz(at.hz)} MHz<br>${line && !line.coarse ? esc(lineWords(line)) : say('{1} % on air', percent(at.duty))}`;
      } },
      xAxis: { type: 'category', axisLabel: { color: tokens().muted }, axisLine: { lineStyle: { color: tokens().grid } }, axisTick: { show: false }, data: [] },
      yAxis: { type: 'value', min: 0, max: 100, axisLabel: { color: tokens().muted, formatter: '{value} %' }, splitLine: { lineStyle: { color: tokens().grid } } },
      series: [{ id: 'duty', type: 'bar', itemStyle: { color: tokens().series, borderRadius: [2, 2, 0, 0] }, barCategoryGap: '20%', data: [] }],
    }));
    c.on('click', (p) => listen(shown[p.dataIndex].hz));
    return { paint({ channels }) {
      shown = channels;
      const { air, lines: bare } = split(channels);
      c.setOption({ xAxis: { data: shown.map((x) => (x.hz / 1e6).toFixed(1)) }, series: [{ id: 'duty', data: shown.map((x) => { const value = percent(x.duty); return bare.includes(x) ? { value, itemStyle: { color: tokens().muted } } : value; }) }] });
      const text = [say('{1} of {2} channels in this span are on the air more than half the time.', air.filter((x) => busy(x.duty)).length, air.length),
        bare.length ? say('Grey and not counted: the channels of {1} lines that look like interference.', lineCount()) : ''].filter(Boolean).join(' ');
      if (note.textContent !== text) note.textContent = text;
    } };
  } };
})();

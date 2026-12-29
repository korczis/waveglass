// waveglass landing: the live band in the hero (the demo's own simulator, src/demo.js, over the
// stations of sim/stations.json), the existence matrix drawn from its data (scripts/existence.mjs,
// inlined by scripts/build.mjs), maximize for both, and both redrawn when the theme changes. The view's state lives in the
// address after the hash (`#<section>?f=98.4&max=live&show=gap`), so a configured view is a link.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const D = window.WaveglassDemo;
  const { say } = window.WaveglassI18n;
  // to what every language shares: the radio, the assets
  const root = document.querySelector('meta[name="waveglass-root"]').content;
  const stations = JSON.parse($('stations').textContent).stations;
  const data = JSON.parse($('existence').textContent);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MODE = { fm: 'wfm', nfm: 'nfm', am: 'am' };

  // ---- the address: `#anchor?key=value`, merged, never rebuilt
  function hashState() {
    const [anchor, query] = location.hash.slice(1).split('?');
    return { anchor: anchor || '', q: new URLSearchParams(query || '') };
  }
  function setParam(key, value) {
    const s = hashState();
    if (value === null) s.q.delete(key); else s.q.set(key, value);
    const qs = s.q.toString();
    history.replaceState(null, '', location.pathname + location.search + (s.anchor || qs ? `#${s.anchor}${qs ? `?${qs}` : ''}` : ''));
  }

  // ---- the one door to ECharts: a visible box, its aria label, a resize observer
  function ecInit(id) {
    const box = $(id);
    const chart = echarts.init(box, null, { renderer: 'canvas' });
    new ResizeObserver(() => chart.resize()).observe(box);
    return chart;
  }
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const dark = () => document.documentElement.classList.contains('dark');

  // ---- the live band
  const live = { chart: ecInit('live-spectrum'), rng: D.rng(7), hold: null, running: !reduce, visible: true, timer: 0 };
  const centre = () => parseFloat($('live-centre').value) * 1e6;
  const params = () => ({ ...D.DEFAULTS, freq: centre(), rate: 8e6 });
  const listenHref = (st) => `app/?f=${(centre() / 1e6).toFixed(3)}&m=${MODE[st.kind]}&listen=${st.mhz}`;
  const inView = () => stations.filter((s) => Math.abs(s.mhz * 1e6 - centre()) < 3.9e6);
  const PALETTE = [[11, 16, 32], [30, 58, 138], [42, 120, 214], [27, 175, 122], [235, 104, 52], [255, 255, 255]];
  function colour(v) {
    const x = Math.max(0, Math.min(0.999, v)) * (PALETTE.length - 1);
    const i = Math.floor(x);
    const t = x - i;
    return PALETTE[i].map((c, k) => Math.round(c + (PALETTE[i + 1][k] - c) * t));
  }
  /** The level that column `x` of `w` shows, of `n`. */
  const sample = (w, n, x) => Math.floor((x * n) / w);
  /** What the peaks are looked for in: it falls slowly and rises at once. */
  const held = (was, now) => Math.max(was - 0.6, now);
  function waterfallRow(db) {
    const cv = $('live-waterfall');
    const ctx = cv.getContext('2d');
    ctx.drawImage(cv, 0, 1);
    const row = ctx.createImageData(cv.width, 1);
    for (let x = 0; x < cv.width; x++) {
      const rgb = colour((db[sample(cv.width, db.length, x)] + 80) / 60);
      row.data.set([...rgb, 255], x * 4);
    }
    ctx.putImageData(row, 0, 0);
  }
  function paint(db) {
    const p = params();
    const lo = (p.freq - p.rate / 2) / 1e6;
    const step = p.rate / db.length / 1e6;
    const near = inView();
    const marks = D.findPeaks(live.hold, p.freq, p.rate, 8).peaks
      .map((q) => ({ q, st: near.find((s) => Math.abs(s.mhz * 1e6 - q.hz) < 150e3) }))
      // the peaks come strongest first; a stereo station has several and is marked once
      .filter((x, i, all) => x.st && all.findIndex((y) => y.st === x.st) === i);
    const ink = token('--viz-ink');
    const muted = token('--viz-muted');
    const grid = token('--viz-grid');
    live.chart.setOption({
      animation: false,
      grid: { left: 44, right: 12, top: 18, bottom: 28 },
      xAxis: { type: 'value', min: lo, max: lo + p.rate / 1e6, axisLabel: { color: muted, formatter: (v) => v.toFixed(1) },
        axisLine: { lineStyle: { color: grid } }, splitLine: { lineStyle: { color: grid } } },
      yAxis: { type: 'value', min: -90, max: -10, interval: 20, axisLabel: { color: muted }, splitLine: { lineStyle: { color: grid } } },
      series: [
        { type: 'line', showSymbol: false, silent: true, data: db.map((v, i) => [lo + step * (i + 0.5), v]),
          lineStyle: { width: 1, color: dark() ? '#3987e5' : '#2a78d6' }, areaStyle: { opacity: 0.12, origin: 'start' } },
        { type: 'scatter', symbolSize: 10, cursor: 'pointer', itemStyle: { color: dark() ? '#d95926' : '#eb6834' },
          label: { show: true, position: 'top', color: ink, fontSize: 11, formatter: (x) => `${x.data.mhz} MHz` },
          data: marks.map(({ q, st }) => ({ value: [q.hz / 1e6, q.db], mhz: st.mhz, href: listenHref(st) })) },
      ],
    }, { replaceMerge: ['series'] });
  }
  function frame() {
    const db = D.synthSpectrum(stations, params(), 1024, live.rng);
    live.hold = live.hold ? live.hold.map((v, i) => held(v, db[i])) : db;
    paint(db);
    waterfallRow(db);
  }
  function loop() {
    clearTimeout(live.timer);
    if (!live.running || !live.visible || document.hidden) return;
    frame();
    live.timer = setTimeout(loop, 120);
  }
  function chips() {
    $('live-stations').innerHTML = inView().map((st) => '<li><a class="inline-flex min-h-11 items-center px-3 text-sm font-medium rounded-base '
      + 'border border-default-medium bg-neutral-secondary-medium text-heading hover:border-brand-subtle hover:bg-brand-softer hover:text-fg-brand-strong" '
      + `href="${listenHref(st)}">${st.mhz} MHz${st.rds ? ` · ${st.rds.ps.trim()}` : ''}</a></li>`).join('');
  }
  function retune(f, write) {
    $('live-centre').value = String(f);
    $('live-out').textContent = Number(f).toFixed(1);
    live.hold = null;
    chips();
    frame();
    if (write) setParam('f', Number(f).toFixed(1));
  }
  /** A click on a marked station opens it in the radio. */
  function openPeak(e) {
    if (e.data && e.data.href) location.href = e.data.href;
  }
  live.chart.on('click', openPeak);
  $('live-centre').addEventListener('input', (e) => retune(e.target.value, true));
  const paintPause = () => $('live-pause').setAttribute('aria-pressed', String(!live.running));
  paintPause(); // with reduced motion the band stands from the start
  $('live-pause').addEventListener('click', () => {
    live.running = !live.running;
    paintPause();
    loop();
  });
  new IntersectionObserver((entries) => {
    live.visible = entries.some((x) => x.isIntersecting);
    loop();
  }).observe($('live'));
  document.addEventListener('visibilitychange', loop);

  // ---- who talks to whom: the topology guide's own figure (src/graph-figure.js)
  const topology = window.WaveglassGraphFigure.mount($('topology'), { root, start: hashState().q, setParam });

  // ---- maximize: any [data-max] button fills the viewport with its frame; Escape restores
  let maxed = null;
  function maximize(id, on) {
    const frameEl = $(id);
    const button = document.querySelector(`[data-max="${id}"]`);
    frameEl.classList.toggle('viz-max', on);
    frameEl.classList.toggle('overflow-auto', on);
    document.body.classList.toggle('overflow-hidden', on);
    maxed = on ? id : null;
    setParam('max', on ? id : null);
    if (!on) button.focus();
    live.chart.resize();
    if (id === topology.frame.id) topology.resize();
  }
  for (const b of document.querySelectorAll('[data-max]')) {
    b.addEventListener('click', () => maximize(b.dataset.max, maxed !== b.dataset.max));
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && maxed) maximize(maxed, false);
  });

  // ---- the existence matrix, from its data
  const BADGE = {
    yes: [say('yes'), 'border-success-subtle bg-success-soft text-fg-success-strong'],
    na: [say('n/a'), 'border-default-medium bg-neutral-secondary-medium text-heading'],
    gap: [say('gap'), 'border-danger-subtle bg-danger-soft text-fg-danger-strong'],
  };
  const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  function cellHtml(row, col) {
    const c = row.cells[col];
    const [label, cls] = BADGE[c.state];
    const href = c.state === 'yes' ? c.evidence[0].href : row.record;
    const title = c.state === 'yes' ? c.evidence.map((e) => `${e.where}: ${e.text}`).join('\n')
      : c.state === 'na' ? `${say('not applicable')}: ${c.reason}` : say('no evidence yet: a gap the baseline tolerates');
    return `<td class="px-2 py-1 text-center" data-state="${c.state}"><a href="${escape(href)}" title="${escape(title)}" `
      + `class="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-xs font-medium rounded-base border hover:underline ${cls}">${label}`
      + `<span class="sr-only">: ${escape(row.short)}, ${escape(data.labels[col])}</span></a></td>`;
  }
  function renderMatrix(show) {
    $('matrix-head').innerHTML = `<tr><th scope="col" class="px-3 py-3 font-medium">${say('Feature')}</th>${data.columns
      .map((c) => `<th scope="col" class="px-2 py-3 text-center font-medium">${escape(data.labels[c])}</th>`).join('')}</tr>`;
    const rows = data.rows.filter((r) => show === 'all' || data.columns.some((c) => r.cells[c].state === show));
    $('matrix-body').innerHTML = rows.map((r) => '<tr class="bg-neutral-primary-soft border-b border-default last:border-b-0">'
      + `<th scope="row" class="px-3 py-1 font-medium text-heading whitespace-nowrap"><a class="inline-flex min-h-11 items-center hover:underline" `
      + `href="#feature-${escape(r.id)}">${escape(r.short)}</a></th>${data.columns.map((c) => cellHtml(r, c)).join('')}</tr>`).join('');
    const n = (s) => data.rows.reduce((a, r) => a + data.columns.filter((c) => r.cells[c].state === s).length, 0);
    $('matrix-summary').textContent = say('{1} of {2} features shown · {3} cells hold, {4} do not apply, {5} gaps',
      rows.length, data.rows.length, n('yes'), n('na'), n('gap'));
  }
  $('matrix-filter').addEventListener('change', (e) => {
    renderMatrix(e.target.value);
    setParam('show', e.target.value === 'all' ? null : e.target.value);
  });

  // ---- theme: the Alpine toggle ($store.theme, src/theme.js) announces it; the band repaints
  document.addEventListener('dark-mode', () => paint(live.hold));

  // ---- the view the address carries
  const start = hashState().q;
  const show = ['gap', 'na'].includes(start.get('show')) ? start.get('show') : 'all';
  $('matrix-filter').value = show;
  renderMatrix(show);
  const f = parseFloat(start.get('f'));
  retune(f >= 88 && f <= 108 ? f : 98, false);
  // Reduced motion: one still band, its waterfall filled at once, and the run button to start it.
  if (reduce) for (let i = 0; i < 40; i++) frame();
  if (start.get('max') && $(start.get('max')) && document.querySelector(`[data-max="${start.get('max')}"]`)) maximize(start.get('max'), true);
  loop();
  window.WaveglassLanding = { live, topology, data, retune, renderMatrix, maximize, colour, sample, held };
})();

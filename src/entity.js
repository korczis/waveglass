// waveglass entity pages: what a page mounts on its static markup (scripts/components.mjs renders
// every fact; this adds the interaction). The charts from their props through one door to ECharts,
// each bar a link to its page; a table's filter and sort; maximize and Escape; the search over
// every page (search.json); the theme; and a notice when the site serves a newer build than this
// page. The view's state lives in the address after the hash (`#?q=…&sort=…&max=…`).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const root = document.querySelector('meta[name="waveglass-root"]').content;
  const revision = document.querySelector('meta[name="waveglass-revision"]').content;
  const dark = () => document.documentElement.classList.contains('dark');
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the validated palette (light, dark): the first slot for a series, the second for the focus
  const PALETTE = {
    light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
    dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
  };
  const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

  // ---- the address: `#?key=value`, merged, never rebuilt
  const state = () => new URLSearchParams(location.hash.slice(1).split('?')[1] || '');
  function setParam(key, value) {
    const q = state();
    if (value === null || value === '') q.delete(key); else q.set(key, value);
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + location.search + (qs ? `#?${qs}` : ''));
  }

  // ---- the one door to ECharts
  const charts = {};
  function ecInit(id) {
    const box = $(id);
    const chart = echarts.init(box, null, { renderer: 'canvas' });
    const setOption = chart.setOption.bind(chart);
    chart.setOption = (opt, ...rest) => setOption(Object.assign({
      animation: !reduce, animationDuration: 850, animationEasing: 'cubicOut', animationDurationUpdate: 380,
      aria: { enabled: true, label: { description: box.getAttribute('aria-label') } },
    }, opt), ...rest);
    new ResizeObserver(() => chart.resize()).observe(box);
    charts[id] = chart;
    return chart;
  }
  function draw(id) {
    const p = JSON.parse($(`${id}-props`).textContent);
    const pal = PALETTE[dark() ? 'dark' : 'light'];
    const muted = token('--viz-muted');
    const grid = token('--viz-grid');
    const chart = charts[id] || ecInit(id);
    chart.setOption({
      grid: { left: 56, right: 16, top: 28, bottom: 64 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: p.series.length > 1 ? { top: 0, textStyle: { color: muted } } : { show: false },
      xAxis: { type: 'category', data: p.categories, axisLabel: { color: muted, rotate: 30, interval: 0, fontSize: 11 },
        axisLine: { lineStyle: { color: grid } } },
      yAxis: { type: p.log ? 'log' : 'value', name: p.yName, nameTextStyle: { color: muted }, axisLabel: { color: muted },
        splitLine: { lineStyle: { color: grid } } },
      series: p.series.map((s, i) => ({ type: 'bar', name: s.name, stack: p.stack ? 'all' : undefined, cursor: 'pointer',
        itemStyle: { color: pal[s.slot === undefined ? i : s.slot] },
        data: s.values.map((v, j) => (j === p.highlight ? { value: v, itemStyle: { color: pal[1] } } : v)) })),
    }, { notMerge: true });
    return chart;
  }
  /** A click on a bar opens the page it stands for. */
  function openBar(id, e) {
    const p = JSON.parse($(`${id}-props`).textContent);
    if (p.hrefs && p.hrefs[e.dataIndex]) location.href = p.hrefs[e.dataIndex];
  }
  const chartIds = [...document.querySelectorAll('[data-chart]')].map((el) => el.dataset.chart);
  function drawAll() {
    for (const id of chartIds) draw(id).off('click').on('click', (e) => openBar(id, e));
  }

  // ---- tables: a filter over every cell, and a sort by any column (numbers as numbers)
  const sortKey = (td) => td.dataset.sortValue;
  function filterTable(id, text) {
    const q = text.trim().toLowerCase();
    const rows = [...$(id).tBodies[0].rows];
    let shown = 0;
    for (const tr of rows) {
      const hit = !q || tr.textContent.toLowerCase().includes(q);
      tr.hidden = !hit;
      if (hit) shown += 1;
    }
    document.querySelector(`[data-table-count="${id}"]`).textContent = `${shown} of ${rows.length} shown`;
  }
  function sortTable(id, col, dir) {
    const table = $(id);
    const body = table.tBodies[0];
    const rows = [...body.rows];
    const num = rows.every((tr) => sortKey(tr.cells[col]) !== '' && !Number.isNaN(Number(sortKey(tr.cells[col]))));
    rows.sort((a, b) => {
      const x = sortKey(a.cells[col]);
      const y = sortKey(b.cells[col]);
      return (num ? Number(x) - Number(y) : x.localeCompare(y)) * dir;
    });
    for (const tr of rows) body.appendChild(tr);
    table.querySelectorAll('th[aria-sort]').forEach((th, i) => th.setAttribute('aria-sort', i === col ? (dir > 0 ? 'ascending' : 'descending') : 'none'));
  }
  for (const input of document.querySelectorAll('[data-table-search]')) {
    const id = input.dataset.tableSearch;
    input.addEventListener('input', () => {
      filterTable(id, input.value);
      setParam('q', input.value);
    });
    for (const b of $(id).querySelectorAll('[data-sort]')) {
      b.addEventListener('click', () => {
        const col = Number(b.dataset.sort);
        const dir = b.closest('th').getAttribute('aria-sort') === 'ascending' ? -1 : 1;
        sortTable(id, col, dir);
        setParam('sort', `${id}.${col}.${dir > 0 ? 'asc' : 'desc'}`);
      });
    }
  }

  // ---- maximize: a [data-max] button fills the viewport with its frame; Escape restores
  let maxed = null;
  function maximize(id, on) {
    $(id).classList.toggle('viz-max', on);
    $(id).classList.toggle('overflow-auto', on);
    document.body.classList.toggle('overflow-hidden', on);
    maxed = on ? id : null;
    setParam('max', on ? id : null);
    if (!on) document.querySelector(`[data-max="${id}"]`).focus();
    for (const c of Object.values(charts)) c.resize();
  }
  for (const b of document.querySelectorAll('[data-max]')) {
    b.addEventListener('click', () => maximize(b.dataset.max, maxed !== b.dataset.max));
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && maxed) maximize(maxed, false);
    if (e.key === 'Escape') results.classList.add('hidden');
  });

  // ---- search over every page of the site (search.json, derived from the routes)
  const search = $('entity-search');
  const results = $('entity-search-results');
  let index = null;
  async function find(text) {
    if (!index) index = await (await fetch(`${root}search.json`)).json();
    const q = text.trim().toLowerCase();
    const hits = q ? index.filter((x) => `${x.t} ${x.k} ${x.s}`.toLowerCase().includes(q)).slice(0, 8) : [];
    results.innerHTML = hits.length ? hits.map((x) => '<li><a class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 '
      + `dark:text-gray-200 dark:hover:bg-gray-600" href="${escape(root + x.p)}"><span class="font-medium">${escape(x.t)}</span> `
      + `<span class="text-xs text-gray-600 dark:text-gray-300">${escape(x.k)}</span></a></li>`).join('')
      : `<li class="px-4 py-2 text-sm text-gray-600 dark:text-gray-300">${q ? 'Nothing matches' : 'Type to search'}</li>`;
    results.classList.toggle('hidden', !q);
    return hits;
  }
  search.addEventListener('input', () => find(search.value));

  // ---- theme
  function themeIcons() {
    $('theme-toggle-dark-icon').classList.toggle('hidden', dark());
    $('theme-toggle-light-icon').classList.toggle('hidden', !dark());
  }
  $('theme-toggle').addEventListener('click', () => {
    document.documentElement.classList.toggle('dark');
    localStorage.setItem('color-theme', dark() ? 'dark' : 'light');
    themeIcons();
    drawAll();
  });

  // ---- a newer build: the served revision.txt names another commit than this page's
  async function checkRevision() {
    const served = (await (await fetch(`${root}revision.txt`, { cache: 'no-store' })).text()).trim();
    const newer = revision !== 'dev' && served !== revision;
    $('entity-newer').classList.toggle('hidden', !newer);
    $('entity-newer').classList.toggle('flex', newer);
    return newer;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkRevision(); });

  // ---- the view the address carries
  themeIcons();
  drawAll();
  const start = state();
  const firstTable = document.querySelector('[data-table-search]');
  if (start.get('q') && firstTable) {
    firstTable.value = start.get('q');
    filterTable(firstTable.dataset.tableSearch, start.get('q'));
  }
  const sorted = /^([\w-]+)\.(\d+)\.(asc|desc)$/.exec(start.get('sort') || '');
  if (sorted && $(sorted[1])) sortTable(sorted[1], Number(sorted[2]), sorted[3] === 'asc' ? 1 : -1);
  if (start.get('max') && $(start.get('max'))) maximize(start.get('max'), true);
  window.WaveglassEntity = { ready: true, charts, find, checkRevision, sortTable, filterTable, maximize };
})();

// waveglass entity pages: what a page mounts on its static markup (scripts/components.mjs renders
// every fact; this adds the interaction). The charts from their props through one door to ECharts,
// each bar a link to its page; a table's filter and sort; maximize and Escape; the search over
// every page (search.json); the charts redrawn with the theme; and a notice when the site serves a
// newer build than this page; and a guide's figure, a model the reader drives (its controls and
// readouts in the markup, scripts/guide-render.mjs), with ECharts loaded only when the figure
// comes into view or is touched; a node graph is src/graph-figure.js's. The view's state lives in the address after the hash
// (`#?q=…&sort=…&max=…`, and a figure's controls by name).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const root = document.querySelector('meta[name="waveglass-root"]').content;
  const revision = document.querySelector('meta[name="waveglass-revision"]').content;
  const dark = () => document.documentElement.classList.contains('dark');
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { PALETTE, loadAsset, kinds: GRAPH_KINDS, mount: mountGraphFigure } = window.WaveglassGraphFigure;
  const { say } = window.WaveglassI18n;
  const lang = document.documentElement.lang;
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
    box.replaceChildren(); // drop the static burst (a device page draws one before JS) so the live figure is alone
    const chart = echarts.init(box, window.WaveglassTheme.chart, { renderer: 'canvas' });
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
    document.querySelector(`[data-table-count="${id}"]`).textContent = say('{1} of {2} shown', shown, rows.length);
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
  // a table of a few rows has no search, and every table sorts
  // a page may have several searches: the first one is `q` in the address, another's `q-<table>`
  const searches = [...document.querySelectorAll('[data-table-search]')].map((input, i) => ({ input, param: i ? `q-${input.dataset.tableSearch}` : 'q' }));
  for (const { input, param } of searches) {
    const id = input.dataset.tableSearch;
    input.addEventListener('input', () => {
      filterTable(id, input.value);
      setParam(param, input.value);
    });
  }
  for (const { dataset: { table: id } } of document.querySelectorAll('[data-table]')) {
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
    for (const g of graphs) if (g.frame.id === id) g.resize();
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
    // one answer for all that wait for it, so that what was typed last is shown last
    index = index || fetch(`${root}${lang === 'en' ? '' : `${lang}/`}search.json`).then((r) => r.json()).catch((e) => { index = null; throw e; });
    const pages = await index;
    const q = text.trim().toLowerCase();
    const hits = q ? pages.filter((x) => `${x.t} ${x.k} ${x.s}`.toLowerCase().includes(q)).slice(0, 8) : [];
    results.innerHTML = hits.length ? hits.map((x) => '<li><a class="flex min-h-11 items-center gap-2 px-4 text-sm text-heading '
      + `hover:bg-neutral-tertiary-medium" href="${escape(root + x.p)}"><span class="font-medium">${escape(x.t)}</span> `
      + `<span class="text-xs text-body">${escape(x.k)}</span></a></li>`).join('')
      : `<li class="px-4 py-2 text-sm text-body">${q ? say('Nothing matches') : say('Type to search')}</li>`;
    results.classList.toggle('hidden', !q);
    return hits;
  }
  search.addEventListener('input', () => find(search.value));

  // ---- a guide's figure: ECharts on use, the controls in the address, a node a link
  const loadEcharts = () => (window.echarts ? Promise.resolve() : loadAsset(root, 'echarts.min.js'));
  const pal = () => PALETTE[dark() ? 'dark' : 'light'];
  const axis = (extra) => Object.assign({ nameTextStyle: { color: token('--viz-muted') }, axisLabel: { color: token('--viz-muted') },
    axisLine: { lineStyle: { color: token('--viz-grid') } }, splitLine: { lineStyle: { color: token('--viz-grid') } } }, extra);
  // a seeded Gaussian (mulberry32), so a figure draws the same noise for the same settings
  function gauss(seed) {
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
  }
  /** An FFT in place (radix 2), as the spectrum takes it. */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len / 2;
      for (let k = 0; k < half; k++) {
        const wr = Math.cos((-2 * Math.PI * k) / len);
        const wi = Math.sin((-2 * Math.PI * k) / len);
        for (let i = k; i < n; i += len) {
          const xr = re[i + half] * wr - im[i + half] * wi;
          const xi = re[i + half] * wi + im[i + half] * wr;
          re[i + half] = re[i] - xr; im[i + half] = im[i] - xi; re[i] += xr; im[i] += xi;
        }
      }
    }
  }
  const blackmanHarris = (i, n) => 0.35875 - 0.48829 * Math.cos((2 * Math.PI * i) / (n - 1))
    + 0.14128 * Math.cos((4 * Math.PI * i) / (n - 1)) - 0.01168 * Math.cos((6 * Math.PI * i) / (n - 1));
  // the protocol host (native/rhai), loaded with the figure that asks it
  let host;
  const loadHost = () => { host = host || loadAsset(root, 'bands.js').then(() => fetch(`${root}app/rhai.wasm`)).then((r) => r.arrayBuffer())
    .then((b) => window.WaveglassBands.interpreter(b)).catch((e) => { host = null; throw e; }); return host; };
  // a lab: the arithmetic the labs share, then its own model (src/labs/)
  const loadLab = (f) => Promise.all(['labs/kit.js', ...(f.props.uses || [])].map((x) => loadAsset(root, x))).then(() => loadAsset(root, `labs/${f.props.lab}.js`)).then(() => window.WaveglassLabs[f.props.lab]).then((lab) => (f.props.given ? lab.of(f.props.given) : lab));
  // the waves of the knowledge base (native/waves) and their drawing (src/wave.js), loaded with the figure
  let waves;
  const loadWaves = () => { waves = waves || loadAsset(root, 'wave.js').then(() => fetch(`${root}assets/waves.wasm`)).then((r) => r.arrayBuffer())
    .then((b) => WebAssembly.instantiate(b, {})).then((m) => m.instance.exports).catch((e) => { waves = null; throw e; }); return waves; };
  const NEEDS = { frame: loadHost, wave: loadWaves, lab: loadLab };
  /** The bits fields of these widths take, one after another: [from, to]. */
  const spansOf = (widths) => widths.map((w, i) => { const from = widths.slice(0, i).reduce((a, b) => a + b, 0); return [from, from + w]; });
  /** A gap in the `i`th row of a burst, another bit's in each: a row is `row` runs from `start` on, its bits from its run `from` on. */
  const gapOf = (row, from, start, i) => start + (from | 1) + 2 * (i % Math.floor((row - from) / 2));
  /** The frequency of bin `k` of `n`, in bins from the middle. */
  const binOf = (n, k) => ((k + n / 2) % n) - n / 2;
  /** The widest of a radio's filters that is no wider than `most`, else its narrowest. */
  const filterOf = (most, filters) => filters.filter((x) => x <= most).pop() || filters[0];
  /** A drawing whose two axes share a scale is drawn again when its box has another shape. */
  function keepSquare(f, chart) {
    const shape = () => `${chart.getWidth()}x${chart.getHeight()}`;
    if (!f.shape) new ResizeObserver(() => { if (shape() !== f.shape) drawFigure(f); }).observe(f.box);
    f.shape = shape();
  }
  const FIGURES = {
    // the wave of a modulation or a signal, from its record
    wave(p, s, chart, f, wasm) {
      const W = window.WaveglassWave;
      const d = W.ask(wasm, W.set(p.wave, s), Number(s.snr));
      chart.setOption(W.option(d, { ...p, kind: p.wave.kind }, { colours: pal(), ink: token('--viz-ink'), muted: token('--viz-muted'), grid: token('--viz-grid') },
        { width: chart.getWidth(), height: chart.getHeight() }), { notMerge: true });
      return W.read(d, p.hertz);
    },
    // a device's frame: its first row on the air, and what the decoder makes of the whole burst
    frame(p, s, chart, f, ask) {
      const record = JSON.parse(p.record);
      const values = Object.fromEntries(record.fields.filter((x) => x.name).map((x) => [x.name, typeof s[x.name] === 'boolean' ? s[x.name] : Number(s[x.name])]));
      const sent = ask.call({ op: 'encode', record, values }).ok;
      const { rows, row, at } = sent; // where its rows and bits stand, whatever its coding
      const slow = 1 + Number(s.clock) / 100;
      const runs = sent.runs.map((x) => x * slow);
      let from = 0; // the run the first bit stands in
      for (let us = 0; us + sent.runs[from] <= at[0]; from += 1) us += sent.runs[from];
      for (let i = 0; i < Number(s.lost); i++) runs[gapOf(row, from, rows[i], i)] *= 9; // one gap of the row, each time another
      const [got] = ask.call({ op: 'decode', records: [record], burst: { runs } }).ok;
      const c = pal();
      const first = [];
      let t = 0;
      runs.slice(0, row).forEach((x, i) => { first.push([t, i % 2 ? 0 : 1]); t += x / 1000; first.push([t, i % 2 ? 0 : 1]); });
      const spans = spansOf(record.fields.map((x) => x.bits));
      const areas = record.fields.map((x, i) => [{ name: x.name ? p.names[x.name].label : '', xAxis: (at[spans[i][0]] * slow) / 1000, itemStyle: { color: x.name ? c[i % c.length] : token('--viz-grid'), opacity: 0.16 } }, { xAxis: (at[spans[i][1]] * slow) / 1000 }]);
      chart.setOption({
        grid: { left: 40, right: 16, top: 40, bottom: 64 },
        tooltip: { trigger: 'axis', valueFormatter: (v) => (v ? say('on') : say('off')) },
        dataZoom: [{ type: 'slider', height: 20, bottom: 8 }],
        xAxis: axis({ type: 'value', name: 'ms', max: Math.ceil(t) }),
        yAxis: axis({ type: 'value', min: 0, max: 1.2, interval: 1, axisLabel: { show: false } }),
        series: [{ type: 'line', name: say('carrier'), data: first, showSymbol: false, lineStyle: { width: 1.5, color: c[0] }, itemStyle: { color: c[0] }, areaStyle: { opacity: 0.25 },
          markArea: { silent: true, label: { color: token('--viz-ink'), position: 'top', fontSize: 11, overflow: 'truncate' }, data: areas } }],
      }, { notMerge: true });
      const tell = (name) => {
        const v = got.values[name];
        const { label, unit } = p.names[name];
        return `${label}: ${typeof v === 'boolean' ? (v ? say('yes') : say('no')) : v}${unit ? ` ${unit}` : ''}`;
      };
      return { raw: sent.raw, rows: got ? String(got.count) : say('fewer than {1}', (record.checks.find((x) => x.kind === 'agree') || { times: 1 }).times),
        reading: got ? Object.keys(p.names).map(tell).join(' · ') : say('nothing: the frame is not proven, so no reading is shown') };
    },
    // a lab of an article: its own model and drawing, and which of its tasks these settings solve
    lab(p, s, chart, f, lab) {
      const own = Object.fromEntries(Object.entries(s).map(([k, v]) => [k.slice(p.lab.length + 1), v]));
      const d = lab.run(own);
      chart.setOption(lab.option(d, own, { axis: (x) => axis({ type: 'value', ...x }), say, color: pal(), ink: token('--viz-ink'), muted: token('--viz-muted'),
        width: chart.getWidth(), height: chart.getHeight(), ramp: window.WaveglassRamp && window.WaveglassRamp.RAMPS[document.documentElement.classList.contains('dark') ? 'dark' : 'light'] }), { notMerge: true });
      if (lab.square) keepSquare(f, chart);
      for (const task of f.frame.querySelectorAll('[data-lab-task]:not([data-found])')) {
        if (!lab.tasks[task.dataset.labTask].done(d.num, own)) continue;
        task.dataset.found = '';
        task.querySelector('output').textContent = say('Found');
        task.querySelector('details').open = true;
      }
      return d.out;
    },
    // an FM signal at the receiver's channel rate: its IQ, the discriminator's reading, its spectrum
    fm(p, s, chart) {
      const n = p.n;
      const dev = Number(s.dev) * 1e3;
      const tone = Number(s.tone);
      const sigma = 10 ** (-Number(s.snr) / 20) / Math.SQRT2;
      const g = gauss(1);
      const re = new Float64Array(n);
      const im = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const phase = (dev / tone) * Math.sin((2 * Math.PI * tone * i) / p.fs);
        re[i] = Math.cos(phase) + sigma * g();
        im[i] = Math.sin(phase) + sigma * g();
      }
      const sent = [];
      const read = [];
      for (let i = 1; i < n; i++) {
        const t = (i / p.fs) * 1e3;
        sent.push([t, (dev / 1e3) * Math.cos((2 * Math.PI * tone * i) / p.fs)]);
        read.push([t, (Math.atan2(im[i] * re[i - 1] - re[i] * im[i - 1], re[i] * re[i - 1] + im[i] * im[i - 1]) * p.fs) / (2 * Math.PI) / 1e3]);
      }
      const wr = Array.from(re, (v, i) => v * blackmanHarris(i, n));
      const wi = Array.from(im, (v, i) => v * blackmanHarris(i, n));
      fft(wr, wi);
      const power = wr.map((v, i) => v * v + wi[i] * wi[i]);
      const top = Math.max(...power);
      const spectrum = power.map((v, k) => [binOf(n, k) * (p.fs / n) / 1e3, Math.max(-100, 10 * Math.log10(v / top + 1e-12))])
        .sort((a, b) => a[0] - b[0]);
      const carson = (2 * (dev + tone)) / 1e3;
      const w = chart.getWidth();
      const h = chart.getHeight();
      const side = Math.min(h * 0.4, w * 0.34);
      const c = pal();
      chart.setOption({
        legend: { top: 0, textStyle: { color: token('--viz-muted') }, data: [say('sent'), say('read'), say('spectrum')] },
        tooltip: { trigger: 'axis' },
        grid: [{ left: 36, top: 36, width: side, height: side }, { left: side + 96, right: 16, top: 36, height: side },
          { left: 52, right: 16, top: side + 92, bottom: 36 }],
        xAxis: [axis({ gridIndex: 0, min: -2, max: 2, name: 'I' }), axis({ gridIndex: 1, min: 0, max: (n / p.fs) * 1e3, name: 'ms' }),
          axis({ gridIndex: 2, min: -p.fs / 2e3, max: p.fs / 2e3, name: 'kHz' })],
        yAxis: [axis({ gridIndex: 0, min: -2, max: 2, name: 'Q' }), axis({ gridIndex: 1, name: 'kHz' }), axis({ gridIndex: 2, min: -100, max: 0, name: 'dB' })],
        series: [
          { type: 'scatter', xAxisIndex: 0, yAxisIndex: 0, symbolSize: 2, silent: true, itemStyle: { color: c[0] },
            data: Array.from({ length: n / 2 }, (_, i) => [re[2 * i], im[2 * i]]) },
          { type: 'line', name: say('sent'), xAxisIndex: 1, yAxisIndex: 1, showSymbol: false, lineStyle: { width: 1, type: 'dashed', color: c[3] }, itemStyle: { color: c[3] }, data: sent },
          { type: 'line', name: say('read'), xAxisIndex: 1, yAxisIndex: 1, showSymbol: false, lineStyle: { width: 1, color: c[1] }, itemStyle: { color: c[1] }, data: read },
          { type: 'line', name: say('spectrum'), xAxisIndex: 2, yAxisIndex: 2, showSymbol: false, lineStyle: { width: 1, color: c[0] }, itemStyle: { color: c[0] },
            areaStyle: { opacity: 0.12 }, data: spectrum,
            markArea: { silent: true, itemStyle: { color: c[2], opacity: 0.15 }, label: { color: token('--viz-ink'), formatter: 'Carson' },
              data: [[{ xAxis: -carson / 2 }, { xAxis: carson / 2 }]] } },
        ],
      }, { notMerge: true });
      return { beta: (dev / tone).toFixed(2), carson: `${carson.toFixed(1)} kHz`, rbw: `${Math.round(p.fs / n)} Hz` };
    },
    // the front end's gains, and the widths that follow from the rate
    gain(p, s, chart, f) {
      const src = p.sources[s.src];
      const select = f.frame.querySelector('[data-fig-control="rate"]');
      for (const o of select.options) o.disabled = !src.rates.includes(Number(o.value));
      if (select.selectedOptions[0].disabled) {
        select.value = String(p.rate);
        setParam('rate', select.value);
      }
      const rate = Number(select.value);
      const fftSize = Number(s.fft);
      const amp = s.amp ? p.amp_db : 0;
      const filter = src.filters ? filterOf(rate * src.bandwidth, src.filters) : rate * src.bandwidth;
      const mhz = (hz) => Math.round(hz / 1e4) / 100;
      const c = pal();
      chart.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 0, textStyle: { color: token('--viz-muted') } },
        grid: [{ left: 96, right: 24, top: 36, height: '28%' }, { left: 96, right: 24, bottom: 28, height: '40%' }],
        xAxis: [axis({ gridIndex: 0, max: p.lna.max + p.vga.max + p.amp_db, name: 'dB' }), axis({ gridIndex: 1, name: 'MHz' })],
        yAxis: [axis({ gridIndex: 0, type: 'category', data: [say('gain')] }),
          axis({ gridIndex: 1, type: 'category', data: [say('span'), say('filter'), say('channels'), say('receiver')] })],
        series: [['LNA', Number(s.lna), 0], ['VGA', Number(s.vga), 3], [say('RF amp'), amp, 1]].map(([name, v, slot]) => ({ type: 'bar', name, stack: 'gain',
          xAxisIndex: 0, yAxisIndex: 0, itemStyle: { color: c[slot] }, data: [v] })).concat([{ type: 'bar', name: say('width'), xAxisIndex: 1, yAxisIndex: 1,
          itemStyle: { color: c[2] }, label: { show: true, position: 'right', color: token('--viz-ink'), formatter: '{c} MHz' },
          data: [mhz(rate), mhz(filter), mhz(rate * p.listen * 2), mhz(p.channel)] }]),
      }, { notMerge: true });
      return { total: `${Number(s.lna) + Number(s.vga) + amp} dB`, rbw: `${(rate / fftSize / 1e3).toFixed(2)} kHz`,
        merged: say('{1} FFT bins', Math.max(1, fftSize / p.bins)), filter: `${(filter / 1e6).toFixed(2)} MHz`,
        listen: `±${((rate * p.listen) / 1e6).toFixed(2)} MHz`, decimation: `${rate / p.channel}x` };
    },
  };
  // a node graph drives itself (src/graph-figure.js); the rest are ECharts models, driven below
  const isGraph = (box) => GRAPH_KINDS.includes(box.dataset.figure);
  const graphs = [...document.querySelectorAll('[data-figure]')].filter(isGraph).map((box) => mountGraphFigure(box, { root, start: state(), setParam }));
  const figures = [...document.querySelectorAll('[data-figure]')].filter((box) => !isGraph(box)).map((box) => ({ box, id: box.id, kind: box.dataset.figure,
    frame: $(`${box.id}-frame`), props: JSON.parse($(`${box.id}-props`).textContent), mounted: false }));
  const controlsOf = (f, name) => [...f.frame.querySelectorAll('[data-fig-control]')].filter((c) => !name || c.dataset.figControl === name);
  function readControls(f) {
    const s = {};
    for (const c of controlsOf(f)) {
      if (c.type === 'checkbox') s[c.dataset.figControl] = c.checked;
      else if (c.type !== 'radio' || c.checked) s[c.dataset.figControl] = c.value;
    }
    return s;
  }
  /** A control set from the address, when it can take the value; otherwise it keeps its own. */
  function writeControl(f, name, value) {
    const cs = controlsOf(f, name);
    for (const c of cs) {
      if (c.type === 'checkbox') c.checked = value === '1';
      else if (c.type === 'radio') c.checked = cs.some((x) => x.value === value) ? c.value === value : c.checked;
      else if (c.tagName === 'SELECT') c.value = [...c.options].some((o) => o.value === value) ? value : c.value;
      else if (Number.isFinite(Number(value))) c.value = value;
    }
  }
  async function drawFigure(f) {
    const [need] = await Promise.all([NEEDS[f.kind] && NEEDS[f.kind](f), loadEcharts()]);
    const chart = charts[f.id] || ecInit(f.id);
    if (!f.mounted) chart.on('click', (e) => { if (e.data && e.data.href) location.href = e.data.href; });
    f.mounted = true;
    const s = readControls(f);
    for (const o of f.frame.querySelectorAll('[data-fig-val]')) o.textContent = `${s[o.dataset.figVal]}${o.dataset.unit}`;
    const out = FIGURES[f.kind](f.props, s, chart, f, need);
    for (const [k, v] of Object.entries(out)) f.frame.querySelector(`[data-fig-out="${k}"]`).textContent = v;
    f.box.dataset.drawn = String(Number(f.box.dataset.drawn || 0) + 1);
    return out;
  }
  for (const f of figures) {
    for (const c of controlsOf(f)) {
      c.addEventListener(c.type === 'range' ? 'input' : 'change', () => {
        const v = readControls(f)[c.dataset.figControl];
        setParam(c.dataset.figControl, c.type === 'checkbox' ? (v ? '1' : '0') : v);
        drawFigure(f);
      });
    }
  }
  // a task's "Show me": its settings put into the controls and the address
  for (const f of figures.filter((x) => x.kind === 'lab')) {
    for (const b of f.frame.querySelectorAll('[data-lab-solve]')) {
      b.addEventListener('click', async () => {
        const lab = await loadLab(f);
        for (const [k, v] of Object.entries(lab.tasks[b.dataset.labSolve].solution)) {
          writeControl(f, `${f.props.lab}.${k}`, String(v));
          setParam(`${f.props.lab}.${k}`, String(v));
        }
        await drawFigure(f);
        f.frame.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      });
    }
  }
  const nearView = new IntersectionObserver((entries) => {
    for (const x of entries.filter((y) => y.isIntersecting)) {
      nearView.unobserve(x.target);
      drawFigure(figures.find((f) => f.frame === x.target));
    }
  }, { rootMargin: '200px 0px' });

  // ---- theme: the Alpine toggle ($store.theme, src/theme.js) announces it; the charts redraw
  document.addEventListener('dark-mode', () => {
    drawAll();
    for (const f of figures.filter((x) => x.mounted)) drawFigure(f);
  });

  // ---- a newer build: the served revision.txt names another commit than this page's
  async function checkRevision() {
    const answer = await fetch(`${root}revision.txt`, { cache: 'no-store' });
    const newer = answer.ok && revision !== 'dev' && (await answer.text()).trim() !== revision; // an error page names no build
    $('entity-newer').classList.toggle('hidden', !newer);
    $('entity-newer').classList.toggle('flex', newer);
    return newer;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkRevision(); });

  // ---- the page of the API: Swagger UI, loaded where it stands
  if (document.querySelector('[data-explorer]')) loadAsset(root, 'explorer.js').then(() => window.WaveglassExplorer.mount({ root, loadAsset }));

  // ---- the view the address carries
  drawAll();
  const start = state();
  for (const { input, param } of searches) {
    if (!start.get(param)) continue;
    input.value = start.get(param);
    filterTable(input.dataset.tableSearch, input.value);
  }
  const sorted = /^([\w-]+)\.(\d+)\.(asc|desc)$/.exec(start.get('sort') || '');
  // an address can be older than the page: a column or a frame that is not there is passed over
  if (sorted && $(sorted[1]) && $(sorted[1]).querySelector(`[data-sort="${sorted[2]}"]`)) sortTable(sorted[1], Number(sorted[2]), sorted[3] === 'asc' ? 1 : -1);
  for (const f of figures) {
    for (const name of new Set(controlsOf(f).map((c) => c.dataset.figControl))) if (start.has(name)) writeControl(f, name, start.get(name));
    nearView.observe(f.frame);
  }
  if ([...document.querySelectorAll('[data-max]')].some((b) => b.dataset.max === start.get('max'))) maximize(start.get('max'), true);
  window.WaveglassEntity = { ready: true, charts, find, checkRevision, sortTable, filterTable, maximize, figures: [...figures, ...graphs], drawFigure, loadEcharts,
    models: { fft, spansOf, gapOf, binOf, filterOf } };
})();

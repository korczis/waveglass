// README figures, derived at build time from the repository's own simulator and stations, so the
// pictures in the README are the same model the page and CI run. ECharts server-side rendering,
// SVG out, deterministic (seeded simulator).
//
//   node scripts/figures.mjs           write docs/figures/*.svg
//   node scripts/figures.mjs --check   exit 1 when a committed figure differs from a fresh one
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as echarts from 'echarts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/figures');
const check = process.argv.includes('--check');

// Load the browser simulator as the page does (an IIFE that sets window.WaveglassDemo).
const window = {};
new Function('window', readFileSync(join(root, 'src/demo.js'), 'utf8'))(window);
const { synthSpectrum, findPeaks, rng, DEFAULTS } = window.WaveglassDemo;
const stations = JSON.parse(readFileSync(join(root, 'sim/stations.json'), 'utf8')).stations;

const INK = '#111827';
const MUTED = '#6b7280';
const GRID = '#e5e7eb';
const SERIES = '#2a78d6';
const ACCENT = '#eb6834';
const LISTEN = '#1baf7a';

function spectrumFigure(centre, title, listen, mode) {
  const p = { ...DEFAULTS, freq: centre, rate: 8e6, mode };
  const r = rng(7);
  // Average a few frames, as the page's peak finder sees them.
  let acc = null;
  for (let k = 0; k < 8; k++) {
    const db = synthSpectrum(stations, p, 1024, r);
    acc = acc ? acc.map((v, i) => Math.max(v, db[i])) : db;
  }
  const { peaks } = findPeaks(acc, p.freq, p.rate);
  const lo = (p.freq - p.rate / 2) / 1e6;
  const step = p.rate / 1024 / 1e6;
  const named = new Map(stations.map((s) => [s.mhz, s.name]));
  const label = (hz) => {
    let best = null;
    for (const [m, n] of named) if (Math.abs(m * 1e6 - hz) < 150e3) best = n;
    return best || (hz / 1e6).toFixed(2);
  };
  const half = { wfm: 0.1, nfm: 0.00625, am: 0.005 }[mode];
  return {
    animation: false,
    backgroundColor: '#ffffff',
    title: { text: title, left: 16, top: 10, textStyle: { color: INK, fontSize: 15, fontWeight: 600, fontFamily: 'Inter, sans-serif' } },
    grid: { left: 64, right: 28, top: 64, bottom: 48 },
    xAxis: { type: 'value', min: lo, max: lo + p.rate / 1e6, name: 'MHz', nameLocation: 'middle', nameGap: 28, nameTextStyle: { color: MUTED },
      axisLabel: { color: MUTED, formatter: (v) => v.toFixed(1) }, axisLine: { lineStyle: { color: GRID } }, splitLine: { lineStyle: { color: GRID } } },
    yAxis: { type: 'value', min: -95, max: -15, name: 'dBFS', nameTextStyle: { color: MUTED },
      axisLabel: { color: MUTED }, splitLine: { lineStyle: { color: GRID } } },
    series: [
      { type: 'line', showSymbol: false, data: acc.map((v, i) => [lo + step * (i + 0.5), v]),
        lineStyle: { width: 1.2, color: SERIES }, areaStyle: { color: SERIES, opacity: 0.12, origin: 'start' },
        markArea: listen ? { silent: true, itemStyle: { color: LISTEN, opacity: 0.2 },
          data: [[{ xAxis: listen - half }, { xAxis: listen + half }]] } : undefined,
        markLine: listen ? { silent: true, symbol: 'none', lineStyle: { color: LISTEN, width: 2 },
          label: { formatter: mode.toUpperCase(), color: LISTEN }, data: [{ xAxis: listen }] } : undefined },
      { type: 'scatter', symbolSize: 9, itemStyle: { color: ACCENT }, data: peaks.map((q) => [q.hz / 1e6, q.db]),
        label: { show: true, position: 'top', color: INK, fontSize: 11, formatter: (q) => label(q.value[0] * 1e6) },
        labelLayout: { hideOverlap: true } },
    ],
  };
}

const FIGURES = {
  'spectrum-fm.svg': spectrumFigure(98e6, 'Simulated FM broadcast band, 98 MHz ± 4 MHz, listening to 99.1 MHz (WFM)', 99.1, 'wfm'),
  'spectrum-uhf.svg': spectrumFigure(446.5e6, 'Simulated UHF, 446.5 MHz ± 4 MHz, listening to a PMR446 channel (NFM)', 446.05625, 'nfm'),
};

mkdirSync(outDir, { recursive: true });
let stale = 0;
for (const [name, option] of Object.entries(FIGURES)) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 960, height: 360 });
  chart.setOption(option);
  const svg = chart.renderToSVGString() + '\n';
  chart.dispose();
  const file = join(outDir, name);
  if (check) {
    let old = '';
    try { old = readFileSync(file, 'utf8'); } catch { /* missing counts as stale */ }
    if (old !== svg) { console.error(`stale: docs/figures/${name} (run: node scripts/figures.mjs)`); stale += 1; }
  } else {
    writeFileSync(file, svg);
    console.log(`docs/figures/${name} ${(svg.length / 1024).toFixed(0)} KiB`);
  }
}
process.exit(stale ? 1 : 0);

// README figures, derived at build time from the repository's own simulator and stations, so the
// pictures in the README are the same model the page and CI run. ECharts server-side rendering,
// SVG out, deterministic (seeded simulator).
//
//   node scripts/figures.mjs           write docs/figures/*.svg
//   node scripts/figures.mjs --check   exit 1 when a committed figure differs from a fresh one
//
// What each figure reads:
//   hero.svg           src/demo.js (synthSpectrum, rng) over sim/stations.json, 88-108 MHz
//   spectrum-*.svg     the same, one 8 MHz span each
//   fm-multiplex.svg   the 99.1 MHz station's declaration and native/sim.rs's multiplex
//                      (pilot and RDS levels, RDS groups), synthesised here and put through an FFT
//   rds-group.svg      one RDS group of that station, check words from native/rds_code.rs's generator
//   deemphasis.svg     the de-emphasis choices in server/openapi.json, their response and the
//                      noise L-R adds over mono, from the f^2 noise of an FM discriminator
//   README.md          the existence matrix (scripts/existence.mjs), the guides and every entity page
//                      (scripts/routes.mjs, through its link function), each between its markers
//   docs/reference.md  the commands, settings, routes, tools, scripts and suites, and the lists of the
//                      decisions and the rules in .ai/repo (regions() of scripts/markdown.mjs)
import { constant, find } from './rust.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as echarts from 'echarts';
import { markdownTable, matrix } from './existence.mjs';
import { loadArticles } from './guides.mjs';
import { writeReferences } from './papers.mjs';
import { listed } from './listed.mjs';
import { filled, regions } from './markdown.mjs';
import { markdownGuides, markdownIndex, routes } from './routes.mjs';
import '../src/bands.js';
import '../src/profiles.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/figures');
const check = process.argv.includes('--check');

// Load the browser simulator as the page does (an IIFE that sets window.WaveglassDemo).
const window = {};
new Function('window', readFileSync(join(root, 'src/demo.js'), 'utf8'))(window);
const { synthSpectrum, findPeaks, rng, DEFAULTS } = window.WaveglassDemo;
const receivers = globalThis.WaveglassProfiles.of(JSON.parse(readFileSync(join(root, 'server/profiles.json'), 'utf8')).registry.profiles);
const stations = JSON.parse(readFileSync(join(root, 'sim/stations.json'), 'utf8')).stations;
const openapi = JSON.parse(readFileSync(join(root, 'server/openapi.json'), 'utf8'));

const INK = '#111827';
const MUTED = '#6b7280';
const GRID = '#e5e7eb';
const SERIES = '#2a78d6';
const ACCENT = '#eb6834';
const LISTEN = '#1baf7a';
const FONT = 'Inter, -apple-system, Segoe UI, Helvetica, Arial, sans-serif';
const TITLE = { color: INK, fontSize: 15, fontWeight: 600, fontFamily: FONT };
const SUB = { color: MUTED, fontSize: 12, fontFamily: FONT };

// The simulator's own constants, so the figures follow it.
const [PILOT_HZ, PILOT_LEVEL, RDS_LEVEL] = ['PILOT', 'PILOT_LEVEL', 'RDS_LEVEL'].map((name) => constant(root, 'native/sim.rs', name));
const [RDS_POLY, RDS_OFFSETS] = ['POLY', 'OFFSETS'].map((name) => constant(root, 'native/rds_code.rs', name));
const RDS_NO_AF = Number(find(root, 'native/rds_code.rs', /(0x[0-9A-F]{4}), pair\(&ps/, 'block C of group 0A')[1]);
const RDS_BITRATE = PILOT_HZ / 16;
const AUDIO_BAND = 15e3; // the broadcast audio band, so L+R is 0-15 kHz and L-R 38 kHz +/- 15 kHz
// where the receiver reads the noise for the high blend, above the multiplex (kHz)
const NOISE_KHZ = [64, 96];
const stereoStation = stations.find((s) => s.pilot && s.rds && 'right_tone_hz' in s);

// Every figure sits on a white rounded card, so it reads in GitHub's dark theme as in its light.
function card(option, width, height) {
  const back = { type: 'rect', z: -100, silent: true,
    shape: { x: 0, y: 0, width, height, r: 14 }, style: { fill: '#ffffff', stroke: GRID } };
  return { option: { animation: false, textStyle: { fontFamily: FONT }, ...option,
    graphic: [back, ...(option.graphic || [])] }, width, height };
}

const axisX = (extra) => ({ type: 'value', nameLocation: 'middle', nameGap: 28,
  nameTextStyle: { color: MUTED }, axisLabel: { color: MUTED },
  axisLine: { lineStyle: { color: GRID } }, splitLine: { lineStyle: { color: GRID } }, ...extra });
const axisY = (extra) => ({ type: 'value', nameTextStyle: { color: MUTED },
  axisLabel: { color: MUTED }, splitLine: { lineStyle: { color: GRID } }, ...extra });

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
  const half = receivers.get(mode).presentation.occupied / 2e6;
  return card({
    title: { text: title, left: 16, top: 10, textStyle: TITLE },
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
  }, 960, 360);
}

// ---- A PNG with no dependency: 8-bit palette, stored (uncompressed) deflate blocks, so its bytes
// are the same under every zlib and every Node.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const u32 = (v) => Buffer.from([v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const chunk = (type, data) => {
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  return Buffer.concat([u32(data.length), td, u32(crc32(td))]);
};
function storedZlib(raw) {
  const parts = [Buffer.from([0x78, 0x01])];
  for (let at = 0; at < raw.length; at += 65535) {
    const piece = raw.subarray(at, at + 65535);
    const n = piece.length;
    const last = at + 65535 >= raw.length ? 1 : 0;
    parts.push(Buffer.from([last, n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255]), piece);
  }
  let a = 1;
  let b = 0;
  for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521; }
  parts.push(u32(((b << 16) | a) >>> 0));
  return Buffer.concat(parts);
}
function palettePng(width, rows, palette) {
  const raw = Buffer.alloc((width + 1) * rows.length);
  rows.forEach((row, y) => {
    raw[y * (width + 1)] = 0; // filter: none
    row.forEach((v, x) => { raw[y * (width + 1) + 1 + x] = v; });
  });
  const head = Buffer.concat([u32(width), u32(rows.length), Buffer.from([8, 3, 0, 0, 0])]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', storedZlib(raw)),
    chunk('IEND', Buffer.alloc(0))]);
}
// The waterfall's colour map: 256 steps through the README's palette, dark for the noise.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const STOPS = [[0, '#0b1020'], [0.3, '#1e3a8a'], [0.55, SERIES], [0.75, LISTEN], [0.9, ACCENT],
  [1, '#fff4e0']];
const WATERFALL = Array.from({ length: 256 }, (_, i) => {
  const t = i / 255;
  const k = STOPS.findIndex(([s]) => s >= t);
  const [s0, c0] = STOPS[Math.max(0, k - 1)];
  const [s1, c1] = STOPS[k];
  const f = s1 > s0 ? (t - s0) / (s1 - s0) : 0;
  return hex(c0).map((v, j) => Math.round(v + (hex(c1)[j] - v) * f));
});

// The opening figure: the whole FM band (20 MS/s around 98 MHz), its spectrum and a waterfall of
// seeded frames, as the page shows them.
function heroFigure() {
  const p = { ...DEFAULTS, freq: 98e6, rate: 20e6, mode: 'wfm' };
  const r = rng(7);
  const frames = Array.from({ length: 72 }, () => synthSpectrum(stations, p, 1024, r));
  const peak = frames.slice(0, 8).reduce((acc, db) => acc.map((v, i) => Math.max(v, db[i])));
  const { peaks } = findPeaks(peak, p.freq, p.rate);
  const lo = (p.freq - p.rate / 2) / 1e6;
  const step = p.rate / 1024 / 1e6;
  const [floorDb, topDb] = [-74, -20];
  const rows = frames.map((db) => Array.from({ length: 512 }, (_, x) => {
    const v = Math.max(db[2 * x], db[2 * x + 1]);
    return Math.max(0, Math.min(255, Math.round((v - floorDb) / (topDb - floorDb) * 255)));
  }));
  const png = palettePng(512, rows, WATERFALL).toString('base64');
  const W = 960;
  const [left, right, top, specH, gap, fallH] = [64, 28, 84, 190, 40, 150];
  const near = (hz) => stations.find((s) => Math.abs(s.mhz * 1e6 - hz) < 150e3);
  const listen = stereoStation.mhz;
  return card({
    title: { text: 'waveglass: the simulated FM band, 88-108 MHz, spectrum and waterfall',
      subtext: `${stations.filter((s) => s.kind === 'fm').length} invented stations from `
        + `sim/stations.json, listening to ${listen} MHz (WFM, stereo, RDS)`,
      left: 16, top: 10, textStyle: TITLE, subtextStyle: SUB },
    grid: { left, right, top, height: specH },
    xAxis: axisX({ min: lo, max: lo + p.rate / 1e6, interval: 2, name: 'MHz', nameGap: 26 }),
    yAxis: axisY({ min: -90, max: -10, interval: 20, name: 'dBFS' }),
    series: [
      { type: 'line', showSymbol: false, data: peak.map((v, i) => [lo + step * (i + 0.5), v]),
        lineStyle: { width: 1.2, color: SERIES },
        areaStyle: { color: SERIES, opacity: 0.14, origin: 'start' },
        markArea: { silent: true, itemStyle: { color: LISTEN, opacity: 0.25 },
          data: [[{ xAxis: listen - 0.11 }, { xAxis: listen + 0.11 }]] } },
      { type: 'scatter', symbolSize: 8, itemStyle: { color: ACCENT },
        data: peaks.filter((q) => near(q.hz)).map((q) => ({ value: [q.hz / 1e6, q.db],
          label: { formatter: `${near(q.hz).mhz} MHz` } })),
        label: { show: true, position: 'top', color: INK, fontSize: 11 } },
    ],
    graphic: [
      { type: 'image', style: { image: `data:image/png;base64,${png}`, x: left,
        y: top + specH + gap, width: W - left - right, height: fallH } },
      { type: 'text', x: 22, y: top + specH + gap + fallH / 2, rotation: Math.PI / 2,
        style: { text: 'time', fill: MUTED, fontSize: 12, align: 'center',
          verticalAlign: 'middle' } },
      { type: 'text', x: W - right, y: top + specH + gap + fallH + 12,
        style: { text: 'waterfall: every row one frame of 1024 bins, newest at the top',
          fill: MUTED,
          fontSize: 11, align: 'right' } },
    ],
  }, W, top + specH + gap + fallH + 36);
}

// ---- RDS, as native/rds_code.rs encodes it (EN 62106).
function rdsCheck(word) {
  let w = word;
  for (let i = 25; i > 9; i--) if ((w >>> i) & 1) w ^= RDS_POLY << (i - 10);
  return w & 0x3ff;
}
// Groups 0A (the name, four segments) between groups 2A (the text): native/rds_code.rs groups.
function rdsGroups(cfg) {
  const pi = parseInt(cfg.pi, 16);
  const pty = cfg.pty || 0;
  const ps = cfg.ps.slice(0, 8).padEnd(8);
  const name = [0, 1, 2, 3].map((seg) => [pi, (pty << 5) | (1 << 3) | seg, RDS_NO_AF,
    (ps.charCodeAt(2 * seg) << 8) | ps.charCodeAt(2 * seg + 1)]);
  let rt = `${(cfg.rt || '').slice(0, 63)}\r`;
  rt = rt.padEnd(Math.ceil(rt.length / 4) * 4);
  const code = (s, i) => (s.charCodeAt(i) << 8) | s.charCodeAt(i + 1);
  const text = Array.from({ length: rt.length / 4 }, (_, seg) => [pi, (2 << 12) | (pty << 5) | seg,
    code(rt, 4 * seg), code(rt, 4 * seg + 2)]);
  return Array.from({ length: Math.max(4, text.length) }, (_, i) => [name[i % 4],
    text[i % text.length]]).flat();
}
const rdsBlock = (data, k) => ((data << 10) | (rdsCheck(data << 10) ^ RDS_OFFSETS[k])) >>> 0;
function rdsBits(cfg) {
  const bits = [];
  for (const group of rdsGroups(cfg)) {
    group.forEach((data, k) => {
      const block = rdsBlock(data, k);
      for (let i = 25; i >= 0; i--) bits.push((block >>> i) & 1);
    });
  }
  return bits;
}

// ---- A radix-2 FFT, in place.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

// The stereo test station's multiplex (its instantaneous frequency, a fraction of 75 kHz), as
// native/sim.rs makes it: (L+R)/2 and (L-R)/2 on 38 kHz, the pilot, RDS on 57 kHz; L the tone, R
// right_tone_hz (0: silent). Through a Blackman-Harris window and an FFT, in dB of 75 kHz.
function multiplexFigure() {
  const st = stereoStation;
  const fs = 12 * PILOT_HZ; // 228 kHz: 12 samples a pilot cycle, 192 an RDS bit
  const n = 1 << 16;
  const levels = [];
  let lvl = 0;
  for (const b of rdsBits(st.rds)) { lvl ^= b; levels.push(lvl * 2 - 1); }
  const dev = st.deviation_hz / 75e3;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    const turn = 2 * Math.PI * ((i % 12) / 12);
    const left = Math.cos(2 * Math.PI * st.tone_hz * t);
    const right = st.right_tone_hz ? Math.cos(2 * Math.PI * st.right_tone_hz * t) : 0;
    const bit = Math.floor(i / 192);
    const u = (i % 192) / 192;
    const m = dev * ((left + right) / 2 + ((left - right) / 2) * Math.sin(2 * turn))
      + PILOT_LEVEL * Math.sin(turn)
      + RDS_LEVEL * levels[bit % levels.length] * Math.sin(2 * Math.PI * u) * Math.sin(3 * turn);
    const x = 2 * Math.PI * i / (n - 1);
    const w = 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x)
      - 0.01168 * Math.cos(3 * x);
    re[i] = m * w;
    wsum += w;
  }
  fft(re, im);
  const hz = fs / n;
  const top = 100e3;
  const per = 12;
  const data = [];
  for (let k = 0; k * hz < top; k += per) {
    let best = -200;
    for (let j = k; j < k + per; j++) {
      best = Math.max(best, 20 * Math.log10((2 * Math.hypot(re[j], im[j])) / wsum + 1e-12));
    }
    data.push([Math.round(k * hz) / 1e3, Math.round(Math.max(best, -119) * 10) / 10]);
  }
  // A weak station's discriminator noise grows as f^2 (+6 dB an octave); the receiver reads it
  // above the multiplex, where no programme lives, for the high blend.
  const noise = Array.from({ length: 50 }, (_, i) => {
    const f = 2 * (i + 1);
    return [f, Math.round((-60 + 20 * Math.log10(f / 96)) * 10) / 10];
  });
  const b = AUDIO_BAND / 1e3;
  const sub = 2 * PILOT_HZ / 1e3;
  const rds = 3 * PILOT_HZ / 1e3;
  const band = (from, to, name, color, opacity) => [{ xAxis: from, name,
    itemStyle: { color, opacity } }, { xAxis: to }];
  return card({
    title: { text: `The FM multiplex of the simulated ${st.mhz} MHz station (stereo test, RDS)`,
      subtext: `Left channel only (${st.tone_hz} Hz tone, ${st.deviation_hz / 1e3} kHz deviation),`
        + ` so L+R and L-R carry the same tone; pilot at ${PILOT_HZ / 1e3} kHz,`
        + ` RDS at ${rds} kHz (${RDS_BITRATE} bit/s, biphase)`,
      left: 16, top: 10, textStyle: TITLE, subtextStyle: SUB },
    grid: { left: 64, right: 28, top: 96, bottom: 52 },
    legend: { right: 28, top: 58, itemWidth: 18, textStyle: { color: MUTED, fontSize: 11 } },
    xAxis: axisX({ min: 0, max: top / 1e3, interval: 5,
      name: 'kHz (baseband after the FM discriminator)' }),
    yAxis: axisY({ min: -120, max: 0, interval: 20, name: 'dB of 75 kHz' }),
    series: [
      { name: 'multiplex (FFT, Blackman-Harris)', type: 'line', showSymbol: false, data,
        lineStyle: { width: 1, color: SERIES }, itemStyle: { color: SERIES },
        areaStyle: { color: SERIES, opacity: 0.1, origin: 'start' },
        markArea: { silent: true, label: { color: INK, fontSize: 11, position: 'insideTop' },
          data: [band(0, b, 'L+R (mono)', LISTEN, 0.14),
            band(sub - b, sub + b, 'L-R on 38 kHz', SERIES, 0.1),
            band(rds - 2.4, rds + 2.4, 'RDS', ACCENT, 0.18),
            band(...NOISE_KHZ, 'noise read here (high blend)', MUTED, 0.1)] },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: ACCENT, type: 'dashed' },
          label: { formatter: 'pilot', color: ACCENT, position: 'end' },
          data: [{ xAxis: PILOT_HZ / 1e3 }] } },
      { name: 'noise of a weak station, as f² (level illustrative)', type: 'line',
        showSymbol: false, data: noise, lineStyle: { width: 1.5, color: ACCENT, type: 'dashed' },
        itemStyle: { color: ACCENT } },
    ],
  }, 960, 420);
}

// One RDS group 0A of the stereo test station: four 26-bit blocks, information and check word.
function rdsGroupFigure() {
  const st = stereoStation;
  const group = rdsGroups(st.rds)[0];
  const W = 960;
  const pad = 24;
  const gapX = 14;
  const cell = (W - 2 * pad - 3 * gapX) / 104;
  const y0 = 128;
  const h = 34;
  const names = ['A', 'B', 'C', 'D'];
  const roles = [`PI ${st.rds.pi}`, `group 0A, PTY ${st.rds.pty}, segment 0`, 'AF: none',
    `PS "${st.rds.ps.slice(0, 2)}"`];
  const graphic = [];
  group.forEach((data, k) => {
    const block = rdsBlock(data, k);
    const x0 = pad + k * (26 * cell + gapX);
    for (let i = 0; i < 26; i++) {
      const one = (block >>> (25 - i)) & 1;
      const info = i < 16;
      graphic.push({ type: 'rect', silent: true,
        shape: { x: x0 + i * cell + 0.5, y: y0, width: cell - 1, height: h, r: 1.5 },
        style: { fill: one ? (info ? SERIES : ACCENT) : (info ? '#dbeafe' : '#fde4d7') } });
    }
    const mid = x0 + 13 * cell;
    graphic.push(
      { type: 'text', silent: true, x: x0, y: y0 - 40,
        style: { text: `Block ${names[k]}`, fill: INK, fontSize: 14, fontWeight: 600 } },
      { type: 'text', silent: true, x: x0, y: y0 - 20,
        style: { text: roles[k], fill: MUTED, fontSize: 12 } },
      { type: 'text', silent: true, x: x0 + 8 * cell, y: y0 + h + 16,
        style: { text: `0x${data.toString(16).toUpperCase().padStart(4, '0')}`, fill: SERIES,
          fontSize: 12, fontWeight: 600, align: 'center' } },
      { type: 'text', silent: true, x: x0 + 21 * cell, y: y0 + h + 16,
        style: { text: `0x${(block & 0x3ff).toString(16).toUpperCase().padStart(3, '0')}`,
          fill: ACCENT, fontSize: 12, fontWeight: 600, align: 'center' } },
      { type: 'text', silent: true, x: mid, y: y0 + h + 38,
        style: { text: `offset ${names[k]} = 0x${RDS_OFFSETS[k].toString(16).toUpperCase()
          .padStart(3, '0')}`, fill: MUTED, fontSize: 11, align: 'center' } },
    );
  });
  // Block B's information bits, enlarged, with the fields they carry.
  const fields = [['group type', 4], ['B0', 1], ['TP', 1], ['PTY', 5], ['TA', 1], ['MS', 1],
    ['DI', 1], ['segment', 2]];
  const xb = pad + 26 * cell + gapX;
  const zc = 44;
  const zx = (W - 16 * zc) / 2;
  const zy = y0 + h + 92;
  const bBits = group[1];
  graphic.push(
    { type: 'polygon', silent: true, shape: { points: [[xb, y0 + h + 52],
      [xb + 16 * cell, y0 + h + 52],
      [zx + 16 * zc, zy - 6], [zx, zy - 6]] }, style: { fill: '#eff6ff' } },
    { type: 'text', silent: true, x: W / 2, y: y0 + h + 66,
      style: { text: 'block B, information bits', fill: MUTED, fontSize: 11, align: 'center' } },
  );
  for (let i = 0; i < 16; i++) {
    const one = (bBits >>> (15 - i)) & 1;
    graphic.push(
      { type: 'rect', silent: true,
        shape: { x: zx + i * zc + 2, y: zy, width: zc - 4, height: 30, r: 4 },
        style: { fill: one ? SERIES : '#dbeafe' } },
      { type: 'text', silent: true, x: zx + i * zc + zc / 2, y: zy + 15,
        style: { text: String(one), fill: one ? '#ffffff' : SERIES, fontSize: 14, fontWeight: 600,
          align: 'center', verticalAlign: 'middle' } },
    );
  }
  let at = 0;
  for (const [label, width] of fields) {
    const x = zx + at * zc;
    graphic.push(
      { type: 'line', silent: true,
        shape: { x1: x + 3, y1: zy + 38, x2: x + width * zc - 3, y2: zy + 38 },
        style: { stroke: ACCENT, lineWidth: 2 } },
      { type: 'text', silent: true, x: x + (width * zc) / 2, y: zy + 46,
        style: { text: label, fill: INK, fontSize: 11, align: 'center' } },
    );
    at += width;
  }
  const ly = zy + 82;
  const legend = [[SERIES, 'information bit 1'], ['#dbeafe', 'information bit 0'],
    [ACCENT, 'check bit 1'], ['#fde4d7', 'check bit 0']];
  legend.forEach(([fill, text], i) => {
    const x = pad + i * 150;
    graphic.push({ type: 'rect', silent: true, shape: { x, y: ly, width: 12, height: 12, r: 2 },
      style: { fill } }, { type: 'text', silent: true, x: x + 18, y: ly,
      style: { text, fill: MUTED, fontSize: 11 } });
  });
  const ms = Math.round((104 / RDS_BITRATE) * 1e4) / 10;
  const segs = [0, 1, 2, 3].map((s) => `"${st.rds.ps.padEnd(8).slice(2 * s, 2 * s + 2)}"`)
    .join(' ');
  graphic.push({ type: 'text', silent: true, x: W - pad, y: ly,
    style: { text: `the name comes in four such groups: ${segs}`, fill: MUTED, fontSize: 11,
      align: 'right' } });
  return card({
    title: { text: `One RDS group: 4 blocks of 26 bits, ${ms} ms at ${RDS_BITRATE} bit/s`,
      subtext: 'Each block: 16 information bits, then a 10-bit check word (CRC, '
        + `generator 0x${RDS_POLY.toString(16).toUpperCase()}) plus the block's offset word, `
        + 'which lets a receiver find where blocks begin',
      left: 16, top: 10, textStyle: TITLE, subtextStyle: SUB },
    graphic,
  }, W, ly + 34);
}

// The de-emphasis choices of the API, their response, and the noise L-R adds over mono: the
// discriminator's noise grows as f^2, and L-R is that noise around 38 kHz, folded down.
function deemphasisFigure() {
  const taus = openapi.components.schemas.Params.properties.deemph.enum;
  const freqs = Array.from({ length: 121 }, (_, i) => Math.round(20 * Math.pow(1000, i / 120)));
  const colors = [SERIES, ACCENT];
  const fc = (us) => 1 / (2 * Math.PI * us * 1e-6);
  const curves = taus.map((us, k) => ({ name: `${us} µs (corner ${Math.round(fc(us))} Hz)`,
    type: 'line', showSymbol: false, xAxisIndex: 0, yAxisIndex: 0,
    lineStyle: { width: 2, color: colors[k] }, itemStyle: { color: colors[k] },
    data: freqs.map((f) => [f,
      Math.round(-10 * Math.log10(1 + (f / fc(us)) ** 2) * 100) / 100]) }));
  // Noise power after the matrix, in the audio band B: mono integrates f^2 D(f), L-R integrates
  // ((f0-f)^2 + (f0+f)^2) D(f), D the de-emphasis power response, f0 = 38 kHz. Closed forms.
  const b = AUDIO_BAND;
  const f0 = 2 * PILOT_HZ;
  const penalty = (us) => {
    if (!us) return 10 * Math.log10((2 * f0 * f0 * b + (2 * b ** 3) / 3) / (b ** 3 / 3));
    const c = fc(us);
    const mono = c * c * (b - c * Math.atan(b / c));
    return 10 * Math.log10((2 * f0 * f0 * c * Math.atan(b / c) + 2 * mono) / mono);
  };
  const bars = [0, ...taus].map((us) => ({ name: us ? `${us} µs` : 'none',
    value: Math.round(penalty(us) * 10) / 10 }));
  return card({
    title: [{ text: 'De-emphasis, and why L-R is the noisy part of stereo', left: 16, top: 10,
      textStyle: TITLE, subtext: 'Left: the receiver\'s de-emphasis filters (deemph=50 or 75). '
        + 'Right: noise L-R adds over mono in the 0-15 kHz audio band, from the f² noise of FM',
      subtextStyle: SUB }],
    legend: { left: 110, top: 58, textStyle: { color: MUTED, fontSize: 11 } },
    grid: [{ left: 64, top: 100, width: 470, bottom: 52 },
      { left: 640, top: 100, right: 28, bottom: 52 }],
    xAxis: [axisX({ type: 'log', gridIndex: 0, min: 20, max: 20000, logBase: 10, name: 'Hz' }),
      { type: 'category', gridIndex: 1, data: bars.map((x) => x.name), name: 'de-emphasis',
        nameLocation: 'middle', nameGap: 28, nameTextStyle: { color: MUTED },
        axisLabel: { color: MUTED }, axisLine: { lineStyle: { color: GRID } } }],
    yAxis: [axisY({ gridIndex: 0, min: -20, max: 1, interval: 5, name: 'dB' }),
      axisY({ gridIndex: 1, min: 0, max: 25, interval: 5, name: 'L-R noise over mono, dB' })],
    series: [...curves,
      { type: 'line', silent: true, xAxisIndex: 0, yAxisIndex: 0, showSymbol: false, data: [],
        markLine: { silent: true, symbol: 'none', lineStyle: { color: MUTED, type: 'dashed' },
          label: { formatter: '-3 dB', color: MUTED, position: 'insideEndTop' },
          data: [{ yAxis: -3 }] } },
      { type: 'bar', xAxisIndex: 1, yAxisIndex: 1, barWidth: '46%',
        data: bars.map((x, i) => ({ value: x.value,
          itemStyle: { color: i ? colors[i - 1] : MUTED, borderRadius: [4, 4, 0, 0] } })),
        label: { show: true, position: 'top', color: INK, fontSize: 12, fontWeight: 600,
          formatter: '{c} dB' } },
    ],
  }, 960, 390);
}

const FIGURES = {
  'hero.svg': heroFigure(),
  'spectrum-fm.svg': spectrumFigure(98e6, 'Simulated FM broadcast band, 98 MHz ± 4 MHz, listening to 99.1 MHz (WFM)', 99.1, 'wfm'),
  'spectrum-uhf.svg': spectrumFigure(446.5e6, 'Simulated UHF, 446.5 MHz ± 4 MHz, listening to a PMR446 channel (NFM)', 446.05625, 'nfm'),
  'fm-multiplex.svg': multiplexFigure(),
  'rds-group.svg': rdsGroupFigure(),
  'deemphasis.svg': deemphasisFigure(),
};

mkdirSync(outDir, { recursive: true });
let stale = 0;
for (const [name, { option, width, height }] of Object.entries(FIGURES)) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width, height });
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
// The README's existence table, between its markers.
const readmeFile = join(root, 'README.md');
const readme = readFileSync(readmeFile, 'utf8');
const pages = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage;
// The markers may hold nothing yet: the table and its newline go between them either way.
const between = /(<!-- existence:begin -->\n)[\s\S]*?(<!-- existence:end -->)/;
if (!between.test(readme)) throw new Error('README.md has no <!-- existence:begin --> ... end --> markers');
const entities = /(<!-- entities:begin -->\n)[\s\S]*?(<!-- entities:end -->)/;
if (!entities.test(readme)) throw new Error('README.md has no <!-- entities:begin --> ... end --> markers');
const guides = /(<!-- guides:begin -->\n)[\s\S]*?(<!-- guides:end -->)/;
if (!guides.test(readme)) throw new Error('README.md has no <!-- guides:begin --> ... end --> markers');
const r = routes(root);
const fresh = readme.replace(between, (_, a, b) => `${a}${markdownTable(matrix(root), pages)}\n${b}`)
  .replace(entities, (_, a, b) => `${a}${markdownIndex(r)}\n${b}`)
  .replace(guides, (_, a, b) => `${a}${markdownGuides(r)}\n${b}`);
if (check && fresh !== readme) { console.error('stale: the existence table, the guides or the entity index of README.md (run: node scripts/figures.mjs)'); stale += 1; }
if (!check) writeFileSync(readmeFile, fresh);
// The works each article cites, between its markers.
stale += writeReferences(root, loadArticles(root).filter((a) => a.body).map((a) => a.path), check);
for (const region of regions(listed(root, '.', /^(?:drivers|scripts|test|native|\.ai|\.github)\//), (f) => readFileSync(join(root, f), 'utf8'))) {
  const file = join(root, region.file);
  const now = readFileSync(file, 'utf8');
  const next = filled(now, region);
  if (next === null) throw new Error(`${region.file} has no <!-- ${region.mark}:begin --> ... end --> markers`);
  if (check && next !== now) { console.error(`stale: ${region.mark} of ${region.file} (run: node scripts/figures.mjs)`); stale += 1; }
  if (!check) writeFileSync(file, next);
}
process.exit(stale ? 1 : 0);

// waveglass demo: a simulated radio in the browser, for the public page where no server exists.
// It reads the same invented stations as the Python simulator (sim/stations.json, inlined at
// build) and synthesises frame/1 spectra and the FM audio of the station you listen to.
// Everything it shows is labelled SIMULATED.
(function () {
  'use strict';
  const LIMITS = { rates: [2e6, 4e6, 8e6, 10e6, 16e6, 20e6], ffts: [1024, 2048, 4096, 8192, 16384],
    freq: [1e6, 6e9], audio_rate: 48000, tunes_per_second: 20,
    modes: { wfm: { bandwidth: 200e3 }, nfm: { bandwidth: 12.5e3 }, am: { bandwidth: 10e3 } } };
  const DEFAULTS = { freq: 98e6, rate: 8e6, lna: 24, vga: 20, amp: false, fft: 4096, listen: 0, deemph: 50, mode: 'wfm', blend: true, stereo: true };
  const BANDWIDTH = { wfm: 220e3, nfm: 12.5e3, am: 10e3 };
  const KIND = { fm: 'wfm', nfm: 'nfm', am: 'am' };

  // Seeded PRNG (mulberry32) and a Gaussian, so a demo run is reproducible.
  function rng(seed) {
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return { u, g: () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u()) };
  }

  const gainDb = (p) => p.lna + p.vga + (p.amp ? 14 : 0) - 44;

  // Power of each display bin, in dBFS: noise floor, stations, DC spike. Mirrors server/sim.py.
  function synthSpectrum(stations, p, bins, r) {
    const lo = p.freq - p.rate / 2;
    const step = p.rate / bins;
    const noiseDb = -70 - 10 * Math.log10(p.fft / 4096) + 4; // max-decimation lifts the floor
    const lin = new Float64Array(bins);
    for (let i = 0; i < bins; i++) lin[i] = Math.pow(10, (noiseDb + 2.2 * r.g()) / 10);
    for (const st of stations) {
      const f = st.mhz * 1e6;
      if (f <= lo || f >= lo + p.rate) continue;
      const level = st.dbfs + gainDb(p);
      const width = st.kind === 'fm' ? 2 * ((st.deviation_hz || 75000) + st.tone_hz) : 4 * step;
      const c = (f - lo) / step - 0.5;
      const half = Math.max(0.5, width / step / 2);
      for (let i = Math.max(0, Math.floor(c - half - 3)); i <= Math.min(bins - 1, Math.ceil(c + half + 3)); i++) {
        const d = Math.abs(i - c);
        const shape = d <= half ? 0 : -6 * (d - half) * (d - half);
        lin[i] += Math.pow(10, (level - (st.kind === 'fm' ? 10 * Math.log10(Math.max(1, width / step)) - 6 : 0) + shape) / 10);
      }
    }
    lin[bins / 2] += Math.pow(10, -30 / 10);
    return Array.from(lin, (v) => Math.round(10 * Math.log10(v) * 10) / 10);
  }

  // A port of dsp.find_peaks.
  function findPeaks(db, freq, rate, count = 5, minSep = 8, margin = 6) {
    const bins = db.length;
    const sorted = db.slice().sort((a, b) => a - b);
    const floor = sorted[Math.floor(bins / 2)];
    const order = db.map((v, i) => i).sort((a, b) => db[b] - db[a]);
    const peaks = [];
    for (const i of order) {
      if (db[i] < floor + margin || peaks.length >= count) break;
      if (Math.abs(i - bins / 2) <= 1) continue;
      if (db[i] < Math.max(db[i - 1] ?? -1e9, db[i + 1] ?? -1e9)) continue;
      if (peaks.some((q) => Math.abs(i - q.bin) < minSep)) continue;
      peaks.push({ hz: freq - rate / 2 + (rate / bins) * (i + 0.5), db: db[i], bin: i });
    }
    return { peaks, floor };
  }

  function createDemo(stations) {
    let params = { ...DEFAULTS };
    let seq = 0;
    const r = rng(7);
    const subs = new Set();
    let timer = null;
    let listening = false;
    const frame = () => {
      seq += 1;
      const db = synthSpectrum(stations, params, 1024, r);
      const { peaks, floor } = findPeaks(db, params.freq, params.rate);
      return { schema: 'frame/1', t: Date.now() / 1000, seq, freq: params.freq, rate: params.rate, fft: params.fft,
        bins: 1024, rbw: params.rate / params.fft, averages: 8, gain: { lna: params.lna, vga: params.vga, amp: params.amp },
        listen: params.listen, mode: params.mode, simulated: true, floor, peaks, db,
        channel: listening ? { db: -40, bandwidth: BANDWIDTH[params.mode],
          ...(params.mode === 'wfm' ? { snr: 52, cutoff: 15000, ...multiplex() } : {}) } : null };
    };
    // What the server's receiver reports of the listened station's stereo multiplex: its pilot,
    // the stereo share, and its RDS (as declared in stations.json, which the simulator encodes).
    const multiplex = () => {
      const st = stations.find((s) => params.listen && Math.abs(s.mhz * 1e6 - params.listen) < BANDWIDTH.wfm / 2);
      const pilot = st && st.pilot ? 0.09 : 0;
      const rds = st && st.rds ? { synced: true, pi: st.rds.pi, ps: st.rds.ps, rt: st.rds.rt || null, pty: st.rds.pty || 0,
        tp: false, ta: false, music: true, clock: null, groups: 40, blocks: 160, block_errors: 0, corrected: 3 } : null;
      return { pilot, separation: pilot && params.stereo !== false ? 1 : 0, rds };
    };
    const validate = (u) => {
      const p = { ...params, ...u };
      if (!(p.freq >= LIMITS.freq[0] && p.freq <= LIMITS.freq[1])) throw new Error(`freq must be within ${LIMITS.freq[0]}..${LIMITS.freq[1]} Hz`);
      if (!LIMITS.rates.includes(p.rate)) throw new Error('rate must be one of ' + LIMITS.rates.join(', '));
      if (!BANDWIDTH[p.mode]) throw new Error('mode must be one of wfm, nfm, am');
      if (p.listen && Math.abs(p.listen - p.freq) > p.rate * 0.45) {
        if ('listen' in u) throw new Error('listen must lie inside the tuned band (centre ± 45% of the span)');
        p.listen = 0;
      }
      return p;
    };
    return {
      simulated: true,
      async status() {
        const meta = document.querySelector('meta[name="waveglass-revision"]');
        return { name: 'waveglass', revision: meta ? meta.content : 'dev', station: 'demo', kernel: 'browser', simulated: true,
          devices: [{ driver: 'sim', label: 'Simulated radio (in this page)' }], services: {},
          versions: { libhackrf: '' }, radio: { streaming: subs.size > 0, viewers: subs.size, listeners: 0, overflows: 0 },
          params, limits: LIMITS, tune_needs_token: false };
      },
      async tune(u) { params = validate(u); return { ...params }; },
      connect(onFrame) {
        subs.add(onFrame);
        if (!timer) timer = setInterval(() => { const f = frame(); for (const s of subs) s(f); }, 100);
        return () => { subs.delete(onFrame); if (!subs.size) { clearInterval(timer); timer = null; } };
      },
      // Audio of the listened station: its tone when the mode matches its modulation, noise that
      // grows as the station weakens, and a garbled tone when the mode is wrong.
      audioSource() {
        return async (push, signal) => {
          const rate = 48000; let t = 0; const g = rng(11);
          listening = true;
          try {
            while (!signal.aborted) {
              const st = stations.find((s) => params.listen && Math.abs(s.mhz * 1e6 - params.listen) < BANDWIDTH[params.mode] / 2 && s.tone_hz);
              const right = st && KIND[st.kind] === params.mode;
              const snr = st ? st.dbfs + gainDb(params) + 70 : 0;
              const noise = st ? Math.min(0.5, Math.pow(10, -snr / 20)) : 0.25;
              const out = new Float32Array(2 * 5000); // left and right, interleaved
              for (let i = 0; i < out.length; i += 2, t++) {
                const tone = st ? Math.sin(2 * Math.PI * st.tone_hz * t / rate) : 0;
                out[i] = out[i + 1] = (right ? 0.3 * tone : st ? 0.15 * Math.sign(tone) * g.u() : 0) + noise * g.g() * 0.3;
              }
              push(out);
              await new Promise((res) => setTimeout(res, 100));
            }
          } finally {
            listening = false;
          }
        };
      },
    };
  }

  window.WaveglassDemo = { createDemo, synthSpectrum, findPeaks, rng, DEFAULTS, LIMITS };
})();

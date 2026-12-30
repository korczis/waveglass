// waveglass demo: a simulated radio in the browser, for the public page where no server exists.
// It reads the same invented stations as the server's simulator (sim/stations.json, inlined at
// build) and synthesises frame/1 spectra. What you hear is real signal processing: the stations
// near the dial go on the air as IQ through algoglyph's transmitter, and algoglyph's receiver
// (the server's very code, as wasm, in a Worker) demodulates them, decodes their pilot and RDS,
// and measures them. Everything it shows is labelled SIMULATED.
(function () {
  'use strict';
  const LIMITS = { rates: [2e6, 4e6, 8e6, 10e6, 16e6, 20e6], ffts: [1024, 2048, 4096, 8192, 16384],
    // the front end, as drivers/sim.json says it (test/front-end.test.mjs holds them together)
    gains: [{ id: 'lna', label: 'LNA gain', min: 0, max: 40, step: 8, default: 24 }, { id: 'vga', label: 'VGA gain', min: 0, max: 62, step: 2, default: 20 }],
    switches: [{ id: 'amp', label: 'RF amplifier (about +11 dB)', default: false }],
    dc_spike: true, freq: [1e6, 6e9], audio_rate: 48000, tunes_per_second: 20 };
  // what a request can set of the radio itself; what is received is the registry's (src/profiles.js)
  const DEFAULTS = { freq: 98e6, rate: 8e6, lna: 24, vga: 20, amp: false, fft: 4096, listen: 0 };
  const KIND = { fm: 'wfm', nfm: 'nfm', am: 'am' };
  const DSP_RATE = 400000; // the receiver's channel rate: algoglyph's COMPOSITE_RATE
  const DSP_BLOCK = 40000; // 0.1 s
  const AVERAGES = 8; // transforms averaged into a frame
  const MERGED = 4; // transform bins under one bin of the display
  const LOBE_DB = 3.3; // how fast the window's lobe falls: so many dB at one transform bin, and by the square (Blackman-Harris)
  const NOISE_DBFS = -67.3; // the converter's mean noise in one transform bin at 4096 points
  const HEARD_DBFS = -70; // the noise its receiver is given, over the whole span, as native/sim.rs makes it
  const AIR_DBFS = -87; // the noise off the antenna in it at the stock gain; it rises with the gain

  // Seeded PRNG (mulberry32) and a Gaussian, so a demo run is reproducible.
  function rng(seed) {
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return { u, g: () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u()) };
  }

  const gainDb = (p) => p.lna + p.vga + (p.amp ? 14 : 0) - 44;

  // Power of each display bin, in dBFS: noise floor, stations, DC spike. Mirrors native/sim.rs.
  function synthSpectrum(stations, p, bins, r, t = 0) {
    const lo = p.freq - p.rate / 2;
    const step = p.rate / bins;
    // Noise as an averaged spectrum shows it: a bin's power is the mean of AVERAGES transforms, chi-squared
    // (Wilson and Hilferty's cube of a normal), and a display bin is the most of the MERGED bins under it.
    const noise = (Math.pow(10, NOISE_DBFS / 10) + Math.pow(10, (AIR_DBFS + gainDb(p)) / 10)) * (4096 / p.fft);
    const lin = new Float64Array(bins);
    for (let i = 0; i < bins; i++) {
      let z = r.g();
      for (let k = 1; k < MERGED; k++) z = Math.max(z, r.g());
      lin[i] = noise * Math.pow(1 - 1 / (9 * AVERAGES) + z / (3 * Math.sqrt(AVERAGES)), 3);
    }
    for (const st of stations) {
      const f = st.mhz * 1e6;
      if (f <= lo || f >= lo + p.rate || (st.burst && t % st.burst.every_s >= st.burst.on_s)) continue;
      const level = st.dbfs + gainDb(p);
      // a carrier has one top, not a flat one
      const flat = st.kind === 'fm' ? 2 * ((st.deviation_hz || 75000) + st.tone_hz) : st.symbol_rate || 0;
      const width = Math.max(flat, step);
      const c = (f - lo) / step - 0.5;
      const half = Math.max(0.5, width / step / 2);
      // a carrier nobody modulates or keys is as narrow as the receiver's window makes it, wherever between two bins it stands
      const fall = st.kind === 'fm' || st.tone_hz || st.burst || st.symbol_rate ? 6 : LOBE_DB * (p.fft / bins) ** 2;
      for (let i = Math.max(0, Math.floor(c - half - 3)); i <= Math.min(bins - 1, Math.ceil(c + half + 3)); i++) {
        const d = Math.abs(i - c);
        const shape = d <= half ? 0 : -fall * (d - half) * (d - half);
        lin[i] += Math.pow(10, (level - (st.kind === 'fm' ? 10 * Math.log10(Math.max(1, width / step)) - 6 : st.symbol_rate ? 10 * Math.log10(width / step) : 0) + shape) / 10);
      }
    }
    lin[bins / 2] += Math.pow(10, -30 / 10);
    return Array.from(lin, (v) => Math.round(Math.min(0, 10 * Math.log10(v)) * 10) / 10) // a converter has no more than full scale;
  }

  // A port of dsp.find_peaks.
  // `under` is the floor of each bin, where it is not one number for all.
  function findPeaks(db, freq, rate, count = 16, minSep = 8, margin = 6, under = null) {
    const bins = db.length;
    const sorted = db.slice().sort((a, b) => a - b);
    const floor = sorted[Math.floor(bins / 2)];
    const over = (i) => db[i] - (under ? under[i] : floor);
    const order = db.map((v, i) => i).sort((a, b) => over(b) - over(a));
    const peaks = [];
    for (const i of order) {
      if (over(i) < margin || peaks.length >= count) break;
      if (Math.abs(i - bins / 2) <= 1) continue;
      if (db[i] < Math.max(db[i - 1] ?? -1e9, db[i + 1] ?? -1e9)) continue;
      if (peaks.some((q) => Math.abs(i - q.bin) < minSep)) continue;
      peaks.push({ hz: freq - rate / 2 + (rate / bins) * (i + 0.5), db: db[i], bin: i });
    }
    return { peaks, floor };
  }

  // A tuning request `u` applied to `params`, checked as the server checks it: the result, or an
  // error saying what is wrong. Another receiver of this page (a radio over USB) uses it with
  // its own limits.
  function validate(params, u, limits = LIMITS) {
    u = { ...u, ...u.gains, ...u.switches }; // both forms of the front end, as a server takes them
    delete u.gains;
    delete u.switches;
    const p = { ...params, ...u };
    const unknown = Object.keys(u).filter((k) => !(k in DEFAULTS));
    if (unknown.length) throw new Error(`unknown parameter: ${unknown[0]}`);
    if (!(p.freq >= limits.freq[0] && p.freq <= limits.freq[1])) throw new Error(`freq must be within ${limits.freq[0]}..${limits.freq[1]} Hz`);
    if (!limits.rates.includes(p.rate)) throw new Error('rate must be one of ' + limits.rates.join(', '));
    if (!limits.ffts.includes(p.fft)) throw new Error('fft must be one of ' + limits.ffts.join(', '));
    for (const g of limits.gains) {
      if (!(p[g.id] >= g.min && p[g.id] <= g.max && (p[g.id] - g.min) % g.step === 0)) throw new Error(`${g.id} must be ${g.min}..${g.max} in steps of ${g.step} dB`);
    }
    if (p.listen && Math.abs(p.listen - p.freq) > Math.min(p.rate * 0.45, p.rate / 2 - 190000)) { // reach() of src/pan.js
      if ('listen' in u) throw new Error('listen must lie inside the tuned band (centre ± 45% of the span, and 190 kHz from its edge)');
      p.listen = 0;
    }
    return p;
  }

  // The invented devices, received: a band this wide around them goes through the page's own receiver.
  const DEVICE_RATE = { ook: 250000, 'mode-s': 2000000 };
  function deviceEar(stations, records) {
    const senders = stations.filter((st) => st.protocol);
    const radioOf = (st) => records.find((x) => x.id === st.protocol).radio;
    const ears = [...new Set(senders.map((st) => radioOf(st).mhz))].map((mhz) => {
      const near = senders.filter((st) => radioOf(st).mhz === mhz);
      return earOf(near, DEVICE_RATE[radioOf(near[0]).kind], records);
    });
    return (...now) => ears.map((ear) => ear(...now)).find(Boolean) || null;
  }
  function earOf(senders, wide, records) {
    const mhz = senders.map((st) => st.mhz);
    const centre = Math.round(((Math.min(...mhz) + Math.max(...mhz)) / 2) * 1e6);
    let rx = null; let make = null; let loading = null; let at = 0;
    /** What the band says of devices at `now` seconds; null where none could be heard. */
    return (params, r, now) => {
      if (Math.abs(centre - params.freq) > params.rate / 2) { at = 0; return null; }
      loading = loading || window.WaveglassDsp.load().then((x) => {
        rx = window.WaveglassDevices.receiver(x, wide, records);
        make = window.WaveglassDevices.air(senders, records, wide, centre, r.u);
      });
      if (!rx) return { schema: 'waveglass-devices/1', bursts: 0, read: 0, devices: [], lost: 0 };
      const n = Math.round(Math.min(0.5, at ? now - at : 0.1) * wide); // a page asleep wakes where it is
      at = now;
      rx.feed(make(n, gainDb(params), -70 + 10 * Math.log10(wide / params.rate)), centre, now);
      return { ...rx.report(), lost: 0 };
    };
  }

  // What both radios of this page say they can do: their own limits, and what their registry offers.
  const offers = (limits, all) => ({ ...limits, registry: { authority: all.registry.authority, revision: all.registry.revision },
    profiles: all.registry.profiles });

  function createDemo(stations, records, all) {
    const ear = deviceEar(stations, records);
    // on the spectrum a device is a carrier for as long as its burst lasts
    const burst = (st) => ({ on_s: records.find((x) => x.id === st.protocol).example.runs.reduce((a, b) => a + b, 0) / 1e6, every_s: st.every_s });
    stations = stations.map((st) => (st.protocol ? { ...st, burst: burst(st) } : st));
    const ears = rng(11);
    const pick = window.WaveglassProfiles.chosen(all);
    const asks = window.WaveglassRules.late(() => window.WaveglassDsp.rules());
    const HERE = { rate: DSP_RATE, offset: 0 };
    pick.set(pick.ask({}, HERE));
    let params = { ...DEFAULTS, ...pick.told };
    // what a request comes to: the radio's part and the receiver's, both or neither
    const wish = (u) => {
      const { radio, choice, expect } = window.WaveglassProfiles.parted(u);
      if (expect !== undefined && expect !== pick.number) throw new Error('somebody tuned since: read the plan again');
      return [validate(params, radio), pick.ask(choice, HERE)];
    };
    let seq = 0;
    const r = rng(7);
    const subs = new Set();
    let timer = null;
    let listening = null; // the receiver running now; one that ends after another began takes nothing with it
    const frame = () => {
      seq += 1;
      const db = synthSpectrum(stations, params, 1024, r, performance.now() / 1000);
      const seen = findPeaks(db, params.freq, params.rate);
      const { floor } = seen;
      const { rules } = pick.how;
      const ask = asks(rules, params);
      const by = window.WaveglassRules.floors(ask, seen);
      const floors = by && by.value;
      const { peaks } = floors ? findPeaks(db, params.freq, params.rate, undefined, undefined, undefined, window.WaveglassFloor.bins({ bins: 1024, floor, floors })) : seen;
      return { schema: 'frame/1', t: Date.now() / 1000, seq, freq: params.freq, rate: params.rate, fft: params.fft,
        bins: 1024, rbw: params.rate / params.fft, averages: AVERAGES, gain: { lna: params.lna, vga: params.vga, amp: params.amp },
        listen: params.listen, mode: params.mode, profile: params.profile, configuration: pick.number, simulated: true, floor, ...(floors && { floors }), noise: [HEARD_DBFS - 10 * Math.log10(params.rate)], peaks, db, rules: window.WaveglassRules.said(rules, by, ask), devices: ear(params, ears, Date.now() / 1000),
        channel: listening && quality && quality.listen === params.listen ? { bandwidth: params.width, ...quality } : null };
    };
    let quality = null; // the receiver's own reading, from the audio loop
    let airBlocks = 0; // blocks of audio the DSP Worker has sent
    return {
      simulated: true,
      get airBlocks() { return airBlocks; },
      async status() {
        const meta = document.querySelector('meta[name="waveglass-revision"]');
        return { name: 'waveglass', revision: meta ? meta.content : 'dev', station: 'demo', kernel: 'browser', simulated: true,
          devices: [{ driver: 'sim', label: 'Simulated radio (in this page)' }], services: {},
          versions: {}, radio: { streaming: subs.size > 0, viewers: subs.size, listeners: 0, overflows: 0 },
          params, limits: offers(LIMITS, all), tune_needs_token: false };
      },
      async tune(u) { const [p, next] = wish(u); pick.set(next); params = { ...p, ...pick.told }; return { ...params }; },
      async plan(u) { return u ? pick.preview(wish(u)[1]) : pick.plan(); },
      connect(onFrame) {
        subs.add(onFrame);
        if (!timer) timer = setInterval(() => {
          const f = frame();
          if (seq % 3) f.between = true; // two of three are only to draw, as the server's smooth stream has them
          for (const s of subs) s(f);
        }, 1000 / 30);
        return () => { subs.delete(onFrame); if (!subs.size) { clearInterval(timer); timer = null; } };
      },
      // Audio of the listened station, demodulated: the stations within the receiver's reach
      // (its 400 kS/s channel) transmitted by algoglyph, plus the band's noise as the server's
      // simulator makes it (-70 dBFS over the whole span), into the receiver of the mode chosen.
      // All of it runs in a Worker (dsp.js `air`); the page sends it the plan when the tuning
      // changes and plays what comes back.
      audioSource() {
        return async (push, signal) => {
          const dsp = window.WaveglassDsp;
          const plan = () => {
            const near = stations.filter((st) => params.listen && !st.protocol && Math.abs(st.mhz * 1e6 - params.listen) < DSP_RATE * 0.4);
            // the noise rides on a silent carrier, so it is there with or without a station
            const txs = [{ mode: 'nfm', offset: 0, level: -300, tone: 0, deviation: 0,
              noise: HEARD_DBFS + 10 * Math.log10(DSP_RATE / params.rate), seed: 11 }];
            for (const st of near) {
              if (st.symbol_rate) {
                txs.push({ symbols: { row: st.kind, symbolRate: st.symbol_rate, rolloff: st.rolloff }, offset: Math.round(st.mhz * 1e6 - params.listen), level: st.dbfs + gainDb(params) });
                continue;
              }
              txs.push({ mode: KIND[st.kind] || 'nfm', offset: Math.round(st.mhz * 1e6 - params.listen),
                level: st.dbfs + gainDb(params), tone: st.tone_hz || 0,
                deviation: st.kind === 'am' ? (st.depth || 0.5) : st.tone_hz ? (st.deviation_hz || 75000) : 0,
                // a stereo station: its tone on the left, right_tone_hz on the right (0: silent)
                stereo: !!st.pilot, right: st.right_tone_hz ?? st.tone_hz,
                rds: st.rds ? { pi: parseInt(st.rds.pi, 16), pty: st.rds.pty || 0, ps: st.rds.ps, rt: st.rds.rt || '' } : null });
            }
            return { txKey: [params.listen, params.rate, params.lna, params.vga, params.amp].join(),
              listen: params.listen, how: pick.how, rate: DSP_RATE, block: DSP_BLOCK, lead: 0.3, txs };
          };
          const mine = {};
          listening = mine;
          try {
            await dsp.receive(plan, (q) => { if (listening !== mine) return; quality = q; airBlocks++; })(push, signal);
          } finally {
            if (listening === mine) { listening = null; quality = null; }
          }
        };
      },
    };
  }

  window.WaveglassDemo = { createDemo, synthSpectrum, findPeaks, rng, validate, offers, DEFAULTS, LIMITS };
})();

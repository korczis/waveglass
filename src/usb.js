// waveglass over WebUSB: a HackRF One plugged into this computer, driven by this page with
// libhackrf's own vendor requests (greatscottgadgets/hackrf host/libhackrf/src/hackrf.c), receive
// only. No server is involved: the page reads 8-bit I and Q from the radio's bulk endpoint, draws
// the spectrum from it here, and hands the samples to the receiver in a Worker (algoglyph's dsp
// as wasm, src/dsp.js `feed`), which demodulates the station `listen - freq` Hz from the centre.
//
// The radio is opened only by a click (navigator.usb.requestDevice): the permission belongs to
// the page's origin, which other pages of the same site share, so nothing here opens a radio by
// itself. No request that transmits is ever sent. The design and its review are recorded in
// docs/consensus/2026-12-14-webusb-hackrf/.
(function () {
  'use strict';
  const VENDOR_ID = 0x1d50;
  const PRODUCT_ID = 0x6089;
  // libhackrf's vendor requests, by number; every one goes to the device.
  const REQ = { SET_TRANSCEIVER_MODE: 1, SAMPLE_RATE_SET: 6, BASEBAND_FILTER_BANDWIDTH_SET: 7,
    BOARD_ID_READ: 14, VERSION_STRING_READ: 15, SET_FREQ: 16, AMP_ENABLE: 17, SET_LNA_GAIN: 19, SET_VGA_GAIN: 20 };
  const MODE_OFF = 0;
  const MODE_RX = 1;
  // The boards this page drives; any other is refused before a request reaches it.
  const BOARDS = { 2: 'HackRF One', 4: 'HackRF One r9' };
  // The MAX2837's baseband filters, Hz (libhackrf max2837_ft).
  const FILTERS = [1750000, 2500000, 3500000, 5000000, 5500000, 6000000, 7000000, 8000000, 9000000,
    10000000, 12000000, 14000000, 15000000, 20000000, 24000000, 28000000];
  // What a page can take: above 10 MS/s USB 2 and the receiver in a Worker leave no margin.
  const RATES = [2e6, 4e6, 8e6, 10e6];
  const TRANSFER = 262144; // bytes of one bulk transfer: 16 ms at 8 MS/s
  const IN_FLIGHT = 4; // transfers the radio may fill at once
  const QUEUE = 8; // blocks the receiver may hold before new ones are dropped
  const BINS = 1024;

  // ---- the protocol, as bytes ------------------------------------------------------------------------
  const le32 = (a, b) => { const v = new DataView(new ArrayBuffer(8)); v.setUint32(0, a, true); v.setUint32(4, b, true); return v.buffer; };
  // The tuning request: whole MHz, then the Hz left over.
  const freqBytes = (hz) => le32(Math.floor(hz / 1e6), Math.round(hz - Math.floor(hz / 1e6) * 1e6));
  // A whole-Hz rate with divider 1, so the rate set is the rate asked for.
  const rateBytes = (hz) => le32(hz, 1);
  // libhackrf's choice: the widest filter not above `hz`, the narrowest when none is.
  function filterFor(hz) {
    let f = FILTERS[0];
    for (const v of FILTERS) if (v <= hz) f = v;
    return f;
  }
  // The gains the chips take: LNA 0-40 dB in 8 dB steps, VGA 0-62 dB in 2 dB steps.
  const lnaGain = (db) => Math.max(0, Math.min(40, Math.round(db / 8) * 8));
  const vgaGain = (db) => Math.max(0, Math.min(62, Math.round(db / 2) * 2));

  // ---- the device --------------------------------------------------------------------------------------
  // An opened HackRF: its requests, and the bulk stream of samples while it receives.
  async function open(device) {
    await device.open();
    if (!device.configuration || device.configuration.configurationValue !== 1) await device.selectConfiguration(1);
    const iface = device.configuration.interfaces[0];
    const alt = iface.alternates[0];
    const ep = alt.endpoints.find((e) => e.direction === 'in' && e.type === 'bulk');
    if (!ep) throw new Error('the device has no bulk IN endpoint: not a HackRF');
    await device.claimInterface(iface.interfaceNumber);
    const out = async (request, value = 0, index = 0, data) => {
      const r = await device.controlTransferOut({ requestType: 'vendor', recipient: 'device', request, value, index }, data);
      if (r.status !== 'ok') throw new Error(`request ${request} answered ${r.status}`);
    };
    const into = async (request, index, length) => {
      const r = await device.controlTransferIn({ requestType: 'vendor', recipient: 'device', request, value: 0, index }, length);
      if (r.status !== 'ok') throw new Error(`request ${request} answered ${r.status}`);
      return r.data;
    };
    const board = (await into(REQ.BOARD_ID_READ, 0, 1)).getUint8(0);
    if (!BOARDS[board]) throw new Error(`board id ${board} is not a HackRF One; this page drives only that`);
    const version = new TextDecoder().decode(new Uint8Array((await into(REQ.VERSION_STRING_READ, 0, 255)).buffer)).replace(/\0.*$/s, '');
    // whatever the radio was doing when a page last left it
    await out(REQ.SET_TRANSCEIVER_MODE, MODE_OFF);
    const gain = async (request, db) => {
      if (!(await into(request, db, 1)).getUint8(0)) throw new Error(`the radio refused a gain of ${db} dB`);
    };
    let reading = null;
    return {
      board: BOARDS[board], version, serial: device.serialNumber || '',
      setFreq: (hz) => out(REQ.SET_FREQ, 0, 0, freqBytes(hz)),
      // the radio narrows its filter by itself when the rate changes: set it after
      async setRate(hz) {
        await out(REQ.SAMPLE_RATE_SET, 0, 0, rateBytes(hz));
        const f = filterFor(hz * 0.75);
        await out(REQ.BASEBAND_FILTER_BANDWIDTH_SET, f & 0xffff, f >>> 16);
      },
      setLna: (db) => gain(REQ.SET_LNA_GAIN, lnaGain(db)),
      setVga: (db) => gain(REQ.SET_VGA_GAIN, vgaGain(db)),
      setAmp: (on) => out(REQ.AMP_ENABLE, on ? 1 : 0),
      // Receive: `take(bytes)` sees each transfer in order, until stop() or a failure (`fail`).
      // Transfers still waiting when it stops end as the interface is released (close()).
      start(take, fail) {
        let running = true;
        reading = (async () => {
          await out(REQ.SET_TRANSCEIVER_MODE, MODE_RX);
          const queue = [];
          // a transfer that ends as the interface is released is no failure of the page's
          const next = () => { const t = device.transferIn(ep.endpointNumber, TRANSFER); t.catch(() => {}); queue.push(t); };
          for (let i = 0; i < IN_FLIGHT; i++) next();
          while (running) {
            const r = await queue.shift();
            if (!running) break;
            next();
            if (r.status !== 'ok') throw new Error(`the stream answered ${r.status}`);
            take(new Int8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength));
          }
        })().catch((e) => { if (running) { running = false; fail(e); } });
        return () => { running = false; };
      },
      async close() {
        await out(REQ.SET_TRANSCEIVER_MODE, MODE_OFF).catch(() => {});
        await device.releaseInterface(iface.interfaceNumber).catch(() => {});
        await device.close().catch(() => {});
        await reading;
      },
    };
  }

  // ---- the spectrum --------------------------------------------------------------------------------------
  // In place, radix 2; `re` and `im` of a power-of-two length.
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (-2 * Math.PI) / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < len / 2; k++) {
          const c = Math.cos(a * k);
          const s = Math.sin(a * k);
          const p = i + k;
          const q = p + len / 2;
          const tr = re[q] * c - im[q] * s;
          const ti = re[q] * s + im[q] * c;
          re[q] = re[p] - tr; im[q] = im[p] - ti;
          re[p] += tr; im[p] += ti;
        }
      }
    }
  }
  // Power spectra of 8-bit IQ, through the server's Blackman-Harris window (server/dsp.py), summed into `acc` with 0 Hz in the middle, in units
  // where a full-scale tone reads 0 dBFS; returns how many were added.
  function addSpectra(i8, n, acc, most) {
    const w = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const x = (2 * Math.PI * i) / (n - 1);
      w[i] = 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x);
      sum += w[i];
    }
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    let added = 0;
    for (let at = 0; at + 2 * n <= i8.length && added < most; at += 2 * n, added++) {
      for (let i = 0; i < n; i++) { re[i] = (i8[at + 2 * i] / 128) * w[i]; im[i] = (i8[at + 2 * i + 1] / 128) * w[i]; }
      fft(re, im);
      for (let i = 0; i < n; i++) acc[(i + n / 2) % n] += (re[i] * re[i] + im[i] * im[i]) / (sum * sum);
    }
    return added;
  }
  // `n` averaged powers as the page's 1024 bins in dB: the strongest of each group, so a narrow
  // station is not averaged away.
  function toBins(acc, count, n) {
    const db = new Array(BINS);
    const per = n / BINS;
    for (let b = 0; b < BINS; b++) {
      let m = 0;
      for (let i = b * per; i < (b + 1) * per; i++) m = Math.max(m, acc[i]);
      db[b] = Math.round(10 * Math.log10(m / count + 1e-20) * 10) / 10;
    }
    return db;
  }

  // ---- the page's client ---------------------------------------------------------------------------------
  // The same client the page has for the server and the demo: status, tune, connect (frames)
  // and audioSource (the receiver), for an opened radio.
  async function createUsbRadio(device, start) {
    const demo = window.WaveglassDemo;
    const limits = { ...demo.LIMITS, rates: RATES };
    const radio = await open(device);
    // it starts where the page was; the front end of another radio stays with that one
    const own = Object.fromEntries(Object.entries(start).filter(([k]) => k in demo.DEFAULTS));
    let params = demo.validate(demo.DEFAULTS, { ...own, rate: RATES.includes(start.rate) ? start.rate : 8e6 }, limits);
    params.lna = lnaGain(params.lna);
    params.vga = vgaGain(params.vga);
    await radio.setRate(params.rate);
    await radio.setFreq(params.freq);
    await radio.setLna(params.lna);
    await radio.setVga(params.vga);
    await radio.setAmp(params.amp);
    const subs = new Set();
    let acc = new Float64Array(params.fft);
    let count = 0;
    let seq = 0;
    let worker = null;
    let inFlight = 0;
    let failure = null;
    let onBlock = () => {};
    const usb = { bytes: 0, bps: 0, drops: 0, since: performance.now() };
    const take = (i8) => {
      usb.bytes += i8.length;
      if (count < 64) count += addSpectra(i8, params.fft, acc, 2);
      if (!worker) return;
      if (inFlight >= QUEUE) { usb.drops += 1; return; }
      inFlight += 1;
      const copy = i8.slice();
      worker.postMessage({ iq: copy }, [copy.buffer]);
    };
    const frame = () => {
      const now = performance.now();
      if (now - usb.since >= 1000) { usb.bps = (usb.bytes * 1000) / (now - usb.since); usb.bytes = 0; usb.since = now; }
      if (!count) return null;
      seq += 1;
      const db = toBins(acc, count, params.fft);
      const averages = count;
      acc = new Float64Array(params.fft);
      count = 0;
      const { peaks, floor } = demo.findPeaks(db, params.freq, params.rate);
      return { schema: 'frame/1', t: Date.now() / 1000, seq, freq: params.freq, rate: params.rate, fft: params.fft,
        bins: BINS, rbw: params.rate / params.fft, averages, gain: { lna: params.lna, vga: params.vga, amp: params.amp },
        listen: params.listen, mode: params.mode, simulated: false, source: 'usb', floor, peaks, db,
        usb: { bps: Math.round(usb.bps), drops: usb.drops }, channel: null };
    };
    const stop = radio.start(take, (e) => { failure = e; });
    const timer = setInterval(() => {
      if (failure) { for (const s of subs) s.onState(`the radio stopped: ${failure.message}`); return; }
      const f = frame();
      if (f) for (const s of subs) s.onFrame(f);
    }, 100);
    return {
      simulated: false,
      usb: true,
      board: radio.board,
      get drops() { return usb.drops; },
      async status() {
        const meta = document.querySelector('meta[name="waveglass-revision"]');
        return { name: 'waveglass', revision: meta ? meta.content : 'dev', station: 'this computer', kernel: 'browser',
          simulated: false, devices: [{ driver: 'webusb', label: `${radio.board} (USB)`, version: radio.version, serial: radio.serial }],
          services: {}, versions: { libhackrf: '' },
          radio: { streaming: !failure, viewers: subs.size, listeners: worker ? 1 : 0, overflows: usb.drops },
          params, limits, tune_needs_token: false };
      },
      async tune(u) {
        const p = demo.validate(params, u, limits);
        p.lna = lnaGain(p.lna);
        p.vga = vgaGain(p.vga);
        if (p.rate !== params.rate) await radio.setRate(p.rate);
        if (p.freq !== params.freq) await radio.setFreq(p.freq);
        if (p.lna !== params.lna) await radio.setLna(p.lna);
        if (p.vga !== params.vga) await radio.setVga(p.vga);
        if (p.amp !== params.amp) await radio.setAmp(p.amp);
        if (p.fft !== params.fft || p.rate !== params.rate || p.freq !== params.freq) { acc = new Float64Array(p.fft); count = 0; }
        params = p;
        return { ...params };
      },
      connect(onFrame, onState) {
        const s = { onFrame, onState };
        subs.add(s);
        return () => subs.delete(s);
      },
      // The receiver in a Worker, fed from the radio's stream as it arrives.
      audioSource() {
        // nothing listened to (a new centre left the station outside): the centre itself
        return window.WaveglassDsp.receive(() => ({ feed: true, rate: params.rate, offset: params.listen ? params.listen - params.freq : 0,
          // a retune or another centre builds another receiver: no state, no RDS carried over
          listen: params.listen, rxKey: [params.listen, params.freq, params.rate, params.mode, params.deemph].join(),
          mode: params.mode, deemph: params.deemph, width: params.width,
          stereo: params.stereo !== false, blend: params.blend !== false }),
        (q, perf) => { inFlight = Math.max(0, inFlight - 1); onBlock(q, perf); },
        null, (w) => { worker = w; inFlight = 0; });
      },
      // the page's: the receiver's readings and what it costs, as each block comes back
      set onBlock(fn) { onBlock = fn; },
      async close() {
        clearInterval(timer);
        stop();
        await radio.close();
      },
    };
  }

  const supported = () => typeof navigator !== 'undefined' && !!navigator.usb && window.isSecureContext;
  // The radio, chosen by the person in the browser's own chooser.
  const request = () => navigator.usb.requestDevice({ filters: [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }] });

  window.WaveglassUsb = { supported, request, createUsbRadio, open, freqBytes, rateBytes, filterFor, lnaGain, vgaGain,
    fft, addSpectra, REQ, VENDOR_ID, PRODUCT_ID, RATES };
})();

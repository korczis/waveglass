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
  const TRANSFER = 262144; // bytes of one bulk transfer: 16 ms at 8 MS/s
  const IN_FLIGHT = 4; // transfers the radio may fill at once
  const QUEUE = 8; // blocks the receiver may hold before new ones are dropped
  const BINS = 1024;
  // what a tuning sets on the radio, in this order: a new rate narrows the filter by itself
  const SETS = [['rate', 'setRate'], ['freq', 'setFreq'], ['lna', 'setLna'], ['vga', 'setVga'], ['amp', 'setAmp']];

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
    // a device this page does not drive is given back: another program may want it
    try { return await driven(device); } catch (e) { await device.close().catch(() => {}); throw e; }
  }
  async function driven(device) {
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

  // ---- the page's client ---------------------------------------------------------------------------------
  // The same client the page has for the server and the demo: status, tune, connect (frames)
  // and audioSource (the receiver), for an opened radio.
  async function createUsbRadio(device, start, records, all, own) {
    const demo = window.WaveglassDemo;
    const limits = { ...demo.LIMITS, ...own }; // what its record says it takes
    const stages = [...limits.gains, ...limits.switches].map((x) => x.id);
    const none = { lna: 0, vga: 0, amp: false }; // a stage its record leaves out stays at rest
    const alone = stages.find((id) => !(id in none));
    if (alone) throw new Error(`this radio has no stage ${alone}: its record may name lna, vga and amp`);
    /** What is asked for of the radio, its gains on the steps its record names. */
    const allowed = (p, { gains, switches, ...u }) => {
      const flat = { ...u, ...gains, ...switches };
      const alien = Object.keys(none).find((k) => k in flat && !stages.includes(k));
      if (alien) throw new Error(`unknown parameter: ${alien}`);
      for (const g of limits.gains) if (g.id in flat) flat[g.id] = window.WaveglassParams.snap(g, flat[g.id]);
      return demo.validate(p, flat, limits);
    };
    const radio = await open(device);
    const pick = window.WaveglassProfiles.chosen(all);
    try { return await client(radio, start, records, all, { pick, limits, none, allowed }); } catch (e) { pick.leave(); await radio.close(); throw e; }
  }
  async function client(radio, start, records, all, { pick, limits, none, allowed }) {
    const demo = window.WaveglassDemo;
    const begins = Object.fromEntries([...limits.gains, ...limits.switches].map((x) => [x.id, x.default]));
    const rate = limits.rates.includes(start.rate) ? start.rate : limits.rates.includes(demo.DEFAULTS.rate) ? demo.DEFAULTS.rate : limits.rates[0];
    const freq = Math.min(limits.freq[1], Math.max(limits.freq[0], start.freq || demo.DEFAULTS.freq));
    // it starts where the page was; the front end of another radio stays with that one
    const { listen = 0, ...rest } = start;
    const kept = Object.fromEntries(Object.entries(rest).filter(([k]) => (k in demo.DEFAULTS && !(k in none)) || ['gains', 'switches'].includes(k)));
    // nobody asked for the station anew: one that this rate or centre does not reach is let go, not refused
    const first = allowed({ ...demo.DEFAULTS, ...none, ...begins, listen }, { ...kept, rate, freq });
    const at = (p) => ({ rate: p.rate, offset: p.listen ? p.listen - p.freq : 0 });
    // a receiver this page does not know, or knows otherwise, stays with the radio it was on
    try { pick.set(pick.ask({ profile: start.profile, parameters: start.parameters }, at(first))); } catch (_) { pick.set(pick.ask({}, at(first))); }
    let params = { ...first, ...pick.told };
    const wish = (u) => {
      const { radio: its, choice, expect } = window.WaveglassProfiles.parted(u);
      if (expect !== undefined && expect !== pick.number) throw new Error('somebody tuned since: read the plan again');
      const p = allowed(params, its);
      return [p, pick.ask(choice, at(p))];
    };
    await radio.setRate(params.rate);
    await radio.setFreq(params.freq);
    await radio.setLna(params.lna);
    await radio.setVga(params.vga);
    await radio.setAmp(params.amp);
    const subs = new Set();
    // the spectrum: algoglyph's analyser, the one the server runs (native/spectrum.rs)
    const wasm = await window.WaveglassDsp.load();
    let look = window.WaveglassDsp.spectrum(wasm, params.fft, limits.dc_spike);
    const ear = window.WaveglassDevices.apart(await window.WaveglassDsp.module(), records);
    const asks = window.WaveglassRules.late(() => window.WaveglassDsp.rules());
    let count = 0;
    let seq = 0;
    let worker = null;
    let inFlight = 0;
    let failure = null;
    let onBlock = () => {};
    const usb = { bytes: 0, bps: 0, drops: 0, since: performance.now() };
    const take = (i8) => {
      usb.bytes += i8.length;
      ear.offer(i8, params.rate, params.freq);
      if (count < 64) count += look.feed(i8.subarray(0, 4 * params.fft)); // two blocks of each transfer
      if (!worker) return;
      if (inFlight >= QUEUE) { usb.drops += 1; return; }
      inFlight += 1;
      const copy = i8.slice();
      worker.postMessage({ iq: copy, at: performance.now() }, [copy.buffer]);
    };
    const frame = () => {
      const now = performance.now();
      if (now - usb.since >= 1000) { usb.bps = (usb.bytes * 1000) / (now - usb.since); usb.bytes = 0; usb.since = now; }
      if (!count) return null;
      seq += 1;
      count = 0;
      const seen = look.take(params.freq, params.rate);
      const { rules } = pick.how;
      const ask = asks(rules);
      const by = window.WaveglassRules.floors(ask, seen);
      const { db, averages, floor, floors, noise, peaks } = (by && look.stand(params.freq, params.rate, by.value)) || seen;
      return { schema: 'frame/1', t: Date.now() / 1000, seq, freq: params.freq, rate: params.rate, fft: params.fft,
        bins: BINS, rbw: params.rate / params.fft, averages, gain: { lna: params.lna, vga: params.vga, amp: params.amp },
        listen: params.listen, mode: params.mode, profile: params.profile, configuration: pick.number, simulated: false, source: 'usb', floor, floors, noise, peaks, db, rules: window.WaveglassRules.said(rules, by, ask),
        devices: ear.heard(params.rate, params.freq), devices_need: ear.needs(params.rate, params.freq),
        usb: { bps: Math.round(usb.bps), drops: usb.drops }, channel: null };
    };
    const use = (p, next) => {
      if (p.fft !== params.fft || p.rate !== params.rate || p.freq !== params.freq) { look.free(); look = window.WaveglassDsp.spectrum(wasm, p.fft, limits.dc_spike); count = 0; }
      pick.set(next);
      params = { ...p, ...pick.told };
    };
    const stop = radio.start(take, (e) => { failure = e; });
    const timer = setInterval(() => {
      if (failure) { for (const s of subs) s.onState(`the radio stopped: ${failure.message}`, true); return; }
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
          params, limits: demo.offers(limits, all), tune_needs_token: false };
      },
      async tune(u) {
        const [p, next] = wish(u);
        const taken = {};
        try {
          for (const [k, set] of SETS) if (p[k] !== params[k]) { await radio[set](p[k]); taken[k] = p[k]; }
        } catch (e) {
          const q = demo.validate(params, taken, limits); // what the radio took before it refused the rest is where it is now
          use(q, pick.ask({}, at(q)));
          throw e;
        }
        use(p, next);
        return { ...params };
      },
      async plan(u) { return u ? pick.preview(wish(u)[1]) : pick.plan(); },
      connect(onFrame, onState) {
        const s = { onFrame, onState };
        subs.add(s);
        return () => subs.delete(s);
      },
      // The receiver in a Worker, fed from the radio's stream as it arrives.
      audioSource() {
        // nothing listened to (a new centre left the station outside): the centre itself
        let mine = null; // one that ends after another began leaves the other its samples
        return window.WaveglassDsp.receive(() => ({ feed: true, rate: params.rate, offset: params.listen ? params.listen - params.freq : 0,
          listen: params.listen, how: pick.how }),
        (q, perf) => { inFlight = Math.max(0, inFlight - 1); onBlock(q, perf); },
        null, (w) => { if (!w && worker !== mine) return; mine = w; worker = w; inFlight = 0; });
      },
      // the page's: the receiver's readings and what it costs, as each block comes back
      set onBlock(fn) { onBlock = fn; },
      async close() {
        clearInterval(timer);
        pick.leave();
        stop();
        look.free();
        ear.close();
        await radio.close();
      },
    };
  }

  /** The driver (src/gear/local.js): `tuning()` is what the page is tuned to, `records` the devices it can hear. */
  const make = ({ say, heard, tuning, records, profiles, onBlock }) => ({
    async open(device, { settings, limits }) {
      const from = { ...await tuning(), ...settings };
      const all = await profiles();
      const source = await createUsbRadio(device, from, records, all, limits).catch(async (e) => {
        if (device.opened) await device.close().catch(() => {}); // half open it would be lost to every other program
        throw e;
      });
      source.onBlock = (q, perf) => onBlock(q, perf); // its receiver's readings stand for the channel, as this browser's do (rx=browser)
      const { version } = (await source.status()).devices[0];
      return { source, note: say('{1} · firmware {2}', source.board, version || '?'), close: () => source.close() };
    },
    // the usual causes: another program holds the radio, or (Windows) it has no WinUSB driver
    why: (e) => say('could not open the radio: {1}', heard(e.message)),
  });
  window.WaveglassDrivers.push({ code: 'hackrf', api: 'usb', make });

  window.WaveglassUsb = { createUsbRadio, open, freqBytes, rateBytes, filterFor, lnaGain, vgaGain,
    REQ };
})();

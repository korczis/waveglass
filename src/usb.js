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
  // `freq` is the one place that corrects for the radio's crystal; every other frequency here is the true one
  const SETS = [['rate', 'setRate'], ['freq', 'setFreq'], ['lna', 'setLna'], ['vga', 'setVga'], ['amp', 'setAmp']];
  // After another frequency or rate the radio settles: so long, counted in samples, is held back. It counts from the
  // first transfer asked for after the last setting was answered. Those in flight then are held back whole, however
  // much that is: a page that was held up finds them full of what came before the setting. A gain or a switch alone
  // holds nothing back: the sound would drop out at each step of a slider. Its twin is `settle` in
  // native/radio/engine.rs, which reads away what the driver holds, passes over one more buffer and then counts the
  // same; test/usb-rest.test.mjs holds them together.
  const SETTLE_MS = 120;
  // So long the radio has for one control transfer, and the browser for letting go of it. The firmware answers
  // in milliseconds, so one that takes a second has stopped; and whoever closes it waits a few of these at most.
  const CONTROL_MS = 1000;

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

  /** What `asked` comes to, or `late` after CONTROL_MS. WebUSB takes no request back: what it answers later is nobody's. */
  const within = (asked, late) => new Promise((resolve, reject) => {
    // a page that was held up finds the timer and the answer waiting together: one more turn lets the answer in first
    const timer = setTimeout(() => setTimeout(() => reject(late)), CONTROL_MS);
    asked.then(resolve, reject).finally(() => clearTimeout(timer));
  });
  const letGo = (asked) => within(asked).catch(() => {});

  // ---- the device --------------------------------------------------------------------------------------
  // An opened HackRF: its requests, and the bulk stream of samples while it receives.
  async function open(device) {
    await device.open();
    // a device this page does not drive is given back: another program may want it
    try { return await driven(device); } catch (e) { await letGo(device.close()); throw e; }
  }
  async function driven(device) {
    if (!device.configuration || device.configuration.configurationValue !== 1) await device.selectConfiguration(1);
    const iface = device.configuration.interfaces[0];
    const alt = iface.alternates[0];
    const ep = alt.endpoints.find((e) => e.direction === 'in' && e.type === 'bulk');
    if (!ep) throw new Error('the device has no bulk IN endpoint: not a HackRF');
    await device.claimInterface(iface.interfaceNumber);
    let lost = false; // a request was never answered: nothing it is asked after that can be relied on
    let halted = null; // why nothing more is set: it failed, or it is being closed
    let resting = null;
    let rested = false;
    let rate = 0;
    let amp = null; // true or false once the radio said so, null while nobody knows: a page before this one may have left it on
    let asks = 0; // for the amplifier: the last one decides, for the radio answers them in their order
    const answer = async (request, asked) => {
      const late = new Error(`request ${request} did not answer in time`);
      const r = await within(asked, late).catch((e) => { lost = lost || e === late; throw e; });
      if (r.status !== 'ok') throw new Error(`request ${request} answered ${r.status}`);
      return r.data;
    };
    const out = (request, value = 0, index = 0, data) => answer(request, device.controlTransferOut({ requestType: 'vendor', recipient: 'device', request, value, index }, data));
    const into = (request, index, length) => answer(request, device.controlTransferIn({ requestType: 'vendor', recipient: 'device', request, value: 0, index }, length));
    // Refused, it may have been done all the same, so only one that was off and is asked off again is known to be off.
    // One that was unplugged has no power left for it.
    const amplifier = async (on) => {
      asks += 1;
      const mine = asks;
      const was = amp;
      amp = null;
      const is = await out(REQ.AMP_ENABLE, on ? 1 : 0).then(() => on, (e) => {
        if (mine === asks) amp = (was === false && !on) || e.name === 'NotFoundError' ? false : null;
        throw e;
      });
      if (mine === asks) amp = is;
    };
    // every setting comes through here, also the second request of a rate
    const set = (send, ...asked) => { if (halted) throw halted; return send(...asked); };
    // At rest, as far as it still listens: its amplifier off whatever else it answers. Both are sent at once, in this
    // order: a page that is being closed may not live to send a second. Once is enough: whoever asks has ended the tunes.
    const rest = () => {
      resting = resting || Promise.all([amplifier(false), out(REQ.SET_TRANSCEIVER_MODE, MODE_OFF)].map((t) => t.catch(() => {}))).then(() => { rested = true; });
      return resting;
    };
    const board = (await into(REQ.BOARD_ID_READ, 0, 1)).getUint8(0);
    if (!BOARDS[board]) throw new Error(`board id ${board} is not a HackRF One; this page drives only that`);
    const version = new TextDecoder().decode(new Uint8Array((await into(REQ.VERSION_STRING_READ, 0, 255)).buffer)).replace(/\0.*$/s, '');
    // whatever the radio was doing when a page last left it
    await out(REQ.SET_TRANSCEIVER_MODE, MODE_OFF);
    const gain = async (request, db) => {
      if (!(await set(into, request, db, 1)).getUint8(0)) throw new Error(`the radio refused a gain of ${db} dB`);
    };
    let reading = null;
    let asked = 0; // transfers so far: the number of the last one
    return {
      get asked() { return asked; },
      board: BOARDS[board], version, serial: device.serialNumber || '',
      get lost() { return lost; },
      get halted() { return halted; },
      get rested() { return rested; },
      /** Whether its amplifier is on; null when that is not known. */
      get amp() { return amp; },
      /** The rate it took, whether or not it took the filter that goes with it. */
      get rate() { return rate; },
      /** Nothing is set from now on; the first reason stands. */
      halt(why) { halted = halted || why; },
      rest,
      setFreq: async (hz) => set(out, REQ.SET_FREQ, 0, 0, freqBytes(hz)),
      // the radio narrows its filter by itself when the rate changes: set it after
      async setRate(hz) {
        await set(out, REQ.SAMPLE_RATE_SET, 0, 0, rateBytes(hz));
        rate = hz;
        const f = filterFor(hz * 0.75);
        await set(out, REQ.BASEBAND_FILTER_BANDWIDTH_SET, f & 0xffff, f >>> 16);
      },
      setLna: (db) => gain(REQ.SET_LNA_GAIN, lnaGain(db)),
      setVga: (db) => gain(REQ.SET_VGA_GAIN, vgaGain(db)),
      setAmp: async (on) => set(amplifier, on),
      // Receive: `take(bytes, number)` sees each transfer in order, until stop() or a failure (`fail`).
      // Transfers still waiting when it stops end as the interface is released (close()).
      start(take, fail) {
        let running = true;
        reading = (async () => {
          await out(REQ.SET_TRANSCEIVER_MODE, MODE_RX);
          const queue = [];
          // a transfer that ends as the interface is released is no failure of the page's
          const next = () => { const t = device.transferIn(ep.endpointNumber, TRANSFER); asked += 1; t.catch(() => {}); queue.push([t, asked]); };
          for (let i = 0; i < IN_FLIGHT; i++) next();
          while (running) {
            const [transfer, number] = queue.shift();
            const r = await transfer;
            if (!running) break;
            next();
            if (r.status !== 'ok') throw new Error(`the stream answered ${r.status}`);
            take(new Int8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength), number);
          }
        })().catch((e) => { if (running) { running = false; fail(e); } });
        return () => { running = false; };
      },
      async close() {
        await rest();
        await letGo(device.releaseInterface(iface.interfaceNumber));
        await letGo(device.close());
        await letGo(reading);
      },
    };
  }

  // ---- the page's client ---------------------------------------------------------------------------------
  // The same client the page has for the server and the demo: status, tune, connect (frames)
  // and audioSource (the receiver), for an opened radio.
  const FORGETS = { get: () => 0, set: () => true };
  /** `crystals`: the corrections this browser keeps, by a radio's serial number. */
  async function createUsbRadio(device, start, records, all, own, crystals = FORGETS) {
    const demo = window.WaveglassDemo;
    const limits = { ...demo.LIMITS, ...own, ppm: window.WaveglassCrystal.LIMITS }; // what its record says it takes
    const stages = [...limits.gains, ...limits.switches].map((x) => x.id);
    const none = { lna: 0, vga: 0, amp: false }; // a stage its record leaves out stays at rest
    const alone = stages.find((id) => !(id in none));
    if (alone) throw new Error(`this radio has no stage ${alone}: its record may name lna, vga and amp`);
    /** What is asked for of the radio, its gains on the steps its record names. */
    const allowed = (p, { gains, switches, ppm = p.ppm, ...u }) => {
      const flat = { ...u, ...gains, ...switches };
      const alien = Object.keys(none).find((k) => k in flat && !stages.includes(k));
      if (alien) throw new Error(`unknown parameter: ${alien}`);
      for (const g of limits.gains) if (g.id in flat) flat[g.id] = window.WaveglassParams.snap(g, flat[g.id]);
      return { ...demo.validate(p, flat, limits), ppm: window.WaveglassCrystal.read(ppm) };
    };
    const radio = await open(device);
    const pick = window.WaveglassProfiles.chosen(all);
    try { return await client(radio, start, records, all, { pick, limits, none, allowed, crystals }); } catch (e) { pick.leave(); await radio.close(); throw told(radio, e); }
  }
  /** Why it ended. An amplifier nobody can say is off is never passed over: it can harm the radio. */
  const told = (radio, why) => (radio.amp === null ? new Error(`${why.message}; whether its amplifier is on is unknown: unplug the radio`) : why);
  async function client(radio, start, records, all, { pick, limits, none, allowed, crystals }) {
    const demo = window.WaveglassDemo;
    const begins = Object.fromEntries([...limits.gains, ...limits.switches].map((x) => [x.id, x.default]));
    const rate = limits.rates.includes(start.rate) ? start.rate : limits.rates.includes(demo.DEFAULTS.rate) ? demo.DEFAULTS.rate : limits.rates[0];
    const freq = Math.min(limits.freq[1], Math.max(limits.freq[0], start.freq || demo.DEFAULTS.freq));
    // it starts where the page was; the front end of another radio stays with that one
    const { listen = 0, ...rest } = start;
    const goes = Object.fromEntries(Object.entries(rest).filter(([k]) => (k in demo.DEFAULTS && !(k in none)) || ['gains', 'switches'].includes(k)));
    // nobody asked for the station anew: one that this rate or centre does not reach is let go, not refused
    const first = allowed({ ...demo.DEFAULTS, ...none, ...begins, listen, ppm: crystals.get(radio.serial) }, { ...goes, rate, freq });
    const at = (p) => ({ rate: p.rate, offset: p.listen ? p.listen - p.freq : 0 });
    // a receiver this page does not know, or knows otherwise, stays with the radio it was on
    try { pick.set(pick.ask({ profile: start.profile, parameters: start.parameters }, at(first))); } catch (_) { pick.set(pick.ask({}, at(first))); }
    let params = { ...first, ...pick.told };
    const { centre } = window.WaveglassCrystal;
    let kept = true; // whether this browser keeps the correction
    const wish = (u) => {
      const { radio: its, choice, expect } = window.WaveglassProfiles.parted(u);
      if (expect !== undefined && expect !== pick.number) throw new Error('somebody tuned since: read the plan again');
      const p = allowed(params, its);
      return [p, pick.ask(choice, at(p))];
    };
    await radio.setRate(params.rate);
    await radio.setFreq(centre(params));
    await radio.setLna(params.lna);
    await radio.setVga(params.vga);
    await radio.setAmp(params.amp);
    const subs = new Set();
    // the spectrum: algoglyph's analyser, the one the server runs (native/spectrum.rs)
    const wasm = await window.WaveglassDsp.load();
    const ear = window.WaveglassDevices.apart(await window.WaveglassDsp.module(), records);
    let look = window.WaveglassDsp.spectrum(wasm, params.fft, limits.dc_spike);
    const asks = window.WaveglassRules.late(() => window.WaveglassDsp.rules());
    let count = 0;
    let seq = 0;
    let worker = null;
    let inFlight = 0;
    let lost = 0; // samples dropped since the last block that went to the receiver
    let epoch = 0; // of the samples: another one after a gap, so that the sound's receiver joins nothing over it
    let held = 0; // samples still to be held back: none is used while the radio is being retuned, nor until it settled
    let past = 0; // the last transfer that was in flight as the radio took its last setting: held back whole
    let tuned = Promise.resolve(); // the last tune asked for
    let onBlock = () => {};
    const usb = { bytes: 0, bps: 0, drops: 0, since: performance.now() };
    const take = (i8, number) => {
      usb.bytes += i8.length;
      const all = i8.length / 2;
      const early = number <= past ? all : Math.min(held, all);
      if (number > past) held -= early;
      ear.skip(early);
      i8 = i8.subarray(2 * early);
      if (!i8.length) return;
      ear.offer(i8, params.rate, params.freq);
      if (count < 64) count += look.feed(i8.subarray(0, 4 * params.fft)); // two blocks of each transfer
      if (!worker) return;
      if (inFlight >= QUEUE) { usb.drops += 1; lost += i8.length / 2; return; }
      inFlight += 1;
      const copy = i8.slice();
      worker.postMessage({ iq: copy, at: performance.now(), lost }, [copy.buffer]);
      lost = 0;
    };
    const frame = () => {
      const now = performance.now();
      if (now - usb.since >= 1000) { usb.bps = (usb.bytes * 1000) / (now - usb.since); usb.bytes = 0; usb.since = now; }
      if (!count) return null;
      seq += 1;
      count = 0;
      const seen = look.take(params.freq, params.rate);
      const { rules } = pick.how;
      const ask = asks(rules, params);
      const by = window.WaveglassRules.floors(ask, seen);
      const { db, averages, floor, floors, noise, peaks } = (by && look.stand(params.freq, params.rate, by.value)) || seen;
      return { schema: 'frame/1', t: Date.now() / 1000, seq, freq: params.freq, rate: params.rate, fft: params.fft,
        bins: BINS, rbw: params.rate / params.fft, averages, gain: { lna: params.lna, vga: params.vga, amp: radio.amp },
        listen: params.listen, mode: params.mode, profile: params.profile, configuration: pick.number, simulated: false, source: 'usb', floor, floors, noise, peaks, db, rules: window.WaveglassRules.said(rules, by, ask),
        devices: ear.heard(params.rate, params.freq), devices_need: ear.needs(params.rate, params.freq),
        usb: { bps: Math.round(usb.bps), drops: usb.drops }, channel: null };
    };
    const use = (p, next) => {
      if (p.fft !== params.fft || p.rate !== params.rate || centre(p) !== centre(params)) { look.free(); look = window.WaveglassDsp.spectrum(wasm, p.fft, limits.dc_spike); count = 0; }
      pick.set(next);
      params = { ...p, ...pick.told };
    };
    // a stream that failed: the radio is brought to rest, behind the tune under way
    const stop = radio.start(take, (e) => { radio.halt(e); tuned = tuned.then(radio.rest); });
    /** Throws why it ended, if it did, once it is known how its amplifier was left. */
    async function over() {
      if (!radio.halted) return;
      await radio.rest();
      throw told(radio, radio.halted);
    }
    async function tune(u) {
      await over();
      const [p, next] = wish(u);
      const of = (t, k) => (k === 'freq' ? centre(t) : t[k]);
      const moved = SETS.filter(([k]) => of(p, k) !== of(params, k));
      const retuned = moved.some(([k]) => k === 'rate' || k === 'freq');
      const settle = (rate) => { if (retuned) { held = Math.round((rate * SETTLE_MS) / 1000); past = radio.asked; epoch += 1; } };
      if (retuned) held = Infinity;
      const taken = {};
      try {
        for (const [k, set] of moved) { await radio[set](of(p, k)); taken[k] = p[k]; }
      } catch (e) {
        // the amplifier refused, on or off: it goes off, and one that refuses that too has stopped
        if (radio.amp === null && !radio.halted && !radio.lost) await radio.setAmp(false).then(() => { taken.amp = false; }, () => radio.halt(e));
        if (!radio.halted && !radio.lost) {
          const q = { ...demo.validate(params, { ...taken, rate: radio.rate }, limits), ppm: 'freq' in taken ? p.ppm : params.ppm }; // what the radio took before it refused the rest is where it is now
          use(q, pick.ask({}, at(q)));
          settle(q.rate);
          throw e;
        }
        radio.halt(e); // one that no longer answers has stopped: where it is nobody knows
        stop();
      }
      await over(); // it ended meanwhile, perhaps during the last setting
      use(p, next);
      settle(p.rate);
      if (u.ppm !== undefined) kept = crystals.set(radio.serial, p.ppm);
      return { ...params };
    }
    const timer = setInterval(() => {
      if (radio.halted) { // said once it is known how its amplifier was left
        if (radio.rested) for (const s of subs) s.onState(`the radio stopped: ${told(radio, radio.halted).message}`, true);
        return;
      }
      const f = frame();
      if (f) for (const s of subs) s.onFrame(f);
    }, 100);
    return {
      simulated: false,
      usb: true,
      board: radio.board,
      get amp() { return radio.amp; },
      get drops() { return usb.drops; },
      async status() {
        const meta = document.querySelector('meta[name="waveglass-revision"]');
        return { name: 'waveglass', revision: meta ? meta.content : 'dev', station: 'this computer', kernel: 'browser',
          simulated: false, devices: [{ driver: 'webusb', label: `${radio.board} (USB)`, version: radio.version, serial: radio.serial }],
          services: {}, versions: { libhackrf: '' },
          radio: { streaming: !radio.halted, viewers: subs.size, listeners: worker ? 1 : 0, overflows: usb.drops, crystal: { kept, error: kept ? null : 'this browser keeps no more' } },
          params: { ...params, amp: radio.amp }, limits: demo.offers(limits, all), tune_needs_token: false };
      },
      // one after another: each is read against what the one before it left in force
      tune(u) {
        const mine = tuned.then(() => tune(u));
        tuned = mine.catch(() => {});
        return mine;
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
          listen: params.listen, how: pick.how, epoch }),
        (q, perf) => { inFlight = Math.max(0, inFlight - 1); onBlock(q, perf); },
        null, (w) => { if (!w && worker !== mine) return; mine = w; worker = w; inFlight = 0; lost = 0; });
      },
      // the page's: the receiver's readings and what it costs, as each block comes back
      set onBlock(fn) { onBlock = fn; },
      async close() {
        radio.halt(new Error('the radio was closed'));
        radio.rest(); // at once: a page that is going away may not live to hear from the tune under way
        clearInterval(timer);
        pick.leave();
        stop();
        await tuned; // not for long: it sets nothing more, and what it has sent has its time
        look.free();
        ear.close();
        await radio.close();
      },
    };
  }

  /** The driver (src/gear/local.js): `tuning()` is what the page is tuned to, `records` the devices it can hear. */
  const make = ({ say, heard, tuning, records, profiles, onBlock, crystals }) => ({
    async open(device, { settings, limits }) {
      const from = { ...await tuning(), ...settings };
      const all = await profiles();
      const source = await createUsbRadio(device, from, records, all, limits, crystals).catch(async (e) => {
        if (device.opened) await letGo(device.close()); // half open it would be lost to every other program
        throw e;
      });
      source.onBlock = (q, perf) => onBlock(q, perf); // its receiver's readings stand for the channel, as this browser's do (rx=browser)
      const { version } = (await source.status()).devices[0];
      return { source, note: say('{1} · firmware {2}', source.board, version || '?'), close: () => source.close(),
        left: () => (source.amp === null ? say('whether its amplifier is on is unknown: unplug the radio') : '') };
    },
    // the usual causes: another program holds the radio, or (Windows) it has no WinUSB driver
    why: (e) => say('could not open the radio: {1}', heard(e.message)),
  });
  window.WaveglassDrivers.push({ code: 'hackrf', api: 'usb', make });

  window.WaveglassUsb = { createUsbRadio, open, freqBytes, rateBytes, filterFor, lnaGain, vgaGain,
    REQ, SETTLE_MS, CONTROL_MS };
})();

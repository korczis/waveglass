// A HackRF One for the browser test, installed before the page loads (page.addInitScript): the
// browser cannot be handed a real USB device, so navigator.usb is replaced by a model of one.
// It answers libhackrf's vendor requests as the firmware does (a request it does not know
// stalls), keeps the tuning they set, and streams 8-bit I and Q at the rate set, paced in real
// time: an FM station at STATION Hz (a 1 kHz tone, 50 kHz deviation, as complex IQ, so it lies on
// one side of the centre only), noise, and a small DC offset as a real radio has. Every control
// transfer is logged for the test to read (window.__fakeHackrf.log).
//
// Knobs, for the paths a real radio takes rarely: window.__fakeHackrf.set({ board, cancel,
// noBulk, fail: <request>, times: how often it fails (0: always), late: it does what it was asked and
// says that it failed, slow: ms until it answers, hang: <request> that is not answered, nor any after it,
// until answer(), loose_ms: after each setting it sends a carrier at a quarter of the rate for so long, as
// one that has not settled, and so does what a transfer already held as the setting came (`old` counts
// it), refuseGain, stall, keys: { hz, runs, every_s }, voice: { hz, tone } }), unplug(); a voice is a
// handheld's: 1 kHz at 1.5 kHz of deviation in narrow FM, and the low tone (CTCSS) under it at 500 Hz;
// sessionStorage 'fake-usb' =
// 'absent' makes the browser offer no WebUSB at all.
(() => {
  if (sessionStorage.getItem('fake-usb') === 'absent') {
    Object.defineProperty(navigator, 'usb', { value: undefined, configurable: true });
    return;
  }
  const STATION = 99.5e6;
  const TONE = 1000;
  const DEVIATION = 50e3;
  const knobs = { board: 2, cancel: false, noBulk: false, fail: 0, times: 0, late: false, slow: 0, hang: 0, loose_ms: 0, refuseGain: false, stall: false, keys: null, voice: null, known: true };
  let loose = 0; // samples until the radio has settled
  let made = 0; // samples since the page loaded, the clock of a keyed device
  const radio = { mode: 0, freq: 0, rate: 10e6, filter: 0, lna: 0, vga: 0, amp: 0 };
  const log = [];
  const listeners = { connect: new Set(), disconnect: new Set() };
  const SIN = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) SIN[i] = Math.sin((2 * Math.PI * i) / 4096);
  let carrier = 0;
  let tone = 0;
  let [spoken, called, talks] = [0, 0, 0]; // the voice: its sound, its low tone and its carrier
  let seed = 1;
  let due = 0;
  let pending = [];
  let old = 0; // samples made before a setting and given after it
  let line = Promise.resolve(); // control transfers are answered one after another
  let stuck = null; // the one that hangs

  const ok = (data) => ({ status: 'ok', data });
  const bytes = (...v) => new DataView(Uint8Array.from(v).buffer);
  const vendor = (setup) => setup.requestType === 'vendor' && setup.recipient === 'device';
  // whether this request is one that fails; one unplugged answers nothing at all
  async function fails(setup, asked) {
    if (setup.request === knobs.hang) await new Promise((resolve, reject) => { stuck = { resolve, reject }; });
    if (knobs.slow) await new Promise((r) => { setTimeout(r, knobs.slow); });
    if (!asked.opened) throw new DOMException('The device was disconnected.', 'NotFoundError');
    if (!vendor(setup)) return true;
    if (setup.request !== knobs.fail) return false;
    if (knobs.times && !(knobs.times -= 1)) knobs.fail = 0;
    return true;
  }
  const inLine = (job) => { const mine = line.then(job); line = mine.catch(() => {}); return mine; };
  // what the transfers in flight already hold as a setting comes was made before it
  function collect() {
    for (const p of pending) {
      const due = Math.floor((p.n - ((p.due - performance.now()) * radio.rate) / 1000) / 4) * 4;
      const more = Math.min(p.n, due) - p.have;
      if (!(more > 0)) continue; // not begun
      p.parts.push(samples(more, knobs.loose_ms > 0));
      p.have += more;
      old += more;
    }
  }
  const u32 = (d, at) => new DataView(d instanceof ArrayBuffer ? d : d.buffer).getUint32(at, true);

  // the next `n` complex samples, as the radio would send them now
  function samples(n, before = false) {
    const out = new Int8Array(2 * n);
    const off = STATION - radio.freq;
    const heard = Math.abs(off) < radio.rate / 2 - 100e3;
    const toneStep = Math.round((TONE / radio.rate) * 4294967296);
    const { hz = 0, runs = [], every_s: every = 1 } = knobs.keys || {};
    const sends = knobs.keys && Math.abs(hz - radio.freq) < radio.rate / 2;
    const speaks = knobs.voice && Math.abs(knobs.voice.hz - radio.freq) < radio.rate / 2 && knobs.voice;
    const edges = [];
    for (const us of runs) edges.push((edges[edges.length - 1] || 0) + (us * radio.rate) / 1e6);
    let run = 0;
    for (let i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const noise = ((seed >>> 16) % 7) - 3;
      let re = 2 + noise;
      let im = noise >> 1;
      if (heard) {
        tone = (tone + toneStep) >>> 0;
        const f = off + DEVIATION * SIN[tone >>> 20];
        carrier = (carrier + Math.round((f / radio.rate) * 4294967296)) >>> 0;
        const k = carrier >>> 20;
        re += 50 * SIN[(k + 1024) & 4095];
        im += 50 * SIN[k];
      }
      if (speaks) {
        spoken = (spoken + toneStep) >>> 0;
        called = (called + Math.round((speaks.tone / radio.rate) * 4294967296)) >>> 0;
        const f = speaks.hz - radio.freq + 1500 * SIN[spoken >>> 20] + 500 * SIN[called >>> 20];
        talks = (talks + Math.round((f / radio.rate) * 4294967296)) >>> 0;
        re += 30 * SIN[((talks >>> 20) + 1024) & 4095];
        im += 30 * SIN[talks >>> 20];
      }
      if (sends) { // the carrier is on in every other run of the burst
        const at = (made + i) % Math.round(every * radio.rate);
        if (at === 0) run = 0;
        while (run < edges.length && edges[run] <= at) run += 1;
        if (run < edges.length && run % 2 === 0) {
          const k = Math.floor((((hz - radio.freq) * ((made + i) % radio.rate)) / radio.rate) * 4096);
          re += 40 * SIN[(k + 1024) & 4095];
          im += 40 * SIN[k & 4095];
        }
      }
      if (before || loose > 0) {
        if (!before) loose -= 1;
        re += [60, 0, -60, 0][i & 3];
        im += [0, 60, 0, -60][i & 3];
      }
      out[2 * i] = re;
      out[2 * i + 1] = im;
    }
    made += n;
    return out;
  }
  const cancel = (why) => { for (const p of pending) p.reject(new DOMException(why, 'AbortError')); pending = []; };
  const end = (why) => { if (stuck) stuck.reject(new DOMException(why, 'AbortError')); stuck = null; cancel(why); };

  const ep = { endpointNumber: 1, direction: 'in', type: 'bulk', packetSize: 512 };
  const configuration = { configurationValue: 1, interfaces: [{ interfaceNumber: 0, claimed: false,
    alternates: [{ alternateSetting: 0, interfaceClass: 255, get endpoints() { return knobs.noBulk ? [] : [ep]; } }] }] };
  const device = {
    vendorId: 0x1d50, productId: 0x6089, productName: 'HackRF One', serialNumber: '0000000000000000fake',
    opened: false, configuration: null,
    async open() { this.opened = true; },
    async close() { this.opened = false; end('The device was closed.'); },
    async selectConfiguration(v) { if (v === 1) this.configuration = configuration; },
    async claimInterface(n) { configuration.interfaces[n].claimed = true; },
    async releaseInterface(n) { configuration.interfaces[n].claimed = false; cancel('The transfer was cancelled.'); },
    async forget() { log.push({ forget: true }); },
    controlTransferOut(setup, data) {
      const d = data ? Array.from(new Uint8Array(data instanceof ArrayBuffer ? data : data.buffer)) : [];
      log.push({ dir: 'out', request: setup.request, value: setup.value, index: setup.index, data: d });
      return inLine(() => this.takes(setup, data, d));
    },
    async takes(setup, data, d) {
      const failed = await fails(setup, this);
      if (failed && !knobs.late) return { status: 'stall' };
      if (setup.request !== 1) collect();
      switch (setup.request) {
        case 1: if (setup.value > 1) return { status: 'stall' }; radio.mode = setup.value; due = performance.now(); break;
        case 6: radio.rate = u32(data, 0) / u32(data, 4); break;
        case 7: radio.filter = setup.value | (setup.index << 16); break;
        case 16: radio.freq = u32(data, 0) * 1e6 + u32(data, 4); break;
        case 17: radio.amp = setup.value; break;
        default: return { status: 'stall' };
      }
      if (setup.request !== 1) loose = (knobs.loose_ms * radio.rate) / 1000;
      return { status: failed ? 'stall' : 'ok', bytesWritten: d.length };
    },
    controlTransferIn(setup, length) {
      log.push({ dir: 'in', request: setup.request, value: setup.value, index: setup.index, length });
      return inLine(() => this.answers(setup));
    },
    async answers(setup) {
      if (await fails(setup, this)) return { status: 'stall' };
      if (setup.request > 15) collect();
      if (setup.request > 15) loose = (knobs.loose_ms * radio.rate) / 1000;
      switch (setup.request) {
        case 14: return ok(bytes(knobs.board));
        case 15: return ok(new DataView(new TextEncoder().encode('2024.02.1 (fake)\0').buffer));
        case 19: radio.lna = setup.index; return ok(bytes(knobs.refuseGain || setup.index % 8 || setup.index > 40 ? 0 : 1));
        case 20: radio.vga = setup.index; return ok(bytes(setup.index % 2 || setup.index > 62 ? 0 : 1));
        default: return { status: 'stall' };
      }
    },
    transferIn(endpoint, length) {
      return new Promise((resolve, reject) => {
        const entry = { reject, n: length / 2, due: Infinity, parts: [], have: 0 };
        pending.push(entry);
        const tick = () => {
          if (!pending.includes(entry)) return;
          if (radio.mode !== 1) { setTimeout(tick, 20); return; }
          if (knobs.stall) { pending = pending.filter((p) => p !== entry); resolve({ status: 'stall', data: new DataView(new ArrayBuffer(0)) }); return; }
          const n = length / 2;
          due += (n / radio.rate) * 1000;
          const now = performance.now();
          if (due < now - 500) due = now; // a page that fell behind does not get a backlog
          entry.due = due;
          setTimeout(function give() {
            if (!pending.includes(entry)) return;
            // an endpoint fills its transfers in order; on a busy machine the timers do not keep to it
            if (pending[0] !== entry) { setTimeout(give, 1); return; }
            pending = pending.filter((p) => p !== entry);
            const whole = new Int8Array(2 * n);
            let at = 0;
            for (const part of [...entry.parts, samples(n - entry.have)]) { whole.set(part, at); at += part.length; }
            resolve(ok(new DataView(whole.buffer)));
          }, Math.max(0, due - now));
        };
        tick();
      });
    },
  };
  const usb = {
    async requestDevice(opts) {
      log.push({ requestDevice: opts.filters });
      if (knobs.cancel) throw new DOMException("Failed to execute 'requestDevice' on 'USB': No device selected.", 'NotFoundError');
      if (!opts.filters.some((f) => f.vendorId === device.vendorId && f.productId === device.productId)) {
        throw new DOMException("Failed to execute 'requestDevice' on 'USB': No device selected.", 'NotFoundError');
      }
      return device;
    },
    async getDevices() { return knobs.known ? [device] : []; },
    addEventListener(type, fn) { listeners[type].add(fn); },
    removeEventListener(type, fn) { listeners[type].delete(fn); },
  };
  Object.defineProperty(navigator, 'usb', { value: usb, configurable: true });
  window.__fakeHackrf = {
    log, radio, knobs,
    get old() { return old; },
    answer() { knobs.hang = 0; stuck.resolve(); stuck = null; },
    set(k) { Object.assign(knobs, k); },
    unplug() {
      device.opened = false;
      end('The device was disconnected.');
      for (const fn of listeners.disconnect) fn({ type: 'disconnect', device });
    },
  };
})();

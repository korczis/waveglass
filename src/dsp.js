// algoglyph's DSP in the page: the wasm32 module scripts/native.sh builds from the revision
// native/Cargo.toml pins, inlined by scripts/build.mjs. The same ag_dsp_* ABI the server is
// built on: receivers (broadcast FM with stereo and RDS, narrowband FM, AM) and the
// transmitter the public demo runs its invented stations through.
//
// The page compiles the module once; the demo's air (its transmitters and the receiver) runs in a
// Worker made of this very file's code, so a busy block never stalls the page and a hidden tab
// does not throttle the timer that paces it.
(function () {
  'use strict';

function factory(root) {
  const ABI = 1;
  const MODULATION = { wfm: 0, nfm: 1, am: 2 };
  let exports = null;
  let compiled = null;

  // The module, compiled from the page's inlined bytes (in the page only).
  async function module() {
    if (!compiled) {
      const b64 = root.document.getElementById('agdsp-wasm').textContent.trim();
      compiled = await WebAssembly.compile(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    return compiled;
  }

  // An instance: of `mod` where given (a Worker is handed the page's), else of the page's module.
  async function load(mod) {
    if (exports) return exports;
    const x = (await WebAssembly.instantiate(mod || (await module()), {})).exports;
    if (x.ag_dsp_abi() !== ABI) throw new Error(`agdsp ABI ${x.ag_dsp_abi()}, expected ${ABI}`);
    exports = x;
    return x;
  }

  const num = (v) => (Number.isFinite(v) ? v : null);
  const round = (v, digits) => (num(v) === null ? null : Math.round(v * 10 ** digits) / 10 ** digits);
  // The newest `most` numbers of what was there and a block after it, however the stream was cut
  // (proofs/Waveglass/Symbols.lean). A frame carries as many points as the server's (native/symbols.rs).
  const MOST = 256;
  const newest = (was, block, most = 2 * MOST) => [...was, ...block.slice(-most)].slice(-most);

  // One handle: views on wasm memory are made after every call, since a call may grow it.
  class Block {
    constructor(x, h, what) {
      if (!h) throw new Error(`${what} refused`);
      this.x = x;
      this.h = h;
    }
    view(ptr, n) { return new Float32Array(this.x.memory.buffer, ptr, n); }
    // Complex samples in (I, Q interleaved; floats, or 16-bit integers with full scale 32768),
    // what came out: audio, or IQ for a channelizer.
    process(iq) {
      const n = iq.length / 2;
      let k;
      if (iq instanceof Int16Array) {
        const at = this.x.ag_dsp_input_i16(this.h, n); // may grow the memory: its buffer after
        new Int16Array(this.x.memory.buffer, at, iq.length).set(iq);
        k = this.x.ag_dsp_run_i16(this.h, n);
      } else {
        this.view(this.x.ag_dsp_input(this.h, n), iq.length).set(iq);
        k = this.x.ag_dsp_run(this.h, n);
      }
      return this.view(this.x.ag_dsp_output(this.h), k * (this.wide || 1)).slice();
    }
    get level() { return num(this.x.ag_dsp_level(this.h)); }
    free() { if (this.h) this.x.ag_dsp_free(this.h); this.h = 0; }
  }

  class Receiver extends Block {
    // WFM's output is left and right interleaved while stereo is on; mono otherwise.
    setStereo(on) { this.stereo = !!this.x.ag_dsp_wfm_stereo(this.h, on ? 1 : 0) && on; }
    setBlend(on) { this.x.ag_dsp_wfm_blend(this.h, on ? 1 : 0); }
    // The channel filter, the rest of the receiver kept (its pilot lock, stereo share, RDS).
    setWidth(hz) {
      if (!this.x.ag_dsp_set_width(this.h, hz)) throw new Error(`the receiver refused a width of ${hz} Hz`);
      this.width = hz;
    }
    get snr() { return num(this.x.ag_dsp_snr(this.h)); }
    // Squelch, AFC and CTCSS of a receiver of speech: the same rules as native/receiver.rs. The AFC follows
    // only what a squelch hears, so alone it gets the usual one, held open.
    setAids({ noise_squelch: squelch = 0, hang = 0, afc = 0, ctcss = false }) {
      const rules = squelch ? [squelch, squelch / 1.5, hang / 1000] : afc ? [6, 4, 0.25] : [0, 0, 0];
      const taken = this.x.ag_dsp_squelch(this.h, ...rules) && this.x.ag_dsp_afc(this.h, afc, afc ? 0.2 : 0);
      if (!taken) throw new Error(`the receiver refused a squelch of ${squelch} dB with ${afc} Hz of AFC`);
      this.x.ag_dsp_squelch_force(this.h, squelch ? 0 : 2);
      this.x.ag_dsp_ctcss(this.h, ctcss ? 1 : 0);
      this.aids = { squelch, ctcss };
      return this;
    }
    // What it reads of the carrier it is on: its offset from the dial while one is heard, whether the
    // squelch is open where there is one, and the tone under the voice.
    carrier() {
      if (!this.aids) return {};
      const there = this.x.ag_dsp_squelch_noise(this.h) <= -3.5; // NaN without a squelch: nobody listens for one
      return { offset: there ? Math.round(this.x.ag_dsp_offset(this.h)) : null,
        open: this.aids.squelch ? !!this.x.ag_dsp_squelch_open(this.h) : null,
        tone: this.aids.ctcss ? Math.round(this.x.ag_dsp_ctcss_hz(this.h) * 10) / 10 || null : null };
    }
    get cutoff() { return num(this.x.ag_dsp_cutoff(this.h)); }
    get pilot() { return num(this.x.ag_dsp_pilot(this.h)); }
    get separation() { return num(this.x.ag_dsp_separation(this.h)); }
    rds() {
      const p = this.x.ag_dsp_rds(this.h);
      const n = this.x.ag_dsp_rds_len(this.h);
      if (!p || !n) return null;
      return JSON.parse(new TextDecoder().decode(new Uint8Array(this.x.memory.buffer, p, n)));
    }
    // Always two channels, interleaved, as the player takes them.
    frames(iq) {
      const out = this.process(iq);
      if (this.stereo) return out;
      const two = new Float32Array(out.length * 2);
      for (let i = 0; i < out.length; i++) two[2 * i] = two[2 * i + 1] = out[i];
      return two;
    }
  }

  // Averaged power spectra of `size` samples each, shown as `bins` levels in dBFS, from a radio's
  // 8-bit IQ. The rules of the peaks are the server's (native/spectrum.rs).
  class Spectrum extends Block {
    // Whole blocks only, so nothing of one moment is joined to the next; returns how many there were.
    feed(i8) {
      const n = Math.floor(i8.length / 2 / this.size) * this.size;
      if (!n) return 0;
      const at = this.x.ag_dsp_input_i8(this.h, n);
      new Int8Array(this.x.memory.buffer, at, 2 * n).set(i8.subarray(0, 2 * n));
      this.x.ag_dsp_run_i8(this.h, n);
      return n / this.size;
    }
    // What was fed since the last take, as a frame says it.
    take(freq, rate) {
      const tenth = (v) => Math.round(v * 10) / 10;
      const n = this.x.ag_dsp_spectrum_take(this.h);
      const db = Array.from(this.view(this.x.ag_dsp_output(this.h), n), tenth);
      const k = this.x.ag_dsp_spectrum_peaks(this.h, 16, 8, 6);
      const rows = new Float64Array(this.x.memory.buffer, this.x.ag_dsp_spectrum_peaks_data(this.h), 4 * k);
      const peaks = Array.from({ length: k }, (_, i) => ({ hz: freq + rate * rows[4 * i + 1], db: tenth(rows[4 * i + 2]), bin: rows[4 * i] }));
      return { db, averages: this.x.ag_dsp_spectrum_averages(this.h), floor: tenth(this.x.ag_dsp_spectrum_floor(this.h)), peaks };
    }
  }
  function spectrum(x, size, bins) {
    const s = new Spectrum(x, x.ag_dsp_spectrum_new(size, bins), `a spectrum of ${size} samples`);
    s.size = size;
    return s;
  }

  // An invented station that sends symbols (native/symbols.rs), for the demo's air.
  class Sender {
    constructor(x, rate, offset, levelDb, { row, symbolRate, rolloff }) {
      this.x = x;
      this.h = x.wg_symbols_new(rate, offset, levelDb);
      const name = new TextEncoder().encode(row);
      const at = x.wg_symbols_text(this.h, name.length); // may grow the memory, so the view is made after it
      new Uint8Array(x.memory.buffer, at, name.length).set(name);
      if (!x.wg_symbols_open(this.h, symbolRate, rolloff)) { this.free(); throw new Error(`no station sends ${row} at ${symbolRate} symbols a second`); }
    }
    make(n) {
      const at = this.x.wg_symbols_run(this.h, n); // may grow the memory too
      return new Float32Array(this.x.memory.buffer, at, 2 * n).slice();
    }
    free() { this.x.wg_symbols_free(this.h); }
  }

  class Transmitter extends Block {
    setStereo(rightHz) { this.x.ag_dsp_tx_stereo(this.h, rightHz); return this; }
    setRds(pi, pty, ps, rt) {
      const bytes = new TextEncoder().encode(ps + rt);
      const at = this.x.ag_dsp_text(this.h, bytes.length); // may grow the memory, so the view is made after it
      new Uint8Array(this.x.memory.buffer, at, bytes.length).set(bytes);
      this.x.ag_dsp_tx_rds(this.h, pi, pty, new TextEncoder().encode(ps).length, bytes.length);
      return this;
    }
    setNoise(levelDb, seed) { this.x.ag_dsp_tx_noise(this.h, levelDb, seed); return this; }
    // The next n complex samples.
    make(n) {
      const k = this.x.ag_dsp_run(this.h, n);
      return this.view(this.x.ag_dsp_output(this.h), 2 * k).slice();
    }
  }

  // The receivers by the block a profile names, with the values its plan says: the same call as
  // native/receiver.rs makes. `v` holds every parameter of the block (native/profile/blocks.json).
  const RECEIVER = {
    'waveglass.block.receiver.fm-broadcast': (x, rate, offset, v) => x.ag_dsp_wfm_new(rate, offset, v.deemph, v.width / 2, v.width / 2 + 60000),
    'waveglass.block.receiver.fm-voice': (x, rate, offset, v) => x.ag_dsp_nfm_new(rate, offset, v.width / 2, v.deviation, v.audio_cut),
    'waveglass.block.receiver.am-voice': (x, rate, offset, v) => x.ag_dsp_am_new(rate, offset, v.width),
  };
  // Every other receiver is a modulation of algoglyph's by its name (native/profile/live.json).
  const LIVE = 'waveglass.block.algoglyph.';
  class Live extends Receiver {
    name(text) {
      const bytes = new TextEncoder().encode(text);
      const at = this.x.ag_dsp_text(this.h, bytes.length); // may grow the memory, so the view is made after it
      new Uint8Array(this.x.memory.buffer, at, bytes.length).set(bytes);
      return bytes.length;
    }
    open(row, values) {
      const code = this.x.ag_dsp_modem_open(this.h, this.name(row));
      if (code) throw new Error(`the ${row} receiver refused (${code})`);
      for (const [id, v] of Object.entries(values)) {
        if (id === 'width') this.setWidth(v);
        else if (this.x.ag_dsp_modem_set(this.h, this.name(id), Number(v))) throw new Error(`the ${row} receiver refused ${id} ${v}`);
      }
      this.wide = this.status().wide;
      this.points = this.wide === 2 ? [] : null; // two numbers a moment, and none of them sound
      if (this.points) this.bandwidth = Math.round(values['symbol-rate'] * (1 + values.rolloff));
      return this;
    }
    status() {
      const at = this.x.ag_dsp_modem_status(this.h);
      const [, wide, rate, locked, evm, carrier] = new Float64Array(this.x.memory.buffer, at, 6);
      return { wide, rate, locked: locked === 1, evm, carrier };
    }
    /** What a receiver of symbols reads, as a frame of the server says it; nothing of one that gives sound. */
    symbols() {
      if (!this.points) return {};
      const { rate, locked, evm, carrier } = this.status();
      return { bandwidth: this.bandwidth, symbols: { rate: round(rate, 1), locked, evm: round(evm, 4), carrier: round(carrier, 1), points: this.points.map((v) => round(v, 3)) } };
    }
    /** Sound for the player; of a receiver of symbols none: its points are kept for the drawing. */
    frames(iq) {
      if (!this.points) return super.frames(iq);
      this.points = newest(this.points, this.process(iq));
      return null;
    }
    setWidth(hz) {
      if (this.x.ag_dsp_modem_set(this.h, this.name('width'), hz)) throw new Error(`the receiver refused a width of ${hz} Hz`);
      this.width = hz;
    }
  }
  function receiver(x, { block, values }, rate, offset) {
    if (block.startsWith(LIVE)) {
      const r = new Live(x, x.ag_dsp_modem_new(rate, offset), block);
      try {
        return r.open(block.slice(LIVE.length), values);
      } catch (e) { r.free(); throw e; } // a receiver that is not handed on is nobody's to free
    }
    if (!RECEIVER[block]) throw new Error('this receiver gives nothing to hear');
    const r = new Receiver(x, RECEIVER[block](x, rate, offset, values), block);
    if (block.endsWith('-voice')) try { r.setAids(values); } catch (e) { r.free(); throw e; }
    return r;
  }
  function transmitter(x, mode, rate, offset, levelDb, toneHz, deviation) {
    return new Transmitter(x, x.ag_dsp_tx_new(rate, MODULATION[mode], offset, levelDb, toneHz, deviation), 'transmitter');
  }

  const sender = (x, rate, offset, levelDb, what) => new Sender(x, rate, offset, levelDb, what);

  root.WaveglassDsp = { module, load, receiver, transmitter, sender, spectrum, newest, RECEIVER, ABI, MOST };
}

// The Worker's side. A plan says what the receiver listens to and how: its rate, the
// block and values of its profile (`how`), and where its IQ comes from: `txs`, the demo's
// transmitters (offset, level, tone, deviation, stereo, RDS, noise), made here and paced `lead`
// seconds ahead of the Worker's clock as a radio's stream would be; or `url`, the server's
// channel (/api/iq: 16-bit I and Q at the plan's rate), paced by the network; or `feed`, the
// page's own radio (a HackRF over USB, src/usb.js): 8-bit I and Q at the radio's rate, the station
// `offset` Hz from its centre, posted by the page as it arrives. Each block is answered with its
// audio (transferred; none of a receiver of symbols, whose points are among its readings) and the
// receiver's readings.
function air(self) {
  const dsp = self.WaveglassDsp;
  let x = null;
  let plan = null;
  let txKey = null;
  let rxKey = null;
  let rx = null;
  let txs = [];
  let started = 0;
  let sent = 0;
  // What the receiver costs: its time over the audio's time (1 = the machine only just keeps
  // up), smoothed over about a second, and the bytes of IQ a second the network brought.
  const perf = { load: 0, bps: 0, reconnects: 0 };
  let bytes = 0;
  let since = 0;
  const fail = (e) => self.postMessage({ error: String((e && e.message) || e) });
  const waiting = []; // the page's radio's blocks that come before the module is ready
  // The stations on the air and the receiver are rebuilt apart: a new mode keeps the
  // transmitters (their phase, their noise), a retune keeps the receiver, and a new width
  // changes only the receiver's filter.
  const freeTx = () => { for (const t of txs) t.free(); txs = []; };
  const freeRx = () => { if (rx) rx.free(); rx = null; };
  const buildRx = (p) => { freeRx(); rx = dsp.receiver(x, p.how, p.rate, p.offset || 0); rx.width = p.how.values.width; };
  // a retune, another centre or another receiver builds it anew: no state, no RDS carried over; what
  // it can change as it runs does not
  const keyOf = ({ listen, rate, offset, how: { block, values: { width, stereo, blend, ...fixed } } }) => JSON.stringify([listen, rate, offset, block, fixed]);
  const buildTx = (p) => {
    freeTx();
    for (const t of p.txs) {
      if (t.symbols) { txs.push(dsp.sender(x, p.rate, t.offset, t.level, t.symbols)); continue; }
      const b = dsp.transmitter(x, t.mode, p.rate, t.offset, t.level, t.tone, t.deviation);
      txs.push(b);
      if (t.stereo) b.setStereo(t.right);
      if (t.rds) b.setRds(t.rds.pi, t.rds.pty, t.rds.ps, t.rds.rt);
      if (t.noise != null) b.setNoise(t.noise, t.seed);
    }
  };
  // One block of IQ through the receiver the plan asks for: floats, or 16-bit integers.
  const receive = (iq) => {
    const t0 = performance.now();
    const { width, stereo, blend } = plan.how.values;
    if (keyOf(plan) !== rxKey) { rxKey = keyOf(plan); buildRx(plan); }
    else if (width !== rx.width) { rx.setWidth(width); rx.width = width; }
    rx.setStereo(stereo !== false);
    rx.setBlend(blend !== false);
    const frames = rx.frames(iq);
    const rds = plan.how.station ? rx.rds() : null;
    // mono out mixes no L-R in, whatever the stereo decoder would allow
    // `listen`: whose readings these are; after a retune the page still holds the last station's
    const quality = { listen: plan.listen, db: rx.level, snr: rx.snr, cutoff: rx.cutoff, pilot: rx.pilot,
      separation: rx.stereo ? rx.separation : 0, rds: rds && rds.blocks ? rds : null, ...rx.carrier(), ...(rx.symbols ? rx.symbols() : {}) };
    const now = performance.now();
    const k = Math.min(1, iq.length / 2 / plan.rate); // a block's share of a second
    perf.load += k * ((now - t0) / 1000 / (iq.length / 2 / plan.rate) - perf.load);
    if (now - since >= 1000) {
      if (since) perf.bps = (bytes * 1000) / (now - since);
      bytes = 0;
      since = now;
    }
    self.postMessage({ frames, quality, perf }, frames ? [frames.buffer] : []);
  };
  const step = () => {
    try {
      if (plan.txKey !== txKey) { txKey = plan.txKey; buildTx(plan); }
      const iq = txs[0].make(plan.block);
      for (let i = 1; i < txs.length; i++) {
        const s = txs[i].make(plan.block);
        for (let j = 0; j < iq.length; j++) iq[j] += s[j];
      }
      receive(iq);
      sent += plan.block / plan.rate;
      const ahead = sent - (performance.now() - started) / 1000;
      setTimeout(step, Math.max(0, (ahead - plan.lead) * 1000));
    } catch (e) {
      // untested: the demo's air throws on no plan the page makes (errors: see the IQ stream's)
      fail(e);
    }
  };
  // The server's channel: whole blocks of I and Q (4 bytes a sample) as the network brings them.
  // A stream that ends or fails is opened again, `plan.retries` times in a row at most (a stream
  // that brought a block counts as a success); then the Worker reports the last failure.
  const net = async () => {
    let failures = 0;
    for (;;) {
      let brought = false;
      try {
        const res = await fetch(plan.url, { cache: 'no-store' });
        if (!res.ok) throw new Error(`${plan.url}: HTTP ${res.status}`);
        const reader = res.body.getReader();
        const size = plan.block * 4;
        let held = new Uint8Array(0);
        for (;;) {
          const { value, done } = await reader.read();
          if (done) throw new Error('the server ended the IQ stream');
          bytes += value.length;
          const all = new Uint8Array(held.length + value.length);
          all.set(held);
          all.set(value, held.length);
          let at = 0;
          for (; at + size <= all.length; at += size) {
            receive(new Int16Array(all.slice(at, at + size).buffer));
            brought = true;
            failures = 0;
          }
          held = all.slice(at);
        }
      } catch (e) {
        if (!brought) failures += 1;
        if (failures > (plan.retries ?? 3)) { fail(e); return; }
        perf.reconnects += 1;
        self.postMessage({ note: `reconnecting: ${(e && e.message) || e}`, perf });
        await new Promise((r) => setTimeout(r, plan.retryMs ?? 1000));
      }
    }
  };
  // The page's radio: 8-bit samples, full scale 128, as the receiver's 16-bit ones; blocks that
  // come before the module is ready wait for it (`waiting`).
  const feed = (i8) => {
    bytes += i8.length;
    const iq = new Int16Array(i8.length);
    for (let i = 0; i < i8.length; i++) iq[i] = i8[i] << 8;
    receive(iq);
  };
  self.onmessage = async (e) => {
    if (e.data.iq) { if (x) feed(e.data.iq); else waiting.push(e.data.iq); return; }
    if (e.data.plan) plan = e.data.plan;
    if (!e.data.module) return;
    try {
      x = await dsp.load(e.data.module);
    } catch (err) {
      fail(err);
      return;
    }
    if (plan.url) { net(); return; }
    if (plan.feed) { for (const i8 of waiting.splice(0)) feed(i8); return; }
    started = performance.now();
    step();
  };
}

  factory(window);
  // A Worker running this file's factory and its air, from source: the page is one file.
  window.WaveglassDsp.air = () => new Worker(URL.createObjectURL(new Blob(
    [`'use strict';(${factory})(self);(${air})(self);`], { type: 'text/javascript' })));
  // An audio source for the player (audio.js): a Worker given the page's compiled module and
  // `plan()`, sent again whenever it changes, pushing the audio it makes; `onBlock` sees each
  // block's readings. It ends when the player stops (`signal`) or the Worker fails. `onWorker` is
  // handed the Worker as it starts and null as it ends: a plan with `feed` gets its IQ from there.
  window.WaveglassDsp.receive = (plan, onBlock, onNote, onWorker) => async (push, signal) => {
    const dsp = window.WaveglassDsp;
    const worker = dsp.air();
    if (onWorker) onWorker(worker);
    let poll = 0;
    try {
      await new Promise((resolve, reject) => {
        if (signal.aborted) { resolve(); return; }
        signal.addEventListener('abort', resolve, { once: true });
        worker.onerror = (e) => reject(new Error(e.message || 'the DSP worker failed'));
        worker.onmessage = (e) => {
          if (e.data.error) { reject(new Error(e.data.error)); return; }
          if (e.data.note) { if (onNote) onNote(e.data.note, e.data.perf); return; }
          onBlock(e.data.quality, e.data.perf);
          if (e.data.frames) push(e.data.frames); // points make none
        };
        let sent = JSON.stringify(plan());
        dsp.module().then((module) => worker.postMessage({ module, plan: JSON.parse(sent) }), reject);
        poll = setInterval(() => {
          const now = JSON.stringify(plan());
          if (now !== sent) { sent = now; worker.postMessage({ plan: JSON.parse(now) }); }
        }, 50);
      });
    } finally {
      clearInterval(poll);
      if (onWorker) onWorker(null);
      worker.terminate();
    }
  };
})();

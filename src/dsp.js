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

  // Averaged power spectra of `size` samples each from a radio's 8-bit IQ, with their noise floor and
  // peaks, by the server's own code (native/look.rs). `spike`: the radio has a carrier of its own at the centre.
  function spectrum(x, size, spike = true) {
    const h = x.wg_look_new(size, spike ? 1 : 0);
    if (!h) throw new Error(`a spectrum of ${size} samples refused`);
    return {
      // Whole blocks only, so nothing of one moment is joined to the next; returns how many there were.
      feed(i8) {
        const n = i8.length >> 1;
        const at = x.wg_look_input_i8(h, n); // may grow the memory: its buffer after
        new Int8Array(x.memory.buffer, at, 2 * n).set(i8.subarray(0, 2 * n));
        return x.wg_look_run(h);
      },
      // What was fed since the last take, as a frame says it; null when that was no whole block.
      take(freq, rate) {
        const n = x.wg_look_take(h, freq, rate);
        return n ? JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.wg_look_answer(h), n))) : null;
      },
      // The same look held against other floors, as a profile's rule gives them.
      stand(freq, rate, floors) {
        const at = x.wg_look_floors(h, floors.length); // may grow the memory: its buffer after
        new Float32Array(x.memory.buffer, at, floors.length).set(floors);
        const n = x.wg_look_stand(h, freq, rate);
        return n ? JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.wg_look_answer(h), n))) : null;
      },
      free() { x.wg_look_free(h); },
    };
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
  // A voice receiver's squelch, the following of a carrier and the reading of tones: as native/voice.rs
  // sets and asks them, a profile's rules included (`ask(name, given)` is src/rules.js's).
  const VOICE = new Set(['waveglass.block.receiver.fm-voice', 'waveglass.block.receiver.am-voice']);
  const OPENS = 6; // dB, algoglyph's usual rule: what reads the noise where the squelch itself is off
  const CLOSES = 0.7;
  const FOLLOWS_S = 0.2;
  const NEIGHBOUR_HZ = 4500; // a carrier read farther off is a neighbour's, not one that is off its frequency
  class Voice extends Receiver {
    setVoice({ squelch = 0, hang = 0, afc = 0, ctcss = false }) {
      const now = JSON.stringify([squelch, hang, afc, !!ctcss]);
      if (now === this.voice) return;
      const x = this.x;
      this.open = squelch || OPENS;
      const reads = squelch || afc;
      const gate = reads ? [this.open, CLOSES * this.open, hang / 1000] : [0, 0, 0];
      // a squelch and a reader of tones made anew start from nothing, a hole in the voice: only where theirs changed
      const fits = (String(gate) === this.gate || x.ag_dsp_squelch(this.h, ...gate)) && this.reach(afc);
      if (!fits) throw new Error(`the receiver refused a squelch of ${squelch} dB or a reach of ${afc} Hz`);
      if (!afc) x.ag_dsp_correct(this.h, 0);
      x.ag_dsp_squelch_force(this.h, squelch ? 0 : 2);
      if (!!ctcss !== this.ctcss) x.ag_dsp_ctcss(this.h, ctcss ? 1 : 0);
      Object.assign(this, { voice: now, gate: String(gate), ctcss: !!ctcss, squelch, afc, moved: x.ag_dsp_correction(this.h) });
    }
    /** Follow a carrier so far, Hz; 0: stay. */
    reach(hz) { return this.x.ag_dsp_afc(this.h, hz, hz ? FOLLOWS_S : 0); }
    /** After a block: what was heard, and what the profile's rules make of it for the next one. */
    said(ask) {
      const x = this.x;
      const before = this.moved;
      const offset = x.ag_dsp_offset(this.h);
      if (this.afc) {
        const ours = Math.abs(offset) <= NEIGHBOUR_HZ;
        this.reach(ours ? this.afc : 0);
        if (!ours) x.ag_dsp_correct(this.h, 0);
      }
      const moved = x.ag_dsp_correction(this.h);
      const tone = x.ag_dsp_ctcss_hz(this.h);
      const noise = num(x.ag_dsp_squelch_noise(this.h));
      const tenth = (v) => Math.round(v * 10) / 10;
      const said = { open: null, noise: noise === null ? null : tenth(noise), off: null, moved: Math.round(moved), tone: tone ? tenth(tone) : null, wrong: null };
      this.moved = moved;
      if (noise === null) return said;
      const there = -noise >= CLOSES * this.open;
      if (there) said.off = Math.round(offset);
      if (this.squelch) {
        said.open = !!x.ag_dsp_squelch_open(this.h);
        const by = ask && ask('squelch', { open: said.open, noise_db: noise, level_db: this.level, tone_hz: tone, off_hz: offset - moved, open_db: this.open, close_db: CLOSES * this.open });
        // without a rule it decides by itself again, also where a rule did before
        x.ag_dsp_squelch_force(this.h, by && typeof by.value === 'boolean' ? (by.value ? 2 : 1) : 0);
        said.wrong = (by && by.wrong) || null;
      }
      if (this.afc) {
        const by = ask && ask('afc', { usual: moved, before, off_hz: offset - moved, tone_hz: tone, heard: there });
        if (by) { x.ag_dsp_correct(this.h, by.value); this.moved = by.value; said.moved = Math.round(by.value); said.wrong = said.wrong || by.wrong || null; }
      }
      return said;
    }
  }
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
    const made = new (VOICE.has(block) ? Voice : Receiver)(x, RECEIVER[block](x, rate, offset, values), block);
    if (made.setVoice) made.setVoice(values);
    return made;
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
// page's own radio (a receiver over USB, src/usb.js): 8-bit I and Q at the radio's rate, the station
// `offset` Hz from its centre, posted by the page as it arrives. Each block is answered with its
// audio (transferred; none of a receiver of symbols, whose points are among its readings) and the
// receiver's readings.
function air(self) {
  const dsp = self.WaveglassDsp;
  let x = null;
  let asks = null; // the interpreter of a profile's rules, once the page has sent it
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
  const fail = (e) => self.postMessage({ error: e.message });
  const waiting = []; // the page's radio's blocks that come before the module is ready
  // The stations on the air and the receiver are rebuilt apart: a new mode keeps the
  // transmitters (their phase, their noise), a retune keeps the receiver, and a new width
  // changes only the receiver's filter.
  const freeTx = () => { for (const t of txs) t.free(); txs = []; };
  const freeRx = () => { if (rx) rx.free(); rx = null; };
  const buildRx = (p) => { freeRx(); rx = dsp.receiver(x, p.how, p.rate, p.offset || 0); rx.width = p.how.values.width; };
  // a retune, another centre, another receiver or samples missing before these (`epoch`, said by the
  // page's own radio) builds it anew: no state, no RDS carried over; what
  // it can change as it runs does not
  const keyOf = ({ listen, rate, offset, epoch, how: { block, values: { width, stereo, blend, squelch, hang, afc, ctcss, ...fixed } } }) => JSON.stringify([listen, rate, offset, epoch, block, fixed]);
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
  // The bytes of a second are counted by when they arrived. When a block is received says nothing: what waited for
  // the module is received at once. The first only opens the count, for what it holds came before.
  const arrived = (n, at) => {
    if (!since) { since = at; return; }
    bytes += n;
    if (at - since < 1000) return;
    perf.bps = (bytes * 1000) / (at - since);
    bytes = 0;
    since = at;
  };
  // Which samples of the sound these are: the page's own sound is numbered here (src/whole.js), by what is made of
  // what came. Of IQ without numbers nobody knows what is missing.
  const nums = self.WaveglassWhole.numbers(48000);
  let heard = ''; // the station the numbers are of
  const missed = (samples) => nums.pass(samples, plan.rate);
  // One block of IQ through the receiver the plan asks for: floats, or 16-bit integers.
  const receive = (iq) => {
    const t0 = performance.now();
    const { width, stereo, blend } = plan.how.values;
    // another station or receiver is another part of a recording; of a server's channel its own numbers say so
    const station = keyOf({ ...plan, epoch: 0 });
    if (!plan.url && station !== heard) { if (heard) nums.again(); heard = station; }
    if (keyOf(plan) !== rxKey) { rxKey = keyOf(plan); buildRx(plan); }
    else if (width !== rx.width) { rx.setWidth(width); rx.width = width; }
    rx.setStereo(stereo !== false);
    rx.setBlend(blend !== false);
    if (rx.setVoice) rx.setVoice(plan.how.values);
    const frames = rx.frames(iq);
    const voice = rx.said ? rx.said(plan.how.rules && asks ? asks(plan.how.rules) : null) : {};
    const rds = plan.how.station ? rx.rds() : null;
    // mono out mixes no L-R in, whatever the stereo decoder would allow
    // `listen`: whose readings these are; after a retune the page still holds the last station's
    const quality = { listen: plan.listen, db: rx.level, snr: rx.snr, cutoff: rx.cutoff, pilot: rx.pilot,
      separation: rx.stereo ? rx.separation : 0, rds: rds && rds.blocks ? rds : null, ...voice, ...(rx.symbols ? rx.symbols() : {}) };
    const now = performance.now();
    const k = Math.min(1, iq.length / 2 / plan.rate); // a block's share of a second
    perf.load += k * ((now - t0) / 1000 / (iq.length / 2 / plan.rate) - perf.load);
    self.postMessage({ frames, head: frames && nums.head(frames.length / 2), quality, perf }, frames ? [frames.buffer] : []);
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
    let last = null; // the head of the newest block, also over a stream that ended
    let held = new Uint8Array(0); // less than a block of samples, which waits for more: the next connection goes on with it
    /** What waits is received as it is: what comes next does not follow it. */
    const rest = () => { const waits = held; held = new Uint8Array(0); if (waits.length > 3) receive(new Int16Array(waits.slice(0, waits.length - (waits.length % 4)).buffer)); };
    for (;;) {
      let brought = false;
      try {
        const res = await fetch(`${plan.url}${plan.url.includes('?') ? '&' : '?'}numbered=1`, { cache: 'no-store' });
        if (!res.ok) { res.body?.cancel().catch(() => {}); throw new Error(`${plan.url}: HTTP ${res.status}`); }
        const reader = res.body.getReader();
        const size = plan.block * 4;
        const blocks = res.headers?.get('content-type') === self.WaveglassWhole.MEDIA && self.WaveglassWhole.parser();
        if (!blocks) { rest(); last = null; nums.again(false); }
        for (;;) {
          const { value, done } = await reader.read();
          if (done) throw new Error('the server ended the IQ stream');
          arrived(value.length, performance.now());
          for (let { head, samples } of blocks ? blocks(value) : [{ samples: value }]) {
            if (head && head.count) {
              const s = last && self.WaveglassWhole.joint(last, head, plan.rate);
              if (s && s.old) continue; // it came again
              // another run of the radio: its clock says how long it was away, and the page's own goes on meanwhile
              // and a radio that gives no numbers does not say what is missing
              // what waits is from before the gap, and is heard before it is counted
              if (!s || s.about) { rest(); nums.again(head.run > 0); } else {
                if (s.gap) rest();
                missed(s.gap);
                if (s.part) nums.apart(); // the numbers go on over another connection, and a recording says that it was one
                samples = samples.subarray(s.had * 4); // what came again over it
              }
              last = head;
            }
            const all = new Uint8Array(held.length + samples.length);
            all.set(held);
            all.set(samples, held.length);
            let at = 0;
            for (; at + size <= all.length; at += size) {
              receive(new Int16Array(all.slice(at, at + size).buffer));
              brought = true;
              failures = 0;
            }
            held = all.slice(at);
          }
        }
      } catch (e) {
        if (!brought) failures += 1;
        if (failures > (plan.retries ?? 3)) { rest(); fail(e); return; }
        perf.reconnects += 1;
        self.postMessage({ note: `reconnecting: ${(e && e.message) || e}`, perf });
        await new Promise((r) => setTimeout(r, plan.retryMs ?? 1000));
      }
    }
  };
  // The page's radio: 8-bit samples, full scale 128, as the receiver's 16-bit ones; blocks that
  // come before the module is ready wait for it (`waiting`). `at` is when the page got them, by its clock.
  // `lost` samples before these were dropped by the page.
  const feed = ({ iq: i8, at, lost = 0 }) => {
    arrived(i8.length, at);
    missed(lost);
    const iq = new Int16Array(i8.length);
    for (let i = 0; i < i8.length; i++) iq[i] = i8[i] << 8;
    receive(iq);
  };
  self.onmessage = async (e) => {
    if (e.data.iq) { if (x) feed(e.data); else waiting.push(e.data); return; }
    // where the numbers of its sound stand. Of IQ that comes over a line nobody here knows what is still on its way
    if (e.data.stands) { self.postMessage({ stands: plan.url ? null : nums.here() }); return; }
    if (e.data.rules) {
      try { asks = self.WaveglassRules.of(e.data.rules, self.WaveglassAsker); } catch (err) { self.postMessage({ unruled: { message: err.message } }); }
      return;
    }
    if (e.data.plan) plan = e.data.plan;
    if (!e.data.module) return;
    try {
      x = await dsp.load(e.data.module);
    } catch (err) {
      fail(new Error(`the receiver could not be loaded: ${err.message}`));
      return;
    }
    nums.again();
    if (plan.url) { net(); return; }
    if (plan.feed) { for (const block of waiting.splice(0)) feed(block); return; }
    started = performance.now();
    step();
  };
}

  factory(window);
  const rulesCode = () => (window.WaveglassRules ? `self.WaveglassAsker=${window.WaveglassBands.asker};(${window.WaveglassRules.factory})(self);` : '');
  // A Worker running this file's factory and its air, from source: the page is one file.
  window.WaveglassDsp.air = () => {
    const url = URL.createObjectURL(new Blob([`'use strict';(${factory})(self);(${window.WaveglassWhole.factory})(self);${rulesCode()}(${air})(self);`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url); // the Worker has it; else the page keeps the program of every start
    return worker;
  };
  // An audio source for the player (audio.js): a Worker given the page's compiled module and
  // `plan()`, sent again whenever it changes, pushing the audio it makes; `onBlock` sees each
  // block's readings. It ends when the player stops (`signal`) or the Worker fails. `onWorker` is
  // handed the Worker as it starts and null as it ends: a plan with `feed` gets its IQ from there.
  // `again` of it is what a recording asks (src/whole.js): nothing is kept here, and the Worker says where the numbers stand.
  window.WaveglassDsp.receive = (plan, onBlock, onNote, onWorker) => {
    let asks = null; // the questions the Worker has not answered yet
    let put = null;
    const source = async (push, signal) => {
      const dsp = window.WaveglassDsp;
      const worker = dsp.air();
      const mine = [];
      if (onWorker) onWorker(worker);
      let poll = 0;
      asks = mine;
      put = () => worker.postMessage({ stands: true });
      try {
        await new Promise((resolve, reject) => {
          if (signal.aborted) { resolve(); return; }
          signal.addEventListener('abort', resolve, { once: true });
          // the interpreter comes with the first profile that has rules; until it is there the usual decisions stand,
          // and one that did not come, or found no room, is asked for again with the next tuning
          let ruled = false;
          const unruled = (e) => { ruled = false; if (onNote) onNote(e.message); };
          worker.onerror = (e) => reject(new Error(e.message || 'the DSP worker failed'));
          worker.onmessage = (e) => {
            if (e.data.error) { reject(new Error(e.data.error)); return; }
            if (e.data.unruled) { unruled(e.data.unruled); return; }
            if ('stands' in e.data) { mine.shift().yes(e.data.stands ? [{ head: e.data.stands, samples: new Uint8Array(0) }] : []); return; }
            if (e.data.note) { if (onNote) onNote(e.data.note, e.data.perf); return; }
            onBlock(e.data.quality, e.data.perf);
            if (e.data.frames) push(e.data.frames, e.data.head); // points make none
          };
          let sent = JSON.stringify(plan());
          const rule = () => {
            const { how } = plan();
            if (ruled || !how || !how.rules || !dsp.rules) return;
            ruled = true;
            dsp.rules().then((rules) => worker.postMessage({ rules }), unruled);
          };
          dsp.module().then((module) => { worker.postMessage({ module, plan: JSON.parse(sent) }); rule(); }, reject);
          poll = setInterval(() => {
            const now = JSON.stringify(plan());
            if (now !== sent) { sent = now; worker.postMessage({ plan: JSON.parse(now) }); rule(); }
          }, 50);
        });
      } finally {
        clearInterval(poll);
        if (onWorker) onWorker(null);
        worker.terminate();
        if (asks === mine) asks = null;
        for (const { no } of mine.splice(0)) no(new Error('the sound ended'));
      }
    };
    return Object.assign(source, { again: Object.assign(() => new Promise((yes, no) => {
      if (!asks) throw new Error('there is no sound');
      asks.push({ yes, no });
      put();
    }), { from: () => ({ run: Infinity, first: 0 }) }) });
  };
})();

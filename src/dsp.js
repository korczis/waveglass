// algoglyph's DSP in the page: the wasm32 module scripts/native.sh builds from the revision
// native/Cargo.toml pins, inlined by scripts/build.mjs. The same ag_dsp_* ABI the server calls
// through ctypes (server/agdsp.py): receivers (WFM with stereo and RDS, NFM, AM) and the
// transmitter the public demo runs its invented stations through.
(function () {
  'use strict';

  const ABI = 1;
  const MODULATION = { wfm: 0, nfm: 1, am: 2 };
  let exports = null;

  async function load() {
    if (exports) return exports;
    const b64 = document.getElementById('agdsp-wasm').textContent.trim();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const x = instance.exports;
    if (x.ag_dsp_abi() !== ABI) throw new Error(`agdsp ABI ${x.ag_dsp_abi()}, expected ${ABI}`);
    exports = x;
    return x;
  }

  const num = (v) => (Number.isFinite(v) ? v : null);

  // One handle: views on wasm memory are made after every call, since a call may grow it.
  class Block {
    constructor(x, h, what) {
      if (!h) throw new Error(`${what} refused`);
      this.x = x;
      this.h = h;
    }
    view(ptr, n) { return new Float32Array(this.x.memory.buffer, ptr, n); }
    // Complex samples in (I, Q interleaved), what came out: audio, or IQ for a transmitter.
    process(iq) {
      const n = iq.length / 2;
      this.view(this.x.ag_dsp_input(this.h, n), iq.length).set(iq);
      const k = this.x.ag_dsp_run(this.h, n);
      return this.view(this.x.ag_dsp_output(this.h), k).slice();
    }
    get level() { return num(this.x.ag_dsp_level(this.h)); }
    free() { if (this.h) this.x.ag_dsp_free(this.h); this.h = 0; }
  }

  class Receiver extends Block {
    // WFM's output is left and right interleaved while stereo is on; mono otherwise.
    setStereo(on) { this.stereo = !!this.x.ag_dsp_wfm_stereo(this.h, on ? 1 : 0) && on; }
    setBlend(on) { this.x.ag_dsp_wfm_blend(this.h, on ? 1 : 0); }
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

  class Transmitter extends Block {
    setStereo(rightHz) { this.x.ag_dsp_tx_stereo(this.h, rightHz); return this; }
    setRds(pi, pty, ps, rt) {
      const bytes = new TextEncoder().encode(ps + rt);
      new Uint8Array(this.x.memory.buffer, this.x.ag_dsp_text(this.h, bytes.length), bytes.length).set(bytes);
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

  // The receivers, with the server's own parameters (server/agdsp.py).
  function receiver(x, mode, rate, offset, deemphUs) {
    if (mode === 'wfm') return new Receiver(x, x.ag_dsp_wfm_new(rate, offset, deemphUs, 110000, 170000), 'WFM receiver');
    if (mode === 'nfm') return new Receiver(x, x.ag_dsp_nfm_new(rate, offset, 6000, 5000, 3500), 'NFM receiver');
    if (mode === 'am') return new Receiver(x, x.ag_dsp_am_new(rate, offset, 10000), 'AM receiver');
    throw new Error(`no receiver for ${mode}`);
  }
  function transmitter(x, mode, rate, offset, levelDb, toneHz, deviation) {
    return new Transmitter(x, x.ag_dsp_tx_new(rate, MODULATION[mode], offset, levelDb, toneHz, deviation), 'transmitter');
  }

  window.WaveglassDsp = { load, receiver, transmitter, ABI };
})();

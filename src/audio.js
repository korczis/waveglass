// waveglass audio: plays a 48 kHz mono PCM stream through an AudioWorklet ring buffer.
// The server's clock and the sound card's clock drift apart; the buffer is held near a target
// latency by dropping the oldest audio when it grows and playing silence when it runs dry, and
// both events are counted and reported, never hidden.
(function () {
  'use strict';
  const RATE = 48000;
  const WORKLET = `
class PcmPlayer extends AudioWorkletProcessor {
  constructor() {
    super();
    this.cap = ${RATE} * 4; this.buf = new Float32Array(this.cap);
    this.r = 0; this.n = 0; this.underruns = 0; this.dropped = 0; this.tick = 0;
    this.high = ${RATE} * 0.8; this.target = ${RATE} * 0.3; this.primed = false;
    this.port.onmessage = (e) => this.push(e.data);
  }
  push(x) {
    for (let i = 0; i < x.length; i++) {
      if (this.n === this.cap) { this.r = (this.r + 1) % this.cap; this.n--; this.dropped++; }
      this.buf[(this.r + this.n) % this.cap] = x[i]; this.n++;
    }
    if (this.n > this.high) { const d = this.n - this.target; this.r = (this.r + d) % this.cap; this.n -= d; this.dropped += d; }
    if (!this.primed && this.n >= ${RATE} * 0.15) this.primed = true;
  }
  process(_in, outputs) {
    const out = outputs[0][0];
    for (let i = 0; i < out.length; i++) {
      if (this.primed && this.n > 0) { out[i] = this.buf[this.r]; this.r = (this.r + 1) % this.cap; this.n--; }
      else { out[i] = 0; if (this.primed) { this.underruns++; this.primed = false; } }
    }
    if (++this.tick % 50 === 0) this.port.postMessage({ buffered: this.n / sampleRate, underruns: this.underruns, dropped: this.dropped / sampleRate });
    return true;
  }
}
registerProcessor('pcm-player', PcmPlayer);`;

  function int16ToFloat(bytes, carry) {
    let data = bytes;
    if (carry) { data = new Uint8Array(carry.length + bytes.length); data.set(carry); data.set(bytes, carry.length); }
    const even = data.length - (data.length % 2);
    const view = new DataView(data.buffer, data.byteOffset, even);
    const out = new Float32Array(even / 2);
    for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
    return { samples: out, carry: even < data.length ? data.slice(even) : null };
  }

  // Without AudioWorklet (a page served over plain HTTP from a non-local host is not a secure
  // context, and browsers withhold AudioWorklet there), chunks are scheduled back to back as
  // AudioBuffers: the same latency target, the same counters.
  function bufferEngine(ctx, out, stats, onStats) {
    let next = 0;
    const TARGET = 0.3;
    const HIGH = 0.8;
    return (f32) => {
      const now = ctx.currentTime;
      if (next < now) {
        if (next > 0) stats.underruns += 1;
        next = now + TARGET;
      }
      if (next - now > HIGH) { stats.dropped += f32.length / RATE; if (onStats) onStats(stats); return; }
      const buf = ctx.createBuffer(1, f32.length, RATE);
      buf.copyToChannel(f32, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(out);
      src.start(next);
      next += buf.duration;
      stats.buffered = next - now;
      if (onStats) onStats(stats);
    };
  }

  function makeContext() {
    try { return new AudioContext({ sampleRate: RATE, latencyHint: 'playback' }); }
    catch (_) { return new AudioContext({ latencyHint: 'playback' }); } // a context that will not run at 48 kHz
  }

  // source: a URL to fetch PCM from, or a function(push, signal) that pushes Float32Arrays.
  async function createPlayer(source, onStats) {
    const ctx = makeContext();
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    gain.connect(analyser).connect(ctx.destination);
    const stats = { buffered: 0, underruns: 0, dropped: 0, received: 0, running: true, engine: '' };
    let deliver;
    if (ctx.audioWorklet && ctx.sampleRate === RATE) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'pcm-player', { outputChannelCount: [1] });
      node.connect(gain);
      node.port.onmessage = (e) => { Object.assign(stats, e.data); if (onStats) onStats(stats); };
      deliver = (f32) => node.port.postMessage(f32, [f32.buffer]);
      stats.engine = 'worklet';
    } else {
      deliver = bufferEngine(ctx, gain, stats, onStats);
      stats.engine = 'buffers';
    }
    const abort = new AbortController();
    // Taps see every block before it is handed to the engine (which takes its buffer).
    const taps = new Set();
    const push = (f32) => {
      stats.received += f32.length / RATE;
      for (const t of taps) t(f32);
      deliver(f32);
    };
    (async () => {
      try {
        if (typeof source === 'function') { await source(push, abort.signal); return; }
        const res = await fetch(source, { signal: abort.signal, cache: 'no-store' });
        const reader = res.body.getReader();
        let carry = null;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const r = int16ToFloat(value, carry);
          carry = r.carry;
          if (r.samples.length) push(r.samples);
        }
      } catch (e) {
        if (e.name !== 'AbortError') stats.error = e.message;
      } finally {
        stats.running = false;
        if (onStats) onStats(stats);
      }
    })();
    await ctx.resume();
    return {
      ctx, analyser, stats,
      setVolume(v) { gain.gain.setTargetAtTime(v, ctx.currentTime, 0.02); },
      tap(fn) { taps.add(fn); return () => taps.delete(fn); },
      async stop() { abort.abort(); await ctx.close(); },
    };
  }

  // Mono 16-bit PCM WAV from float blocks in [-1, 1].
  function encodeWav(blocks, rate) {
    const n = blocks.reduce((a, b) => a + b.length, 0);
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true);
    v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
    let o = 44;
    for (const b of blocks) {
      for (let i = 0; i < b.length; i++, o += 2) {
        v.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(b[i] * 32767))), true);
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  window.WaveglassAudio = { RATE, createPlayer, int16ToFloat, encodeWav };
})();

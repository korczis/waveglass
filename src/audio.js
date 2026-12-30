// waveglass audio: plays a 48 kHz stereo PCM stream (left then right, interleaved) through an
// AudioWorklet ring buffer. The server's clock and the sound card's clock drift apart, and a network
// delivers in bursts; src/cushion.js says how much is kept in hand, when the oldest is dropped and
// when silence is played instead. Both events are counted and reported, never hidden, and the sound
// fades around them instead of clicking.
(function () {
  'use strict';
  const RATE = 48000;
  const CHANNELS = 2;
  // The player's ring. The AudioWorklet is given this function as text, so it uses nothing from around it.
  // untested-begin: runs in the AudioWorklet's thread, which no profiler of the browser reads; test/audio.test.mjs runs all of it
  function player(cushion, rate) {
    const FADE = rate * 0.005;
    return class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.cap = rate * 4; this.l = new Float32Array(this.cap); this.r = new Float32Array(this.cap);
        this.at = 0; this.n = 0; this.underruns = 0; this.dropped = 0; this.tick = 0;
        this.hand = cushion(rate); this.rise = 0;
        this.port.onmessage = (e) => { if (e.data === 'wipe') this.wipe(); else if (e.data === 'fill') this.fill(); else this.push(e.data); };
      }
      // what waits is of another station: it fades to silence and keeps its length, so the cushion stays full
      wipe() {
        for (let i = 0; i < this.n; i++) {
          const w = (this.at + i) % this.cap; const g = Math.max(0, 1 - i / FADE);
          this.l[w] *= g; this.r[w] *= g;
        }
      }
      // silence behind what waits, as much as is missing of the cushion; one that is not playing yet fills by itself
      fill() {
        if (!this.hand.ready(0)) return;
        for (let k = this.hand.lack(this.n); k > 0; k--) { const w = (this.at + this.n++) % this.cap; this.l[w] = 0; this.r[w] = 0; }
      }
      push(x) {
        for (let i = 0; i + 1 < x.length; i += 2) {
          if (this.n === this.cap) { this.at = (this.at + 1) % this.cap; this.n--; this.dropped++; }
          const w = (this.at + this.n) % this.cap;
          this.l[w] = x[i]; this.r[w] = x[i + 1]; this.n++;
        }
        const d = this.hand.excess(this.n);
        if (d) { this.at = (this.at + d) % this.cap; this.n -= d; this.dropped += d; this.rise = 0; }
      }
      process(_in, outputs) {
        const [ol, or] = outputs[0];
        const play = this.hand.ready(this.n) ? Math.min(this.n, ol.length) : 0;
        for (let i = 0; i < play; i++) {
          const g = Math.min(1, ++this.rise / FADE, this.n / FADE);
          ol[i] = this.l[this.at] * g; if (or) or[i] = this.r[this.at] * g;
          this.at = (this.at + 1) % this.cap; this.n--;
        }
        ol.fill(0, play); if (or) or.fill(0, play);
        this.hand.played(play);
        if (this.hand.ready(0) && play < ol.length) { this.underruns++; this.hand.dry(); this.rise = 0; }
        if (++this.tick % 50 === 0) this.port.postMessage({ buffered: this.n / sampleRate, underruns: this.underruns, dropped: this.dropped / sampleRate });
        return true;
      }
    };
  }
  // untested-end
  const WORKLET = `registerProcessor('pcm-player', (${player})(${window.WaveglassCushion}, ${RATE}));`;

  // Little-endian 16-bit PCM to floats, whole frames only (`channels` samples each); the bytes
  // of a split frame are carried to the next chunk.
  // Feed `push` the source's audio (frames of CHANNELS floats, interleaved), each block with its head
  // (src/whole.js) where the source numbers its samples, until it ends or `signal` aborts: the server's
  // 16-bit PCM stream at a URL, or the demo's generator function.
  async function readSource(source, push, signal) {
    if (typeof source === 'function') { await source(push, signal); return; }
    const res = await fetch(`${source}${source.includes('?') ? '&' : '?'}numbered=1`, { signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`${source}: HTTP ${res.status}`); // a refusal's words are no sound
    const reader = res.body.getReader();
    // a server from before the numbers sends what it always did
    const blocks = res.headers?.get('content-type') === window.WaveglassWhole.MEDIA && window.WaveglassWhole.parser();
    let carry = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (blocks) {
        for (const b of blocks(value)) if (b.head.count) push(int16ToFloat(b.samples, null, CHANNELS).samples, b.head);
        continue;
      }
      const r = int16ToFloat(value, carry, CHANNELS);
      carry = r.carry;
      if (r.samples.length) push(r.samples);
    }
  }

  /** What the radio at `source` still has of a piece of its sound: [{ head, samples }]. */
  const againAt = (source) => async ({ run, first, count }) => {
    const [path, query] = source.split('?');
    const res = await fetch(`${path}/again?${query ? `${query}&` : ''}run=${run}&first=${first}&count=${count}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${path}/again: HTTP ${res.status}`);
    return window.WaveglassWhole.parser()(new Uint8Array(await res.arrayBuffer()));
  };

  function int16ToFloat(bytes, carry, channels = 1) {
    let data = bytes;
    if (carry) { data = new Uint8Array(carry.length + bytes.length); data.set(carry); data.set(bytes, carry.length); }
    const frame = 2 * channels;
    const even = data.length - (data.length % frame);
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
    const hand = window.WaveglassCushion(RATE);
    const veil = ctx.createGain(); // over what is scheduled already, when it is of another station
    veil.connect(out);
    const play = (f32) => {
      const now = ctx.currentTime;
      if (!next || next < now) { // the clock may still stand at 0 as the first block comes
        if (next > 0) { stats.underruns += 1; hand.dry(); }
        next = now + hand.target() / RATE;
      }
      const frames = f32.length / CHANNELS;
      if (hand.excess((next - now) * RATE)) { stats.dropped += frames / RATE; if (onStats) onStats(stats); return; }
      const buf = ctx.createBuffer(CHANNELS, frames, RATE);
      for (let c = 0; c < CHANNELS; c++) {
        const ch = new Float32Array(frames);
        for (let i = 0; i < frames; i++) ch[i] = f32[i * CHANNELS + c];
        buf.copyToChannel(ch, c);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(veil);
      src.start(next);
      next += buf.duration;
      hand.played(frames);
      stats.buffered = next - now;
      if (onStats) onStats(stats);
    };
    const wipe = () => {
      const now = ctx.currentTime;
      veil.gain.cancelScheduledValues(now);
      veil.gain.setTargetAtTime(0, now, 0.002);
      veil.gain.setValueAtTime(1, Math.max(next, now + 0.02));
    };
    const fill = () => {
      const now = ctx.currentTime;
      if (next > now) { next = Math.max(next, now + hand.target() / RATE); stats.buffered = next - now; }
    };
    return { play, wipe, fill, veil };
  }

  function makeContext() {
    try { return new AudioContext({ sampleRate: RATE, latencyHint: 'playback' }); }
    catch (_) { return new AudioContext({ latencyHint: 'playback' }); } // a context that will not run at 48 kHz
  }

  const PRESS_MS = 3000; // a context that may sound runs long before
  // A browser may let sound begin only at a press, and then says nothing: its context just does not run.
  async function runs(ctx, ms) {
    let timer;
    await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => { timer = setTimeout(r, ms); })]);
    clearTimeout(timer);
    return ctx.state === 'running';
  }

  // source: a URL to fetch PCM from, or a function(push, signal) that pushes Float32Arrays.
  // Without `pressed` nobody pressed anything for it: a browser that wants a press is an error with `needsPress`.
  async function createPlayer(source, onStats, { pressed = true, patience = PRESS_MS } = {}) {
    const ctx = makeContext();
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    gain.connect(analyser).connect(ctx.destination);
    const stats = { buffered: 0, underruns: 0, dropped: 0, received: 0, running: true, engine: '' };
    let deliver;
    let sound; // before the volume, for an encoder of the browser's own
    let wipe;
    let fill;
    let station = null; // of the last frame
    if (ctx.audioWorklet && ctx.sampleRate === RATE) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'pcm-player', { outputChannelCount: [CHANNELS] });
      node.connect(gain);
      sound = node;
      node.port.onmessage = (e) => { Object.assign(stats, e.data); if (onStats) onStats(stats); };
      deliver = (f32) => node.port.postMessage(f32, [f32.buffer]);
      wipe = () => node.port.postMessage('wipe');
      fill = () => node.port.postMessage('fill');
      stats.engine = 'worklet';
    } else {
      ({ play: deliver, wipe, fill, veil: sound } = bufferEngine(ctx, gain, stats, onStats));
      stats.engine = 'buffers';
    }
    if (!pressed && !await runs(ctx, patience)) {
      await ctx.close();
      throw Object.assign(new Error('the browser starts sound only after a press'), { needsPress: true });
    }
    const abort = new AbortController();
    // Taps see every block before it is handed to the engine (which takes its buffer).
    const taps = new Set();
    // and these before the page mutes anything, with the head that says which samples they are
    const raw = new Set();
    let newest = null;
    const hush = window.WaveglassHush({ rate: RATE });
    const push = (f32, head) => {
      for (const t of raw) t(f32, head);
      newest = head || null;
      hush.pass(f32);
      stats.received += f32.length / CHANNELS / RATE;
      for (const t of taps) t(f32);
      deliver(f32);
    };
    (async () => {
      try {
        await readSource(source, push, abort.signal);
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
      /** The station the radio took, and the one a frame is of: between two of them it is silent. */
      tuned(key) { if (hush.tuned(key)) wipe(); },
      heard(key) {
        if (hush.heard(key)) wipe();
        // no sound came while the radio settled, and from here on just as much comes as is played: what is missing
        // would be missing for good, and the next pause of the network be heard. It is silent now, so nobody hears it
        if (key !== station && station !== null) fill();
        station = key;
      },
      tap(fn) { taps.add(fn); return () => taps.delete(fn); },
      raw(fn) { raw.add(fn); return () => raw.delete(fn); },
      /** The head of the block that came last: a recording that begins now lacks what is lost after it. */
      newest: () => newest,
      /** Asks the radio for a piece again; null where the source keeps nothing. */
      again: typeof source === 'function' ? source.again || null : againAt(source),
      stream() {
        const to = ctx.createMediaStreamDestination();
        sound.connect(to);
        return { stream: to.stream, stop() { sound.disconnect(to); } };
      },
      async stop() { abort.abort(); await ctx.close(); },
    };
  }

  window.WaveglassAudio = { RATE, CHANNELS, createPlayer, readSource, againAt, int16ToFloat };
})();

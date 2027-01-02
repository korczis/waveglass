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
  function player(cushion, rate, first) {
    const FADE = rate * 0.005;
    return class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.cap = rate * 4; this.l = new Float32Array(this.cap); this.r = new Float32Array(this.cap);
        this.at = 0; this.n = 0; this.underruns = 0; this.dropped = 0; this.tick = 0;
        this.hand = cushion(rate, first); this.rise = 0;
        this.last = false; this.over = false; // nothing more comes; and all of it was played
        this.port.onmessage = (e) => { if (e.data === 'wipe') this.wipe(); else if (e.data === 'fill') this.fill(); else if (e.data === 'end') this.last = true; else if (e.data.least) this.keep(e.data); else this.push(e.data); };
      }
      // another depth while it plays: what is in hand becomes exactly as deep, the oldest given up or silence put before it
      keep(depth) {
        const plays = this.hand.ready(0);
        this.hand = cushion(rate, depth);
        if (!plays) return;
        const lack = this.hand.target() - this.n;
        // what was about to be heard fades into what is heard instead
        const over = Math.min(-lack, this.n + lack, FADE);
        for (let i = 0; i < over; i++) {
          const from = (this.at + i) % this.cap; const w = (from - lack) % this.cap; const g = i / over;
          this.l[w] = this.l[w] * g + this.l[from] * (1 - g); this.r[w] = this.r[w] * g + this.r[from] * (1 - g);
        }
        this.at = (this.at - lack + this.cap) % this.cap; this.n += lack;
        this.dropped += Math.max(0, -lack);
        // the silence begins with the sound it interrupts, fading, and that sound comes back rising
        const heard = Math.min(this.n - lack, lack, FADE);
        for (let i = 0; i < lack; i++) {
          const w = (this.at + i) % this.cap; const from = (w + lack) % this.cap; const g = i < heard ? 1 - i / heard : 0;
          this.l[w] = g && this.l[from] * g; this.r[w] = g && this.r[from] * g;
        }
        for (let i = 0; i < heard; i++) {
          const w = (this.at + lack + i) % this.cap;
          this.l[w] *= i / heard; this.r[w] *= i / heard;
        }
        this.hand.ready(this.n);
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
        const play = this.hand.ready(this.n) || this.last ? Math.min(this.n, ol.length) : 0;
        for (let i = 0; i < play; i++) {
          const g = Math.min(1, ++this.rise / FADE, this.n / FADE);
          ol[i] = this.l[this.at] * g; if (or) or[i] = this.r[this.at] * g;
          this.at = (this.at + 1) % this.cap; this.n--;
        }
        ol.fill(0, play); if (or) or.fill(0, play);
        this.hand.played(play);
        if (this.last) {
          if (!this.n && !this.over) this.port.postMessage({ ended: this.over = true });
        } else if (this.hand.ready(0) && play < ol.length) { this.underruns++; this.hand.dry(); this.rise = 0; }
        if (++this.tick % 50 === 0) this.port.postMessage({ buffered: this.n / sampleRate, underruns: this.underruns, dropped: this.dropped / sampleRate });
        return true;
      }
    };
  }
  // untested-end
  const WORKLET = `registerProcessor('pcm-player', (${player})(${window.WaveglassCushion}, ${RATE}, ${JSON.stringify(window.WaveglassDelays.auto)}));`;

  // Little-endian 16-bit PCM to floats, whole frames only (`channels` samples each); the bytes
  // of a split frame are carried to the next chunk.
  // Feed `push` the source's audio (frames of CHANNELS floats, interleaved), each block with its head
  // (src/whole.js) where the source numbers its samples, until it ends or `signal` aborts: the server's
  // 16-bit PCM stream at a URL, or the demo's generator function.
  async function readSource(source, push, signal) {
    if (typeof source === 'function') { await source(push, signal); return; }
    const res = await fetch(`${source}${source.includes('?') ? '&' : '?'}numbered=1`, { signal, cache: 'no-store' });
    if (!res.ok) { res.body?.cancel().catch(() => {}); throw new Error(`${source}: HTTP ${res.status}`); } // a refusal's words are no sound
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

  /** What the radio at `source` still has of a piece of its sound: [{ head, samples }]. It has so long and so many
   *  bytes for it, and `signal` calls it off. */
  const ASK_MS = 15000;
  const againAt = (source) => async ({ run, first, count }, { signal } = {}) => {
    const [path, query] = source.split('?');
    const off = new AbortController();
    const end = () => off.abort();
    const late = setTimeout(end, ASK_MS);
    if (signal) signal.addEventListener('abort', end);
    const nothing = () => {};
    let refused = nothing; // whatever is wrong with an answer, the rest of it is not waited for
    try {
      const res = await fetch(`${path}/again?${query ? `${query}&` : ''}run=${run}&first=${first}&count=${count}`, { cache: 'no-store', signal: off.signal });
      refused = () => res.body?.cancel();
      if (!res.ok) throw new Error(`${path}/again: HTTP ${res.status}`);
      const reader = res.body.getReader();
      refused = () => reader.cancel();
      const read = window.WaveglassWhole.parser();
      const out = [];
      let room = window.WaveglassWhole.answer(count);
      for (let got = await reader.read(); !got.done; got = await reader.read()) {
        room -= got.value.length;
        if (room < 0) throw new Error(`${path}/again: more than was asked for`);
        for (const b of read(got.value)) out.push(b);
      }
      refused = nothing;
      return out;
    } finally {
      Promise.resolve(refused()).catch(() => {}); // it may have ended by itself
      clearTimeout(late);
      if (signal) signal.removeEventListener('abort', end);
    }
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
    let hand = window.WaveglassCushion(RATE, window.WaveglassDelays.auto);
    const LEAD = 0.02; // what is asked of the sound card's thread for sooner than this may come too late for it
    const FADE = 0.005;
    let waits = []; // what is scheduled: each buffer, the time of its first sample and the time from which it is heard
    let veiled = 0; // until then it is of another station
    const veil = ctx.createGain(); // over what is scheduled already, when it is of another station
    veil.connect(out);
    const another = () => { const g = ctx.createGain(); g.connect(veil); return g; };
    let way = another(); // a depth chosen while it plays schedules what waits anew, on a way of its own, and the old one fades
    const schedule = (buf, at, from) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(way);
      src.start(from, from - at);
      waits.push({ src, buf, at, from });
    };
    const play = (f32) => {
      const now = ctx.currentTime;
      if (!next || next < now) { // the clock may still stand at 0 as the first block comes
        if (next > 0) { stats.underruns += 1; hand.dry(); }
        next = now + hand.target() / RATE;
      }
      waits = waits.filter((w) => w.at + w.buf.duration > now);
      const frames = f32.length / CHANNELS;
      if (hand.excess((next - now) * RATE)) { stats.dropped += frames / RATE; if (onStats) onStats(stats); return; }
      const buf = ctx.createBuffer(CHANNELS, frames, RATE);
      for (let c = 0; c < CHANNELS; c++) {
        const ch = new Float32Array(frames);
        for (let i = 0; i < frames; i++) ch[i] = f32[i * CHANNELS + c];
        buf.copyToChannel(ch, c);
      }
      schedule(buf, next, next);
      next += buf.duration;
      hand.played(frames);
      stats.buffered = next - now;
      if (onStats) onStats(stats);
    };
    const wipe = () => {
      const now = ctx.currentTime;
      veil.gain.cancelScheduledValues(now);
      veil.gain.setTargetAtTime(0, now, 0.002);
      veil.gain.setValueAtTime(1, veiled = Math.max(next, now + LEAD));
    };
    // another depth while it plays: what is scheduled moves by what is missing or too much, the oldest given up or
    // silence put before it, as in the ring
    const keep = (depth) => {
      hand = window.WaveglassCushion(RATE, depth);
      const now = ctx.currentTime;
      if (next <= now) return;
      const by = hand.target() / RATE - (next - now);
      const t = now + LEAD;
      const first = t + Math.max(0, -by); // the first of the old times that is heard at the new ones
      way.gain.setValueAtTime(1, t);
      way.gain.linearRampToValueAtTime(0, t + FADE);
      way = another();
      // the silence of a choice just before may still last: it rises with the sound, not within that silence; and there
      // may be no sound at all, when what waits is only what `fill` put there
      const begins = Math.max(first, ...waits.slice(0, 1).map((w) => w.from)) + by;
      way.gain.setValueAtTime(0, begins);
      way.gain.linearRampToValueAtTime(1, begins + FADE);
      const were = waits;
      waits = [];
      for (const { src, buf, at, from } of were) {
        src.stop(t + FADE);
        const on = Math.max(from, first);
        if (on < at + buf.duration) schedule(buf, at + by, on + by);
      }
      if (veiled > t) {
        veil.gain.cancelScheduledValues(t);
        veil.gain.setValueAtTime(1, veiled = Math.max(t + FADE, veiled + by)); // not while the old way still fades
      }
      next += by;
      stats.dropped += Math.max(0, -by);
      stats.buffered = next - now;
    };
    /** Nothing more comes: waits until all that is scheduled was heard. */
    const finish = async () => {
      while (ctx.state !== 'closed' && ctx.currentTime < next) await new Promise((r) => { setTimeout(r, Math.min(250, (next - ctx.currentTime) * 1000)); });
    };
    const fill = () => {
      const now = ctx.currentTime;
      if (next > now) { next = Math.max(next, now + hand.target() / RATE); stats.buffered = next - now; }
    };
    return { play, wipe, fill, veil, keep, finish };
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
  // depth: how much is kept in hand (src/sound-delay.js); keep() changes it while it plays.
  // Without `pressed` nobody pressed anything for it: a browser that wants a press is an error with `needsPress`.
  async function createPlayer(source, onStats, { pressed = true, patience = PRESS_MS, depth = window.WaveglassDelays.auto } = {}) {
    const ctx = makeContext();
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    gain.connect(analyser).connect(ctx.destination);
    const stats = { buffered: 0, underruns: 0, dropped: 0, received: 0, running: true, engine: '' };
    let deliver;
    let sound; // before the volume, for an encoder of the browser's own
    let wipe;
    let deepen;
    let fill;
    let finish; // resolves when all that came was heard
    let station = null; // of the last frame
    if (ctx.audioWorklet && ctx.sampleRate === RATE) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'pcm-player', { outputChannelCount: [CHANNELS] });
      node.connect(gain);
      sound = node;
      let ended;
      const heardOut = new Promise((r) => { ended = r; });
      node.port.onmessage = (e) => { if (e.data.ended) { ended(); return; } Object.assign(stats, e.data); if (onStats) onStats(stats); };
      finish = () => { node.port.postMessage('end'); return heardOut; };
      deliver = (f32) => node.port.postMessage(f32, [f32.buffer]);
      wipe = () => node.port.postMessage('wipe');
      deepen = (d) => node.port.postMessage(d);
      fill = () => node.port.postMessage('fill');
      stats.engine = 'worklet';
    } else {
      ({ play: deliver, wipe, fill, veil: sound, keep: deepen, finish } = bufferEngine(ctx, gain, stats, onStats));
      stats.engine = 'buffers';
    }
    let kept = window.WaveglassDelays.auto; // what both engines begin with
    const keep = (d) => { if (d && d !== kept) deepen(kept = d); };
    keep(depth);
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
        const left = new Promise((r) => { abort.signal.addEventListener('abort', r); });
        await readSource(source, push, abort.signal);
        // the source ended and nothing failed: what is in hand is still heard, unless the listener stops it
        if (!abort.signal.aborted) await Promise.race([finish(), left]);
      } catch (e) {
        if (e.name !== 'AbortError') stats.error = e.message;
      } finally {
        stats.running = false;
        if (onStats) onStats(stats);
      }
    })();
    await ctx.resume();
    return {
      ctx, analyser, stats, keep,
      depth: () => kept,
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

  /** `seconds` of what the receiver hears, { samples, gaps, known }: from the player when it plays, else from the source.
   *  A piece lost on the way is asked for again; what is missing for good is silence of its length, and is told. Everybody
   *  may tune the radio: `changed` says whether the station or the radio is another one than at the beginning, and sound
   *  of two is never given out as one. */
  async function capture(seconds, { player = null, source = null, changed }) {
    const need = Math.round(seconds * RATE) * CHANNELS;
    const again = player ? player.again : typeof source === 'function' ? source.again || null : againAt(source);
    // a capture and its samples are one thing: what was asked for by one that was given up can fill nothing but that one
    const fresh = (after) => {
      const it = { blocks: [], got: 0 };
      it.whole = window.WaveglassWhole({ rate: RATE, channels: CHANNELS, again, after, write(f32) { it.blocks.push(f32.slice()); it.got += f32.length; } });
      return it;
    };
    let last = player && player.newest();
    let now = fresh(last);
    const began = performance.now();
    const abort = new AbortController();
    let timer = 0;
    await new Promise((resolve, reject) => {
      let ends = false;
      // in either case the caller waits so much longer at the most: what is not there by then is told as missing
      const end = () => { if (!ends) { ends = true; now.whole.finish(15000).then(resolve); } };
      const take = (f32, head) => {
        // what still came of the station before is not a part of this one, and neither is the time between the two
        if (last && head && !ends && (head.run !== last.run || head.stream !== last.stream) && performance.now() - began < 3000) { now.whole.finish(0); now = fresh(null); }
        last = head;
        now.whole.take(f32, head);
        if (now.whole.told().frames * CHANNELS >= need) end();
      };
      timer = setTimeout(() => { if (now.whole.told().frames) end(); else reject(new Error('no audio arrived')); }, (seconds + 15) * 1000);
      if (player) abort.signal.addEventListener('abort', player.raw(take));
      else readSource(source, take, abort.signal).catch((e) => { if (e.name !== 'AbortError') reject(e); });
    }).finally(() => { clearTimeout(timer); abort.abort(); });
    if (changed()) throw new Error('the radio was tuned or changed while it was heard: listen again');
    const samples = new Float32Array(now.got);
    let at = 0;
    for (const b of now.blocks) { samples.set(b, at); at += b.length; }
    const { gaps, known, doubt } = now.whole.told();
    return { samples: samples.subarray(0, need), gaps: gaps.filter((x) => x.at * CHANNELS < need), known: known && !doubt };
  }

  window.WaveglassAudio = { RATE, CHANNELS, createPlayer, readSource, againAt, capture, int16ToFloat };
})();

// FLAC, written here as the sound comes: lossless, about half of a WAV or less for speech, and playable
// everywhere. Whole numbers of 16 bits, one or two channels, blocks of 4096 frames; each block takes the
// fixed predictor (order 0 to 4) and the Rice parameters that cost the fewest bits, and two channels are
// sent as their middle and difference when that is less. RFC 9639 is the format.
//
//   const flac = WaveglassFlac({ rate, channels })
//   flac.write(int16)     interleaved; returns the bytes of the blocks that are full, one Uint8Array each
//   flac.close()          { head, rest }: the file is head, everything write() returned, rest
//
// proofs/Waveglass/Flac.lean: what the residual, the Rice code and middle/difference drop, they give back.
(function (g) {
  const BLOCK = 4096;
  const PARTS = 3; // 2^3 Rice partitions in a full block
  const table = (bits, poly) => Array.from({ length: 256 }, (_, i) => {
    let c = i << (bits - 8);
    for (let k = 0; k < 8; k++) c = c & (1 << (bits - 1)) ? (c << 1) ^ poly : c << 1;
    return c & ((1 << bits) - 1);
  });
  const CRC8 = table(8, 0x07);
  const CRC16 = table(16, 0x8005);

  /** A row of bits, the highest first. A block needs 19 kB at most: 8192 samples at order 0 with 14 low bits
   *  take 18 bits each, and only what costs less is chosen. */
  function bits() {
    const out = new Uint8Array(1 << 15);
    let n = 0;
    let held = 0;
    let left = 0;
    const put = (v, w) => {
      for (let at = w; at > 0;) {
        const take = Math.min(8 - left, at);
        at -= take;
        held = (held << take) | ((v >>> at) & ((1 << take) - 1));
        left += take;
        if (left < 8) continue;
        out[n++] = held;
        held = 0; left = 0;
      }
    };
    return { put,
      zeros(k) { for (; k > 24; k -= 24) put(0, 24); put(0, k); },
      align() { if (left) put(0, 8 - left); },
      bytes: () => out.subarray(0, n) };
  }

  const zig = (r) => (r >= 0 ? 2 * r : -2 * r - 1);

  /** The cheapest Rice parameter for u[from, to), and what it costs. */
  function rice(u, from, to) {
    let sum = 0;
    for (let i = from; i < to; i++) sum += u[i];
    const near = Math.floor(Math.log2(sum / Math.max(1, to - from) + 1));
    let best = null;
    for (let k = Math.max(0, near - 1); k <= Math.min(14, near + 1); k++) {
      let cost = (to - from) * (k + 1);
      for (let i = from; i < to; i++) cost += u[i] >>> k;
      if (!best || cost < best.cost) best = { k, cost };
    }
    return best || { k: 14, cost: Infinity };
  }

  /** One channel of a block, planned: the predictor of least cost, its residual and its Rice parameters. */
  function plan(x, width) {
    if (x.every((v) => v === x[0])) return { x, width, constant: true, cost: 8 + width };
    const parts = x.length === BLOCK ? PARTS : 0;
    let best = null;
    let r = Int32Array.from(x);
    for (let order = 0; order <= Math.min(4, x.length - 1); order++) {
      if (order) { const d = new Int32Array(x.length); for (let i = order; i < x.length; i++) d[i] = r[i] - r[i - 1]; r = d; }
      const u = new Uint32Array(x.length);
      for (let i = order; i < x.length; i++) u[i] = zig(r[i]);
      const size = x.length >> parts;
      const ks = [];
      let cost = 8 + order * width + 6;
      for (let p = 0; p < 1 << parts; p++) {
        const one = rice(u, p ? p * size : order, (p + 1) * size);
        ks.push(one.k);
        cost += 4 + one.cost;
      }
      if (!best || cost < best.cost) best = { x, width, order, u, ks, parts, size, cost };
    }
    return best;
  }

  function send(b, p) {
    const mask = (v) => v & (2 ** p.width - 1);
    if (p.constant) { b.put(0, 8); b.put(mask(p.x[0]), p.width); return; }
    b.put((8 | p.order) << 1, 8);
    for (let i = 0; i < p.order; i++) b.put(mask(p.x[i]), p.width);
    b.put(p.parts, 6);
    p.ks.forEach((k, part) => {
      b.put(k, 4);
      for (let i = part ? part * p.size : p.order; i < (part + 1) * p.size; i++) {
        b.zeros(p.u[i] >>> k);
        b.put(1, 1);
        b.put(p.u[i] & ((1 << k) - 1), k);
      }
    });
  }

  /** The number of a block, as UTF-8 writes a character (up to 36 bits; these are at most 31). */
  function numbered(n) {
    if (n < 0x80) return [n];
    const tail = [];
    let room = 0x3f;
    do { tail.unshift(0x80 | (n & 0x3f)); n = Math.floor(n / 64); room >>= 1; } while (n > room);
    return [(0xff & ~(2 * room + 1)) | n, ...tail];
  }

  function frame(x, channels, index) {
    const n = x.length / channels;
    const part = (f) => Int32Array.from({ length: n }, (_, i) => f(i));
    let how = channels - 1;
    let plans = Array.from({ length: channels }, (_, c) => plan(part((i) => x[i * channels + c]), 16));
    if (channels === 2) {
      const both = [plan(part((i) => (x[2 * i] + x[2 * i + 1]) >> 1), 16), plan(part((i) => x[2 * i] - x[2 * i + 1]), 17)];
      if (both[0].cost + both[1].cost < plans[0].cost + plans[1].cost) { plans = both; how = 10; }
    }
    const b = bits();
    b.put(0xfff8, 16);
    b.put(n === BLOCK ? 12 : 7, 4);
    b.put(0, 4); // the rate of the file's head
    b.put(how, 4);
    b.put(4 << 1, 4); // 16 bits
    for (const v of numbered(index)) b.put(v, 8);
    if (n !== BLOCK) b.put(n - 1, 16);
    b.put(b.bytes().reduce((c, v) => CRC8[c ^ v], 0), 8);
    for (const p of plans) send(b, p);
    b.align();
    b.put(b.bytes().reduce((c, v) => ((c << 8) & 0xffff) ^ CRC16[(c >> 8) ^ v], 0), 16);
    return b.bytes().slice();
  }

  /** The last block of a head: Vorbis comments, whose lengths are little endian where all else is not. */
  function comments(said) {
    const text = (t) => { const raw = new TextEncoder().encode(t); return [...four(raw.length), ...raw]; };
    const four = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
    const all = [...text('waveglass'), ...four(said.length), ...said.flatMap(text)];
    return [0x84, (all.length >> 16) & 255, (all.length >> 8) & 255, all.length & 255, ...all];
  }

  g.WaveglassFlac = ({ rate, channels }) => {
    const block = new Int16Array(BLOCK * channels);
    let filled = 0;
    let index = 0;
    let frames = 0;
    return {
      write(x) {
        const out = [];
        for (let at = 0; at < x.length;) {
          const take = Math.min(x.length - at, block.length - filled);
          block.set(x.subarray(at, at + take), filled);
          filled += take; at += take;
          if (filled === block.length) { out.push(frame(block, channels, index++)); filled = 0; }
        }
        frames += x.length / channels;
        return out;
      },
      /** The last block and the head of the file, with `said` as its comments (`NAME=text`). */
      close(said = []) {
        const rest = filled ? [frame(block.subarray(0, filled), channels, index)] : [];
        const b = bits();
        for (const c of 'fLaC') b.put(c.charCodeAt(0), 8);
        b.put(said.length ? 0 : 0x80, 8); b.put(34, 24);
        b.put(BLOCK, 16); b.put(BLOCK, 16);
        b.zeros(48); // the smallest and largest frame: not said
        b.put(rate, 20); b.put(channels - 1, 3); b.put(15, 5);
        b.put(Math.floor(frames / 2 ** 32), 4); b.put(frames >>> 0, 32);
        b.zeros(128); // no MD5: not said
        const info = b.bytes().slice();
        return { head: said.length ? new Uint8Array([...info, ...comments(said)]) : info, rest };
      },
    };
  };
  Object.assign(g.WaveglassFlac, { BLOCK, zig, numbered });
})(globalThis);

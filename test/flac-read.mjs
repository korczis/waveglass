// A decoder of FLAC of its own, for the tests of what src/flac.js writes.
import assert from 'node:assert/strict';

/** Enough of RFC 9639 to read what src/flac.js writes, each checksum included. */
export function decode(file) {
  let at = 0; // in bits
  const get = (n) => { let v = 0; for (let i = 0; i < n; i++, at++) v = v * 2 + ((file[at >> 3] >> (7 - (at & 7))) & 1); return v; };
  const signed = (n) => { const v = get(n); return v >= 2 ** (n - 1) ? v - 2 ** n : v; };
  const crc = (from, to, bits, poly) => { let c = 0; for (let i = from; i < to; i++) { c ^= file[i] << (bits - 8); for (let k = 0; k < 8; k++) c = c & (1 << (bits - 1)) ? (c << 1) ^ poly : c << 1; } return c & (2 ** bits - 1); };
  assert.equal(String.fromCharCode(get(8), get(8), get(8), get(8)), 'fLaC');
  const last = get(8);
  assert.deepEqual([last & 0x7f, get(24), get(16), get(16), get(48)], [0, 34, 4096, 4096, 0]);
  const info = { rate: get(20), channels: get(3) + 1, bits: get(5) + 1, frames: get(36) };
  at += 128;
  const comments = [];
  if (last === 0) {
    assert.equal(get(8), 0x84, 'the comments are the last block');
    const end = get(24) + at / 8;
    const four = () => { at += 32; return Buffer.from(file).readUInt32LE(at / 8 - 4); };
    const text = () => { const n = four(); at += 8 * n; return Buffer.from(file).toString('utf8', at / 8 - n, at / 8); };
    comments.push(text());
    for (let n = four(); n > 0; n--) comments.push(text());
    assert.equal(at / 8, end);
  }
  const out = [];
  for (let index = 0; at < file.length * 8; index++) {
    const from = at / 8;
    assert.equal(get(16), 0xfff8);
    const code = get(4);
    get(4);
    const how = get(4);
    assert.equal(get(4), 8);
    const lead = get(8);
    let number = lead;
    if (lead >= 0x80) { const more = Math.clz32(~(lead << 24)) - 1; number = lead & (0x3f >> more); for (let i = 0; i < more; i++) number = number * 64 + (get(8) & 0x3f); }
    assert.equal(number, index);
    const n = code === 12 ? 4096 : get(16) + 1;
    assert.equal(crc(from, at / 8, 8, 0x07), get(8), 'the head of the block');
    const subs = [];
    for (let c = 0; c < info.channels; c++) {
      const width = how === 10 && c === 1 ? 17 : 16;
      const type = get(8) >> 1;
      if (type === 0) { subs.push(new Array(n).fill(signed(width))); continue; }
      const order = type & 7;
      const x = Array.from({ length: order }, () => signed(width));
      const parts = get(6);
      for (let p = 0; p < 1 << parts; p++) {
        const k = get(4);
        for (let i = p ? 0 : order; i < n >> parts; i++) {
          let q = 0;
          while (!get(1)) q += 1;
          const u = q * 2 ** k + get(k);
          const r = u % 2 ? -(u + 1) / 2 : u / 2;
          const [a, b, d, e] = [x.at(-1), x.at(-2), x.at(-3), x.at(-4)];
          x.push(r + [0, a, 2 * a - b, 3 * a - 3 * b + d, 4 * a - 6 * b + 4 * d - e][order]);
        }
      }
      subs.push(x);
    }
    at = Math.ceil(at / 8) * 8;
    assert.equal(crc(from, at / 8, 16, 0x8005), get(16), 'the block');
    for (let i = 0; i < n; i++) {
      if (how === 10) { const s = subs[1][i]; const m = 2 * subs[0][i] + (s & 1); out.push((m + s) / 2, (m - s) / 2); } else for (const x of subs) out.push(x[i]);
    }
  }
  return { ...info, comments, samples: out };
}

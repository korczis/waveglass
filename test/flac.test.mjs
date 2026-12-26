// FLAC (src/flac.js), read back by a decoder of its own. Run: node --test test/flac.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import '../src/flac.js';

const Flac = globalThis.WaveglassFlac;

/** Enough of RFC 9639 to read what src/flac.js writes, each checksum included. */
export function decode(file) {
  let at = 0; // in bits
  const get = (n) => { let v = 0; for (let i = 0; i < n; i++, at++) v = v * 2 + ((file[at >> 3] >> (7 - (at & 7))) & 1); return v; };
  const signed = (n) => { const v = get(n); return v >= 2 ** (n - 1) ? v - 2 ** n : v; };
  const crc = (from, to, bits, poly) => { let c = 0; for (let i = from; i < to; i++) { c ^= file[i] << (bits - 8); for (let k = 0; k < 8; k++) c = c & (1 << (bits - 1)) ? (c << 1) ^ poly : c << 1; } return c & (2 ** bits - 1); };
  assert.equal(String.fromCharCode(get(8), get(8), get(8), get(8)), 'fLaC');
  assert.deepEqual([get(8), get(24), get(16), get(16), get(48)], [0x80, 34, 4096, 4096, 0]);
  const info = { rate: get(20), channels: get(3) + 1, bits: get(5) + 1, frames: get(36) };
  at += 128;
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
  return { ...info, samples: out };
}
function encode(x, { rate = 48000, channels = 2, by = 960 } = {}) {
  const flac = Flac({ rate, channels });
  const blocks = [];
  for (let i = 0; i < x.length; i += by * channels) blocks.push(...flac.write(x.subarray(i, i + by * channels)));
  const { head, rest } = flac.close();
  return Buffer.concat([head, ...blocks, ...rest]);
}
let seed = 1;
const chance = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const SOUNDS = {
  silence: () => 0,
  noise: () => Math.floor(chance() * 65536) - 32768,
  'the ends of the range': (i) => (i % 3 ? 32767 : -32768),
  'the highest tone there is': (i) => ((i >> 1) % 2 ? 32767 : -32768),
  'a tone on both': (i) => Math.round(20000 * Math.sin((i >> 1) / 7.6)),
  'a tone on one': (i) => (i % 2 ? 0 : Math.round(9000 * Math.sin(i / 90))),
  'a click in silence': (i) => (i === 5000 ? 32767 : 0),
  speech: (i) => Math.round(6000 * Math.sin((i >> 1) / 40) * Math.max(0, Math.sin((i >> 1) / 4000)) + 40 * chance()),
};

test('property: whatever goes in comes out, sample for sample', () => {
  for (const [name, sound] of Object.entries(SOUNDS)) {
    for (const channels of [1, 2]) for (const frames of [1, 3, 4096, 4097, 9000]) {
      const x = Int16Array.from({ length: frames * channels }, (_, i) => sound(i));
      const got = decode(encode(x, { channels, by: 1 + Math.floor(chance() * 5000) }));
      assert.deepEqual([got.rate, got.channels, got.bits, got.frames], [48000, channels, 16, frames], name);
      assert.deepEqual(Int16Array.from(got.samples), x, `${name}, ${channels} channel(s), ${frames} frames`);
    }
  }
});
test('it is smaller than the samples when they are sound, and hardly larger when they are noise', () => {
  const of = (name) => { const x = Int16Array.from({ length: 96000 }, (_, i) => SOUNDS[name](i)); return encode(x).length / x.byteLength; };
  assert.ok(of('speech') < 0.55, `${of('speech')}`);
  assert.ok(of('silence') < 0.01);
  assert.ok(of('noise') < 1.05, `${of('noise')}`);
  for (const name of Object.keys(SOUNDS)) assert.ok(of(name) * 16384 < 19000, `${name}: a block has room`);
});
test('the number of a block is written as UTF-8 writes a character', () => {
  for (const n of [0, 127, 128, 2047, 2048, 65535, 65536, 0x10ffff]) {
    if (n >= 0xd800 && n < 0xe000) continue;
    assert.deepEqual(Flac.numbered(n), [...Buffer.from(String.fromCodePoint(n))], `${n}`);
  }
  assert.deepEqual(Flac.numbered(2 ** 31 - 1), [0xfd, 0xbf, 0xbf, 0xbf, 0xbf, 0xbf]);
});
test('another decoder agrees, where the machine has one', (t) => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (_) { t.skip('no ffmpeg here; the browser suite decodes it too'); return; }
  const x = Int16Array.from({ length: 96000 }, (_, i) => SOUNDS.speech(i));
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 's16le', 'pipe:1'], { input: encode(x), maxBuffer: 1 << 24 });
  assert.ok(Buffer.from(x.buffer).equals(pcm));
});

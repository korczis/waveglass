// FLAC (src/flac.js), read back by a decoder of its own. Run: node --test test/flac.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import '../src/flac.js';
import { decode } from './flac-read.mjs';

const Flac = globalThis.WaveglassFlac;

function encode(x, { rate = 48000, channels = 2, by = 960, said } = {}) {
  const flac = Flac({ rate, channels });
  const blocks = [];
  for (let i = 0; i < x.length; i += by * channels) blocks.push(...flac.write(x.subarray(i, i + by * channels)));
  const { head, rest } = flac.close(said);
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
test('what is said of a recording stands before its sound, in any letters', () => {
  const x = Int16Array.from({ length: 10000 }, (_, i) => SOUNDS.speech(i));
  const said = ['COMMENT=2 mezery, žádná dlouhá', `WAVEGLASS_GAPS=${'5+10,'.repeat(20000)}`];
  const got = decode(encode(x, { said }));
  assert.deepEqual(got.comments, ['waveglass', ...said]);
  assert.deepEqual(Int16Array.from(got.samples), x);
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
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 's16le', 'pipe:1'], { input: encode(x, { said: ['COMMENT=whole'] }), maxBuffer: 1 << 24 });
  assert.ok(Buffer.from(x.buffer).equals(pcm));
});

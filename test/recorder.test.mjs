// What a recording is written as (src/recorder.js). Run: node --test test/recorder.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/flac.js';
import '../src/recorder.js';

const { FORMATS, offered, format, clock, size, wavHead, PIECE } = globalThis.WaveglassRecorder;
const sound = (n, k = 1) => Float32Array.from({ length: 2 * n }, (_, i) => k * Math.sin(i / 20));
const AT = { rate: 48000, channels: 2, stream: () => { throw new Error('not for this format'); } };
const bytes = async (blob) => Buffer.from(await blob.arrayBuffer());

test('a WAV says what it holds, however many pieces it came in', async () => {
  const sink = format('wav').open(AT);
  const whole = [];
  for (let i = 0; i < 700; i++) { const x = sound(960, 1.2); sink.write(x); whole.push(x); }
  assert.ok(sink.bytes() > 2 * PIECE, 'more than one piece');
  const blob = await sink.close();
  const b = await bytes(blob);
  assert.equal(blob.type, 'audio/wav');
  assert.deepEqual([b.toString('latin1', 0, 4), b.readUInt32LE(4), b.toString('latin1', 8, 16), b.readUInt16LE(20), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt32LE(28), b.readUInt16LE(32), b.readUInt16LE(34), b.readUInt32LE(40)],
    ['RIFF', b.length - 8, 'WAVEfmt ', 1, 2, 48000, 192000, 4, 16, b.length - 44]);
  assert.equal(b.length - 44, 700 * 960 * 4);
  const x = whole[699];
  for (let i = 0; i < x.length; i += 97) assert.equal(b.readInt16LE(44 + 2 * (699 * 1920 + i)), Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))));
});
test('the float WAV keeps the samples as they are, and owns them', async () => {
  const sink = format('wav-float').open(AT);
  const x = sound(100, 1.5);
  const kept = x.slice();
  sink.write(x);
  x.fill(0); // the player takes its buffer back
  const b = await bytes(await sink.close());
  assert.deepEqual([b.readUInt16LE(20), b.readUInt16LE(34), b.readUInt32LE(28)], [3, 32, 384000]);
  assert.deepEqual(new Float32Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)), kept);
});
test('past what 32 bits count the head is an RF64, with the sizes in 64', () => {
  const n = 5e9 - (5e9 % 4);
  const v = Buffer.from(wavHead({ n, rate: 48000, channels: 2, bits: 16, float: false }));
  assert.equal(v.length, 80);
  assert.deepEqual([v.toString('latin1', 0, 4), v.readUInt32LE(4), v.toString('latin1', 12, 16), v.readUInt32LE(16)], ['RF64', 0xffffffff, 'ds64', 28]);
  assert.deepEqual([20, 28, 36].map((at) => Number(v.readBigUInt64LE(at))), [n + 72, n, n / 4]);
  assert.deepEqual([v.toString('latin1', 48, 52), v.toString('latin1', 72, 76), v.readUInt32LE(76)], ['fmt ', 'data', 0xffffffff]);
  assert.equal(wavHead({ n: 2 ** 32 - 1 - 36, rate: 48000, channels: 2, bits: 16 }).byteLength, 44, 'the last that fits');
});
test('FLAC is written as it comes', async () => {
  const sink = format('flac').open(AT);
  for (let i = 0; i < 10; i++) sink.write(sound(960));
  assert.ok(sink.bytes() > 0, 'full blocks are out already');
  const blob = await sink.close();
  const b = await bytes(blob);
  assert.deepEqual([blob.type, b.toString('latin1', 0, 4), b.length < 9600 * 4], ['audio/flac', 'fLaC', true]);
});
test('a browser\'s own encoder: offered where it has one, and what it gives is the file', async () => {
  assert.deepEqual(offered().map((f) => f.id), ['wav', 'flac', 'wav-float'], 'Node has none');
  assert.equal(format('opus').id, 'wav', 'a choice kept from another browser falls back');
  let made;
  globalThis.MediaRecorder = class {
    static isTypeSupported(t) { return t === 'audio/mp4'; }
    constructor(stream, options) { Object.assign(this, { stream, options, state: 'inactive' }); made = this; }
    start(ms) { this.state = 'recording'; this.ms = ms; }
    stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob(['end']) }); this.onstop(); }
  };
  try {
    assert.deepEqual(offered().map((f) => f.id), ['wav', 'flac', 'aac', 'wav-float']);
    let stopped = 0;
    const open = () => format('aac').open({ ...AT, stream: () => ({ stream: 'the sound', stop() { stopped += 1; } }) });
    const sink = open();
    sink.write(sound(10));
    made.ondataavailable({ data: new Blob(['first ']) });
    assert.deepEqual([made.stream, made.options.mimeType, made.ms, sink.bytes()], ['the sound', 'audio/mp4', 1000, 6]);
    const blob = await sink.close();
    assert.deepEqual([blob.type, await blob.text(), stopped], ['audio/mp4', 'first end', 1]);
    const second = open();
    made.stop(); // the sound ended by itself
    assert.equal(await (await second.close()).text(), 'end');
  } finally { delete globalThis.MediaRecorder; }
});
test('a format of your own is one record more', () => {
  const mine = { id: 'mine', label: 'Mine', about: () => '', extension: 'x', offered: () => true, open() {} };
  FORMATS.push(mine);
  assert.equal(format('mine'), mine);
  FORMATS.pop();
  const say = (t) => t;
  for (const f of FORMATS) assert.ok(f.label && f.about(say) && f.extension);
});
test('a time and a size as people read them', () => {
  assert.deepEqual([0, 9.9, 75.4, 3600, 36061].map(clock), ['0:00', '0:09', '1:15', '1:00:00', '10:01:01']);
  assert.deepEqual([0, 12345, 2.1e6, 3.456e9].map(size), ['0 kB', '12 kB', '2.1 MB', '3.46 GB']);
});

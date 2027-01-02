// What a recording is written as (src/recorder.js). Run: node --test test/recorder.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/flac.js';
import '../src/whole.js';
import '../src/recorder.js';

import { decode } from './flac-read.mjs';

const { FORMATS, offered, format, clock, size, wavHead, remark, PIECE } = globalThis.WaveglassRecorder;
const sound = (n, k = 1) => Float32Array.from({ length: 2 * n }, (_, i) => k * Math.sin(i / 20));
const AT = { rate: 48000, channels: 2, stream: () => { throw new Error('not for this format'); } };
const WHOLE = { gaps: [], known: true, exact: true };
/** The chunks of a WAV behind its head, each on an even place. */
function chunks(b, at = 12, end = b.length) {
  const out = {};
  while (at < end) { const n = b.readUInt32LE(at + 4); (out[b.toString('latin1', at, at + 4)] ||= []).push(b.subarray(at + 8, at + 8 + n)); at += 8 + n + (n % 2); }
  assert.equal(at, end);
  return out;
}
const bytes = async (blob) => Buffer.from(await blob.arrayBuffer());

test('a WAV says what it holds, however many pieces it came in', async () => {
  const sink = format('wav').open(AT);
  const whole = [];
  for (let i = 0; i < 700; i++) { const x = sound(960, 1.2); sink.write(x); whole.push(x); }
  assert.ok(sink.bytes() > 2 * PIECE, 'more than one piece');
  const blob = await sink.close(WHOLE);
  const b = await bytes(blob);
  assert.equal(blob.type, 'audio/wav');
  assert.deepEqual([b.toString('latin1', 0, 4), b.readUInt32LE(4), b.toString('latin1', 8, 16), b.readUInt16LE(20), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt32LE(28), b.readUInt16LE(32), b.readUInt16LE(34), b.readUInt32LE(40)],
    ['RIFF', b.length - 8, 'WAVEfmt ', 1, 2, 48000, 192000, 4, 16, 700 * 960 * 4]);
  const all = chunks(b);
  assert.deepEqual([Object.keys(all), all.LIST[0].toString('latin1')], [['fmt ', 'data', 'LIST'], 'INFOICMT\x39\0\0\0Whole: nothing was lost between the radio and this file.\0\0']); // and one more, for an even place
  const x = whole[699];
  for (let i = 0; i < x.length; i += 97) assert.equal(b.readInt16LE(44 + 2 * (699 * 1920 + i)), Math.max(-32768, Math.min(32767, Math.round(x[i] * 32768))));
});
test('sixteen bits come back as they were sent, the ends of the range among them', async () => {
  const sent = Int16Array.from({ length: 65536 }, (_, i) => i - 32768);
  for (const id of ['wav', 'flac']) {
    const sink = format(id).open(AT);
    sink.write(Float32Array.from(sent, (v) => v / 32768)); // as src/audio.js reads them
    const b = await bytes(await sink.close(WHOLE));
    const got = id === 'wav' ? new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + 131072)) : Int16Array.from(decode(b).samples);
    assert.deepEqual([got[0], got[32768], got[65535]], [-32768, 0, 32767], id);
    assert.deepEqual(got, sent, id);
  }
});
test('the gaps stand in the file: where, how long, and whether that was counted', async () => {
  const gaps = [{ at: 96000, frames: 48000, about: false }, { at: 480000, frames: 14400, about: true }];
  const told = 'Whole';
  const says = '2 gaps, 1.300 s in all, silence in their place: at 2.000 s for 1.000 s; 10.000 s for about 0.300 s.';
  const wav = format('wav').open(AT);
  wav.write(sound(100));
  const all = chunks(await bytes(await wav.close({ gaps, known: true })));
  const [cue] = all['cue '];
  assert.deepEqual([cue.readUInt32LE(0), cue.readUInt32LE(4), cue.readUInt32LE(8), cue.toString('latin1', 12, 16), cue.readUInt32LE(24), cue.readUInt32LE(28), cue.readUInt32LE(48), cue.length], [2, 1, 96000, 'data', 96000, 2, 480000, 52]);
  const marks = chunks(all.LIST[0], 4);
  assert.deepEqual(marks.labl.map((m) => [m.readUInt32LE(0), m.toString('latin1', 4)]), [[1, 'gap\0'], [2, 'gap, about\0']]);
  assert.deepEqual(marks.ltxt.map((m) => [m.readUInt32LE(0), m.readUInt32LE(4), m.toString('latin1', 8, 12), m.length]), [[1, 48000, 'gap ', 20], [2, 14400, 'gap ', 20]]);
  assert.equal(chunks(all.LIST[1], 4).ICMT[0].toString('latin1'), `${says}\0`);
  const flac = format('flac').open(AT);
  flac.write(sound(100));
  assert.deepEqual(decode(await bytes(await flac.close({ gaps, known: true }))).comments, ['waveglass', `COMMENT=${says}`, 'WAVEGLASS_GAPS=96000+48000,480000+14400']);
  assert.ok(remark(WHOLE, 48000).startsWith(told));
  assert.match(remark({ gaps: [], known: false }, 48000), /^What was lost .* is not known/);
  assert.match(remark({ gaps: gaps.slice(0, 1), known: false }, 48000), /^1 gap, 1\.000 s in all.* is not known/);
  const odd = [{ at: 480, frames: 0, about: true }, { at: 960, frames: 1382400000, about: false, left: true }];
  assert.equal(remark({ gaps: odd, known: true }, 48000), '2 gaps, 28800.000 s in all, silence in their place: at 0.010 s for nobody knows how long; 0.020 s for 28800.000 s (too long: left out of the file).');
  const far = format('wav').open(AT);
  const parts = chunks(chunks(await bytes(await far.close({ gaps: odd, known: true }))).LIST[0], 4);
  assert.deepEqual([parts.labl.map((m) => m.toString('latin1', 4)), parts.ltxt.map((m) => m.readUInt32LE(4))], [['gap, about\0', 'gap, left out\0'], [0, 0]]);
  assert.equal(decode(await bytes(await format('flac').open(AT).close({ gaps: odd, known: true }))).comments[2], 'WAVEGLASS_GAPS=480+?,960+1382400000 left out');
  assert.match(remark({ gaps: Array(103).fill(gaps[0]), known: true }, 48000), /; and 3 more\.$/);
  // what the recording only counted is in the sum, and an end nobody proved is no whole
  const more = { gaps: 7, frames: 48000, open: 0, left: 0 };
  assert.match(remark({ gaps: gaps.slice(0, 1), known: true, more, end: 'unknown' }, 48000), /^8 gaps, 2\.000 s in all.* The end is not proven: the radio did not confirm that nothing is missing there\.$/);
  assert.match(remark({ gaps: [], known: true, end: 'unknown' }, 48000), /^The end is not proven/);
  assert.equal(remark({ gaps: [], known: true, exact: false }, 48000), 'It is not proven that nothing is missing.', 'the one verdict decides, whatever else is not said');
  assert.match(remark({ gaps: gaps.slice(0, 1), known: true, exact: false, doubt: true }, 48000), /^1 gap, .* It is not proven that nothing is missing\.$/);
  // another station or connection: another part, and its own mark
  const join = { at: 480, frames: 240, about: true, part: true };
  assert.equal(remark({ gaps: [join, gaps[0]], known: true }, 48000), '2 parts: the radio was tuned, started or connected again, with 0.005 s of silence between them: at 0.010 s for about 0.005 s. 1 gap, 1.000 s in all, silence in their place: at 2.000 s for 1.000 s.');
  const two = format('wav').open(AT);
  two.write(sound(100));
  assert.match(chunks(await bytes(await two.close({ gaps: [join], known: true }))).LIST[0].toString('latin1'), /another part, about/);
  assert.match(decode(await bytes(await format('flac').open(AT).close({ gaps: [join], known: true }))).comments[2], /=480\+240 part$/);
  assert.equal(globalThis.WaveglassWhole.sum({ gaps: [join, { at: 9, frames: 5, left: true }, { at: 20, frames: 0 }] }).left, 5);
});
test('a radio that claims a gap before every sample spoils no file', async () => {
  const gaps = Array.from({ length: 1000001 }, (_, i) => ({ at: 2 ** 31 + 2 * i, frames: 1, about: false }));
  const flac = format('flac').open(AT);
  flac.write(sound(100));
  const { comments } = decode(await bytes(await flac.close({ gaps, known: true })));
  assert.equal(comments[2].split(',').length, 10000, 'a block of comments holds 16 MB at the most');
  assert.match(comments[1], /^COMMENT=1000001 gaps, .* and 999901 more\.$/);
  const late = { at: 2 ** 32, frames: 5, about: false }; // a day later: no number of a mark says it
  const wav = format('wav').open(AT);
  wav.write(sound(100));
  const all = chunks(await bytes(await wav.close({ gaps: [gaps[0], late], known: true })));
  assert.equal(all['cue '][0].readUInt32LE(0), 1);
  assert.match(all.LIST[1].toString('latin1'), /2 gaps/);
});
test('the float WAV keeps the samples as they are, and owns them', async () => {
  const sink = format('wav-float').open(AT);
  const x = sound(100, 1.5);
  const kept = x.slice();
  sink.write(x);
  x.fill(0); // the player takes its buffer back
  const b = await bytes(await sink.close(WHOLE));
  assert.deepEqual([b.readUInt16LE(20), b.readUInt16LE(34), b.readUInt32LE(28)], [3, 32, 384000]);
  assert.deepEqual(new Float32Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + 800)), kept);
});
test('past what 32 bits count the head is an RF64, with the sizes in 64', () => {
  const n = 5e9 - (5e9 % 4);
  const v = Buffer.from(wavHead({ n, rate: 48000, channels: 2, bits: 16, float: false }));
  assert.equal(v.length, 80);
  assert.deepEqual([v.toString('latin1', 0, 4), v.readUInt32LE(4), v.toString('latin1', 12, 16), v.readUInt32LE(16)], ['RF64', 0xffffffff, 'ds64', 28]);
  assert.deepEqual([20, 28, 36].map((at) => Number(v.readBigUInt64LE(at))), [n + 72, n, n / 4]);
  assert.deepEqual([v.toString('latin1', 48, 52), v.toString('latin1', 72, 76), v.readUInt32LE(76)], ['fmt ', 'data', 0xffffffff]);
  assert.equal(Number(Buffer.from(wavHead({ n, tail: 100, rate: 48000, channels: 2, bits: 16 })).readBigUInt64LE(20)), n + 172, 'and what stands behind the sound');
  assert.equal(wavHead({ n: 2 ** 32 - 1 - 36, tail: 2, rate: 48000, channels: 2, bits: 16 }).byteLength, 80);
  assert.equal(wavHead({ n: 2 ** 32 - 1 - 36, rate: 48000, channels: 2, bits: 16 }).byteLength, 44, 'the last that fits');
});
test('FLAC is written as it comes', async () => {
  const sink = format('flac').open(AT);
  for (let i = 0; i < 10; i++) sink.write(sound(960));
  assert.ok(sink.bytes() > 0, 'full blocks are out already');
  const blob = await sink.close(WHOLE);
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
test('a file closed without an account of it says that nothing is proven', async () => {
  for (const id of ['wav', 'wav-float', 'flac']) {
    const sink = format(id).open(AT);
    sink.write(new Float32Array(9600));
    const text = (await bytes(await sink.close())).toString('latin1');
    assert.ok(text.includes('It is not proven that nothing is missing.') && !text.includes('Whole'), id);
  }
});

// Part of test/dsp.test.mjs, which reads it: what a voice receiver of the page decides beside demodulating (src/dsp.js):
// the squelch, the following of a carrier, the tone, and a profile's rules in their place. The cases are
// those of native/tests/voice.rs, so the page and the server are held to one behaviour.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { inPlace } from './in-place.mjs';

globalThis.window = globalThis;
const read = (f) => readFileSync(new URL(`../src/wasm/${f}.wasm`, import.meta.url));
const kernel = read('agdsp').toString('base64');
globalThis.document = { getElementById: (id) => id === 'agdsp-wasm' && { textContent: kernel } };
for (const f of ['floor', 'bands', 'rules', 'whole', 'dsp']) await import(`../src/${f}.js`);
const Dsp = window.WaveglassDsp;
const x = await Dsp.load();
const interpreter = new WebAssembly.Module(read('rhai'));
const RATE = 400000;
const BLOCK = 8000;
const CLOSES = (squelch) => 0.7 * squelch;
afterEach(() => mock.restoreAll());

const HOW = {
  fm: (more) => ({ block: 'waveglass.block.receiver.fm-voice', values: { width: 12000, deviation: 2500, audio_cut: 3500, ...more } }),
  am: (more) => ({ block: 'waveglass.block.receiver.am-voice', values: { width: 10000, ...more } }),
};
/** Even noise from a xorshift, two of its sums of twelve a sample: near enough to normal. */
function dice(seed) {
  let s = seed;
  const one = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  return () => { let sum = -6; for (let i = 0; i < 12; i++) sum += one(); return sum; };
}
/** A second at 400 kS/s: a voice at -30 dBFS `off` Hz beside the channel with `tone` under it, over noise at -50 dBFS; or the noise alone. */
function sent(kind, off = 0, tone = 88.5) {
  const iq = new Float32Array(2 * RATE);
  const roll = dice(kind.length * 7919 + 5);
  const amp = 10 ** (-30 / 20);
  const noise = 10 ** (-50 / 20) / Math.SQRT2;
  let phase = 0;
  for (let i = 0; i < RATE; i++) {
    const sound = 0.3 * (Math.sin((2 * Math.PI * tone * i) / RATE) + Math.sin((2 * Math.PI * 700 * i) / RATE));
    phase += (2 * Math.PI * (off + (kind === 'fm' ? 2500 * sound : 0))) / RATE;
    const a = kind === 'noise' ? 0 : amp * (kind === 'am' ? 1 + 0.8 * sound : 1);
    iq[2 * i] = a * Math.cos(phase) + noise * roll();
    iq[2 * i + 1] = a * Math.sin(phase) + noise * roll();
  }
  return iq;
}
const blocks = (iq) => Array.from({ length: iq.length / 2 / BLOCK }, (_, i) => iq.subarray(2 * BLOCK * i, 2 * BLOCK * (i + 1)));
/** The loudest of the last half second, and what was said at its end. */
function heard(rx, iq, ask = null) {
  const parts = blocks(iq);
  let loud = 0; let said;
  parts.forEach((b, i) => {
    const out = rx.frames(b);
    said = rx.said(ask);
    if (i >= parts.length / 2) for (const v of out) loud = Math.max(loud, Math.abs(v));
  });
  return { loud, said };
}

test('a squelch is silent in noise and opens for a voice', () => {
  for (const [kind, squelch] of [['fm', 6], ['am', 4]]) {
    const rx = Dsp.receiver(x, HOW[kind]({ squelch }), RATE, 0);
    const shut = heard(rx, sent('noise'));
    assert.ok(shut.loud < 1e-3 && shut.said.open === false && shut.said.off === null, `${kind}: ${JSON.stringify(shut)}`);
    const open = heard(rx, sent(kind));
    assert.ok(open.loud > 0.05 && open.said.open === true && open.said.noise < -CLOSES(squelch), `${kind}: ${JSON.stringify(open)}`);
    rx.free();
  }
});

test('a channel follows its carrier, no farther than it may, and comes back when it is told to', () => {
  for (const kind of ['fm', 'am']) {
    const rx = Dsp.receiver(x, HOW[kind]({ afc: 2000 }), RATE, 0);
    const { said } = heard(rx, sent(kind, 900));
    assert.ok(Math.abs(said.off - 900) < 60 && Math.abs(said.moved - 900) < 60, `${kind}: ${JSON.stringify(said)}`);
    assert.equal(said.open, null, 'no squelch was asked for, so nothing is shut');
    rx.setVoice({});
    assert.deepEqual(heard(rx, sent(kind, 900)).said, { open: null, noise: null, off: null, moved: 0, tone: null, wrong: null });
    const near = Dsp.receiver(x, HOW[kind]({ afc: 300 }), RATE, 0);
    assert.ok(Math.abs(heard(near, sent(kind, 900)).said.moved - 300) <= 1);
    rx.free(); near.free();
  }
});
test('a tone is named, and a rule opens for it alone', () => {
  const ours = window.WaveglassRules.of(interpreter, window.WaveglassBands.asker)({ squelch: 'tone_hz == 88.5' });
  for (const [tone, opens] of [[88.5, true], [100, false]]) {
    const rx = Dsp.receiver(x, HOW.fm({ squelch: 6, ctcss: true }), RATE, 0);
    const { loud, said } = heard(rx, sent('fm', 0, tone), ours);
    assert.deepEqual([said.tone, said.open, said.wrong, loud > 0.05], [tone, opens, null, opens], `${loud}`);
    rx.free();
  }
});
test('a rule moves the channel, and one that fails is said while the usual decision stands', () => {
  const rx = Dsp.receiver(x, HOW.fm({ squelch: 6, afc: 2000 }), RATE, 0);
  const held = heard(rx, sent('fm', 900), (name, given) => (name === 'afc' ? { value: Math.min(given.usual, 500) } : null));
  assert.equal(held.said.moved, 500);
  const wrong = heard(rx, sent('fm'), (name, given) => ({ value: name === 'afc' ? given.usual : null, wrong: `${name} failed` }));
  assert.deepEqual([wrong.said.wrong, wrong.said.open], ['squelch failed', true]);
  const only = heard(rx, sent('fm'), (name, given) => (name === 'afc' ? { value: given.usual, wrong: 'afc failed' } : { value: false }));
  assert.deepEqual([only.said.wrong, only.said.open], ['afc failed', false]);
  assert.throws(() => rx.setVoice({ squelch: 90 }), /refused a squelch of 90 dB/);
  rx.free();
});

// ---- the sound itself, not only what is said of it ----------------------------------------------------
/** A second of 1 kHz `off` Hz beside the channel, about 30 dB over the noise in 12 kHz. */
function speech(kind, off, seed = 77) {
  const iq = new Float32Array(2 * RATE);
  const roll = dice(seed);
  const noise = 10 ** (-45 / 20) / Math.SQRT2;
  let phase = 0;
  for (let i = 0; i < RATE; i++) {
    const sound = 0.6 * Math.sin((2 * Math.PI * 1000 * i) / RATE);
    phase += (2 * Math.PI * (off + (kind === 'fm' ? 2500 * sound : 0))) / RATE;
    const a = kind === 'noise' ? 0 : 10 ** (-30 / 20) * (kind === 'am' ? 1 + 0.8 * sound : 1);
    iq[2 * i] = a * Math.cos(phase) + noise * roll();
    iq[2 * i + 1] = a * Math.sin(phase) + noise * roll();
  }
  return iq;
}
/** All of one ear's sound, clipped as a player clips it. */
function sound(how, ...parts) {
  const rx = Dsp.receiver(x, how, RATE, 0);
  const out = parts.flatMap(blocks).flatMap((b) => Array.from(rx.process(b), (v) => Math.max(-1, Math.min(1, v))));
  rx.free();
  return out;
}
/** 1 kHz against everything else that is heard, dB; what stands still counts too, it takes the room of the voice. */
function sinad(y) {
  let c = 0; let s = 0; let all = 0;
  y.forEach((v, i) => { const a = (2 * Math.PI * 1000 * i) / 48000; c += v * Math.cos(a); s += v * Math.sin(a); all += v * v; });
  const tone = (2 * (c * c + s * s)) / y.length;
  return 10 * Math.log10(tone / Math.max(all - tone, 1e-12));
}
const loudest = (y) => y.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const step = (y) => y.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - y[i - 1])) : 0), 0);

test('a sender off the dial is heard clean where it is followed', () => {
  for (const [kind, squelch] of [['fm', 4], ['am', 2]]) {
    const clean = (off, afc) => sinad(sound(HOW[kind]({ squelch, afc }), speech(kind, off)).slice(24000));
    const there = clean(0, 0);
    assert.ok(there > 20, `${kind}, on the dial: ${there}`);
    for (const off of [0, 1500, -1500, 3000, -3000, 4000]) { const got = clean(off, 4000); assert.ok(got > there - 3, `${kind}, ${off} Hz off: ${got}, on the dial ${there}`); }
    if (kind === 'fm') assert.ok(clean(4000, 0) < there - 10, 'without it the voice is spoilt');
  }
});
test('a shut squelch gives zeros, and it opens and shuts without a click', () => {
  for (const [kind, squelch] of [['fm', 4], ['am', 2]]) {
    const call = [speech('noise', 0, 5), speech(kind, 0), speech('noise', 0, 6), speech('noise', 0, 7)];
    const gated = sound(HOW[kind]({ squelch }), ...call);
    const free = sound(HOW[kind]({}), ...call);
    const opens = gated.findIndex((v) => v !== 0);
    const shuts = gated.findLastIndex((v) => v !== 0);
    assert.ok(opens >= 48000 && opens < 52800 && shuts >= 96000 && shuts < 120000, `${kind}: ${opens} ${shuts}`);
    assert.ok(step(gated) <= 1.05 * step(free), `${kind}: ${step(gated)} beside ${step(free)}`);
    for (const edge of [gated.slice(opens, opens + 48), gated.slice(shuts - 47, shuts + 1)]) assert.ok(loudest(edge) < 0.2 * loudest(free), `${kind}: ${loudest(edge)}`);
  }
});
test('a squelch stays open for as long as it is told, and a fade shorter than that cuts nothing', () => {
  const tail = [speech('noise', 0, 6), speech('noise', 0, 7)];
  for (const [kind, squelch] of [['fm', 4], ['am', 2]]) {
    const gone = (hang) => (sound(HOW[kind]({ squelch, hang }), speech(kind, 0), ...tail).findLastIndex((v) => v !== 0) - 48000) / 48;
    const atOnce = gone(0);
    assert.ok(atOnce >= 0 && atOnce < 100, `${kind}: ${atOnce} ms`);
    const longer = gone(1000) - atOnce;
    assert.ok(Math.abs(longer - 1000) < 25, `${kind}: ${longer} ms`);
    const cut = (hang) => sound(HOW[kind]({ squelch, hang }), speech(kind, 0), tail[0].subarray(0, 2 * RATE / 5), speech(kind, 0)).slice(24000).filter((v) => v === 0).length;
    assert.ok(cut(0) > 2400 && cut(250) < 48, `${kind}: ${cut(0)} and ${cut(250)} samples of silence`);
  }
});
test('naming a tone only listens: not one sample of the voice changes', () => {
  const of = (ctcss) => sound(HOW.fm({ squelch: 4, afc: 2500, ctcss }), sent('fm', 800));
  const heardWith = of(true);
  assert.ok(loudest(heardWith) > 0.05);
  assert.deepEqual(heardWith, of(false));
});

// ---- beside other channels, and what is changed while somebody speaks ---------------------------------
/** A second of a voice that comes and goes, `off` Hz beside the channel at `db` dBFS, over noise of -80 dBFS in 12 kHz. */
function beside(off, dev, db) {
  const iq = new Float32Array(2 * RATE);
  const roll = dice(31);
  const noise = 10 ** ((-80 + 10 * Math.log10(RATE / 12000)) / 20) / Math.SQRT2;
  let phase = 0;
  for (let i = 0; i < RATE; i++) {
    const t = (2 * Math.PI * i) / RATE;
    const sound = 0.33 * (Math.sin(520 * t) + Math.sin(1130 * t) + Math.sin(2370 * t)) * (0.5 + 0.5 * Math.sin(4 * t));
    phase += (2 * Math.PI * (off + dev * sound)) / RATE;
    iq[2 * i] = 10 ** (db / 20) * Math.cos(phase) + noise * roll();
    iq[2 * i + 1] = 10 ** (db / 20) * Math.sin(phase) + noise * roll();
  }
  return iq;
}
test('a neighbour 10 or 12.5 kHz away does not pull the channel to itself', () => {
  for (const [off, dev, db] of [[10000, 2000, -30], [-10000, 2500, -40], [12500, 5000, -30]]) {
    for (const squelch of [4, 0]) {
      const rx = Dsp.receiver(x, HOW.fm({ squelch, hang: 250, afc: 2500 }), RATE, 0);
      assert.equal(heard(rx, beside(off, dev, db)).said.moved, 0, `${off} Hz away, squelch ${squelch}`);
      const { moved } = heard(rx, beside(1200, 2500, -60)).said;
      assert.ok(Math.abs(moved - 1200) < 100, `the next call is followed: ${moved}`);
      rx.free();
    }
  }
});
test('the reach and the tone are changed in a call without a hole in the voice', () => {
  const voice = { squelch: 4, hang: 250, afc: 2000, ctcss: true };
  for (const other of [{ afc: 1500 }, { ctcss: false }]) {
    const rx = Dsp.receiver(x, HOW.fm(voice), RATE, 0);
    heard(rx, speech('fm', 0));
    rx.setVoice({ ...voice, ...other });
    const after = blocks(speech('fm', 0)).slice(0, 10).flatMap((b) => Array.from(rx.process(b)));
    let quiet = 0; let run = 0;
    for (const v of after) { run = Math.abs(v) < 1e-3 ? run + 1 : 0; quiet = Math.max(quiet, run); }
    assert.ok(quiet < 48, `${JSON.stringify(other)}: ${quiet} samples of silence`);
    rx.free();
  }
  // a squelch put in where only the carrier was followed is no longer held open
  const rx = Dsp.receiver(x, HOW.fm({ squelch: 0, hang: 250, afc: 2000 }), RATE, 0);
  rx.setVoice({ squelch: 6, hang: 250, afc: 2000 });
  assert.equal(heard(rx, sent('noise')).said.open, false);
  rx.free();
});
test('a rule that is gone decides no longer', () => {
  const rx = Dsp.receiver(x, HOW.fm({ squelch: 6 }), RATE, 0);
  assert.equal(heard(rx, sent('fm'), (name) => (name === 'squelch' ? { value: false } : null)).said.open, false);
  assert.equal(heard(rx, sent('fm')).said.open, true);
  rx.free();
});

// ---- the Worker, and the page that gives it the interpreter ------------------------------------------
test('a Worker asks a profile\'s rules once the page has sent the interpreter, and decides as usual until then', async () => {
  let program;
  mock.method(globalThis, 'Blob', class { constructor(parts) { program = parts.join(''); } });
  mock.method(URL, 'createObjectURL', () => 'blob:program');
  const kept = globalThis.Worker;
  globalThis.Worker = class {};
  Dsp.air();
  globalThis.Worker = kept;
  const parts = /^'use strict';\((function factory[\s\S]*?\n\})\)\(self\);\((function wholeOf[\s\S]*?\n\})\)\(self\);self\.WaveglassAsker=([\s\S]*?);\((function factory[\s\S]*?)\)\(self\);\((function air[\s\S]*)\)\(self\);$/.exec(program);
  assert.ok(parts, 'the DSP, the numbers, the asker, the rules and the air, in this order');
  const said = [];
  const self = { postMessage: (m) => said.push(m.error || { ...m.quality }) };
  inPlace('src/dsp.js', parts[1])(self);
  inPlace('src/whole.js', parts[2])(self);
  self.WaveglassAsker = inPlace('src/bands.js', parts[3]);
  inPlace('src/rules.js', parts[4])(self);
  inPlace('src/dsp.js', parts[5])(self);
  const how = { ...HOW.fm({ squelch: 6 }), rules: { squelch: 'false' } };
  await self.onmessage({ data: { module: await Dsp.module(), plan: { how, rate: RATE, offset: 0, listen: 1, feed: true } } });
  const eight = Int8Array.from(sent('fm'), (v) => Math.round(v * 128));
  const half = eight.length / 2;
  const feed = async (i8) => { for (let i = 0; i < i8.length; i += 2 * BLOCK) await self.onmessage({ data: { iq: i8.subarray(i, i + 2 * BLOCK) } }); };
  await feed(eight.subarray(0, half));
  assert.equal(said.at(-1).open, true);
  await self.onmessage({ data: { rules: interpreter } });
  await feed(eight.subarray(half));
  assert.deepEqual([said.at(-1).open, said.at(-1).wrong], [false, null]);
  // one that finds no room is said to the page, and the receiver goes on
  self.postMessage = (m) => said.push(m);
  await self.onmessage({ data: { rules: 'no module' } });
  assert.match(said.at(-1).unruled.message, /WebAssembly\.Instance/);
});
test('the interpreter goes to the Worker once, with the first profile that has rules, and is asked for again when it failed', async () => {
  const got = []; const notes = [];
  let poll;
  let plan = { how: { values: {} } };
  const answers = [Promise.reject(new Error('no rhai')), Promise.resolve('the interpreter')];
  answers[0].catch(() => {});
  mock.method(Dsp, 'air', () => ({ postMessage: (m) => got.push(m), terminate() {} }));
  mock.method(globalThis, 'setInterval', (fn) => { poll = fn; });
  const stop = new AbortController();
  const settle = () => new Promise((r) => { setImmediate(r); });
  Dsp.rules = () => answers.shift();
  const done = Dsp.receive(() => plan, () => {}, (n) => notes.push(n))(() => {}, stop.signal);
  await settle();
  const [worker] = Dsp.air.mock.calls.map((c) => c.result);
  const sentRules = () => got.filter((m) => m.rules);
  assert.equal(answers.length, 2, 'a profile without rules needs none');
  const its = { rules: 'the interpreter' };
  answers.push(Promise.resolve('the interpreter'));
  for (const [n, rules, left] of [[1, [], 2], [2, [its], 1], [3, [its], 1], [4, [its, its], 0], [5, [its, its], 0]]) {
    if (n === 4) worker.onmessage({ data: { unruled: { message: 'Out of memory' } } }); // the Worker found no room for it
    plan = { how: { values: {}, rules: { squelch: `${n} > 0` } } };
    poll();
    await settle();
    assert.deepEqual([sentRules(), answers.length], [rules, left], `${n}`);
  }
  assert.deepEqual(notes, ['no rhai', 'Out of memory']);
  stop.abort();
  await done;
  delete Dsp.rules;
});

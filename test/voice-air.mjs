// A voice on the air and an ear that judges it, for test/voice-bands.test.mjs. The voice is six syllables of three
// tones each, of different loudness and with a pause among them, sent by algoglyph's own transmitter as a station
// of that band sends; its noise comes from the same transmitter, seeded. It is received by the program the page
// starts in its Worker (src/dsp.js), handed 8-bit samples as a radio on USB hands them. Nobody was recorded.
//
//   spoken(case)                        { iq, rate }: the station alone, around its own carrier
//   onAir({ rate, offset }, { voice, db })  8-bit samples: the voice `offset` Hz from the centre, `db` over the noise
//   await received(how, { rate, offset }, iq)  { sound, quality }: what the page plays, mono at 48 kHz, and its last readings
//   judged(sound)                       { level, above, worst, pause, late }; refusal(judged) says why it is not the voice, or ''
import { readFileSync } from 'node:fs';
import '../src/floor.js';
import '../src/whole.js';

globalThis.window = globalThis;
await import('../src/dsp.js');
const Dsp = globalThis.WaveglassDsp;
const wasm = await WebAssembly.compile(readFileSync(new URL('../src/wasm/agdsp.wasm', import.meta.url)));
const x = await Dsp.load(wasm);

/** Tones in Hz with their shares, and how loud. Whole periods of each tone fill a syllable, so none begins with a click. */
const say = (loud, ...tones) => ({ loud, tones: tones.map((hz, i) => [hz, [0.5, 0.3, 0.2][i]]) });
export const WORDS = [say(1, 400, 1150, 2450), say(0.6, 550, 850, 2250), say(0), say(0.8, 350, 1950, 2300), say(0.5, 650, 1050, 2150), say(1, 450, 750, 1550)];
export const SYLLABLE = 0.12;
/** The carrier alone first: the squelch opens and the channel moves to the carrier, as when somebody presses the key. */
export const LEAD = 0.45;
const SECONDS = LEAD + WORDS.length * SYLLABLE + 0.08; // 25 blocks, with room for a receiver that is late
const LEVEL = -30; // dBFS, the carrier's
const [WFM, NFM, AM] = ['wfm', 'nfm', 'am'];

/** `n` samples of one transmitter. */
function sent(n, mode, rate, offset, level, tone, deviation, more = () => {}) {
  const tx = Dsp.transmitter(x, mode, rate, offset, level, tone, deviation);
  more(tx);
  const iq = tx.make(n);
  tx.free();
  return iq;
}
/** The carrier with every syllable put on it: `tone(hz, share)` is one tone's samples, `join(iq, at, tone's)` puts it on. */
function modulated(iq, rate, tone, join) {
  const n = Math.round(SYLLABLE * rate);
  WORDS.forEach(({ loud, tones }, nth) => {
    const from = 2 * Math.round((LEAD + nth * SYLLABLE) * rate);
    if (loud) join(iq.subarray(from, from + 2 * n), tones.map(([hz, share]) => tone(n, hz, share * loud)));
  });
  return iq;
}
/** Tones in frequency: their phases add up, so the samples multiply. */
const turned = (iq, tones) => { for (const t of tones) for (let i = 0; i < iq.length; i += 2) { const [a, b] = [iq[i], iq[i + 1]]; iq[i] = a * t[i] - b * t[i + 1]; iq[i + 1] = a * t[i + 1] + b * t[i]; } };
/** Tones in loudness: each one's envelope over 1 adds up. */
const swelled = (iq, tones) => { for (let i = 0; i < iq.length; i += 2) { const by = tones.reduce((sum, t) => sum + t[i] - 1, 1); iq[i] *= by; iq[i + 1] *= by; } };
const added = (iq, tones) => { for (const t of tones) for (let i = 0; i < iq.length; i++) iq[i] += t[i]; };

const frequency = (mode, deviation, more) => (n, rate) => modulated(sent(n, mode, rate, 0, LEVEL, 0, 0, more), rate, (k, hz, share) => sent(k, mode, rate, 0, 0, hz, deviation * share), turned);
const sideband = (side) => (n, rate) => modulated(new Float32Array(2 * n), rate, (k, hz, share) => sent(k, NFM, rate, side * hz, LEVEL + 20 * Math.log10(share), 0, 0), added);
/** A key pressed and nothing said. */
export const carrier = () => (n, rate) => sent(n, NFM, rate, 0, LEVEL, 0, 0);
/** How a station is sent that each receiver is for. A receiver that is not here has no case, and the suite says so. */
export const SENDS = {
  // speech reaches 5 kHz where channels are 25 kHz apart, and a fifth of the distance where they are nearer
  'waveglass.block.receiver.fm-voice': ({ spacing, sent: its }) => frequency(NFM, Math.min(its.how.values.deviation, spacing / 5)),
  // a fifth of what the station occupies, and the pilot of a station in stereo
  'waveglass.block.receiver.fm-broadcast': ({ sent: its }) => frequency(WFM, its.occupied / 5, (tx) => tx.setStereo(0)),
  'waveglass.block.receiver.am-voice': () => (n, rate) => modulated(sent(n, AM, rate, 0, LEVEL, 0, 0), rate, (k, hz, share) => sent(k, AM, rate, 0, 0, hz, 0.8 * share), swelled),
  'waveglass.block.algoglyph.usb': () => sideband(1),
  'waveglass.block.algoglyph.lsb': () => sideband(-1),
};

const stations = new Map();
/** The station of a case, at the lowest rate that its signal is narrow in; onAir brings it to the radio's own. */
export function spoken(one, send = SENDS[one.sent?.how.block]) {
  if (!send) throw new Error(`${one.id}: nobody here can send for ${one.sent ? one.sent.how.block : 'it: neither the frequency plan nor the knowledge base has a voice at its dial'}`);
  const least = Math.max(400_000, 5 * one.sent.occupied);
  let every = Math.floor(one.rate / least);
  while (one.rate % every) every -= 1;
  const rate = one.rate / every;
  const key = JSON.stringify([send === carrier, one.sent, one.spacing, rate]);
  if (!stations.has(key)) stations.set(key, send(one)(Math.ceil(SECONDS * rate) + 2, rate));
  return { iq: stations.get(key), every };
}

const NOISE = -20; // dBFS, as it is made; onAir takes as much of it as a case needs
/** Even noise is the same at any rate: over a second at a dongle's, and gone through again where a radio is faster. */
const HISS = sent(3_000_000, NFM, 2_400_000, 0, -300, 0, 0, (tx) => tx.setNoise(NOISE, 20261229));
/** A good signal: its carrier stands `db` over the noise of the width it occupies. Without a voice, that noise alone. */
export function onAir({ rate, offset, occupied }, { voice = null, db = 20, quiet = false } = {}) {
  const share = quiet ? 0 : 128 * 10 ** ((LEVEL - db + 10 * Math.log10(rate / occupied) - NOISE) / 20);
  const out = new Int8Array(2 * Math.round(SECONDS * rate));
  if (!voice) { for (let i = 0; i < out.length; i++) out[i] = Math.round(share * HISS[i % HISS.length]); return out; }
  const { iq, every } = voice;
  const [c, s] = [Math.cos((2 * Math.PI * offset) / rate), Math.sin((2 * Math.PI * offset) / rate)];
  for (let i = 0, k = 0, step = 0, a = 128, b = 0; i < out.length; i += 2) {
    const part = step / every;
    const p = iq[k] + (iq[k + 2] - iq[k]) * part;
    const q = iq[k + 1] + (iq[k + 3] - iq[k + 1]) * part;
    out[i] = Math.round(p * a - q * b + share * HISS[i % HISS.length]);
    out[i + 1] = Math.round(p * b + q * a + share * HISS[(i + 1) % HISS.length]);
    const turned = a * c - b * s;
    b = a * s + b * c;
    a = turned;
    step += 1;
    if (step === every) { step = 0; k += 2; }
  }
  return out;
}

/** The program of the page's Worker, as src/dsp.js hands it to one. */
const program = (() => {
  const kept = [globalThis.Blob, URL.createObjectURL, globalThis.Worker];
  let text;
  globalThis.Blob = class { constructor(parts) { text = parts.join(''); } };
  URL.createObjectURL = () => '';
  globalThis.Worker = class {};
  Dsp.air();
  [globalThis.Blob, URL.createObjectURL, globalThis.Worker] = kept;
  return new Function('self', text);
})();
export async function received(how, { rate, offset }, iq) {
  const said = [];
  const self = { postMessage: (m) => said.push(m) };
  program(self);
  await self.onmessage({ data: { module: wasm, plan: { feed: true, rate, offset, listen: 1, how } } });
  const block = rate / 20; // 50 ms, a whole number of blocks of the receiver
  for (let i = 0; i + 2 * block <= iq.length; i += 2 * block) await self.onmessage({ data: { iq: iq.subarray(i, i + 2 * block), at: 0 } });
  const sound = Float32Array.from(said.flatMap(({ frames }) => Array.from({ length: frames.length / 2 }, (_, i) => (frames[2 * i] + frames[2 * i + 1]) / 2)));
  return { sound, quality: said.at(-1).quality };
}

const RATE = 48_000;
const HEARD = 0.06; // of the middle of each syllable
const LATE = [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06]; // a receiver with a squelch hands its sound on about 40 ms late
const dB = (p) => 10 * Math.log10(Math.max(p, 1e-12));
/** The power of one tone in a stretch of sound that holds whole periods of it. */
function power(sound, hz) {
  let [re, im] = [0, 0];
  for (let i = 0; i < sound.length; i++) { re += sound[i] * Math.cos((2 * Math.PI * hz * i) / RATE); im += sound[i] * Math.sin((2 * Math.PI * hz * i) / RATE); }
  return (2 * (re * re + im * im)) / sound.length ** 2;
}
/** In dB: how loud the syllables are, how far their own tones stand above all else that is heard while they are
 *  spoken, in all and in the worst of them, and how far the pause lies under them. */
function read(sound, late) {
  const all = WORDS.map(({ loud, tones }, nth) => {
    const from = Math.round((LEAD + late + nth * SYLLABLE + (SYLLABLE - HEARD) / 2) * RATE);
    const part = sound.subarray(from, from + HEARD * RATE);
    const whole = part.reduce((sum, v) => sum + v * v, 0) / part.length;
    return { loud, whole, own: tones.reduce((sum, [hz]) => sum + power(part, hz), 0) };
  });
  const loud = all.filter((s) => s.loud);
  const sum = (key, of = loud) => of.reduce((total, s) => total + s[key], 0) / of.length;
  const over = (own, whole) => dB(own) - dB(whole - own);
  return { late, level: dB(sum('whole')), above: over(sum('own'), sum('whole')), worst: Math.min(...loud.map((s) => over(s.own, s.whole))), pause: dB(sum('whole')) - dB(sum('whole', all.filter((s) => !s.loud))) };
}
/** By the delay at which it is most like what was said. */
export const judged = (sound) => LATE.map((late) => read(sound, late)).reduce((a, b) => (b.above > a.above ? b : a));
export function refusal({ level, above, worst, pause }) {
  if (level < -50) return `silence: ${level.toFixed(1)} dBFS`;
  if (above < 10) return `another sound: what was said stands ${above.toFixed(1)} dB above the rest`;
  if (worst < 5) return `a syllable is missing: ${worst.toFixed(1)} dB above the rest`;
  return pause < 10 ? `no pause: ${pause.toFixed(1)} dB under the voice` : '';
}

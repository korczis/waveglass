// The receivers on a real RTL-SDR, over the program's HTTP API and without a browser: broadcast FM, narrow FM with its
// squelch, the air band, CB, the sidebands, devices at 433 MHz, aircraft, a digital carrier as points, fifty retunes.
//
//   WAVEGLASS_REAL_RADIO=yes node test/real-radio.mjs --url http://127.0.0.1:8073 [--steps fm,retune] [--minutes 3] [--gain 40] [--out test/.out]
//   node test/real-radio.mjs --sim --url http://127.0.0.1:18074    the same against `waveglass bridge --device driver=sim`
//
// Broadcasting comes first: it also tells how far the radio's clock is off, and the narrow channels are met by that.
// Every step ends in one of three words: `heard`, `nothing on the air`, `wrong`. Silence never passes: a step counts
// only when a signal went through it, and a band where nobody sent is said to be empty.
// Exit 0: everything was heard. 1: something is wrong. 2: nothing is wrong, and some steps had nothing on the air.
// 3: the radio was not used, or was let go of: it is no RTL-SDR, its antenna has a voltage or does not say so, somebody
//    uses it.
// A step of voices listens for --minutes in all and goes round its bands: a call of a few seconds can still be missed,
// so what is empty is said with how long was listened, and how many signals were not understood.
// Known and left so: a carrier that comes and ends is sometimes "a signal, not known to be a voice" (46 of 192 on made
// air, 11 of 192 that only end; never a voice), two whistles that beat can pass for a voice, and what stands within
// 0.39 MHz of a strong carrier is lost, which is said. Weak or short calls on the air band are missed more often than
// not (heard on made air: 3 of 8 at 15 dB, 2 of 8 that last 1.5 s), so "nothing on the air" is not "nobody spoke".
// Of broadcasting it is told that sound arrives which is no single tone, does not repeat and is not cut off; how it is
// distorted otherwise (one channel gone, parts missing, a wrong de-emphasis) is not judged.
//
// A whole run takes up to 6 times --minutes and about 3 to 5 minutes more: 21 to 23 minutes as it is where nobody
// speaks, and less where voices are heard. --steps air,cb looks at some of it only.
//
// It is somebody's radio. It is refused while anybody reads it, and let go of when somebody comes. Its tuning is put
// back at the end, also after a failure or Ctrl-C, and asked for minutes when the program is away. What each step found
// is written as it ends. From before the first
// tuning it stands in <out>/real-radio.tuning.json; after a kill, or when the radio did not take it back:
//   WAVEGLASS_REAL_RADIO=yes node test/real-radio.mjs --restore test/.out/real-radio.tuning.json
// No other run begins on that radio before, wherever it writes (a line in ~/.local/state/waveglass/real-radio tells of
// the file). Where somebody else tuned, or not all came back, the file stays as real-radio.tuning.kept-1.json.
// Every tuning names the one before it (`expect`) and the radio it is for, so whoever tunes meanwhile keeps what they
// tuned, and no other radio behind the same address is tuned.
// The program keeps the last seconds of the channel in memory (GET /api/recording). So that no speech stays there, the
// run ends by listening where nobody speaks until nothing else is in it; Ctrl-C then leaves that out. What its owner
// listened to last before the run goes too: whoever wants to keep that saves it first (/api/recording).
// What is heard is judged in memory and never written. The results name no frequency, station, sensor or aircraft:
// which ones are strong says where the radio stands.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { meant } = createRequire(import.meta.url)('./no-radio.cjs');

export const [HEARD, NOTHING, WRONG] = ['heard', 'nothing on the air', 'wrong'];
const MHZ = 1e6;
const IQ_RATE = 400_000;
/** A radio's own clock is heard on its multiples: a carrier there is no station. */
const CLOCK_HZ = 28_800_000;
/** The share of a band to either side of its centre that is looked at: the filter's edge is left out. */
const USED = 0.36;
/** The dial stands so far beside the centre, where a radio may have a carrier of its own. */
const BESIDE = 300_000;

/** An error in this suite's own words. Only these are printed: what a program, a frame or a library says may hold a
 *  station's name, a serial number or an address. */
export class Told extends Error {}
export const words = (why) => {
  if (why instanceof Told) return why.message;
  if (why?.name === 'TimeoutError') return 'no answer in time';
  if (why instanceof SyntaxError) return 'an answer that cannot be read';
  if (why?.syscall) return `a file cannot be read or written (${why.code})`;
  if (why instanceof TypeError && (why.cause || why.message === 'terminated')) return 'the connection broke';
  return `an error of the suite itself (${why?.name}, ${/real-radio\.mjs:\d+/.exec(why?.stack)?.[0] ?? 'its place is not known'})`;
};
/** The radio may not be used, or no longer: nothing is wrong with it. */
export class Refused extends Told {}
/** Somebody else tuned: the radio is theirs, and nothing is put back over it. */
export class Taken extends Refused {}
/** The radio's program did not answer for as long as was waited. */
export class Away extends Told {}

const TAKEN = 'somebody else tuned the radio: it is left to them';
const CORRECTED = 'somebody else set the correction of the crystal, or another device was found in its place: it is left as it is';

const mean = (all) => {
  let sum = 0;
  for (let i = 0; i < all.length; i++) sum += all[i];
  return sum / all.length;
};
const quantile = (all, q) => [...all].sort((a, b) => a - b)[Math.floor((all.length - 1) * q)];
const median = (all) => quantile(all, 0.5);
const dB = (power) => 10 * Math.log10(Math.max(power, 1e-20));
const power = (db) => 10 ** (db / 10);
const round = (x, digits = 1) => Number(x.toFixed(digits));
const after = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shareOf = (all, is) => (all.length ? all.filter(is).length / all.length : 0);

// ---- what is heard, judged in memory

/** The cosine and sine of each of `n` steps of a turn, made once: a judgement asks for the same ones thousands of times. */
const TURNS = new Map();
function turns(n) {
  if (!TURNS.has(n)) TURNS.set(n, [Math.cos, Math.sin].map((f) => Float64Array.from({ length: n }, (_, i) => f((2 * Math.PI * i) / n))));
  return TURNS.get(n);
}
/** The power of each frequency of a block of 2^n samples, up to half their rate. No array is made in its loops: they are
 *  most of what a judgement computes. */
export function spectrum(block) {
  const n = block.length;
  const [cos, sin] = turns(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = block[i] * (0.5 - 0.5 * cos[i]);
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    for (let k = 0; k < half; k++) {
      const c = cos[(k * n) / size];
      const s = -sin[(k * n) / size];
      for (let a = k; a < n; a += size) {
        const b = a + half;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
  const powers = new Float64Array(n / 2);
  for (let k = 0; k < powers.length; k++) powers[k] = re[k] ** 2 + im[k] ** 2;
  return powers;
}

const BLOCK = 4096;
const BANDS = Array.from({ length: 13 }, (_, i) => 200 * 10 ** (i / 10)); // 200 to 3170 Hz, ten to the decade

/** The share of a sound that is in one line, wherever that stands: of a test tone and of a hum all of it. */
function single(sum) {
  const [all, wide] = [sum.slice(1).reduce((a, b) => a + b, 0), Math.round((60 * BLOCK) / 48_000)];
  const at = sum.indexOf(Math.max(...sum.slice(1)));
  return all ? sum.slice(Math.max(1, at - wide), at + wide + 1).reduce((a, b) => a + b, 0) / all : 0;
}
/** Whether a piece of 10 ms or more of `pcm` comes in it once more, or stands in one of `others`, number by number:
 *  what a receiver makes of a station has the noise of its input in it, and never does. Silence is left out. */
export function repeats(pcm, others = []) {
  const [step, need] = [16, 480]; // in pairs: every 16th is a place to begin from
  const key = (x, n) => (x[2 * n] === x[2 * n + 2] && x[2 * n] === x[2 * n + 4] ? null : ((x[2 * n] + 32768) * 65536 + x[2 * n + 2] + 32768) * 65536 + x[2 * n + 4] + 32768);
  const known = new Map();
  const learns = (x, n) => { const k = key(x, n); if (k !== null) known.set(k, [x, n]); };
  for (const x of others) for (let n = 0; 2 * n + 5 < x.length; n += step) learns(x, n);
  for (let n = 0; 2 * n + 5 < pcm.length; n++) {
    const [x, from] = known.get(key(pcm, n)) ?? [];
    if (x) {
      let [same, moves] = [0, 0];
      while (same < need && 2 * (from + same) + 1 < x.length && pcm[2 * (n + same)] === x[2 * (from + same)] && pcm[2 * (n + same) + 1] === x[2 * (from + same) + 1]) { moves += pcm[2 * (n + same)] !== pcm[2 * (n + same) + 2]; same++; }
      if (same === need && moves > need / 2) return true;
    }
    if (n % step === 0) learns(pcm, n);
  }
  return false;
}
/** The share of the numbers that stand at the end of their range: the sound was cut off there. */
export const full = (pcm) => pcm.reduce((n, x) => n + (x >= 32767 || x <= -32767), 0) / (pcm.length || 1);
/** What sound (left and right, 16 bit, 48 kHz) is like: its level, how it comes and goes, its shape and its strongest tone. */
export function likeness(pcm) {
  const mono = new Float64Array(pcm.length >> 1);
  for (let i = 0; i < mono.length; i++) mono[i] = (pcm[2 * i] + pcm[2 * i + 1]) / 65536;
  // left against right: what stereo there is in the sound itself
  let [apartness, both] = [0, 0];
  for (let i = 0; i + 1 < pcm.length; i += 2) { apartness += (pcm[i] - pcm[i + 1]) ** 2; both += (pcm[i] + pcm[i + 1]) ** 2; }
  const levels = [];
  for (let i = 0; i + 960 <= mono.length; i += 960) levels.push(Math.max(dB(mean(mono.subarray(i, i + 960).map((x) => x * x))), -90));
  const sum = new Array(BLOCK / 2).fill(0);
  for (let i = 0; i + BLOCK <= mono.length; i += BLOCK) spectrum(mono.subarray(i, i + BLOCK)).forEach((p, k) => { sum[k] += p; });
  // a squelch that opens and shuts makes hiss come and go: how it varies is asked of what stands between two silences
  const open = levels.filter((l, i) => Math.min(l, levels[i - 1] ?? 0, levels[i + 1] ?? 0) > -70);
  if (!levels.length) return { level: -90, audible: 0, swing: 0, shape: BANDS.slice(1).map(() => 0), tone: 0, share: 0, line: 0, low: 0, side: -90 };
  const bin = 48_000 / BLOCK;
  const within = (from, to) => sum.slice(Math.ceil(from / bin), Math.ceil(to / bin));
  const bands = BANDS.slice(1).map((to, i) => dB(mean(within(BANDS[i], to))));
  const top = Math.max(...bands);
  const kept = bands.map((b) => Math.max(b - top, -40));
  const tone = sum.indexOf(Math.max(...sum.slice(Math.ceil(100 / bin)))) * bin;
  const all = within(60, 24_000).reduce((a, b) => a + b, 0);
  return {
    level: dB(mean(levels.map(power))), audible: shareOf(levels, (l) => l > -70), swing: open.length ? Math.sqrt(mean(open.map((l) => (l - mean(open)) ** 2))) : 0,
    low: all ? within(60, 3400).reduce((a, b) => a + b, 0) / all : 0, side: dB(apartness / (both || 1)),
    shape: kept.map((b) => b - mean(kept)), tone, share: all ? within(tone - 60, tone + 60).reduce((a, b) => a + b, 0) / all : 0,
    line: single(sum),
  };
}
/** The sound without its silences and without what a squelch lets through as it opens and shuts: a carrier that ends has
 *  a burst of hiss behind it, and is no sound for that. Nothing, where less than 0.3 s are left: that proves nothing. */
export function within(pcm) {
  const [size, first, last] = [1920, 5, 20]; // 20 ms; a tenth of a second after it opened, and 0.4 s before it shut
  const loud = Array.from({ length: Math.floor(pcm.length / size) }, (_, i) => pcm.subarray(i * size, (i + 1) * size).some((x) => Math.abs(x) > 1));
  const parts = [];
  for (let from = 0; from < loud.length;) {
    let to = from;
    while (to < loud.length && loud[to] === loud[from]) to++;
    if (loud[from]) parts.push([from ? from + first : 0, to < loud.length ? to - last : to]);
    from = to;
  }
  const good = parts.filter(([a, b]) => b > a);
  const all = good.reduce((n, [a, b]) => n + b - a, 0);
  if (all === loud.length) return pcm;
  if (all < 15) return new Int16Array(0);
  const kept = new Int16Array(all * size);
  let at = 0;
  for (const [a, b] of good) { kept.set(pcm.subarray(a * size, b * size), at); at += (b - a) * size; }
  return kept;
}
/** How often a sound goes from loud to quiet and back. A line that ends does so once; speech and Morse go on. */
export function changes(pcm) {
  const levels = Array.from({ length: Math.floor(pcm.length / 1920) }, (_, i) => dB(mean(Float64Array.from(pcm.subarray(i * 1920, (i + 1) * 1920)).map((x) => (x / 32768) ** 2))));
  if (!levels.length) return 0;
  const [low, high] = [quantile(levels, 0.1), quantile(levels, 0.9)];
  let [is, n] = [null, 0];
  for (const l of levels) {
    const now = l > high - (high - low) / 4 ? true : l < low + (high - low) / 4 ? false : is;
    if (is !== null && now !== is) n++;
    is = now;
  }
  return n;
}
/** How far two sounds lie apart in shape, dB. */
const apart = (a, b) => Math.sqrt(mean(a.shape.map((x, i) => (x - b.shape[i]) ** 2)));
/** Whether something is said, played or sent, and not the noise of an empty channel. */
export const isSound = (s, noise) => s.level > -60 && (apart(s, noise) >= 5 || s.swing >= noise.swing + 3 || s.low >= noise.low + 0.25);
/** The hiss of a bare FM carrier: it rises by 6 dB an octave and does not come and go. */
const RISE = BANDS.slice(1).map((hz) => 20 * Math.log10(hz)).map((x, _, all) => x - mean(all));
export const bare = (s, noise) => s.swing < noise.swing + 3 && apart(s, { shape: RISE }) < 4;

/** The share of a piece of sound (8 kHz) that two tones of a telephone's keys hold, one of each group. */
const KEYS = [[697, 770, 852, 941], [1209, 1336, 1477, 1633]].map((group) => group.map((hz) =>
  [Math.cos, Math.sin].map((f) => Float64Array.from({ length: 480 }, (_, i) => f((2 * Math.PI * hz * i) / 8000)))));
function keys(x) {
  const all = x.reduce((sum, v) => sum + v * v, 0) + 1e-20;
  const holds = ([cos, sin]) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < x.length; i++) { re += x[i] * cos[i]; im += x[i] * sin[i]; }
    return (2 * (re * re + im * im)) / x.length / all;
  };
  return KEYS.reduce((sum, group) => sum + Math.max(...group.map(holds)), 0);
}

/** The one clean tone over 900 Hz that a piece of sound (8 kHz) is, or null: seven tenths of it are in one line. */
function lone(x) {
  const least = 0.7 * x.length * x.reduce((sum, v) => sum + v * v, 0) / 2;
  if (!least) return null;
  // four frequencies in one pass: each number waits for the one before it, and the four do not wait for each other
  for (let hz = 900; hz < 3000; hz += 32) {
    const [ta, tb, tc, td] = [0, 8, 16, 24].map((more) => 2 * Math.cos((2 * Math.PI * (hz + more)) / 8000));
    let a = 0, a1 = 0, b = 0, b1 = 0, c = 0, c1 = 0, d = 0, d1 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      const an = v + ta * a - a1;
      const bn = v + tb * b - b1;
      const cn = v + tc * c - c1;
      const dn = v + td * d - d1;
      a1 = a;
      b1 = b;
      c1 = c;
      d1 = d;
      a = an;
      b = bn;
      c = cn;
      d = dn;
    }
    const at = [[a, a1, ta], [b, b1, tb], [c, c1, tc], [d, d1, td]].findIndex(([now, last, turn]) => now * now + last * last - turn * now * last > least);
    if (at >= 0 && hz + 8 * at < 3000) return hz + 8 * at;
  }
  return null;
}

/** What tells a voice from hiss, a tone, Morse and data (left and right, 16 bit, 48 kHz). `rhythm`: the share of its rise
 *  and fall at the pace of syllables, 1.5 to 8 a second; `depth`: how deep that is; `voiced`: the share of its loud parts
 *  with a pitch of 70 to 350 Hz; `moves`: how far that pitch goes, semitones; `glides`: the share of it outside its two
 *  most common notes; `keyed`: the share of its loud parts that are a telephone's keys; `toned`: of those that are one
 *  clean tone over 900 Hz, which speech has none of; `called`: they are of three pitches or more, as the tones of a
 *  selective call are, and not of one, as a whistle under a voice is. What is said beside such tones is judged without
 *  them. Singing has all of a voice too. */
export function voice(pcm) {
  const low = Float64Array.from({ length: Math.floor(pcm.length / 12) }, (_, i) => mean(pcm.subarray(12 * i, 12 * i + 12)) / 32768); // 8 kHz
  const { tones, ...said } = judged(low, 100);
  if (!said.called) return said;
  // from the first of the tones to the last: two of them in one piece are no clean one
  const out = new Set();
  tones.forEach((at, i) => { for (let k = at - 1; k < (tones[i + 1] - at < 10 ? tones[i + 1] : at + 4); k++) out.add(k); });
  const rest = low.filter((_, i) => !out.has(Math.floor(i / 160)));
  return { ...said, is: judged(rest, 70).is };
}
/** The same of sound at 8 kHz that is `shortest` pieces of 20 ms long or more; `tones`: the pieces that are one. */
function judged(low, shortest) {
  const loud = Array.from({ length: Math.floor(low.length / 160) }, (_, i) => Math.sqrt(mean(low.subarray(160 * i, 160 * i + 160).map((x) => x * x))));
  if (loud.length < shortest) return { tones: [], rhythm: 0, depth: 0, voiced: 0, moves: 0, glides: 0, keyed: 0, toned: 0, called: false, is: false };
  const [usual, seconds] = [mean(loud), loud.length / 50];
  let [all, syllables] = [0, 0];
  for (let k = Math.ceil(0.5 * seconds); k <= 20 * seconds; k++) {
    const turn = (g) => loud.reduce((sum, x, i) => sum + (x - usual) * g((2 * Math.PI * k * i) / loud.length), 0);
    const p = turn(Math.cos) ** 2 + turn(Math.sin) ** 2;
    all += p;
    if (k >= 1.5 * seconds && k <= 8 * seconds) syllables += p;
  }
  const [least, pitches] = [Math.max(0.3 * quantile(loud, 0.9), 1e-3), []];
  let [parts, keyed] = [0, 0];
  const [clean, tones] = [[], []];
  for (let at = 0; at + 480 <= low.length; at += 160) {
    if (loud[at / 160] < least) continue;
    parts++;
    const x = low.subarray(at, at + 480);
    const middle = mean(x);
    const level = x.map((v) => v - middle);
    if (keys(x) > 0.6) keyed++;
    const tone = lone(x);
    if (tone) { clean.push(tone); tones.push(at / 160); }
    // how much it is like itself, so many samples later
    const like = Array.from({ length: 115 }, (_, lag) => {
      let ab = 0;
      let aa = 0;
      let bb = 1e-20;
      for (let i = 0; i < 366; i++) {
        const a = level[i];
        const b = level[i + lag];
        ab += a * b;
        aa += a * a;
        bb += b * b;
      }
      return ab / Math.sqrt(aa * bb + 1e-20);
    });
    const fall = like.findIndex((v) => v < 0.2);
    if (fall < 0) continue;
    const best = Math.max(...like.slice(Math.max(23, fall)));
    // a higher tone is like itself sooner than any voice
    if (best > 0.5 && best > Math.max(-1, ...like.slice(fall, 21))) pitches.push(8000 / (23 + like.slice(23).findIndex((v) => v > best * 0.9)));
  }
  const notes = {};
  for (const p of pitches) { const n = Math.round(24 * Math.log2(p)); notes[n] = (notes[n] ?? 0) + 1; }
  const [first = 0, second = 0] = Object.values(notes).sort((a, b) => b - a);
  const said = { rhythm: all ? syllables / all : 0, depth: usual ? Math.sqrt(mean(loud.map((x) => (x - usual) ** 2))) / usual : 0, voiced: parts ? pitches.length / parts : 0,
    moves: pitches.length ? 12 * Math.log2(quantile(pitches, 0.8) / quantile(pitches, 0.2)) : 0, glides: pitches.length ? 1 - (first + second) / pitches.length : 0, keyed: parts ? keyed / parts : 0, toned: parts ? clean.length / parts : 0 };
  const pitch = clean.sort((a, b) => a - b).filter((hz, i) => !i || hz - clean[i - 1] > 40).length;
  const called = said.toned > 0.2 && pitch > 2;
  return { ...said, tones, called, is: !called && said.rhythm > 0.35 && said.depth > 0.35 && said.voiced > 0.2 && said.moves > 0.7 && said.glides > 0.3 && said.keyed < 0.12 };
}

/** How far a carrier turned from each sample of its IQ to the next: worked out once for one IQ, of which its place and what
 *  is sent beside its sound are both asked. */
const TURNED = new WeakMap();
function turned(iq) {
  if (!TURNED.has(iq)) {
    const all = new Float64Array(Math.max(0, iq.length / 2 - 1));
    for (let n = 0; n < all.length; n++) {
      const i = 2 * n + 2;
      all[n] = Math.atan2(iq[i + 1] * iq[i - 2] - iq[i] * iq[i - 1], iq[i] * iq[i - 2] + iq[i + 1] * iq[i - 1]);
    }
    TURNED.set(iq, all);
  }
  return TURNED.get(iq);
}

/** What a station sends beside its sound, by what its carrier says and not by the receiver: how far the pilot tone of
 *  stereo, 19 kHz, and the data at 57 kHz (RDS) stand over what is beside them, dB. */
export function beside(iq) {
  const all = turned(iq);
  const sum = new Float64Array(BLOCK / 2);
  for (let i = 0; i + BLOCK <= all.length; i += BLOCK) spectrum(all.subarray(i, i + BLOCK)).forEach((p, k) => { sum[k] += p; });
  const near = (from, to) => sum.slice(Math.round((from * BLOCK) / IQ_RATE), Math.round((to * BLOCK) / IQ_RATE) + 1);
  return { pilot: dB(Math.max(...near(18_900, 19_100))) - dB(mean([...near(17_000, 18_400), ...near(19_600, 21_000)])),
    rds: dB(mean([...near(55_300, 56_700), ...near(57_300, 58_700)])) - dB(median([...near(60_500, 64_500)])) };
}
export const pilot = (iq) => beside(iq).pilot;

/** How far the carrier of a channel lies from its middle, Hz: the turns it made, over the time. What modulates it takes it as far to one side as to the other. */
export function offset(iq) {
  const all = turned(iq);
  return all.length ? (mean(all) / (2 * Math.PI)) * IQ_RATE : 0;
}

// ---- the radio

/** Whether `now` holds what was `sent`: a gain is rounded to one the device has, which may lie 2 dB beside. */
const holds = (now, sent) => (sent !== null && typeof sent === 'object' ? Object.entries(sent).every(([k, v]) => holds(now?.[k], v))
  : typeof sent === 'number' ? Math.abs(now - sent) <= 2.5 : now === sent);
/** The name of a driver, if it can be one. */
const named = (id) => (/^[a-z0-9_-]{1,20}$/.test(id ?? '') ? id : 'unnamed');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** How long the program may still count a stream that ended, ms: it finds out when it writes, on a silent channel every
 *  5 s, and the first write may still succeed. */
const LINGERS = 12_000;

/** One radio over its HTTP API, tuned by one who knows which radio and which tuning is its own. */
export class Radio {
  constructor(url, { driver = 'rtlsdr', token = '', signal, wait = 15_000, settle = 500, away = 60_000, looks = 1000, lingers = LINGERS, gain, keep = () => {} } = {}) {
    // `speech`: a channel was listened to, and the program may still have it. `sent`: the tunings without an answer.
    // `wishes`: what the owner had chosen, also of receivers other than the one in force.
    // `knows`: a frame came, so the program has learnt the correction that is kept for its crystal.
    // `ppm`: how far its own clock is off, once broadcasting has told. Every frequency here is the one on the air.
    Object.assign(this, { url, driver, token, wait, settle, away, looks, lingers, gain, keep, ppm: 0, configuration: null, shown: null, why: TAKEN, knows: false, sent: [],
      freed: false, strong: [], quiet: new Map(), wishes: {}, touched: false, speech: false, watching: false, seen: [], waiting: null, over: null, open: [], halted: new AbortController() });
    this.named = new URL(url).searchParams.get('bridge') ?? '';
    this.id = this.named;
    signal?.addEventListener('abort', () => { if (!this.freed) this.halt(signal.reason); }, { once: true });
    if (signal?.aborted) this.halt(signal.reason);
  }

  /** Ends whatever is asked or waited for, with `why`. */
  halt(why) {
    this.halted.abort(why);
    this.waiting?.();
  }
  /** From now on nothing said before stops it: the tuning is put back. */
  free() {
    this.freed = true;
    this.halted = new AbortController();
    this.guarded = false;
  }

  /** An address of this very radio: a server of several answers for the one that is named, or not at all. */
  at(path) {
    const to = new URL(this.url);
    to.pathname = to.pathname.replace(/\/$/, '') + path;
    if (this.id) to.searchParams.set('bridge', this.id);
    return to;
  }
  signals(ms = this.wait) {
    return AbortSignal.any([AbortSignal.timeout(ms), this.halted.signal]);
  }
  async ask(path, body) {
    const headers = { ...(body && { 'content-type': 'application/json' }), ...(body && this.token && { authorization: `Bearer ${this.token}` }) };
    const res = await fetch(this.at(path), { signal: this.signals(), headers, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    return { code: res.status, said: await res.json() };
  }
  async get(path) {
    const { code, said } = await this.ask(path);
    if (code !== 200) throw new Told(`${path} answers ${code}`);
    return said;
  }

  /** Which radio answers here. Once it is known, no other one is asked anything: not the default of a server whose
   *  radios changed, and not another device under the same name. */
  async meet() {
    const { said } = await this.ask('/api/bridges');
    const known = this.who !== undefined;
    let one = said.bridges?.find((b) => b.chosen);
    if (!one && known && !this.named) one = said.bridges?.find((b) => b.default); // a program that began again may have another id
    const no = (why) => new (known ? Told : Refused)(why);
    if (!one?.id) throw no(known ? 'the radio is not there' : 'this program does not say which radio it is: it is older than this suite');
    if (one.driver !== this.driver) throw no(`the radio is ${named(one.driver)}, and this suite is for ${this.driver}`);
    const who = [one.driver, one.device, one.name];
    if (known && !same(who, this.who)) throw no('another radio answers in its place');
    Object.assign(this, { who, id: one.id });
  }

  /** Whose the tuning in force is: `ours`, or `landed` (ours too: no answer came to one that was `sent`), or `fresh`
   *  (the program began again and nobody has tuned it since), or `theirs`. As it first opens the device the program
   *  learns the correction kept for its crystal, and counts one tuning for it where that is not 0: nobody made that one.
   *  So number 1 is nobody's where it has the correction we knew and all else is as the program starts. It is learnt
   *  before the first frame, so once one came, whoever names a correction is a person. In doubt it is theirs. */
  async whose() {
    for (;;) {
      const { configuration: at, wishes } = await this.get('/api/plan');
      const now = await this.get('/api/params');
      if ((await this.get('/api/plan')).configuration !== at) continue;
      if (at === this.configuration && same(now, this.shown)) return 'ours';
      const learnt = !this.knows && Boolean(now.ppm) && !this.shown.ppm;
      // one that was given up may land after the next one was sent, so each without an answer counts
      const landed = at === this.configuration + 1 + Number(learnt) && this.sent.some((one) => holds(now, one));
      const alone = at === this.configuration + 1 && now.ppm !== this.shown.ppm && same({ ...now, ppm: 0 }, { ...this.shown, ppm: 0 }); // the correction came, and nothing else
      const stands = learnt && alone;
      const fresh = at === 0 || (at === 1 && Boolean(now.ppm) && now.ppm === this.shown.ppm && same(wishes, {}) && await this.starts(now));
      this.why = alone ? CORRECTED : TAKEN;
      if (!landed && !stands && !fresh) return 'theirs';
      Object.assign(this, { configuration: at, shown: now, sent: [], knows: this.knows && !fresh });
      return landed ? 'landed' : stands ? 'ours' : 'fresh';
    }
  }
  /** Whether `now` is what the program starts with, by what it tells of its driver and its profiles: `Record::defaults` in
   *  native/radio/tuning.rs, whose frequency and block are the same for every driver. */
  async starts(now) {
    const record = (await this.ask('/api/drivers')).said.drivers?.[this.driver];
    const first = (await this.get('/api/status')).limits?.profiles?.[0]?.id;
    if (!record || !first) return false;
    const usual = (all) => Object.fromEntries(all.map((one) => [one.id, one.default]));
    const start = { freq: Math.min(Math.max(98_000_000, record.freq.min), record.freq.max), listen: 0, fft: 4096, rate: record.default_rate, profile: first, ...usual(record.gains), ...usual(record.switches) };
    const is = { ...now, ...now.gains, ...now.switches };
    return Object.entries(start).every(([k, v]) => is[k] === v);
  }

  /** Tunes it, if the tuning in force is still its own; the number of the new one. An answer that is lost is looked for,
   *  a program that is away is waited for, and one that began again is met again. */
  async tune(update, until = performance.now() + this.away) {
    let [lost, busy] = [this.over !== null || this.sent.length > 0, 0];
    for (let pause = 100; ; pause = Math.min(pause * 2, 5000)) {
      let why;
      try {
        this.halted.signal.throwIfAborted();
        await this.meet();
        if (lost) {
          const whose = await this.whose();
          if (whose === 'theirs') throw new Taken(this.why);
          if ((this.over || whose === 'fresh') && this.watching) await this.watch();
          if (whose === 'landed' && holds(this.shown, update)) return this.configuration;
          lost = false;
        }
        Object.assign(this, { sent: [...this.sent.filter((one) => one !== update), update], touched: true });
        this.keep(this);
        this.began = performance.now();
        const { code, said } = await this.ask('/api/tune', { ...update, expect: this.configuration });
        if (code === 200) {
          Object.assign(this, { configuration: this.configuration + 1, shown: said, sent: [] });
          this.keep(this);
          return this.configuration;
        }
        if (code < 500) this.sent = this.sent.filter((one) => one !== update); // this one was not taken
        if (code === 401 || code === 403) throw new Refused(`the radio wants its key (WAVEGLASS_TOKEN)`);
        why = new Told(`a tuning is refused with ${code}`);
        if (code === 429 ? ++busy === 20 : code < 500 && code !== 409) throw Object.assign(why, { final: true });
        lost = code !== 429;
      } catch (e) {
        if (e instanceof Refused || e.final || this.halted.signal.aborted) throw e;
        [why, lost] = [e, true];
      }
      if (performance.now() + pause > until) throw new Away(`the radio's program does not answer as it should: ${words(why)}`);
      await after(pause);
    }
  }

  /** The frames of one connection, kept open so that the device stays open between the steps. */
  async watch() {
    this.closes?.abort();
    const closes = new AbortController();
    const late = setTimeout(() => closes.abort(new Told('no stream of frames in time')), this.wait);
    const res = await fetch(this.at('/api/stream'), { signal: closes.signal });
    clearTimeout(late);
    const leaves = this.opens('viewers');
    // frames of before may have the numbers of a program that is gone
    Object.assign(this, { closes, over: null, watching: true, seen: [] });
    const read = async () => {
      let text = '';
      const words = new TextDecoder();
      for await (const part of res.body) {
        const events = (text + words.decode(part, { stream: true })).split('\n\n');
        text = events.pop();
        for (const event of events.filter((e) => this.closes === closes && e.startsWith('data: '))) this.comes(JSON.parse(event.slice(6)));
      }
      throw new Told('the radio ended its stream of frames');
    };
    read().catch((why) => {
      leaves();
      if (this.closes === closes) this.over = why;
      this.waiting?.();
    });
  }
  /** Counts a stream of our own; the returned function says that it is over. */
  opens(kind) {
    const one = { kind, left: Infinity };
    this.open.push(one);
    return () => { one.left = performance.now(); };
  }
  /** How many of the streams that the program `counts` may be ours. One that ended is ours no longer than the program
   *  counts it, so that whoever comes in its place is seen; of several the one that ended first runs out first. */
  own(counts = {}) {
    this.open = this.open.filter((o) => performance.now() - o.left < this.lingers);
    for (const kind of READERS) {
      const all = this.open.filter((o) => o.kind === kind);
      const gone = all.filter((o) => o.left < Infinity).sort((a, b) => b.left - a.left).slice(0, Math.max(0, all.length - (counts[kind] ?? 0)));
      this.open = this.open.filter((o) => !gone.includes(o));
    }
    return Object.fromEntries(READERS.map((k) => [k, this.open.filter((o) => o.kind === k).length]));
  }
  /** Waits until the program no longer counts a stream of `kind` that ended. The next one is opened only then: else the
   *  allowance for the one before would be renewed each time, and whoever came in its place would pass for it. */
  async alone(kind) {
    const ended = () => this.open.some((o) => o.kind === kind && o.left < Infinity);
    for (; ended(); await after(50)) {
      const now = await this.get('/api/status');
      // one that is counted for longer than an ended one can be is somebody's
      const why = unusable(now, this.driver, this.own(now.radio));
      if (why && !ended()) {
        this.guest = why;
        throw new Refused(why);
      }
    }
  }
  /** From now on the channel is written to all the time, and the program finds out at once that a stream ended: what
   *  ended before is allowed for only a sixth of the time, or whoever comes in its place would pass for it. */
  flows() {
    for (const o of this.open.filter((one) => one.left < Infinity)) o.left = Math.min(o.left, performance.now() - (this.lingers * 5) / 6);
  }
  /** Looks every second whether somebody has come, also in the middle of a step. Twice in a row, so that a stream of
   *  our own that has just ended is not taken for a guest. */
  async guards() {
    this.guarded = true;
    for (let before = null; ;) {
      await after(this.looks);
      const now = this.guarded && await this.get('/api/status').catch(() => null);
      if (!this.guarded) return;
      const why = now && unusable(now, this.driver, this.own(now.radio));
      if (why && before) {
        this.guest = why;
        this.halt(new Refused(why));
      }
      before = why;
    }
  }
  comes(frame) {
    this.seen.push({ ...frame, freq: frame.freq / (1 + this.ppm / 1e6), came: performance.now() });
    this.seen.splice(0, this.seen.length - 600);
    this.waiting?.();
  }
  /** The next `count` frames of the tuning in force; `is` says which of them count. */
  async frames(count, is = () => true) {
    const [got, until] = [[], performance.now() + this.wait + count * 100];
    for (;;) {
      this.halted.signal.throwIfAborted();
      for (const f of this.seen.splice(0)) {
        if (f.configuration > this.configuration && (await this.whose() === 'theirs' || f.configuration > this.configuration)) throw new Taken(this.why);
        if (f.configuration < this.configuration) continue; // sent before the tuning
        if (f.error) throw new Told('the radio reports an error');
        this.knows = true;
        if (is(f)) got.push(f);
      }
      if (got.length >= count) return got;
      if (this.over) throw this.over;
      if (performance.now() > until) throw new Told(`${got.length} of ${count} frames came in time`);
      await new Promise((r) => { this.waiting = r; setTimeout(r, 500).unref(); });
      this.waiting = null;
    }
  }

  /** So many seconds of sound, or of the channel's IQ: pairs of 16-bit numbers. */
  async samples(path, seconds, perSecond) {
    const [parts, need] = [[], Math.round(seconds * perSecond) * 4];
    const ends = new AbortController();
    const kind = path === '/api/iq' ? 'iq_listeners' : 'listeners';
    await this.alone(kind);
    const leaves = this.opens(kind);
    let bytes = 0;
    try {
      const res = await fetch(this.at(path), { signal: AbortSignal.any([this.signals(this.wait + seconds * 2000), ends.signal]) });
      for await (const part of res.body) {
        parts.push(part);
        if ((bytes += part.length) >= need) break;
      }
    } finally {
      ends.abort();
      leaves();
    }
    if (bytes < need) throw new Told(`${path} ended early`);
    // a copy that begins at an even place: the parts are little-endian numbers, as is every machine this runs on
    return new Int16Array(Uint8Array.from(Buffer.concat(parts, need)).buffer);
  }

  /** What a receiver makes of a channel: its frames and its sound, once it has settled. */
  async hear(hz, receiver, seconds = 4) {
    const began = await this.dial(hz, receiver);
    const skipped = this.settle / 1000;
    const pcm = await this.samples('/api/audio', seconds + skipped, 48_000);
    // a frame tells of the channel only while somebody listens to it: these are the ones that came meanwhile
    const frames = await this.frames(1, (f) => f.channel && f.came > began + this.settle);
    const channel = frames.map((f) => f.channel);
    const heard = pcm.subarray(skipped * 96_000);
    const [whole, inside] = [likeness(heard), within(heard)]; // most sound has no silence to leave out
    return { frames, channel, heard, open: shareOf(channel, (c) => c.open === true), sound: { ...(inside === heard ? whole : likeness(inside)), audible: whole.audible, changes: changes(heard) }, voice: voice(heard) };
  }
  /** The centre to listen to `hz` with: beside it, and where a `strong` carrier would be received too, so far to the
   *  other side of the channel that it is not. Right beside the carrier no centre does that. */
  centre(hz, rate) {
    const reach = rate / 2 + 50_000;
    const clear = (c) => this.strong.every((s) => Math.abs(s - c) >= reach - 1);
    return [hz - BESIDE, hz + BESIDE, ...this.strong.map((s) => Math.round(s + Math.sign(hz - s) * reach))]
      .find((c) => clear(c) && Math.abs(c - hz) <= USED * rate && Math.abs(c - hz) >= BESIDE / 3) ?? hz - BESIDE;
  }
  /** The dial on `hz`, with the centre beside it. What is received there may be somebody's words. */
  async dial(hz, receiver, rate = this.rate(2_400_000)) {
    this.speech = true;
    await this.go({ freq: this.centre(hz, rate), listen: hz, rate, fft: 4096, ...receiver });
    return performance.now();
  }
  /** A tuning of the suite's own, with a gain (broadcasting is strong, everything else is not) and with every
   *  parameter named: the program keeps those that nobody names, so a squelch opened before would stay open. `exact`
   *  leaves the frequency as it is said, for what the program itself holds against a number of its own. */
  go({ parameters, freq, listen, least = 40, exact = false, ...update }) {
    const tuner = update.mode === 'wfm' ? this.wide ?? this.gain ?? 30 : this.gain ?? least;
    const receiver = this.profiles.find((p) => p.id === update.profile || p.aliases?.includes(update.mode));
    const usual = Object.fromEntries(Object.entries(receiver?.parameters ?? {}).map(([name, p]) => [name, p.default]));
    const shown = (hz) => (exact ? hz : Math.round(hz * (1 + this.ppm / 1e6)));
    return this.tune({ freq: shown(freq), listen: shown(listen), ...update, ...((receiver || parameters) && { parameters: { ...usual, ...parameters } }), ...(this.limits.gains.some((g) => g.id === 'tuner') && { gains: { tuner } }) });
  }
  /** The rate it has that is nearest to `want`. */
  rate(want) {
    return this.limits.rates.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  }
}

const READERS = ['viewers', 'listeners', 'iq_listeners'];
/** Why this radio is not to be used now; nothing where it may be. `own` is how many streams of each kind are ours. */
export function unusable(status, driver, own = {}) {
  const { radio = {}, params = {}, limits = {} } = status;
  if (status.driver?.id !== driver) return `the radio is ${named(status.driver?.id)}, and this suite is for ${driver}`;
  // what is not told is not off: an RTL-SDR has a switch that puts a voltage on the antenna, and says how it stands
  const powers = Array.isArray(limits.switches) ? limits.switches.filter((x) => x.powers_antenna ?? x.id === 'biastee') : null;
  const off = powers && (driver === 'sim' || powers.length > 0) && powers.every((x) => params.switches?.[x.id] === false) && ![true, null].includes(params.biastee);
  if (!off) return 'the voltage on the antenna is not said to be off, and nothing is received with one';
  if (status.job) return `the radio works for a job: its owner stops it first`;
  const guests = READERS.reduce((n, k) => n + Math.max(0, (radio[k] ?? 0) - (own[k] ?? 0)), 0);
  return guests ? `somebody uses the radio now (${guests}): it is theirs` : null;
}

// ---- looking for signals

const FM = { mode: 'wfm' };
/** The bin of a frame that holds `hz`. Bin i goes from i to i + 1, so its middle is half a bin above where it begins:
 *  1.2 kHz at 2.4 MS/s. */
const binOf = (frame, hz) => Math.floor(((hz - frame.freq) / frame.rate + 0.5) * frame.db.length);
const level = (frame, hz, width) => {
  const at = (x) => binOf(frame, x);
  return dB(mean(frame.db.slice(Math.max(0, at(hz - width / 2)), at(hz + width / 2) + 1).map(power)));
};
/** The strongest bin within `reach` of `hz`: its middle, and how high it is. */
function top(frame, hz, reach) {
  const [first, last] = [Math.max(0, binOf(frame, hz - reach)), binOf(frame, hz + reach)];
  const bins = frame.db.slice(first, last + 1);
  const db = Math.max(...bins);
  return { hz: frame.freq + ((first + bins.indexOf(db) + 0.5) / frame.db.length - 0.5) * frame.rate, db };
}
/** The noise floor of a frame at `hz`: straight between the places it is given for. */
const floor = (frame, hz) => {
  const x = Math.min(Math.max((hz - frame.freq) / frame.rate + 0.5, 0), 1) * (frame.floors.length - 1);
  const i = Math.min(Math.floor(x), frame.floors.length - 2);
  return frame.floors[i] + (x - i) * (frame.floors[i + 1] - frame.floors[i]);
};

/** The pieces of a band that are looked at one after another, each with the radio's centre. A carrier that is `strong`
 *  drives the input, and what is weak is lost wherever the radio receives it too: only the piece around it has it, and
 *  the others end so far beside that it is outside of what the radio takes in. */
export function windows({ from, to, step }, rate, strong = []) {
  const [margin, clear] = [50_000, (0.5 - USED) * rate + 50_000];
  const zone = (hz) => strong.map((s) => (hz <= s - clear ? 'under' : hz < s + clear ? 'at' : 'over')).join();
  const all = [];
  for (let hz = from; hz <= to; hz += step) {
    const last = all.at(-1);
    if (last && last.zone === zone(hz) && hz - last.from < Math.floor((2 * USED * rate) / step) * step) last.to = hz;
    else all.push({ from: hz, to: hz, step, zone: zone(hz) });
  }
  return all.map(({ zone: _, ...w }) => ({ ...w, freq: Math.round(Math.min(w.from + USED * rate, ...strong.filter((s) => s - clear >= w.to).map((s) => s - rate / 2 - margin))) }));
}
/** Every channel from `from` to `to`, `step` apart: its level over the floor on average, at its least and at its most. */
export async function survey(radio, { from, to, step, width, count = 10, parts, ...tuning }) {
  const rate = radio.rate(2_400_000);
  const channels = [];
  for (const part of parts ?? windows({ from, to, step }, rate)) {
    await radio.go({ freq: part.freq, listen: 0, rate, fft: 4096, ...tuning });
    const frames = await radio.frames(count);
    for (let hz = part.from; hz <= part.to; hz += step) {
      const above = frames.map((f) => level(f, hz, width) - floor(f, hz));
      channels.push({ hz, floor: median(frames.map((f) => floor(f, hz))), level: mean(frames.map((f) => level(f, hz, width))), above: dB(mean(above.map(power))), least: Math.min(...above), most: Math.max(...above),
        // the highest bin anywhere in it, also beside its middle: what is strong deafens the radio wherever it stands
        peak: Math.min(...frames.map((f) => top(f, hz, step / 2).db - floor(f, hz))),
        // what is received 25 kHz to its sides: of a narrow line nothing
        skirt: Math.max(...[-25_000, 25_000].map((by) => mean(frames.map((f) => level(f, hz + by, width) - floor(f, hz + by))))),
        // a row of lines, or what the radio itself leaves in the middle of its band
        interference: frames.at(-1).peaks.some((p) => p.interference && Math.abs(p.hz - hz) < Math.max(step, width ? 0 : 5000) / 2)
          || (radio.limits.dc_spike && Math.abs(hz - frames[0].freq) < (step + width) / 2) });
    }
  }
  return channels;
}
/** The channels a signal stands in: stronger than both neighbours, no row of interference and no multiple of the radio's clock. */
export const signals = (channels, by, least) => channels.filter((c, i) => c[by] >= least && !c.interference
  && c[by] >= (channels[i - 1]?.[by] ?? -99) && c[by] > (channels[i + 1]?.[by] ?? -99)
  && Math.abs(c.hz - Math.round(c.hz / CLOCK_HZ) * CLOCK_HZ) > 5000).sort((a, b) => b[by] - a[by]);
/** Whether a line is narrow, as a carrier is: 20 dB down 25 kHz beside it, or gone there. What is left of a broadcast
 *  station is wide, and stands over the beacons next to that band. */
const narrow = (c) => c.skirt <= Math.max(c.least - 20, 6);
/** The lines of a band wherever they stand, each bin looked at and no channels assumed: none within 12.5 kHz of a stronger one. */
async function lines(radio, place, by) {
  const found = signals(await survey(radio, { ...place, step: Math.floor(radio.rate(2_400_000) / 1024), width: 0 }), 'least', by);
  return found.filter((c, i) => found.slice(0, i).every((s) => Math.abs(s.hz - c.hz) > 12_500));
}
/** The channel where the least was ever received, its neighbours among it. */
export const emptiest = (channels) => channels.slice(1, -1).reduce((best, c, i) => {
  const most = Math.max(channels[i].most, c.most, channels[i + 2].most);
  return most < best.most ? { hz: c.hz, most } : best;
}, { hz: channels[0].hz, most: Infinity });

/** Where a line stands, if it stays there when the radio's centre moves: one that the radio makes itself goes with it. */
async function stays(radio, hz, width, tuning = {}) {
  const rate = radio.rate(2_400_000);
  const places = [];
  for (const beside of [0.21, -0.17]) {
    await radio.go({ freq: Math.round(hz + beside * rate), listen: 0, rate, fft: 4096, ...tuning });
    const frames = await radio.frames(5);
    if (mean(frames.map((f) => level(f, hz, width) - floor(f, hz))) < 8) return null;
    places.push(...frames.map((f) => top(f, hz, width / 2).hz));
  }
  return mean(places);
}

// ---- the steps

/** Where each kind of signal is looked for. The simulated radio has two of them elsewhere. */
export const PLACES = {
  rtlsdr: {
    // beacons of aviation: always on the air, on their frequency, 50 kHz apart. Where none is received, whatever else
    // stands still over them does, on a channel or between two, and that is not known to be clean: it can prove the receiver
    // and not blame it
    carrier: [{ from: 108 * MHZ, to: 117.95 * MHZ, step: 50_000, width: 6000 }, { from: 118 * MHZ, to: 137 * MHZ, width: 6000, least: 33, unknown: true }],
    // the downlinks of networks that may be TETRA; what is sent is not read
    points: { places: [[390, 395], [420, 430]], symbols: 18_000, step: 25_000, width: 16_000, profile: 'waveglass.profile.symbols.dqpsk-pi4' },
  },
  sim: {
    carrier: [{ from: 144.5 * MHZ, to: 145 * MHZ, step: 50_000, width: 6000 }],
    points: { places: [[1296, 1296.5]], symbols: 4800, step: 25_000, width: 4000, profile: 'waveglass.profile.symbols.qpsk' },
  },
};

/** The strongest stations of broadcasting, and the emptiest place among them and beside the first. Strong stations can
 *  drive the input into its limit, which fills the band with what nobody sends: then less gain hears more. */
async function broadcasting(radio, on) {
  Object.assign(radio, { ppm: 0, wide: undefined });
  const at = async (gain) => {
    if (gain !== undefined) radio.wide = gain;
    const channels = await survey(radio, { from: 87.5 * MHZ, to: 108 * MHZ, step: 100_000, width: 150_000, ...FM });
    const found = signals(channels, 'above', 15).slice(0, 12);
    const least = Math.min(...channels.map((c) => c.level));
    return { gain, channels, found, clear: found.length ? median(found.slice(0, 5).map((c) => c.level)) - least : 0, strongest: Math.max(...channels.map((c) => c.level)), crowded: shareOf(channels, (c) => c.level > least + 10) };
  };
  const stage = radio.limits.gains.some((g) => g.id === 'tuner');
  const usual = await at(stage ? radio.gain ?? 30 : undefined);
  const tried = [usual];
  const limit = stage && (usual.strongest > -12 || usual.crowded > 0.6);
  if (limit) for (const less of [10, 20].filter((d) => usual.gain >= d)) tried.push(await at(usual.gain - less));
  // a lower gain has to hear clearly more, or it stays as it was
  const best = tried.reduce((a, b) => (b.clear > a.clear + 1 ? b : a));
  radio.wide = best.gain;
  const { channels, found } = best;
  const beside = channels.filter((c) => found.length && Math.abs(c.hz - found[0].hz) >= 300_000 && Math.abs(c.hz - found[0].hz) <= 1_500_000);
  Object.assign(on, { station: found[0], empty: emptiest(channels), beside: beside.sort((a, b) => a.most - b.most)[0],
    input: { gain: best.gain ?? null, near_limit: limit, tried: tried.map((t) => ({ gain: t.gain ?? null, strongest: round(t.strongest), crowded: round(t.crowded, 2), clear: round(t.clear) })) } });
  return found;
}
const ppmOf = (iq, hz) => (offset(iq) / hz) * 1e6;
/** How far the radio's clock is off, by its stations: the narrow channels are met by it. */
function clock(radio, on, all) {
  // one station may say anything: three agree within 5 ppm of the middle, and more do than do not, or it is not known
  const near = all.filter((x) => Math.abs(x - median(all)) <= 5);
  const ppm = near.length >= 3 && near.length * 2 > all.length ? round(median(near), 2) : null;
  on.clock = ppm !== null && Math.abs(ppm) <= 100 ? ppm : null; // null: it was asked, and is not known
  radio.ppm = on.clock ?? 0;
  return ppm;
}
/** A signal so far over the noise, dB, is a station whatever it sends. */
const CLEAR = 25;
async function measured(radio, on) {
  const all = [];
  for (const { hz, above } of (await broadcasting(radio, on)).slice(0, 5)) {
    await radio.dial(hz, FM);
    const iq = await radio.samples('/api/iq', 3, IQ_RATE);
    if (above >= CLEAR || beside(iq).pilot >= 15) all.push(ppmOf(iq, hz));
  }
  clock(radio, on, all);
}

/** Whether a station of broadcasting is heard, by what an empty place does not have: its pilot, RDS whose check holds, or
 *  a clear signal. These `witnesses` say that somebody sends. That it is heard takes sound as well, and not the hiss of
 *  the empty place: dense music is near to it in shape and in how little it varies, so of neither much is asked, and
 *  both are. A receiver that is broken gives silence, or a hiss that has that shape or is steady whatever its shape; what
 *  is steady and no hiss has a line in it (`share`). */
export function station(s, empty) {
  const witnesses = Object.entries({ pilot: s.pilot_db >= empty.pilot + 10, RDS: s.rds, signal: s.snr >= CLEAR }).filter(([, is]) => is).map(([name]) => name);
  const arrives = s.level > -60 && (s.sound || s.unlike >= 1.5) && (s.swing >= empty.sound.swing + 0.5 || s.share >= 0.2);
  return { witnesses, heard: arrives && (witnesses.length > 0 || (s.sound && s.snr >= 15)) };
}
async function fm(radio, on) {
  const found = await broadcasting(radio, on);
  // there is no place without broadcasting: a silent band is an antenna that is not there
  if (!found.length) clock(radio, on, []);
  if (!found.length) return { verdict: WRONG, why: 'no broadcast station at all: is an antenna connected?' };
  // the same receiver where nobody sends: what is no signal sounds like this, and has this much at 19 kHz
  const nobody = (await radio.hear(on.empty.hz, FM)).sound;
  const [quiet, stations] = [beside(await radio.samples('/api/iq', 2, IQ_RATE)), []];
  const empty = { sound: nobody, pilot: round(quiet.pilot), rds: round(quiet.rds) };
  const [heard, broken] = [[], new Set()];
  for (const { hz, above } of found) {
    // the five strongest; and where none of them sends stereo or RDS, the ones after them until one does
    if (stations.length >= 5 && stations.some((s) => s.pilot) && stations.some((s) => s.rds)) break;
    const { channel, heard: pcm, sound, voice: spoken } = await radio.hear(hz, FM, 6);
    const [last, iq] = [channel.at(-1), await radio.samples('/api/iq', 3, IQ_RATE)];
    const sends = beside(iq);
    const one = { above: round(above), snr: round(median(channel.map((c) => c.snr))), pilot: median(channel.map((c) => c.pilot)) > 0, pilot_db: round(sends.pilot), rds_db: round(sends.rds), separation: round(median(channel.map((c) => c.separation ?? 0)), 2), side: round(sound.side), rds: Boolean(last.rds?.pi), name: Boolean(last.rds?.ps?.trim()),
      sound: isSound(sound, empty.sound), unlike: round(apart(sound, empty.sound)), level: round(sound.level), swing: round(sound.swing), low: round(sound.low, 2), share: round(sound.share, 2), line: round(sound.line, 2), full: round(full(pcm), 3), voice: spoken.is, ppm: round(ppmOf(iq, hz), 2) };
    stations.push({ ...one, ...station(one, empty) });
    // the simulated radio sends tones, and those do repeat
    if (radio.driver !== 'sim' && repeats(pcm)) broken.add('a piece of it comes again, number by number');
    if (radio.driver !== 'sim' && repeats(pcm, heard)) broken.add('two stations have the same sound');
    heard.push(pcm);
  }
  const aside = on.beside && (await radio.hear(on.beside.hz, FM)).sound;
  const next = aside ? { above: round(on.beside.above), sound: isSound(aside, empty.sound), unlike: round(apart(aside, empty.sound)) } : null;
  const good = stations.filter((s) => s.heard);
  // the clock is asked of every one that surely is a station, also where its sound is not understood
  const known = stations.filter((s) => s.heard || s.witnesses.length);
  const numbers = { stations, empty: { above: round(on.empty.most), pilot_db: empty.pilot, level: round(empty.sound.level), swing: round(empty.sound.swing), low: round(empty.sound.low, 2), rds_db: empty.rds }, beside: next, input: on.input, ppm: clock(radio, on, known.map((s) => s.ppm)) };
  const stereo = good.filter((s) => s.pilot && s.pilot_db >= empty.pilot + 10);
  const count = (k) => good.filter((s) => s[k]).length;
  if (good.length * 2 < stations.length) return { verdict: WRONG, numbers, why: `${stations.length} stations stand in the spectrum and ${good.length} are heard` };
  if (radio.driver !== 'sim' && good.every((s) => s.line > 0.9)) broken.add('it is one tone at every station');
  if (good.filter((s) => s.full > 0.01).length * 2 >= good.length) broken.add('it is cut off at its highest level');
  const loud = `; at full scale, station by station: ${stations.map((s) => `${round(100 * s.full)} %`).join(', ')} of the sound`;
  if (broken.size) return { verdict: WRONG, numbers, why: `sound arrives and is not what the stations send: ${[...broken].join('; ')}${loud}` };
  // the receiver has to find what the samples hold; what no station sends proves nothing against it
  const missed = good.filter((s) => (s.pilot_db >= empty.pilot + 15 && !stereo.includes(s)) || (s.rds_db >= empty.rds + 10 && !s.rds));
  if (!stereo.length || !count('rds')) return { verdict: missed.length ? WRONG : NOTHING, numbers,
    why: `${good.length} stations are heard, ${stereo.length} in stereo and ${count('rds')} with RDS; ${missed.length ? `${missed.length} send what is not found` : 'none sends what is missing, so that is not tested'}` };
  if (Math.abs(numbers.ppm) > 100) return { verdict: WRONG, numbers, why: 'the carriers lie more than 100 ppm off' };
  const best = stereo[0];
  return { verdict: HEARD, numbers, why: `There is sound, and it is a signal and not noise, at ${good.length} of ${stations.length} stations (told by ${good.map((s) => s.witnesses.join(' + ') || 'the sound alone').join(', ')}). The best one stands ${best.above} dB over the noise, an empty channel ${numbers.empty.above} dB at most; its pilot tone at 19 kHz stands ${best.pilot_db} dB out, on the empty channel ${empty.pilot} dB; its sound is ${best.unlike} dB unlike the hiss of the empty channel, with ${Math.round(100 * best.low)} % of it below 3.4 kHz and ${Math.round(100 * empty.sound.low)} % of the hiss`
    + `${next ? `, and beside it ${next.unlike} dB (${next.sound ? 'another station' : 'hiss again'})` : ''}. ${stereo.length} in stereo, ${count('rds')} with RDS, ${count('name')} with a name (separation told: ${good.map((s) => s.separation).join(', ')}); ${count('voice')} sound like a voice (speech or singing); ${radio.driver === 'sim' ? 'the simulated radio sends tones, so whether the sound is the right one is not judged' : 'how the sound is distorted is not judged beyond that it is no single tone, does not repeat and is not cut off'}; the radio's clock is ${numbers.ppm === null ? 'not known: fewer than three stations agree about it' : `${numbers.ppm} ppm off`}${on.input.near_limit ? `; the input was near its limit at gain ${on.input.tried[0].gain}: heard at gain ${on.input.gain}` : ''}${loud}` };
}

/** Fifty times from the strongest station to an empty place and back: whose samples does the first frame hold? */
async function retune(radio, on) {
  if (!on.station) await broadcasting(radio, on);
  if (!on.station) return { verdict: NOTHING, why: 'no station to tell two places apart by' };
  const places = [on.station.hz, on.empty.hz].map((hz) => ({ hz, freq: hz - BESIDE }));
  const go = (p) => radio.go({ freq: p.freq, listen: 0, rate: radio.rate(2_400_000), fft: 4096, ...FM });
  const at = (f, p) => level(f, p.hz, 150_000);
  for (const p of places) {
    await go(p);
    p.usual = median((await radio.frames(10)).slice(1).map((f) => at(f, p)));
  }
  const between = places[0].usual - places[1].usual;
  if (between < 10) return { verdict: NOTHING, why: 'the station is too weak to tell two places apart by' };
  const [took, stale] = [[], []];
  const { overflows } = (await radio.get('/api/status')).radio;
  for (let i = 0; i < 50; i++) {
    const p = places[i % 2];
    await go(p);
    const [first] = await radio.frames(1);
    took.push(first.came - radio.began);
    // an eighth of a frame from the frequency before moves it by more than this
    if (Math.abs(at(first, p) - p.usual) > between / 3) stale.push(i);
  }
  const lost = (await radio.get('/api/status')).radio.overflows - overflows;
  const numbers = { retunes: took.length, stale: stale.length, ms: { median: Math.round(median(took)), most: Math.round(Math.max(...took)) }, lost, apart: round(between) };
  const why = `${stale.length} of 50 first frames with samples of the frequency before; ${numbers.ms.median} ms in the middle, ${numbers.ms.most} at most; ${lost} blocks lost`;
  return { verdict: stale.length || lost > 5 ? WRONG : HEARD, numbers, why };
}

/** A carrier that always stands: the channel follows it, and each sideband receiver hears its own side alone. */
async function carrier(radio, on, { places }) {
  const all = [];
  let crowded = 0;
  for (const { least: gain, unknown = false, ...place } of places.carrier) {
    const more = gain === undefined ? {} : { least: gain };
    const found = [];
    const looked = unknown ? await lines(radio, { ...place, ...more }, 20) : signals(await survey(radio, { ...place, ...more }), 'least', 12);
    crowded += looked.length - looked.filter(narrow).length;
    for (const line of looked.filter(narrow).slice(0, 6)) {
      const stands = found.length < 3 ? await stays(radio, line.hz, place.width, more) : null;
      // a beacon is on its frequency, and how far it seems beside is the radio's clock
      if (stands !== null) found.push({ ...line, hz: unknown ? Math.round(stands) : line.hz });
    }
    for (const { hz, least } of found) {
      // a tuner meets its frequency only so well, and each centre otherwise (160 Hz were seen): all of this has one
      const freq = hz - BESIDE;
      const follow = async (by) => {
        const { channel } = await radio.hear(hz + by, { mode: 'nfm', parameters: { afc: 2500 }, freq, ...more }, 2);
        return median(channel.map((c) => c.moved));
      };
      const [above, below] = [await follow(1000), await follow(-1000)];
      // it may stand beside its channel: the sidebands are met by where it was followed to
      const beside = Math.round((above + below) / 2);
      const tone = async (mode, by) => {
        const { sound } = await radio.hear(hz + beside + by, { mode, freq, ...more }, 2);
        return power(sound.level) * (Math.abs(sound.tone - 1000) < 250 ? sound.share : 0);
      };
      // the dial 1 kHz under the carrier: the upper sideband has a tone of 1 kHz, the lower one none; and over it the other way
      const [usb, lsbOff, lsb, usbOff] = [await tone('usb', -1000), await tone('lsb', -1000), await tone('lsb', 1000), await tone('usb', 1000)];
      const [upper, lower] = [dB(usb) - dB(Math.max(lsbOff, 1e-9)), dB(lsb) - dB(Math.max(usbOff, 1e-9))];
      const one = { above: round(least), followed: Math.round(below - above), upper: round(upper), lower: round(lower), unknown, ppm: unknown ? null : round((beside / hz) * 1e6 + radio.ppm, 2) };
      all.push({ ...one, holds: Math.abs(one.followed - 2000) <= 300 && usb > 1e-6 && lsb > 1e-6 && upper >= 15 && lower >= 15 });
    }
    const good = all.find((t) => t.holds);
    if (good) return { verdict: HEARD, numbers: { carriers: all }, why: `a dial moved by 2000 Hz is followed by ${good.followed}; the other sideband is ${good.upper} and ${good.lower} dB weaker; ${good.unknown ? 'what the carrier is, is not known' : `${good.ppm} ppm off`}` };
  }
  if (!all.length) return { verdict: NOTHING, why: `no steady carrier to measure by${crowded ? ': none that stands alone, for what is there has something 25 kHz beside it or is wide' : ''}` };
  const blame = on.clock !== null && all.some((t) => !t.unknown);
  return { verdict: blame ? WRONG : NOTHING, numbers: { carriers: all }, why: `${all.length} steady carriers, and none is followed and told apart by its sidebands${blame ? '' : all.some((t) => !t.unknown) ? ': how far the clock is off is not known, so nothing is blamed' : ': none of them is known to be clean and on its frequency'}` };
}

/** How much a band is drowned in noise: its floor, the gain, and how far that stands over a quiet place at the same gain.
 *  Where that is much, weak signals are lost, and a band that sounds empty may not be. */
async function deafness(radio, channels, { least = 40 }) {
  const rate = radio.rate(2_400_000);
  if (!radio.quiet.has(least)) {
    await radio.go({ freq: HUSH, listen: 0, rate, fft: 4096, least });
    radio.quiet.set(least, median((await radio.frames(5)).map((f) => floor(f, HUSH))));
  }
  const at = median(channels.map((c) => c.floor));
  const gain = radio.shown?.gains?.tuner;
  return { floor: round(at), gain: gain ?? null, noise: round(at - radio.quiet.get(least)) };
}
const DEAF = 10;
/** The noise of a band, for people. */
const noisy = ({ floor: at, gain, noise, strong }) => `floor ${at} dB${gain === null ? '' : ` at gain ${round(gain)}`}${noise >= DEAF ? `, DEAF HERE: ${noise} dB more noise than at a quiet place, so what is weaker is lost` : ''}${strong ? `, strong carriers: ${strong}, and within ${round(((0.5 - USED) * 2.4) + 0.05, 2)} MHz of each weak signals are lost` : ''}`;
/** Seconds that a channel is listened to at a time. A voice is told from 2 on; the longer one channel holds the radio,
 *  the more calls on the others are missed. */
const DWELL = 2.5;
/** Voices in a band of channels: an empty one is silent, and one where somebody sends opens. A call is short, so each
 *  piece of the band is listened to as soon as it is looked at, and round again until the time is over. */
async function listened(radio, band, receivers, minutes) {
  const began = performance.now();
  const channels = await survey(radio, { ...band, count: 15 });
  const refs = [];
  // what stood there all the time and is strong enough to deafen the radio beside it
  radio.strong = signals(channels, 'peak', 45).slice(0, 3).map((c) => c.hz);
  // a strong station beside a channel can open its squelch: only one that leaks on two empty channels far apart is wrong
  const nearest = emptiest(channels).hz;
  let empty = nearest;
  const other = () => emptiest(channels.filter((c) => Math.abs(c.hz - nearest) >= (band.to - band.from) / 4)).hz;
  const says = { ...await deafness(radio, channels, band), strong: radio.strong.length, seconds: 0, audible: 0, signals: 0, opened: 0, sound: 0, tones: 0, tone_openings: 0, carriers: 0, voice: 0 };
  const ends = (more) => ({ ...says, ...more, seconds: Math.round((performance.now() - began) / 1000) });
  for (const receiver of receivers) {
    const leaks = async () => {
      const shut = await radio.hear(empty, receiver);
      // somebody may begin to speak there: their signal is in the same frames
      const signal = Math.max(...shut.frames.map((f) => level(f, empty, band.width) - floor(f, empty)));
      return { shut, is: shut.sound.audible > 0.1 && signal < 6 };
    };
    let { shut, is } = await leaks();
    if (is && empty === nearest) {
      empty = other();
      ({ shut, is } = await leaks());
    }
    says.audible = Math.max(says.audible, round(shut.sound.audible, 3));
    if (is) return ends({ wrong: `an empty channel is heard ${Math.round(100 * shut.sound.audible)} % of the time through its squelch` });
    const noise = await radio.hear(empty, { ...receiver, parameters: { squelch: 0 } }, 2);
    if (noise.sound.level < -60) return ends({ wrong: 'an open channel gives no noise: no sound comes through at all' });
    refs.push(noise.sound);
  }
  const parts = windows(band, radio.rate(2_400_000), radio.strong);
  // what always stands there is listened to once by a single receiver, and longer: it may pause for breath, and the
  // rest of the time belongs to calls
  const met = new Set();
  const steady = new Set(receivers.length > 1 ? [] : signals(channels, 'least', 12).map((c) => c.hz));
  const tried = new Map([...steady].map((hz) => [hz, 1]));
  for (const until = began + minutes * 60_000; ;) {
    for (const part of parts) {
      const now = signals(await survey(radio, { ...band, parts: [part], count: 2 }), 'most', 12).filter((c) => (tried.get(c.hz) ?? 0) < 2).slice(0, 3);
      for (const c of now) {
        if (!met.has(c.hz)) says.signals++;
        met.add(c.hz);
        const before = tried.get(c.hz) ?? 0;
        const turns = [...receivers.entries()];
        // a transmission that ended too early is worth more tries than one that was heard
        let [least, sound] = [0.4, false];
        for (const [i, receiver] of before >= 1 ? turns.reverse() : turns) {
          const h = await radio.hear(c.hz, receiver, steady.has(c.hz) ? 2 * DWELL : DWELL);
          if (h.open < 0.2) continue;
          least = 1;
          says.opened++;
          if (h.channel.some((x) => x.tone)) says.tones++;
          if (h.voice.called) says.tone_openings++;
          if (!h.voice.is && !h.voice.called && (!isSound(h.sound, refs[i]) || bare(h.sound, refs[i]))) { says.carriers++; continue; }
          sound = true;
          // what one receiver makes a sound of may be a voice in another
          if (h.voice.is) { says.voice++; break; }
        }
        if (sound) says.sound++;
        tried.set(c.hz, before + least);
      }
      if (says.voice) return ends();
    }
    if (performance.now() > until) return ends();
  }
}
/** How long was listened, for people. */
const lasted = (seconds) => (seconds < 100 ? `${seconds} s` : `${round(seconds / 60)} min`);
/** The voices of several bands as one step: they share its time. */
const spoken = (bands) => async (radio, on, { minutes }) => {
  const numbers = {};
  for (const [name, { receivers, ...band }] of Object.entries(bands)) numbers[name] = await listened(radio, band, receivers, minutes / Object.keys(bands).length);
  const all = Object.entries(numbers);
  const wrong = all.find(([, n]) => n.wrong);
  if (wrong) return { verdict: WRONG, numbers, why: `${wrong[0]}: ${wrong[1].wrong}` };
  const why = all.map(([name, n]) => `${name}, ${lasted(n.seconds)}, ${noisy(n)}: ${n.signals} signals, ${n.signals && !n.sound ? `none understood (${n.opened} opened the squelch, ${n.carriers} with nothing but a carrier or what sounds like hiss, as digital speech does)` : `${n.opened} opened the squelch, ${n.sound} with sound: ${n.voice} a voice, ${n.sound - n.voice} a signal, not known to be a voice`}${n.tone_openings ? `, ${n.tone_openings} times opened with tones, as a selective call has` : ''}${n.tones ? `, ${n.tones} with a CTCSS tone` : ''}`).join('; ');
  return { verdict: all.some(([, n]) => n.sound) ? HEARD : NOTHING, numbers, why: `an empty channel was heard ${round(100 * Math.max(...all.map(([, n]) => n.audible)))} % of the time at most; ${why}` };
};
const band = (from, to, step, ...receivers) => ({ from: from * MHZ, to: to * MHZ, step, width: 7000, receivers });
/** More gain than this adds little to weak signals on the air band and on CB, and lets strong ones drive the input. */
const mild = (one) => ({ ...one, least: 33, receivers: one.receivers.map((r) => ({ ...r, least: 33 })) });

/** A sideband has no squelch: what is heard is held against an empty place. A steady tone is a bare carrier. The bands
 *  are looked at in turn until the time is over. */
async function ssb(radio, on, { minutes }) {
  const [began, bands] = [performance.now(), []];
  for (const [name, from, to] of [['10 m', 28.2, 28.6], ['2 m', 144.05, 144.4], ['70 cm', 432.05, 432.4]]) {
    const place = { from: from * MHZ, to: to * MHZ, step: 3000, width: 2500 };
    const channels = await survey(radio, { ...place, count: 20 });
    const noise = (await radio.hear(emptiest(channels).hz, { mode: 'usb' })).sound;
    bands.push({ name, place, noise, around: await deafness(radio, channels, place), tried: new Map(), signals: 0, sound: 0 });
  }
  const numbers = () => Object.fromEntries(bands.map((b) => [b.name, { signals: b.signals, sound: b.sound, level: round(b.noise.level), ...b.around }]));
  if (bands.every((b) => b.noise.level < -80)) return { verdict: WRONG, numbers: numbers(), why: 'not even noise is heard: no sound comes through at all' };
  do {
    for (const b of bands) {
      for (const { hz } of signals(await survey(radio, { ...b.place, count: 5 }), 'most', 10).filter((c) => (b.tried.get(c.hz) ?? 0) < 2).slice(0, 3)) {
        if (!b.tried.has(hz)) b.signals++;
        b.tried.set(hz, (b.tried.get(hz) ?? 0) + 1);
        const s = (await radio.hear(hz - 1500, { mode: 'usb' })).sound;
        if (isSound(s, b.noise) && s.swing >= b.noise.swing + 3 && s.changes >= 3) b.sound++;
      }
    }
  } while (!bands.some((b) => b.sound) && performance.now() < began + minutes * 60_000);
  return { verdict: bands.some((b) => b.sound) ? HEARD : NOTHING, numbers: numbers(),
    why: `${lasted(Math.round((performance.now() - began) / 1000))}; ${bands.map((b) => `${b.name}, ${noisy(b.around)}: ${b.signals} signals, ${b.signals && !b.sound ? 'none understood' : `${b.sound} that come and go`}`).join('; ')}; the lower sideband is used below 24 MHz, which this tuner does not reach` };
}

/** What devices said between the first frame and the last: counts and kinds, never which device. The centre is the one
 *  the program asks for, to the hertz: at 2 MS/s it leaves aircraft no room beside it, not even for the radio's clock.
 *  `least`: the gain, where nobody names one.
 *  `unfit`: no centre does at the rates of this radio. `deaf`: the program does not take what it asked for itself. */
async function devices(radio, freq, minutes, of, least) {
  const look = async (hz) => {
    await radio.go({ freq: hz, listen: 0, rate: radio.rate(2_000_000), fft: 4096, least, exact: true });
    return (await radio.frames(1))[0];
  };
  let first = await look(freq * MHZ);
  if (first.devices_need && !first.devices_need.centre) return { unfit: true };
  if (first.devices_need) first = await look(Math.round(mean(first.devices_need.centre)));
  if (first.devices_need || !first.devices) return { deaf: true };
  let last = first;
  for (const until = performance.now() + minutes * 60_000; performance.now() < until;) last = (await radio.frames(10)).at(-1);
  const now = last.devices.devices.filter((d) => of(d.protocol) && d.last >= first.t - 1);
  const kinds = {};
  for (const d of now) kinds[d.protocol] = (kinds[d.protocol] ?? 0) + 1;
  return { bursts: last.devices.bursts - first.devices.bursts, read: last.devices.read - first.devices.read, proven: now.filter((d) => d.integrity === 'passed').length,
    again: now.filter((d) => d.readings >= 2).length, sure: now.filter((d) => d.integrity === 'passed' || d.readings >= 2).length, devices: now.length, kinds, lost: last.devices.lost, minutes };
}
const UNFIT = 'not at a rate that this radio has';
async function ism(radio, on, { minutes }) {
  const n = await devices(radio, 434, minutes, (id) => id !== 'mode-s');
  if (n.unfit) return { verdict: NOTHING, why: UNFIT };
  if (n.deaf) return { verdict: WRONG, why: 'the program cannot read devices here, tuned as it asks' };
  // noise can pass for a reading once: a check that holds proves it, or the same device read again
  const verdict = n.read && n.sure ? HEARD : NOTHING;
  return { verdict, numbers: n, why: `${n.bursts} bursts, ${n.read} readings of ${n.devices} devices (${n.proven} with a check that holds, ${n.again} read more than once${n.devices && !n.sure ? ': none is proven' : ''}) of ${Object.keys(n.kinds).length} kinds in ${minutes} min` };
}
async function aircraft(radio, on, { minutes }) {
  // aircraft are weak and nothing strong is beside them: all the gain that the program offers for this radio
  const n = await devices(radio, 1090, minutes, (id) => id === 'mode-s', radio.limits.gains.find((g) => g.id === 'tuner')?.max);
  if (n.unfit) return { verdict: NOTHING, why: UNFIT };
  if (n.deaf) return { verdict: WRONG, why: 'the program cannot read aircraft here, tuned as it asks' };
  return { verdict: n.read && n.proven ? HEARD : NOTHING, numbers: n, why: `${n.read} messages whose check holds, from ${n.devices} aircraft, in ${minutes} min` };
}

/** A digital carrier as points: it is held at its symbol rate and not at another. What is sent is not read. */
async function points(radio, on, { places: { points: { places, symbols, step, width, profile } } }) {
  const held = async (hz, rate) => {
    await radio.dial(hz, { profile, parameters: { 'symbol-rate': rate } });
    const all = (await radio.frames(40, (f) => f.channel?.symbols)).slice(10).map((f) => f.channel.symbols);
    const known = (k) => { const v = all.map((s) => s[k]).filter((x) => x !== null); return v.length ? median(v) : null; };
    return { locked: round(shareOf(all, (s) => s.locked), 2), evm: known('evm'), carrier: known('carrier') };
  };
  const tried = [];
  for (const [from, to] of places) {
    for (const { hz, least } of signals(await survey(radio, { from: from * MHZ, to: to * MHZ, step, width }), 'least', 10).slice(0, 4)) {
      if (!await stays(radio, hz, width)) continue;
      const [right, off] = [await held(hz, symbols), await held(hz, Math.round(symbols * 1.15))];
      tried.push({ above: round(least), right, off, ppm: right.carrier === null ? null : round((right.carrier / hz) * 1e6 + radio.ppm, 2) });
    }
  }
  const good = tried.filter((t) => t.right.locked >= 0.7);
  if (!good.length) return { verdict: NOTHING, numbers: { carriers: tried }, why: `${tried.length} steady carriers, none held at ${symbols} symbols a second: none of this kind is on the air here` };
  const fooled = good.filter((t) => t.off.locked >= 0.3);
  if (fooled.length) return { verdict: WRONG, numbers: { carriers: tried }, why: `${fooled.length} of ${good.length} carriers are held at a wrong symbol rate too` };
  return { verdict: HEARD, numbers: { carriers: tried }, why: `${good.length} of ${tried.length} carriers held at ${symbols} symbols a second, points ${Math.round(good[0].right.evm * 100)} % from their places; none at ${Math.round(symbols * 1.15)}` };
}

const NFM = { mode: 'nfm' };
const AM = { mode: 'am' };
/** The bands of voices, each a step: its name and its bands, by name { from, to, step, width, receivers }. A list that is
 *  derived elsewhere comes in here and nowhere else; every place it names is met by the same judgement. */
const VOICES = {
  nfm: ['Narrow FM: PMR446, 2 m, 70 cm', { PMR446: band(446.00625, 446.19375, 12_500, NFM), '2 m': band(145, 145.9875, 12_500, NFM), '70 cm': band(438.5, 439.9875, 12_500, NFM) }],
  air: ['AM: the air band', { 'air band': mild(band(118, 136.975, 25_000, AM)) }],
  cb: ['CB: FM and AM', { CB: mild(band(26.965, 27.405, 10_000, { profile: 'waveglass.profile.analog.fm.citizens-band', parameters: { squelch: 4, afc: 2500 } }, AM)) }],
};
export const STEPS = {
  fm: ['Broadcast FM, stereo and RDS', fm],
  retune: ['50 retunes', retune],
  carrier: ['A steady carrier: AFC, USB and LSB', carrier],
  ...Object.fromEntries(Object.entries(VOICES).map(([id, [name, bands]]) => [id, [name, spoken(bands)]])),
  ssb: ['Sideband voices and Morse', ssb],
  ism: ['Devices at 433.92 MHz', ism],
  adsb: ['Aircraft at 1090 MHz', aircraft],
  points: ['A digital carrier as points', points],
};

/** The steps that look for narrow channels, where a clock that is 40 ppm off is a channel beside. */
const NARROW = ['carrier', ...Object.keys(VOICES), 'ssb', 'points'];

// ---- the run

/** The tuning as it can be sent back: no switch, for none was touched, and nothing the receiver does not have (null). */
export const kept = ({ switches = {}, ppm, ...params }) => {
  const known = (all) => Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== null && !(k in switches))
    .map(([k, v]) => [k, typeof v === 'object' ? known(v) : v]));
  return known(params);
};

/** The results as a table for people. */
export function table({ radio, revision, steps, stopped, lost, reopened, memory }) {
  const cell = (text) => String(text).replaceAll('|', '/').replaceAll('\n', ' ');
  return [`| Step | Verdict | What was measured |`, `|---|---|---|`, ...steps.map((s) => `| ${cell(s.name)} | ${s.verdict} | ${cell(s.why)} |`), '',
    `${radio}, revision ${revision}. Blocks lost: ${lost ?? 'not known'}; the device was opened anew ${reopened ?? '?'} times.${stopped ? ` Stopped: ${stopped}.` : ''}${memory ? ` ${memory}` : ''}`, ''].join('\n');
}
/** What the program ends with. */
export const code = ({ steps, stopped, restored = true }) => {
  if (steps.some((s) => s.verdict === WRONG)) return 1;
  if (stopped || restored !== true) return 3;
  return steps.every((s) => s.verdict === HEARD) ? 0 : 2;
};

/** Where nobody speaks: beside the frequency of aircraft, where only pulses are. */
const HUSH = 1085 * MHZ;
const MAY = 'Samples of a channel that was listened to may still be in the memory of the radio\'s program (GET /api/recording).';
/** The frequencies of the channel's samples that the program still has. */
export async function remembered(radio) {
  const ends = new AbortController();
  try {
    const res = await fetch(radio.at('/api/recording'), { signal: AbortSignal.any([radio.signals(), ends.signal]) });
    if (res.status === 404) return [];
    let text = '';
    // a tar whose first file is the description: its size stands in octal at 124
    for await (const part of res.body) {
      text += Buffer.from(part).toString('latin1');
      const size = parseInt(text.slice(124, 135), 8);
      if (text.length >= 512 + size) return JSON.parse(text.slice(512, 512 + size)).captures.map((c) => c['core:frequency']);
    }
    throw new Told('the recording ended before it said what it is');
  } finally {
    ends.abort();
  }
}
/** Listens where nobody speaks until the program's memory of the channel holds nothing else: null, or what may be there.
 *  What is received counts and not the clock, and how much it keeps is read from what is still there. Whoever comes
 *  meanwhile has the radio. */
async function hush(radio, say, hurried) {
  if (!radio.speech) return null;
  say('listens where nobody speaks, so that nothing that was heard stays in the program\'s memory (Ctrl-C leaves it out)');
  try {
    if (await radio.whose() === 'theirs') throw new Taken(radio.why);
    if (!radio.watching) await radio.watch();
    await radio.go({ freq: HUSH - BESIDE, listen: HUSH, rate: radio.rate(2_400_000), fft: 4096, mode: 'nfm', parameters: { squelch: 0 } });
    radio.flows();
    let [last, at, guest] = [-1, performance.now(), null];
    for (let look = 1; ; look++) {
      if (hurried()) return MAY;
      await after(radio.looks);
      const now = await radio.get('/api/status');
      const why = unusable(now, radio.driver, radio.own(now.radio));
      if (why && guest) {
        say(why);
        return MAY;
      }
      guest = why;
      if (now.radio.iq_seconds > last) [last, at] = [now.radio.iq_seconds, performance.now()];
      else if (performance.now() - at > radio.wait) return MAY; // nothing comes in, so nothing is overwritten
      if (look % 3) continue;
      if ((await radio.get('/api/plan')).configuration !== radio.configuration) return MAY;
      if ((await remembered(radio)).every((hz) => Math.abs(hz - HUSH) < MHZ)) {
        radio.speech = false;
        return null;
      }
    }
  } catch (why) {
    say(`the program's memory of the channel: ${words(why)}`);
    return MAY;
  }
}

/** What the owner had chosen of receivers other than the one in force, and has otherwise now: name and value. The
 *  program keeps a switch or a choice from one receiver to the next, and tells of it nowhere but in its plan. */
async function strays(radio, before) {
  const now = (await radio.get('/api/plan')).wishes ?? {};
  const usual = (k) => radio.profiles.find((p) => p.parameters?.[k])?.parameters[k].default;
  return Object.keys({ ...radio.wishes, ...now }).filter((k) => !(k in (before.parameters ?? {})) && !(k in before))
    .map((k) => [k, radio.wishes[k] ?? usual(k), now[k] ?? usual(k)]).filter(([, was, is]) => was !== undefined && !same(was, is));
}
/** The tuning of before, sent until the radio has it: true, or the names of what it did not take back, or null where the
 *  radio is somebody else's now, or false when `patience` is over. */
async function putBack(radio, before, say, patience) {
  const own = () => radio.tune(kept(before), until);
  const until = performance.now() + patience;
  // a switch and the correction were never sent, so one that stands otherwise now is somebody's or the program's own
  const unsent = (k) => k === 'switches' || k === 'ppm' || k in (before.switches ?? {});
  let whole = true;
  for (let pause = 200; ; pause = Math.min(pause * 2, 5000)) {
    try {
      await radio.meet();
      if (await radio.whose() === 'theirs') throw new Taken(radio.why);
      const { freq, listen, rate, mode } = before;
      await (whole ? own() : radio.tune(kept({ freq, listen, rate, mode }), until));
      if (!radio.profiles.length) radio.profiles = (await radio.get('/api/profiles')).profiles;
      const astray = whole ? await strays(radio, before) : [];
      for (const [k, was] of astray) {
        // only a receiver that has it takes it
        await radio.tune({ profile: radio.profiles.find((p) => p.parameters?.[k])?.id, parameters: { [k]: was } }, until).catch((why) => { if (!why.final) throw why; });
      }
      if (astray.length) await own();
      const other = [...Object.keys(before).filter((k) => !unsent(k) && !same(before[k], radio.shown[k])), ...(astray.length ? await strays(radio, before) : []).map(([k]) => k)];
      say(other.length ? `its tuning is back, but for: ${other.join(', ')}` : 'its tuning is back');
      // the correction is the program's to know, and every frequency stands beside its place without it
      const { ppm } = await radio.get('/api/params').catch(() => before);
      if (ppm !== before.ppm) {
        const now = await radio.get('/api/status').catch(() => null);
        const why = now && (now.radio.crystal?.error ? ': the program could not read or keep it' : ': a program that began again learns it as the device is opened');
        say(`the correction for its crystal is now ${ppm} ppm, it was ${before.ppm}${why ?? ''}`);
      }
      return other.length ? other.join(', ') : true;
    } catch (why) {
      say(`its tuning is not back yet: ${words(why)}`);
      if (why instanceof Taken) return null;
      if (why instanceof Refused || (why.final && !whole)) return false;
      if (why.final) whole = false; // the whole is not taken: the frequency at least
    }
    if (performance.now() + pause > until) return false;
    await after(pause);
  }
}
/** Lets go of the radio: nothing of what was heard stays, and its tuning is back. */
async function leave(radio, before, { say, signal, hurry, patience, guest, theirs }) {
  radio.free();
  // the first word that comes from now on is about the listening: the tuning is put back whoever says what
  const told = signal?.aborted;
  const hurried = () => Boolean(hurry?.aborted || (!told && signal?.aborted));
  if (theirs) return { restored: null, memory: radio.speech ? MAY : null };
  if (!radio.touched) return { restored: true, memory: null };
  const memory = guest ? (radio.speech ? MAY : null) : await hush(radio, say, hurried);
  radio.watching = false;
  return { restored: await putBack(radio, before, say, patience), memory };
}

/** Writes the tuning of before, and what is needed to know our own again, into a file: whole or not at all. */
const written = (file, before) => ({ url, driver, id, named, who, configuration, shown, knows, sent, speech, touched, wishes }) => {
  writeFileSync(`${file}.part`, JSON.stringify({ url, driver, id, named, who, configuration, shown, knows, sent, speech, touched, wishes, before }));
  renameSync(`${file}.part`, file);
};
/** What becomes of that file: gone once the tuning is back whole; there for one more try where the radio did not take
 *  it; and kept under another name where it was left to somebody or is not whole, for it is the only record. */
function settled(file, restored, say) {
  if (restored === true) rmSync(file, { force: true });
  if (restored === true || restored === false) return;
  let n = 1;
  const aside = () => file.replace(/(\.json)?$/, `.kept-${n}.json`);
  while (existsSync(aside())) n++;
  renameSync(file, aside());
  say(`its tuning of before the run is kept in ${aside()}`);
}
/** What such a file says. One that says nothing is named, with what to do: nobody else can know whose tuning it was. */
function recorded(file) {
  if (!existsSync(file)) throw new Refused(`there is no file ${file}: --restore takes the one that the run named`);
  try {
    const left = JSON.parse(readFileSync(file, 'utf8'));
    if (!URL.canParse(left.url) || !left.before || !left.driver) throw new Told('it is not whole');
    return left;
  } catch (why) {
    throw new Refused(`${file} is not the record of a tuning (${words(why)}): see that the radio it was for has the tuning you want, then delete that file`);
  }
}
/** The files of runs that did not put a tuning back, wherever each was told to write: `state` has a line for each, which
 *  goes here once its file is gone. */
const lefts = (state) => (existsSync(state) ? readdirSync(state) : []).map((name) => ({ note: join(state, name), file: readFileSync(join(state, name), 'utf8') }))
  .filter(({ note, file }) => existsSync(file) || rmSync(note, { force: true }));

/** Puts back the tuning of a run that could not do it itself, by its file alone. */
export async function restore(file, { say = () => {}, patience = 300_000, leaves = LINGERS, signal, hurry, state, ...how } = {}) {
  const { before, ...left } = recorded(file);
  const radio = Object.assign(new Radio(left.url, { ...how, driver: left.driver }), left, { profiles: [] });
  const asked = () => radio.meet().then(() => radio.get('/api/status')).catch(() => null);
  const no = (now) => (now ? unusable(now, left.driver) : 'the radio does not answer yet');
  let status = await asked();
  if (no(status)) {
    await after(leaves); // the streams of the run that was killed are counted for a while
    status = await asked();
  }
  const guest = no(status);
  if (guest) say(`${guest}: only its tuning is put back`);
  radio.limits = status?.limits;
  const { restored, memory } = await leave(radio, before, { say, signal, hurry, patience, guest });
  radio.closes?.abort();
  settled(file, restored, say);
  if (state) lefts(state);
  if (memory) say(memory);
  return restored;
}

/** Runs the steps on the radio at `url` and puts its tuning back. */
export async function run({ url, sim = false, steps = Object.keys(STEPS), minutes = 3, say = () => {}, signal, hurry, table: all = STEPS, leaves = LINGERS, patience = 300_000, file, state, each = () => {}, ...how }) {
  const driver = sim ? 'sim' : 'rtlsdr';
  if (file && existsSync(file)) throw new Refused(`a run before this one did not put the tuning back: node test/real-radio.mjs --restore ${file}`);
  const radio = new Radio(url, { ...how, driver, signal });
  await radio.meet();
  // also one that wrote elsewhere: what the radio has now would be taken for its owner's
  for (const left of state ? lefts(state) : []) {
    const one = recorded(left.file);
    if (new URL(one.url).host === new URL(url).host || same(one.who, radio.who)) throw new Refused(`a run before this one did not put the tuning back: node test/real-radio.mjs --restore ${left.file}`);
  }
  // a program that began again between two steps is met again, and one that is away is waited for
  const asked = async () => {
    for (const until = performance.now() + radio.away; ;) {
      try {
        await radio.meet();
        return await radio.get('/api/status');
      } catch (why) {
        if (why instanceof Refused || radio.halted.signal.aborted || !radio.touched || performance.now() > until) throw why;
      }
      await after(200);
    }
  };
  const usable = async () => {
    let now = await asked();
    // whoever just left is counted for a moment more, this suite's own listening too
    if (/uses the radio/.test(unusable(now, driver, radio.own(now.radio)))) {
      await after(leaves);
      now = await asked();
    }
    const no = unusable(now, driver, radio.own(now.radio));
    if (no) throw new Refused(no);
    return now;
  };
  const status = await usable();
  if (status.tune_needs_token && !how.token) throw new Refused('the radio wants its key before it is tuned: WAVEGLASS_TOKEN');
  const plan = await radio.ask('/api/plan');
  if (plan.code !== 200 || !Number.isInteger(plan.said.configuration)) throw new Refused('this program does not number its tunings: it is older than this suite');
  Object.assign(radio, { limits: status.limits, profiles: (await radio.get('/api/profiles')).profiles, configuration: plan.said.configuration });
  const done = { radio: sim ? 'Simulated radio' : 'RTL-SDR', revision: /^([0-9a-f]{40}|dev)$/.test(status.revision) ? status.revision : 'not known', minutes, steps: [], stopped: null };
  let before;
  try {
    // it is watched before its tuning is taken for its owner's, so of two runs at once each sees the other, and neither tunes
    radio.shown = await radio.get('/api/params');
    await radio.watch();
    await radio.frames(1);
    await usable();
    radio.wishes = (await radio.get('/api/plan')).wishes ?? {};
    if (await radio.whose() === 'theirs') throw new Taken(radio.why);
    before = radio.shown;
    const back = await radio.ask('/api/plan', kept(before));
    if (back.code !== 200) throw new Refused(`the radio would not take its own tuning back (${back.code}): it is not touched`);
    say('the program\'s memory of the channel (GET /api/recording) is overwritten as soon as a step listens: what was listened to last before the run goes too');
    if (file) {
      radio.keep = written(file, before);
      radio.keep(radio);
      if (state) {
        mkdirSync(state, { recursive: true });
        writeFileSync(join(state, `${Date.now()}-${process.pid}`), resolve(file));
      }
      say(`its tuning is put back at the end; were this program killed: node test/real-radio.mjs --restore ${file}`);
    }
  } catch (why) {
    radio.closes?.abort();
    throw why;
  }
  const [on, guarded] = [{}, radio.guards()];
  let theirs = false;
  try {
    let since = null;
    for (const id of steps) {
      const [name, step] = all[id];
      say(`${name} …`);
      let said;
      try {
        if (NARROW.includes(id) && on.clock === undefined) await measured(radio, on);
        said = await step(radio, on, { minutes, places: PLACES[driver] });
        if (NARROW.includes(id) && on.clock === null) said.why += '; how far the radio\'s clock is off is not known, so a narrow channel may have been missed';
      } catch (why) {
        if (why instanceof Refused || why instanceof Away || radio.halted.signal.aborted) throw why;
        said = { verdict: WRONG, why: words(why) };
      }
      done.steps.push({ id, name, ...said });
      say(`${name}: ${said.verdict}. ${said.why}`);
      if (said.verdict === WRONG && said.numbers) say(`${name}, its numbers: ${JSON.stringify(said.numbers)}`);
      // what a step found is kept as it ends: the run may be killed, or go on for long
      try { each({ ...done, stopped: 'not at its end yet' }); } catch (why) { say(`the file of the results: ${words(why)}`); }
      const now = await usable();
      since ??= now.radio.since;
      Object.assign(done, { lost: now.radio.overflows, reopened: (done.reopened ?? 0) + (now.radio.since === since ? 0 : 1) });
      since = now.radio.since;
    }
  } catch (why) {
    const told = signal?.aborted;
    done.stopped = told ? `it was told to stop${signal.reason?.broke ? ` (${words(signal.reason)})` : ''}` : words(why);
    theirs = why instanceof Taken;
    if (!(why instanceof Refused) && !told) done.steps.push({ id: 'run', name: 'The run', verdict: WRONG, why: words(why) });
  }
  // what stands in the file is enough when the disk is full: that must not keep the radio
  const keep = radio.keep;
  radio.keep = (now) => { try { keep(now); } catch (why) { say(`the file of its tuning: ${words(why)}`); } };
  const guest = Boolean(radio.guest) || /uses the radio/.test(done.stopped);
  Object.assign(done, await leave(radio, before, { say, signal, hurry, patience, guest, theirs }));
  radio.closes.abort();
  await guarded;
  if (file) settled(file, done.restored, say);
  if (state) lefts(state);
  if (done.memory) say(done.memory);
  if (done.restored === false) done.steps.push({ id: 'restore', name: 'The tuning put back', verdict: WRONG, why: 'the radio did not take its tuning back: see the lines above' });
  if (typeof done.restored === 'string') done.steps.push({ id: 'restore', name: 'The tuning put back', verdict: WRONG, why: `all but ${done.restored}` });
  return done;
}

/** The words of the command line. */
export function options(argv, env) {
  const flag = (name, otherwise) => { const i = argv.indexOf(`--${name}`); return i < 0 ? otherwise : argv[i + 1]; };
  const sim = argv.includes('--sim');
  const means = () => { try { meant('this suite', env); } catch (why) { throw new Told(why.message); } };
  if (!sim) means();
  const token = env.WAVEGLASS_TOKEN ?? '';
  if (argv.includes('--restore')) {
    const left = flag('restore');
    if (!left) throw new Told('--restore names the file of the tuning');
    // which radio is opened is what the file says, not --sim
    if (recorded(left).driver !== 'sim') means();
    return { left, token };
  }
  const steps = flag('steps', Object.keys(STEPS).join(',')).split(',');
  const unknown = steps.find((s) => !(s in STEPS));
  if (unknown !== undefined) throw new Told(`there is no step ${unknown}: ${Object.keys(STEPS).join(', ')}`);
  const url = flag('url');
  if (!url) throw new Told('--url names the radio, such as http://127.0.0.1:8073');
  const [minutes, gain] = [Number(flag('minutes', 3)), flag('gain')];
  if (!(minutes > 0 && minutes <= 60)) throw new Told('--minutes is how long each step listens, its bands together, up to 60');
  return { url, sim, steps, minutes, token, gain: gain === undefined ? undefined : Number(gain), out: flag('out', 'test/.out') };
}

/** The program: its exit code. */
export async function main(argv, env, { say: tell = console.log, on = process, state = join(env.XDG_STATE_HOME ?? join(homedir(), '.local/state'), 'waveglass/real-radio'), ...how } = {}) {
  const [stops, hurries] = [new AbortController(), new AbortController()];
  // the first word ends the steps, a second one, or the first in the ending, what is only courtesy; none ends the
  // putting back
  const stop = () => (stops.signal.aborted ? hurries : stops).abort(new Told('stopped'));
  const broke = (why) => stops.abort(Object.assign(new Told(words(why)), { broke: true }));
  const signs = Object.entries({ SIGINT: stop, SIGTERM: stop, SIGHUP: stop, SIGQUIT: stop, uncaughtException: broke, unhandledRejection: broke });
  signs.forEach(([w, f]) => on.on(w, f));
  // a terminal that is gone is no reason to leave the radio as it is
  const gone = () => {};
  on.stdout?.on('error', gone);
  const say = (text) => { try { tell(text); } catch { gone(); } };
  try {
    const { out, left, ...asked } = options(argv, env);
    if (left) {
      const restored = await restore(left, { ...how, ...asked, say, signal: stops.signal, hurry: hurries.signal, state });
      if (restored === false) say(`the radio did not take it: once more with --restore ${left}`);
      if (restored === null) return 3;
      return restored === true ? 0 : 1;
    }
    mkdirSync(out, { recursive: true });
    const each = (done) => {
      writeFileSync(join(out, 'real-radio.json'), `${JSON.stringify(done, null, 1)}\n`);
      writeFileSync(join(out, 'real-radio.md'), table(done));
    };
    const done = await run({ ...how, ...asked, say, each, signal: stops.signal, hurry: hurries.signal, state, file: join(out, 'real-radio.tuning.json') });
    each(done);
    say(`\n${table(done)}`);
    return code(done);
  } catch (why) {
    say(words(why));
    return 3;
  } finally {
    signs.forEach(([w, f]) => on.off(w, f));
    on.stdout?.off('error', gone);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2), process.env);

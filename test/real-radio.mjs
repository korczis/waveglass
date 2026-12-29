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
// 3: the radio was not used, or was let go of: it is no RTL-SDR, its antenna has a voltage, somebody uses it.
//
// It is somebody's radio. It is refused while anybody reads it; its tuning is put back at the end, also after a failure
// or Ctrl-C; and every tuning names the one before it (`expect`), so whoever tunes meanwhile keeps what they tuned.
// What is heard is judged in memory and never written. The results name no frequency, station, sensor or aircraft:
// which ones are strong says where the radio stands.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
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

/** The radio may not be used, or no longer: nothing is wrong with it. */
export class Refused extends Error {}
/** Somebody else tuned: the radio is theirs, and nothing is put back over it. */
export class Taken extends Refused {}

const TAKEN = 'somebody else tuned the radio: it is left to them';

const mean = (all) => all.reduce((a, b) => a + b, 0) / all.length;
const quantile = (all, q) => [...all].sort((a, b) => a - b)[Math.floor((all.length - 1) * q)];
const median = (all) => quantile(all, 0.5);
const dB = (power) => 10 * Math.log10(Math.max(power, 1e-20));
const power = (db) => 10 ** (db / 10);
const round = (x, digits = 1) => Number(x.toFixed(digits));
const shareOf = (all, is) => (all.length ? all.filter(is).length / all.length : 0);

// ---- what is heard, judged in memory

/** The power of each frequency of a block of 2^n samples, up to half their rate. */
export function spectrum(block) {
  const n = block.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = block[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos((2 * Math.PI * k) / size), -Math.sin((2 * Math.PI * k) / size)];
      for (let a = k; a < n; a += size) {
        const b = a + size / 2;
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        [re[b], im[b], re[a], im[a]] = [re[a] - x, im[a] - y, re[a] + x, im[a] + y];
      }
    }
  }
  return Array.from({ length: n / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2);
}

const BLOCK = 4096;
const BANDS = Array.from({ length: 13 }, (_, i) => 200 * 10 ** (i / 10)); // 200 to 3170 Hz, ten to the decade

/** What sound (left and right, 16 bit, 48 kHz) is like: its level, how it comes and goes, its shape and its strongest tone. */
export function likeness(pcm) {
  const mono = Array.from({ length: pcm.length >> 1 }, (_, i) => (pcm[2 * i] + pcm[2 * i + 1]) / 65536);
  const levels = [];
  for (let i = 0; i + 960 <= mono.length; i += 960) levels.push(Math.max(dB(mean(mono.slice(i, i + 960).map((x) => x * x))), -90));
  const sum = new Array(BLOCK / 2).fill(0);
  for (let i = 0; i + BLOCK <= mono.length; i += BLOCK) spectrum(mono.slice(i, i + BLOCK)).forEach((p, k) => { sum[k] += p; });
  if (!levels.length) return { level: -90, audible: 0, swing: 0, shape: BANDS.slice(1).map(() => 0), tone: 0, share: 0 };
  const bin = 48_000 / BLOCK;
  const within = (from, to) => sum.slice(Math.ceil(from / bin), Math.ceil(to / bin));
  const bands = BANDS.slice(1).map((to, i) => dB(mean(within(BANDS[i], to))));
  const top = Math.max(...bands);
  const kept = bands.map((b) => Math.max(b - top, -40));
  const tone = sum.indexOf(Math.max(...sum.slice(Math.ceil(100 / bin)))) * bin;
  const all = within(60, 24_000).reduce((a, b) => a + b, 0);
  return {
    level: dB(mean(levels.map(power))), audible: shareOf(levels, (l) => l > -70), swing: Math.sqrt(mean(levels.map((l) => (l - mean(levels)) ** 2))),
    shape: kept.map((b) => b - mean(kept)), tone, share: all ? within(tone - 60, tone + 60).reduce((a, b) => a + b, 0) / all : 0,
  };
}
/** How far two sounds lie apart in shape, dB. */
const apart = (a, b) => Math.sqrt(mean(a.shape.map((x, i) => (x - b.shape[i]) ** 2)));
/** Whether something is said, played or sent, and not the noise of an empty channel. */
export const isSound = (s, noise) => s.level > -60 && (apart(s, noise) >= 5 || s.swing >= noise.swing + 3);

/** How far the carrier of a channel lies from its middle, Hz: the turns it made, over the time. What modulates it takes it as far to one side as to the other. */
export function offset(iq) {
  let turned = 0;
  for (let i = 2; i + 1 < iq.length; i += 2) {
    turned += Math.atan2(iq[i + 1] * iq[i - 2] - iq[i] * iq[i - 1], iq[i] * iq[i - 2] + iq[i + 1] * iq[i - 1]);
  }
  return (turned / (2 * Math.PI) / (iq.length / 2 - 1)) * IQ_RATE;
}

// ---- the radio

/** One radio over its HTTP API, tuned by one who knows which tuning is its own. */
export class Radio {
  constructor(url, { token = '', signal, wait = 15_000, settle = 500, gain } = {}) {
    // `ppm`: how far its own clock is off, once broadcasting has told. Every frequency here is the one on the air.
    Object.assign(this, { url, token, signal, wait, settle, gain, ppm: 0, configuration: null, seen: [], waiting: null, over: null });
  }

  signals(ms = this.wait) {
    return AbortSignal.any([AbortSignal.timeout(ms), ...(this.signal ? [this.signal] : [])]);
  }
  async ask(path, body, signal = this.signals()) {
    const headers = { ...(body && { 'content-type': 'application/json' }), ...(body && this.token && { authorization: `Bearer ${this.token}` }) };
    const res = await fetch(new URL(path, this.url), { signal, headers, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    return { code: res.status, said: await res.json() };
  }
  async get(path) {
    const { code, said } = await this.ask(path);
    if (code !== 200) throw new Error(`${path} answers ${code}: ${said.error}`);
    return said;
  }

  /** Tunes it, if it still has the tuning it was given last; the number of the new one. */
  async tune(update, signal) {
    for (let again = 0; ; again++) {
      const { code, said } = await this.ask('/api/tune', { ...update, expect: this.configuration }, signal);
      if (code === 200) return ++this.configuration;
      if (code === 409) throw new Taken(TAKEN);
      if (code !== 429 || again === 9) throw new Error(`a tuning is refused with ${code}: ${said.error}`);
      await new Promise((r) => { setTimeout(r, 300); });
    }
  }

  /** The frames of one connection, kept open so that the device stays open between the steps. */
  async watch() {
    this.closes = new AbortController();
    const signal = AbortSignal.any([this.closes.signal, ...(this.signal ? [this.signal] : [])]);
    const res = await fetch(new URL('/api/stream', this.url), { signal });
    const read = async () => {
      let text = '';
      const words = new TextDecoder();
      for await (const part of res.body) {
        const events = (text + words.decode(part, { stream: true })).split('\n\n');
        text = events.pop();
        for (const event of events.filter((e) => e.startsWith('data: '))) this.comes(JSON.parse(event.slice(6)));
      }
      throw new Error('the radio ended its stream of frames');
    };
    read().catch((why) => { this.over = why; this.waiting?.(); });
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
      for (const f of this.seen.splice(0)) {
        if (f.configuration > this.configuration) throw new Taken(TAKEN);
        if (f.configuration < this.configuration) continue; // sent before the tuning
        if (f.error) throw new Error(`the radio says: ${f.error}`);
        if (is(f)) got.push(f);
      }
      if (got.length >= count) return got;
      if (this.over) throw this.over;
      if (performance.now() > until) throw new Error(`${got.length} of ${count} frames came in time`);
      await new Promise((r) => { this.waiting = r; setTimeout(r, 500).unref(); });
      this.waiting = null;
    }
  }

  /** So many seconds of sound, or of the channel's IQ: pairs of 16-bit numbers. */
  async samples(path, seconds, perSecond) {
    const [parts, need] = [[], Math.round(seconds * perSecond) * 2];
    const ends = new AbortController();
    const res = await fetch(new URL(path, this.url), { signal: AbortSignal.any([this.signals(this.wait + seconds * 2000), ends.signal]) });
    let bytes = 0;
    for await (const part of res.body) {
      parts.push(part);
      if ((bytes += part.length) >= need) break;
    }
    ends.abort();
    if (bytes < need) throw new Error(`${path} ended early`);
    const all = Buffer.concat(parts);
    return Int16Array.from({ length: need / 2 }, (_, i) => all.readInt16LE(2 * i));
  }

  /** What a receiver makes of a channel: its frames and its sound, once it has settled. */
  async hear(hz, receiver, seconds = 4) {
    const began = await this.dial(hz, receiver);
    const skipped = this.settle / 1000;
    const pcm = await this.samples('/api/audio', seconds + skipped, 48_000);
    // a frame tells of the channel only while somebody listens to it: these are the ones that came meanwhile
    const frames = await this.frames(1, (f) => f.channel && f.came > began + this.settle);
    const channel = frames.map((f) => f.channel);
    return { frames, channel, open: shareOf(channel, (c) => c.open === true), sound: likeness(pcm.subarray(skipped * 96_000)) };
  }
  /** The dial on `hz`, with the centre beside it. */
  async dial(hz, receiver, rate = this.rate(2_400_000)) {
    await this.go({ freq: hz - BESIDE, listen: hz, rate, fft: 4096, ...receiver });
    return performance.now();
  }
  /** A tuning of the suite's own, with a gain (broadcasting is strong, everything else is not) and with every
   *  parameter named: the program keeps those that nobody names, so a squelch opened before would stay open. */
  go({ parameters, freq, listen, ...update }) {
    const tuner = this.gain ?? (update.mode === 'wfm' ? 30 : 40);
    const receiver = this.profiles.find((p) => p.id === update.profile || p.aliases?.includes(update.mode));
    const usual = Object.fromEntries(Object.entries(receiver?.parameters ?? {}).map(([name, p]) => [name, p.default]));
    const shown = (hz) => Math.round(hz * (1 + this.ppm / 1e6));
    return this.tune({ freq: shown(freq), listen: shown(listen), ...update, ...(receiver && { parameters: { ...usual, ...parameters } }), ...(this.limits.gains.some((g) => g.id === 'tuner') && { gains: { tuner } }) });
  }
  /** The rate it has that is nearest to `want`. */
  rate(want) {
    return this.limits.rates.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  }
}

/** Why this radio is not to be used now; nothing where it may be. `ours` is how many streams of it are our own. */
export function unusable(status, driver, ours = 0) {
  const { radio = {}, params = {}, limits = {} } = status;
  if (status.driver?.id !== driver) return `the radio is ${status.driver?.id ?? 'unnamed'}, and this suite is for ${driver}`;
  const powered = (limits.switches ?? []).filter((s) => (s.powers_antenna ?? s.id === 'biastee') && params.switches?.[s.id] !== false);
  if (powered.length) return `${powered[0].label}: it is not said to be off, and nothing is received with a voltage on the antenna`;
  if (status.job) return `the radio works for a job (${status.job.kind}): its owner stops it first`;
  const here = ['viewers', 'listeners', 'iq_listeners'].reduce((n, k) => n + (radio[k] ?? 0), 0);
  return here > ours ? `somebody uses the radio now (${here - ours}): it is theirs` : null;
}

// ---- looking for signals

const FM = { mode: 'wfm' };
const level = (frame, hz, width) => {
  const step = frame.rate / frame.db.length;
  const at = (x) => Math.round((x - frame.freq) / step + frame.db.length / 2);
  return dB(mean(frame.db.slice(Math.max(0, at(hz - width / 2)), at(hz + width / 2) + 1).map(power)));
};
/** The noise floor of a frame at `hz`: straight between the places it is given for. */
const floor = (frame, hz) => {
  const x = Math.min(Math.max((hz - frame.freq) / frame.rate + 0.5, 0), 1) * (frame.floors.length - 1);
  const i = Math.min(Math.floor(x), frame.floors.length - 2);
  return frame.floors[i] + (x - i) * (frame.floors[i + 1] - frame.floors[i]);
};

/** Every channel from `from` to `to`, `step` apart: its level over the floor on average, at its least and at its most. */
export async function survey(radio, { from, to, step, width, count = 10, ...tuning }) {
  const rate = radio.rate(2_400_000);
  const channels = [];
  for (let low = from; low <= to; low += Math.floor((2 * USED * rate) / step) * step) {
    await radio.go({ freq: Math.round(low + USED * rate), listen: 0, rate, fft: 4096, ...tuning });
    const frames = await radio.frames(count);
    for (let hz = low; hz <= to && hz < low + Math.floor((2 * USED * rate) / step) * step; hz += step) {
      const above = frames.map((f) => level(f, hz, width) - floor(f, hz));
      channels.push({ hz, above: dB(mean(above.map(power))), least: Math.min(...above), most: Math.max(...above),
        // a row of lines, or what the radio itself leaves in the middle of its band
        interference: frames.at(-1).peaks.some((p) => p.interference && Math.abs(p.hz - hz) < step / 2)
          || (radio.limits.dc_spike && Math.abs(hz - frames[0].freq) < (step + width) / 2) });
    }
  }
  return channels;
}
/** The channels a signal stands in: stronger than both neighbours, no row of interference and no multiple of the radio's clock. */
export const signals = (channels, by, least) => channels.filter((c, i) => c[by] >= least && !c.interference
  && c[by] >= (channels[i - 1]?.[by] ?? -99) && c[by] > (channels[i + 1]?.[by] ?? -99)
  && Math.abs(c.hz - Math.round(c.hz / CLOCK_HZ) * CLOCK_HZ) > 5000).sort((a, b) => b[by] - a[by]);
/** The channel where the least was ever received, its neighbours among it. */
export const emptiest = (channels) => channels.slice(1, -1).reduce((best, c, i) => {
  const most = Math.max(channels[i].most, c.most, channels[i + 2].most);
  return most < best.most ? { hz: c.hz, most } : best;
}, { hz: channels[0].hz, most: Infinity });

// ---- the steps

/** Where each kind of signal is looked for. The simulated radio has two of them elsewhere. */
export const PLACES = {
  rtlsdr: {
    // beacons of aviation: always on the air, on their frequency, 50 kHz apart
    carrier: { from: 108 * MHZ, to: 117.95 * MHZ, step: 50_000, width: 6000 },
    // the downlinks of networks that may be TETRA; what is sent is not read
    points: { places: [[390, 395], [420, 430]], symbols: 18_000, step: 25_000, width: 16_000, profile: 'waveglass.profile.symbols.dqpsk-pi4' },
  },
  sim: {
    carrier: { from: 144.5 * MHZ, to: 145 * MHZ, step: 50_000, width: 6000 },
    points: { places: [[1296, 1296.5]], symbols: 4800, step: 25_000, width: 4000, profile: 'waveglass.profile.symbols.qpsk' },
  },
};

async function fm(radio, on) {
  radio.ppm = 0;
  const channels = await survey(radio, { from: 87.5 * MHZ, to: 108 * MHZ, step: 100_000, width: 150_000, ...FM });
  const found = signals(channels, 'above', 15).slice(0, 5);
  Object.assign(on, { station: found[0], empty: emptiest(channels) });
  // there is no place without broadcasting: a silent band is an antenna that is not there
  if (!found.length) return { verdict: WRONG, why: 'no broadcast station at all: is an antenna connected?' };
  const noise = (await radio.hear(on.empty.hz, FM)).sound;
  const stations = [];
  for (const { hz, above } of found) {
    const { channel, sound } = await radio.hear(hz, FM, 6);
    const last = channel.at(-1);
    const ppm = (offset(await radio.samples('/api/iq', 3, IQ_RATE)) / hz) * 1e6;
    stations.push({ above: round(above), snr: round(median(channel.map((c) => c.snr))), pilot: median(channel.map((c) => c.pilot)) > 0, rds: Boolean(last.rds?.pi), name: Boolean(last.rds?.ps?.trim()),
      sound: isSound(sound, noise), level: round(sound.level), swing: round(sound.swing), ppm: round(ppm, 2) });
  }
  const good = stations.filter((s) => s.sound && s.snr >= 15);
  const numbers = { stations, ppm: good.length ? round(median(good.map((s) => s.ppm)), 2) : null };
  const count = (k) => good.filter((s) => s[k]).length;
  if (good.length * 2 < stations.length) return { verdict: WRONG, numbers, why: `${stations.length} stations stand in the spectrum and ${good.length} are heard` };
  if (!count('pilot') || !count('rds')) return { verdict: WRONG, numbers, why: `${good.length} stations are heard, ${count('pilot')} in stereo and ${count('rds')} with RDS` };
  if (Math.abs(numbers.ppm) > 100) return { verdict: WRONG, numbers, why: 'the carriers lie more than 100 ppm off' };
  radio.ppm = numbers.ppm; // the narrow channels of the later steps are met by it
  return { verdict: HEARD, numbers, why: `${good.length} of ${stations.length} stations heard, ${count('pilot')} in stereo, ${count('rds')} with RDS, ${count('name')} with a name; ${numbers.ppm} ppm off` };
}

/** Fifty times from the strongest station to an empty place and back: whose samples does the first frame hold? */
async function retune(radio, on) {
  if (!on.station) await fm(radio, on);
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
    const from = performance.now();
    await go(p);
    const [first] = await radio.frames(1);
    took.push(first.came - from);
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
  const off = (hz, shown) => round((shown / hz) * 1e6 + radio.ppm, 2);
  const found = signals(await survey(radio, places.carrier), 'least', 12).slice(0, 3);
  if (!found.length) return { verdict: NOTHING, why: 'no steady carrier to measure by' };
  const tried = [];
  for (const { hz, least } of found) {
    const follow = async (by) => {
      const { channel } = await radio.hear(hz + by, { mode: 'nfm', parameters: { afc: 2500 } }, 2);
      return median(channel.map((c) => c.moved));
    };
    const [above, below] = [await follow(1000), await follow(-1000)];
    const tone = async (mode, by) => {
      const { sound } = await radio.hear(hz + by, { mode }, 2);
      return power(sound.level) * (Math.abs(sound.tone - 1000) < 250 ? sound.share : 0);
    };
    // the dial 1 kHz under the carrier: the upper sideband has a tone of 1 kHz, the lower one none; and over it the other way
    const [usb, lsbOff, lsb, usbOff] = [await tone('usb', -1000), await tone('lsb', -1000), await tone('lsb', 1000), await tone('usb', 1000)];
    const [upper, lower] = [dB(usb) - dB(Math.max(lsbOff, 1e-9)), dB(lsb) - dB(Math.max(usbOff, 1e-9))];
    const one = { above: round(least), followed: Math.round(below - above), upper: round(upper), lower: round(lower), ppm: off(hz, (above + below) / 2) };
    tried.push({ ...one, holds: Math.abs(one.followed - 2000) <= 300 && usb > 1e-6 && lsb > 1e-6 && upper >= 15 && lower >= 15 });
  }
  const good = tried.find((t) => t.holds);
  if (!good) return { verdict: WRONG, numbers: { carriers: tried }, why: `${tried.length} steady carriers, and none is followed and told apart by its sidebands` };
  return { verdict: HEARD, numbers: { carriers: tried }, why: `a dial moved by 2000 Hz is followed by ${good.followed}; the other sideband is ${good.upper} and ${good.lower} dB weaker; ${good.ppm} ppm off` };
}

/** Voices in a band of channels: an empty one is silent, and one where somebody sends opens. */
async function voices(radio, band, receivers, minutes) {
  const channels = await survey(radio, { ...band, count: 15 });
  const empty = emptiest(channels);
  const refs = [];
  const says = { audible: 0, signals: 0, opened: 0, sound: 0, tones: 0, carriers: 0, voice: 0 };
  for (const receiver of receivers) {
    const shut = await radio.hear(empty.hz, receiver);
    says.audible = Math.max(says.audible, round(shut.sound.audible, 3));
    // somebody may begin to speak there: their signal is in the same frames
    const signal = Math.max(...shut.frames.map((f) => level(f, empty.hz, band.width) - floor(f, empty.hz)));
    if (shut.sound.audible > 0.1 && signal < 6) return { ...says, wrong: `an empty channel is heard ${Math.round(100 * shut.sound.audible)} % of the time through its squelch` };
    const noise = await radio.hear(empty.hz, { ...receiver, parameters: { squelch: 0 } }, 2);
    if (noise.sound.level < -60) return { ...says, wrong: 'an open channel gives no noise: no sound comes through at all' };
    refs.push(noise.sound);
  }
  const heard = new Map();
  for (const until = performance.now() + minutes * 60_000; ;) {
    const now = signals(await survey(radio, band), 'most', 12).filter((c) => (heard.get(c.hz) ?? 0) < 2).slice(0, 3);
    for (const c of now) {
      if (!heard.has(c.hz)) says.signals++;
      heard.set(c.hz, (heard.get(c.hz) ?? 0) + 1);
      for (const [i, receiver] of receivers.entries()) {
        const h = await radio.hear(c.hz, receiver);
        if (h.open < 0.2) continue;
        says.opened++;
        if (h.channel.some((x) => x.tone)) says.tones++;
        if (!isSound(h.sound, refs[i])) { says.carriers++; continue; }
        says.sound++;
        if (h.sound.swing >= 4) says.voice++;
        break;
      }
    }
    if (says.sound || performance.now() > until) return says;
  }
}
/** The voices of several bands as one step. */
const spoken = (bands) => async (radio, on, { minutes }) => {
  const numbers = {};
  for (const [name, { receivers, ...band }] of Object.entries(bands)) numbers[name] = await voices(radio, band, receivers, minutes / 3);
  const all = Object.entries(numbers);
  const wrong = all.find(([, n]) => n.wrong);
  if (wrong) return { verdict: WRONG, numbers, why: `${wrong[0]}: ${wrong[1].wrong}` };
  const why = all.map(([name, n]) => `${name}: ${n.signals} signals, ${n.opened} opened the squelch, ${n.sound} with sound, ${n.voice} of it varying as speech does${n.tones ? `, ${n.tones} with a CTCSS tone` : ''}`).join('; ');
  return { verdict: all.some(([, n]) => n.sound) ? HEARD : NOTHING, numbers, why: `an empty channel was heard ${round(100 * Math.max(...all.map(([, n]) => n.audible)))} % of the time at most; ${why}` };
};
const voice = (from, to, step, ...receivers) => ({ from: from * MHZ, to: to * MHZ, step, width: 7000, receivers });

/** A sideband has no squelch: what is heard is held against an empty place. A steady tone is a bare carrier. */
async function ssb(radio) {
  const numbers = {};
  for (const [name, from, to] of [['10 m', 28.2, 28.6], ['2 m', 144.05, 144.4], ['70 cm', 432.05, 432.4]]) {
    const channels = await survey(radio, { from: from * MHZ, to: to * MHZ, step: 3000, width: 2500, count: 20 });
    const noise = (await radio.hear(emptiest(channels).hz, { mode: 'usb' })).sound;
    const found = signals(channels, 'most', 10).slice(0, 3);
    let sound = 0;
    for (const { hz } of found) {
      const s = (await radio.hear(hz - 1500, { mode: 'usb' })).sound;
      if (isSound(s, noise) && s.swing >= noise.swing + 3) sound++;
    }
    numbers[name] = { signals: found.length, sound, noise: round(noise.level) };
  }
  const all = Object.entries(numbers);
  if (all.every(([, n]) => n.noise < -80)) return { verdict: WRONG, numbers, why: 'not even noise is heard: no sound comes through at all' };
  return { verdict: all.some(([, n]) => n.sound) ? HEARD : NOTHING, numbers,
    why: `${all.map(([name, n]) => `${name}: ${n.signals} signals, ${n.sound} that come and go`).join('; ')}; the lower sideband is used below 24 MHz, which this tuner does not reach` };
}

/** What devices said between the first frame and the last: counts and kinds, never which device. */
async function devices(radio, freq, minutes, of) {
  await radio.go({ freq: freq * MHZ, listen: 0, rate: radio.rate(2_000_000), fft: 4096 });
  const [first] = await radio.frames(1);
  if (first.devices_need || !first.devices) return { deaf: true };
  let last = first;
  for (const until = performance.now() + minutes * 60_000; performance.now() < until;) last = (await radio.frames(10)).at(-1);
  const now = last.devices.devices.filter((d) => of(d.protocol) && d.last >= first.t - 1);
  const kinds = {};
  for (const d of now) kinds[d.protocol] = (kinds[d.protocol] ?? 0) + 1;
  return { bursts: last.devices.bursts - first.devices.bursts, read: last.devices.read - first.devices.read, proven: now.filter((d) => d.integrity === 'passed').length,
    devices: now.length, kinds, lost: last.devices.lost, minutes };
}
async function ism(radio, on, { minutes }) {
  const n = await devices(radio, 434, minutes, (id) => id !== 'mode-s');
  if (n.deaf) return { verdict: WRONG, why: 'the radio says it cannot read devices here' };
  const verdict = n.read && n.devices ? HEARD : NOTHING;
  return { verdict, numbers: n, why: `${n.bursts} bursts, ${n.read} readings of ${n.devices} devices (${n.proven} with a check that holds) of ${Object.keys(n.kinds).length} kinds in ${minutes} min` };
}
async function aircraft(radio, on, { minutes }) {
  const n = await devices(radio, 1090, minutes, (id) => id === 'mode-s');
  if (n.deaf) return { verdict: WRONG, why: 'the radio says it cannot read aircraft here' };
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
export const STEPS = {
  fm: ['Broadcast FM, stereo and RDS', fm],
  retune: ['50 retunes', retune],
  carrier: ['A steady carrier: AFC, USB and LSB', carrier],
  nfm: ['Narrow FM: PMR446, 2 m, 70 cm', spoken({ PMR446: voice(446.00625, 446.19375, 12_500, NFM), '2 m': voice(145, 145.9875, 12_500, NFM), '70 cm': voice(438.5, 439.9875, 12_500, NFM) })],
  air: ['AM: the air band', spoken({ 'air band': voice(118, 136.975, 25_000, AM) })],
  cb: ['CB: FM and AM', spoken({ CB: voice(26.965, 27.405, 10_000, { profile: 'waveglass.profile.analog.fm.citizens-band', parameters: { squelch: 4, afc: 2500 } }, AM) })],
  ssb: ['Sideband voices and Morse', ssb],
  ism: ['Devices at 433.92 MHz', ism],
  adsb: ['Aircraft at 1090 MHz', aircraft],
  points: ['A digital carrier as points', points],
};

// ---- the run

/** The tuning as it can be sent back. No switch is in it: none was touched. */
export const kept = ({ switches = {}, ...params }) => Object.fromEntries(Object.entries(params).filter(([k]) => !(k in switches)));

/** The results as a table for people. */
export function table({ radio, revision, steps, stopped, lost, reopened }) {
  const cell = (text) => String(text).replaceAll('|', '/').replaceAll('\n', ' ');
  return [`| Step | Verdict | What was measured |`, `|---|---|---|`, ...steps.map((s) => `| ${cell(s.name)} | ${s.verdict} | ${cell(s.why)} |`), '',
    `${radio}, revision ${revision}. Blocks lost: ${lost ?? 'not known'}; the device was opened anew ${reopened ?? '?'} times.${stopped ? ` Stopped: ${stopped}.` : ''}`, ''].join('\n');
}
/** What the program ends with. */
export const code = ({ steps, stopped }) => {
  if (steps.some((s) => s.verdict === WRONG)) return 1;
  if (stopped) return 3;
  return steps.every((s) => s.verdict === HEARD) ? 0 : 2;
};

/** Runs the steps on the radio at `url` and puts its tuning back. */
export async function run({ url, sim = false, steps = Object.keys(STEPS), minutes = 3, say = () => {}, signal, table: all = STEPS, ...how }) {
  const driver = sim ? 'sim' : 'rtlsdr';
  const radio = new Radio(url, { ...how, signal });
  // whoever just left is counted for a moment more, this suite's own listening too
  const asked = async (ours) => {
    const now = await radio.get('/api/status');
    if (!/uses the radio/.test(unusable(now, driver, ours))) return now;
    await new Promise((r) => { setTimeout(r, how.leaves ?? 6000); });
    return radio.get('/api/status');
  };
  const status = await asked(0);
  const no = unusable(status, driver);
  if (no) throw new Refused(no);
  const plan = await radio.ask('/api/plan');
  if (plan.code !== 200 || !Number.isInteger(plan.said.configuration)) throw new Refused('this program does not number its tunings: it is older than this suite');
  Object.assign(radio, { limits: status.limits, profiles: (await radio.get('/api/profiles')).profiles, configuration: plan.said.configuration });
  const before = await radio.get('/api/params');
  say(`its tuning is put back at the end; were this program killed: curl -d '${JSON.stringify(kept(before))}' <radio>/api/tune`);
  const done = { radio: status.driver.label, revision: status.revision, minutes, steps: [], stopped: null };
  const on = {};
  let theirs = false;
  try {
    await radio.watch();
    let since = null;
    for (const id of steps) {
      const [name, step] = all[id];
      say(`${name} …`);
      let said;
      try {
        said = await step(radio, on, { minutes, places: PLACES[driver] });
      } catch (why) {
        if (why instanceof Refused || signal?.aborted) throw why;
        said = { verdict: WRONG, why: why.message };
      }
      done.steps.push({ id, name, ...said });
      say(`${name}: ${said.verdict}. ${said.why}`);
      const now = await asked(1);
      since ??= now.radio.since;
      Object.assign(done, { lost: now.radio.overflows, reopened: (done.reopened ?? 0) + (now.radio.since === since ? 0 : 1) });
      since = now.radio.since;
      const guest = unusable(now, driver, 1);
      if (guest) throw new Refused(guest);
    }
  } catch (why) {
    done.stopped = signal?.aborted ? 'it was told to stop' : why.message;
    theirs = why instanceof Taken;
    if (!(why instanceof Refused) && !signal?.aborted) done.steps.push({ id: 'run', name: 'The run', verdict: WRONG, why: why.message });
  } finally {
    if (!theirs) done.restored = await putBack(radio, before, say);
    radio.closes?.abort();
  }
  if (done.restored === false) done.steps.push({ id: 'restore', name: 'The tuning put back', verdict: WRONG, why: 'the radio did not take its tuning back: see the line above' });
  return done;
}
/** The tuning of before, sent until the radio has it; a stop does not stop this. */
async function putBack(radio, before, say) {
  radio.signal = undefined;
  for (let again = 0; again < 5; again++) {
    try {
      const { said } = await radio.ask('/api/plan');
      // a tuning whose answer was lost was still ours; any later one is somebody else's
      if (said.configuration > radio.configuration + 1) throw new Taken(TAKEN);
      radio.configuration = said.configuration;
      await radio.tune(kept(before));
      const now = await radio.get('/api/params');
      if (JSON.stringify(now) === JSON.stringify(before)) { say('its tuning is back'); return true; }
      say('the radio has another tuning than before: asked again');
    } catch (why) {
      say(`its tuning is not back: ${why.message}`);
      if (why instanceof Taken) return null;
      await new Promise((r) => { setTimeout(r, 200 * again); });
    }
  }
  return false;
}

/** The words of the command line. */
export function options(argv, env) {
  const flag = (name, otherwise) => { const i = argv.indexOf(`--${name}`); return i < 0 ? otherwise : argv[i + 1]; };
  const sim = argv.includes('--sim');
  if (!sim) meant('this suite', env);
  const steps = flag('steps', Object.keys(STEPS).join(',')).split(',');
  const unknown = steps.find((s) => !(s in STEPS));
  if (unknown !== undefined) throw new Error(`there is no step ${unknown}: ${Object.keys(STEPS).join(', ')}`);
  const url = flag('url');
  if (!url) throw new Error('--url names the radio, such as http://127.0.0.1:8073');
  const [minutes, gain] = [Number(flag('minutes', 3)), flag('gain')];
  if (!(minutes > 0 && minutes <= 60)) throw new Error('--minutes is how long each band is watched, up to 60');
  return { url, sim, steps, minutes, token: env.WAVEGLASS_TOKEN ?? '', gain: gain === undefined ? undefined : Number(gain), out: flag('out', 'test/.out') };
}

/** The program: its exit code. */
export async function main(argv, env, { say = console.log, on = process } = {}) {
  const stops = new AbortController();
  const stop = () => stops.abort(new Error('stopped'));
  const words = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  words.forEach((w) => on.on(w, stop));
  try {
    const { out, ...how } = options(argv, env);
    const done = await run({ ...how, say, signal: stops.signal });
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'real-radio.json'), `${JSON.stringify(done, null, 1)}\n`);
    writeFileSync(join(out, 'real-radio.md'), table(done));
    say(`\n${table(done)}`);
    return code(done);
  } catch (why) {
    say(why.message);
    return 3;
  } finally {
    words.forEach((w) => on.off(w, stop));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2), process.env);

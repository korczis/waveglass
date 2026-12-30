// The suite for a real radio (test/real-radio.mjs) on a radio made here: a band of carriers behind the program's API,
// whose air, clock, squelch and manners each test sets. Every verdict is met, and every way it lets go of a radio.
// Run: node --test test/real-radio.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bare, changes, code, full, isSound, kept, likeness, main, offset, options, pilot, Radio, remembered, repeats, restore, run, spectrum, station, STEPS, survey, table, Told, unusable, voice, windows, within, words as plain } from './real-radio.mjs';

const dir = mkdtempSync(join(tmpdir(), 'real-radio-'));
after(() => rmSync(dir, { recursive: true }));
const FILE = fileURLToPath(new URL('real-radio.mjs', import.meta.url));

// ---- a radio made here

let seed = 1;
/** Noise that does not come again within 4 billion numbers (xorshift): most of what is made here is made of it. */
const noise = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed / 2147483648; };
const RATE = 48_000;
/** Left and right of `seconds` of f(time). */
const sound = (seconds, f) => {
  const all = new Int16Array(Math.round(seconds * RATE) * 2);
  for (let i = 0; i < all.length; i++) all[i] = 32767 * f((i >> 1) / RATE);
  return all;
};
const MADE = new Map();
/** Three seconds of a channel's IQ, made once for each kind of station: it is most of what this test computes. */
const iq = (turn, swing, data) => {
  const key = `${turn} ${swing} ${data}`;
  if (!MADE.has(key)) {
    const all = new Int16Array(2_400_000);
    const at = (2 * Math.PI) / 400_000;
    for (let n = 0; n < all.length / 2; n++) {
      const phase = turn * n + (swing && swing * Math.sin(19_000 * at * n)) + (data && data * (Math.sin(56_000 * at * n) + Math.sin(58_000 * at * n)));
      all[2 * n] = 9000 * Math.cos(phase) + 90 * noise();
      all[2 * n + 1] = 9000 * Math.sin(phase) + 90 * noise();
    }
    MADE.set(key, Buffer.from(all.buffer));
  }
  return MADE.get(key);
};
const tone = (hz) => (t) => 0.3 * Math.sin(2 * Math.PI * hz * t);
const hiss = () => 0.2 * noise();
/** A made voice: a pitch that moves with its harmonics through two formants, in syllables. */
const TALK = (() => {
  let turn = 0;
  return Float64Array.from({ length: 7 * RATE }, (_, i) => {
    const t = i / RATE;
    const pitch = 120 + 25 * Math.sin(2 * Math.PI * 0.7 * t);
    turn += pitch / RATE;
    let sum = 0;
    for (let h = 1; h < 20; h++) sum += (Math.sin(2 * Math.PI * h * turn) / h) * (1 + 3 * Math.exp(-(((h * pitch - 600) / 200) ** 2)) + 2 * Math.exp(-(((h * pitch - 1500) / 300) ** 2)));
    return 0.08 * sum * Math.max(0, Math.sin(2 * Math.PI * 2.1 * t + Math.sin(3 * t)));
  });
})();
const talk = (t) => TALK[Math.round(t * RATE)];
/** A station: it is never quite silent, and the same at the same time. */
const programme = (t) => talk(t) + 0.003 * Math.sin(2 * Math.PI * 3217.3 * t);
const speech = (t) => (Math.sin(2 * Math.PI * 3 * t) > 0 ? 0.3 : 0.002) * Math.sin(2 * Math.PI * 440 * t);

const PROFILES = Object.entries({
  wfm: { stereo: true }, nfm: { squelch: 4, afc: 2500, ctcss: true }, am: { squelch: 2 }, usb: { width: 2800 }, lsb: { width: 2800 },
  'citizens-band': { squelch: 0, afc: 0 }, 'dqpsk-pi4': { 'symbol-rate': 4800 }, qpsk: { 'symbol-rate': 4800 },
}).map(([alias, of]) => ({
  id: { 'citizens-band': 'waveglass.profile.analog.fm.citizens-band', 'dqpsk-pi4': 'waveglass.profile.symbols.dqpsk-pi4', qpsk: 'waveglass.profile.symbols.qpsk' }[alias] ?? alias,
  ...(alias === 'citizens-band' ? {} : { aliases: [alias] }),
  parameters: Object.fromEntries(Object.entries(of).map(([k, v]) => [k, { default: v }])),
}));

/** The air: broadcasting, a beacon, voices, two sensors, aircraft, a digital carrier. */
const AIR = () => [
  { hz: 91.1e6, db: 40, wide: 150_000, pilot: 1, rds: { pi: 1, ps: 'A' }, says: programme },
  { hz: 95.5e6, db: 30, wide: 150_000, says: programme }, { hz: 100.3e6, db: 28, wide: 150_000, says: programme },
  { hz: 112.3e6, db: 30, steady: true }, { hz: 446.05625e6, db: 30, says: talk, tone: 88.5 }, { hz: 124.45e6, db: 30, says: speech },
  { hz: 27.205e6, db: 30, says: speech }, { hz: 28.4e6, db: 30, says: speech }, { hz: 392.05e6, db: 30, symbols: 18_000 },
];
const SENSORS = [{ protocol: 'nexus-th', integrity: 'none', readings: 3 }, { protocol: 'mode-s', integrity: 'passed' }];

/** What the program tells of its driver, and the tuning that it starts with: `Record::defaults` in native/radio/tuning.rs. */
const RECORD = { default_rate: 2.4e6, freq: { min: 24e6, max: 1766e6 }, gains: [{ id: 'tuner', default: 30 }], switches: [{ id: 'biastee', default: false }] };
const BORN = { freq: 98e6, listen: 0, rate: 2.4e6, fft: 4096, mode: 'wfm', profile: 'wfm', parameters: { stereo: true }, gains: { tuner: 30 }, switches: { biastee: false } };

/** A radio's program as far as the suite asks it; `how` is what this one does otherwise. */
async function radio(how = {}) {
  const it = {
    air: AIR(), ppm: 0, driver: { id: 'rtlsdr', label: 'RTL-SDR' }, switches: { biastee: false }, viewers: 0, listeners: 0, others: 0, configuration: 7, every: 2,
    since: 1, overflows: 0, tunes: [], status: {}, devices: SENSORS, spike: false, plan: 200, stale: 0, id: 'a1', device: 'd', memory: [], keeps: 3, received: 0, wishes: {},
    params: { freq: 51e6, listen: 50e6, rate: 2.4e6, fft: 16384, mode: 'am', profile: 'am', parameters: { squelch: 9 }, gains: { tuner: 30 }, biastee: false, switches: { biastee: false } }, ...how,
  };
  let count = 0;
  // `crystal`: the correction kept for this device, ppm. The program asks for it as it first opens the device, `slow` ms
  // after somebody begins to read and before the first frame, and counts one tuning for it; but where somebody said one
  // since, that one stands and is kept
  if (it.crystal) it.params = { ppm: 0, ...it.params };
  const opens = (then = () => {}) => {
    const learns = () => {
      if (it.crystal && !it.learnt && !it.said) Object.assign(it, { params: { ...it.params, ppm: it.crystal }, configuration: it.configuration + 1 });
      it.learnt = true;
      then();
    };
    if (it.slow && !it.learnt) setTimeout(learns, it.slow); else learns();
  };
  // `drift`: how far beside its frequency the tuner stands with this centre
  const shown = (c) => c.hz * (1 + it.ppm / 1e6) + (it.drift?.(it.params.freq) ?? 0);
  const at = () => it.air.find((c) => Math.abs(shown(c) - it.params.listen) < (c.wide ?? 7000) / 2 + 3000);
  const frame = () => {
    const p = it.stale && it.before ? it.before : it.params;
    it.before = null;
    const step = p.rate / 1024;
    // `din`: how much more noise there is at a frequency
    const din = it.din?.(p.freq) ?? 0;
    const db = Array.from({ length: 1024 }, () => -80 + din + 0.3 * noise());
    for (const c of it.air) {
      const middle = Math.floor((shown(c) - p.freq) / step + 512);
      // a `line` stands in one bin, as a carrier does
      const half = c.line ? 0 : Math.round((c.wide ?? 5000) / 2 / step);
      for (let i = Math.max(0, middle - half); i <= Math.min(1023, middle + half); i++) db[i] = Math.max(db[i], -80 + c.db);
    }
    count++;
    const c = at();
    const off = c ? shown(c) - it.params.listen : 0;
    const squelch = it.params.parameters.squelch;
    const locked = c?.symbols && (it.anyRate || c.symbols === it.params.parameters['symbol-rate']);
    return {
      freq: it.params.freq, rate: p.rate, configuration: it.configuration, t: 1000 + count, db, floors: [-80 + din, -80 + din, -80 + din],
      peaks: it.peaks ?? [], devices_need: (typeof it.deaf === 'function' ? it.deaf(p) : it.deaf) ?? null,
      devices: { bursts: count, read: count, lost: 0, devices: it.devices.map((d) => ({ ...d, last: 1000 + count })) },
      ...(it.params.listen && { channel: {
        open: squelch === undefined || squelch === 0 ? undefined : Boolean(c), snr: c?.db ?? 0, pilot: c?.pilot ?? 0, rds: c?.rds ?? null, tone: c?.tone ?? null,
        moved: it.lazy ? 0 : Math.max(-it.params.parameters.afc, Math.min(it.params.parameters.afc, off)),
        symbols: 'symbol-rate' in it.params.parameters ? { locked: Boolean(locked), evm: locked ? 0.1 : null, carrier: locked ? off : null } : null } }),
      ...it.frame?.(it, count),
    };
  };
  const heard = (seconds) => {
    if (it.mute) return sound(seconds, () => 0);
    const { mode, listen, parameters: { squelch } } = it.params;
    const c = at();
    if (mode === 'usb' || mode === 'lsb') {
      const away = c ? (shown(c) - listen) * (mode === 'usb' ? 1 : -1) : 0;
      return sound(seconds, c?.says ?? (away > 0 && !it.bothSides ? tone(away) : () => 1e-3 * noise()));
    }
    if (c && !it.hoarse) return sound(seconds, c.says ?? hiss);
    return sound(seconds, squelch && !it.leaks ? () => 0 : hiss);
  };
  const status = () => ({ driver: it.driver, revision: 'r1', params: it.params, radio: { viewers: it.viewers + it.others, listeners: it.listeners, iq_listeners: 0, crystal: { error: it.unread ?? null }, overflows: it.overflows, since: it.since, iq_seconds: it.received },
    limits: { profiles: PROFILES, rates: [1.2e6, 2e6, 2.4e6], gains: [{ id: 'tuner', max: it.most }], dc_spike: it.spike, switches: [{ id: 'biastee', label: 'Bias tee', powers_antenna: true }] }, ...it.status });
  const server = createServer(async (q, r) => {
    const say = (said, status_ = 200) => { r.statusCode = status_; r.end(JSON.stringify(said)); };
    const { pathname, searchParams } = new URL(q.url, 'http://x');
    const wanted = searchParams.get('bridge');
    q.path = pathname;
    if (it.on?.(q, r, it)) return;
    if (it.away) { say({ error: 'away' }, 503); return; }
    if (q.path === '/api/bridges') say({ bridges: [{ id: 'other', driver: 'hackrf', default: false, chosen: wanted === 'other' }, { id: it.id, driver: it.driver?.id, device: it.device, name: 'n', default: true, chosen: !wanted || wanted === it.id }] });
    else if (wanted && wanted !== it.id) say({ error: 'no such radio here' }, 503);
    else if (q.path === '/api/status') {
      // the channel's memory: the last pieces of what was listened to
      if (it.params.listen && !it.dry) { it.received += 10; it.memory = [...it.memory, it.params.listen].slice(-it.keeps); }
      say(status());
    } else if (q.path === '/api/recording') {
      const about = Buffer.from(JSON.stringify({ captures: it.memory.map((hz) => ({ 'core:frequency': hz })) }));
      const head = Buffer.alloc(512);
      head.write(about.length.toString(8).padStart(11, '0'), 124);
      if (it.memory.length) { r.write(head); r.end(it.torn ? '' : about); } else say({ error: 'nothing kept' }, 404);
    } else if (q.path === '/api/plan' && q.method === 'POST') { it.asked = JSON.parse((await q.toArray()).join('')); say(it.refuses ? { error: 'no width here' } : {}, it.refuses ? 400 : 200); } else if (q.path === '/api/plan') say(it.plan === 200 ? { configuration: it.configuration, wishes: it.wishes } : { error: 'not found' }, it.plan);
    else if (q.path === '/api/params') say(it.params);
    else if (q.path === '/api/profiles') say({ profiles: PROFILES });
    else if (q.path === '/api/drivers') say(it.drivers === null ? { error: 'not found' } : { drivers: { rtlsdr: RECORD } }, it.drivers === null ? 404 : 200);
    else if (q.path === '/api/tune') {
      const update = JSON.parse((await q.toArray()).join(''));
      it.tunes.push({ ...update, by: q.headers.authorization });
      if (update.expect !== it.configuration) { say({ error: 'tuned since' }, 409); return; }
      it.before = it.params;
      const { expect, ...tuned } = update;
      const receiver = tuned.profile ?? tuned.mode;
      it.params = { ...it.params, ...tuned, ...(receiver && { mode: tuned.mode ?? receiver, profile: receiver }) };
      // a switch goes along to another receiver, a value of a range does not
      const stays = Object.entries(it.wishes).filter(([k]) => !receiver || receiver === it.before.profile || k === 'ctcss' || k === 'stereo');
      it.wishes = { ...Object.fromEntries(stays), ...tuned.parameters };
      it.configuration++;
      it.said ||= 'ppm' in update;
      it.tuned?.(it);
      if (it.loses?.(it)) q.socket.destroy(); else say(it.params);
    } else if (q.path === '/api/stream') {
      it.viewers++;
      r.write(': hello\n\n');
      it.streams = (it.streams ?? 0) + 1;
      let beat;
      opens(() => { beat = setInterval(() => r.write(`data: ${JSON.stringify(frame())}\n\n`), it.every); });
      r.on('close', () => { clearInterval(beat); it.viewers--; });
      it.stream = r;
    } else if (q.path === '/api/audio') {
      // what a receiver gives has the noise of its input in it, and never comes again; silence is none
      r.end(Buffer.from(heard(6.2).map((x) => (x && !it.exact ? x + 8 * noise() : x)).buffer));
    } else {
      const turn = 2 * Math.PI * ((at() ? shown(at()) - it.params.listen : 0) / 400_000);
      const swing = at()?.pilot || at()?.sends ? 0.4 : 0;
      const data = at()?.sends ? 0.2 : 0; // two lines beside 57 kHz, as RDS has
      r.end(iq(turn, swing, data));
    }
  });
  server.keepAliveTimeout = 0; // a busy machine would find an idle connection closed
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  it.url = `http://127.0.0.1:${server.address().port}`;
  /** The program ends and begins again: another id, the numbers from 0, the tuning of its beginning. */
  it.restart = () => { Object.assign(it, { id: 'b2', configuration: 0, params: structuredClone(born), memory: [], wishes: {}, learnt: false, said: false }); it.stream?.destroy(); };
  it.opens = opens;
  const born = { ...structuredClone(it.params), ...structuredClone(BORN) };
  it.close = () => { server.closeAllConnections(); server.close(); };
  after(it.close);
  return it;
}
/** The steps on a radio made here, without its waits. */
const on = (it, steps, how = {}) => run({ url: it.url, steps, minutes: 0.0005, settle: 10, leaves: 10, wait: 2000, looks: 20, lingers: 60, away: 1500, patience: 1500, ...how });
/** A step that only tunes, and whatever `more` does. */
const tunes = (more = () => {}, hz = 100e6, how = { mode: 'wfm' }) => ({ t: ['Tunes', async (r) => { await r.dial(hz, how); await more(r); return { verdict: 'heard', why: '' }; }] });
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const verdicts = (done) => Object.fromEntries(done.steps.map((s) => [s.id, s.verdict]));
const first = ({ steps: [s] }) => [s.verdict, s.why];

// ---- what is heard

test('a spectrum has its line where the tone is, and sound is told from noise', () => {
  const line = spectrum(Array.from({ length: 1024 }, (_, i) => Math.sin((2 * Math.PI * 100 * i) / 1024)));
  assert.equal(line.indexOf(Math.max(...line)), 100);
  const [none, talk, steady] = [likeness(sound(2, hiss)), likeness(sound(2, speech)), likeness(sound(2, tone(1000)))];
  assert.ok(Math.abs(steady.tone - 1000) < 12 && steady.share > 0.99 && none.share < 0.1);
  assert.deepEqual([isSound(none, none), isSound(likeness(sound(2, hiss)), none), isSound(talk, none), isSound(steady, none), isSound(likeness(sound(2, () => 0)), none)], [false, false, true, true, false]);
  assert.deepEqual(likeness(new Int16Array(10)).level, -90);
  assert.ok(talk.audible > 0.9 && none.audible === 1);
});
test('the offset of a carrier is read from how it turns', () => {
  const iq = Int16Array.from({ length: 8000 }, (_, i) => 9000 * (i & 1 ? Math.sin : Math.cos)((2 * Math.PI * 1500 * (i >> 1)) / 400_000));
  assert.ok(Math.abs(offset(iq) - 1500) < 1);
  assert.deepEqual([offset(new Int16Array(0)), pilot(new Int16Array(0))], [0, 0], 'no sample says nothing, and breaks nothing');
});

// ---- a radio on whose air everything is

test('everything on the air is heard, by a clock 20 ppm off, and the tuning is put back', async () => {
  const it = await radio({ ppm: 20 });
  const [said, was] = [[], structuredClone(it.params)];
  const done = await on(it, Object.keys(STEPS), { say: (t) => said.push(t), token: 'hush' });
  assert.deepEqual(verdicts(done), Object.fromEntries(Object.keys(STEPS).map((k) => [k, 'heard'])), JSON.stringify(done.steps, null, 1));
  assert.deepEqual([code(done), done.restored, done.stopped, done.reopened, it.params], [0, true, null, 0, was]);
  assert.match(done.steps[0].why, /; at full scale, station by station: 0 %, 0 %, 0 % of the sound$/);
  const by = Object.fromEntries(done.steps.map((s) => [s.id, s.numbers]));
  assert.ok(Math.abs(by.fm.ppm - 20) < 0.5 && Math.abs(by.carrier.carriers[0].ppm - 20) < 1 && Math.abs(by.carrier.carriers[0].followed - 2000) < 5, JSON.stringify([by.fm.ppm, by.carrier]));
  assert.deepEqual([by.retune.retunes, by.retune.stale, by.nfm.PMR446.tones, by.ism.kinds, by.adsb.kinds], [50, 0, 1, { 'nexus-th': 1 }, { 'mode-s': 1 }]);
  // no switch is ever sent, every tuning is by the key and names the one before it, and every parameter is named
  assert.ok(it.tunes.every((t) => !('switches' in t) && !('biastee' in t) && t.by === 'Bearer hush' && Number.isInteger(t.expect)));
  assert.ok(it.tunes.filter((t) => t.mode === 'nfm').every((t) => 'squelch' in t.parameters && 'afc' in t.parameters));
  assert.ok(it.asked.freq === 51e6 && !('biastee' in it.asked) && said.at(-1) === 'its tuning is back');
  assert.ok(said.some((t) => /what was listened to last before the run goes too/.test(t)), 'it is said before the first tuning');
  // the places are met by the clock that was measured, and what was heard is in the program's memory no more
  assert.ok(by.nfm.PMR446.voice === 1 && by.air['air band'].voice === 0 && by.air['air band'].sound === 1, JSON.stringify([by.nfm, by.air]));
  assert.match(done.steps[0].why, /There is sound, and it is a signal and not noise, at 3 of 3 stations/);
  assert.deepEqual([done.memory, it.memory], [null, [1085e6 * 1.00002, 1085e6 * 1.00002, 1085e6 * 1.00002].map(Math.round)].map((x) => x), JSON.stringify(it.memory));
  // nothing in the results tells where the radio stands
  assert.doesNotMatch(JSON.stringify(done) + table(done), /91\.1|95\.5|112\.3|91100000|112300000|"ps"|"pi"/);
});
test('an air with nothing on it is said to be empty, and broadcasting that is missing is an antenna that is missing', async () => {
  const it = await radio({ air: [], devices: [] });
  const done = await on(it, Object.keys(STEPS));
  assert.deepEqual(verdicts(done), { fm: 'wrong', retune: 'nothing on the air', carrier: 'nothing on the air', nfm: 'nothing on the air', air: 'nothing on the air', cb: 'nothing on the air', ssb: 'nothing on the air', ism: 'nothing on the air', adsb: 'nothing on the air', points: 'nothing on the air' });
  assert.match(done.steps[0].why, /is an antenna connected/);
  assert.equal(code({ steps: done.steps.slice(1) }), 2);
});

// ---- what is wrong is said

const wrong = (what, step, how, why) => test(what, async () => {
  const [verdict, said] = first(await on(await radio(how), [step]));
  assert.equal(verdict, 'wrong', said);
  assert.match(said, why);
});
const only = (...hz) => AIR().filter((c) => hz.includes(c.hz));
wrong('stations that are not heard', 'fm', { hoarse: true }, /3 stations stand in the spectrum and 0 are heard/);
wrong('stations that give no sound at all', 'fm', { mute: true }, /3 stations stand in the spectrum and 0 are heard/);
wrong('stations whose stereo and RDS the receiver misses', 'fm', { air: [{ ...only(91.1e6)[0], pilot: 0, sends: true, rds: null }] }, /1 stations are heard, 0 in stereo and 0 with RDS; 1 send what is not found/);
const tuned = (says) => ({ air: AIR().slice(0, 3).map((c, i) => ({ ...c, says: says(i) })) });
wrong('one tone at every station', 'fm', tuned(() => tone(1000)), /not what the stations send: it is one tone at every station/);
wrong('a hum at every station', 'fm', tuned(() => tone(50)), /it is one tone at every station/);
wrong('blocks that come twice', 'fm', { exact: true, ...tuned((i) => (t) => programme(Math.floor(t * 5) / 5 + (t % 0.1) + 0.2 * i)) }, /a piece of it comes again, number by number/);
wrong('sound that is cut off at its highest level', 'fm', tuned(() => (t) => Math.max(-1, Math.min(1, 10 * programme(t)))), /it is cut off at its highest level; at full scale, station by station: (\d[\d.]* %, ){2}[1-9][\d.]* % of the sound$/);
wrong('the same sound at two stations', 'fm', { exact: true }, /two stations have the same sound/);
wrong('a clock far off', 'fm', { ppm: 150 }, /more than 100 ppm off/);
wrong('samples of the old frequency after a retune', 'retune', { stale: 1 }, /50 of 50 first frames with samples of the frequency before/);
wrong('a channel that does not follow its carrier', 'carrier', { lazy: true }, /none is followed/);
wrong('a receiver that hears both sidebands or none', 'carrier', { bothSides: true }, /none is followed/);
wrong('a squelch that leaks', 'nfm', { leaks: true }, /an empty channel is heard 100 % of the time/);
wrong('an open channel that is silent', 'air', { mute: true }, /no sound comes through at all/);
wrong('a sideband receiver that is silent', 'ssb', { mute: true }, /not even noise/);
const never = { hz: 434e6, rates: [2e6, 1e7], centre: [434e6, 434e6] };
wrong('a radio that cannot read devices', 'ism', { deaf: never }, /cannot read devices/);
wrong('a radio that cannot read aircraft', 'adsb', { deaf: never }, /cannot read aircraft/);
wrong('a carrier that is held at any symbol rate', 'points', { anyRate: true }, /1 of 1 carriers are held at a wrong symbol rate/);
wrong('a frame that says an error', 'fm', { frame: (it) => (it.tunes.length ? { error: 'the device is gone' } : {}) }, /the radio reports an error/);
wrong('frames of another tuning', 'fm', { frame: (it) => (it.tunes.length ? { configuration: 1 } : {}) }, /0 of 10 frames came in time/);
wrong('sound that ends early', 'fm', { on: (q, r) => q.path === '/api/audio' && r.end('ab') }, /\/api\/audio ended early/);
wrong('a tuning that is refused', 'fm', { on: (q, r) => q.path === '/api/tune' && (r.statusCode = 400, r.end('{"error":"no such gain"}')) }, /refused with 400$/);

test('a station too weak to tell two places apart by, and a bare carrier in a channel, prove nothing', async () => {
  // once the band was gone through, and the first place is met again, nothing is there any more
  let over = false;
  const weak = await radio({ tuned: (it) => { over ||= it.tunes.at(-1).freq < (it.tunes.at(-2)?.freq ?? 0); }, air: [{ hz: 91.1e6, db: 16, wide: 150_000, pilot: 1, rds: { pi: 1 }, says: speech }], frame: () => (over ? { db: Array(1024).fill(-80) } : {}) });
  assert.deepEqual(first(await on(weak, ['retune'])), ['nothing on the air', 'the station is too weak to tell two places apart by']);
  const done = await on(await radio({ air: [{ hz: 124.45e6, db: 30 }] }), ['air']);
  assert.deepEqual([done.steps[0].verdict, done.steps[0].numbers['air band'].carriers > 0], ['nothing on the air', true]);
});
test('a signal the squelch stays shut on is counted and not heard', async () => {
  const done = await on(await radio({ frame: (it) => (it.params.listen ? { channel: { open: false } } : {}) }), ['air']);
  const { signals, opened } = done.steps[0].numbers['air band'];
  assert.deepEqual([done.steps[0].verdict, signals, opened], ['nothing on the air', 1, 0]);
});
test('interference and the middle of a radio with a spike of its own are no signals', async () => {
  const line = await radio({ air: only(124.45e6), peaks: [{ hz: 124.45e6, interference: true }] });
  assert.equal((await on(line, ['air'])).steps[0].numbers['air band'].signals, 0);
  const spike = await radio({ air: [], spike: true, frame: (it) => ({ db: Array.from({ length: 1024 }, (_, i) => (Math.abs(i - 512) < 3 ? -40 : -80)) }) });
  assert.equal((await on(spike, ['air'])).steps[0].numbers['air band'].signals, 0);
});

test('dense music beside hiss is heard by what an empty place lacks, and a receiver that gives silence or hiss is not', async () => {
  // five stations as a real radio received them, where the shape of the sound alone called all five hiss
  const empty = { pilot: 0.5, sound: { swing: 0.6 } };
  const five = [[43.7, 40.1, 2.8, 3.5, 0.91], [43.6, 38.7, 3.4, 1.6, 0.92], [45.6, 0.5, 4.2, 2.2, 0.94], [38.3, 33.1, 3.7, 1.9, 0.93], [19.1, 0.2, 0.3, 2.1, 0.91]]
    .map(([snr, pilot_db, unlike, swing, low]) => ({ snr, pilot_db, unlike, swing, low, share: 0.05, level: -20, sound: false, rds: false }));
  assert.deepEqual(five.map((s) => station(s, empty)), [{ witnesses: ['pilot', 'signal'], heard: true }, { witnesses: ['pilot', 'signal'], heard: true }, { witnesses: ['signal'], heard: true },
    { witnesses: ['pilot', 'signal'], heard: true }, { witnesses: [], heard: false }]);
  // the same stations through a receiver that is broken: silence, the hiss of the empty place, or a steady one of another shape
  for (const broken of [{ level: -90 }, { unlike: 0.3 }, { swing: 0.6 }, { swing: 0.6, unlike: 8, sound: true }]) assert.ok(five.every((s) => !station({ ...s, rds: true, ...broken }, empty).heard), JSON.stringify(broken));
});
test('a station is heard through sound that is near to hiss, and the clock is asked of every one', async () => {
  // its loudness goes by 1.5 dB, and its shape is 3 dB unlike the hiss
  let low = 0;
  const dense = (t) => { const x = noise(); low += 0.12 * (x - low); return (1 + 0.25 * Math.sin(2 * Math.PI * 2 * t)) * (0.2 * x - 0.15 * low); };
  const air = [91.1, 93.7, 95.9, 98.1].map((mhz, i) => ({ hz: mhz * 1e6, db: 45 - i, wide: 150_000, says: dense, ...(i < 3 && { pilot: 1, rds: { pi: 1 } }) }));
  const [step] = (await on(await radio({ air, ppm: -8.7 }), ['fm'])).steps;
  assert.equal(step.verdict, 'heard', JSON.stringify(step));
  assert.ok(step.numbers.stations.every((s) => !s.sound && s.heard), JSON.stringify(step.numbers.stations));
  assert.match(step.why, /at 4 of 4 stations \(told by pilot \+ RDS \+ signal, pilot \+ RDS \+ signal, pilot \+ RDS \+ signal, signal\)/);
  // broken in its sound alone: that is wrong, its numbers are said, and the clock is known all the same
  const said = [];
  const hoarse = await on(await radio({ air, ppm: -8.7, hoarse: true }), ['fm'], { say: (t) => said.push(t) });
  assert.deepEqual([hoarse.steps[0].verdict, Math.round(hoarse.steps[0].numbers.ppm)], ['wrong', -9]);
  // and so is one whose hiss is steady and has a shape of its own
  let before = 0;
  const rises = () => { const x = noise(); const d = x - before; before = x; return 0.3 * d; };
  const [other] = (await on(await radio({ air: air.map((c) => ({ ...c, says: rises })) }), ['fm'])).steps;
  assert.ok(other.verdict === 'wrong' && other.numbers.stations.every((s) => s.sound && !s.heard), JSON.stringify(other));
  assert.ok(said.some((t) => /its numbers: \{"stations":\[/.test(t)), said.join('\n'));
});
test('what a step found is written as it ends', async () => {
  const [seen, said] = [[], []];
  let last = null;
  const table = { a: ['A', async () => ({ verdict: 'wrong', why: 'x', numbers: { n: 1 } })], b: ['B', async () => { seen.push(structuredClone(last)); return { verdict: 'heard', why: '' }; }] };
  const it = await radio();
  await on(it, ['a', 'b'], { table, each: (done) => { last = done; } });
  assert.deepEqual([seen[0]?.steps, seen[0]?.stopped], [[{ id: 'a', name: 'A', verdict: 'wrong', why: 'x', numbers: { n: 1 } }], 'not at its end yet']);
  // a full disk ends nothing
  while (it.viewers) await pause(5);
  const done = await on(it, ['a'], { table, say: (t) => said.push(t), each: () => { throw Object.assign(new Error('no'), { syscall: 'write', code: 'ENOSPC' }); } });
  assert.equal(done.restored, true);
  assert.ok(said.includes('the file of the results: a file cannot be read or written (ENOSPC)'), said.join('\n'));
});
test('stations that send neither stereo nor RDS prove nothing against the receiver, and one further down that does is looked for', async () => {
  const plain = [89.3, 91.5, 93.7, 95.9, 98.1].map((mhz, i) => ({ hz: mhz * 1e6, db: 45 - i, wide: 150_000, says: programme }));
  const [verdict, why] = first(await on(await radio({ air: plain }), ['fm']));
  assert.equal(verdict, 'nothing on the air');
  assert.match(why, /5 stations are heard, 0 in stereo and 0 with RDS; none sends what is missing/);
  const [found, said] = first(await on(await radio({ air: [...plain, { hz: 101.1e6, db: 25, wide: 150_000, pilot: 1, rds: { pi: 1 }, says: programme }] }), ['fm']));
  assert.deepEqual([found, /at 6 of 6 stations/.test(said)], ['heard', true], said);
});

// ---- short calls, quiet voices, and what is none

test('a voice is asked for before its sound is held against noise', async () => {
  const quiet = (t) => 0.5 * talk(t) + 0.12 * noise();
  const it = await radio({ air: [{ hz: 124.45e6, db: 15, says: quiet }] });
  const n = (await on(it, ['air'])).steps[0].numbers['air band'];
  assert.deepEqual([n.voice, n.sound, n.carriers], [1, 1, 0], JSON.stringify(n));
});
test('a call is listened to as soon as its piece of the band shows it', async () => {
  // it begins when the survey of the whole band is over, and ends with the first look at another piece after it
  const it = await radio({ air: [], tuned: (me) => {
    const { freq, listen } = me.params;
    if (listen) me.surveyed = true;
    if (me.surveyed && !listen && freq < 120e6) me.air = [{ hz: 118.5e6, db: 30, says: talk }];
    if (me.surveyed && !listen && freq > 120e6) me.air = [];
  } });
  assert.equal(first(await on(it, ['air']))[0], 'heard');
});
test('the bands of a step share its time, and how long was listened is said', async (t) => {
  // by a clock of its own, on which a tuning takes a tenth of a second and a frame next to nothing: how busy the machine
  // is does not count, and one round of the band is far less than the six seconds
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const air = () => radio({ air: [], tuned: () => { now += 100; }, frame: () => { now += 0.1; } });
  const done = await on(await air(), ['air'], { minutes: 0.1, settle: 0 });
  const { seconds } = done.steps[0].numbers['air band'];
  assert.ok(seconds >= 6 && seconds <= 8, JSON.stringify(done.steps));
  assert.match(done.steps[0].why, new RegExp(`air band, ${seconds} s, [^:]*: 0 signals`));
  // three bands have 4 s each of 12, and the round that is under way
  const [{ numbers }] = (await on(await air(), ['nfm'], { minutes: 0.2, settle: 0 })).steps;
  assert.ok(Object.values(numbers).every((n) => n.seconds >= 4 && n.seconds <= 5), JSON.stringify(numbers));
});
test('a bare carrier in a narrow channel is no sound, though its hiss rises', async () => {
  // the hiss of a discriminator under a carrier: the change from one sample to the next
  let last = 0;
  const rising = () => { const now = 0.1 * noise(); const d = now - last; last = now; return d; };
  const none = likeness(sound(2, hiss));
  const held = likeness(sound(2, rising));
  assert.deepEqual([isSound(held, none), bare(held, none), bare(none, none), bare(likeness(sound(4, talk)), none)], [true, true, false, false]);
  const done = await on(await radio({ air: [{ hz: 145.6e6, db: 30, says: rising }] }), ['nfm']);
  assert.equal(done.steps[0].verdict, 'nothing on the air');
  assert.match(done.steps[0].why, /2 m, \d+ s, [^:]*: 1 signals, none understood/);
});
/** What the program says it needs for aircraft: 1 MHz to either side of theirs, so at 2 MS/s nothing but the exact centre. */
const room = (p) => (Math.abs(p.freq - 1090e6) < p.rate / 2 && Math.abs(p.freq - 1090e6) > p.rate / 2 - 1e6
  ? { hz: 1090e6, rates: [2e6, 1e7], centre: p.rate < 2e6 ? null : [1090e6 - (p.rate / 2 - 1e6), 1090e6 + (p.rate / 2 - 1e6)] } : null);
test('aircraft are read at the exact centre, however far the clock of the radio is off', async () => {
  const it = await radio({ ppm: -9.41, deaf: room });
  const done = await on(it, ['fm', 'adsb']);
  assert.equal(done.steps[1].verdict, 'heard', done.steps[1].why);
  assert.ok(it.tunes.some((t) => t.freq === 1090e6) && !it.tunes.some((t) => Math.abs(t.freq - 1090e6) > 0 && Math.abs(t.freq - 1090e6) < 2e4));
  // where the program names another centre, that one is taken; a radio without the rate is no fault of the program
  const other = await radio({ deaf: (p) => (p.freq === 1090.1e6 ? null : p.freq === 1090e6 ? { hz: 1090e6, rates: [2e6, 1e7], centre: [1090e6, 1090.2e6] } : null) });
  assert.equal(first(await on(other, ['adsb']))[0], 'heard');
  for (const step of ['adsb', 'ism']) assert.deepEqual(first(await on(await radio({ deaf: { hz: 1090e6, rates: [2e6, 1e7], centre: null } }), [step])), ['nothing on the air', 'not at a rate that this radio has']);
});
test('aircraft are received with all the gain the radio offers, unless one is named, and the gain of before comes back', async () => {
  const gains = async (how, more) => {
    const it = await radio(how);
    const was = structuredClone(it.params);
    const done = await on(it, ['adsb'], more);
    assert.deepEqual([done.steps[0].verdict, done.restored, it.params, it.params.gains.tuner], ['heard', true, was, 30]);
    return [...new Set(it.tunes.filter((t) => Math.abs(t.freq - 1090e6) < 2e6 && !t.listen).map((t) => t.gains.tuner))];
  };
  // what the radio offers is what it says, and another one says otherwise
  assert.deepEqual([await gains({ most: 49 }), await gains({ most: 42 }), await gains({ most: 49 }, { gain: 20 }), await gains({})], [[49], [42], [20], [40]]);
});
test('where no beacon is received, another steady carrier proves the receiver, and never blames it', async () => {
  // it stands 700 Hz beside its channel
  const air = [...AIR().slice(0, 3), { hz: 125.0007e6, db: 60 }];
  const [verdict, why] = first(await on(await radio({ air }), ['carrier']));
  assert.equal(verdict, 'heard', why);
  assert.match(why, /followed by 2000; .*what the carrier is, is not known/);
  const bad = first(await on(await radio({ air, lazy: true }), ['carrier']));
  assert.equal(bad[0], 'nothing on the air');
  assert.match(bad[1], /1 steady carriers, and none is followed.*none of them is known to be clean/);
});
test('a steady carrier between two channels is found, met at one centre and told apart by its sidebands', async () => {
  // as one was received: strong, 9.45 to 10.5 kHz beside a channel, by a clock 9.41 ppm off and a tuner that stands
  // somewhere else with each centre; and one in the middle between two channels
  const own = { hz: 131e6, db: 49, line: true };
  const drift = (freq) => (Math.round(freq / 1000) % 3) * 300 - 300;
  for (const by of [9450, 10_500, 11_600, 12_500]) {
    const it = await radio({ air: [...AIR().slice(0, 3), { ...own, hz: own.hz + by }], ppm: -9.41, drift });
    const [verdict, why] = first(await on(it, ['carrier']));
    assert.equal(verdict, 'heard', `${by}: ${why}`);
    assert.match(why, /followed by 2000; .*what the carrier is, is not known/);
    // the search takes it from the middle of a bin, so the first look at it is no further off than half a bin and what the tuner adds
    const [dial] = it.tunes.filter((t) => t.mode === 'nfm').map((t) => t.listen);
    const at = (own.hz + by) * (1 - 9.41e-6);
    assert.ok(Math.abs(dial - 1000 - at) < 1172 + 300, `${by}: ${dial - 1000 - at}`);
  }
});
test('a bin holds the frequencies from its beginning to the next one, and what stands in it is read there', async () => {
  const [freq, rate, bin] = [100e6, 2.4e6, 600];
  const frame = { freq, rate, floors: [-80, -80, -80], peaks: [], db: Array.from({ length: 1024 }, (_, i) => (i === bin ? -40 : -80)) };
  const made = { limits: {}, rate: () => rate, go: async () => {}, frames: async (n) => Array(n).fill(frame) };
  const hz = (place) => freq + ((place - 512) * rate) / 1024;
  const above = async (place) => (await survey(made, { from: hz(place), to: hz(place), step: 2000, width: 0, parts: [{ from: hz(place), to: hz(place), freq }] }))[0].least;
  assert.deepEqual([await above(599.9), await above(600.1), await above(600.9), await above(601.1)].map(Math.round), [0, 40, 40, 0]);
});
test('what is left of a broadcast station over the beacons is none of them, and nothing is blamed for it', async () => {
  const left = { hz: 108.3e6, db: 30, wide: 150_000, says: speech };
  const [verdict, why] = first(await on(await radio({ air: [...AIR().slice(0, 3), left] }), ['carrier']));
  assert.deepEqual([verdict, why], ['nothing on the air', 'no steady carrier to measure by: none that stands alone, for what is there has something 25 kHz beside it or is wide']);
  // a beacon beside it is still met, and blamed where the receiver does not follow it
  const air = [...AIR().slice(0, 4), left];
  assert.equal(first(await on(await radio({ air }), ['carrier']))[0], 'heard');
  assert.equal(first(await on(await radio({ air, lazy: true }), ['carrier']))[0], 'wrong');
});
test('two lines 25 kHz apart in the band of beacons are said to be there, and that none stands alone', async () => {
  const line = (hz) => ({ hz, db: 40, line: true });
  const text = async (...air) => first(await on(await radio({ air: [...AIR().slice(0, 3), ...air] }), ['carrier']));
  assert.deepEqual(await text(line(112.3e6), line(112.325e6)), ['nothing on the air', 'no steady carrier to measure by: none that stands alone, for what is there has something 25 kHz beside it or is wide']);
  assert.deepEqual(await text(), ['nothing on the air', 'no steady carrier to measure by']);
});
test('a strong carrier between two channels deafens the radio too, and is said', async () => {
  const it = await radio({ air: [{ hz: 125.0095e6, db: 60, line: true }] });
  assert.match(first(await on(it, ['air']))[1], /strong carriers: 1/);
});
test('the note of a file goes with the file', async () => {
  const at = join(dir, 'noted');
  mkdirSync(at);
  const [state, file] = [join(at, 'state'), join(at, 'n.json')];
  const it = await radio();
  assert.equal((await on(it, ['t'], { file, state, table: tunes() })).restored, true);
  assert.deepEqual([existsSync(file), readdirSync(state)], [false, []]);
  // one of another run stays while its file does, and goes when that is put back by hand
  const killed = await radio();
  writeFileSync(file, JSON.stringify({ url: killed.url, driver: 'rtlsdr', id: 'a1', named: '', who: ['rtlsdr', 'd', 'n'], configuration: 6, shown: {}, sent: [{ freq: 51e6 }], speech: false, wishes: {}, touched: true, before: { freq: 50e6, listen: 0 } }));
  writeFileSync(join(state, 'left'), file);
  assert.equal(await restore(file, { state, leaves: 10, wait: 2000, looks: 20, lingers: 60 }), true);
  assert.deepEqual(readdirSync(state), []);
});
test('one who always sends is listened to once, and long enough to pause in between', async () => {
  const it = await radio({ air: [{ hz: 124.45e6, db: 30, says: (t) => (t < 2.6 ? 0 : talk(t)) }] });
  const [verdict, why] = first(await on(it, ['air']));
  assert.equal(verdict, 'heard', why);
});
test('sidebands are looked at until the time is over', async () => {
  let looks = 0;
  const it = await radio({ air: [], tuned: (me) => {
    const { freq, listen } = me.params;
    if (!listen && freq > 143e6 && freq < 146e6) looks++;
    if (looks === 4 && !me.air.length) me.air = [{ hz: 144.302e6, db: 30, says: speech }];
  } });
  const [verdict, why] = first(await on(it, ['ssb'], { minutes: 1 }));
  assert.deepEqual([verdict, looks], ['heard', 4], why);
  const line = await on(await radio({ air: [{ hz: 28.3e6, db: 30, says: tone(1500) }] }), ['ssb']);
  assert.match(line.steps[0].why, /10 m, [^:]*: 1 signals, none understood/);
  // nor is one that ends while it is listened to
  const ends = await on(await radio({ air: [{ hz: 28.302e6, db: 30, says: (t) => (t < 3 ? tone(1500)(t) : 0.01 * noise()) }] }), ['ssb']);
  assert.match(ends.steps[0].why, /10 m, [^:]*: 1 signals, none understood/);
});
test('on CB what one receiver makes a noise of is asked of the other', async () => {
  const it = await radio({ air: only(27.205e6) });
  const at = it.air[0];
  Object.defineProperty(at, 'says', { get: () => (it.params.mode === 'am' ? talk : speech) });
  const n = (await on(it, ['cb'])).steps[0].numbers.CB;
  assert.deepEqual([n.voice, n.sound, n.opened], [1, 1, 2], JSON.stringify(n));
});
test('the keys of a telephone are no voice', () => {
  const [rows, columns] = [[697, 770, 852, 941], [1209, 1336, 1477]];
  const digits = (t) => { const d = Math.floor(t * 5) * 7; return t % 0.2 < 0.1 && t % 3 < 2 ? 0.15 * (Math.sin(2 * Math.PI * rows[d % 4] * t) + Math.sin(2 * Math.PI * columns[d % 3] * t)) : 0.004 * noise(); };
  const said = voice(sound(6, digits));
  assert.ok(said.keyed > 0.3 && !said.is, JSON.stringify(said));
  assert.ok(voice(sound(6, talk)).keyed < 0.05);
});
test('a piece of sound that comes again is found, and a rest is not one', () => {
  const [one, two] = [0, 1].map(() => sound(2, (t) => talk(t) + 0.001 * noise()));
  assert.deepEqual([repeats(one), repeats(two, [one])], [false, false]);
  const twice = one.slice();
  twice.copyWithin(2 * 60_000, 2 * 20_000, 2 * 20_960); // 20 ms of it, later
  assert.deepEqual([repeats(twice), repeats(two.map((x, i) => (i > 90_000 && i < 92_000 ? one[i + 6] : x)), [one])], [true, true]);
  // the same number before each of two silences
  assert.equal(repeats(sound(1, (t) => (Math.round(t * RATE) % 24_000 <= 48 ? 0.01 : 0))), false);
  assert.deepEqual([full(one), full(Int16Array.from([32767, -32768, 1, 2]))], [0, 0.5]);
});
test('a voice is one over a steady whistle and after the tones of a call', () => {
  const whistle = voice(sound(2.5, (t) => 2 * talk(t) + 0.15 * Math.sin(2 * Math.PI * 1700 * t)));
  assert.deepEqual([whistle.is, whistle.called], [true, false], JSON.stringify(whistle));
  // five tones of 100 ms, and what is said after them
  const table = [1124, 1275, 1446, 1640, 1860];
  const after5 = voice(sound(2.5, (t) => (t < 0.5 ? 0.4 * Math.sin(2 * Math.PI * table[Math.floor(t * 10)] * t) : talk(t))));
  assert.deepEqual([after5.is, after5.called], [true, true], JSON.stringify(after5));
});
test('the clock is known when three stations agree about it, and one that does not moves nothing', async () => {
  const one = (mhz, off = 0) => ({ hz: mhz * 1e6 + off, db: 40, wide: 150_000, says: programme, pilot: 1, rds: { pi: 1 } });
  const beacon = { hz: 112.3e6, db: 30 };
  const step = async (air, id = 'fm', how = {}) => (await on(await radio({ air, ppm: -8.7, ...how }), [id])).steps[0];
  // 7 kHz are about 70 ppm
  const good = await step([one(91.1), one(93.7), one(95.9), one(98.1), one(101.1, 7000)]);
  assert.ok(Math.abs(good.numbers.ppm + 8.7) < 0.5, String(good.numbers.ppm));
  for (const air of [[one(91.1), one(95.9, 7000)], [one(91.1), one(95.9)], [one(91.1), one(95.9), one(98.1, 7000)]]) {
    const step1 = await step(air);
    assert.equal(step1.numbers.ppm, null);
    assert.match(step1.why, /clock is not known: fewer than three stations agree/);
  }
  // three agree, and as many do not: which of them are right is not known
  const mute = (mhz, off) => ({ ...one(mhz, off), pilot: 0, rds: null });
  const split = [mute(89.1), mute(91.1), mute(93.7), mute(95.9, 7000), mute(98.1, 14_000), mute(101.1, 21_000)];
  const even = await step(split);
  assert.deepEqual([even.numbers.stations.length, even.numbers.ppm], [6, null], JSON.stringify(even.numbers.stations.map((s) => s.ppm)));
  const most = await step([...split, mute(103.5)]);
  assert.ok(most.numbers.stations.length === 7 && Math.abs(most.numbers.ppm + 8.7) < 0.5, String(most.numbers.ppm));
  // so a beacon that is met beside its place blames nobody, and the step says why
  const lost = await step([one(91.1), one(95.9, 7000), beacon], 'carrier', { lazy: true });
  assert.equal(lost.verdict, 'nothing on the air');
  assert.match(lost.why, /how far the clock is off is not known, so nothing is blamed/);
});
test('the tones of a selective call are no voice, and are said', async () => {
  // five of a table, 70 ms each, again and again, as they were called a voice in 2.5 s of listening
  const table = [1060, 1160, 1270, 1400, 1530, 1670, 1830, 2000, 2200, 2400];
  const call = (from, every) => (t) => { const [k, all] = [Math.floor((t % every) / 0.07), Math.floor(t / every)]; return k < 5 ? 0.4 * Math.sin(2 * Math.PI * table[(from + 3 * k + all) % 10] * t) : 0.004 * noise(); };
  for (const from of [0, 1, 4, 7]) for (const every of [0.7, 1]) {
    const said = voice(sound(2.5, call(from, every)));
    assert.ok(!said.is && said.called && said.toned > 0.2, JSON.stringify(said));
  }
  const spoken = voice(sound(2.5, talk));
  assert.deepEqual([spoken.is, spoken.called, spoken.toned], [true, false, 0]);
  // one tone that is keyed calls nobody
  assert.equal(voice(sound(2.5, (t) => (t % 0.4 < 0.2 ? tone(1500)(t) : 0))).called, false);
  const [verdict, why] = first(await on(await radio({ air: [{ hz: 27.205e6, db: 30, says: call(1, 1) }] }), ['cb']));
  assert.equal(verdict, 'heard', why);
  assert.match(why, /: 0 a voice, 1 a signal, not known to be a voice, [12] times opened with tones, as a selective call has/);
});
test('a strong carrier is received in one piece of the band only, and every channel is looked at', () => {
  const [rate, place, strong] = [2.4e6, { from: 118e6, to: 136.975e6, step: 25_000 }, 125e6];
  const parts = windows(place, rate, [strong]);
  const all = parts.flatMap((p) => Array.from({ length: Math.round((p.to - p.from) / p.step) + 1 }, (_, i) => p.from + i * p.step));
  assert.deepEqual(all, Array.from({ length: 760 }, (_, i) => place.from + i * place.step));
  assert.equal(parts.filter((p) => Math.abs(p.freq - strong) <= rate / 2).length, 1);
  assert.ok(parts.every((p) => p.from >= p.freq - 0.361 * rate && p.to <= p.freq + 0.361 * rate), JSON.stringify(parts));
  assert.equal(windows(place, rate).length, 12); // 760 channels, 69 at a time
});

test('as long is listened as is said: both streams have two numbers of 16 bits at a time', async () => {
  const it = await radio();
  const r = new Radio(it.url, { settle: 500 });
  assert.equal((await r.samples('/api/audio', 3, 48_000)).length, 3 * 96_000);
  assert.equal((await r.samples('/api/iq', 2, 400_000)).length, 2 * 800_000);
});
test('the centre stands where a strong carrier is not received, and beside the channel where none is or nothing helps', () => {
  const r = new Radio('http://x');
  const [rate, strong] = [2.4e6, 125e6];
  assert.equal(r.centre(126e6, rate), 125.7e6);
  r.strong = [strong];
  for (const hz of [123.5e6, 124.2e6, 124.6e6, 125.4e6, 126e6, 126.5e6]) {
    const c = r.centre(hz, rate);
    assert.ok(Math.abs(c - strong) > rate / 2 && Math.abs(c - hz) <= 0.361 * rate && Math.abs(c - hz) >= 1e5, `${hz}: ${c}`);
  }
  assert.equal(r.centre(125.3e6, rate), 125e6, 'too near: no centre leaves it out');
  // two of them, and only one side is free
  r.strong = [strong, 127.9e6];
  const between = r.centre(126.45e6, rate);
  assert.ok(r.strong.every((s) => Math.abs(s - between) > rate / 2), String(between));
});
test('a weak channel beside a strong carrier is listened to without it, and the text names the gap', async () => {
  const air = [{ hz: 125e6, db: 60 }, { hz: 126e6, db: 30, says: talk }];
  const deaf = [];
  const it = await radio({ air, tuned: (me) => { const { listen, freq } = me.params; if (Math.abs(listen - 126e6) < 1e4) deaf.push(Math.abs(freq - 125e6) < 1.2e6); } });
  const [verdict, why] = first(await on(it, ['air']));
  assert.deepEqual([verdict, deaf.length > 0, deaf.some(Boolean)], ['heard', true, false], why);
  assert.match(why, /strong carriers: 1, and within 0\.39 MHz of each weak signals are lost/);
});
test('a band that is drowned in noise is said to be deaf, and a quiet one is not', async () => {
  const text = async (more) => first(await on(await radio({ air: [], din: (hz) => (hz > 100e6 && hz < 500e6 ? more : 0) }), ['air']));
  const [verdict, drowned] = await text(14);
  assert.equal(verdict, 'nothing on the air');
  assert.match(drowned, /floor -66 dB at gain 33, DEAF HERE: 14 dB more noise than at a quiet place/);
  const [, quiet] = await text(4);
  assert.match(quiet, /floor -76 dB at gain 33:/);
  // more noise everywhere is the radio's own, and no band stands out
  const all = await radio({ air: [], din: () => 14 });
  assert.doesNotMatch(first(await on(all, ['air']))[1], /DEAF/);
});
test('a reading is proven by its check, or by the same device read again', async () => {
  const of = async (...devices) => first(await on(await radio({ devices }), ['ism']));
  const [none, why] = await of({ protocol: 'ev1527', integrity: 'absent', readings: 1 });
  assert.equal(none, 'nothing on the air');
  assert.match(why, /0 with a check that holds, 0 read more than once: none is proven/);
  assert.equal((await of({ protocol: 'ev1527', integrity: 'absent', readings: 2 }))[0], 'heard');
  assert.equal((await of({ protocol: 'tpms', integrity: 'passed', readings: 1 }))[0], 'heard');
});
test('a squelch that leaks on one empty channel only has a strong station beside it, and is not wrong', async () => {
  let leaky;
  const it = await radio({ air: [], tuned: (me) => {
    const { listen, parameters } = me.params;
    if (listen && parameters.squelch) { leaky ??= listen; me.leaks = listen === leaky; }
  } });
  const done = await on(it, ['air']);
  assert.equal(done.steps[0].verdict, 'nothing on the air', done.steps[0].why);
  const met = it.tunes.filter((t) => t.listen > 118e6 && t.listen < 137e6 && t.parameters.squelch).map((t) => t.listen);
  assert.ok(met.length === 2 && Math.abs(met[0] - met[1]) > 4e6, String(met));
});
test('a carrier that ends while it is listened to is no sound', () => {
  let last = 0;
  const rising = () => { const now = 0.02 * noise(); const d = now - last; last = now; return d; };
  const none = likeness(sound(2, hiss));
  const ends = sound(6, (t) => (t < 3 ? rising() : t < 3.25 ? hiss() : 0));
  assert.equal(isSound(likeness(ends), none) && !bare(likeness(ends), none), true, 'as it comes it would be one');
  const judged = likeness(within(ends));
  assert.ok(!isSound(judged, none) || bare(judged, none), JSON.stringify(judged));
  // speech between two silences stays speech, and what is too short is judged as none
  const said = sound(6, (t) => (t > 1 && t < 5 ? talk(t) + 0.004 * noise() : 0));
  assert.ok(isSound(likeness(within(said)), none) && within(said).length > 6 * RATE);
  const short = sound(2, (t) => (t > 1 && t < 1.4 ? hiss() : 0));
  assert.equal(within(short).length, 0);
  assert.equal(isSound(likeness(within(short)), none), false);
  // on a sideband a line that ends changes once, and speech goes on
  const line = sound(4, (t) => (t < 2 ? tone(1500)(t) : 0.01 * noise()));
  assert.ok(changes(line) === 1 && changes(sound(4, speech)) > 6 && changes(new Int16Array(10)) === 0);
});

// ---- whose radio it is

test('a radio that is not to be used is not tuned', async () => {
  const refused = async (how, why, more) => {
    const it = await radio(how);
    await assert.rejects(on(it, ['fm'], more), why);
    assert.equal(it.tunes.length, 0);
  };
  await refused({ driver: { id: 'hackrf' } }, /the radio is hackrf, and this suite is for rtlsdr/);
  await refused({ driver: null }, /the radio is unnamed/);
  await refused({}, /this suite is for sim/, { sim: true });
  await refused({ params: { switches: { biastee: true } } }, /the voltage on the antenna is not said to be off/);
  await refused({ params: {} }, /the voltage on the antenna is not said to be off/);
  await refused({ status: { job: { kind: 'survey' } } }, /works for a job: its owner/);
  await refused({ others: 2 }, /somebody uses the radio now \(2\)/);
  await refused({ plan: 404 }, /older than this suite/);
  await refused({ on: (q, r) => q.path === '/api/status' && (r.statusCode = 500, r.end('{"error":"broken"}')) }, /\/api\/status answers 500$/);
  assert.match(unusable({}, 'rtlsdr'), /unnamed/);
  const bare = { driver: { id: 'rtlsdr' }, params: { switches: { biastee: false } }, limits: { switches: [{ id: 'biastee', label: 'x' }] } };
  assert.equal(unusable(bare, 'rtlsdr'), null, 'an older program does not say what the switch does, and says that it is off');
  // what is not told is unknown, and unknown is not off
  for (const untold of [{ limits: {} }, { limits: { switches: [] } }, { limits: undefined, params: undefined }, { params: {} }, { params: { switches: {} } }, { params: { switches: { biastee: null } } }, { params: { switches: { biastee: false }, biastee: true } }]) {
    assert.match(unusable({ ...bare, ...untold }, 'rtlsdr'), /the voltage on the antenna is not said to be off/, JSON.stringify(untold));
  }
});
test('whoever just left is waited out', async () => {
  const it = await radio({ others: 1 });
  setTimeout(() => { it.others = 0; }, 20);
  assert.equal((await on(it, ['adsb'], { leaves: 200 })).steps[0].verdict, 'heard');
});
test('whoever tunes it meanwhile has it, and nothing is put back over them', async () => {
  const it = await radio({ tuned: (me) => { if (me.tunes.length === 3) Object.assign(me, { configuration: 99, params: { ...me.params, freq: 1 } }); } });
  const done = await on(it, ['fm', 'adsb']);
  assert.deepEqual([done.stopped, done.steps, done.restored, it.params.freq, code(done)], ['somebody else tuned the radio: it is left to them', [], null, 1, 3]);
});
test('whoever begins to listen has it in the middle of a step, with the tuning of before', async () => {
  const it = await radio();
  const table = tunes(async (r) => { it.others = 1; await r.frames(1, () => false); }, 446e6, { mode: 'nfm' });
  const done = await on(it, ['t', 't'], { table });
  assert.deepEqual([done.stopped, done.steps.length, done.restored, it.params.freq], ['somebody uses the radio now (1): it is theirs', 0, true, 51e6]);
  assert.match(done.memory, /may still be in the memory/, 'nothing is overwritten at a guest\'s cost, and that is said');
});
test('a radio that is tuned too fast is asked again, and at last not', async () => {
  let left = 2;
  const busy = (q, r) => q.path === '/api/tune' && left-- > 0 && (r.statusCode = 429, r.end('{"error":"too fast"}'));
  assert.equal((await on(await radio({ on: busy }), ['adsb'])).steps[0].verdict, 'heard');
});
test('a device that was opened anew is counted, and a stream that ends is an error', async () => {
  const it = await radio();
  const two = { a: ['A', async () => { it.since = 2; return { verdict: 'heard', why: '' }; }], b: ['B', async (r) => { await r.frames(1, () => false); }] };
  setTimeout(() => it.stream.destroy(), 300);
  const done = await on(it, ['a', 'a', 'b'], { table: { a: two.a, b: two.b } });
  assert.equal(done.steps.at(-1).verdict, 'wrong');
  let n = 1;
  const again = await radio();
  assert.equal((await on(again, ['a', 'a'], { table: { a: ['A', async () => { again.since = n++; return { verdict: 'heard', why: '' }; }] } })).reopened, 1);
  const ended = await radio();
  const b = ['B', async (r) => { ended.stream.end(); await r.frames(1, () => false); }];
  assert.deepEqual(first(await on(ended, ['b'], { table: { b } })), ['wrong', 'the radio ended its stream of frames']);
});
test('a program that fails outside a step says so, and the tuning is still put back', async () => {
  let broken = false;
  const it = await radio({ on: (q, r) => q.path === '/api/status' && broken && (r.statusCode = 503, r.end('{"error":"busy"}')) });
  const done = await on(it, ['t'], { table: tunes(() => { broken = true; }) });
  assert.deepEqual([done.steps.at(-1).name, done.steps.at(-1).why, done.restored, it.params.freq, code(done)], ['The run', '/api/status answers 503', true, 51e6, 1]);
});

// ---- whatever happens, the tuning comes back, and nobody else's is tuned over

test('an answer that is lost is looked for, and is nobody else', async () => {
  const it = await radio({ loses: (me) => me.tunes.length % 2 === 1 });
  const done = await on(it, ['t', 't'], { table: tunes() });
  assert.deepEqual([done.steps.length, done.stopped, done.restored, it.params.freq], [2, null, true, 51e6]);
});
test('a tuning that somebody made while ours was lost is theirs', async () => {
  const it = await radio({ loses: (me) => me.tunes.length === 1 && Boolean(me.params = { ...me.params, freq: 7e6 }) });
  const done = await on(it, ['t'], { table: tunes() });
  assert.deepEqual([done.stopped, done.restored, it.params.freq, it.tunes.length], ['somebody else tuned the radio: it is left to them', null, 7e6, 1]);
});
test('a program that began again is met again: its numbers, its id and its stream', async () => {
  const it = await radio();
  const table = { ...tunes(async (r) => { await r.frames(2); }), again: ['Again', async () => { it.restart(); await pause(50); return { verdict: 'heard', why: '' }; }] };
  const done = await on(it, ['t', 'again', 't'], { table });
  assert.deepEqual([verdicts(done), done.restored, it.params.freq, it.streams], [{ t: 'heard', again: 'heard' }, true, 51e6, 2], JSON.stringify(done));
});
test('the correction a program learns as it opens the device is nobody\'s tuning', async () => {
  // the first run after the program's start: the device is opened by the run itself, or was by a page a while ago
  for (const how of [{ configuration: 0 }, { configuration: 0, slow: 60 }]) {
    const it = await radio({ crystal: -9.4, ...how });
    const done = await on(it, ['t', 't'], { table: tunes(async (r) => { await r.frames(2); }) });
    assert.deepEqual([done.stopped, done.steps.length, done.restored, it.params.freq, it.params.ppm], [null, 2, true, 51e6, -9.4], JSON.stringify([how, done]));
    assert.ok(it.tunes.every((t) => !('ppm' in t)), 'the correction is the device\'s, and is never sent');
  }
  // it begins again between two steps, and learns it at once or after the next tuning, whose answer may be lost too
  for (const [slow, loses] of [[0], [60], [60, true]]) {
    const it = await radio({ crystal: -9.4 });
    if (loses) it.loses = (me) => me.configuration === 1 && !me.params.ppm;
    const table = { ...tunes(async (r) => { await pause(100); await r.frames(2); }), again: ['Again', async () => { it.slow = slow; it.restart(); await pause(50); return { verdict: 'heard', why: '' }; }] };
    const done = await on(it, ['t', 'again', 't'], { table });
    assert.deepEqual([done.stopped, done.steps.length, done.restored, it.params.freq], [null, 3, true, 51e6], JSON.stringify([slow, loses, done]));
  }
  // before the first frame the correction may still be learnt; what comes with a frequency is a person's
  for (const [more, whose] of [[{ ppm: -9.4 }, 'ours'], [{ ppm: -9.4, freq: 7e6 }, 'theirs']]) {
    const it = await radio({ configuration: 5, crystal: -9.4 });
    const r = Object.assign(new Radio(it.url), { configuration: 5, shown: it.params });
    Object.assign(it, { params: { ...it.params, ...more }, configuration: 6 });
    assert.equal(await r.whose(), whose);
  }
  // whoever names a correction in the middle of a run has tuned, with a frequency or alone, as the page's own field does
  for (const said of [{ freq: 7e6, ppm: 3 }, { ppm: 3 }, {}]) {
    const it = await radio();
    it.params = { ppm: 0, ...it.params };
    let theirs;
    const told = [];
    const taken = await on(it, ['t'], { say: (t) => told.push(t), table: tunes(() => { theirs = it.params = { ...it.params, ...said }; it.configuration++; }) });
    assert.deepEqual([taken.restored, it.params], [null, theirs]);
    // alone it may as well be another device's, found where this one was unplugged; the same tuning again is a person's
    assert.equal(told.find((t) => /not back yet/.test(t)), `its tuning is not back yet: ${said.freq || !said.ppm ? 'somebody else tuned the radio: it is left to them'
      : 'somebody else set the correction of the crystal, or another device was found in its place: it is left as it is'}`);
  }
});
test('after a run that was killed and a program that began again, its kept correction is no person, and a person is', async () => {
  const file = join(dir, 'crystal.json');
  // the record of a run that was killed in the middle, by a program that is then begun again
  const killed = async (after, how = { crystal: -9.4 }, say = () => {}) => {
    const it = await radio(how);
    let record;
    await on(it, ['t'], { file, table: tunes(() => { record = readFileSync(file, 'utf8'); }) });
    writeFileSync(file, record);
    it.restart();
    await after(it);
    const n = it.tunes.length;
    const back = await restore(file, { say, settle: 10, leaves: 10, lingers: 60, patience: 1500, wait: 2000 });
    const names = readdirSync(dir).filter((x) => x.startsWith('crystal'));
    names.forEach((x) => rmSync(join(dir, x)));
    return [back, it.params, it.tunes.length > n, names.length];
  };
  // `says`: the request of a page or of anybody else, over the API
  const says = (update) => async (it) => {
    const res = await fetch(`${it.url}/api/tune`, { method: 'POST', body: JSON.stringify({ expect: it.configuration, ...update }) });
    assert.equal(res.status, 200);
  };
  const back = ([is, { freq, listen }, tuned, files]) => [is, freq, listen, tuned, files];
  assert.deepEqual(back(await killed(() => {})), [true, 51e6, 50e6, true, 0], 'nobody has opened it yet');
  assert.deepEqual(back(await killed((it) => it.opens())), [true, 51e6, 50e6, true, 0], 'a page has, and it has learnt its correction');
  const fails = (it, path) => { it.crystal = 0; const n = it.tunes.length; it.on = (q, r) => q.path === path && it.tunes.length > n && it.params.freq === 51e6 && (r.statusCode = 500, r.end('{}')); };
  // the correction that is not back is said, and why as far as the program tells; one that is back needs no word
  for (const [after, line] of [[(it) => it.opens(), null],
    [(it) => Object.assign(it, { crystal: 0, unread: 'the file is damaged' }), 'the correction for its crystal is now 0 ppm, it was -9.4: the program could not read or keep it'],
    // somebody listens already: only the tuning is put back, and nothing opened the device in this made radio
    [(it) => { it.others = 1; }, 'the correction for its crystal is now 0 ppm, it was -9.4: a program that began again learns it as the device is opened'],
    // what the program does not answer is not told, and the tuning is back all the same
    [(it) => fails(it, '/api/status'), 'the correction for its crystal is now 0 ppm, it was -9.4'], [(it) => fails(it, '/api/params'), null]]) {
    const said = [];
    await killed(after, undefined, (t) => said.push(t));
    assert.deepEqual([said.includes('its tuning is back'), said.filter((t) => /crystal/.test(t))], [true, line ? [line] : []], JSON.stringify(said));
  }
  // whose first tuning names the very correction that is kept as well has tuned, whatever else it names
  for (const update of [{ freq: 7e7 }, { ppm: 3 }, { freq: 7e7, ppm: 3 }, { freq: 7e7, ppm: -9.4 }, { rate: 2e6, ppm: -9.4 }, { fft: 1024, ppm: -9.4 }, { listen: 98.1e6, ppm: -9.4 },
    { gains: { tuner: 40 }, ppm: -9.4 }, { switches: { biastee: true }, ppm: -9.4 }, { mode: 'nfm', ppm: -9.4 }, { parameters: { stereo: false }, ppm: -9.4 }]) {
    for (const when of [[says(update)], [says(update), (it) => it.opens()], [(it) => it.opens(), says(update)]]) {
      let theirs;
      const [is, params, tuned, files] = await killed(async (it) => { for (const one of when) await one(it); theirs = structuredClone(it.params); });
      assert.deepEqual([is, params, tuned, files], [null, theirs, false, 1], JSON.stringify(update));
    }
  }
  // where no correction is kept every tuning counted is a person's, also one to where the program starts
  assert.deepEqual(back(await killed(says({ freq: 98e6 }), { params: { ...BORN, freq: 51e6, ppm: 0 } })), [null, 98e6, 0, false, 1]);
  // a program that does not tell what it starts with leaves a doubt, and then it is a person's
  assert.deepEqual(back(await killed((it) => { it.opens(); it.drivers = null; })), [null, 98e6, 0, false, 1]);
});
test('a program that is away is waited for, and given up in time', async () => {
  const it = await radio();
  const goes = (ms) => tunes(() => { it.away = true; if (ms) setTimeout(() => { it.away = false; }, ms); });
  const back = await on(it, ['t'], { table: goes(700) });
  assert.deepEqual([back.restored, it.params.freq], [true, 51e6]);
  const file = join(dir, 'away.json');
  const gone = await on(it, ['t'], { table: goes(0), patience: 300, file });
  assert.deepEqual([gone.restored, gone.steps.at(-1).name, code(gone), existsSync(file)], [false, 'The tuning put back', 1, true]);
  // and while it is away in the middle of the steps, the run ends
  it.away = false;
  await assert.rejects(on(it, ['t'], { file }), /a run before this one did not put the tuning back: .*--restore/);
  rmSync(file);
  it.params = { ...it.params, freq: 51e6 };
  const twice = { ...goes(0), next: tunes().t };
  assert.match((await on(it, ['t', 'next'], { table: twice, patience: 200, on: 0 })).stopped, /the radio is not there/);
  it.away = false;
  const middle = await on(it, ['m'], { away: 200, patience: 200, table: { m: ['M', async (r) => { it.away = true; await r.go({ freq: 1e8, listen: 0 }); }] } });
  assert.match(middle.stopped, /the radio's program does not answer as it should/);
});
test('another radio at the same address is never tuned', async () => {
  for (const change of [{ driver: { id: 'hackrf', label: 'HackRF' } }, { device: 'another' }, { id: 'c3', named: true }]) {
    const it = await radio();
    const url = change.named ? `${it.url}/?bridge=a1` : it.url;
    let had;
    const done = await on(it, ['t'], { url, patience: 250, away: 250, table: tunes(async (r) => { had = it.tunes.length; Object.assign(it, change); await r.go({ freq: 1e8, listen: 0 }); }) });
    assert.deepEqual([it.tunes.length, done.restored], [had, false], JSON.stringify(change));
  }
  const it = await radio();
  await assert.rejects(on(it, ['t'], { url: `${it.url}?bridge=other`, table: tunes() }), /the radio is hackrf, and this suite is for rtlsdr/);
  await assert.rejects(on(it, ['t'], { url: `${it.url}?bridge=none`, table: tunes() }), /does not say which radio it is/);
  assert.equal(it.tunes.length, 0);
  // the address of a program behind a path keeps its path
  assert.equal(new Radio('http://x/radio/?bridge=a').at('/api/tune').href, 'http://x/radio/api/tune?bridge=a');
});
test('a radio that would not take its own tuning back is not touched, and nothing it lacks is sent', async () => {
  assert.deepEqual(kept({ freq: 1, width: null, amp: false, switches: { amp: false }, parameters: { afc: 0, tone: null } }), { freq: 1, parameters: { afc: 0 } });
  const it = await radio({ refuses: true });
  await assert.rejects(on(it, ['t'], { table: tunes() }), /would not take its own tuning back \(400\): it is not touched/);
  assert.equal(it.tunes.length, 0);
  const key = await radio({ status: { tune_needs_token: true } });
  await assert.rejects(on(key, ['t'], { table: tunes() }), /wants its key before it is tuned/);
  const wrongKey = await radio({ on: (q, r) => q.path === '/api/tune' && (r.statusCode = 401, r.end('{"error":"no"}')) });
  assert.match((await on(wrongKey, ['t'], { table: tunes(), token: 'x' })).stopped, /wants its key \(WAVEGLASS_TOKEN\)/);
});
test('a stream of our own that the program still counts is no guest, and whoever comes in its place is', (t) => {
  // by a clock of its own: a busy machine takes longer than any pause
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const r = new Radio('http://x', { lingers: 80 });
  const count = (listeners) => r.own({ listeners }).listeners;
  const [stands, first, second] = [r.opens('listeners'), r.opens('listeners'), r.opens('listeners')];
  first();
  now += 50;
  second();
  assert.equal(count(3), 3, 'all three are still counted by the program');
  assert.equal(count(2), 2, 'one is gone from its count, and with it what is allowed for');
  assert.equal(count(3), 2, 'so the third is somebody else');
  now += 50;
  assert.equal(count(3), 1, 'the one that ended first ran out');
  stands();
  assert.equal(count(0), 0);
});
test('the next stream is opened when the program no longer counts the last, and who comes in its place is seen', async () => {
  // the program finds out a moment later that a stream of ours ended
  let [open, most] = [0, 0];
  const it = await radio({ on: (q, r, me) => {
    if (q.path !== '/api/audio') return;
    most = Math.max(most, me.listeners = ++open);
    r.on('close', () => setTimeout(() => { me.listeners = --open; }, 40));
  } });
  const r = new Radio(it.url, { settle: 10, lingers: 2000 });
  for (let i = 0; i < 3; i++) await r.samples('/api/audio', 1, 48_000);
  assert.deepEqual([most, r.open.length], [1, 1]);
  // whoever listens from the middle of a run is not taken for the one that ended, however often that is
  let [ours, asked] = [0, 0];
  const guest = await radio({ on: (q, r, me) => {
    if (q.path !== '/api/audio') return;
    me.listeners = 1 + ++ours;
    r.on('close', () => { me.listeners = 1 + --ours; });
  } });
  const done = await on(guest, ['t'], { lingers: 300, looks: 20, table: tunes(async (x) => { for (; asked < 40; asked++) await x.samples('/api/audio', 0.2, 48_000); }) });
  assert.match(done.stopped, /somebody uses the radio now \(1\)/);
  assert.ok(asked <= 5, String(asked));
  assert.equal(done.restored, true);
  // the same where nobody looks but the one who opens the next
  const alone = new Radio(guest.url, { lingers: 100 });
  await alone.samples('/api/audio', 0.2, 48_000);
  await assert.rejects(alone.samples('/api/audio', 0.2, 48_000), /somebody uses the radio/);
});
test('of two runs at once neither tunes', async () => {
  const it = await radio();
  const both = await Promise.allSettled([on(it, ['t'], { table: tunes(), leaves: 100 }), on(it, ['t'], { table: tunes(), leaves: 100 })]);
  assert.ok(both.some((b) => b.status === 'rejected' && /somebody uses the radio/.test(b.reason.message)), JSON.stringify(both));
  assert.equal(it.params.freq, 51e6);
});
test('somebody who tunes while the run begins has it', async () => {
  let asked = 0;
  const it = await radio({ on: (q, r, me) => { if (q.path === '/api/params' && ++asked === 1) setTimeout(() => { me.configuration = 9; }, 0); } });
  await on(it, ['t'], { table: tunes() }).then((d) => assert.deepEqual([d.restored, it.configuration, d.stopped], [null, 9, 'somebody else tuned the radio: it is left to them']), (e) => assert.match(e.message, /somebody else tuned/));
});
test('a tuning is put back as far as the radio takes it, and what it did not take is named', async () => {
  const said = [];
  const slips = await on(await radio({ tuned: (me) => { me.params = { ...me.params, freq: 3 }; } }), ['t'], { table: tunes(), say: (t) => said.push(t) });
  assert.deepEqual([slips.restored, slips.steps.at(-1).why, code(slips)], ['freq', 'all but freq', 1]);
  // the whole is refused, the frequency at least is taken
  let n = 0;
  const part = await radio({ on: (q, r) => q.path === '/api/tune' && ++n === 3 && (r.statusCode = 400, r.end('{"error":"no such width"}')) });
  assert.equal(typeof (await on(part, ['t'], { table: tunes(), say: (t) => said.push(t) })).restored, 'string');
  assert.equal(part.params.freq, 51e6);
  assert.ok(said.some((t) => /not back yet: a tuning is refused with 400/.test(t)));
  const theirs = await radio();
  const taken = await on(theirs, ['t'], { table: tunes(() => { theirs.configuration = 50; }) });
  assert.deepEqual([taken.restored, theirs.tunes.length], [null, 1]);
  // a voltage that somebody switches on ends the run and is left as it is: the rest is back
  const volts = await radio({ tuned: (me) => { me.params = { ...me.params, switches: { biastee: true } }; } });
  const ends = await on(volts, ['t'], { table: tunes(async (r) => { await r.frames(1e6); }) });
  assert.match(ends.stopped, /the voltage on the antenna is not said to be off/);
  assert.deepEqual([ends.restored, volts.params.freq, volts.params.switches], [true, 51e6, { biastee: true }], JSON.stringify(ends));
  assert.ok(volts.tunes.every((t) => !('switches' in t)));
  // where they tuned it to do so, the tuning is theirs: it stays as it stands, and the file says what was before
  const at = join(dir, 'volts');
  mkdirSync(at);
  const tuned = await radio();
  const file = join(at, 'v.json');
  const said2 = [];
  const stops = await on(tuned, ['t'], { file, say: (t) => said2.push(t), table: tunes(async (r) => {
    tuned.params = { ...tuned.params, biastee: true, switches: { biastee: true } };
    tuned.configuration++;
    tuned.sentBefore = tuned.tunes.length;
    await r.frames(1e6, () => false);
  }) });
  assert.deepEqual([stops.restored, code(stops), tuned.params.listen, tuned.params.switches.biastee, tuned.tunes.length - tuned.sentBefore], [null, 3, 100e6, true, 0], JSON.stringify(stops));
  assert.equal(JSON.parse(readFileSync(join(at, 'v.kept-1.json'), 'utf8')).before.freq, 51e6);
  assert.match(stops.stopped, /somebody else tuned the radio|the voltage on the antenna/);
  assert.ok(said2.some((t) => /is kept in .*v\.kept-1\.json/.test(t)), said2.join('\n'));
});

// ---- nothing of what was said stays

test('the run ends by listening where nobody speaks, until the program remembers nothing else', async () => {
  const voices = (more) => ({ table: tunes(more, 446e6, { mode: 'nfm' }) });
  const it = await radio({ memory: [446e6] });
  const done = await on(it, ['t'], voices(async (r) => { await r.get('/api/status'); }));
  assert.deepEqual([done.memory, done.restored, it.params.freq, it.memory.every((hz) => hz === 1085e6)], [null, true, 51e6, true], JSON.stringify(it.memory));
  // broadcasting goes too, and where nothing was listened to nothing has to
  const fm = await radio({ memory: [100e6] });
  assert.deepEqual([(await on(fm, ['t'], { table: tunes() })).memory, fm.memory.every((hz) => hz === 1085e6)], [null, true]);
  const deaf = await radio();
  await on(deaf, ['t'], { table: { t: ['T', async (r) => { await r.go({ freq: 434e6, listen: 0, rate: 2e6, fft: 4096 }); return { verdict: 'heard', why: '' }; }] } });
  assert.ok(deaf.tunes.every((t) => t.listen !== 1085e6));
  // it does not come in, somebody tunes meanwhile, it cannot be read, and the second Ctrl-C
  const dry = await radio({ dry: true, memory: [446e6] });
  assert.match((await on(dry, ['t'], { ...voices(), wait: 200 })).memory, /may still be/);
  const taken = await radio({ tuned: (me) => { if (me.params.listen === 1085e6) me.configuration = 70; } });
  const left = await on(taken, ['t'], voices());
  assert.match(left.memory, /may still be/);
  assert.equal(left.restored, null);
  const said = [];
  assert.match((await on(await radio({ torn: true }), ['t'], { ...voices(), say: (t) => said.push(t) })).memory, /may still be/);
  assert.ok(said.some((t) => /the recording ended before it said what it is/.test(t)));
  const hurry = await on(await radio(), ['t'], { ...voices(), hurry: AbortSignal.abort() });
  assert.deepEqual([/may still be/.test(hurry.memory), hurry.restored], [true, true]);
  assert.match(table({ ...hurry, steps: [] }), /may still be in the memory/);
  const none = await radio({ dry: true });
  assert.deepEqual(await remembered(new Radio(none.url)), []);
});

// ---- a run that could not put it back

test('after a kill -9 the tuning comes back by its file alone', async () => {
  const it = await radio();
  const out = join(dir, 'killed');
  const file = join(out, 'real-radio.tuning.json');
  const child = spawn(process.execPath, [FILE, '--url', it.url, '--steps', 'nfm', '--out', out], { env: { ...process.env, WAVEGLASS_REAL_RADIO: 'yes', XDG_STATE_HOME: join(dir, 'home') }, stdio: 'ignore' });
  while (it.tunes.length < 3) await pause(20);
  child.kill('SIGKILL');
  await once(child, 'close');
  assert.notEqual(it.params.freq, 51e6);
  while (it.viewers) await pause(5);
  const said = [];
  const how = { say: (t) => said.push(t), on: new EventEmitter(), looks: 10, lingers: 20, leaves: 10, patience: 1500 };
  assert.equal(await main(['--restore', file], { WAVEGLASS_REAL_RADIO: 'yes' }, how), 0);
  assert.deepEqual([it.params.freq, it.params.listen, existsSync(file)], [51e6, 50e6, false], said.join('\n'));
});
test('a file is kept until the radio has its tuning, and a guest is left in peace', async () => {
  const it = await radio();
  const file = join(dir, 'left.json');
  const left = (more) => writeFileSync(file, JSON.stringify({ url: it.url, driver: 'rtlsdr', id: 'a1', named: '', who: ['rtlsdr', 'd', 'n'], configuration: 6, shown: {}, sent: [{ freq: 51e6 }], speech: true, wishes: {}, touched: true, before: { freq: 50e6, listen: 0 }, ...more }));
  const said = [];
  const how = { say: (t) => said.push(t), looks: 10, lingers: 20, leaves: 10, patience: 200 };
  left();
  it.away = true;
  assert.equal(await main(['--restore', file], { WAVEGLASS_REAL_RADIO: 'yes' }, { ...how, on: new EventEmitter() }), 1);
  assert.ok(existsSync(file) && said.some((t) => /does not answer yet/.test(t)) && said.some((t) => /once more with --restore/.test(t)));
  Object.assign(it, { away: false, others: 1 });
  assert.equal(await restore(file, how), true);
  assert.ok(it.params.freq === 50e6 && !existsSync(file) && it.tunes.length === 1 && said.some((t) => /somebody uses the radio now/.test(t)));
  left({ configuration: 3 });
  assert.equal(await restore(file, { leaves: 10 }), null, 'tuned since by somebody else');
  assert.equal(existsSync(file), false);
  const [aside] = readdirSync(dir).filter((n) => n.startsWith('left.kept-'));
  assert.equal(JSON.parse(readFileSync(join(dir, aside), 'utf8')).before.freq, 50e6, 'and the only record of it stays');
  // the next one does not write over it, and the program says that it is not done
  left({ configuration: 3 });
  assert.equal(await main(['--restore', file], { WAVEGLASS_REAL_RADIO: 'yes' }, { ...how, on: new EventEmitter() }), 3);
  assert.equal(readdirSync(dir).filter((n) => n.startsWith('left.kept-')).length, 2);
  // a radio that is somebody's now is not even asked to tune, also where every tuning of the run was answered
  it.others = 0;
  left({ configuration: 3, sent: [] });
  assert.equal(await restore(file, how), null);
  assert.equal(it.tunes.length, 1);
  // back, but not whole: that is no good end either
  const slips = await radio({ tuned: (me) => { me.params = { ...me.params, fft: 3 }; } });
  left({ url: slips.url, configuration: 7, shown: slips.params, before: slips.params });
  assert.equal(await main(['--restore', file], { WAVEGLASS_REAL_RADIO: 'yes' }, { ...how, on: new EventEmitter() }), 1);
  assert.ok(said.some((t) => /back, but for: fft/.test(t)) && !existsSync(file), said.join('\n'));
});
test('--sim does not open a real radio by its file, and a file is named', async () => {
  const it = await radio({ on: () => assert.fail('the radio was asked') });
  const file = join(dir, 'real.json');
  const said = [];
  const how = { say: (t) => said.push(t), on: new EventEmitter() };
  writeFileSync(file, JSON.stringify({ url: it.url, driver: 'rtlsdr', before: {} }));
  assert.equal(await main(['--sim', '--restore', file], {}, how), 3);
  assert.match(said[0], /WAVEGLASS_REAL_RADIO=yes/);
  assert.equal(await main(['--sim', '--restore'], {}, how), 3);
  assert.match(said[1], /names the file/);
  assert.equal(await main(['--sim', '--restore', join(dir, 'none.json')], {}, how), 3);
  assert.match(said[2], /there is no file .*none\.json/);
  writeFileSync(file, JSON.stringify({ url: it.url, driver: 'sim', before: {} }));
  assert.equal(options(['--sim', '--restore', file], {}).left, file);
});
test('a run that was killed is found by the next one, wherever that writes', async () => {
  const it = await radio();
  const state = join(dir, 'state');
  const own = structuredClone(it.params);
  const file = join(dir, 'first.json');
  // killed: it never came to its ending
  const dead = await on(it, ['t'], { file, state, patience: 100, table: tunes(() => { it.away = true; }) });
  assert.equal(dead.restored, false);
  it.away = false;
  const tuned = it.tunes.length;
  await assert.rejects(on(it, ['t'], { file: join(dir, 'second.json'), state, table: tunes() }), /did not put the tuning back: .*first\.json/);
  assert.equal(it.tunes.length, tuned);
  // a radio at another address, and another device, is not held up by it
  const other = await radio({ device: 'e' });
  assert.equal((await on(other, ['t'], { file: join(dir, 'third.json'), state, table: tunes() })).restored, true);
  assert.equal(await restore(file, { leaves: 100, looks: 10, lingers: 20, patience: 1500 }), true);
  assert.deepEqual(it.params, own);
  assert.equal((await on(it, ['t'], { file: join(dir, 'second.json'), state, table: tunes() })).restored, true);
});

test('a damaged record of a run before is named, with what to do', async () => {
  const it = await radio();
  const [state, file] = [join(dir, 'damaged'), join(dir, 'torn.json')];
  mkdirSync(state);
  writeFileSync(join(state, '1'), file);
  for (const text of ['{"url": "RADIOXYZ', '', '{}', '{"url":"nowhere","driver":"rtlsdr","before":{}}', 'null']) {
    writeFileSync(file, text);
    const named = (why) => why.message.startsWith(`${file} is not the record of a tuning`) && /then delete that file$/.test(why.message) && !/RADIOXYZ/.test(why.message);
    await assert.rejects(on(it, ['t'], { file: join(dir, 'other.json'), state, table: tunes() }), named, text);
    await assert.rejects(restore(file), named, text);
  }
  assert.equal(it.tunes.length, 0);
  rmSync(file);
  assert.equal((await on(it, ['t'], { file: join(dir, 'other.json'), state, table: tunes() })).restored, true);
});

test('a file that is not there is said to be so, and nothing is to be deleted', async () => {
  const none = join(dir, 'nowhere.json');
  await assert.rejects(restore(none), (why) => why.message === `there is no file ${none}: --restore takes the one that the run named`);
});
test('the memory is overwritten through an open squelch by --restore too', async () => {
  const it = await radio({ memory: [446e6] });
  const file = join(dir, 'spoken.json');
  writeFileSync(file, JSON.stringify({ url: it.url, driver: 'rtlsdr', id: 'a1', named: '', who: ['rtlsdr', 'd', 'n'], configuration: 7, shown: it.params, sent: [], speech: true, wishes: {}, touched: true, before: { freq: 50e6, listen: 0 } }));
  assert.equal(await restore(file, { leaves: 10, wait: 2000, looks: 20, lingers: 60, patience: 1500 }), true);
  const hush = it.tunes.find((t) => t.mode === 'nfm');
  assert.equal(hush?.parameters?.squelch, 0, JSON.stringify(it.tunes));
});

// ---- the ending is as safe as the steps

test('the first word to stop, when it comes in the ending, does not keep the tuning from coming back', async () => {
  for (const when of ['listening', 'putting back']) {
    const stops = new AbortController();
    const it = await radio({ memory: Array(400).fill(446e6), keeps: 400, tuned: (me) => { if (me.params.freq === (when === 'listening' ? 1084.7e6 : 51e6)) stops.abort(new Told('stopped')); } });
    const began = performance.now();
    if (when === 'putting back') it.keeps = 3;
    const done = await on(it, ['t'], { table: tunes(undefined, 446e6, { mode: 'nfm' }), signal: stops.signal });
    assert.deepEqual([done.restored, it.params.freq, stops.signal.aborted], [true, 51e6, true], when);
    // 400 pieces of what was heard are overwritten in no less than 8 s
    if (when === 'listening') assert.ok(performance.now() - began < 3000 && /may still be/.test(done.memory), `it leaves the listening out: ${performance.now() - began} ms`);
  }
});
test('whoever comes in the ending has it soon, with the tuning of before', async () => {
  // the program has 400 pieces of what was heard: to overwrite them takes no less than 8 s
  let came;
  const comes = (more) => ({ memory: Array(400).fill(446e6), keeps: 400, ...more, tuned: (me) => { if (me.params.listen === 1085e6) { came = performance.now(); more.comes(me); } else if (came) me.gone ??= performance.now() - came; } });
  const it = await radio(comes({ comes: (me) => { me.others = 1; } }));
  const done = await on(it, ['t'], { table: tunes(undefined, 446e6, { mode: 'nfm' }) });
  assert.deepEqual([done.restored, it.params.freq], [true, 51e6]);
  assert.match(done.memory, /may still be/);
  assert.ok(it.gone < 2000, `let go of after ${it.gone} ms`);
  // a listener in the very place of the suite's own stream, which the program counted until then
  came = undefined;
  const placed = await radio(comes({ comes: () => {}, on: (q, r, me) => { if (q.path === '/api/audio') me.listeners = 1; } }));
  const ends = await on(placed, ['t'], { table: tunes(async (r) => { await r.samples('/api/audio', 1, 48_000); }, 446e6, { mode: 'nfm' }), lingers: 6000 });
  assert.deepEqual([ends.restored, placed.params.freq, placed.tunes.find((t) => t.listen === 1085e6).parameters.squelch], [true, 51e6, 0]);
  assert.ok(placed.gone > 900 && placed.gone < 3500, `let go of after ${placed.gone} ms`);
});
test('one that was given up and lands after the next was sent is nobody else', async () => {
  const stops = new AbortController();
  let late;
  const it = await radio({ on: (q, r, me) => {
    if (q.path !== '/api/tune') return false;
    if (!late) {
      late = true;
      stops.abort(new Told('stopped'));
      return true; // it stays on its way, without an answer
    }
    if (late === true) {
      // now it lands, just before the next one
      late = 'landed';
      me.params = { ...me.params, freq: 445.7e6, listen: 446e6, rate: 2.4e6, fft: 4096, mode: 'nfm', profile: 'nfm', parameters: { squelch: 4, afc: 2500, ctcss: true }, gains: { tuner: 40 } };
      me.configuration++;
    }
    return false;
  } });
  const done = await on(it, ['t'], { table: tunes(undefined, 446e6, { mode: 'nfm' }), signal: stops.signal });
  assert.deepEqual([late, done.restored, it.params.freq], ['landed', true, 51e6], JSON.stringify(done));
});
test('of two tunings without an answer the first may land after the second was sent', async () => {
  let [n, held] = [0, null];
  const it = await radio({ on: (q, r, me) => {
    if (q.path !== '/api/tune' || ++n > 2) return false;
    if (n === 1) held = { ...me.params, freq: 445.7e6, listen: 446e6, rate: 2.4e6, fft: 4096, mode: 'nfm', profile: 'nfm', parameters: { squelch: 4, afc: 2500, ctcss: true }, gains: { tuner: 40 } };
    else { me.params = held; me.configuration++; } // the second is lost, and now the first one lands
    q.socket.destroy();
    return true;
  } });
  const step = { t: ['T', async (r) => {
    await assert.rejects(r.tune({ freq: 445.7e6, listen: 446e6, mode: 'nfm' }, 0), /does not answer as it should/);
    await r.go({ freq: 100e6, listen: 0, rate: 2.4e6, fft: 4096, mode: 'wfm' });
    return { verdict: 'heard', why: '' };
  }] };
  const done = await on(it, ['t'], { table: step });
  assert.deepEqual([done.stopped, done.restored, it.params.freq], [null, true, 51e6], JSON.stringify(done));
});
test('what the owner had chosen of another receiver comes back too, or is named', async () => {
  const it = await radio({ wishes: { ctcss: false, squelch: 9 } });
  const done = await on(it, ['t'], { table: tunes(undefined, 446e6, { mode: 'nfm' }) });
  assert.deepEqual([done.restored, it.wishes.ctcss, it.params.freq, it.params.mode], [true, false, 51e6, 'am']);
  // a program that does not take it
  const stubborn = await radio({ wishes: { ctcss: false }, on: (q, r, me) => { if (q.path === '/api/plan' && q.method === 'GET' && me.tunes.length) me.wishes = { ...me.wishes, ctcss: true }; } });
  assert.equal((await on(stubborn, ['t'], { table: tunes(undefined, 446e6, { mode: 'nfm' }) })).restored, 'ctcss');
  const refuses = await radio({ wishes: { ctcss: false }, on: (q, r, me) => q.path === '/api/tune' && me.tunes.length === 3 && !me.once && (me.once = true) && (r.statusCode = 400, r.end('{}')) });
  assert.equal((await on(refuses, ['t'], { table: tunes(undefined, 446e6, { mode: 'nfm' }) })).restored, 'ctcss');
});
test('a tuning that is not whole, or was left to somebody, keeps its file, and the program does not end well', async () => {
  const at = join(dir, 'kept');
  mkdirSync(at);
  const theirs = await radio();
  const taken = await on(theirs, ['t'], { file: join(at, 'a.json'), table: tunes(() => { theirs.configuration = 50; }) });
  assert.deepEqual([taken.restored, code(taken), JSON.parse(readFileSync(join(at, 'a.kept-1.json'), 'utf8')).before.freq], [null, 3, 51e6]);
  const slips = await radio({ tuned: (me) => { me.params = { ...me.params, fft: 3 }; } });
  assert.deepEqual([(await on(slips, ['t'], { file: join(at, 'b.json'), table: tunes() })).restored, readdirSync(at)], ['fft', ['a.kept-1.json', 'b.kept-1.json']]);
  assert.equal(code({ steps: [{ verdict: 'heard' }], restored: null }), 3);
});

// ---- nothing private is printed

test('what a program or a library says is never printed, only words of the suite\'s own', async () => {
  const PRIVATE = 'RADIOXYZ at 192.0.2.7';
  const mine = (text) => assert.ok(!/RADIOXYZ|192\.0\.2/.test(text), text);
  const broken = (path, k) => (q, r, me) => q.path === path && me.tunes.length >= k && (r.statusCode = 200, r.end(PRIVATE));
  for (const how of [{ on: broken('/api/status', 1) }, { on: broken('/api/plan', 1) }, { on: broken('/api/recording', 1) }, { frame: (me) => (me.tunes.length ? { error: PRIVATE } : {}) },
    { driver: { id: PRIVATE, label: PRIVATE } }, { driver: { id: 'rtlsdr', label: PRIVATE } }, { status: { revision: PRIVATE } }, { status: { job: { kind: PRIVATE } } },
    { on: (q, r) => q.path === '/api/tune' && (r.statusCode = 400, r.end(JSON.stringify({ error: PRIVATE }))) }]) {
    const said = [];
    const done = await on(await radio(how), ['t'], { table: tunes(async (r) => { await r.frames(2); }), say: (t) => said.push(t), patience: 200, away: 200 }).catch((why) => { said.push(plain(why)); return { steps: [] }; });
    mine(said.join('\n') + JSON.stringify(done) + table(done));
  }
  const cause = Object.assign(new TypeError(PRIVATE), { cause: 1 });
  assert.deepEqual([plain(cause), plain(new SyntaxError(PRIVATE)), plain(Object.assign(new Error(PRIVATE), { name: 'TimeoutError' })), plain(Object.assign(new Error(PRIVATE), { syscall: 'open', code: 'ENOSPC' }))],
    ['the connection broke', 'an answer that cannot be read', 'no answer in time', 'a file cannot be read or written (ENOSPC)']);
  assert.equal(plain(new RangeError(PRIVATE)), 'an error of the suite itself (RangeError, its place is not known)');
  assert.match(plain(await new Radio('http://x').hear().catch((e) => e)), /^an error of the suite itself \(TypeError, real-radio\.mjs:\d+\)$/);
});

// ---- signal or noise, and a voice or not

test('a voice is told from hiss, a tone, Morse, two notes, data and a squelch that chatters', () => {
  const said = (f) => voice(sound(6, f)).is;
  let [bit, at, turn] = [0, -1, 0];
  const data = (t) => {
    const n = Math.floor(t * 1200);
    if (n !== at) [at, bit] = [n, noise() > 0];
    turn += (bit ? 1200 : 2200) / RATE;
    return (t % 0.4 < 0.25 ? 0.3 : 0) * Math.sin(2 * Math.PI * turn);
  };
  const every = (f, hz) => (t) => (Math.sin(2 * Math.PI * hz * t) > 0 ? f(t) : 0);
  assert.deepEqual([said(talk), said((t) => talk(t) + 0.05 * noise())], [true, true]);
  for (const [what, f] of Object.entries({ hiss, silence: () => 0, tone: tone(1000), hum: tone(100), 'a hum that is keyed': every(tone(100), 3), Morse: every(tone(700), 5), 'a squelch that chatters': every(hiss, 3), data,
    'two notes': (t) => (t % 0.5 < 0.3 ? tone(t % 1 < 0.5 ? 880 : 1320)(t) : 0), 'two low notes': (t) => (t % 0.5 < 0.3 ? tone(t % 1 < 0.5 ? 110 : 220)(t) : 0) })) assert.equal(said(f), false, what);
  assert.equal(voice(new Int16Array(100)).is, false);
});
test('the pilot of a station stands out at 19 kHz, and nowhere without one', () => {
  const iq = (swing) => Int16Array.from({ length: 800_000 }, (_, i) => 9000 * (i & 1 ? Math.sin : Math.cos)(swing * Math.sin((2 * Math.PI * 19_000 * (i >> 1)) / 400_000)) + 900 * noise());
  assert.ok(pilot(iq(0.4)) > 20 && pilot(iq(0)) < 10);
});
test('an input that is driven into its limit is heard with less gain', async () => {
  const it = await radio({ air: AIR().slice(0, 3), frame: (me) => (me.params.mode === 'wfm' && me.params.gains.tuner > 25 ? { db: Array.from({ length: 1024 }, (_, i) => (i % 200 > 40 ? -8 : -45)) } : {}) });
  const [{ numbers, why }] = (await on(it, ['fm'])).steps;
  assert.deepEqual([numbers.input.near_limit, numbers.input.gain], [true, 20], JSON.stringify(numbers.input));
  assert.match(why, /near its limit at gain 30: heard at gain 20/);
  assert.equal(it.params.gains.tuner, 30, 'and the gain of before is put back');
});
test('a line that goes with the radio\'s centre is the radio\'s own', async () => {
  const it = await radio({ air: [], frame: (me) => ({ db: Array.from({ length: 1024 }, (_, i) => (Math.abs(i - 700) < 3 ? -40 : -80)) }) });
  const done = await on(it, ['carrier', 'points']);
  assert.deepEqual([done.steps[0].verdict, done.steps[1].numbers.carriers], ['nothing on the air', []]);
});

// ---- the program

test('the words of the command line', () => {
  const yes = { WAVEGLASS_REAL_RADIO: 'yes', WAVEGLASS_TOKEN: 't' };
  assert.throws(() => options(['--url', 'x'], {}), /WAVEGLASS_REAL_RADIO=yes/);
  assert.deepEqual(options(['--url', 'x', '--steps', 'fm,ism', '--gain', '20', '--minutes', '1'], yes), { url: 'x', sim: false, steps: ['fm', 'ism'], minutes: 1, token: 't', gain: 20, out: 'test/.out' });
  assert.deepEqual([options(['--sim', '--url', 'x'], {}).token, options(['--sim', '--url', 'x'], {}).gain], ['', undefined]);
  for (const [argv, why] of [[[], /--url names/], [['--url', 'x', '--steps', 'nap'], /no step nap/], [['--url', 'x', '--minutes', '0'], /up to 60/]]) assert.throws(() => options(['--sim', ...argv], {}), why);
});
test('the program writes its results, and a stop puts the tuning back', async () => {
  const it = await radio({ driver: { id: 'sim', label: 'Simulated radio' } });
  const [said, words, state] = [[], new EventEmitter(), join(dir, 'notes')];
  const argv = ['--sim', '--url', it.url, '--steps', 'adsb', '--minutes', '0.0005', '--out', join(dir, 'a')];
  assert.equal(await main(argv, {}, { say: (t) => said.push(t), on: words, state }), 0);
  assert.equal(JSON.parse(readFileSync(join(dir, 'a/real-radio.json'), 'utf8')).steps[0].verdict, 'heard');
  assert.match(readFileSync(join(dir, 'a/real-radio.md'), 'utf8'), /\| Aircraft at 1090 MHz \| heard \|[^]*Simulated radio, revision not known/);
  assert.equal(words.listenerCount('SIGTERM'), 0);
  while (it.viewers) await new Promise((r) => { setTimeout(r, 5); });
  setTimeout(() => words.emit('SIGTERM'), 300);
  assert.equal(await main([...argv.slice(0, 6), '9', '--out', join(dir, 'b')], {}, { say() {}, on: words, state }), 3);
  const stopped = JSON.parse(readFileSync(join(dir, 'b/real-radio.json'), 'utf8'));
  assert.deepEqual([stopped.stopped, stopped.restored, it.params.freq], ['it was told to stop', true, 51e6]);
  // a fault nobody caught, with a terminal that is gone: the radio is still put back
  while (it.viewers) await pause(5);
  setTimeout(() => { words.emit('SIGHUP'); words.emit('SIGINT'); }, 300);
  assert.equal(await main([...argv.slice(0, 6), '9', '--out', join(dir, 'e')], {}, { say() { throw new Error('EPIPE'); }, on: words, state }), 3);
  assert.equal(it.params.freq, 51e6);
  while (it.viewers) await pause(5);
  setTimeout(() => words.emit('uncaughtException', new Error('a fault')), 300);
  assert.equal(await main([...argv.slice(0, 6), '9', '--out', join(dir, 'd')], {}, { say() {}, on: words, state }), 3);
  assert.equal(JSON.parse(readFileSync(join(dir, 'd/real-radio.json'), 'utf8')).stopped, 'it was told to stop (an error of the suite itself (Error, its place is not known))');
  assert.match(table(stopped), /Stopped: it was told to stop/);
});
test('without the word that means it, nothing is asked of a radio', async () => {
  const it = await radio({ on: () => assert.fail('the radio was asked') });
  const { WAVEGLASS_REAL_RADIO: _, ...env } = process.env;
  const child = spawn(process.execPath, [FILE, '--url', it.url, '--out', join(dir, 'c')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const [out, [status]] = await Promise.all([child.stdout.toArray(), once(child, 'close')]);
  assert.deepEqual([status, existsSync(join(dir, 'c'))], [3, false]);
  assert.match(out.join(''), /this suite opens a real device/);
});

// The suite for a real radio (test/real-radio.mjs) on a radio made here: a band of carriers behind the program's API,
// whose air, clock, squelch and manners each test sets. Every verdict is met, and every way it lets go of a radio.
// Run: node --test test/real-radio.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { code, isSound, likeness, main, offset, options, run, spectrum, STEPS, table, unusable } from './real-radio.mjs';

const dir = mkdtempSync(join(tmpdir(), 'real-radio-'));
after(() => rmSync(dir, { recursive: true }));
const FILE = fileURLToPath(new URL('real-radio.mjs', import.meta.url));

// ---- a radio made here

let seed = 1;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const RATE = 48_000;
/** Left and right of `seconds` of f(time). */
const sound = (seconds, f) => Int16Array.from({ length: Math.round(seconds * RATE) * 2 }, (_, i) => 32767 * f((i >> 1) / RATE));
const tone = (hz) => (t) => 0.3 * Math.sin(2 * Math.PI * hz * t);
const hiss = () => 0.2 * noise();
const speech = (t) => (Math.sin(2 * Math.PI * 3 * t) > 0 ? 0.3 : 0.002) * Math.sin(2 * Math.PI * 440 * t);

const PROFILES = Object.entries({
  wfm: { stereo: true }, nfm: { squelch: 4, afc: 2500 }, am: { squelch: 2 }, usb: { width: 2800 }, lsb: { width: 2800 },
  'citizens-band': { squelch: 0, afc: 0 }, 'dqpsk-pi4': { 'symbol-rate': 4800 }, qpsk: { 'symbol-rate': 4800 },
}).map(([alias, of]) => ({
  id: { 'citizens-band': 'waveglass.profile.analog.fm.citizens-band', 'dqpsk-pi4': 'waveglass.profile.symbols.dqpsk-pi4', qpsk: 'waveglass.profile.symbols.qpsk' }[alias] ?? alias,
  ...(alias === 'citizens-band' ? {} : { aliases: [alias] }),
  parameters: Object.fromEntries(Object.entries(of).map(([k, v]) => [k, { default: v }])),
}));

/** The air: broadcasting, a beacon, voices, two sensors, aircraft, a digital carrier. */
const AIR = () => [
  { hz: 91.1e6, db: 40, wide: 150_000, pilot: 1, rds: { pi: 1, ps: 'A' }, says: speech },
  { hz: 95.5e6, db: 30, wide: 150_000, says: speech },
  { hz: 112.3e6, db: 30, steady: true }, { hz: 446.05625e6, db: 30, says: speech, tone: 88.5 }, { hz: 124.45e6, db: 30, says: speech },
  { hz: 27.205e6, db: 30, says: speech }, { hz: 28.4e6, db: 30, says: speech }, { hz: 392.05e6, db: 30, symbols: 18_000 },
];
const SENSORS = [{ protocol: 'nexus-th', integrity: 'none' }, { protocol: 'mode-s', integrity: 'passed' }];

/** A radio's program as far as the suite asks it; `how` is what this one does otherwise. */
async function radio(how = {}) {
  const it = {
    air: AIR(), ppm: 0, driver: { id: 'rtlsdr', label: 'RTL-SDR' }, switches: { biastee: false }, viewers: 0, listeners: 0, others: 0, configuration: 7, every: 2,
    since: 1, overflows: 0, tunes: [], status: {}, devices: SENSORS, spike: false, plan: 200, stale: 0,
    params: { freq: 51e6, listen: 50e6, rate: 2.4e6, fft: 16384, mode: 'am', profile: 'am', parameters: { squelch: 9 }, gains: { tuner: 30 }, biastee: false, switches: { biastee: false } }, ...how,
  };
  let count = 0;
  const shown = (c) => c.hz * (1 + it.ppm / 1e6);
  const at = () => it.air.find((c) => Math.abs(shown(c) - it.params.listen) < (c.wide ?? 7000) / 2 + 3000);
  const frame = () => {
    const p = it.stale && it.before ? it.before : it.params;
    it.before = null;
    const step = p.rate / 1024;
    const db = Array.from({ length: 1024 }, () => -80 + 0.3 * noise());
    for (const c of it.air) {
      const middle = Math.round((shown(c) - p.freq) / step + 512);
      const half = Math.round((c.wide ?? 5000) / 2 / step);
      for (let i = Math.max(0, middle - half); i <= Math.min(1023, middle + half); i++) db[i] = -80 + c.db;
    }
    count++;
    const c = at();
    const off = c ? shown(c) - it.params.listen : 0;
    const squelch = it.params.parameters.squelch;
    const locked = c?.symbols && (it.anyRate || c.symbols === it.params.parameters['symbol-rate']);
    return {
      freq: it.params.freq, rate: p.rate, configuration: it.configuration, t: 1000 + count, db, floors: [-80, -80, -80],
      peaks: it.peaks ?? [], devices_need: it.deaf ?? null,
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
  const status = () => ({ driver: it.driver, revision: 'r1', params: it.params, radio: { viewers: it.viewers + it.others, listeners: it.listeners, iq_listeners: 0, overflows: it.overflows, since: it.since },
    limits: { rates: [1.2e6, 2e6, 2.4e6], gains: [{ id: 'tuner' }], dc_spike: it.spike, switches: [{ id: 'biastee', label: 'Bias tee', powers_antenna: true }] }, ...it.status });
  const server = createServer(async (q, r) => {
    const say = (said, status_ = 200) => { r.statusCode = status_; r.end(JSON.stringify(said)); };
    if (it.on?.(q, r, it)) return;
    if (q.url === '/api/status') say(status());
    else if (q.url === '/api/plan') say(it.plan === 200 ? { configuration: it.configuration } : { error: 'not found' }, it.plan);
    else if (q.url === '/api/params') say(it.params);
    else if (q.url === '/api/profiles') say({ profiles: PROFILES });
    else if (q.url === '/api/tune') {
      const update = JSON.parse((await q.toArray()).join(''));
      it.tunes.push({ ...update, by: q.headers.authorization });
      if (update.expect !== it.configuration) { say({ error: 'tuned since' }, 409); return; }
      it.before = it.params;
      const { expect, ...tuned } = update;
      const receiver = tuned.profile ?? tuned.mode;
      it.params = { ...it.params, ...tuned, ...(receiver && { mode: tuned.mode ?? receiver, profile: receiver }) };
      it.configuration++;
      it.tuned?.(it);
      say(it.params);
    } else if (q.url === '/api/stream') {
      it.viewers++;
      r.write(': hello\n\n');
      const beat = setInterval(() => r.write(`data: ${JSON.stringify(frame())}\n\n`), it.every);
      r.on('close', () => { clearInterval(beat); it.viewers--; });
      it.stream = r;
    } else if (q.url === '/api/audio') {
      r.end(Buffer.from(heard(4.2).buffer));
    } else {
      const turn = 2 * Math.PI * ((at() ? shown(at()) - it.params.listen : 0) / 400_000);
      r.end(Buffer.from(Int16Array.from({ length: 2_400_000 }, (_, i) => 9000 * (i & 1 ? Math.sin(turn * (i >> 1)) : Math.cos(turn * (i >> 1)))).buffer));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  it.url = `http://127.0.0.1:${server.address().port}`;
  it.close = () => { server.closeAllConnections(); server.close(); };
  after(it.close);
  return it;
}
/** The steps on a radio made here, without its waits. */
const on = (it, steps, how = {}) => run({ url: it.url, steps, minutes: 0.0005, settle: 10, leaves: 10, wait: 2000, ...how });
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
});

// ---- a radio on whose air everything is

test('everything on the air is heard, by a clock 20 ppm off, and the tuning is put back', async () => {
  const it = await radio({ ppm: 20 });
  const [said, was] = [[], structuredClone(it.params)];
  const done = await on(it, Object.keys(STEPS), { say: (t) => said.push(t), token: 'hush' });
  assert.deepEqual(verdicts(done), Object.fromEntries(Object.keys(STEPS).map((k) => [k, 'heard'])), JSON.stringify(done.steps, null, 1));
  assert.deepEqual([code(done), done.restored, done.stopped, done.reopened, it.params], [0, true, null, 0, was]);
  const by = Object.fromEntries(done.steps.map((s) => [s.id, s.numbers]));
  assert.ok(Math.abs(by.fm.ppm - 20) < 0.5 && Math.abs(by.carrier.carriers[0].ppm - 20) < 1 && Math.abs(by.carrier.carriers[0].followed - 2000) < 5, JSON.stringify([by.fm.ppm, by.carrier]));
  assert.deepEqual([by.retune.retunes, by.retune.stale, by.nfm.PMR446.tones, by.ism.kinds, by.adsb.kinds], [50, 0, 1, { 'nexus-th': 1 }, { 'mode-s': 1 }]);
  // no switch is ever sent, every tuning is by the key and names the one before it, and every parameter is named
  assert.ok(it.tunes.every((t) => !('switches' in t) && !('biastee' in t) && t.by === 'Bearer hush' && Number.isInteger(t.expect)));
  assert.ok(it.tunes.filter((t) => t.mode === 'nfm').every((t) => 'squelch' in t.parameters && 'afc' in t.parameters));
  assert.ok(said[0].includes('"freq":51000000') && !said[0].includes('biastee') && said.at(-1) === 'its tuning is back');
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
wrong('stations that are not heard', 'fm', { hoarse: true }, /2 stations stand in the spectrum and 0 are heard/);
wrong('stations without stereo and RDS', 'fm', { air: only(95.5e6) }, /1 stations are heard, 0 in stereo and 0 with RDS/);
wrong('a clock far off', 'fm', { ppm: 150 }, /more than 100 ppm off/);
wrong('samples of the old frequency after a retune', 'retune', { stale: 1 }, /50 of 50 first frames with samples of the frequency before/);
wrong('a channel that does not follow its carrier', 'carrier', { lazy: true }, /none is followed/);
wrong('a receiver that hears both sidebands or none', 'carrier', { bothSides: true }, /none is followed/);
wrong('a squelch that leaks', 'nfm', { leaks: true }, /an empty channel is heard 100 % of the time/);
wrong('an open channel that is silent', 'air', { mute: true }, /no sound comes through at all/);
wrong('a sideband receiver that is silent', 'ssb', { mute: true }, /not even noise/);
wrong('a radio that cannot read devices', 'ism', { deaf: 'a rate of 2 MS/s' }, /cannot read devices/);
wrong('a radio that cannot read aircraft', 'adsb', { deaf: 'a rate of 2 MS/s' }, /cannot read aircraft/);
wrong('a carrier that is held at any symbol rate', 'points', { anyRate: true }, /1 of 1 carriers are held at a wrong symbol rate/);
wrong('a frame that says an error', 'fm', { frame: () => ({ error: 'the device is gone' }) }, /the radio says: the device is gone/);
wrong('frames of another tuning', 'fm', { frame: () => ({ configuration: 1 }) }, /0 of 10 frames came in time/);
wrong('sound that ends early', 'fm', { on: (q, r) => q.url === '/api/audio' && r.end('ab') }, /\/api\/audio ended early/);
wrong('a tuning that is refused', 'fm', { on: (q, r) => q.url === '/api/tune' && (r.statusCode = 400, r.end('{"error":"no such gain"}')) }, /refused with 400: no such gain/);

test('a station too weak to tell two places apart by, and a bare carrier in a channel, prove nothing', async () => {
  const weak = await radio({ air: [{ hz: 91.1e6, db: 16, wide: 150_000, pilot: 1, rds: { pi: 1 }, says: speech }], frame: (it, n) => (it.tunes.length > 15 ? { db: Array(1024).fill(-80) } : {}) });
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
  await refused({ params: { switches: { biastee: true } } }, /Bias tee: it is not said to be off/);
  await refused({ params: {} }, /it is not said to be off/);
  await refused({ status: { job: { kind: 'survey' } } }, /works for a job \(survey\)/);
  await refused({ others: 2 }, /somebody uses the radio now \(2\)/);
  await refused({ plan: 404 }, /older than this suite/);
  await refused({ on: (q, r) => q.url === '/api/status' && (r.statusCode = 500, r.end('{"error":"broken"}')) }, /\/api\/status answers 500: broken/);
  assert.match(unusable({}, 'rtlsdr'), /unnamed/);
  assert.match(unusable({ driver: { id: 'rtlsdr' }, limits: { switches: [{ id: 'biastee', label: 'x' }] } }, 'rtlsdr'), /^x: it is not/, 'an older program does not say what the switch does');
});
test('whoever just left is waited out', async () => {
  const it = await radio({ others: 1 });
  setTimeout(() => { it.others = 0; }, 20);
  assert.equal((await on(it, ['adsb'], { leaves: 200 })).steps[0].verdict, 'heard');
});
test('whoever tunes it meanwhile has it, and nothing is put back over them', async () => {
  const it = await radio({ tuned: (me) => { if (me.tunes.length === 3) Object.assign(me, { configuration: 99, params: { ...me.params, freq: 1 } }); } });
  const done = await on(it, ['fm', 'adsb']);
  assert.deepEqual([done.stopped, done.steps, done.restored, it.params.freq, code(done)], ['somebody else tuned the radio: it is left to them', [], undefined, 1, 3]);
});
test('whoever begins to listen has it after the step, with the tuning of before', async () => {
  const it = await radio({ tuned: (me) => { me.others = 1; } });
  const done = await on(it, ['adsb', 'ism']);
  assert.deepEqual([done.stopped, done.steps.length, done.restored, it.params.freq], ['somebody uses the radio now (1): it is theirs', 1, true, 51e6]);
});
test('a radio that is tuned too fast is asked again, and at last not', async () => {
  let left = 2;
  const busy = (q, r) => q.url === '/api/tune' && left-- > 0 && (r.statusCode = 429, r.end('{"error":"too fast"}'));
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
  let asked = 0;
  const it = await radio({ on: (q, r) => q.url === '/api/status' && ++asked === 2 && (r.statusCode = 503, r.end('{"error":"busy"}')) });
  const done = await on(it, ['adsb']);
  assert.deepEqual([done.steps.at(-1).name, done.steps.at(-1).why, done.restored, code(done)], ['The run', '/api/status answers 503: busy', true, 1]);
});
test('a tuning that does not come back is said, and one that somebody made meanwhile is theirs', async () => {
  const said = [];
  const none = { none: ['None', async () => ({ verdict: 'heard', why: '' })] };
  const how = { table: none, say: (t) => said.push(t) };
  let refuse = 1;
  const slow = await radio({ on: (q, r) => q.url === '/api/tune' && refuse-- > 0 && (r.statusCode = 500, r.end('{"error":"once"}')) });
  assert.equal((await on(slow, ['none'], how)).restored, true);
  const never = await on(await radio({ tuned: (me) => { me.params = { ...me.params, freq: 3 }; } }), ['none'], how);
  assert.deepEqual([never.restored, never.steps.at(-1).name, code(never)], [false, 'The tuning put back', 1]);
  assert.ok(said.includes('the radio has another tuning than before: asked again') && said.some((t) => /refused with 500: once/.test(t)));
  const theirs = await radio();
  const taken = await on(theirs, ['none'], { ...how, table: { none: ['None', async () => { theirs.configuration = 50; return none.none[1](); }] } });
  assert.deepEqual([taken.restored, theirs.tunes.length], [null, 0]);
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
  const [said, words] = [[], new EventEmitter()];
  const argv = ['--sim', '--url', it.url, '--steps', 'adsb', '--minutes', '0.0005', '--out', join(dir, 'a')];
  assert.equal(await main(argv, {}, { say: (t) => said.push(t), on: words }), 0);
  assert.equal(JSON.parse(readFileSync(join(dir, 'a/real-radio.json'), 'utf8')).steps[0].verdict, 'heard');
  assert.match(readFileSync(join(dir, 'a/real-radio.md'), 'utf8'), /\| Aircraft at 1090 MHz \| heard \|[^]*Simulated radio, revision r1/);
  assert.equal(words.listenerCount('SIGTERM'), 0);
  while (it.viewers) await new Promise((r) => { setTimeout(r, 5); });
  setTimeout(() => words.emit('SIGTERM'), 300);
  assert.equal(await main([...argv.slice(0, 6), '9', '--out', join(dir, 'b')], {}, { say() {}, on: words }), 3);
  const stopped = JSON.parse(readFileSync(join(dir, 'b/real-radio.json'), 'utf8'));
  assert.deepEqual([stopped.stopped, stopped.restored, it.params.freq], ['it was told to stop', true, 51e6]);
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

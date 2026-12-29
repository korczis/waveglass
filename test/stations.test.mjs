// src/stations.js: the one reading of the air every part of the page shows, with no DOM and a clock
// the test holds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/steady.js';
import '../src/floor.js';
import '../src/stations.js';
import { guards } from './guards.mjs';

const { create, scale, snap, next, origin, ENTER, SETTLE } = globalThis.WaveglassStations;
const { FIRST_MS: LINGER_MS } = globalThis.WaveglassSteady;
const FM = { step: 100000, occupied: 220000 };
let failed = 0;
let held = 0;
const check = (name, fn) => {
  try { fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); }
};
const frame = (o = {}) => ({ freq: 98e6, rate: 8e6, floor: -66, simulated: false, listen: 0, channel: null, stations: [], peaks: [], ...o });
const NAMED = { hz: 99100000, name: 'SIM FM 3', pi: 'C0DE', pty: 10, rt: 'Hello', at: 1 };
/** An air with a clock: `see` gives it one frame of peaks [hz, db] every 100 ms, `n` times. */
function watched() {
  const w = { t: 0 };
  w.air = create({ now: () => w.t });
  w.air.hear(frame()); // the air is known to be real before the first signals
  w.see = (peaks, n = 1, o = {}) => {
    let out;
    for (let i = 0; i < n; i++) { w.t += 100; out = w.air.signals(frame({ peaks: peaks.map(([hz, db]) => ({ hz, db })), ...o }), FM); }
    return out;
  };
  return w;
}
const hzs = (list) => list.map((s) => s.hz);

check('the server\'s stations name their signals, found from the peak\'s own frequency', () => {
  const { air, see } = watched();
  air.hear(frame({ stations: [NAMED] }));
  assert.equal(air.at(99082031).name, 'SIM FM 3');
  assert.equal(air.at(97700000), null);
  assert.deepEqual(see([[99082031, -29], [97722656, -31]], SETTLE).map((s) => [s.hz, s.live, s.station && s.station.name]),
    [[97700000, true, null], [99100000, true, 'SIM FM 3']]);
});
check('a name this page hears itself counts once it stood, at the frequency it was demodulated at', () => {
  const w = watched();
  const hear = (rds, n = 1) => { for (let i = 0; i < n; i++) { w.t += 250; w.air.hear(frame({ stations: undefined, listen: 97300000, channel: { rds } })); } };
  const RADIO = { pi: 'AB12', ps: ' RADIO  ', pty: 3, rt: 'News' };
  hear(RADIO);
  assert.equal(w.air.at(97300000).name, null);
  hear(RADIO, 8);
  hear({ pi: 'AB12', ps: '20:15', pty: 0, rt: '' }, 4); // a station that scrolls text through its name
  const s = w.air.at(97300000);
  assert.deepEqual([s.name, s.pty, s.rt], ['RADIO', 3, 'News']);
  hear({ pi: 'FFFF', ps: '', pty: 0, rt: '' });
  assert.equal(w.air.at(97300000).name, null, 'another programme does not inherit the name');
  w.air.hear(frame({ listen: 97300000, channel: { rds: null } }));
  w.air.hear(frame({ listen: NAMED.hz, stations: [NAMED], channel: { rds: { pi: 'C0DE', ps: 'SIM', pty: 1 } } }));
  assert.equal(w.air.at(NAMED.hz).name, 'SIM FM 3', 'the server hears that one better');
});
check('a new band\'s first signals come together, a known name with its neighbours', () => {
  const w = watched();
  w.air.hear(frame({ stations: [NAMED] }));
  const band = [[99.1e6, -20], [97.7e6, -50]];
  assert.deepEqual(hzs(w.see(band, SETTLE - 1)), []);
  assert.equal(w.air.settled(), false);
  assert.deepEqual(hzs(w.see(band)), [97700000, 99100000]);
  assert.equal(w.air.settled(), true);
  w.see(band, 1, { freq: 100e6 });
  assert.equal(w.air.settled(), false, 'a retune starts over');
});
check('a sideband folds into its station, and a peak that wanders keeps its row', () => {
  const { see } = watched();
  assert.deepEqual(hzs(see([[99.1e6, -20], [99.18e6, -40], [96.3e6, -50]], SETTLE)), [96300000, 99100000]);
  assert.deepEqual(hzs(see([[99.16e6, -20], [96.3e6, -50]])), [96300000, 99100000], 'nearer to 99.2, still the row of 99.1');
  assert.deepEqual(hzs(see([[99.21e6, -20], [96.3e6, -50]], ENTER)), [96300000, 99200000], 'one station, not two');
  assert.deepEqual(see([], 1, { freq: 100e6 }), [], 'another band starts empty');
});
check('a station without a confirmed name waits for its readings like any other signal', () => {
  const w = watched();
  w.air.hear(frame({ stations: undefined, listen: 98500000, channel: { rds: { pi: 'C0DE', ps: '', pty: 10, rt: '' } } }));
  assert.deepEqual(w.see([[98.5e6, -50]]), []);
  assert.deepEqual(hzs(w.see([[98.5e6, -50]], SETTLE)), [98500000]);
});
check('a first reading that lies a step off does not name the channel: its average does', () => {
  const NFM = { step: 25000, occupied: 12000 };
  const w = watched();
  const see = (hz) => { w.t += 100; return w.air.signals(frame({ freq: 159e6, peaks: [{ hz, db: -20 }] }), NFM); };
  // a carrier at 156.800 whose flat top puts the peak up to two display bins to either side
  let out;
  for (let i = 0; i < 30; i++) out = see(156.8e6 + [-15600, 7800, -7800, 15600, 0][i % 5]);
  assert.deepEqual(hzs(out), [156800000]);
  // a transmitter that moves to the next channel takes its row along, once
  for (let i = 0; i < 40; i++) out = see(156.8e6 + 17000);
  assert.deepEqual(hzs(out), [156825000]);
});
check('a flicker gets no row, and a signal that fades keeps its own for a while', () => {
  const w = watched();
  w.see([[99.1e6, -20]], SETTLE);
  for (let i = 0; i < 40; i++) assert.deepEqual(hzs(w.see(i % 2 ? [[99.1e6, -20], [96.3e6, -55]] : [[99.1e6, -20]])), [99100000]);
  w.see([[99.1e6, -20]]);
  assert.deepEqual(hzs(w.see([[99.1e6, -20], [96.3e6, -59]], 40)), [99100000], 'the detector\'s weakest never enter');
  const both = [[99.1e6, -20], [97.7e6, -50]];
  w.see(both, ENTER);
  let gone = 0;
  while (hzs(w.see([[99.1e6, -20]])).includes(97700000)) gone += 100;
  assert.equal(gone, LINGER_MS);
  w.see(both, ENTER);
  w.air.hear(frame({ stations: [{ ...NAMED, hz: 97700000 }] }));
  assert.deepEqual(w.see([[99.1e6, -20]], LINGER_MS / 100 + 5).map((s) => [s.hz, s.live]), [[97700000, false], [99100000, true]], 'a named one stays');
});
check('a level that shakes with the noise is one number, and a level that moves is followed', () => {
  const w = watched();
  const levels = new Set();
  for (let i = 0; i < 100; i++) for (const s of w.see([[99.1e6, -30 + (i % 3) - 1]])) levels.add(s.level);
  assert.ok(levels.size <= 2, [...levels].join());
  assert.equal(w.see([[99.1e6, -50]], 60)[0].level, 16);
});
check('the level axis stands still in noise and moves when the band no longer fits', () => {
  let s = scale(null, -66, -22);
  assert.deepEqual(s, [-80, -10]);
  for (const [floor, top] of [[-67, -20], [-64, -26], [-68, -18]]) assert.deepEqual(scale(s, floor, top), s);
  s = scale(s, -90, -5);
  assert.deepEqual(s, [-100, 0]);
  assert.deepEqual(scale(s, -66, -40), [-80, -30], 'and closes on a band left mostly empty');
});
check('every channel of every band stands on the grid laid on them, and a step goes from one to the next', () => {
  const { bands } = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8'));
  const cb = bands.find((b) => b.id === 'cb-radio');
  assert.equal(origin(cb.plan, 10000), 5000);
  const hz = cb.plan.map((c) => Math.round(c.mhz * 1e6)).sort((a, b) => a - b);
  assert.equal(hz.length, 80);
  for (const at of hz) assert.equal(snap(at + 4000, 10000, 5000), at);
  assert.equal(next(26965000, 10000, 5000, 1), 26975000);
  assert.equal(next(26975000, 10000, 5000, -1), 26965000);
  assert.deepEqual([next(26970000, 10000, 5000, 1), next(26970000, 10000, 5000, -1)], [26975000, 26965000], 'between two channels, the nearest of them');
  assert.equal(origin(cb.plan, 7000), 0, 'a step the channels do not share starts at zero');
  assert.equal(origin(undefined, 10000), 0);
});
check('a signal on a CB channel gets the row of the channel', () => {
  const { air, w } = (() => { const x = watched(); return { air: x.air, w: x }; })();
  let out;
  for (let i = 0; i < 30; i++) { w.t += 100; out = air.signals(frame({ freq: 27e6, rate: 2e6, peaks: [{ hz: 27056200, db: -30 }] }), { step: 10000, occupied: 8000, from: 5000 }); }
  assert.deepEqual(hzs(out), [27055000]);
});
check('simulated and real air never share a name', () => {
  const { air } = watched();
  air.hear(frame({ simulated: true, stations: [NAMED] }));
  air.hear(frame());
  assert.equal(air.at(NAMED.hz), null);
});
check('the nearest channel and the axis are the proven ones', () => {
  const { snap } = globalThis.WaveglassStations;
  for (const [[hz, step], is, line] of guards('Stations', 'snap')) assert.equal(snap(hz, step), is, line);
  const db = (t) => t / 10;
  for (const [[was, floor, top], is, line] of guards('Stations', 'scale')) assert.deepEqual(scale(was && was.map(db), db(floor), db(top)), is.map(db), line);
  const air = create(); // on the page's own clock
  for (let i = 0; i < SETTLE; i++) air.signals(frame({ peaks: [{ hz: 97.7e6, db: -20 }] }), FM);
  assert.equal(air.signals(frame({ peaks: [{ hz: 97.7e6, db: -20 }] }), FM)[0].live, true);
});
if (failed) { console.log(`stations: ${failed} failed`); process.exit(1); }
console.log(`stations: ${held} cases held`);

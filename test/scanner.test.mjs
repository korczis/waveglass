// The scan (src/scanner.js) without a page: a band, readings of it, and a clock the test moves.
import assert from 'node:assert/strict';
import '../src/pan.js';
import '../src/scanner.js';
import { guards } from './guards.mjs';

const { create, windows, HANG_MS, LOOK_MS } = globalThis.WaveglassScanner;
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); } };
const BAND = { plan: [{ mhz: 446.006 }, { mhz: 446.019 }, { mhz: 446.031 }], parts: [], width: 6250, step: 6250, stay: 30 };

/** A radio that does what the scan asks: say() makes channels speak, then time passes. */
function radio(band = BAND, rate = 2e6, freq = 446.1e6) {
  let t = 0;
  const r = { dial: freq, freq, rate, open: [], signals: [], settled: true, moves: [], scan: create({ now: () => t }) };
  r.pass = (ms) => {
    for (const end = t + ms; t < end;) {
      t += 100;
      const move = r.scan.step({ channels: r.open.map((hz) => ({ hz, planned: true, open: true })), signals: r.signals.map((hz) => ({ hz, live: true })),
        dial: r.dial, freq: r.freq, rate: r.rate, settled: r.settled });
      if (move) { r.moves.push(move); r.dial = move.listen; if (move.freq) r.freq = move.freq; }
    }
  };
  r.scan.start(band);
  return r;
}

check('it goes to who transmits, waits for the answer, and then to the next, round and round', () => {
  const r = radio();
  r.pass(1000);
  assert.deepEqual(r.moves, [], 'nobody speaks: the dial stays');
  assert.deepEqual(r.scan.state(), { on: true, hz: null, looking: true });
  r.open = [446.019e6];
  r.pass(100);
  assert.equal(r.dial, 446.019e6);
  assert.deepEqual(r.scan.state(), { on: true, hz: 446.019e6, looking: false });
  r.open = [446.031e6];
  r.pass(HANG_MS - 200);
  assert.equal(r.dial, 446.019e6, 'the reply may still come');
  r.open = [446.019e6, 446.031e6];
  r.pass(5000);
  assert.equal(r.dial, 446.019e6, 'it came');
  r.open = [446.006e6, 446.031e6];
  r.pass(HANG_MS + 200);
  assert.equal(r.dial, 446.031e6, 'the next above');
  r.open = [446.006e6];
  r.pass(HANG_MS + 200);
  assert.equal(r.dial, 446.006e6, 'past the last, the first again');
});
check('from one that never stops it moves after the band\'s stay, but not when it is alone', () => {
  const r = radio({ ...BAND, stay: 8 });
  r.signals = [446.05e6];
  r.pass(20000);
  assert.equal(r.moves.length, 1, 'alone: it stays');
  r.signals = [446.05e6, 446.08e6];
  r.pass(200);
  assert.equal(r.dial, 446.08e6);
  r.pass(7000);
  assert.equal(r.dial, 446.08e6);
  r.pass(1500);
  assert.equal(r.dial, 446.05e6);
});
check('a skipped one is passed over until the next scan', () => {
  const r = radio();
  r.scan.skip(); // nothing to skip yet
  r.open = [446.006e6, 446.031e6];
  r.pass(100);
  r.scan.skip();
  r.pass(200);
  assert.equal(r.dial, 446.031e6);
  r.open = [446.006e6];
  r.pass(10000);
  assert.equal(r.dial, 446.031e6, 'only the skipped one speaks');
  r.scan.start(BAND);
  r.pass(100);
  assert.equal(r.dial, 446.006e6);
});
check('a tune by anybody else ends the scan, and so does stop', () => {
  const r = radio();
  r.open = [446.006e6];
  r.pass(100);
  r.dial = 446.1e6;
  r.pass(100);
  assert.deepEqual(r.scan.state(), { on: false, hz: null, looking: false });
  r.scan.start(BAND);
  r.scan.stop();
  r.pass(1000);
  assert.equal(r.moves.length, 1);
});
check('a band wider than the window is walked window by window, and every part of it is looked at', () => {
  const FM = { plan: [], parts: [{ from: 87.5, to: 108 }], width: 220000, step: 100000, stay: 8 };
  const w = windows(FM, 8e6);
  assert.equal(w.length, 3);
  assert.equal(w[0].from, 87.5e6);
  for (const [i, x] of w.entries()) {
    assert.ok(x.from >= x.freq - 4e6 && x.from < x.freq, 'its part begins inside it');
    assert.ok((w[i + 1] ? w[i + 1].from : 108e6) <= x.freq + 4e6, 'and ends inside it');
  }
  assert.deepEqual(windows(FM, 40e6), [], 'one window is enough');
  assert.deepEqual(windows({ plan: [], parts: [] }, 8e6), [], 'a band without edges');
  const r = radio(FM, 8e6, 98e6);
  r.settled = false;
  r.pass(LOOK_MS + 500);
  assert.equal(r.freq, w[0].freq, 'the first, and no further before it was read');
  r.settled = true;
  while (r.moves.length < 4) r.pass(100);
  assert.deepEqual(r.moves.slice(0, 4).map((m) => m.freq), [w[0].freq, w[1].freq, w[2].freq, w[0].freq], 'silent: round again');
  r.signals = [w[0].from]; // a station on the very edge
  r.pass(200);
  assert.equal(r.dial, w[0].from);
  assert.equal(r.scan.state().hz, w[0].from);
});
check('a window\'s edge, where the scan starts, is one the receiver takes at every rate', () => {
  const { reach } = globalThis.WaveglassPan;
  for (const rate of [1200000, 1600000, 2000000, 2400000, 8000000, 20000000]) {
    for (let to = 88; to < 118; to += 0.37) {
      for (const w of windows({ parts: [{ from: 87.5, to }], plan: [] }, rate)) assert.ok(Math.abs(w.freq - w.from) <= reach(rate), `${rate}: ${JSON.stringify(w)}`);
    }
  }
});
check('a signal heard on a planned channel is that channel, not a second stop beside it', () => {
  const r = radio();
  r.open = [446.006e6, 446.031e6];
  r.signals = [446.007e6];
  r.pass(31000);
  assert.deepEqual(r.moves.map((m) => m.listen), [446.006e6, 446.031e6]);
});
check('the windows and the next one heard are the proven ones', () => {
  const { reach } = globalThis.WaveglassPan;
  for (const [[lo, w, near], all, line] of guards('Scanner', 'windows')) {
    globalThis.WaveglassPan.reach = () => near;
    try { assert.deepEqual(windows({ plan: [], parts: [{ from: lo / 1e6, to: (lo + w) / 1e6 }] }, 8e6).map((x) => [x.freq, x.from]), all, line); } finally { globalThis.WaveglassPan.reach = reach; }
  }
  for (const [[open, pos], hz, line] of guards('Scanner', 'next')) {
    const r = radio();
    r.open = [pos];
    r.pass(100);
    assert.equal(r.dial, pos);
    r.open = open;
    r.pass(HANG_MS + 100);
    assert.equal(r.dial, hz, line);
  }
});
check('on the page\'s own clock, with nothing started and with a scan that has not found anybody', () => {
  const scan = create();
  assert.equal(scan.step({}), null);
  scan.start({ ...BAND, plan: [] });
  assert.equal(scan.step({ channels: [], signals: [{ hz: 446.1e6, live: false }], dial: 446.1e6, freq: 446.1e6, rate: 2e6, settled: true }), null);
  assert.deepEqual(scan.step({ channels: [], signals: [{ hz: 446.1e6, live: true }], dial: 446.1e6, freq: 446.1e6, rate: 2e6, settled: true }), { listen: 446.1e6 });
});
console.log(failed ? `${failed} FAILED` : 'scanner: ok');
process.exitCode = failed ? 1 : 0;

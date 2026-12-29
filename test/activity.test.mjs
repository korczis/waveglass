// src/activity.js: who transmitted, where and for how long, read from frames by a clock the test holds.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import '../src/floor.js';
import '../src/floor.js';
import '../src/activity.js';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { frame as heardAt } from './air.mjs';
import { guards } from './guards.mjs';

const { create, density, strongest, lit, middle, looking, HANG_MS, KEPT, WINDOW_MS } = globalThis.WaveglassActivity;
let failed = 0;
let held = 0;
const check = (name, fn) => {
  try { fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); }
};
const PMR = { id: 'pmr446', width: 12500, step: 12500, plan: [{ name: '1', mhz: 446.00625, about: 'calling' }, { name: '5', mhz: 446.05625 }, { name: 'far', mhz: 470 }] };
const FREE = { id: '', width: 12500, step: 12500, plan: [] };
/** A frame of 1 MHz in 1000 bins of 1 kHz, 60 dB down, with `on` = [[hz, dB over the noise]]. */
function frame(on = [], o = {}) {
  const f = { freq: 446e6, rate: 1e6, bins: 1000, floor: -60, simulated: true, ...o };
  f.db = new Array(1000).fill(-60);
  for (const [hz, up] of on) f.db[Math.round((hz - f.freq + 5e5) / 1000 - 0.5)] = -60 + up;
  f.peaks = on.map(([hz, up]) => ({ hz, db: -60 + up }));
  return f;
}
function watched(band) {
  const w = { t: 1000 };
  w.act = create({ now: () => w.t });
  w.see = (on, n = 1, o = {}) => { for (let i = 0; i < n; i++) { w.t += 100; w.act.read(frame(on, o), band, []); } };
  return w;
}

check('a planned channel opens, lasts and closes; a pause in speech does not cut it', () => {
  const w = watched(PMR);
  w.see([], 5);
  assert.deepEqual(w.act.channels().map((c) => [c.name, c.open]), [['1', false], ['5', false]], 'only what the span holds');
  w.see([[446056250, 30]], 10);
  assert.equal(w.act.channels()[1].open, true);
  w.see([], HANG_MS / 100 - 1);
  w.see([[446056250, 20]], 5);
  assert.equal(w.act.log().length, 1, 'one transmission');
  w.see([], 10);
  const [e] = w.act.log();
  assert.deepEqual([e.name, e.snr, e.to - e.from], ['5', 30, 1800]);
  assert.equal(w.act.channels()[1].open, false);
  assert.ok(Math.abs(w.act.channels()[1].duty - 0.55) < 0.05, `duty ${w.act.channels()[1].duty}`);
});
check('a channel and its transmission say where the strongest bin stood, not where the plan has the channel', () => {
  const w = watched(PMR);
  assert.deepEqual(strongest(frame([[446060500, 30]]), 446056250, 12500), { at: 446060500, db: -30 });
  assert.deepEqual(strongest(frame([[446000500, 30]], { db: null }), 446000500, 0), { at: 446000500, db: -200 }, 'the spike alone is nothing');
  w.see([[446060500, 20]], 5);
  w.see([[446053500, 30]], 5); // a louder one in the same channel
  w.see([[446053500, 25]], 5);
  assert.deepEqual([w.act.channels()[1].at, w.act.log()[0].at, w.act.log()[0].snr], [446053500, 446053500, 30]);
  w.see([], HANG_MS / 100 - 1);
  assert.equal(w.act.channels()[1].at, 446053500, 'in a pause it is still who spoke');
  // a louder neighbour's skirt reaches into the open channel: that is not who opened it
  const two = watched({ ...PMR, plan: [{ name: '1', mhz: 446.1 }, { name: '2', mhz: 446.1125 }] });
  two.see([[446103500, 15]], 5);
  two.see([[446103500, 15], [446112500, 40], [446105500, 20]], 3);
  assert.deepEqual(two.act.channels().map((c) => [c.name, c.open, c.at]), [['1', true, 446103500], ['2', true, 446112500]]);
  two.see([[446112500, 40], [446105500, 20]], 3);
  assert.deepEqual([two.act.channels()[0].open, two.act.log()[1].at], [false, 446103500], 'and it ends as itself');
});
check('a burst seen in one look is written down, and a weak peak is not', () => {
  const w = watched(FREE);
  w.see([[446200000, 9]], 3);
  assert.equal(w.act.log().length, 0);
  w.see([[446200000, 25]]);
  w.see([], 10);
  w.see([[446203000, 25]]); // the same transmitter, a bin or three beside
  w.see([], 10);
  assert.deepEqual(w.act.log().map((e) => e.hz), [446200000, 446200000]);
  assert.equal(w.act.channels().length, 1);
});
check('the radio\'s own spike at the centre is no channel', () => {
  const w = watched({ ...PMR, plan: [{ name: 'c', mhz: 446 }] });
  w.see([[446000500, 40]], 5);
  assert.equal(w.act.log().length, 0);
  const under = watched({ ...PMR, width: 1000, plan: [{ name: 'c', mhz: 446 }] }); // no bin of it is left
  under.see([[446000500, 40]], 5);
  assert.equal(under.act.channels()[0].snr, 0);
});
check('the receiver\'s echoes of a strong carrier are nobody\'s transmission', () => {
  const w = watched(FREE);
  // 220 kHz above the centre: its image, and its third and fifth harmonics folded into the span
  w.see([[446.22e6, 40], [445.78e6, 15], [446.34e6, 14], [446.1e6, 13], [445.9e6, 14]], 5);
  assert.deepEqual(w.act.log().map((e) => e.hz).sort(), [445.9e6, 446.22e6], 'a weak one elsewhere counts');
  // both places are read to a bin, and the fifth harmonic moves five times as far as its carrier does:
  // measured on the page, 446.056 on air and its echo at 445.878, 3.3 bins from where it was due
  const wandered = watched(FREE);
  wandered.see([[446.05625e6, 40], [445.878e6, 14]], 5, { freq: 446.1e6 });
  assert.deepEqual(wandered.act.log().map((e) => e.hz), [446.05625e6]);
  const even = watched(FREE);
  even.see([[446.22e6, 40], [445.78e6, 30]], 5);
  assert.equal(even.act.log().length, 2, 'as does a strong one where an echo would be');
});
check('a strong carrier opens its own channel, not the ones its skirt reaches', () => {
  const w = watched({ ...PMR, plan: [{ name: '4', mhz: 446.04375 }, { name: '5', mhz: 446.05625 }, { name: '6', mhz: 446.06875 }] });
  w.see([[446.04375e6, 14], [446.05625e6, 40], [446.06875e6, 14]], 5);
  assert.deepEqual(w.act.channels().filter((c) => c.open).map((c) => c.name), ['5']);
  assert.deepEqual(w.act.log().map((e) => e.name), ['5']);
});
check('the pulse is the most of the span in use in each second, for two minutes', () => {
  const w = watched(FREE);
  w.see([], 5);
  w.see([[446.1e6, 30], [446.2e6, 30]], 1);
  w.see([[446.1e6, 30]], 14);
  assert.deepEqual(w.act.pulse().map((v) => Math.round(v * 1000)), [2, 1, 1]);
  w.see([[446e6, 60]], 10);
  assert.equal(w.act.pulse().at(-1), 0, 'the radio\'s own spike is no use of the band');
  w.see([], 1300);
  assert.equal(w.act.pulse().length, 120);
});
check('a retune starts again, and the log and the channels are bounded', () => {
  const w = watched(FREE);
  for (let i = 0; i < KEPT + 50; i++) { w.see([[446200000, 25]]); w.see([], 6); }
  assert.equal(w.act.log().length, KEPT);
  for (let i = 0; i < 30; i++) w.see(Array.from({ length: 16 }, (_, k) => [445510000 + ((i * 16 + k) % 480) * 1000, 25]));
  assert.ok(w.act.channels().length <= KEPT);
  const before = w.act.since();
  w.see([], 1, { freq: 447e6 });
  assert.equal(w.act.log().length, 0);
  assert.ok(w.act.since() > before);
});
check('the density darkens where a level stays and fades where it left', () => {
  const d = density({ columns: 10, rows: 10 });
  const top = () => Math.max(...d.cells.slice(0, 50).map((_, i) => d.share(i)));
  for (let i = 0; i < 50; i++) d.read(frame([[446200000, 40]]));
  const seen = top();
  assert.ok(seen > 0);
  for (let i = 0; i < 200; i++) d.read(frame());
  assert.ok(top() < seen / 5);
  d.read(frame([], { freq: 447e6 }));
  assert.equal(top(), 0, 'another span starts empty');
});
check('the simulated band without a station is quiet for five minutes: its noise is no transmission', () => {
  globalThis.window = globalThis;
  createRequire(import.meta.url)('../src/demo.js');
  const { synthSpectrum, findPeaks, rng, DEFAULTS: p } = globalThis.WaveglassDemo;
  const [r, w] = [rng(7), watched(FREE)];
  for (let i = 0; i < 3000; i++) {
    const db = synthSpectrum([], p, 1024, r);
    w.t += 100;
    w.act.read({ freq: p.freq, rate: p.rate, bins: 1024, simulated: true, db, ...findPeaks(db, p.freq, p.rate) }, FREE, []);
  }
  assert.deepEqual(w.act.log().map((e) => e.snr), []);
});
check('a channel opens and closes as it is proven to, and its share of the time is the proven one', () => {
  const hz = 446056250;
  for (const [[levels], open, line] of guards('Activity', 'opened')) {
    const w = watched(PMR);
    const seen = levels.map((up) => { w.see(up ? [[hz, up]] : []); return w.act.channels().find((c) => c.hz === hz).open; });
    assert.deepEqual(seen, open, line);
  }
  for (const [[since, log], used, line] of guards('Activity', 'used')) {
    const w = watched(PMR);
    w.t = 0;
    const end = (log[0] ? log[0][1] : 3000) + 500;
    while (w.t < end) w.see(log.some(([a, b]) => w.t + 100 >= a && w.t + 100 < b) ? [[hz, 30]] : []);
    assert.deepEqual(w.act.log().map((e) => [e.from, e.to]), log, line);
    const from = Math.max(w.act.since(), w.t - globalThis.WaveglassActivity.WINDOW_MS);
    assert.equal(from, since, line);
    assert.equal(Math.round(w.act.channels().find((c) => c.hz === hz).duty * (w.t - from)), used, line);
  }
});
check('which neighbours count, where a wide sender stands and how long the radio looked are the proven ones', () => {
  for (const [[spill, rows], on, line] of guards('Activity', 'found')) {
    const given = [...rows].reverse().map(([n, top, core]) => ({ n, top, core, open: false }));
    // of two alike the one listed first is found first, so the loudest is put first where they tie
    given.sort((a, b) => b.top - a.top || a.n - b.n);
    const said = lit(given, (i, j) => spill[Math.abs(given[i].n - given[j].n)] ?? 60);
    assert.deepEqual(given.filter((_, i) => said[i]).map((r) => r.n).sort(), [...on].sort(), line);
  }
  for (const [[lo, hi, full], at, line] of guards('Activity', 'middle')) assert.equal(middle(lo, hi, full), at, line);
  for (const [[since, looks], ms, line] of guards('Activity', 'used')) assert.equal(looking(looks, since), ms, line);
  assert.deepEqual(lit([{ top: 30, core: 30, open: false }, { top: 29, core: 29, open: true }], () => 0), [false, true], 'the one that is on stays');
});
// The bands as they are, and transmitters as samples (test/air.mjs): every rate a radio of drivers/
// has and every transform the page offers. The noise of one kHz is 0 dB.
const { bands } = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8'));
const the = (id) => bands.find((b) => b.id === id);
const FFTS = [1024, 2048, 4096, 8192, 16384];
const RATES = [1.2e6, 1.6e6, 2e6, 2.4e6, 4e6, 8e6, 10e6, 16e6, 20e6];
/** The channels lit, MHz, after `looks` looks at `on` = [[MHz, dB]]. */
function counted(band, kind, on, rate, fft, freq, looks = 1) {
  let t = 1000;
  const act = create({ now: () => t });
  for (let look = 0; look < looks; look++) {
    t += 100;
    act.read(heardAt({ freq, rate, fft, look, on: on.map(([mhz, db]) => ({ hz: mhz * 1e6, kind, db })) }), band, []);
  }
  return act.channels().filter((c) => c.open).map((c) => +(c.hz / 1e6).toFixed(5));
}
const FILL = 0.4; // of the distance between two channels is clear of either
const NEIGHBOURS = [
  // band, how they sound, the loud one, its neighbour, its level alone and beside the other
  ['gsm-900', 'gmsk', 942.4, 942.6, 85, [56, 48]],
  ['marine-vhf', 'nfm', 156.65, 156.675, 60, [34, 26]],
  ['2-m-amateur', 'nfm', 145.5, 145.5125, 60, [34, 26]],
  ['pmr446', 'nfm', 446.05625, 446.06875, 60, [34, 26]],
];
for (const [id, kind, one, two, alone, [loud, soft]] of NEIGHBOURS) {
  check(`${id}: neighbours in use at once each count, and the skirt of a strong one never does, at every rate and transform`, () => {
    const band = the(id);
    const apart = (two - one) * 1e6;
    let told = 0;
    for (const rate of RATES) {
      for (const fft of FFTS) {
        const freq = one * 1e6 + rate * 0.13;
        const at = `${rate / 1e6} MS/s, ${fft}`;
        const strong = counted(band, kind, [[one, alone]], rate, fft, freq, 2);
        const both = counted(band, kind, [[one, loud], [two, soft]], rate, fft, freq);
        // closer than two bins of the frame, two channels are one level: one is lit, it or the one beside
        if (apart < (2 * rate) / 1024) { assert.ok(strong.length === 1 && Math.abs(strong[0] - one) * 1e6 < apart * 1.01, `${at}: ${strong}`); continue; }
        assert.deepEqual(strong, [one], `${at}: one alone`);
        assert.ok(both.includes(one) && both.every((m) => m === one || m === two), `${at}: ${both}`);
        const can = apart / (rate / 1024) >= 3 && apart * FILL / (rate / fft) >= 5;
        if (can) assert.deepEqual(both, [one, two], `${at}: both`);
        told += both.length === 2;
      }
    }
    // what each band opens with: its own rate and the page's transform
    assert.deepEqual(counted(band, kind, [[one, loud], [two, soft]], band.rate, 4096, one * 1e6 + band.rate * 0.13), [one, two]);
    console.log(`      ${id}: told apart in ${told} of ${RATES.length * FFTS.length}`);
  });
}
check('marine channel 8 lights beside a louder 67, three bins away, where the list of peaks has only 67', () => {
  const marine = the('marine-vhf');
  const on = [[156.375, 40], [156.4, 34], [156.8, 38]]; // 67, 8 and 16
  for (const fft of FFTS) {
    const f = heardAt({ freq: marine.mhz * 1e6, rate: marine.rate, fft, on: on.map(([mhz, db]) => ({ hz: mhz * 1e6, kind: 'nfm', db })) });
    assert.equal(f.peaks.length, 2, 'peaks stand eight bins apart at least');
    // the shortest transform spreads a carrier over four bins to each side: 8 is inside the skirt of 67
    assert.deepEqual(counted(marine, 'nfm', on, marine.rate, fft, marine.mhz * 1e6), fft === 1024 ? [156.375, 156.8] : [156.375, 156.4, 156.8], `${fft}`);
  }
});
check('beside a louder one a channel stands at its own middle, and a wide sender at its strongest bin', () => {
  let t = 1000;
  const heard = (band, o) => { const act = create({ now: () => t }); for (let look = 0; look < 2; look++) { t += 100; act.read(heardAt({ ...o, look, on: look ? o.on : [] }), band, []); } return act; };
  const marine = the('marine-vhf');
  const f = { freq: marine.mhz * 1e6, rate: marine.rate, fft: 4096, on: [[156.375, 60], [156.4, 34]].map(([mhz, db]) => ({ hz: mhz * 1e6, kind: 'nfm', db })) };
  const on = heard(marine, f).channels().filter((c) => c.open);
  assert.deepEqual(on.map((c) => +(c.hz / 1e6).toFixed(3)), [156.375, 156.4]);
  for (const c of on) assert.ok(Math.abs(c.at - c.hz) <= Math.max(25000 / 8, marine.rate / 1024), `${c.hz}: ${c.at}`);
  // the edge of the second channel is louder than its own middle: that is the first one's
  const edge = watched({ ...PMR, plan: [{ name: '1', mhz: 446.1 }, { name: '2', mhz: 446.1125 }] });
  edge.see([[446100500, 40], [446107500, 24], [446112500, 20]]);
  assert.deepEqual(edge.act.channels().map((c) => [c.open, c.at]), [[true, 446100500], [true, 446112500]]);
  const wifi = heard(the('wi-fi-2-4-ghz'), { freq: 2437e6, rate: 20e6, on: [{ hz: 2437e6, kind: 'ofdm', db: 60 }] });
  const [e] = wifi.log();
  const seen = wifi.channels().find((c) => c.open);
  assert.ok(Math.abs(e.at - 2437e6) < 8.9e6 && e.at !== e.hz, `${e.at}`);
  assert.equal(seen.at, e.at);
});
check('who talks on under a louder neighbour is in use again at the first look after that one stops', () => {
  const marine = the('marine-vhf');
  const [soft, loud] = [156.4, 156.375];
  let t = 1000;
  const act = create({ now: () => t });
  const see = (on, n) => { for (let i = 0; i < n; i++) { t += 100; act.read(heardAt({ freq: marine.mhz * 1e6, rate: marine.rate, fft: 4096, look: i, on: on.map(([mhz, db]) => ({ hz: mhz * 1e6, kind: 'nfm', db })) }), marine, []); } };
  const lit = () => act.channels().filter((c) => c.open).map((c) => +(c.hz / 1e6).toFixed(3));
  see([[soft, 20]], 5);
  assert.deepEqual(lit(), [soft]);
  see([[soft, 20], [loud, 60]], 20);
  assert.deepEqual(lit(), [loud, soft], 'one 40 dB louder hides nobody here');
  see([[soft, 20]], 5);
  see([[soft, 20], [loud, 70]], 3);
  assert.deepEqual(lit(), [loud, soft], 'as long as a pause in speech may last it stays');
  see([[soft, 20], [loud, 70]], 20);
  assert.deepEqual(lit(), [loud], 'then nobody can tell it from the skirt');
  see([[soft, 20]], 1);
  assert.ok(lit().includes(soft), `in use at the first look, 100 ms later: ${lit()}`);
  see([[soft, 20]], 4);
  assert.deepEqual(lit(), [soft]);
  assert.deepEqual(act.log().filter((e) => e.hz === soft * 1e6).map((e) => e.to === null), [true, false], 'in the log it is two transmissions');
});
check('GSM: four carriers, three side by side, are four', () => {
  assert.deepEqual(counted(the('gsm-900'), 'gmsk', [[942.2, 54], [942.4, 58], [942.6, 52], [945, 48]], 20e6, 4096, 947e6), [942.2, 942.4, 942.6, 945]);
});
check('one Wi-Fi sender counts once, on its own channel, whole or cut by the end of the span; Bluetooth is none', () => {
  const wifi = the('wi-fi-2-4-ghz');
  for (const [mhz, kind, freq, lit, wide] of [
    [2437, 'ofdm', 2437, ['Wi-Fi 6'], 0.88], [2432, 'ofdm', 2437, ['Wi-Fi 5'], 0.7], [2442, 'ofdm', 2437, ['Wi-Fi 7'], 0.7],
    [2412, 'ofdm', 2412, ['Wi-Fi 1'], 0.88], [2447, 'ofdm', 2437, [], 0.4], [2440, 'hop', 2437, [], 0.05], [2437, 'hop', 2436, [], 0.05],
    [2426, 'hop', 2430, ['BLE 38'], 0.05],
  ]) {
    for (const fft of FFTS) {
      let t = 1000;
      const act = create({ now: () => t });
      // half the time: while it pauses the noise is seen
      for (let k = 0; k < 6; k++) { t += 100; act.read(heardAt({ freq: freq * 1e6, rate: 20e6, fft, look: k % 2, on: k % 2 ? [{ hz: mhz * 1e6, kind, db: 60 }] : [] }), wifi, []); }
      assert.deepEqual(act.channels().filter((c) => c.open).map((c) => c.name), lit, `${kind} at ${mhz}, ${fft}`);
      assert.ok(Math.abs(act.pulse()[0] - wide) < 0.14, `${mhz}: ${act.pulse()[0]} of the band`);
    }
  }
  // a span no wider than the sender has no end of it: it is there, and on no channel
  let t = 1000;
  const act = create({ now: () => t });
  for (let k = 0; k < 2; k++) { t += 100; act.read(heardAt({ freq: 2437e6, rate: 8e6, look: k, on: k ? [{ hz: 2437e6, kind: 'ofdm', db: 60 }] : [] }), wifi, []); }
  assert.deepEqual([act.channels().filter((c) => c.open).length, act.pulse()[0] > 0.9], [0, true]);
});
check('a Wi-Fi sender lights no Bluetooth channel, neither one it covers nor one its shoulder reaches', () => {
  for (const [mhz, freq, lit] of [[2432, 2434, ['Wi-Fi 5']], [2437, 2434, ['Wi-Fi 6']]]) {
    let t = 1000;
    const act = create({ now: () => t });
    for (let k = 0; k < 2; k++) { t += 100; act.read(heardAt({ freq: freq * 1e6, rate: 20e6, look: k, on: k ? [{ hz: mhz * 1e6, kind: 'ofdm', db: 75 }] : [] }), the('wi-fi-2-4-ghz'), []); }
    assert.ok(act.channels().some((c) => c.name === 'BLE 38'), 'it is in sight');
    assert.deepEqual(act.channels().filter((c) => c.open).map((c) => c.name), lit, `${mhz}`);
  }
});
check('a Bluetooth burst inside a Wi-Fi sender does not cut it in two', () => {
  let t = 1000;
  const act = create({ now: () => t });
  for (let k = 0; k < 2; k++) { t += 100; act.read(heardAt({ freq: 2437e6, rate: 20e6, look: k, on: k ? [{ hz: 2437e6, kind: 'ofdm', db: 60 }, { hz: 2433e6, kind: 'hop', db: 75 }] : [] }), the('wi-fi-2-4-ghz'), []); }
  assert.deepEqual(act.channels().filter((c) => c.open).map((c) => c.name), ['Wi-Fi 6']);
});
const AIR = { id: 'air', width: 10000, step: 25000, parts: [{ from: 445.9, to: 446.3 }], plan: [{ name: 'a', mhz: 446.1 }, { name: 'b', mhz: 446.4 }, { name: 'c', mhz: 447.2 }] };
check('the last speaker, the log, the share of the time and the pulse stay while the centre moves', () => {
  const w = watched(AIR);
  const b = (o) => w.act[o.all ? 'known' : 'channels']().find((c) => c.name === 'b');
  w.see([[446.1e6, 30], [446.4e6, 30]], 10);
  const since = w.act.since();
  w.see([[446.4e6, 30]], 10, { freq: 446.7e6 }); // a is out of sight, b goes on
  assert.equal(w.act.since(), since);
  assert.deepEqual(w.act.log().map((e) => [e.name, e.to === null]), [['b', true], ['a', false]]);
  assert.deepEqual(w.act.channels().map((c) => c.name), ['b'], 'c lies on the edge of neither');
  assert.deepEqual(w.act.known().map((c) => [c.name, c.seen]), [['a', false], ['b', true], ['c', false]]);
  assert.equal(b({}).duty, 1);
  w.see([], 60, { freq: 447.2e6 });
  assert.deepEqual([w.act.log().length, b({ all: true }).open], [2, false], 'out of sight is on the air no more');
  assert.equal(b({ all: true }).duty, 1, 'and nobody looked at it since');
  assert.equal(w.act.known().find((c) => c.name === 'c').looked, 6000);
  assert.equal(w.act.known().find((c) => c.name === 'c').duty, 0);
  w.see([], 19, { freq: 446.4e6 });
  assert.ok(Math.abs(b({}).duty - 0.5) < 0.05, `half of the time looked at: ${b({}).duty}`);
  assert.equal(w.act.pulse().length, 10, 'one bar a second, over all of it');
  w.see([], 5, { freq: 446.4e6, rate: 2e6 });
  assert.equal(w.act.log().length, 2, 'nor does another rate forget');
  w.see([], WINDOW_MS / 100 + 10, { freq: 447.2e6 });
  assert.deepEqual([b({ all: true }).looked, b({ all: true }).duty], [0, 0], 'two minutes later there is nothing to say');
});
check('while no frame comes nobody looks: a transmission ends there, and the pause is not counted', () => {
  const w = watched(AIR);
  w.see([[446.1e6, 30]], 11);
  w.t += 30000;
  w.see([], 10);
  const [e] = w.act.log();
  const a = w.act.channels()[0];
  assert.deepEqual([e.to - e.from, a.looked], [1000, 1900]);
  assert.ok(Math.abs(a.duty - 1000 / 1900) < 1e-9);
});
check('one that nobody planned is forgotten after two minutes of silence, and the pulse is of the band alone', () => {
  const w = watched(AIR);
  w.see([[446.2e6, 30]], 3);
  assert.equal(w.act.channels().length, 3);
  assert.ok(Math.abs(w.act.pulse()[0] - 1 / 400) < 1e-4, 'of the 400 kHz of its parts');
  w.see([[445.6e6, 30]], 10, {});
  assert.equal(w.act.pulse().at(-1), 0, 'what stands beside the band is none of its use');
  w.see([], 1300);
  assert.equal(w.act.channels().length, 2);
  w.see([[448e6, 30]], 11, { freq: 448.1e6 });
  assert.equal(w.act.pulse().at(-1), 0, 'nor is anything where the band is not in sight');
});
check('where the noise slopes along the span, each channel is judged by the noise of its own place', () => {
  const floors = [-60, -40];
  const act = create();
  const f = frame([[446006250, 5]], { floors });
  f.db = f.db.map((_, i) => -60 + (20 * (i + 0.5)) / 1000);
  act.read(f, PMR, []);
  assert.deepEqual([act.channels().filter((c) => c.open).length, act.pulse()[0], act.log().length], [0, 0, 0], 'a slope is nobody');
  f.db[506] = -30; // 20 dB over the noise there
  f.peaks = [{ hz: 446006500, db: -30 }];
  act.read({ ...f }, PMR, []);
  assert.deepEqual(act.log().map((e) => [e.name, Math.round(e.snr)]), [['1', 20]]);
});
check('under channels wider than their gaps the noise is the lowest seen at each place since the tuning', () => {
  const wide = { id: 'wide', width: 400000, step: 100000, plan: [{ name: 'a', mhz: 445.9 }, { name: 'b', mhz: 446 }] };
  let t = 1000;
  const act = create({ now: () => t });
  const see = (floors, loud, o = {}) => {
    const f = frame([], { floors, ...o });
    if (loud) for (let i = 224; i < 576; i++) f.db[i] = -30; // 352 kHz around 445.9
    t += 100;
    act.read(f, wide, []);
    return act.channels().filter((c) => c.open).map((c) => c.name);
  };
  assert.deepEqual(see([-60, -60, -60], false), []);
  assert.deepEqual(see([-60, -30, -60], true), ['a'], 'a sender that passes for the noise is still one');
  assert.deepEqual(see([-30, -30, -30], true, { gain: { lna: 8 } }), ['a'], 'a silence that short closes nothing');
  t += 60000;
  assert.deepEqual(see([-30, -30, -30], true, { gain: { lna: 8 } }), [], 'with another gain there is nothing to compare with');
});
check('the page\'s own clock and measures, and a band without words for its channels', () => {
  const act = create();
  act.read(frame([[446006250, 30]]), PMR, []);
  assert.deepEqual([act.channels()[0].open, act.channels()[1].about, act.log().length], [true, '', 1]);
  assert.equal(density().cells.length, 256 * 48);
});
// examples/channels.mjs prints the same from a server's stream: here one that sends eight frames and ends.
const gsm = heardAt({ freq: 947e6, rate: 20e6, on: [942.2, 942.4, 945].map((mhz) => ({ hz: mhz * 1e6, kind: 'gmsk', db: 55 })) });
const server = createServer((q, r) => { r.setHeader('content-type', 'text/event-stream'); for (let i = 0; i < 8; i++) r.write(`data: ${JSON.stringify(gsm)}\n\n`); r.end(); });
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const example = (...args) => new Promise((done) => execFile(process.execPath, [fileURLToPath(new URL('../examples/channels.mjs', import.meta.url)), `http://127.0.0.1:${server.address().port}`, ...args], (e, out, err) => done({ code: e ? e.code : 0, out, err })));
const [told, refused] = await Promise.all([example('gsm-900', '20'), example('no-band')]);
server.close();
check('the example prints the channels in use from a server\'s stream, and refuses a band there is none of', () => {
  const said = JSON.parse(told.out);
  assert.deepEqual(said.channels.filter((c) => c.open).map((c) => c.hz), [942.2e6, 942.4e6, 945e6]);
  assert.deepEqual(Object.keys(said.channels[0]), ['hz', 'at', 'name', 'about', 'planned', 'seen', 'snr', 'open', 'last', 'looked', 'duty']);
  assert.equal(said.log.length, 3);
  assert.deepEqual([refused.code, /no band no-band: .*gsm-900/.test(refused.err)], [1, true]);
});
console.log(failed ? `activity: ${failed} failed` : `activity: ${held} cases held`);
process.exitCode = failed ? 1 : 0;

// Aircraft through the page's own receiver, at the centre and the rate the page itself picks: a click on
// ADS-B, a dial at 1090 and a link, at every rate of every radio there is a record for.
//
// The signal is the example of protocols/mode-s.rhai, and beside it a real one: testfiles/modes1.bin of
// https://github.com/antirez/dump1090 (0.18 s at 2 MS/s around 1090 MHz, 713736 bytes). It is not in this
// repository: that project is BSD-3-Clause, and says nothing of the file itself, which holds real aircraft.
// Fetch it and name it, or its tests say loudly that they did not run:
//
//   WAVEGLASS_MODES1=<path to modes1.bin> node --test test/aircraft-recording.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/band-list.js';
import '../src/carrier.js';
import '../src/pan.js';
import '../src/devices.js';

const { place, held } = globalThis.WaveglassCarrier;
const { opens } = globalThis.WaveglassBandList;
const { centred, placed } = globalThis.WaveglassPan;
const { receiver, air } = globalThis.WaveglassDevices;
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url));
const { protocols } = JSON.parse(read('server/protocols.json'));
const adsb = JSON.parse(read('server/bands.json')).bands.find((b) => b.id === 'ads-b');
const radios = protocols.map((p) => p.radio);
const drivers = ['rtlsdr', 'hackrf', 'sim'].map((n) => JSON.parse(read(`drivers/${n}.json`)));
const { exports: wasm } = await WebAssembly.instantiate(await WebAssembly.compile(read('src/wasm/agdsp.wasm')), {});

/** Every tuning the page ends in, by what the reader did and at which rate the radio stood: { how, freq, rate }. */
function tunings() {
  const all = new Map();
  for (const d of drivers) {
    const [lo, hi] = [d.freq.min, d.freq.max];
    const limits = { rates: d.rates, freq: [lo, hi] };
    for (const rate of d.rates) {
      const now = { freq: 98e6, rate };
      const click = place(opens(adsb, [lo, hi]), adsb, radios, { ...limits, rate });
      const dial = { rate, ...held({ freq: centred({ listen: 1090e6, ...now, guard: 2e5, beside: 3e5, lo, hi }), listen: 1090e6 }, adsb, radios, { ...limits, now }) };
      const link = held({ freq: 1092e6, listen: 1090e6, rate }, adsb, radios, limits);
      for (const [how, at] of Object.entries({ click, dial, link })) all.set(`${placed({ ...at, lo, hi })} ${at.rate}`, { how: `${how} on ${d.label} at ${rate / 1e6} MS/s`, freq: at.freq, rate: at.rate });
    }
  }
  return [...all.values()];
}
/** What the receiver lists of `iq` around `freq`. */
function listed(iq, freq, rate) {
  const rx = receiver(wasm, rate, protocols);
  const part = 131072;
  for (let p = 0; p < iq.length; p += part) rx.feed(iq.subarray(p, p + part), freq, 100 + Math.min(iq.length, p + part) / 2 / rate);
  const report = rx.report();
  rx.free();
  return report;
}
const seeded = (s) => () => { s = (s * 48271) % 2147483647; return s / 2147483647; };

test('the aircraft of the example are listed with their places from wherever a click, a dial or a link ends', () => {
  const [record, all] = [protocols.find((p) => p.id === 'mode-s'), tunings()];
  assert.ok(all.length >= 6, `${all.length} tunings`);
  for (const { how, freq, rate } of all) {
    for (const [dbfs, noise] of [[-20, -50], [-45, -65], [-20, -90]]) { // near, twenty-five decibels weaker, and with next to no noise
      const { devices } = listed(air([{ protocol: 'mode-s', mhz: 1090, dbfs, every_s: 0.25 }], [record], rate, freq, seeded(7))(Math.round(rate * 0.5), 0, noise), freq, rate);
      assert.equal(devices.filter((d) => 'latitude' in d.values).length, 3, `${how}: centre ${freq / 1e6}, ${dbfs} dBFS: ${devices.length} listed`);
    }
  }
  console.log(`     ${all.length} tunings, each near and weak`);
});

const file = process.env.WAVEGLASS_MODES1;
const skip = file ? false : 'NOT RUN: WAVEGLASS_MODES1 names no recording (testfiles/modes1.bin of antirez/dump1090)';
if (skip) console.error(`*** the tests of a real signal were ${skip} ***`);
/** The recording around another centre, at another rate and level: straight lines between its samples, a mix, and 8 bits. */
function heardAt(raw, freq, rate, db = 0) {
  const k = rate / 2e6;
  const n = Math.floor((raw.length / 2 - 1) * k);
  const [out, turn, gain, random] = [new Float32Array(2 * n), (2 * Math.PI * (1090e6 - freq)) / rate, 10 ** (db / 20), seeded(9)];
  const eight = (v) => Math.max(-128, Math.min(127, Math.round(v * gain * 127 + random() - 0.5))) / 128;
  for (let i = 0; i < n; i++) {
    const [a, f] = [Math.floor(i / k), i / k - Math.floor(i / k)];
    const at = (j) => ((raw[2 * a + j] - 127.5) * (1 - f) + (raw[2 * a + 2 + j] - 127.5) * f) / 128;
    const [re, im, c, s] = [at(0), at(1), Math.cos(turn * i), Math.sin(turn * i)];
    out[2 * i] = eight(re * c - im * s);
    out[2 * i + 1] = eight(re * s + im * c);
  }
  return out;
}

test('real aircraft are listed from wherever a click, a dial or a link ends', { skip }, () => {
  const raw = readFileSync(file);
  assert.equal(createHash('sha256').update(raw).digest('hex'), '3a33e16025da8669149c780075950b4e908ca036ea21f9583c113f60d5fb3094', 'it is the recording the figures were measured on');
  for (const { how, freq, rate } of tunings()) {
    const { devices, bursts } = listed(heardAt(raw, freq, rate), freq, rate);
    console.log(`     ${how}: centre ${freq / 1e6} at ${rate / 1e6} MS/s, ${devices.length} aircraft in ${bursts} messages`);
    assert.ok(devices.length >= 1 && bursts >= 100, `${how}: ${devices.length} in ${bursts}`);
  }
});

test('real aircraft twenty decibels weaker are still listed', { skip }, () => {
  const raw = readFileSync(file);
  const { devices, bursts } = listed(heardAt(raw, 1090e6, 2e6, -20), 1090e6, 2e6);
  console.log(`     20 dB weaker: ${devices.length} aircraft in ${bursts} messages`);
  assert.ok(devices.length >= 1 && bursts >= 100);
});

// What the page says of aircraft (src/aircraft.js): who is still there, and why there are none.
// Run: node --test test/aircraft.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/band-list.js';
import '../src/carrier.js';
import '../src/aircraft.js';

const { present, why } = globalThis.WaveglassAircraft;
const json = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const { protocols } = json('server/protocols.json');
const record = protocols.find((p) => p.id === 'mode-s');
const limits = (name) => { const d = json(`drivers/${name}.json`); return { rates: d.rates, freq: [d.freq.min, d.freq.max] }; };
const plane = (last, values = {}, protocol = 'mode-s') => ({ device: 1, protocol, last, values });

test('an aircraft silent for a minute is gone by the radio\'s clock, and a thermometer is not', () => {
  assert.equal(record.silent_s, 60);
  const devices = [plane(100), plane(99.9), plane(1, {}, 'nexus-th'), plane(1, {}, 'one of tomorrow')];
  const frame = { t: 160, devices: { bursts: 7, devices } };
  assert.deepEqual(present(frame, protocols), { bursts: 7, devices: [devices[0], devices[2], devices[3]] });
  assert.equal(present({ ...frame, t: 100 }, protocols), frame.devices, 'nothing to leave out: as it came');
  assert.equal(present({ devices: frame.devices }, protocols), frame.devices, 'a radio that says no time');
  assert.deepEqual([null, undefined, {}].map((d) => present({ t: 1, devices: d }, protocols)), [null, undefined, {}]);
});

const said = (frame, radio = 'hackrf') => why({ freq: 1092e6, rate: 8e6, devices: { devices: [] }, ...frame }, record, limits(radio));

test('one that has a place needs no reason, and one that has none is waited for', () => {
  assert.equal(said({ devices: { devices: [plane(1), plane(1, { latitude: 50, longitude: 14 })] } }), null);
  const waits = said({ devices: { devices: [plane(1, { callsign: 'SIM1' }), plane(1), plane(1, {}, 'nexus-th')] } });
  assert.deepEqual([waits.kind, waits.fix], ['placeless', false]);
  assert.match(waits.text, /^Aircraft heard: 2\. None has said its place yet/);
});

test('an older program, a centre, a rate, a radio and a silent sky are told apart', () => {
  assert.deepEqual([said({ devices: undefined }).kind, said({ devices: null }).kind], ['old', 'old']);
  assert.match(said({ devices: undefined }).text, /older program without a decoder of aircraft/);
  // an older program lists nothing from a dead centre and does not know why; a newer one says null
  for (const devices of [{ devices: [] }, null]) {
    const centre = said({ devices, rate: 2.4e6, freq: 1091e6 }, 'rtlsdr');
    assert.deepEqual([centre.kind, centre.fix], ['centre', true]);
    assert.match(centre.text, /tune between 1089\.8 and 1090\.2 MHz/);
  }
  const rate = said({ rate: 20e6 });
  assert.deepEqual([rate.kind, rate.fix], ['rate', true]);
  assert.match(rate.text, /choose one from 2 to 10 MS\/s/);
  const away = said({ devices: null, freq: 98e6 });
  assert.deepEqual([away.kind, away.fix], ['centre', true]);
  assert.match(away.text, /^Aircraft send on 1090 MHz, and the radio looks elsewhere: from 94 to 102 MHz/);
  const slow = { rates: [1.2e6], freq: [24e6, 1766e6] };
  const low = { rates: [8e6], freq: [1e6, 500e6] };
  const high = { rates: [8e6], freq: [2e9, 6e9] };
  for (const l of [slow, low, high]) {
    const narrow = why({ freq: 1090e6, rate: 1.2e6, devices: null }, record, l);
    assert.deepEqual([narrow.kind, narrow.fix], ['narrow', false]);
    assert.match(narrow.text, /takes 1090 MHz and a sample rate from 2 to 10 MS\/s/);
  }
  const quiet = said({});
  assert.deepEqual([quiet.kind, quiet.fix], ['quiet', false]);
  assert.match(quiet.text, /^The radio listens on 1090 MHz and hears no aircraft/);
  assert.equal(why({ freq: 1090e6, rate: 2e6, devices: {} }, record, limits('rtlsdr'), (text, ...v) => `${v}`).text, '1090');
});

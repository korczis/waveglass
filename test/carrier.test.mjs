// Where a band is opened so that the devices that send in it are read (src/carrier.js), over the
// repository's bands, protocol records and drivers. Run: node --test test/carrier.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/band-list.js';
import '../src/carrier.js';
import '../src/pan.js';

const { reads, needs, place, why } = globalThis.WaveglassCarrier;
const json = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const radios = json('server/protocols.json').protocols.map((p) => p.radio);
const { bands } = json('server/bands.json');
const adsb = bands.find((b) => b.id === 'ads-b');
const aircraft = radios.find((r) => r.kind === 'mode-s');
const drivers = ['rtlsdr', 'hackrf', 'sim'].map((name) => json(`drivers/${name}.json`));
/** What the page asks a radio for once a band is clicked: src/app.js opens, then keeps the station in reach. */
function opened(band, { rates, freq: range }, rate) {
  const [lo, hi] = [range.min, range.max];
  const at = place(globalThis.WaveglassBandList.opens(band, [lo, hi]), band, radios, { rates, rate, freq: [lo, hi] });
  return { ...at, freq: globalThis.WaveglassPan.placed({ ...at, listen: at.listen || at.freq, lo, hi }) };
}

test('ADS-B opens where aircraft are read, at every rate of every radio', () => {
  for (const d of drivers) {
    for (const rate of d.rates) {
      const at = opened(adsb, d, rate);
      assert.ok(reads(aircraft, at.rate, at.freq), `${d.label} at ${rate}: ${at.freq} at ${at.rate}`);
      assert.equal(at.listen, 1090e6);
    }
  }
  const at = (rates, rate) => { const o = opened(adsb, { rates, freq: { min: 24e6, max: 1766e6 } }, rate); return [o.freq / 1e6, o.rate / 1e6]; };
  assert.deepEqual([at([2e6], 2e6), at([2.4e6], 2.4e6), at([4e6], 4e6), at([8e6], 8e6)], [[1090, 2], [1090.2, 2.4], [1091, 4], [1092, 8]]);
  assert.deepEqual(at([1.2e6, 1.6e6, 2e6, 2.4e6], 1.2e6), [1090, 2], 'the narrowest rate that suffices, where the one asked for does not');
  assert.deepEqual(at([8e6, 10e6, 16e6], 16e6)[1], 10, 'the widest the receiver takes');
});

test('a radio that never suffices keeps its rate, and a band without devices its centre', () => {
  const asked = { freq: 1092e6, listen: 1090e6 };
  assert.deepEqual(place(asked, adsb, radios, { rates: [1.2e6], rate: 1.2e6, freq: [24e6, 1766e6] }), { ...asked, rate: 1.2e6 });
  for (const b of bands.filter((x) => x.id !== 'ads-b')) {
    const at = { freq: Math.round(b.mhz * 1e6), listen: 0 };
    assert.deepEqual(place(at, b, radios, { rates: [2.4e6], rate: 2.4e6, freq: [1e6, 6e9] }), { ...at, rate: 2.4e6 }, b.id);
  }
  assert.equal(place(asked, adsb, radios, { rates: [8e6], rate: 8e6, freq: [1e6, 1090.5e6] }).freq, 1090.5e6, 'never past what the radio tunes');
});

test('what is missing is said where a carrier is in view and is not read', () => {
  const need = needs(radios, 2.4e6, 1091.01e6);
  assert.deepEqual(need, { hz: 1090e6, rates: [2e6, 10e6], centre: [1089.8e6, 1090.2e6] });
  assert.equal(why(need), 'A device that sends on 1090 MHz is in view and cannot be read from this centre: tune between 1089.8 and 1090.2 MHz.');
  assert.equal(why(needs(radios, 1.6e6, 1090e6)), 'A device that sends on 1090 MHz is in view and cannot be read at this sample rate: choose one from 2 to 10 MS/s.');
  assert.equal(needs(radios, 20e6, 1090e6).centre, null);
  assert.equal(why(need, (text, ...v) => `${text.length > 40} ${v}`), 'true 1090,1089.8,1090.2');
  assert.deepEqual([needs(radios, 2.4e6, 1090.2e6), needs(radios, 2.4e6, 98e6)], [null, null]);
});

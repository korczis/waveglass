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

const { held } = globalThis.WaveglassCarrier;
const { centred } = globalThis.WaveglassPan;
const FM = bands.find((b) => b.id === 'fm-broadcast');
/** The radio's limits as the page has them. */
const offers = (d) => ({ rates: d.rates, freq: [d.freq.min, d.freq.max] });
/** Where the page goes for a dial at `listen`, as listenUpdate() of src/app.js asks. */
function dialled(listen, now, d, band = adsb) {
  const { freq: [lo, hi], rates } = offers(d);
  const freq = centred({ listen, freq: now.freq, rate: now.rate, guard: 2e5, beside: 3e5, lo, hi });
  const at = held(freq === now.freq ? { listen } : { freq, listen }, band, radios, { now, rates, freq: [lo, hi] });
  return { freq: now.freq, rate: now.rate, ...at };
}

test('a dial at 1090 ends where aircraft are read, from every rate of every radio and wherever it stood', () => {
  let tried = 0;
  for (const d of drivers) {
    for (const rate of d.rates) {
      for (const freq of [26.99e6, 98e6, 1088.9e6, 1089.5e6, 1090e6, 1091e6, 1092e6, 1097e6]) {
        const at = dialled(1090e6, { freq, rate }, d);
        const { lo, hi } = { lo: d.freq.min, hi: d.freq.max };
        const placed = globalThis.WaveglassPan.placed({ ...at, listen: 1090e6, lo, hi });
        assert.equal(placed, at.freq, 'the receiver reaches the dial from there');
        assert.ok(d.rates.includes(at.rate) && reads(aircraft, at.rate, at.freq), `${d.label} at ${rate} from ${freq}: ${at.freq} at ${at.rate}`);
        tried += 1;
      }
    }
  }
  assert.equal(tried, 8 * drivers.reduce((n, d) => n + d.rates.length, 0));
  const [rtl, hackrf] = drivers;
  assert.equal(dialled(1090e6, { freq: 98e6, rate: 20e6 }, hackrf).rate, 8e6, 'the band\'s own rate where the radio has it');
  assert.equal(dialled(1090e6, { freq: 98e6, rate: 1.2e6 }, rtl).rate, 2.4e6, 'else the widest below it');
  assert.deepEqual(held({ listen: 1090e6 }, adsb, radios, { now: { freq: 1091e6, rate: 4e6 }, ...offers(hackrf) }), { listen: 1090e6 }, 'what reads already stays');
});

test('a link ends there too, with a rate or without, and keeps a rate that suits', () => {
  const link = (at, d) => held(at, adsb, radios, offers(d));
  for (const d of drivers) {
    for (const rate of [undefined, 0.25e6, ...d.rates]) {
      for (const at of [{ freq: 1090e6 }, { freq: 1092e6 }, { freq: 1092e6, listen: 1090e6 }, { freq: 1086e6, listen: 1090e6 }]) {
        const to = { ...link({ ...at, ...(rate && { rate }) }, d) };
        assert.ok(d.rates.includes(to.rate) && reads(aircraft, to.rate, to.freq), `${d.label} ${JSON.stringify(at)} at ${rate}: ${JSON.stringify(to)}`);
        if (aircraft.within * 2e6 <= rate && rate <= 10e6) assert.equal(to.rate, rate);
      }
    }
  }
  assert.deepEqual(link({ freq: 1092e6, listen: 1090e6, rate: 8e6 }, drivers[1]), { freq: 1092e6, listen: 1090e6, rate: 8e6 });
});

test('what is listened to, a dial beside the carrier and a radio that cannot are left alone', () => {
  const now = { freq: 98e6, rate: 2.4e6 };
  const rtl = offers(drivers[0]);
  for (const [at, band, limits] of [
    [{ freq: 97.7e6, listen: 98e6 }, FM, rtl], [{ listen: 98e6 }, undefined, rtl], [{ freq: 1093e6, listen: 1092.5e6 }, adsb, rtl],
    [{ freq: 98e6 }, adsb, rtl], [{ freq: 1089.7e6, listen: 1090e6 }, adsb, { rates: [1.2e6], freq: rtl.freq }]]) {
    assert.equal(held(at, band, radios, { now, ...limits }), at);
  }
  const wide = bands.find((b) => b.id === '433-mhz-ism');
  const at = { freq: 433.62e6, listen: 433.92e6, rate: 20e6 };
  assert.equal(held(at, wide, radios, { now, ...offers(drivers[1]) }) === at, wide.audible, 'a band with something to hear keeps the span the reader chose');
});

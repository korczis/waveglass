// The gain of a band (src/band-gain.js) over the repository's bands and drivers.
// Run: node --test test/band-gain.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import '../src/bands.js';
import '../src/band-gain.js';

const { wanted, change, standing, found } = globalThis.WaveglassBandGain;
const json = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const { bands } = json('server/bands.json');
const adsb = bands.find((b) => b.id === 'ads-b');
const fm = bands.find((b) => b.id === 'fm-broadcast');
const drivers = Object.fromEntries(readdirSync(new URL('../drivers/', import.meta.url)).filter((n) => n.endsWith('.json')).map((n) => [n.slice(0, -5), json(`drivers/${n}`)]).filter(([, d]) => d.gains)); // a device that is no receiver has none

test('ADS-B asks a HackRF for LNA 32 and VGA 50, and a dongle for all its tuner has', () => {
  assert.deepEqual(wanted(adsb, drivers.hackrf.gains), { lna: 32, vga: 50 });
  assert.deepEqual(wanted(adsb, drivers.rtlsdr.gains), { tuner: drivers.rtlsdr.gains[0].max });
  assert.deepEqual([wanted(fm, drivers.hackrf.gains), wanted(undefined, drivers.hackrf.gains), wanted(adsb, [])], [{}, {}, {}]);
});

test('what is asked for is always a step the radio offers, and never a switch', () => {
  for (const d of Object.values(drivers)) {
    for (const db of [0, 1, 7, 33, 100]) {
      const all = { gain: Object.fromEntries([...d.gains, ...d.switches].map((s) => [s.id, db])) };
      const got = wanted(all, d.gains);
      assert.deepEqual(Object.keys(got), d.gains.map((s) => s.id), `${d.label}: the stages, and no switch`);
      for (const s of d.gains) assert.ok(got[s.id] >= s.min && got[s.id] <= s.max && (got[s.id] - s.min) % s.step === 0, `${d.label} ${s.id} ${got[s.id]}`);
    }
  }
  assert.deepEqual(wanted({ gain: { g: 1 } }, [{ id: 'g', min: 5, max: 9, step: 2 }]), { g: 5 }, 'less than the least is the least');
});

test('no band names a switch, and each names stages some driver has', () => {
  const [stages, switches] = ['gains', 'switches'].map((k) => new Set(Object.values(drivers).flatMap((d) => d[k].map((s) => s.id))));
  for (const b of bands) for (const id of Object.keys(b.gain || {})) assert.ok(stages.has(id) && !switches.has(id), `${b.id}: ${id}`);
  const schema = json('server/band.schema.json');
  const { check } = globalThis.WaveglassBands;
  const band = { label: 'X', mhz: 100, mode: 'am' };
  assert.deepEqual(check({ ...band, gain: { lna: 8 } }, schema), []);
  assert.match(check({ ...band, gain: { lna: true } }, schema)[0], /gain\.lna is an integer/);
  assert.match(check({ ...band, gain: { lna: 101 } }, schema)[0], /between 0 and 100/);
});

test('a band sets its gain, the next one gives back what stood before, and a hand and a link win', () => {
  const stages = drivers.hackrf.gains;
  const now = { lna: 24, vga: 20, amp: 0 };
  const open = change({ band: adsb, stages, now, kept: null });
  assert.deepEqual(open, { gains: { lna: 32, vga: 50 }, kept: { set: { lna: 32, vga: 50 }, was: { lna: 24, vga: 20 } } });
  const { kept } = open;
  assert.deepEqual(change({ band: fm, stages, now: { lna: 32, vga: 50 }, kept }), { gains: { lna: 24, vga: 20 }, kept: null });
  assert.deepEqual(change({ band: undefined, stages, now: { lna: 32, vga: 30 }, kept }).gains, { lna: 24 }, 'a slider moved by hand stays');
  assert.deepEqual(change({ band: adsb, stages, now: { lna: 32, vga: 50 }, kept }).kept.was, { lna: 24, vga: 20 }, 'opened twice, it remembers the first');
  assert.deepEqual(change({ band: adsb, stages, now, kept: null, own: { vga: 10 } }), { gains: { lna: 32 }, kept: { set: { lna: 32 }, was: { lna: 24 } } });
  assert.deepEqual(change({ band: fm, stages, now: { lna: 32, vga: 50 }, kept, own: { lna: 8 } }).gains, { vga: 20 });
  assert.deepEqual(change({ band: fm, stages, now, kept: null }), { gains: {}, kept: null });
});

test('the address of the page loaded again names the gain the band set, and what stood before is still known', () => {
  const stages = drivers.hackrf.gains;
  const kept = { set: { lna: 32, vga: 50 }, was: { lna: 24, vga: 20 } };
  // the simulated radio starts at its own gain, so the address sets it again
  assert.deepEqual(change({ band: adsb, stages, now: { lna: 24, vga: 20 }, kept, own: { lna: 32, vga: 50 } }), { gains: {}, kept });
  assert.deepEqual(change({ band: adsb, stages, now: { lna: 24, vga: 20 }, kept, own: { lna: 32, vga: 30 } }).kept, { set: { lna: 32 }, was: { lna: 24 } }, 'a stage the link sets otherwise is the link\'s');
  assert.deepEqual(change({ band: fm, stages, now: { lna: 32, vga: 50 }, kept, own: { lna: 32 } }), { gains: { vga: 20 }, kept: null });
});

test('a stage somebody moved is no longer the band\'s', () => {
  const kept = { set: { lna: 32, vga: 50 }, was: { lna: 24, vga: 20 } };
  assert.deepEqual(standing(kept, { lna: 32, vga: 50, amp: 0 }), kept);
  assert.deepEqual(standing(kept, { lna: 32, vga: 30 }), { set: { lna: 32 }, was: { lna: 24 } });
  assert.deepEqual([standing(kept, { lna: 24, vga: 20 }), standing(null, { lna: 32 }), standing(kept, {})], [null, null, null]);
});

test('a radio somebody else left with the gain of the band gets its own start back, and nothing less than all of it counts', () => {
  const stages = drivers.hackrf.gains;
  const [lna, vga] = stages.map((s) => s.default);
  const kept = found(adsb, stages, { lna: 32, vga: 50, amp: 0 });
  assert.deepEqual(kept, { set: { lna: 32, vga: 50 }, was: { lna, vga } });
  assert.deepEqual(change({ band: fm, stages, now: { lna: 32, vga: 50 }, kept }).gains, { lna, vga });
  assert.deepEqual(found(adsb, drivers.rtlsdr.gains, { tuner: 49 }).was, { tuner: drivers.rtlsdr.gains[0].default });
  assert.equal(found(adsb, stages, { lna: 32, vga: 48 }), null, 'a hand was there');
  assert.deepEqual([found(fm, stages, { lna: 32, vga: 50 }), found(undefined, stages, { lna: 32, vga: 50 }), found(adsb, stages.map(({ default: _, ...s }) => s), { lna: 32, vga: 50 })],
    [null, null, null], 'a band without a gain, no band, and a radio that does not say its start');
});

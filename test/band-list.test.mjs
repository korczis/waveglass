// The list of bands (src/band-list.js), over the bands of the repository and over invented ones.
// Run: node --test test/band-list.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/band-list.js';

const { edges, reach, opens, heard, use, range, brief, rows } = globalThis.WaveglassBandList;
const { bands } = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8'));
const band = (more) => ({ id: 'x', label: 'X', about: 'About X.', mhz: 100, mode: 'am', plan: [], parts: [], panels: ['log'], audible: true, ...more });
const RTL = [24e6, 1766e6];
const WORDS = { say: (t) => t, word: (t) => t, esc: (t) => t.replace(/</g, '&lt;'), modes: { wfm: { label: 'WFM' }, nfm: { label: 'NFM' }, am: { label: 'AM' }, 'waveglass.profile.analog.fm.citizens-band': { label: 'CB FM' } }, limits: RTL };

test('a band lies from the lowest to the highest of its parts and channels', () => {
  assert.deepEqual(edges(band({ parts: [{ from: 99, to: 101 }], plan: [{ mhz: 98.5 }, { mhz: 100 }] })), { from: 98.5e6, to: 101e6 });
  assert.deepEqual(edges(band()), { from: 100e6, to: 100e6 });
  assert.equal(range(band({ parts: [{ from: 433.05, to: 434.79 }] })), '433.05–434.79');
  assert.equal(range(band({ mhz: 1090 })), '1090');
  const short = (from, to) => brief(band({ parts: [{ from, to }] }));
  assert.deepEqual([short(433.05, 434.79), short(156, 162.05), short(2400, 2483.5), short(1090, 1090)], ['433–434.8', '156–162.1', '2400–2484', '1090']);
  for (const b of bands) {
    const [from, to = from] = brief(b).split('–').map(Number);
    assert.ok(from * 1e6 <= edges(b).from && to * 1e6 >= edges(b).to, b.id);
  }
});
test('the bands stand as they lie in the spectrum, and nobody numbers them', () => {
  const from = bands.map((b) => edges(b).from);
  assert.deepEqual(from, [...from].sort((a, b) => a - b));
  assert.ok(bands.every((b) => !('order' in b)));
});
test('the radio receives all of a band, a part or nothing, and opens it only where it can', () => {
  const wifi = band({ mhz: 2437, parts: [{ from: 2400, to: 2483.5 }] });
  assert.deepEqual([reach(wifi, RTL), opens(wifi, RTL)], ['no', null]);
  assert.equal(reach(band({ mhz: 10 }), RTL), 'no');
  const edge = band({ mhz: 1770, start: 1768, parts: [{ from: 1760, to: 1780 }] });
  assert.deepEqual([reach(edge, RTL), opens(edge, RTL)], ['part', { freq: 1766e6, listen: 1766e6 }]);
  assert.equal(reach(band({ parts: [{ from: 20, to: 30 }] }), RTL), 'part');
  assert.deepEqual([reach(band(), RTL), opens(band(), RTL)], ['all', { freq: 100e6, listen: 0 }]);
});
test('a band in view says how many signals stand in it; one out of view says nothing', () => {
  const fm = band({ parts: [{ from: 87.5, to: 108 }] });
  const signals = [{ hz: 87.5e6 }, { hz: 99e6 }, { hz: 108.1e6 }];
  assert.equal(heard(fm, signals, { freq: 98e6, rate: 8e6 }), 2);
  assert.equal(heard(fm, [], { freq: 98e6, rate: 8e6 }), 0);
  assert.equal(heard(fm, signals, { freq: 120e6, rate: 8e6 }), null);
  assert.equal(heard(fm, signals, { freq: 60e6, rate: 8e6 }), null);
});
test('a band is listened to, read or watched', () => {
  assert.deepEqual([band(), band({ audible: false, panels: ['devices', 'log'] }), band({ audible: false })].map(use), ['listen', 'data', 'view']);
});
test('a row says the name, the limits and what one does there; one out of range says so', () => {
  const of = (b, on = {}) => rows([b], { ...WORDS, ...on });
  assert.match(of(band({ label: 'A<b' })), /A&lt;b<\/span>[\s\S]*>100<\/span>[\s\S]*>AM<\/span>/);
  assert.match(of(band({ audible: false })), />view<\/span>/);
  assert.match(of(band()), /data-reach="all"[^>]*title="100 MHz\. About X\."/);
  assert.match(of(band({ mhz: 2400 })), /data-reach="no"[^>]*title="2400 MHz\. This radio does not receive it"[\s\S]*out of range/);
  assert.match(of(band({ parts: [{ from: 20, to: 30 }] })), /data-reach="part"[^>]*title="20–30 MHz\. This radio receives a part of it"/);
  assert.match(of(band(), { page: (b) => `<a>${b.id}</a>` }), /<a>x<\/a>/);
  assert.match(of(band({ parts: [{ from: 122, to: 123.05 }] }), { named: false }), />122–123\.05<\/span>/);
  assert.doesNotMatch(of(band(), { named: false }), />X</);
  assert.deepEqual(['Radio', 'Radio microphones', 'Bezdrátové mikrofony profesionální'].map((label) => of(band({ label })).match(/lg:min-h-(\d+)/)[1]), ['8', '12', '16']);
  assert.deepEqual([/gap-1.5 ps-6.5 /.test(of(band(), { inset: true })), /gap-1.5 ps-6.5 /.test(of(band()))], [true, false]);
  assert.equal(rows(bands, WORDS).match(/<li /g).length, bands.length);
});

test('both translations of the waterway band reserve four lines before the font loads', () => {
  for (const label of ['Komunikace na vodních cestách', 'Inland waterway communications']) {
    const row = rows([band({ label })], { ...WORDS, inset: true });
    assert.match(row, /lg:min-h-16/);
    assert.ok(row.includes(label));
  }
});

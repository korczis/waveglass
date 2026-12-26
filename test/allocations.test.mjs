// The frequency plan in the page (src/allocations.js), over the regulator's plan and a small one.
// Run: node --test test/allocations.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';

const { trim, ask, views, script, here, groups, kindOf } = globalThis.WaveglassAllocations;
const { check, complete, at, interpreter } = globalThis.WaveglassBands;
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const CZ = JSON.parse(read('server/allocations/cz.json'));
const BANDS = JSON.parse(read('server/bands.json')).bands;
const SCHEMA = JSON.parse(read('server/band.schema.json'));
const names = (hz, near) => ask(CZ, hz, near).uses.map((u) => CZ.uses[u.id].name.en);
const words = { newTab: '', say: (t) => t, esc: (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;') };

test('a frequency has the narrowest use first, and each use once', () => {
  assert.equal(names(446.00625e6)[0], 'PMR 446');
  assert.equal(names(161.975e6)[0], 'AIS');
  assert.equal(names(121.5e6)[0], 'SAR (communications)');
  assert.equal(names(121.504e6, 6250)[0], 'SAR (communications)');
  assert.ok(!names(121.504e6).includes('SAR (communications)'));
  assert.equal(names(947e6).filter((n) => n === 'Digital cellular').length, 1);
});
test('every frequency of the plan has one block, and nothing outside it has', () => {
  for (const b of CZ.blocks) {
    assert.equal(ask(CZ, b.from).block, b);
    assert.equal(ask(CZ, b.to - 1).block, b);
  }
  assert.deepEqual(ask(CZ, 562e6).channels, [{ id: '34', name: '32' }], 'the archive has channel 33 begin inside it');
  assert.deepEqual(ask(CZ, 566e6).channels, [{ id: '34', name: '33' }]);
  assert.deepEqual(ask(CZ, 157.024e6, 6250).channels, [{ id: '172', name: '80' }]);
  assert.equal(ask(CZ, 0), null);
  assert.equal(ask(CZ, 1e12), null);
});
test('the page takes the plan as far as a radio tunes, and answers there as the whole', () => {
  const page = trim(CZ, 6e9);
  assert.ok(JSON.stringify(page).length < JSON.stringify(CZ).length * 0.8);
  for (const hz of [1e6, 99e6, 2437e6, 5999e6]) assert.deepEqual(ask(page, hz), ask(CZ, hz));
  for (const [, , id] of page.places) assert.ok(page.uses[id]);
  assert.equal(ask(page, 50e9), null);
});
test('every view keeps the contract of a band, and says where it lies and what is heard there', () => {
  for (const lang of ['en', 'cs']) {
    const all = views(trim(CZ, 6e9), lang, BANDS);
    assert.ok(all.length > 50, `${all.length}`);
    assert.equal(new Set(all.map((b) => b.id)).size, all.length);
    for (const b of all) {
      const { id, use, kind, card, ...own } = b;
      assert.deepEqual(check({ ...own, label: own.label.slice(0, 40), parts: own.parts.map((p) => ({ ...p, name: p.name.slice(0, 40) })) }, SCHEMA), [], id);
      assert.ok(CZ.kinds[kind] && card);
      assert.ok(b.parts[0].from <= b.mhz && b.mhz <= b.parts[0].to, id);
    }
  }
  const all = views(CZ, 'en', BANDS);
  const view = (label, from) => all.find((b) => b.label === label && b.parts[0].from === from);
  const [dab, tv] = [view('T-DAB+', 174), view('DVB-T2', 470)];
  assert.deepEqual([dab.plan.length, dab.plan[0], dab.plan[31].name, dab.width], [32, { name: '5A', mhz: 174.928 }, '12D', 1536000]);
  assert.deepEqual([tv.plan.map((c) => c.mhz), tv.plan[0].name, tv.width], [Array.from({ length: 28 }, (_, i) => 474 + 8 * i), '21', 8e6]);
  assert.ok(dab.panels.includes('channels') && tv.panels.includes('channels'));
  assert.deepEqual([view('RMR', 148.2).step, view('PMR/PAMR', 448).step], [12500, 20000]);
  assert.ok(!all.some((b) => b.label === 'CB radio'), 'its channels are in a script');
  assert.ok(all.every((b) => b.mhz >= 1), 'no radio tunes to the long waves');
  assert.ok(!all.some((b) => b.label === 'FM sound analogue'), 'what has a script of its own is not said twice');
  assert.ok(!all.some((b) => b.audible && b.mhz > 900 && b.mode === 'am'), 'data of aviation at 1 GHz is not speech');
  assert.equal(at([...BANDS, ...all], { freq: 98e6, listen: 99.1e6, rate: 8e6, mode: 'wfm' }).id, 'fm-broadcast');
  assert.equal(at([...BANDS, ...all], { freq: 27.2e6, listen: 27.205e6, rate: 2e6, mode: 'nfm' }).label, 'CB radio');
});
test('the script made of a view runs, and says the same view', async (t) => {
  let wasm;
  try { wasm = read('src/wasm/rhai.wasm'); } catch { t.skip('scripts/native.sh has not built the interpreter'); return; }
  const rhai = await interpreter(wasm);
  for (const { use, ...b } of views(CZ, 'cs', BANDS)) {
    const { ok, error } = rhai(script(b));
    assert.equal(error, undefined, `${b.id}: ${JSON.stringify(error)}`);
    assert.deepEqual(complete(b.id, ok), b, use);
  }
});
const SMALL = { source: { country: 'xx', page: { en: 'https://example.org/' }, authority: { en: 'Office' } }, kinds: { talk: { en: 'Talk' }, none: { en: 'None' } },
  services: { 1: { en: 'Fixed' }, 2: { en: 'A<b' } }, licences: {}, uses: { 5: { name: { en: 'Hand' }, kind: 'talk', mode: 'nfm', heard: [10e6, 30e6] } },
  blocks: [{ from: 10e6, to: 20e6, page: { en: '10-20 mhz' }, services: [{ service: '1', primary: true }, { service: '2', primary: false }] },
    { from: 20e6, to: 40e6, page: { en: '20-40-mhz' }, services: [{ service: '1', primary: null }] }],
  places: [[10e6, 12e6, '5'], [10e6, 12e6, '5', '3'], [11e6, 11e6, '5'], [11e6, 11e6, '5', '3'], [28e6, 35e6, '5']],
  channels: [], steps: [[10e6, 11e6, '5', 25000], [11e6, 12e6, '5', 20000]] };
test('a place is a view once, with its single frequencies as channels, and only where it is heard', () => {
  const [v, ...rest] = views(SMALL, 'en', []);
  assert.equal(rest.length, 0);
  assert.deepEqual([v.id, v.mhz, v.plan, v.step], ['xx-5-10000000-12000000', 11, [{ name: '11', mhz: 11 }], 12500], 'two spacings that do not agree are none');
  const [n] = views({ ...SMALL, channels: [[11e6, 11e6, '5', 'A'], [11.2e6, 11.4e6, '5', 'B'], [11.9e6, 12.1e6, '5', 'C']], steps: [] }, 'en', []);
  assert.deepEqual([n.plan, n.width], [[{ name: 'A', mhz: 11 }, { name: 'B', mhz: 11.3 }], 200000], 'a number stands for the frequency; what reaches out of the band is not its channel');
  assert.match(script(v), /plan: \[\n {4}channel\("11", 11\.000000\),/);
});
test('every band stands once in the tree, under its kind and its use, by the alphabet of the language', () => {
  const kind = Object.fromEntries(BANDS.map((b) => [b.id, kindOf(CZ, b)]));
  assert.deepEqual(kind, { 'cb-radio': 'everybody', 'fm-broadcast': 'broadcast', airband: 'aviation', '2-m-amateur': 'amateur', 'marine-vhf': 'maritime',
    '433-mhz-ism': 'devices', pmr446: 'everybody', 'gsm-900': 'networks', 'ads-b': 'aviation', 'wi-fi-2-4-ghz': 'devices' });
  for (const lang of ['cs', 'en']) {
    const all = [...BANDS, ...views(CZ, lang, BANDS)];
    const kinds = groups(CZ, lang, all);
    const leaves = kinds.flatMap((k) => k.items.flatMap((i) => i.bands.map((b) => b.id)));
    assert.deepEqual([...leaves].sort(), all.map((b) => b.id).sort());
    const { compare } = new Intl.Collator(lang, { numeric: true });
    const sorted = (l) => assert.deepEqual(l, [...l].sort(compare));
    sorted(kinds.map((k) => k.label));
    for (const k of kinds) {
      sorted(k.items.map((i) => i.label));
      assert.equal(k.count, k.items.reduce((n, i) => n + i.bands.length, 0));
      for (const i of k.items) i.bands.reduce((x, y) => { assert.ok(x.parts[0].from <= y.parts[0].from, i.label); return y; });
    }
  }
  const at = (mhz) => kindOf({ uses: { 1: { kind: 'near' }, 2: { kind: 'over' } }, places: [[20e6, 21e6, '1'], [1e6, 19e6, '2']] }, { parts: [], plan: [], mhz });
  assert.deepEqual([at(18.9), at(30)], ['over', 'near'], 'one that lies over it comes first, then the nearest');
  assert.deepEqual(groups(SMALL, 'en', [{ id: 'a', label: 'x', kind: 'talk', parts: [], plan: [], mhz: 1 }], (w) => w.toUpperCase()).map((k) => [k.label, k.items[0].label]), [['Talk', 'X']]);
});
test('the answer names who has the frequency, who uses it and where it is written', () => {
  const html = here(SMALL, 'en', 11e6, words);
  assert.match(html, /font-medium text-heading">Fixed<\/span>, <span class="">A&lt;b/);
  assert.match(html, /Used by[\s\S]*Hand/);
  assert.doesNotMatch(html, />Channel</);
  assert.match(here({ ...SMALL, channels: [[11e6, 12e6, '5', '7A']] }, 'en', 11e6, words), />Channel<[\s\S]*Hand 7A/);
  assert.match(html, /href="https:\/\/example\.org\/10-20%20mhz"/);
  assert.doesNotMatch(here(SMALL, 'en', 25e6, words), /Used by/);
  assert.match(here(SMALL, 'en', 90e6, words), /does not reach/);
});

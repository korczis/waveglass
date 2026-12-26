// The frequency plan in the page (src/allocations.js), over the regulator's plan and a small one.
// Run: node --test test/allocations.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';
import '../src/profiles.js';

const { trim, ask, views, script, here, groups, signals } = globalThis.WaveglassAllocations;
const { check, complete, at, interpreter } = globalThis.WaveglassBands;
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const CZ = JSON.parse(read('server/allocations/cz.json'));
const BANDS = JSON.parse(read('server/bands.json')).bands;
const RECEIVERS = globalThis.WaveglassProfiles.of(JSON.parse(read('server/profiles.json')).registry.profiles);
const SCHEMA = JSON.parse(read('server/band.schema.json'));
const names = (hz, near) => ask(CZ, hz, near).uses.map((u) => CZ.uses[u.id].name.en);
const NOBODY = { places: [], names: {} };
const words = { known: NOBODY, page: (id) => `signals/${id}/`, newTab: '', say: (t) => t, esc: (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;') };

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
    const all = views(trim(CZ, 6e9), lang, BANDS, RECEIVERS);
    assert.ok(all.length > 50, `${all.length}`);
    assert.equal(new Set(all.map((b) => b.id)).size, all.length);
    for (const b of all) {
      const { id, kind, card, ...own } = b;
      assert.deepEqual(check({ ...own, label: own.label.slice(0, 40), parts: own.parts.map((p) => ({ ...p, name: p.name.slice(0, 40) })) }, SCHEMA), [], id);
      assert.ok(CZ.kinds[kind] && card);
      assert.ok(b.parts[0].from <= b.mhz && b.mhz <= b.parts[0].to, id);
    }
  }
  const all = views(CZ, 'en', BANDS, RECEIVERS);
  assert.ok(all.every((b) => b.mhz >= 1), 'no radio tunes to the long waves');
  assert.ok(!all.some((b) => b.label === 'FM sound analogue'), 'what has a script of its own is not said twice');
  assert.ok(!all.some((b) => b.audible && b.mhz > 900 && b.mode === 'am'), 'data of aviation at 1 GHz is not speech');
  assert.equal(at([...BANDS, ...all], { freq: 98e6, listen: 99.1e6, rate: 8e6, mode: 'wfm' }).id, 'fm-broadcast');
  assert.equal(at([...BANDS, ...all], { freq: 27.2e6, listen: 27.205e6, rate: 2e6, mode: 'nfm' }).label, 'ISM');
});
test('the script made of a view runs, and says the same view', async (t) => {
  let wasm;
  try { wasm = read('src/wasm/rhai.wasm'); } catch { t.skip('scripts/native.sh has not built the interpreter'); return; }
  const rhai = await interpreter(wasm);
  for (const { kind, ...b } of views(CZ, 'cs', BANDS, RECEIVERS)) {
    const { ok, error } = rhai(script(b));
    assert.equal(error, undefined, `${b.id}: ${JSON.stringify(error)}`);
    assert.deepEqual(complete(b.id, ok, RECEIVERS), b, kind);
  }
});
const SMALL = { source: { country: 'xx', page: { en: 'https://example.org/' }, authority: { en: 'Office' } }, kinds: { talk: { en: 'Talk' }, none: { en: 'None' } },
  services: { 1: { en: 'Fixed' }, 2: { en: 'A<b' } }, licences: {}, uses: { 5: { name: { en: 'Hand' }, kind: 'talk', mode: 'nfm', heard: [10e6, 30e6] } },
  blocks: [{ from: 10e6, to: 20e6, page: { en: '10-20 mhz' }, services: [{ service: '1', primary: true }, { service: '2', primary: false }] },
    { from: 20e6, to: 40e6, page: { en: '20-40-mhz' }, services: [{ service: '1', primary: null }] }],
  places: [[10e6, 12e6, '5'], [10e6, 12e6, '5', '3'], [11e6, 11e6, '5'], [11e6, 11e6, '5', '3'], [28e6, 35e6, '5']] };
test('a place is a view once, with its single frequencies as channels, and only where it is heard', () => {
  const [v, ...rest] = views(SMALL, 'en', [], RECEIVERS);
  assert.equal(rest.length, 0);
  assert.deepEqual([v.id, v.mhz, v.plan], ['xx-5-10000000-12000000', 11, [{ name: '11', mhz: 11 }]]);
  const all = views(CZ, 'en', BANDS, RECEIVERS);
  const kinds = groups(CZ, 'en', all);
  assert.equal(kinds.reduce((n, k) => n + k.uses.reduce((m, u) => m + u.bands.length, 0), 0), all.length, 'every view stands in one group');
  for (const u of kinds.flatMap((k) => k.uses)) u.bands.reduce((a, b) => { assert.ok(a.label === b.label && a.parts[0].from <= b.parts[0].from, u.label); return b; });
  assert.match(script(v), /plan: \[\n {4}channel\("11", 11\.000000\),/);
  assert.deepEqual(groups(SMALL, 'en', [v]).map((k) => [k.id, k.label, k.count, k.uses.map((u) => u.label)]), [['talk', 'Talk', 1, ['Hand']]]);
});
test('the answer names who has the frequency, who uses it and where it is written', () => {
  const html = here(SMALL, 'en', 11e6, words);
  assert.match(html, /font-medium text-heading">Fixed<\/span>, <span class="">A&lt;b/);
  assert.match(html, /Used by[\s\S]*Hand/);
  assert.match(html, /href="https:\/\/example\.org\/10-20%20mhz"/);
  assert.doesNotMatch(here(SMALL, 'en', 25e6, words), /Used by/);
  assert.match(here(SMALL, 'en', 90e6, words), /does not reach/);
});
test('the signals of the knowledge base that are on the air there are named, four at most, the narrowest first', () => {
  const known = { places: [[1e6, 30e6, 'wide'], [10e6, 12e6, 'talk'], [11e6, 11e6, 'beep'], [11e6, 11e6, 'beep'], [1e6, 31e6, 'c'], [1e6, 32e6, 'd']],
    names: Object.fromEntries(['wide', 'talk', 'beep', 'c', 'd'].map((id) => [id, { en: `The ${id}<` }])) };
  assert.deepEqual(signals(known, 11.001e6, 6250), ['beep', 'talk', 'wide', 'c', 'd']);
  assert.deepEqual(signals(known, 11.001e6), ['talk', 'wide', 'c', 'd']);
  const html = here(SMALL, 'en', 11e6, { ...words, known });
  assert.deepEqual([...html.matchAll(/href="(signals\/[^"]+)"/g)].map((m) => m[1]), ['signals/beep/', 'signals/talk/', 'signals/wide/', 'signals/c/']);
  assert.ok(html.includes('The beep&lt;') && html.includes('Learn about'));
  assert.ok(!here(SMALL, 'en', 11e6, words).includes('Learn about'), 'nothing is said where nothing is known');
});

// The frequency plan in the page (src/allocations.js), over the regulator's plan and a small one.
// Run: node --test test/allocations.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';
import '../src/modules.js';
import '../src/profiles.js';
import { loadKnowledge, onTheAir } from '../scripts/knowledge.mjs';

const { trim, ask, views, script, here, signals, modulated, carried } = globalThis.WaveglassAllocations;
const { check, complete, interpreter } = globalThis.WaveglassBands;
const { resolve } = globalThis.WaveglassModules;
const at = (all, tuning, how) => resolve(all, tuning, how).band;
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const CZ = JSON.parse(read('server/allocations/cz.json'));
const BANDS = JSON.parse(read('server/bands.json')).bands;
const { protocols: PROTOCOLS } = JSON.parse(read('server/protocols.json'));
const RECEIVERS = globalThis.WaveglassProfiles.of(JSON.parse(read('server/profiles.json')).registry.profiles);
const SCHEMA = JSON.parse(read('server/band.schema.json'));
const names = (hz, near) => ask(CZ, hz, near).uses.map((u) => CZ.uses[u.id].name.en);
const NOBODY = { places: [], names: {}, uses: {}, modulations: {} };
const words = { known: NOBODY, page: (id) => `signals/${id}/`, modulation: (id) => `modulations/${id}/`, newTab: '', say: (t) => t, esc: (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;') };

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
    const all = views(trim(CZ, 6e9), lang, BANDS, RECEIVERS, PROTOCOLS);
    assert.ok(all.length > 50, `${all.length}`);
    assert.equal(new Set(all.map((b) => b.id)).size, all.length);
    for (const b of all) {
      const { id, use, kind, card, ...own } = b;
      assert.deepEqual(check({ ...own, label: own.label.slice(0, 40), parts: own.parts.map((p) => ({ ...p, name: p.name.slice(0, 40) })) }, SCHEMA), [], id);
      assert.ok(CZ.kinds[kind] && card);
      assert.ok(b.parts[0].from <= b.mhz && b.mhz <= b.parts[0].to, id);
    }
  }
  const all = views(CZ, 'en', BANDS, RECEIVERS, PROTOCOLS);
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
  for (const b of all) assert.deepEqual(globalThis.WaveglassModules.lacks(b, PROTOCOLS), [], `${b.id}: every panel has something to show`);
  assert.ok(all.some((b) => b.mhz > 860 && b.mhz < 870 && !b.panels.includes('devices')), 'no devices tab at 868 MHz, where nothing is decoded');
  const tuning = { freq: 433.8e6, listen: 0, rate: 2e6, mode: 'nfm' };
  const shared = at(all, tuning);
  assert.notEqual(shared.id, '433-mhz-ism');
  assert.equal(at([...BANDS, ...all], tuning).id, '433-mhz-ism');
  assert.equal(at([...BANDS, ...all], tuning, { opened: shared }).id, shared.id);
  assert.equal(at([...BANDS, ...all], { freq: 98e6, listen: 99.1e6, rate: 8e6, mode: 'wfm' }).id, 'fm-broadcast');
  assert.equal(at([...BANDS, ...all], { freq: 27.2e6, listen: 27.205e6, rate: 2e6, mode: 'nfm' }).label, 'CB radio');
});
test('the script made of a view runs, and says the same view', async (t) => {
  let wasm;
  try { wasm = read('src/wasm/rhai.wasm'); } catch { t.skip('scripts/native.sh has not built the interpreter'); return; }
  const rhai = await interpreter(wasm);
  for (const { use, ...b } of views(CZ, 'cs', BANDS, RECEIVERS, PROTOCOLS)) {
    const { ok, error } = rhai(script(b));
    assert.equal(error, undefined, `${b.id}: ${JSON.stringify(error)}`);
    assert.deepEqual(complete(b.id, ok, RECEIVERS, PROTOCOLS), b, use);
  }
});
const SMALL = { source: { country: 'xx', page: { en: 'https://example.org/' }, authority: { en: 'Office' } }, kinds: { talk: { en: 'Talk' }, none: { en: 'None' } },
  services: { 1: { en: 'Fixed' }, 2: { en: 'A<b' } }, licences: {}, uses: { 5: { name: { en: 'Hand' }, kind: 'talk', mode: 'nfm', heard: [10e6, 30e6] } },
  blocks: [{ from: 10e6, to: 20e6, page: { en: '10-20 mhz' }, services: [{ service: '1', primary: true }, { service: '2', primary: false }] },
    { from: 20e6, to: 40e6, page: { en: '20-40-mhz' }, services: [{ service: '1', primary: null }] }],
  places: [[10e6, 12e6, '5'], [10e6, 12e6, '5', '3'], [11e6, 11e6, '5'], [11e6, 11e6, '5', '3'], [28e6, 35e6, '5']],
  channels: [], steps: [[10e6, 11e6, '5', 25000], [11e6, 12e6, '5', 20000]] };
test('a place is a view once, with its single frequencies as channels, and only where it is heard', () => {
  const [v, ...rest] = views(SMALL, 'en', [], RECEIVERS, PROTOCOLS);
  assert.equal(rest.length, 0);
  assert.deepEqual([v.id, v.mhz, v.plan, v.step], ['xx-5-10000000-12000000', 11, [{ name: '11', mhz: 11 }], 12500], 'two spacings that do not agree are none');
  const [n] = views({ ...SMALL, channels: [[11e6, 11e6, '5', 'A'], [11.2e6, 11.4e6, '5', 'B'], [11.9e6, 12.1e6, '5', 'C']], steps: [] }, 'en', [], RECEIVERS, PROTOCOLS);
  assert.deepEqual([n.plan, n.width], [[{ name: 'A', mhz: 11 }, { name: 'B', mhz: 11.3 }], 200000], 'a number stands for the frequency; what reaches out of the band is not its channel');
  assert.match(script(v), /plan: \[\n {4}channel\("11", 11\.000000\),/);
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
test('what rides on OFDM in every signal there is told apart from what is sent by itself', () => {
  const all = { places: [[1e6, 2e6, 'dab'], [2e6, 4e6, 'wifi'], [3e6, 4e6, 'bt']], uses: { dab: ['ofdm', 'pi4-dqpsk'], wifi: ['ofdm', 'qpsk'], bt: ['gfsk', 'pi4-dqpsk'] },
    modulations: { ofdm: 'OFDM', 'pi4-dqpsk': 'D', qpsk: 'Q', gfsk: 'G' } };
  assert.deepEqual([1.5e6, 2.5e6, 3.5e6, 9e6].map((hz) => carried(all, hz)), [['pi4-dqpsk'], ['qpsk'], ['qpsk'], []]);
  // and as the knowledge base has it: DAB+, and TETRA, whose symbols are sent by themselves
  const known = onTheAir(loadKnowledge(new URL('../', import.meta.url).pathname));
  assert.deepEqual([204.6e6, 425e6].map((hz) => [modulated, carried].map((of) => of(known, hz).includes('pi4-dqpsk'))), [[true, true], [true, false]]);
});
test('the signals of the knowledge base that are on the air there are named, four at most, the narrowest first', () => {
  const known = { places: [[1e6, 30e6, 'wide'], [10e6, 12e6, 'talk'], [11e6, 11e6, 'beep'], [11e6, 11e6, 'beep'], [1e6, 31e6, 'c'], [1e6, 32e6, 'd']],
    names: Object.fromEntries(['wide', 'talk', 'beep', 'c', 'd'].map((id) => [id, { en: `The ${id}<` }])),
    uses: { wide: ['fm'], talk: ['fm', 'nameless'], beep: ['ook'], c: [], d: [] }, modulations: { fm: 'FM', ook: 'OOK' } };
  assert.deepEqual([modulated(known, 11.001e6, 6250), modulated(known, 11.001e6), modulated(known, 40e6)], [['ook', 'fm'], ['fm'], []], 'each modulation once');
  assert.deepEqual(signals(known, 11.001e6, 6250), ['beep', 'talk'], 'a place wider than an octave is not named beside a narrower one');
  assert.deepEqual(signals(known, 11.001e6), ['talk']);
  assert.deepEqual(signals(known, 20e6), ['wide', 'c', 'd'], 'and is where nothing else lies');
  const html = here(SMALL, 'en', 11e6, { ...words, known });
  assert.deepEqual([...html.matchAll(/href="(signals\/[^"]+)"/g)].map((m) => m[1]), ['signals/beep/', 'signals/talk/']);
  const six = { ...known, places: ['wide', 'talk', 'beep', 'c', 'd'].map((id) => [11e6, 11e6, id]) };
  assert.equal([...here(SMALL, 'en', 11e6, { ...words, known: six }).matchAll(/href="signals\//g)].length, 4, 'four at most');
  assert.ok(html.includes('The beep&lt;') && html.includes('Learn about'));
  assert.match(html, /Modulation<.*href="modulations\/ook\/">OOK<.*href="modulations\/fm\/">FM</);
  assert.ok(!here(SMALL, 'en', 11e6, words).includes('Learn about'), 'nothing is said where nothing is known');
});

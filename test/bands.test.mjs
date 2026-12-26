// The bands: the interpreter, the contract and the conventions (src/bands.js), and the build that
// writes server/bands.json (scripts/bands.mjs), which must refuse a script that breaks any of them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import '../src/profiles.js';
import { guards } from './guards.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const { interpreter, check } = globalThis.WaveglassBands;
const kinds = globalThis.WaveglassProfiles.of(JSON.parse(readFileSync(join(root, 'server/profiles.json'), 'utf8')).registry.profiles);
const complete = (id, v) => globalThis.WaveglassBands.complete(id, v, kinds);
const schema = JSON.parse(readFileSync(join(root, 'server/band.schema.json'), 'utf8'));
const rhai = await interpreter(readFileSync(join(root, 'src/wasm/rhai.wasm')));
let failed = 0;
let held = 0;
const test = (name, fn) => {
  try { fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); }
};
const run = (at, ...args) => spawnSync(process.execPath, [join(root, 'scripts/bands.mjs'), ...args, '--root', at], { encoding: 'utf8' });

test('the Flipper example describes its receive channel in a valid Rhai view', () => {
  const source = readFileSync(join(root, 'examples/bands/433-mhz-ism.rhai'), 'utf8');
  const { ok, error } = rhai(source);
  assert.equal(error, undefined);
  assert.deepEqual(check(ok, schema), []);
  const band = complete('433-mhz-ism', ok);
  assert.equal(band.start, 433.92);
  assert.deepEqual(band.plan, [{ mhz: band.start, name: 'Flipper RX' }]);
  assert.equal(band.panels[0], 'density');
  assert.equal(band.audible, false);
});

test('server/bands.json is what the scripts say, one band for each', () => {
  const r = run(root, '--check');
  assert.equal(r.status, 0, r.stderr);
  const { bands } = JSON.parse(readFileSync(join(root, 'server/bands.json'), 'utf8'));
  assert.deepEqual(bands.map((b) => `${b.id}.rhai`).sort(), readdirSync(join(root, 'bands')).filter((f) => f.endsWith('.rhai')).sort());
  const panels = readdirSync(join(root, 'src/panels')).map((f) => f.slice(0, -3)).filter((f) => f !== 'kit').sort();
  assert.deepEqual([...schema.properties.panels.items.enum].sort(), panels, 'the contract names every panel there is');
  const cards = readdirSync(join(root, 'src/cards')).map((f) => f.slice(0, -3)).sort();
  assert.deepEqual([...schema.properties.card.enum].sort(), cards, 'and every card');
  for (const b of bands) {
    assert.ok(!b.start || Math.abs(b.start * 1e6 - b.mhz * 1e6) > b.step, `${b.id}: the dial starts off the centre, where the radio's own carrier stands`);
    // a plan whose channels are all alike (PMR446) gives none of them a job: any of its channels will do
    const jobs = b.plan.some((c) => c.about);
    assert.ok(!b.start || b.plan.some((c) => c.mhz === b.start && (c.about || !jobs)), `${b.id}: and on a channel the plan gives a job`);
  }
});
test('a raster too fine to count is refused in the page too, never answered with no channel', () => {
  assert.match(rhai('channels(#{ from: 1, to: 2, step: 1e-10 })').error?.message || '', /10000000001 channels, more than 1024/);
});
test('the shortest band works: conventions fill the rest', () => {
  const { ok } = rhai('#{ label: "CB radio", mhz: 27.205, mode: "am" }');
  assert.deepEqual(check(ok, schema), []);
  assert.deepEqual(complete('cb-radio', ok), { id: 'cb-radio', label: 'CB radio', about: '', mhz: 27.205, mode: 'am', step: 25000,
    rate: 8000000, width: 10000, plan: [], parts: [], panels: ['activity', 'log', 'found'],
    audible: true, card: 'channel', stay: 30 });
  assert.deepEqual([complete('x', { ...ok, mode: 'wfm' }), complete('x', { ...ok, audible: false }), complete('x', { ...ok, card: 'station', start: 27.2, stay: 5 })]
    .map((b) => [b.card, b.audible, b.stay, b.start]), [['station', true, 8, undefined], ['traffic', false, 30, undefined], ['station', true, 5, 27.2]]);
  assert.deepEqual(complete('x', { ...ok, mode: 'wfm' }).panels, ['stations', 'found']);
  assert.deepEqual(complete('x', { ...ok, plan: [{ name: '1', mhz: 27 }], order: 3 }).panels, ['channels', 'activity', 'log', 'found']);
  assert.deepEqual(complete('x', { ...ok, panels: ['found', 'log'] }).panels, ['found', 'log']);
});
test('a band is known by its whole width, not by its centre alone', () => {
  const { at } = globalThis.WaveglassBands;
  const { bands } = JSON.parse(readFileSync(join(root, 'server/bands.json'), 'utf8'));
  const id = (freq, listen, mode, rate = 8e6) => (at(bands, { freq: freq * 1e6, listen: listen * 1e6, mode, rate }) || {}).id;
  assert.equal(id(105, 106.7, 'wfm'), 'fm-broadcast', 'the upper end, the centre at 98 out of view');
  assert.equal(id(109, 106.7, 'wfm'), 'fm-broadcast', 'the station on the dial says it');
  assert.equal(id(130, 0, 'am'), 'airband');
  assert.equal(id(1090, 0, 'am'), 'ads-b', 'a band of one channel');
  assert.equal(id(1090.5, 0, 'am'), 'ads-b', 'its centre in view');
  assert.equal(id(105, 0, 'am'), undefined, 'another mode is another band');
  assert.equal(id(300, 0, 'nfm'), undefined);
  // the frequency plan has an audible band there too (test/allocations.test.mjs); written by hand comes first
  const plan = { id: 'plan', mhz: 436.5, mode: 'nfm', audible: true, parts: [{ from: 430, to: 440 }], plan: [] };
  const over = (mode, freq = 433.8e6) => at([...bands, plan], { freq, listen: 0, mode, rate: 2e6 }).id;
  assert.deepEqual([over('nfm'), over('waveglass.profile.analysis.spectrum'), over('nfm', 438e6)], ['433-mhz-ism', '433-mhz-ism', 'plan'], 'a band one looks at is also the band of the mode it is heard in');
});
test('a channel on the very edge of a band is in it, whatever a double makes of its MHz', () => {
  const { at } = globalThis.WaveglassBands;
  const edge = [{ id: 'low', mode: 'nfm', mhz: 600, parts: [{ from: 512.0125, to: 700 }], plan: [] }];
  assert.ok(512.0125 * 1e6 > 512012500, 'the product is not the number');
  assert.equal((at(edge, { freq: 512012500, listen: 512012500, rate: 2e6, mode: 'nfm' }) || {}).id, 'low');
});
test('the band of a tuning and its panels are the proven ones', () => {
  const { at } = globalThis.WaveglassBands;
  for (const [[bands, mode, freq, listen, rate], band, line] of guards('Band', 'at_')) {
    const all = bands.map(([m, hz, edges, audible, hear], i) => ({ i, mode: m, audible, hear, mhz: hz / 1e6, plan: i % 2 && edges ? edges.map((e) => ({ mhz: e / 1e6 })) : [], parts: edges && !(i % 2) ? [{ from: edges[0] / 1e6, to: edges[1] / 1e6 }] : [] }));
    const found = at(all, { freq, listen, rate, mode });
    assert.deepEqual(found ? bands[found.i] : null, band, line);
  }
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'found'];
  for (const [[found, own], all, line] of guards('Band', 'panels')) {
    assert.equal(names[found], 'found');
    const band = complete('x', { label: 'X', mhz: 1, mode: 'am', panels: own.map((k) => names[k]) });
    assert.deepEqual(band.panels, all.map((k) => names[k]), line);
    assert.deepEqual(complete('x', band), band, 'completed once and for all');
  }
});
test('what the interpreter asks of the protocol host comes back as JSON, and the contract\'s own words hold', () => {
  assert.ok(rhai.call({ op: 'no such thing' }).error);
  assert.deepEqual(check([1, 2, 3], { type: 'array', maxItems: 2, items: {} }), ['the band has 0 to 2 items, not 3']);
  assert.equal(check([], { type: 'array', minItems: 1, items: {} }).length, 1);
  assert.deepEqual(check([1], { type: 'array', items: {} }), []);
  assert.deepEqual(check({ a: 1 }, { type: 'object', additionalProperties: true }), []);
  assert.deepEqual(check('x', { enum: ['a', 'b'] }), ['the band is one of a, b, not "x"']);
  assert.deepEqual(check(7, { type: 'number', maximum: 5, minimum: 1 }), ['the band lies between 1 and 5, not at 7']);
  assert.deepEqual(check(0, { type: 'number', minimum: 1 }), ['the band lies between 1 and any, not at 0']);
  assert.deepEqual(check('abc', { type: 'string', maxLength: 2 }), ['the band has 0 to 2 characters, not 3']);
});
test('a script that does not run says where, and one that runs away is stopped', () => {
  assert.equal(rhai('#{\n label: }').error.line, 2);
  assert.ok(rhai('loop {}').error.message);
  assert.ok(rhai('import "fs" as fs; 1').error.message, 'no modules');
});
test('the contract says in one sentence what is wrong', () => {
  const wrong = (o) => check({ label: 'X', mhz: 100, mode: 'am', ...o }, schema).join(' | ');
  assert.match(check({}, schema).join(' | '), /label is missing/);
  assert.match(wrong({ mode: 5 }), /mode is/);
  assert.match(wrong({ mhz: '100' }), /mhz is a number, not "100"/);
  assert.match(wrong({ mhz: -1 }), /mhz lies between/);
  assert.match(wrong({ label: '' }), /label has \d+ to \d+ characters/);
  assert.match(wrong({ colour: 'red' }), /colour is not a key the contract knows/);
  assert.match(wrong({ plan: [{ name: '1', mhz: 1, tone: 2 }] }), /plan\[0\]\.tone is not a key/);
  assert.match(wrong({ panels: ['log', 'log'] }), /panels names an item twice/);
  assert.match(wrong({ panels: [] }), /panels has 1 to/);
  assert.match(wrong({ plan: [{ name: '1' }] }), /plan\[0\]\.mhz is missing/);
  assert.match(wrong({ step: 12.5 }), /step is an integer/);
  assert.match(wrong({ about: null }), /not null/);
  assert.throws(() => check('x', { pattern: 'y' }), /nothing checks/);
});
test('the build refuses a stale file, a broken script, a broken contract and a misnamed file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bands-'));
  try {
    cpSync(join(root, 'bands'), join(dir, 'bands'), { recursive: true });
    mkdirSync(join(dir, 'server'));
    assert.equal(run(dir).status, 0);
    assert.equal(readFileSync(join(dir, 'server/bands.json'), 'utf8'), readFileSync(join(root, 'server/bands.json'), 'utf8'));
    writeFileSync(join(dir, 'bands/cb-radio.rhai'), '#{ label: "CB radio", mhz: 27.205, mode: "am" }');
    assert.equal(run(dir, '--check').status, 1, 'a new band that was not written');
    writeFileSync(join(dir, 'bands/other.rhai'), '#{ label: "CB radio 2", mhz: 27.205, mode: "am" }');
    writeFileSync(join(dir, 'bands/broken.rhai'), '#{');
    writeFileSync(join(dir, 'bands/short.rhai'), '#{ label: "Short" }');
    const r = run(dir);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /bands\/other\.rhai: the band "CB radio 2" stands in cb-radio-2\.rhai/);
    assert.match(r.stderr, /bands\/broken\.rhai:\d+:\d+: /);
    assert.match(r.stderr, /bands\/short\.rhai: mhz is missing/);
  } finally { rmSync(dir, { recursive: true }); }
});
console.log(failed ? `bands: ${failed} failed` : `bands: ${held} cases held`);
process.exitCode = failed ? 1 : 0;

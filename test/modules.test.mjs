// The module of a frequency (src/modules.js), over the bands of the repository and over invented ones.
// Run: node --test test/modules.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/band-list.js';
import '../src/modules.js';

const { resolve, decoders, fills, lacks, told } = globalThis.WaveglassModules;
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const { bands } = json('server/bands.json');
const { protocols } = json('server/protocols.json');
const MHZ = 1e6;
const at = (freq, listen = 0, how = {}, all = bands) => {
  const { band, by, name } = resolve(all, { freq: freq * MHZ, listen: listen * MHZ, rate: 8e6 }, how);
  return [band && band.id, by, name];
};
const band = (id, more) => ({ id, mhz: 435, width: 12500, step: 12500, plan: [], parts: [], panels: ['log'], audible: true, ...more });

test('the frequency alone finds the module, and says by what', () => {
  assert.deepEqual(at(125, 121.5), ['airband', 'channel', 'Emergency']);
  assert.deepEqual(at(125, 121.6), ['airband', 'part', 'Voice, AM']);
  assert.deepEqual(at(159, 159), ['marine-vhf', 'range', ''], 'between its two parts');
  assert.deepEqual(at(105), ['fm-broadcast', 'part', 'FM broadcast'], 'with nothing on the dial, the centre');
  assert.deepEqual(at(109, 106.7), ['fm-broadcast', 'part', 'FM broadcast'], 'the dial says it, not the centre');
  assert.deepEqual(at(1090.5), ['ads-b', 'view', ''], 'its centre in view');
  assert.deepEqual(at(300), [undefined, '', '']);
  assert.deepEqual(at(137.004), [undefined, '', ''], 'just past the end, where only a channel would reach');
});
test('an edge is a whole hertz: a band holds its own first and last frequency, and a channel its rim', () => {
  assert.ok(512.0003 * MHZ > 512000300 && 512.0002 * MHZ < 512000200, 'what the rounding is for');
  const found = (hz, b) => { const { band: b2, by, name } = resolve([b], { freq: hz, listen: hz, rate: 0 }); return [b2 && b2.id, by, name]; };
  const part = band('p', { parts: [{ from: 512.0003, to: 513, name: 'Data' }, { from: 511, to: 512.0002, name: 'Voice' }] });
  assert.deepEqual([512000300, 512000200].map((hz) => found(hz, part)), [['p', 'part', 'Data'], ['p', 'part', 'Voice']]);
  const channel = band('c', { plan: [{ mhz: 512.0003, name: 'One' }, { mhz: 513, name: 'Two' }] });
  assert.deepEqual([511994050, 512006550, 512006551].map((hz) => found(hz, channel)[1]), ['channel', 'channel', 'range']);
});
test('the receiver has no say in it', () => {
  const t = { freq: 125 * MHZ, listen: 121.5 * MHZ, rate: 8e6 };
  for (const mode of ['am', 'nfm', 'wfm', 'usb', 'lsb']) assert.equal(resolve(bands, { ...t, mode }).band.id, 'airband');
  for (const mode of ['nfm', 'am', 'usb', 'lsb']) assert.deepEqual(resolve(bands, { freq: 27 * MHZ, listen: 27.205 * MHZ, rate: 2e6, mode }), { band: bands.find((b) => b.id === 'cb-radio'), by: 'channel', name: '20' }, mode);
});
test('every channel and every part of every band leads to that band', () => {
  for (const b of bands) {
    for (const c of b.plan) assert.deepEqual(at(c.mhz, c.mhz).slice(0, 2), [b.id, 'channel'], `${b.id} ${c.name}`);
    for (const p of b.parts) assert.equal(at((p.from + p.to) / 2)[0], b.id);
  }
});
test('a channel on the very edge of a band is in it, whatever a double makes of its MHz', () => {
  assert.ok(512.0125 * MHZ > 512012500, 'the product is not the number');
  assert.equal(resolve([band('low', { mhz: 600, parts: [{ from: 512.0125, to: 700, name: 'P' }] })], { freq: 512012500, listen: 512012500, rate: 2e6 }).band.id, 'low');
});
test('what was named or opened comes first: the name everywhere, the opened one until the dial leaves it', () => {
  const [airband, fm] = ['airband', 'fm-broadcast'].map((id) => bands.find((b) => b.id === id));
  assert.deepEqual(at(433.92, 0, { named: 'airband' }), ['airband', 'named', '']);
  assert.deepEqual(at(125, 0, { named: 'nobody' }), ['airband', 'part', 'Voice, AM'], 'an unknown name leaves it to the frequency');
  assert.deepEqual(at(125, 0, { opened: airband }), ['airband', 'opened', '']);
  assert.deepEqual(at(125, 0, { opened: fm }), ['airband', 'part', 'Voice, AM']);
  assert.deepEqual(at(320, 0, { opened: band('mine', { mhz: 300 }) }), [undefined, '', ''], 'out of view it is left');
  assert.deepEqual(at(301, 0, { opened: band('mine', { mhz: 300 }) }), ['mine', 'opened', ''], 'its centre in view, and no other band here');
});
test('written by hand before the plan; then the closest hold; then what can be heard; then the first', () => {
  const part = { parts: [{ from: 430, to: 440, name: 'P' }] };
  const looked = band('looked', { ...part, use: '1', audible: false });
  const heard = band('heard', { ...part, use: '2' });
  const exact = band('exact', { use: '3', audible: false, plan: [{ name: '7', mhz: 435 }] });
  const own = band('own', part);
  const pick = (...all) => at(435, 0, {}, all)[0];
  assert.equal(pick(looked, heard), 'heard');
  assert.equal(pick(heard, exact), 'exact');
  assert.equal(pick(exact, own), 'own');
  assert.equal(pick(heard, { ...heard, id: 'second' }), 'heard');
  assert.equal(at(436, 0, {}, [band('plan', { use: '4', mhz: 435 })])[0], undefined, 'a planned band is not guessed from its centre');
});
test('a band the editor changes is read anew', () => {
  const b = band('b', { parts: [{ from: 430, to: 440, name: 'P' }] });
  assert.equal(at(435, 0, {}, [b])[0], 'b');
  Object.assign(b, { parts: [{ from: 100, to: 101, name: 'P' }], mhz: 100.5 });
  assert.deepEqual([at(435, 0, {}, [b])[0], at(100.2, 0, {}, [b])[0]], [undefined, 'b']);
});
test('the decoders of a module come from the frequencies of the protocols', () => {
  const its = (id) => decoders(bands.find((b) => b.id === id), protocols).map((p) => p.id);
  assert.deepEqual(its('ads-b'), ['mode-s']);
  assert.ok(its('433-mhz-ism').includes('nexus-th') && !its('433-mhz-ism').includes('mode-s'));
  assert.deepEqual(its('airband'), []);
});
test('a panel that shows readings needs a decoder that gives them', () => {
  for (const b of bands) assert.deepEqual(lacks(b, protocols), [], b.id);
  const ism = bands.find((b) => b.id === '433-mhz-ism');
  assert.match(lacks({ ...ism, panels: ['devices', 'map', 'log'] }, protocols).join('|'), /^the panel map shows[^|]*$/, 'devices are there, aircraft are not');
  assert.equal(lacks({ ...bands.find((b) => b.id === 'airband'), panels: ['devices', 'sky'] }, protocols).length, 2);
});
test('a panel nothing fills is known, and the others stay', () => {
  assert.deepEqual(fills({ ...bands.find((b) => b.id === 'airband'), panels: ['devices', 'log', 'map'] }, protocols), ['log']);
});
test('one frequency is answered with its module, its decoders and why', () => {
  const air = told(bands, protocols, 121.5);
  assert.deepEqual([air.schema, air.mhz, air.by, air.name, air.module.id, air.module.mode, air.decoders], ['waveglass-module/1', 121.5, 'channel', 'Emergency', 'airband', 'am', []]);
  assert.deepEqual(told(bands, protocols, 1090).decoders, [{ id: 'mode-s', label: 'Mode S' }]);
  assert.deepEqual(told(bands, protocols, 300), { schema: 'waveglass-module/1', mhz: 300, by: '', name: '', module: null, decoders: [] });
  for (const wrong of [undefined, '121.5', NaN, 0, 10001]) assert.throws(() => told(bands, protocols, wrong), /mhz must be a number from 0\.001 to 10000/);
});

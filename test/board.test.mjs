// The page's blackboard (src/board.js): what it keeps, what it refuses, what it survives, and that
// nothing else in the page keeps state beside it. Exit 0 pass, 1 fail.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/sound-delay.js';
import '../src/board.js';
import { guards } from './guards.mjs';

const { create, KEYS, RECORD, VERSION } = globalThis.WaveglassBoard;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const store = (first = {}) => { const m = new Map(Object.entries(first));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const record = (data, v = VERSION) => ({ [RECORD]: JSON.stringify({ v, data }) });

// every key's own start passes its own check, and says what it is
for (const [key, k] of Object.entries(KEYS)) { assert.ok(k.ok(k.start), key); assert.ok(k.about, key); }

// written, read again by the next visit, told to who watches, once for each change
const s = store();
const b = create({ storage: s });
const heard = [];
const stop = b.on('volume', (v) => heard.push(v));
assert.ok(b.set('volume', 0.5) && b.set('volume', 0.5));
assert.equal(b.set('volume', 7), false);
stop();
b.set('volume', 0.6);
assert.deepEqual(heard, [0.5]);
assert.equal(create({ storage: s }).get('volume'), 0.6);
assert.deepEqual(b.all().find((k) => k.key === 'volume'), { key: 'volume', about: KEYS.volume.about, value: 0.6, kept: true });
b.on('volume', (v) => heard.push(v));
b.forget();
assert.deepEqual([b.get('volume'), heard.at(-1)], [KEYS.volume.start, KEYS.volume.start]);
for (const f of [() => b.get('nothing'), () => b.set('nothing', 1), () => b.on('nothing', () => {})]) assert.throws(f, /the board has no nothing/);

// a kept value the contract no longer takes is dropped alone; a key of nobody too
assert.deepEqual([...['volume', 'squelch']].map((k) => create({ storage: store(record({ volume: 'loud', squelch: 9, gone: 1 })) }).get(k)), [0.8, 9]);
assert.equal(KEYS.radios.ok([{ url: 'javascript:alert(1)', name: '' }]), false);
assert.deepEqual([{ 'usb:1:2': 'attic' }, {}, null, { a: 1 }].map(KEYS.kinds.ok), [true, true, false, false]);
// what a band did to the gain of each radio
const gain = { set: { lna: 32 }, was: { lna: 24 } };
assert.deepEqual([{ '0000fake': -12.5 }, {}, { a: 'x' }, null].map(KEYS.crystals.ok), [true, true, false, false]);
assert.ok(KEYS.gained.ok({ server: gain, 'server.roof': gain }));
for (const bad of [null, { server: null }, { server: { set: { lna: 32 } } }, { server: { set: { lna: 'x' }, was: {} } }]) assert.equal(KEYS.gained.ok(bad), false);
// what the page kept before it had a board comes along, once
const old = store({ 'waveglass.pane': 'sound', 'waveglass.pane.folded': '1' });
assert.deepEqual([create({ storage: old }).get('pane'), create({ storage: store({ 'waveglass.pane.folded': '1' }) }).get('folded')], ['sound', true]);
assert.equal(old.getItem('waveglass.pane'), null);
// unreadable: kept aside; of a later page: neither read nor overwritten; blocked: this visit only
for (const raw of ['{', '{"v":1}', 'null']) {
  const bad = store({ [RECORD]: raw });
  create({ storage: bad }).set('volume', 0.3);
  assert.equal(bad.getItem(`${RECORD}.broken`), raw);
}
const later = store(record({ volume: 0.1 }, VERSION + 1));
const guest = create({ storage: later });
guest.set('volume', 0.3);
assert.deepEqual([guest.get('volume'), JSON.parse(later.getItem(RECORD)).data.volume], [0.3, 0.1]);
const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
const visit = create({ storage: blocked });
assert.ok(visit.set('folded', true) && visit.get('folded'));
const full = { getItem: () => null, setItem() { throw new Error('full'); } };
assert.ok(create({ storage: full }).set('volume', 0.2));

// what each key takes and refuses
const radio = { url: 'http://attic.example:8073', name: 'Attic' };
for (const [key, takes, refuses] of [['panels', [{ fm: 'stations' }], [null, 'fm', { fm: 1 }]], ['branches', [{ 'aviation/ads-b': true, devices: false }], [null, 'aviation', { devices: 1 }, { ['x'.repeat(301)]: true }]], ['order', ['level'], [7, 'x'.repeat(301)]], ['receiver', ['server', 'browser'], ['cloud']],
  ['radios', [[radio]], [radio, [null], [{ ...radio, url: 'javascript:1' }], [{ url: radio.url }], [{ name: 'x' }], Array(21).fill(radio)]],
  ['drivers', [[], [{ file: 'own.rhai', source: '#{}' }]], [{}, [null], [{ file: 'own.rhai' }], [{ source: 'x' }], [{ file: 'a', source: 'x'.repeat(65537) }], Array(21).fill({ file: 'a', source: '' })]],
  ['kinds', [{ 'usb:1:2': 'attic' }], [null, { 'usb:1:2': 7 }]],
  ['gained', [{ sim: { set: { lna: 8 }, was: { lna: 0 } } }], [null, { sim: null }, { sim: { set: { lna: 8 } } }, { sim: { set: { lna: 'x' }, was: {} } }]],
  ['tuning', [null, { freq: 1, rate: 2, listen: 0, mode: 'wfm' }], [1, { freq: 1, rate: 2, listen: 0 }, { freq: 1, rate: '2', listen: 0, mode: 'wfm' }]]]) {
  const page = create({ storage: store() });
  for (const v of takes) { assert.equal(page.set(key, v), true, key); assert.deepEqual(page.get(key), v); }
  for (const v of refuses) { assert.equal(page.set(key, v), false, `${key} ${JSON.stringify(v)}`); assert.deepEqual(page.get(key), takes.at(-1)); }
}

// what a component reads after what was left and what was written: the proven cases (proofs/Waveglass/Board.lean)
const TOLD = [['volume', (n) => n / 100], ['squelch', (n) => n], ['folded', (n) => (n > 1 ? n : n === 1)]];
for (const [[left, writes], is, why] of guards('Board', 'reads')) {
  const page = create({ storage: store(record(Object.fromEntries(left.map(([k, v]) => [TOLD[k][0], TOLD[k][1](v)])))) });
  for (const [k, v] of writes) page.set(TOLD[k][0], TOLD[k][1](v));
  assert.deepEqual(TOLD.map(([key]) => page.get(key)), is.map((v, k) => TOLD[k][1](v)), why);
}

// one place keeps the page's state: these keep records of their own, with their reason
const OWN = { 'board.js': 'the board', 'rail-early.js': 'reads the board before the first paint', 'theme.js': 'Flowbite\'s own key, shared with the site',
  'memories.js': 'the listener\'s stations, a list of their own', 'band-editor.js': 'the listener\'s band scripts', 'remote.js': 'a radio\'s key: a secret is not on the board',
  'app.js': 'a radio\'s access token: a secret is not on the board' };
const uses = readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js') && /localStorage/.test(readFileSync(join(root, 'src', f), 'utf8')));
assert.deepEqual(uses.filter((f) => !OWN[f]), [], 'a component keeps state beside the board');

// benchmark: a slider writes on every step, so a write is far below a frame (16 ms)
const quick = create({ storage: store() });
const t0 = performance.now();
for (let i = 0; i < 2000; i += 1) quick.set('volume', (i % 100) / 100);
const each = (performance.now() - t0) / 2000;
assert.ok(each < 1, `a write took ${each} ms`);
console.log(`board: ${Object.keys(KEYS).length} keys hold their contract; a write takes ${(each * 1000).toFixed(1)} µs`);

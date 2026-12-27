// The tree and its protocol (src/tree.js, src/tree.d.ts), and the bands in it (src/band-tree.js): over
// the examples of docs/tree.md, over random paths and over every band there is.
// Run: node --test test/tree.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';
import '../src/modules.js';
import '../src/profiles.js';
import '../src/tree.js';
import '../src/band-tree.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(join(root, file), 'utf8');
const { create, html } = globalThis.WaveglassTree;
const { source, kindOf, sum, heard } = globalThis.WaveglassBandTree;
const CZ = JSON.parse(read('server/allocations/cz.json'));
const BANDS = JSON.parse(read('server/bands.json')).bands;
const { protocols: PROTOCOLS } = JSON.parse(read('server/protocols.json'));
const RECEIVERS = globalThis.WaveglassProfiles.of(JSON.parse(readFileSync(new URL('../server/profiles.json', import.meta.url), 'utf8')).registry.profiles);
const MODES = { wfm: { label: 'WFM' }, nfm: { label: 'NFM' }, am: { label: 'AM' } };
const leaves = (nodes) => nodes.flatMap((n) => (n.leaf ? [n.item] : leaves(n.nodes)));

test('the examples of docs/tree.md do what they say', () => {
  const context = vm.createContext({ WaveglassTree: globalThis.WaveglassTree });
  let held = 0;
  for (const [, block] of read('docs/tree.md').matchAll(/```js run\n([\s\S]*?)```/g)) {
    if (!/^\/\/ /m.test(block)) { vm.runInContext(block, context); continue; }
    for (const [, code, says] of block.matchAll(/((?:^(?!\/\/ ).*\n)+)\/\/ (.*)\n/gm)) {
      let said;
      try { said = JSON.stringify(vm.runInContext(code, context)); } catch (e) { said = `${e.name}: ${e.message}`; }
      assert.equal(said, /^\w*Error: /.test(says) ? says : JSON.stringify(JSON.parse(says)), code);
      held += 1;
    }
  }
  assert.equal(held, 6);
});
test('nothing is lost and nothing invented, whatever the paths; every level goes by its labels', () => {
  let seed = 11;
  const next = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const { compare } = new Intl.Collator('cs', { numeric: true });
  const names = ['Čáp', 'cvrček', 'chobot', 'Drozd', 'řeka', 'Rak 9', 'Rak 10'];
  const by = create({ id: (x) => x.id, label: (x) => x.name, order: (x) => x.at, path: (x) => x.path.map((id) => ({ id, label: names[id] })), words: () => [] }, { lang: 'cs' });
  const check = (nodes, depth) => {
    nodes.reduce((a, b) => { assert.ok(compare(a.label, b.label) < 0 || (compare(a.label, b.label) === 0 && (!a.leaf || !b.leaf || a.item.at <= b.item.at))); return b; }, { leaf: false, label: '' });
    for (const n of nodes) {
      if (n.leaf) continue;
      assert.deepEqual(new Set(n.items), new Set(leaves(n.nodes)));
      assert.ok(!depth || n.items.length > 1, 'a branch below the root holds more than one');
      check(n.nodes, depth + 1);
    }
  };
  for (let round = 0; round < 200; round += 1) {
    const items = Array.from({ length: next(30) }, (_, id) => ({ id: String(id), name: names[next(7)], at: next(5), path: Array.from({ length: next(4) }, () => next(3)) }));
    const tree = by.branches(items);
    assert.deepEqual(new Set(leaves(tree)), new Set(items));
    assert.equal(leaves(tree).length, items.length);
    check(tree, 0);
  }
});
test('every band stands once, under the kind the frequency plan gives it', () => {
  assert.deepEqual(Object.fromEntries(BANDS.map((b) => [b.id, kindOf(CZ, b)])), { 'cb-radio': 'everybody', 'fm-broadcast': 'broadcast', airband: 'aviation',
    '2-m-amateur': 'amateur', 'marine-vhf': 'maritime', '433-mhz-ism': 'devices', pmr446: 'everybody', 'gsm-900': 'networks', 'ads-b': 'aviation', 'wi-fi-2-4-ghz': 'devices' });
  const at = (mhz) => kindOf({ uses: { 1: { kind: 'near' }, 2: { kind: 'over' } }, places: [[20e6, 21e6, '1'], [1e6, 19e6, '2']] }, { parts: [], plan: [], mhz });
  assert.deepEqual([at(18.9), at(30)], ['over', 'near'], 'one that lies over it comes first, then the nearest');
  for (const lang of ['cs', 'en']) {
    const all = [...BANDS, ...globalThis.WaveglassAllocations.views(CZ, lang, BANDS, RECEIVERS, PROTOCOLS)];
    const tree = create(source(CZ, { lang }), { lang }).branches(all);
    assert.deepEqual(leaves(tree).map((b) => b.id).sort(), all.map((b) => b.id).sort());
    assert.deepEqual(tree.map((k) => k.label).sort(), [...new Set(all.map((b) => CZ.kinds[kindOf(CZ, b)][lang]))].sort());
    assert.ok(tree.every((k) => !k.leaf && k.nodes.every((n) => n.leaf || n.nodes.every((x) => x.leaf))), 'kind, use, place');
  }
});
test('a band is found by its name, its kind, its mode, in either language, and by its frequency', () => {
  const word = (t) => ({ Airband: 'Letecké pásmo' })[t] || t;
  const all = [...BANDS, ...globalThis.WaveglassAllocations.views(CZ, 'cs', BANDS, RECEIVERS, PROTOCOLS)];
  const tree = create(source(CZ, { lang: 'cs', word, modes: MODES }), { lang: 'cs' });
  const ids = (text) => tree.search(all, text).map((b) => b.id);
  assert.ok(ids('letecke').includes('airband') && ids('airband').includes('airband') && ids('aviation').includes('ads-b'));
  assert.deepEqual(ids('446,1 vysilacky'), ['pmr446']);
  assert.ok(ids('zeleznici 148.5').length === 1 && ids('446').includes('pmr446') && !ids('446').includes('airband'));
  for (const b of tree.search(all, '148-150')) { const e = globalThis.WaveglassBandList.edges(b); assert.ok(e.from <= 150e6 && e.to >= 148e6, b.id); }
  assert.deepEqual([ids('nothing like it'), ids('  ').length], [[], all.length]);
  assert.ok(create(source(CZ, { lang: 'en' }), { lang: 'en' }).search(BANDS, 'wfm').some((b) => b.id === 'fm-broadcast'), 'without words for the modes, their ids');
});
test('a closed branch says how many bands it has, where they lie, and counts a signal once', () => {
  const band = (from, to) => ({ mhz: from, plan: [], parts: [{ from, to }] });
  const two = [band(100, 110), band(105, 120), band(2000, 2100)];
  assert.deepEqual(sum(two, [24e6, 1766e6]), { count: 3, out: 1, from: 100e6, to: 2100e6 });
  const signals = [{ hz: 107e6 }, { hz: 119e6 }, { hz: 130e6 }];
  assert.equal(heard(two, signals, { freq: 110e6, rate: 20e6 }), 2);
  assert.equal(heard(two, signals, { freq: 500e6, rate: 8e6 }), null, 'nobody looks there');
});
test('a branch is a details with its name escaped; what is beside it and whether it is open is the page\'s', () => {
  const by = create({ id: (x) => x, label: (x) => x, order: () => 0, path: () => [{ id: 'k', label: '<Kind>' }], words: () => [] }, { lang: 'en' });
  const paint = { esc: (t) => t.replace(/</g, '&lt;'), row: (leaf, parent) => `<li>${parent && parent.id}:${leaf.id}</li>` };
  const bare = html(by.branches(['b', 'a']), paint);
  assert.match(bare, /^<li><details data-branch="k"><summary [\s\S]*&lt;Kind>[\s\S]*<li>k:a<\/li><li>k:b<\/li><\/ul><\/details><\/li>$/);
  assert.match(html(by.branches(['b']), { ...paint, beside: (b) => `${b.items.length} in`, open: (id) => id === 'k' }), /data-branch="k" open>[\s\S]*1 in/);
  assert.equal(html([{ leaf: true, id: 'x', label: 'x', item: 'x' }], paint), '<li>null:x</li>');
});
test('the types hold: a source that lacks a part of the protocol, or says it otherwise, is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tree-types-'));
  const types = (body) => {
    writeFileSync(join(dir, 'use.ts'), `interface Ship { mmsi: string; metres: number }\n${body}\n`);
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: join(root, 'tsconfig.json'), files: [join(root, 'src/tree.d.ts'), 'use.ts'] }));
    const r = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', dir], { encoding: 'utf8' });
    return [r.status === 0, r.stdout + r.stderr];
  };
  const whole = 'id: (s) => s.mmsi, label: (s) => s.mmsi, path: () => [], words: () => []';
  try {
    assert.deepEqual(types(`const s: TreeSource<Ship> = { ${whole}, order: (s) => s.metres };\nWaveglassTree.create(s, { lang: 'en' }).branches([]);`), [true, '']);
    for (const [body, why] of [[`{ ${whole} }`, /'order' is missing/], [`{ ${whole}, order: (s) => s.mmsi }`, /'string' is not assignable to type 'number'/]]) {
      const [ok, said] = types(`export const s: TreeSource<Ship> = ${body};`);
      assert.ok(!ok, body);
      assert.match(said, why);
    }
    const own = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', root], { encoding: 'utf8' });
    assert.equal(own.status, 0, own.stdout);
  } finally { rmSync(dir, { recursive: true }); }
});

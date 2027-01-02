// The pages of the modules and of the decisions, and the figures made of them (scripts/modules.mjs,
// scripts/module-pages.mjs): what each file uses is what its code names, what holds it is what its
// test, benchmark and proof say, and a link to a file of the repository stays on this site.
// Run: node --test test/module-pages.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stacksOnPhone } from '../scripts/components.mjs';
import { blocks } from '../scripts/guide-render.mjs';
import { siteModels } from '../scripts/pages.mjs';
import { facts } from '../scripts/guides.mjs';
import { OWED_PROOF, OWED_SPEED, partsFigure, pathFigure, spare } from '../scripts/module-pages.mjs';
import { ADDED_BELOW, CHANGED_BELOW, PARTS, bounds, cases, decisions, files, gives, modules, opening, passed, paths, places, runs, startedBy, theorems, unmeasured, unrolled } from '../scripts/modules.mjs';
import { KINDS, href, link, load, routes } from '../scripts/routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = load(ROOT);
const r = routes(ROOT, data);
const ctx = { root: ROOT, r, data, href, link, revision: 'a'.repeat(40), repo: 'https://github.com/korczis/waveglass', ext: 'png' };
const all = new Map(data.modules.map((m) => [m.file, m]));
const words = (specs) => specs.map((s) => JSON.stringify(s)).join('\n');

test('every file of the program is a module: all of native/, src/ and scripts/ but the tests, the benchmarks and the labs', () => {
  const tracked = execFileSync('git', ['ls-files', 'native', 'src', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(?:rs|js|mjs|cjs|sh)$/.test(f) && !/\/tests\/|\/(?:bench\w*|build)\.rs$|\/vendor\//.test(f) && (!f.startsWith('src/labs/') || f === 'src/labs/kit.js'));
  assert.deepEqual([...all.keys()].sort(), tracked.sort());
  assert.deepEqual(files(ROOT).sort(), tracked);
  for (const m of data.modules) {
    assert.ok(m.says.length > 10 && m.says.length <= 171 && !/ \(|…/.test(m.says), `${m.file}: ${m.says}`);
    for (const f of m.uses) assert.ok(all.get(f).usedBy.includes(m.file), `${f} is used by ${m.file}`);
    assert.ok(PARTS.some((p) => p.id === m.part));
  }
  for (const p of PARTS) assert.equal(all.get(p.main).part, p.id, `${p.id}: the module that stands for it is one of its own`);
});

test('what a module uses is read from its code, in each of the four ways a file here names another', () => {
  const uses = (f) => all.get(f).uses;
  assert.ok(uses('native/server/remote.rs').includes('native/server/gateway.rs'), 'a module of the same crate');
  assert.ok(uses('native/server/lib.rs').includes('native/server/mcp.rs'), 'one it declares');
  assert.ok(uses('native/devices.rs').includes('native/rhai/protocol/mod.rs'), 'one of another crate');
  assert.ok(uses('src/app.js').includes('src/bands.js') && uses('src/panels/found.js').includes('src/panels/kit.js'), 'a name a script of the page gives');
  assert.ok(uses('src/devices.js').includes('native/lib.rs') || uses('src/dsp.js').includes('native/lib.rs'), 'the crate behind a wasm module');
  assert.ok(uses('scripts/build.mjs').includes('scripts/zola.mjs'), 'an import');
  assert.ok(!uses('scripts/modules.mjs').includes('scripts/modules.mjs'));
  assert.ok(uses('native/rhai/protocol/check/mod.rs').includes('native/rhai/protocol/check/crc.rs'), 'one that lies in its folder');
  assert.deepEqual(paths('a::{b::c, d}, self::e;'), [['a', 'b', 'c'], ['a', 'd']]);
  assert.deepEqual([paths('x;'), paths('*;')], [[['x']], [[]]]);
  // what stands in a comment, or in Rust's own tests, is not used
  const dir = mkdtempSync(join(tmpdir(), 'wg-modules-'));
  const write = (f, text) => { mkdirSync(join(dir, dirname(f)), { recursive: true }); writeFileSync(join(dir, f), text); };
  for (const p of PARTS) for (const d of p.dirs) mkdirSync(join(dir, d), { recursive: true });
  cpSync(join(ROOT, 'scripts/native.sh'), join(dir, 'scripts/native.sh'));
  write('proofs/registry.json', '{}');
  write('proofs/Waveglass/Alone.lean', '/-! names nothing -/\n');
  write('native/Cargo.toml', '[package]\nname = "waveglass-devices"\n');
  write('native/a.rs', '//! A.\nuse crate::b;\n// crate::c is only named here\n#[cfg(test)]\nmod tests { use crate::c; }\n');
  write('native/b.rs', '//! B.\n');
  write('native/c.rs', '//! C.\nmod d;\nuse self::d::E;\n#[path = "b.rs"]\nmod other;\n');
  write('native/c/d.rs', '//! D.\nuse super::super::a;\nuse nothing::here;\n');
  write('src/x.js', "// X.\nwindow.WaveglassX = 1;\nconst glob = 'a/*b';\nwindow.WaveglassY.y = 2;\n");
  write('src/y.js', '// Y.\nwindow.WaveglassY = {};\nWaveglassX();\n');
  write('src/labs/kit.js', '// The kit.\n');
  write('scripts/p.sh', '#!/bin/sh\n# P.\nnode scripts/q.mjs\n');
  write('scripts/q.mjs', "// Q, not import('./r.mjs').\n/* from './r.mjs' */\nexport const q = 1;\n");
  write('scripts/r.mjs', '// R.\n');
  const got = Object.fromEntries(modules(dir).map((m) => [m.file, m.uses]));
  assert.deepEqual([got['native/c.rs'], got['native/c/d.rs']], [['native/b.rs', 'native/c/d.rs'], ['native/a.rs']]);
  assert.deepEqual([got['native/a.rs'], got['native/b.rs'], got['scripts/q.mjs']], [['native/b.rs'], [], []]);
  assert.deepEqual([got['src/x.js'], got['src/y.js'], got['scripts/p.sh']], [['src/y.js'], ['src/x.js'], ['scripts/q.mjs']]);
});

test('what a file says of itself keeps its paragraphs and its drawings', () => {
  assert.deepEqual(opening('#!/bin/sh\n# One\n# two.\n#\n#   a   drawing\n#\ncode\n# not this\n'), [{ text: 'One\ntwo.', drawn: false }, { text: '  a   drawing', drawn: true }]);
  assert.deepEqual(opening("'use strict';\n//! Late.\n//!\n//!\n//! Two.\n"), [{ text: 'Late.', drawn: false }, { text: 'Two.', drawn: false }]);
  // an example between fences is code: whole with its empty line, without the fences, and the text goes on after it
  assert.deepEqual(opening('//! Do:\n//! ```rust\n//! let a = 1;\n//!\n//! a;\n//! ```\n//! Done.\n'),
    [{ text: 'Do:', drawn: false }, { text: 'let a = 1;\n\na;', drawn: true }, { text: 'Done.', drawn: false }]);
  assert.deepEqual(data.modules.filter((m) => m.opening.some((p) => p.text.includes('```'))).map((m) => m.file), [], 'no head shows its fences');
});

test('what holds a module: its bounds from the benchmark that measures it, its proofs with their words', () => {
  assert.deepEqual(bounds("{ module: 'src/a.js', name: 'a frame', bound: 1_500 }, ['src/a.js: the page', 20, x]", 'src/a.js'),
    [{ what: 'a frame', bound: 1500, unit: 'ns' }, { what: 'the page', bound: 20, unit: 'ms' }]);
  assert.deepEqual(bounds('hold("native/a.rs: one", 1_000, 2.5, || x);\nhold("native/b.rs and native/a.rs: two", f(), g, 40.0);\nprint("{} us")', 'native/a.rs'),
    [{ what: 'one', bound: 2.5, unit: 'us' }, { what: 'two', bound: 40, unit: 'us' }]);
  assert.deepEqual(bounds(`{ module: 'src/a.js', name: "a look's floor", bound: 5e6, rounds: 50 },`, 'src/a.js'), [{ what: "a look's floor", bound: 5e6, unit: 'ns' }], 'a name in double quotes');
  assert.deepEqual(all.get('src/rules.js').bounds.map((b) => [b.bound, b.unit]), [[5e6, 'ns']]);
  // a root that only names its modules is said to have nothing to measure, and is not called measured
  assert.deepEqual([unmeasured('// native/a/lib.rs names its parts and has nothing to measure.', 'native/a/lib.rs'), unmeasured('// native/a/lib.rs is fast. There is nothing to measure in b.rs', 'native/a/lib.rs')], [true, false]);
  assert.deepEqual(data.modules.filter((m) => m.unmeasured).map((m) => m.file), ['native/core/lib.rs', 'native/radio/lib.rs']);
  // a loop over a written list is told out, so each of its lines has its own name and its bound; a share is told in hundredths
  const loop = 'fn main() {\n    for (what, v) in [("bare", 1), ("whole", 2)] {\n        let share = f(v);\n        figure(&format!("native/a.rs: a voice {what}, a share"), 100.0 * share, "%", share < 1.0 && v > 0);\n    }\n}\n';
  assert.equal(unrolled('no loop'), 'no loop');
  assert.deepEqual(bounds(loop, 'native/a.rs'), ['bare', 'whole'].map((x) => ({ what: `a voice ${x}, a share`, bound: 100, unit: '%' })));
  assert.deepEqual(all.get('native/rhai/rules.rs').bounds, ['squelch', 'floor'].map((x) => ({ what: `the ${x} rule asked`, bound: 500, unit: 'us' })));
  assert.deepEqual(all.get('native/rhai/protocol/check/agree.rs').bounds.map((b) => [b.what, b.bound]), [['twelve equal rows: a burst read', 2000]]);
  assert.deepEqual(bounds("console.log(`src/z.js: a frame of ${n}`)", 'src/z.js'), [], 'a line that cannot be read gives no bound');
  assert.deepEqual(bounds('nothing', 'src/z.js'), []);
  assert.deepEqual(theorems('/-- A word. -/\ndef f := 1\n/-- it\nholds. -/\n@[simp] theorem it_holds : True := trivial\n/- theorem no_one : -/\n-- theorem nor_this\nprivate theorem bare : True := trivial\n'),
    [{ name: 'it_holds', says: 'It holds.' }, { name: 'bare', says: '' }]);
  // every theorem of every proof counts, whether or not words stand over it
  assert.deepEqual(all.get('native/server/ws.rs').proofs.flatMap((p) => p.theorems.map((t) => t.name)), ['unmasked', 'length_survives', 'place_counts_the_lost']);
  for (const p of new Set(data.modules.flatMap((m) => m.proofs.map((x) => x.file)))) {
    const lean = readFileSync(join(ROOT, p), 'utf8');
    assert.equal(data.modules.find((m) => m.proofs.some((x) => x.file === p)).proofs.find((x) => x.file === p).theorems.length, (lean.match(/^(?:@\[.*?\] ?|private |protected )*(?:theorem|lemma) /gm) || []).length, p);
  }
  const registry = JSON.parse(readFileSync(join(ROOT, 'proofs/registry.json'), 'utf8'));
  for (const [file, held] of Object.entries(registry).filter(([f]) => all.has(f) || !f.startsWith('src/labs/'))) {
    const m = all.get(file);
    assert.ok(m, `${file}: registered, so it has a page`);
    assert.equal(m.test, held.test);
    assert.equal(m.why || m.proofs[0].file, m.why ? held.proof.none : held.proof.none ? m.proofs[0].file : held.proof, file);
  }
  // a proof several modules keep together stands with the first it names
  assert.ok(all.get('native/server/remote.rs').proofs.some((p) => p.file === 'proofs/Waveglass/Budget.lean' && p.theorems.length));
  // nearly every registered module shows a figure; a benchmark that measures in words shows its file
  assert.ok(data.modules.filter((m) => m.bench && !m.bounds.length).length < 20);
});

test('what a module gives is its public names with the words over them, and a test is known by its cases', () => {
  assert.deepEqual(gives('native/a.rs', '/// One. Two.\n#[derive(Debug)]\npub struct A { x: u8 }\nimpl A {\n    /// Made `by. hand`. So.\n    pub fn new(\n        x: u8,\n    ) -> Self where u8: Copy {\n    }\n    fn hidden() {}\n}\nimpl Clone for A {\n    pub fn clone(&self) -> A {}\n}\npub const N: u8 = 1; // how many\n#[cfg(test)]\nmod tests { pub fn no() {} }\n'),
    [{ name: 'A', takes: '', kind: 'type', says: 'One.' }, { name: 'A::new', takes: '(x: u8) -> Self', kind: 'function', says: 'Made `by. hand`.' }, { name: 'N', takes: '', kind: 'value', says: 'how many' }]);
  const long = Array.from({ length: 20 }, (_, i) => `parameter${i}`).join(', ');
  const script = gives('scripts/a.mjs', `/**\n * Does it.\n */\nexport async function run(a, b = f(1)) {}\nexport const go = (x) => x;\nexport const DATA = [];\n/* ---- */\nexport function many(${long}) {}\n`);
  assert.deepEqual(script.slice(0, 3), [{ name: 'run', takes: '(a, b = f(1))', kind: 'function', says: 'Does it.' }, { name: 'go', takes: '(x)', kind: 'function', says: '' }, { name: 'DATA', takes: '', kind: 'value', says: '' }]);
  assert.match(script[3].takes, /^\(parameter0, .+ …\)$/);
  const page = gives('src/a.js', '// How it goes.\nfunction create(x) {}\nconst LIMIT = 3; // the most\nroot.WaveglassA = { create, LIMIT, title: () => 1, own(y) { return y; } };\nroot.WaveglassB = create;\n');
  assert.deepEqual(page.map((g) => [g.name, g.kind, g.says]), [['WaveglassA', 'object', ''], ['WaveglassA.create', 'function', 'How it goes.'], ['WaveglassA.LIMIT', 'value', 'the most'], ['WaveglassA.title', 'function', ''], ['WaveglassA.own', 'function', ''], ['WaveglassB', 'function', 'How it goes.']]);
  assert.deepEqual(cases('a.rs', '#[test]\n#[ignore]\nfn it_holds() {}\nfn other() {}\n'), ['it holds']);
  assert.deepEqual(cases('a.mjs', "test('one\\'s', () => {});\n  await step(`two ${n + 1} times`, f);\ncheckout('no');\n"), ["one's", 'two … times'], 'a value the test puts in is no name');
  // what a file passes on is given too, with its shape and its words from where it is made
  assert.deepEqual(passed('burst::{decode, examine as look}; x'), [['decode', 'decode', ['burst']], ['look', 'examine', ['burst']]]);
  assert.deepEqual([passed('a::b::*;'), passed('=')], [[['a::b::*', '*', ['a', 'b']]], []]);
  assert.deepEqual(gives('native/a.rs', '/// Says it.\n#[macro_export]\nmacro_rules! say {}\nmacro_rules! own {}\npub(crate) use b::{c,\n    d};\nuse e::f;\n').map((g) => [g.name, g.kind, g.says]), [['say!', 'macro', 'Says it.'], ['c', 'passed on', ''], ['d', 'passed on', '']]);
  assert.deepEqual(gives('native/a.rs', '/// The air.\npub mod air;\nmod own;\n').map((g) => [g.name, g.kind, g.says]), [['air', 'module', 'The air.']]);
  assert.ok(all.get('native/radio/lib.rs').gives.some((g) => g.kind === 'module') && all.get('src/panels/sky.js').gives.some((g) => g.name.endsWith('sky.title')));
  assert.deepEqual(gives('scripts/a.mjs', 'export { b, c as d };\n').map((g) => g.name), ['b', 'd']);
  assert.deepEqual(all.get('native/rhai/protocol/mod.rs').gives.map((g) => g.name), ['decode', 'examine', 'encode', 'rank', 'alike', 'shape', 'tells', 'MAX_RUNS']);
  assert.match(all.get('native/rhai/protocol/mod.rs').gives[0].takes, /^\(records: .* -> Result/);
  // a test runs what it takes in or starts, not what it names in a comment, a message or reads as text
  assert.deepEqual(runs('test/a.test.mjs', "import { a } from '../scripts/a.mjs';\nload('src/b.js');\nspawnSync(process.execPath, [join(ROOT, 'scripts/c.mjs')]);\nexecFile(join(ROOT, 'scripts/d.sh'), []);\nrunInContext(readFileSync(join(ROOT, 'src/e.js')), page);\nskip('scripts/f.sh has not run');\nreadFileSync(join(ROOT, 'src/g.js'));"),
    ['scripts/a.mjs', 'src/b.js', 'src/e.js', 'scripts/c.mjs', 'scripts/d.sh']);
  assert.deepEqual([all.get('scripts/native.sh').tests, all.get('scripts/native.sh').examples], [[], []]);
  const started = startedBy('jobs:\n      - uses: actions/checkout\n      - name: "Build: it"\n        run: node scripts/build.mjs && node scripts/told.mjs\n      - name: Again\n        run: node scripts/told.mjs\n');
  assert.deepEqual([...started], [['scripts/build.mjs', ['Build: it']], ['scripts/told.mjs', ['Build: it', 'Again']]]);
  const told = all.get('scripts/told.mjs');
  assert.ok(told.started.length && told.tests.some((t) => t.file === 'test/told.test.mjs' && t.cases.length > 5));
  assert.ok(all.get('src/floor.js').examples.includes('examples/channels.mjs'));
});

test('a file of the repository is explained at one place of the site, and a page names another by a link', () => {
  const place = places(data, KINDS);
  assert.deepEqual(place('src/bands.js'), { key: 'module:src-bands-js', hash: '', shared: false });
  assert.equal(place('proofs/Waveglass/Budget.lean').hash, '#proof');
  assert.equal(place('native/radio/tests/engine.rs').hash, '#held-title');
  assert.equal(place('proofs/Waveglass/Rules.lean').shared, true, 'it holds several modules');
  assert.equal(place('src/bands.js').shared, false);
  assert.equal(place('.ai/repo/adrs/0002-dsp-in-algoglyph.md').key, 'decision:0002-dsp-in-algoglyph');
  assert.equal(place('protocols/ev1527.rhai').key, 'protocol:ev1527');
  assert.equal(place('docs/guides/topology.md').key, 'guide:topology');
  assert.equal(place('sim/stations.json').key, 'stations');
  assert.equal(place('LICENSE'), null);
});

test('the page of a module says first what it belongs to, what holds it and its own words, then what it gives; GitHub once, at the foot', () => {
  const pages = new Map(siteModels(ctx).map((p) => [p.path, p.model]));
  const foot = /(?<=href=\\")https:\/\/github\.com[^"\\]*/g; // a link: an issue that a comment names as text is none
  for (const e of r.entities.filter((x) => x.kind === 'module' || x.kind === 'decision')) {
    const { specs } = pages.get(e.path);
    const links = words(specs).match(foot) || [];
    assert.deepEqual(links, [`${ctx.repo}/blob/${ctx.revision}/${e.data.file || e.data.path}`], e.key);
    assert.ok(specs[specs.length - 1].id === 'elsewhere', `${e.key}: at the foot`);
    if (e.kind === 'module') assert.deepEqual(specs.slice(0, 3).map((s) => s.id), ['facts', 'held', 'words'], e.key);
  }
  const of = (path) => pages.get(path).specs;
  const by = (specs, id) => specs.find((s) => s.id === id);
  const remote = of('modules/native-server-remote-rs/');
  const placeIn = (path) => JSON.parse(by(of(path), 'place').json);
  const near = placeIn('modules/native-server-remote-rs/');
  const m = all.get('native/server/remote.rs');
  assert.equal(near.edges.length, m.uses.length + m.usedBy.length);
  assert.deepEqual(near.nodes.filter((n) => n.slot === 1).map((n) => n.id), [m.id]);
  assert.match(words([by(remote, 'proof')]), /each_outlasts_the_next/);
  assert.match(words([by(remote, 'related')]), /guides\/topology\//);
  // a module with very many neighbours shows those of one part as one card, which opens that part's drawing
  const app = placeIn('modules/src-app-js/');
  const { uses, usedBy } = all.get('src/app.js');
  assert.ok(app.nodes.length <= PARTS.length + 1 && uses.length > 30);
  const folded = app.nodes.filter((n) => n.slot === 2);
  assert.equal(folded.reduce((n, x) => n + Number(/: (\d+)$/.exec(x.label)[1]), 0) + app.nodes.length - folded.length - 1, uses.length + usedBy.length);
  assert.ok(folded.some((n) => n.href === '../../guides/architecture/#parts-frame?part=page&max=parts-frame'));
  // one that nothing is proven of says why; one alone in the program says so; one that is not registered says neither
  const why = data.modules.find((x) => x.why);
  assert.equal(by(of(`modules/${why.id}/`), 'proof'), undefined);
  assert.match(words([by(of(`modules/${why.id}/`), 'held')]), /Its proof/);
  assert.ok(!/none: only the page/.test(words([by(of(`modules/${why.id}/`), 'held')])));
  const alone = data.modules.find((x) => !x.uses.length && !x.usedBy.length);
  assert.match(by(of(`modules/${alone.id}/`), 'place').html, /stands alone/);
  assert.match(words([by(of('modules/scripts-serve-mjs/'), 'held')]), /none: only the page and the programs in Rust are held to one/);
  // a module older than the register owes its proof and its speed, and names what measures it all the same
  const old = JSON.parse(readFileSync(join(ROOT, 'scripts/proven-baseline.json'), 'utf8'));
  assert.deepEqual(data.modules.filter((x) => x.owed).map((x) => x.file), [...old].sort());
  for (const x of data.modules.filter((y) => y.owed)) {
    const held = Object.fromEntries(by(of(`modules/${x.id}/`), 'held').items);
    assert.deepEqual([held['Its proof'], held['Its speed'].startsWith(x.measured.length ? 'measured by' : 'owed')], [OWED_PROOF, true], x.file);
  }
  assert.ok(all.get('native/devices.rs').measured.includes('native/bench.rs'));
  assert.deepEqual([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map((x) => OWED_SPEED(x).split(/:|, but/)[0]), ['owed', 'measured by a', 'measured by a and b', 'measured by a, b and c']);
  // an address of the server its code names leads to the operation, and the operation leads back
  const asks = r.byKey.get('module:src-crystal-js') || r.entities.find((x) => x.kind === 'module' && x.relations.operation.length);
  for (const x of r.entities.filter((y) => y.kind === 'module')) for (const id of x.relations.operation) assert.ok(r.byKey.get(`operation:${id}`).relations.module.includes(x.id), `${id} leads back to ${x.id}`);
  assert.ok(asks);
  assert.match(by(of('modules/src-floor-js/'), 'facts').items.find(([k]) => k === 'Shown in an example')[1], /href="[^"]*examples\/channels\/"/);
  assert.match(by(of(`modules/${data.modules.find((x) => x.bench && !x.bounds.length && !x.unmeasured).id}/`), 'held').items.flat().join(' '), /measured by/);
  // only what the record of a feature names itself: a test shared by several modules says nothing of one
  assert.deepEqual(r.byKey.get('module:native-examples-blocks-rs').relations.feature, []);
  assert.ok(r.byKey.get('module:src-demo-js').relations.feature.includes('public-demo'), 'its record names the module');
  assert.equal(all.get('native/examples/blocks.rs').part, 'data');
  // the evidence of a feature leads to its line where its file holds several modules, and to the module where it is that file
  const evidence = words([by(of('features/channel-width/'), 'feature-evidence')]);
  assert.match(evidence, /blob\/a+\/native\/tests\/[\w/]+\.rs#L\d+/);
  assert.ok(!evidence.includes('modules/native-examples-blocks-rs'));
  // a table in a module's own words is a table, and a link in a decision leads to its page or is only its words
  assert.match(by(of('modules/native-rhai-protocol-mod-rs/'), 'words').html, /<table[\s\S]*what proves a row<\/td>/);
  const linked = { ...data, decisions: data.decisions.map((d) => (d.number === '0001' ? { ...d, sections: [{ title: 'Decision', body: 'See [`the page`](../../../src/app.js) and [the rest](../../../no/such.file).' }] } : d)) };
  const said = siteModels({ ...ctx, data: linked, r: routes(ROOT, linked) }).find((p) => p.path === 'decisions/0001-name-and-scope/').model.specs;
  assert.match(by(said, 'decision').html, /href="[^"]*modules\/src-app-js\/"><code>the page<\/code><\/a> and the rest\./);
  // a decision says what was decided, and the files and decisions it names are links
  const decided = data.decisions.flatMap((d) => of(`decisions/${d.id}/`).filter((s) => ['decision', 'consequences'].includes(s.id)).map((s) => s.html)).join('\n');
  assert.match(decided, /modules\/native-[\w-]+-rs\/"><code>/);
  assert.match(decided, /decisions\/0002-dsp-in-algoglyph\/">ADR 0002<\/a>/);
  assert.ok(by(of('decisions/0036-a-recording-is-read-in-pieces/'), 'facts').items.some(([k]) => k === 'Proposed on'));
  // one that a later decision changed leads to that decision, and the later one names what it changed
  const facts_ = by(of('decisions/0008-one-selector-one-board/'), 'facts').items;
  assert.match(facts_.find(([k]) => k === 'Changed by')[1], /href="[^"]*decisions\/0028-a-radio-has-a-job\/"/);
  assert.ok(!by(of('decisions/0036-a-recording-is-read-in-pieces/'), 'facts').items.some(([k]) => k === 'Changed by'));
});

test('the decisions: the plain sentence each opens with, and a record without one opens with its title', () => {
  const plain = JSON.parse(readFileSync(join(ROOT, 'docs/guides/decisions.json'), 'utf8')).says;
  assert.deepEqual(Object.keys(plain), data.decisions.map((d) => d.number), 'one sentence for each decision');
  // read from the records themselves, and not from the list: whichever changed says so at the top of its page, in both languages
  const changed = data.decisions.filter((d) => /^## (?:Since|Amendment|Added since)/m.test(readFileSync(join(ROOT, d.path), 'utf8')));
  assert.ok(changed.length > 10);
  const added = (d) => !/^## (?:Since|Amendment)/m.test(readFileSync(join(ROOT, d.path), 'utf8'));
  assert.ok(changed.some(added));
  for (const d of changed) for (const [lang, label] of added(d) ? [['', 'Added since'], ['cs/', 'Co od té doby přibylo']] : [['', 'Changed since'], ['cs/', 'Co se od té doby změnilo']]) {
    assert.ok(readFileSync(join(ROOT, 'dist', lang, 'decisions', d.id, 'index.html'), 'utf8').includes(`>${label}</dt>`), `${lang}${d.path}`);
  }
  // the record stands there whole: every section, what changed before all the rest, and what stands before the first under a title
  for (const d of data.decisions) {
    const own = [...readFileSync(join(ROOT, d.path), 'utf8').matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    assert.deepEqual(d.sections.map((s) => s.title).filter((x) => x !== 'Where it comes from').sort(), own.sort(), d.path);
    assert.ok(d.says === plain[d.number] && !d.names.includes(d.number), d.path);
    assert.equal(d.changed === null, !/^(?:Since|Amendment|Added since)\b/.test(d.sections[0].title), d.path);
  }
  const dir = mkdtempSync(join(tmpdir(), 'wg-adrs-'));
  mkdirSync(join(dir, '.ai/repo/adrs'), { recursive: true });
  mkdirSync(join(dir, 'docs/guides'), { recursive: true });
  const say = (says) => writeFileSync(join(dir, 'docs/guides/decisions.json'), JSON.stringify({ says }));
  say({});
  const adr = (n, body, front = `title: "X is \\"Y\\""\nstatus: accepted\ndate: 2026-01-02`) => writeFileSync(join(dir, `.ai/repo/adrs/000${n}-x.md`), `---\n${front}\n---\n\n# ADR 000${n}: X\n\n${body}`);
  const record = 'Inputs: ADR 0002.\n\n## Context\n\nIt was asked.\n\n## Decision\n\n`src/app.js`\n';
  adr(1, record);
  adr(2, '## Decision\n\nNone.\n');
  assert.deepEqual(decisions(dir)[0], { id: '0001-x', number: '0001', path: '.ai/repo/adrs/0001-x.md', title: 'X is "Y"', name: 'ADR 0001: X is "Y"', status: 'accepted', date: '2026-01-02',
    says: 'X is "Y".', changed: null, changedBy: [], changes: [], sections: [{ title: 'Where it comes from', body: 'Inputs: ADR 0002.' }, { title: 'Context', body: 'It was asked.' }, { title: 'Decision', body: '`src/app.js`' }], names: ['0002'], files: ['src/app.js'] });
  assert.deepEqual(decisions(dir)[1].sections.map((s) => s.title), ['Decision'], 'nothing stands before its first section');
  // what changed stands first, and the later decisions it names are those that changed it, never an earlier one
  for (const title of ['Since', 'Amendment of 2026-02-03: more']) {
    adr(1, `${record}\n## ${title}\n\nADR 0002 took its place.\n`);
    assert.deepEqual(decisions(dir).map((d) => [d.changed, d.changedBy, d.sections[0].title]), [[CHANGED_BELOW, ['0002'], title], [null, [], 'Decision']]);
  }
  // what only added to it is not called a change, unless a part of it did change
  adr(1, `${record}\n## Added since\n\nADR 0002 goes on.\n`);
  assert.deepEqual([decisions(dir)[0].changed, decisions(dir)[0].changedBy], [ADDED_BELOW, ['0002']]);
  adr(2, 'Amends ADR 0001.\n\n## Decision\n\nNone.\n');
  assert.throws(() => decisions(dir), /0001-x\.md: ADR 0002 says that it changes this record/, 'an addition is no change');
  adr(2, '## Decision\n\nNone.\n');
  adr(1, `${record}\n## Added since\n\nADR 0002 goes on.\n\n## Since\n\nNot so.\n`);
  assert.equal(decisions(dir)[0].changed, CHANGED_BELOW);
  for (const said of ['- Superseded for a phone by what\n  ADR 0002 says.', 'This is amended by ADR 0002.']) { adr(1, `${record}\n${said}\n`); assert.deepEqual(decisions(dir)[0].changedBy, ['0002'], said); }
  // a later record that says it changes an earlier one which is silent about it is refused, however it says so
  for (const said of ['Amends ADR 0001: more.', 'Amends: ADR 0003 (all of it), ADR 0001 (a part).', 'It corrects ADR 0003 and ADR 0001.']) {
    adr(1, record);
    adr(2, `${said}\n\n## Decision\n\nNone.\n`);
    adr(3, '## Decision\n\nIt is amended by ADR 0002.\n');
    assert.throws(() => decisions(dir), /0001-x\.md: ADR 0002 says that it changes this record, which does not say so/, said);
    adr(1, `${record}\n## Since\n\nADR 0002.\n`);
    assert.ok(decisions(dir)[1].changes.includes('0001'), said);
  }
  adr(1, record);
  adr(2, '## Decision\n\nNone.\n');
  adr(3, 'It replaces ADR 0009.\n\n## Decision\n\nNone.\n');
  assert.throws(() => decisions(dir), /0003-x\.md: names ADR 0009, which is no recorded decision/);
  adr(3, '## Decision\n\nNone.\n');
  say({ '0009': 'Nobody.' });
  assert.throws(() => decisions(dir), /0009 is no recorded decision/);
  say({});
  writeFileSync(join(dir, '.ai/repo/adrs/0001-x.md'), '# no front matter\n');
  assert.throws(() => decisions(dir), /0001-x\.md: no front matter/);
});

test('the figure of the parts is the code: each number counts uses, and each part shows its modules', () => {
  const { props } = partsFigure(ctx, 'guides/architecture/');
  assert.deepEqual(props.modes.map((m) => m.id), ['all', ...PARTS.map((p) => p.id)]);
  const part = (id) => props.nodes.find((n) => n.id === id);
  for (const e of props.edges) assert.ok(part(e.from) && part(e.to), `${e.id}: both ends are cards`);
  const uses = data.modules.flatMap((m) => m.uses.map((f) => [m.part, all.get(f).part]));
  const counted = props.edges.filter((e) => e.modes[0] === 'all').reduce((n, e) => n + Number(e.label), 0);
  assert.equal(counted, uses.filter(([a, b]) => a !== b).length);
  // inside a part no arrow is made up, and every use left out is said by a longer way that is drawn
  for (const p of PARTS) {
    const drawn = props.edges.filter((e) => e.modes.includes(p.id));
    const real = data.modules.filter((m) => m.part === p.id).flatMap((m) => m.uses.filter((f) => all.get(f).part === p.id).map((f) => [m.id, all.get(f).id]));
    assert.ok(drawn.length && drawn.every((e) => real.some(([a, b]) => a === e.from && b === e.to)), p.id);
    for (const [a, b] of real) {
      const seen = new Set([a]);
      for (const x of seen) for (const e of drawn) if (e.from === x) seen.add(e.to);
      assert.ok(seen.has(b), `${p.id}: ${a} leads to ${b}`);
    }
  }
  const e = (from, to) => ({ from, to });
  const [ab, bc, ac, ca] = [e('a', 'b'), e('b', 'c'), e('a', 'c'), e('c', 'a')];
  assert.deepEqual(spare([ab, ac, bc]), [ab, bc]);
  assert.deepEqual(spare([ab, bc, ca]), [ab, bc, ca], 'a ring stays whole');
});

test('the way of one sample: every number is a fact of the code, both ways are whole, and a wrong card or arrow is refused', () => {
  const { props } = pathFigure(ctx, 'guides/architecture/');
  const v = facts(ROOT);
  assert.doesNotMatch(JSON.stringify(props), /\{\{/);
  const edge = (id) => props.edges.find((e) => e.id === id);
  assert.equal(edge('radio>thread').label, `${v.default_rate_ms} MS/s`);
  assert.ok(edge('decimation>demodulator').says.includes(String(v.dsp_rate_ks)));
  for (const n of props.nodes) assert.match(n.href, /^\.\.\/\.\.\/(?:guides|stages|modules)\//, n.id);
  // from the antenna every way leads on to its end, and nothing in it is left hanging
  for (const [way, end] of [['ear', 'ear'], ['screen', 'screen']]) {
    const next = new Map(props.edges.filter((e) => e.modes.includes(way)).map((e) => [e.from, e.to]));
    let at = 'antenna';
    let steps = 0;
    for (; next.has(at); steps += 1) at = next.get(at);
    assert.deepEqual([at, steps], [end, next.size], way);
  }
  assert.equal(props.edges.filter((e) => e.modes.includes('both')).length, props.edges.length);
  const raw = readFileSync(join(ROOT, 'docs/guides/sample-path.json'), 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'wg-path-'));
  mkdirSync(join(dir, 'docs/guides'), { recursive: true });
  const bad = (from, to, re) => {
    writeFileSync(join(dir, 'docs/guides/sample-path.json'), raw.replace(from, to));
    assert.throws(() => pathFigure({ ...ctx, root: dir, values: v }, 'guides/architecture/'), re);
  };
  bad('"stage:fft"', '"stage:none"', /a card leads to stage:none, which is no entity/);
  bad('"from": "antenna"', '"from": "attic"', /an arrow from or to attic, which is no step/);
});

test('the index in the repository stands when a module only grows: two changes that are right alone are right together', () => {
  const { row } = KINDS.find((k) => k.kind === 'module');
  const m = all.get('scripts/landing.mjs');
  const grown = { ...m, lines: m.lines + 4, gives: [...m.gives, { name: 'another', kind: 'value', takes: '', says: '' }] };
  assert.deepEqual(row(grown), row(m), 'its size and its count of names are on its page, which every build writes anew');
  assert.notDeepEqual(row({ ...m, uses: [...m.uses, 'src/app.js'] }), row(m), 'what it uses is in the index');
});

test('a table stands row below row on a phone when it has more than two columns and is no long list', () => {
  const rows = (n) => Array.from({ length: n }, () => []);
  assert.deepEqual([stacksOnPhone(['a', 'b'], rows(3)), stacksOnPhone(['a', 'b', 'c'], rows(24)), stacksOnPhone(['a', 'b', 'c'], rows(25))], [false, true, false]);
  const table = (n) => blocks(['| A | `b*c` | "D" |', '|---|---|---|', ...Array.from({ length: n }, () => '| 1 | 2 | 3 |')], () => '', 'x', 'x', {});
  assert.match(table(24), /class="[^"]* stacks"[\s\S]*data-label="A"[\s\S]*data-label="b\*c"[\s\S]*data-label="&quot;D&quot;"/);
  assert.doesNotMatch(table(25), /stacks|data-label/);
});

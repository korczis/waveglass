// The entity pages (rule project.every-entity-has-a-page): the routes yield exactly one page per
// entity of each source, the build wrote exactly those pages, and every internal link and anchor
// of every page of dist/ resolves; the link function, the clash checks, the link check itself, the
// static API's OpenAPI document, the README regions and server/entities.json are proven here; and
// the guides: their facts, tables and links derived, and every malformed one refused.
// Run after scripts/build.mjs.
//
//   NODE_V8_COVERAGE=<dir> node test/entities.test.mjs   exit 0 every case held, 1 not
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPONENTS, pageTitle, TITLE_MAX, prepare } from '../scripts/components.mjs';
import { blocks, guideSpecs, inline, jobWays } from '../scripts/guide-render.mjs';
import { decisions } from '../scripts/modules.mjs';
import { records } from '../scripts/release.mjs';
import { audiences, facts, fill, headline, jobSteps, loadGuides, parseGuide, readmeTable, resolveTarget, topology } from '../scripts/guides.mjs';
import { card, format, pngSize, wrap } from '../scripts/og.mjs';
import { MORE, READ, brokenLinks, openapi } from '../scripts/pages.mjs';
import { comment, examplePaths, loadExamples, runs, testsOf } from '../scripts/examples.mjs';
import { about, decoder, header, loadHeld, ofFeature, theorems, theoremsOf } from '../scripts/held.mjs';
import { ENTITIES, KINDS, description, entitiesJson, esc, href, inLanguage, link, load, markdownGuides, markdownIndex, routes, serialise } from '../scripts/routes.mjs';
import { footModel, langSwitch, navModel, ogName, radioSwitch, shellModel } from '../scripts/shell.mjs';
import { LANGS, prefix } from '../scripts/i18n.mjs';
import { renderSite, zola } from '../scripts/zola.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
let failures = 0;
const cases = [];
const check = (name, fn) => cases.push([name, fn]);
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const data = load(ROOT);
const r = routes(ROOT, data);

/** Every file a reader can copy, read from the disk: what no page would show is found by comparing with these. */
const EXAMPLES = ['examples', 'docs/examples']; // apart from the reading of it: this suite proves the pages, not the examples
const exampleFiles = () => EXAMPLES.flatMap((d) => readdirSync(join(ROOT, d), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(ROOT.length + 1))).filter((f) => f !== 'examples/cs.json');

check('one page per entity of each source', () => {
  // each source read on its own, not through the routes module
  const openapiDoc = json('server/openapi.json');
  const want = {
    guides: readdirSync(join(ROOT, 'docs/guides')).filter((n) => n.endsWith('.md')).length,
    papers: readdirSync(join(ROOT, 'docs/papers')).filter((n) => n.endsWith('.md')).length,
    stations: json('sim/stations.json').stations.length,
    bands: readdirSync(join(ROOT, 'bands')).filter((n) => n.endsWith('.rhai')).length,
    protocols: readdirSync(join(ROOT, 'protocols')).filter((n) => n.endsWith('.rhai')).length,
    ...Object.fromEntries(['modulations', 'signals', 'laws', 'sources'].map((k) => [k, readdirSync(join(ROOT, 'knowledge', k), { recursive: true })
      .filter((n) => n.endsWith('.rhai') && n !== 'index.rhai').length])),
    modes: readdirSync(join(ROOT, 'profiles/receive'), { recursive: true }).filter((f) => String(f).endsWith('manifest.rhai')).length
      + json('native/profile/live.json').filter((b) => b.table).length, // a receiver of symbols has no package
    stages: json('server/dsp-chain.json').stages.length,
    drivers: readdirSync(join(ROOT, 'drivers')).filter((n) => n.endsWith('.json')).length,
    features: readdirSync(join(ROOT, '.ai/repo/features')).filter((n) => n !== 'README.md' && n.endsWith('.md'))
      .filter((n) => /^status: stable$/m.test(readFileSync(join(ROOT, '.ai/repo/features', n), 'utf8'))).length,
    examples: new Set(exampleFiles().map((f) => (/^examples\/protocols\//.test(f) ? dirname(f) : f))).size,
    tools: json('server/mcp.json').tools.length,
    operations: Object.values(openapiDoc.paths).reduce((a, ops) => a + Object.keys(ops).length, 0),
    modules: r.kinds.find((k) => k.kind === 'module').count, // test/modules.test.mjs counts the files
    decisions: readdirSync(join(ROOT, '.ai/repo/adrs')).filter((n) => /^\d{4}-/.test(n)).length,
  };
  assert.deepEqual(Object.fromEntries(r.kinds.map((k) => [k.plural, k.count])), want);
  assert.equal(r.entities.length, Object.values(want).reduce((a, b) => a + b, 0));
  assert.equal(new Set(r.entities.map((e) => e.path)).size, r.entities.length, 'one path each');
  for (const k of r.kinds) {
    k.entities.forEach((e, i) => {
      assert.equal(e.prev, i ? k.entities[i - 1].key : null, `${e.key}: previous`);
      assert.equal(e.next, i < k.count - 1 ? k.entities[i + 1].key : null, `${e.key}: next`);
      const up = []; // a record of the knowledge base stands under its families, as its folder does
      for (let x = e; x.data.parent && x.data.depth > 1; up.unshift(x.path)) x = r.byKey.get(`${k.kind}:${x.data.parent}`);
      assert.deepEqual(e.breadcrumbs.map((b) => b.path), ['', k.path, ...up, e.path]);
      assert.deepEqual(e.search, { t: e.title, k: e.kind, s: e.summary, p: e.path });
    });
  }
});

check('every file of an example stands whole on a page that says how to use it and what tests it, and what it touches leads back', () => {
  const all = r.kinds.find((k) => k.kind === 'example').entities;
  const shown = new Set(all.flatMap((e) => e.data.files.map((f) => f.file)));
  assert.deepEqual([...exampleFiles(), 'examples/cs.json'].filter((f) => !shown.has(f)), []);
  for (const e of all) {
    assert.ok(e.data.run.length && e.data.tests.length, e.key);
    for (const t of e.data.tests) {
      const line = readFileSync(join(ROOT, t.file), 'utf8').split('\n')[t.line - 1];
      const said = t.file.endsWith('.yml') ? `node ${e.data.path}` : t.name.split(/['…]/)[0]; // the line the test begins on, its name up to what is escaped or filled in
      assert.ok(line.includes(said), `${e.key}: ${t.file}:${t.line} is not ${t.name}`);
    }
    const touched = Object.entries(e.relations).filter(([k]) => k !== 'guide').flatMap(([k, ids]) => ids.map((id) => `${k}:${id}`));
    assert.ok(touched.length, `${e.key} touches nothing`);
    for (const key of touched) assert.ok(r.byKey.get(key).relations.example.includes(e.id), `${key} does not name ${e.key}`);
  }
  const by = (id) => r.byKey.get(`example:${id}`).relations;
  assert.deepEqual([by('jobs-decode-433-mhz').protocol, by('jobs-decode-433-mhz').band], [['ev1527', 'nexus-th'], ['433-mhz-ism']]);
  assert.deepEqual([by('drivers-attic-fm').driver, by('interference').tool, by('module').operation], [['rtlsdr'], ['watch'], ['get-api-module']]);
  assert.deepEqual(by('jobs-scan-fm').band, ['fm-broadcast'], 'a band that begins where the scan ends is not scanned');
  assert.deepEqual(by('jobs-listen-fm').guide, ['jobs']);
  assert.match(readFileSync(join(DIST, 'bands/433-mhz-ism/index.html'), 'utf8'), /href="\.\.\/\.\.\/examples\/jobs-decode-433-mhz\/"/);
});

check('an example that does not say what it is, how it runs, or what tests it, and a folder nobody explains, are refused by name', () => {
  assert.deepEqual(comment('// One line\n// and on.\n//\n// Another.\n//   node  it.mjs   # says a line\n//   node it.mjs 2\ncode'),
    { about: ['One line and on.', 'Another.'], commands: [{ does: 'Says a line:', command: 'node  it.mjs' }, { does: 'From the root of the repository:', command: 'node it.mjs 2' }] });
  assert.deepEqual(comment('// All of it').about, ['All of it']);
  const root = mkdtempSync(join(tmpdir(), 'waveglass-examples-'));
  const put = (f, text) => { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); };
  try {
    put('server/jobs.json', readFileSync(join(ROOT, 'server/jobs.json'), 'utf8'));
    put('.github/workflows/ci.yml', '      - name: One\n        run: node examples/a.mjs 1\n      - name: Two\n        run: node examples/ab.mjs\n');
    put('test/x.test.mjs', "const A = 'examples/a.mjs';\n// examples/c.mjs\ncheck('it\\'s run', () => {\n  const y = 1;\n\n  run('examples/a.mjs');\n  run('examples/a.mjs');\n});\nrun('examples/top.mjs');\n");
    put('examples/a.mjs', '// It runs.\n//\n//   node examples/a.mjs\n');
    assert.deepEqual(loadExamples(root).map((x) => [x.id, x.sort, x.tests]), [['a', 'A program', [{ file: 'test/x.test.mjs', line: 3, name: "it's run" }, { file: '.github/workflows/ci.yml', line: 2, name: 'One' }]]]);
    assert.deepEqual(runs(root)('examples/top.mjs'), [], 'a line in no test of a file that has some');
    put('test/whole.test.mjs', "read('examples/top.mjs');\n");
    assert.deepEqual(runs(root)('examples/top.mjs'), [{ file: 'test/whole.test.mjs', line: 1, name: '' }], 'a file without a named test is one itself');
    put('test/whole.test.mjs', "1; // examples/top.mjs\n/* examples/top.mjs\n * examples/top.mjs */\n");
    assert.deepEqual(runs(root)('examples/top.mjs'), [], 'a mention in a comment is none');
    rmSync(join(root, 'test/whole.test.mjs'));
    put('.github/workflows/ci.yml', '      - name: One\n        run: |\n          node test/x.test.mjs\n          node examples/a.mjs\n      - name: Off\n        if: false\n        run: node examples/off.mjs\n      - name: Said\n        # node examples/said.mjs\n        run: true\n      - run: node examples/bare.mjs\n');
    assert.deepEqual(['a', 'off', 'said', 'bare'].map((x) => runs(root)(`examples/${x}.mjs`).filter((y) => y.file.endsWith('ci.yml'))),
      [[{ file: '.github/workflows/ci.yml', line: 4, name: 'node examples/a.mjs' }], [], [], [{ file: '.github/workflows/ci.yml', line: 11, name: 'node examples/bare.mjs' }]], 'a step of several things, one that never runs, a comment, one without a name');
    const named = (text, at, path = 'examples/a.mjs') => testsOf(text.split('\n'), at, path).map((x) => x.name);
    assert.deepEqual(named("const A = read('examples/a.mjs');\ncheck('uses it', () => A);\ncheck('two', () => {\n  use(A);\n  use(A);\n});\n// A\ncheck('three', () => 1); // A", 0), ['uses it', 'two'], 'a value is of every test that uses it, and of none that only speaks of it');
    assert.deepEqual(named("const E = { a: 'examples/a.mjs', b: 'examples/b.mjs' };\nstep('one', () => {\n  use(E.b);\n});\nstep(`two ${1} px`, () => {\n  use(E.a);\n});", 0), ['two … px'], 'the key that holds it');
    assert.deepEqual(named("const run = () => 'examples/a.mjs';\nconst [x, y] = [run()];\ncheck('last', () => {\n  use(y);\n});", 0), ['last'], 'through another value');
    assert.deepEqual(named('fn helper() {\n    read("examples/a.mjs");\n}\n#[test]\nfn it_is_read() {\n    helper();\n}\n#[test]\n#[ignore]\nfn not_run() {\n    helper();\n}', 1), ['it_is_read'], 'a helper of Rust is no test, and an ignored one neither');
    assert.deepEqual(named("check('before', () => 1);\nopen('examples/a.mjs');", 1), [], 'a test above is not the test it stands in');
    for (const skipped of ["test.skip('no', () => {", "test('no', { skip: true }, () => {", "test('no', { skip: 'not here' }, () => {", "check.todo('no', () => {"]) assert.deepEqual(named(`${skipped}\n  read('examples/a.mjs');\n});`, 1), [], skipped);
    assert.deepEqual(named("test('where it can', { skip }, () => {\n  read('examples/a.mjs');\n});", 1), ['where it can']);
    assert.deepEqual([...examplePaths(join(root, 'none')).keys()], []);
    const refused = (f, text, why) => { put(f, text); assert.throws(() => loadExamples(root), why); rmSync(join(root, f)); };
    refused('examples/b.mjs', 'code\n', /examples\/b\.mjs: it does not begin with a comment/);
    refused('examples/b.mjs', '// It runs.\ncode\n', /examples\/b\.mjs: its first comment has no line that starts it/);
    refused('examples/c.mjs', '// It runs.\n//   node examples/c.mjs\n', /examples\/c\.mjs: no test names it/);
    refused('examples/a.mjs', '// It runs.\n//   node examples/other.mjs\n', /examples\/a\.mjs: its first comment starts examples\/other\.mjs, and not itself/);
    refused('examples/a.mjs', '// It runs.\n//   ls examples\n', /examples\/a\.mjs: no command of its first comment starts it/);
    refused('examples/new/c.mjs', '// It runs.\n', /examples\/new\/c\.mjs: scripts\/examples\.mjs does not say how what stands in new\/ is used/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

check('how an example is used says what the servers and the page ask of it', () => {
  const x = (id) => r.byKey.get(`example:${id}`).data;
  const said = (id) => x(id).run.map((s) => `${s.does} ${s.command}`).join('\n');
  for (const e of data.examples.filter((q) => q.path.startsWith('docs/examples/profiles/'))) {
    const rules = /rules: #\{/.test(readFileSync(join(ROOT, e.path), 'utf8'));
    assert.deepEqual([/accept_rules: true/.test(said(e.id)), /Add it with these expressions/.test(said(e.id))], [rules, rules], e.path);
  }
  assert.ok(data.examples.some((e) => /accept_rules: true/.test(said(e.id))));
  assert.match(readFileSync(join(ROOT, 'src/profile-editor.js'), 'utf8'), /say\('Add it with these expressions'\)/);
  // a band that would take the place of a shipped one says so, and what goes with it; one that is new does not
  const gone = (id) => x(id).run.filter((s) => /takes the place of the shipped band/.test(s.does)).map((s) => s.names);
  assert.deepEqual([gone('bands-433-mhz-ism'), gone('bands-cb-radio')], [[['about', 'hear', 'panels: devices']], [['about', 'step', 'rate', 'plan', 'parts', 'start']]]);
  assert.doesNotMatch(said('bands-site-868'), /takes the place/);
  for (const e of data.examples.filter((q) => /^examples\/(?:bands|panels|cards)\//.test(q.path))) assert.match(said(e.id), /scripts\/bands\.mjs[\s\S]*i18n\/cs\.json[\s\S]*routes\.mjs && node scripts\/build\.mjs/, e.path);
  // the program is built before it is started, and a key is made before it is given
  for (const e of data.examples) {
    const commands = x(e.id).run.map((s) => s.command);
    const first = commands.findIndex((c) => /(?:^|\s)server\/native\/waveglass /.test(c));
    if (first >= 0) assert.ok(commands.slice(0, first).includes('scripts/native.sh'), e.path);
    if (commands.some((c) => c.includes('WAVEGLASS_ADMIN_KEY'))) assert.ok(commands.includes('server/native/waveglass admin-key'), e.path);
  }
  assert.deepEqual(x('jobs-decode-433-mhz').values[0], { at: 'kind', name: 'Kind of job', value: 'Decode devices', word: true });
  assert.deepEqual(x('panels-loudest').tests.filter((t) => t.file === 'test/examples.cjs').length, 3, 'refused and taken, seen in the page, run whole');
  assert.deepEqual(x('share').tests.map((t) => t.name), [`node ${x('share').path}`], 'its step of CI starts nine other things');
});

check('what tests and proves a stage, a protocol and a feature is what the registry says of its own modules, and nothing where none is stated', () => {
  const registry = json('proofs/registry.json');
  const held = loadHeld(ROOT);
  assert.deepEqual([...held.keys()], Object.keys(registry));
  assert.deepEqual(theorems('theorem a_b (x) :\n@[simp] theorem c\'d : e\nprivate theorem f {n}\n  theorem inner\nlemma g'), [{ name: 'a_b', line: 1 }, { name: "c'd", line: 2 }, { name: 'f', line: 3 }]);
  let shown = 0;
  for (const e of r.entities.filter((x) => x.data.proven)) {
    shown += 1;
    assert.equal(new Set(e.data.proven.map((h) => h.module)).size, e.data.proven.length, `${e.key}: a module twice`);
    for (const h of e.data.proven) {
      const { test, bench, proof } = registry[h.module];
      assert.deepEqual([h.test, h.bench, h.proof || { none: h.none }], [test, bench, proof], `${e.key}: ${h.module}`);
      assert.ok(h.testAbout.length > 10 && (!h.proof || h.proofAbout.length > 20), `${h.module}: its test or its proof does not say what it is about`);
      assert.doesNotMatch(h.module, /^src\/labs\//, `${e.key}: a lab is a model beside the code`);
    }
    assert.deepEqual(new Set((e.data.proofs || []).map((p) => p.file)), new Set(e.data.proven.flatMap((h) => h.proof || [])), e.key);
  }
  for (const { data: { proofs = [], labProofs = [] } } of r.entities.filter((x) => x.kind !== 'module')) for (const p of [...proofs, ...labProofs]) {
    const lines = readFileSync(join(ROOT, p.file), 'utf8').split('\n');
    assert.ok(p.theorems.length && p.says.length, p.file);
    for (const x of p.theorems) assert.ok(lines[x.line - 1].includes(`theorem ${x.name}`), `${p.file}:${x.line}`);
  }
  assert.ok(shown > 70, `${shown} pages`);
  const modules = (key) => r.byKey.get(key).data.proven.map((h) => h.module);
  const of = (key) => r.byKey.get(key).data;
  assert.deepEqual([of('stage:nco').proven, of('stage:nco').labs.map((h) => h.module)], [undefined, ['src/labs/mixer.js', 'src/labs/drift.js']], 'the article links the receiver, whose theorem is about a width');
  assert.deepEqual([modules('stage:channel-filter'), of('stage:decimation').proven, of('protocol:mode-s').proven], [['native/receiver.rs'], undefined, undefined]);
  assert.equal(of('stage:decimation').labProofs[0].file, 'proofs/Waveglass/Alias.lean', 'about the labs, and said there');
  assert.equal(of('stage:rds').proven, undefined, 'native/rds_code.rs is the simulated transmitter');
  assert.deepEqual([modules('feature:public-demo'), modules('feature:constellation')], [['src/demo.js'], ['native/symbols.rs', 'src/panels/constellation.js']]);
  assert.ok(modules('feature:flipper-zero').every((m) => m.startsWith('src/flipper/')));
  // of the checks and codings only those the record uses
  const names = (key, file) => of(key).proofs.find((p) => p.file.endsWith(file)).theorems.map((x) => x.name);
  const bresser = names('protocol:bresser-3ch', 'Checks.lean');
  assert.ok(bresser.includes('sum_changed') && bresser.includes('asked_differs') && !bresser.some((n) => /crc|lfsr|parity|xor/.test(n)), bresser.join());
  assert.ok(modules('protocol:oregon-thgr810').includes('native/rhai/protocol/coding/manchester.rs'));
  // the files named here exist and are registered: another name of theirs is found
  const doc = readFileSync(join(ROOT, 'native/rhai/protocol/coding/mod.rs'), 'utf8');
  for (const { data: p } of r.kinds.find((k) => k.kind === 'protocol').entities) for (const m of decoder(p)) assert.ok(held.has(m), `${p.id}: ${m} is in no registry`);
  for (const c of ['pairs', 'complement', 'manchester', 'nrz', 'cells']) assert.match(doc, new RegExp(`mod ${c}\\b`), c);
  assert.deepEqual(decoder({ line: { complement: true, open: [1] }, checks: [{ kind: 'sum' }, { kind: 'sum' }] }).map((m) => m.slice('native/rhai/protocol/'.length)),
    ['coding/complement.rs', 'coding/pairs.rs', 'burst.rs', 'field.rs', 'states.rs', 'check/sum.rs']);
  const lean = '/-! ## Units -/\n/-- Of all. -/\ntheorem every : 1\ntheorem lemma_ : 2\n/-! ## One -/\ndef oneOf := 1\ntheorem plain : lemma_\n/-! ## Last -/\n/-- `two.rs::of` -/\ndef total := 2\ntheorem by_hand : oneOf\ntheorem two_is : total\n';
  const its = (m) => theoremsOf(lean, ['x/mod.rs', 'x/one.rs', 'x/two.rs'], [m]).map((x) => x.name);
  assert.deepEqual([its('x/one.rs'), its('x/two.rs')], [['every', 'lemma_', 'plain', 'by_hand'], ['every', 'two_is']]);
  assert.deepEqual([about('// One: `a.js` here,\n// and on. More.\ncode'), about('//! Rust\nx'), about('import X\n/-!\n# Title\n\nWhat it is. And more.\n\n- one\n- two **bold** -/'), about('x')], ['One: `a.js` here, and on.', 'Rust', 'What it is.', '']);
  assert.deepEqual(header('/-! # T\n\nA\nb.\n\n- one\n- two **bold** -/'), ['A b.', 'one', 'two bold']);
  const f = { path: 'f.md', body: 'in b.rs', sections: { Evidence: [['test', 't.rs'], ['module', 'a.rs']] } };
  const two = new Map(['a.rs', 'b.rs'].map((module) => [module, { module, test: 't.rs' }]));
  assert.deepEqual(ofFeature(two, f).map((h) => h.module), ['a.rs'], 'not the one its text or its test speaks of');
  assert.deepEqual(ofFeature(two, { path: 'f.md', sections: {} }), []);
  two.delete('a.rs');
  assert.throws(() => ofFeature(two, f), /f\.md: a\.rs is not in proofs\/registry\.json/);
});

check('where a page sends a reader for more, that section is there', () => {
  const headings = (file) => [...readFileSync(join(ROOT, file), 'utf8').matchAll(/^#+ (.*)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\w -]/g, '').replace(/ /g, '-'));
  for (const where of Object.keys(READ)) { const [file, at] = where.split('#'); assert.ok(at === undefined ? existsSync(join(ROOT, file)) : headings(file).includes(at), where); }
  const used = new Set([...Object.values(MORE).flat(), ...r.kinds.find((k) => k.kind === 'example').entities.map((e) => e.data.more)]);
  assert.deepEqual(Object.keys(READ).filter((k) => !used.has(k)), []);
  for (const f of used) assert.ok(READ[f], f);
  for (const [path, file] of [['tools/tune', 'docs/reference.md#tools-for-agents'], ['protocols', 'protocols/README.md'], ['protocols/ev1527', 'protocols/README.md']]) {
    assert.ok(readFileSync(join(DIST, path, 'index.html'), 'utf8').includes(`/${file}"`), `${path} does not lead to ${file}`);
  }
});

check('a mode runs the stages of its receiver, and one that gives points the one of the points, and one that only looks runs the spectrum\'s alone', () => {
  const stages = json('server/dsp-chain.json').stages;
  const spectrum = stages.filter((s) => s.part === 'spectrum').map((s) => s.id);
  const receivers = [];
  for (const e of r.kinds.find((k) => k.kind === 'mode').entities) {
    const heard = Object.values(e.data.compose).some((n) => n.block === 'waveglass.block.sink.audio'); // what is heard has a receiver
    const own = stages.filter((s) => s.part === 'receiver' && s.modes.includes(e.data.path)).map((s) => s.id);
    assert.deepEqual(e.relations.stage, [...spectrum, ...own], e.key);
    const points = !heard && Object.values(e.data.compose).some((n) => n.block.startsWith('waveglass.block.algoglyph.')); // one compiled receiver, whole
    if (points) assert.deepEqual(own, ['symbols'], e.key); else assert.equal(own.length > 0, heard, `${e.key}: stages of a receiver`);
    if (heard) receivers.push(e.id);
    if (heard) for (const id of ['nco', 'decimation', 'channel-filter', 'resampler']) assert.ok(own.includes(id), `${e.key}: ${id}`);
  }
  assert.ok(['wfm', 'nfm', 'am'].every((id) => receivers.includes(id)));
  assert.deepEqual(r.byKey.get('stage:nco').relations.mode, receivers);
  assert.ok(r.byKey.get('stage:fft').relations.mode.includes('analysis-spectrum'));
});

check('a protocol says on its page whether it was ever tried on a real device', () => {
  const { protocols } = json('protocols/captures.json');
  for (const { data: p } of r.kinds.find((k) => k.kind === 'protocol').entities) {
    const page = readFileSync(join(DIST, 'protocols', p.id, 'index.html'), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const m = protocols[p.id];
    assert.match(page, /Heard live by a radio of ours never yet/, p.id);
    if (m && m.wrong) assert.ok(page.includes(`Read, but not as published ${m.wrong}`), p.id);
    if (m) assert.ok(page.includes(`Read right ${m.right} of ${m.recordings}`), p.id); else assert.match(page, /Recordings of a real one none was at hand/, p.id);
  }
});

check('a tab title names the page, its kind and the product, each once', () => {
  assert.equal(pageTitle('Stations', 'waveglass', 'waveglass'), 'Stations · waveglass');
  assert.equal(pageTitle('Sim FM 3, 99.1 MHz', 'Stations', 'waveglass'), 'Sim FM 3, 99.1 MHz · Stations · waveglass');
  assert.equal(pageTitle('', undefined, 'waveglass'), 'waveglass');
  // too long for a search result: first the kind goes, then the end of the name, at a word
  const name = 'Meteor LRPT (low rate picture transmission) of the weather';
  assert.equal(pageTitle(name.slice(0, 50), 'Signals', 'waveglass'), `${name.slice(0, 50)} · waveglass`);
  assert.equal(pageTitle(`${name} satellites`, 'Signals', 'waveglass'), 'Meteor LRPT (low rate picture transmission) of the… · waveglass');
});

check('the build wrote exactly one page and one API file per entity, and the sitemap lists them', () => {
  assert.ok(existsSync(join(DIST, 'index.html')), 'dist/ is built (node scripts/build.mjs)');
  for (const k of r.kinds) {
    const dirs = readdirSync(join(DIST, k.plural), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    assert.deepEqual(dirs, k.entities.map((e) => e.id).sort(), `${k.plural}: the pages built`);
    assert.ok(existsSync(join(DIST, k.path, 'index.html')), `${k.plural}: the catalogue`);
    const files = readdirSync(join(DIST, 'api', k.plural)).sort();
    assert.deepEqual(files, k.entities.map((e) => `${e.id}.json`).sort(), `${k.plural}: the API files`);
    assert.equal(JSON.parse(readFileSync(join(DIST, `api/${k.plural}.json`), 'utf8')).items.length, k.count);
  }
  // every tab title names each part once: production read "Stations · waveglass · waveglass"
  for (const path of r.kinds.flatMap((k) => [k.path, ...k.entities.map((e) => e.path)])) {
    const t = readFileSync(join(DIST, path, 'index.html'), 'utf8').match(/<title>([^<]*)<\/title>/)[1].split(' · ');
    assert.equal(new Set(t).size, t.length, `${path}: the title repeats a part: ${t.join(' · ')}`);
    assert.equal(t[t.length - 1], 'waveglass', `${path}: the title ends with the product`);
    assert.ok(t.join(' · ').replace(/&\w+;/g, '&').length <= TITLE_MAX, `${path}: ${t.join(' · ')}`);
  }
  const locs = [...readFileSync(join(DIST, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const own = ['', 'app/', 'api/', ...r.kinds.flatMap((k) => [k.path, ...k.entities.map((e) => e.path)])];
  assert.deepEqual(locs.sort(), [...LANGS.flatMap((l) => own.map((p) => prefix(l.id) + p))].map((p) => r.site + p).sort());
  assert.match(readFileSync(join(DIST, 'robots.txt'), 'utf8'), new RegExp(`Sitemap: ${r.site}sitemap.xml`));
  for (const l of LANGS) {
    const search = JSON.parse(readFileSync(join(DIST, prefix(l.id), 'search.json'), 'utf8'));
    assert.equal(search.length, r.entities.length + r.kinds.length);
    for (const x of search) assert.ok(existsSync(join(DIST, x.p, 'index.html')), `${l.id}: the search leads to ${x.p}`);
  }
  const llms = readFileSync(join(DIST, 'llms.txt'), 'utf8');
  for (const e of r.entities) assert.ok(llms.includes(`(${r.site}${e.path})`), `llms.txt: ${e.key}`);
  // the radio's own API document is still served where it was
  // the site's copy also gives each operation its address in the page of the API: the id its own page has
  const named = JSON.parse(readFileSync(join(DIST, 'openapi.json'), 'utf8'));
  const ids = [];
  for (const o of Object.values(named.paths).flatMap((p) => Object.values(p)).filter((x) => x.responses)) { ids.push(o.operationId); delete o.operationId; delete o.tags; }
  const plain = json('server/openapi.json');
  for (const o of Object.values(plain.paths).flatMap((p) => Object.values(p))) delete o.tags;
  assert.deepEqual(named, plain);
  assert.deepEqual(ids.sort(), r.kinds.find((k) => k.kind === 'operation').entities.map((e) => e.id).sort());
  for (const l of LANGS) assert.deepEqual(JSON.parse(readFileSync(join(DIST, prefix(l.id), 'app/openapi.json'), 'utf8')), json('server/openapi.json'));
});

check('every internal link and anchor of every page of dist/ resolves', () => {
  const { broken, pages, checked } = brokenLinks(DIST, new URL(r.site).pathname);
  assert.deepEqual(broken, []);
  assert.equal(pages, LANGS.length * (r.entities.length + r.kinds.length + 3) + 1, 'the landing, the radio, the API, the catalogues and the pages in each language, and the 404 page');
  assert.ok(checked > r.entities.length * 10, `${checked} links checked`);
});

check('the link check refuses a missing page and a missing anchor', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-links-'));
  mkdirSync(join(dir, 'a'));
  writeFileSync(join(dir, 'a/index.html'), '<p id="here">a</p>');
  writeFileSync(join(dir, 'x.svg'), '<svg/>');
  writeFileSync(join(dir, 'index.html'), '<a href="a/">ok</a><a href="a/#here">ok</a><a href="a">ok</a><a href="#top">self</a>'
    + '<a href="">self</a><a href="https://example.test/">out</a><img src="x.svg"><span id="top"></span>'
    + '<a href="a/#gone">bad anchor</a><a href="b/">no page</a><a href="../outside.html">outside</a>'
    + '<a href="/site/a/#here">rooted</a><a href="/site/c/">rooted, no page</a><a href="/elsewhere/">another site</a>'
    + '<script>var s = \'<a href="nowhere/">\';</script>');
  // the page of the API opens an operation by its address: of the first document, or of the one that is asked for
  mkdirSync(join(dir, 'api'));
  const doc = (id) => JSON.stringify({ paths: { '/x': { parameters: [], get: { operationId: id, tags: ['t'] } } } });
  writeFileSync(join(dir, 'api/one.json'), doc('get-one'));
  writeFileSync(join(dir, 'two.json'), doc('get-two'));
  writeFileSync(join(dir, 'api/index.html'), '<button data-explore="one" data-document="one.json">1</button><button data-explore="two" data-document="../two.json">2</button>'
    + '<a href="#/t/get-one">ok</a><a href="?api=two#/t/get-two">ok</a><a href="#/t/get-two">of the other</a><a href="?api=three#/t/get-one">no such document</a><a href="../a/#/t/get-one">no page of an API</a>');
  const api = brokenLinks(dir, '/site/').broken.filter(([page]) => page === 'api/index.html').map(([, h]) => h);
  assert.deepEqual(api, ['#/t/get-two', '?api=three#/t/get-one', '../a/#/t/get-one']);
  rmSync(join(dir, 'api'), { recursive: true });
  const { broken, pages } = brokenLinks(dir, '/site/');
  assert.equal(pages, 2);
  assert.deepEqual(broken, [['index.html', 'a/#gone'], ['index.html', 'b/'], ['index.html', '../outside.html'],
    ['index.html', '/site/c/'], ['index.html', '/elsewhere/']]);
  assert.deepEqual(brokenLinks(dir).broken.filter(([, h]) => h.startsWith('/')).length, 3, 'without a base no rooted link resolves');
});

check('a panel and a card are in the radio by being in their folder, each once, after its kit', () => {
  const page = readFileSync(join(DIST, 'app/index.html'), 'utf8');
  for (const dir of ['panels', 'cards']) {
    const files = readdirSync(join(ROOT, 'src', dir)).filter((f) => f.endsWith('.js'));
    assert.ok(files.length > 2, dir);
    for (const f of files) {
      const says = readFileSync(join(ROOT, 'src', dir, f), 'utf8').split('\n')[0];
      assert.equal(page.split(says).length, 2, `src/${dir}/${f} is in dist/app/index.html once`);
      if (f !== 'kit.js') assert.ok(page.indexOf(says) > page.indexOf(readFileSync(join(ROOT, 'src/panels/kit.js'), 'utf8').split('\n')[0]), `${f} stands after the kit`);
    }
  }
});

check('every page has a description of 50 to 170 characters, its own card, and a head that names it', () => {
  assert.equal(description('Short.', 'What it is, said once more to reach the length a search engine shows.'),
    'Short. What it is, said once more to reach the length a search engine shows.');
  assert.equal(description('Current `tuning`', 'An operation of the HTTP API, with its own page on the site.'),
    'Current tuning. An operation of the HTTP API, with its own page on the site.');
  const long = description('word '.repeat(60), 'unused');
  assert.ok(long.length <= 170 && long.endsWith('word…'), long);
  const own = ['', 'app/', 'api/', ...r.kinds.flatMap((k) => [k.path, ...k.entities.map((e) => e.path)])];
  const pages = ['404.html', ...LANGS.flatMap((l) => own.map((p) => prefix(l.id) + p))];
  for (const e of [...r.entities, ...r.kinds]) assert.ok(e.description.length >= 50 && e.description.length <= 170, `${e.key}: ${e.description}`);
  const ext = existsSync(join(DIST, 'og/index.png')) ? 'png' : 'svg';
  // CI renders PNG (librsvg); a build without rsvg-convert writes SVG, never on Pages
  if (process.env.CI) assert.equal(ext, 'png', 'CI builds the PNG cards');
  for (const path of pages) {
    const file = join(DIST, `og/${ogName(path)}.${ext}`);
    assert.ok(existsSync(file), `${path}: its card ${file}`);
    if (ext === 'png') assert.deepEqual(pngSize(readFileSync(file)), { width: 1200, height: 630 }, `${path}: a 1200x630 PNG`);
    const html = readFileSync(join(DIST, path.endsWith('.html') ? path : `${path}index.html`), 'utf8');
    assert.match(html, new RegExp(`<meta property="og:image" content="${r.site}og/${ogName(path)}\\.${ext}">`), `${path}: og:image`);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/, `${path}: twitter:card`);
    const d = /<meta name="description" content="([^"]+)">/.exec(html)[1].replace(/&[a-z]+;|&#\d+;/g, 'x');
    assert.ok(d.length >= 50 && d.length <= 170, `${path}: description of ${d.length}`);
    const ld = JSON.parse(/<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)[1]);
    assert.equal(ld['@context'], 'https://schema.org', `${path}: JSON-LD`);
    if (path && path !== '404.html') assert.ok(ld['@graph'].some((x) => x['@type'] === 'BreadcrumbList'), `${path}: breadcrumbs`);
    if (path === '404.html') assert.match(html, /<meta name="robots" content="noindex">/);
    else assert.match(html, new RegExp(`<link rel="canonical" href="${r.site}${path}">`), `${path}: canonical`);
  }
  // a table long enough to search has its filter; a short one has none, not a hidden one
  const tables = pages.filter((p) => !p.endsWith('.html')).flatMap((p) => readFileSync(join(DIST, p, 'index.html'), 'utf8').split('data-component="table"').slice(1)
    .map((x) => ({ p, rows: x.slice(0, x.indexOf('</table>')).split('<tr').length - 2, filter: x.slice(0, x.indexOf('</section>')).includes('data-table-search=') })));
  assert.ok(tables.some((x) => x.filter) && tables.some((x) => !x.filter), 'tables of both kinds');
  assert.deepEqual(tables.filter((x) => x.filter !== (x.rows >= 8)), []);
  // the 404 page leads home from any depth: every link of it is absolute or under the site's path
  const notFound = readFileSync(join(DIST, '404.html'), 'utf8');
  const rel = [...notFound.matchAll(/\s(?:href|src)="([^"#][^"]*)"/g)].map((m) => m[1]).filter((h) => !/^(?:[a-z]+:|\/)/.test(h));
  assert.deepEqual(rel, [], 'no relative link on the 404 page');
  assert.match(notFound, new RegExp(`href="${new URL(r.site).pathname}"`), 'it links home');
  // the radio asks api/status; the static site answers with no JSON, so the page simulates, without a 404
  for (const l of LANGS) assert.ok(!/^\s*[{[]/.test(readFileSync(join(DIST, prefix(l.id), 'app/api/status'), 'utf8')), `${l.id}: app/api/status is no JSON`);
});

check('the switch of languages is one for the site and the radio: it marks the page\'s own language and leads to the same page in the other', () => {
  const parts = (html) => { const [, href, to, name] = /<a id="lang-switch" href="([^"]*)" hreflang="(\w+)"[^>]*>([^<]+)</.exec(html);
    return { href, to, name, current: [...html.matchAll(/aria-current="true" lang="(\w+)"/g)].map((m) => m[1]) }; };
  const cs = inLanguage(r, 'cs');
  assert.deepEqual(parts(langSwitch(r, 'stations/')), { href: '../cs/stations/', to: 'cs', name: 'Česky', current: ['en'] });
  assert.deepEqual(parts(langSwitch(cs, 'stations/')), { href: '../../stations/', to: 'en', name: 'English', current: ['cs'] });
  assert.equal(parts(langSwitch(r, '')).href, 'cs/');
  assert.equal(parts(langSwitch(cs, '')).href, '../');
  // the same one in both places, but for what the site adds: it keeps the filter in the address
  const model = shellModel({ r, from: 'app/', repo: '', head: { path: 'app/', title: 'x', description: 'y', ld: {}, ext: 'png' }, t: (x) => x });
  assert.equal(model.langs.replace(/ x-data @click="[^"]*"/, ''), radioSwitch(r));
  assert.equal(shellModel({ r, from: '/waveglass/', repo: '', head: { path: '404.html', title: 'x', description: 'y', ld: {}, ext: 'png', robots: 'noindex' }, t: (x) => x }).langs, '', 'the 404 page is one for all');
});

check('the shell: every page holds the links its place gives it, and the landing its own anchors', () => {
  assert.equal(navModel(r, '').home, '#top');
  assert.deepEqual(navModel(r, '').sections.map((x) => x.href), ['#start-here', '#how', '#agents', '#matrix']);
  assert.equal(navModel(r, 'stations/').sections[0].href, '../#start-here');
  assert.equal(navModel(r, '/waveglass/').radio, '/waveglass/app/', 'root-relative, for the 404 page');
  for (const [page, from] of [['index.html', ''], ['stations/index.html', 'stations/'], ['404.html', '/waveglass/']]) {
    const built = readFileSync(join(DIST, page), 'utf8');
    for (const x of [...navModel(r, from).browse, ...footModel(r, from, 'https://github.com/korczis/waveglass').flatMap((c) => c.links)]) {
      assert.ok(built.includes(`href="${esc(x.href)}"`), `${page}: ${x.href}`);
    }
  }
});

check('Zola renders each language with the pinned version, and says why it could not', () => {
  assert.equal(zola(ROOT), 'zola');
  assert.throws(() => zola(ROOT, '/nonexistent/zola'), /zola [\d.]+ is not installed \(\.zola-version pins it\)/);
  const dir = mkdtempSync(join(tmpdir(), 'wg-zola-'));
  mkdirSync(join(dir, 'site/templates'), { recursive: true });
  writeFileSync(join(dir, '.zola-version'), '0.0.1');
  assert.throws(() => zola(dir), /is not the pinned 0\.0\.1/);
  writeFileSync(join(dir, '.zola-version'), readFileSync(join(ROOT, '.zola-version')));
  writeFileSync(join(dir, 'site/config.toml'), 'base_url = "https://example.test"\n[languages.cs]\n');
  for (const n of ['page', 'section', 'index']) {
    writeFileSync(join(dir, `site/templates/${n}.html`), '{% set m = load_data(path=section.extra.model) %}{{ m.say }}');
  }
  const pages = (say) => [{ path: '', section: true, template: 'index.html', model: { title: 'x', ...say } }];
  const go = (say) => renderSite({ root: dir, out: join(dir, 'out'), langs: ['en', 'cs'].map((lang) => ({ lang, site: { name: 'x' }, pages: pages(say[lang]) })) });
  go({ en: { say: 'Hello' }, cs: { say: 'Ahoj' } });
  assert.equal(readFileSync(join(dir, 'out/index.html'), 'utf8'), 'Hello');
  assert.equal(readFileSync(join(dir, 'out/cs/index.html'), 'utf8'), 'Ahoj');
  assert.throws(() => go({ en: {}, cs: {} }), /zola: [\s\S]*index\.html/);
});

check('a card wraps between words, cuts what does not fit, and renders as PNG or, without librsvg, SVG', () => {
  assert.deepEqual(wrap('one two three four', 9, 2), ['one two', 'three…']);
  assert.deepEqual(wrap('a supercalifragilistic word', 8, 3), ['a', 'superca…', 'word']);
  assert.deepEqual(wrap('fits', 10, 1), ['fits']);
  const svg = card({ path: 'stations/x/', title: 'A & B', kind: 'Station', description: 'd <x>' }, r.site);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="630"/);
  assert.match(svg, /A &amp; B/);
  assert.match(svg, /d &lt;x&gt;/);
  assert.doesNotMatch(svg, /commit/, 'or every commit draws every card again');
  assert.equal(pngSize(Buffer.from('not a png at all, not at all')), null);
  assert.equal(format('/nonexistent/rsvg-convert'), 'svg', 'no renderer: SVG');
});

check('the link function: relative from any page, absolute on the site, refused for no entity', () => {
  const e = r.byKey.get('station:99-1-mhz');
  assert.equal(href(r, e.path, ''), 'stations/99-1-mhz/');
  assert.equal(href(r, e.path, 'stations/'), '../stations/99-1-mhz/');
  assert.equal(href(r, '', 'stations/99-1-mhz/'), '../../');
  assert.equal(href(r, '', ''), './');
  assert.equal(href(r, e.path, null), `${r.site}stations/99-1-mhz/`);
  assert.equal(href(r, e.path, '/waveglass/'), '/waveglass/stations/99-1-mhz/', 'root-relative, for the 404 page');
  assert.equal(link(r, 'mode:wfm', 'stations/', { label: 'W<FM', cls: 'c', hash: '#x' }), '<a class="c" href="../modes/wfm/#x">W&lt;FM</a>');
  assert.match(link(r, 'stations', ''), /href="stations\/">Stations</);
  assert.throws(() => link(r, 'station:nowhere', ''), /no entity or catalogue station:nowhere/);
});

check('a page of another language links to that language\'s pages, and up to what every language shares', () => {
  const cs = inLanguage(r, 'cs');
  assert.equal(href(cs, 'bands/airband/', 'stations/99-1-mhz/'), '../../bands/airband/');
  assert.equal(href(cs, 'app/?f=98', 'stations/'), '../app/?f=98');
  assert.equal(href(cs, 'app/', null), `${r.site}cs/app/`);
  assert.equal(href(cs, 'api/bands.json', ''), '../api/bands.json');
  assert.equal(href(cs, 'bands/', null), `${r.site}cs/bands/`);
  assert.equal(href(cs, '', null), `${r.site}cs/`);
  assert.equal(href(cs, 'llms.txt', null), `${r.site}llms.txt`);
  assert.match(link(cs, 'tool:tune', ''), / translate="no" /, 'a name is no word to translate');
  assert.doesNotMatch(link(cs, 'tool:tune', '', { label: 'a tuning request' }), /translate=/);
});

check('a path two entities share, or a relation to nothing, is refused', () => {
  const data = load(ROOT);
  assert.throws(() => routes(ROOT, { ...data, stations: [...data.stations, { ...data.stations[0], name: 'Twin' }] }),
    /two entities have the path stations\/96-3-mhz\//);
  assert.throws(() => routes(ROOT, { ...data, bands: [...data.bands, { label: 'Odd', mhz: 1, mode: 'ssb', step: 1, rate: 8e6, plan: [], parts: [], panels: [] }] }),
    /band:odd relates to mode:ssb, which is no entity/);
  assert.equal(KINDS.length, r.kinds.length);
});

check('components: every kind is prepared and has its template, and a spec no component knows is refused', () => {
  const ctx = { repo: 'https://example.test/r', revision: 'a'.repeat(40) };
  assert.deepEqual(COMPONENTS.sort(), ['chart', 'explorer', 'facts', 'figure', 'prose', 'related', 'stats', 'table']);
  const templates = readFileSync(join(ROOT, 'site/templates/components.html'), 'utf8');
  for (const c of COMPONENTS) assert.ok(templates.includes(`s.type == "${c}"`), `components.html renders ${c}`);
  const sourced = { type: 'facts', id: 'f', title: 'F', items: [], source: 'a.md' };
  assert.equal(prepare({ type: 'stats', title: 'S', items: [{ value: 1, label: 'one' }] }, ctx).cols, 'sm:grid-cols-1');
  assert.deepEqual(prepare(sourced, ctx).source, { file: 'a.md', href: null }, 'a source no page is about is named, not linked');
  assert.deepEqual(prepare(sourced, { ...ctx, place: (file) => `../p/#${file}` }).source, { file: 'a.md', href: '../p/#a.md' });
  assert.throws(() => prepare({ type: 'carousel' }, ctx), /no component carousel/);
});

check('the static API\'s OpenAPI document has a list and an item path per kind', () => {
  const doc = openapi(r);
  assert.equal(doc.servers[0].url, r.site.replace(/\/$/, ''));
  for (const k of r.kinds) {
    assert.ok(doc.paths[`/api/${k.plural}.json`], k.plural);
    assert.deepEqual(doc.paths[`/api/${k.plural}/{id}.json`].get.parameters[0].schema.enum, k.entities.map((e) => e.id));
  }
  assert.deepEqual(JSON.parse(readFileSync(join(DIST, 'api/openapi.json'), 'utf8')), doc);
});

check('README.md lists every kind and entity through the link function', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const region = /<!-- entities:begin -->\n([\s\S]*?)\n<!-- entities:end -->/.exec(readme)[1];
  assert.equal(region, markdownIndex(r));
  // a kind too long to read here is named with its count and linked whole
  for (const k of r.kinds) for (const e of k.count > 60 ? [k] : k.entities) assert.ok(region.includes(`](${r.site}${e.path})`), e.key);
});

check('a guide\'s numbers, tables and links are derived, and a bad one fails the build', () => {
  const guides = r.kinds.find((k) => k.kind === 'guide').entities;
  const v = facts(ROOT);
  // a fact read from the code, not typed: the resolution bandwidth at the defaults
  const server = readFileSync(join(ROOT, 'native/radio/tuning.rs'), 'utf8');
  const rate = json('drivers/hackrf.json').default_rate;
  assert.equal(v.default_rbw_khz, (rate / Number(/\bfft: (\d+),/.exec(server)[1]) / 1e3).toFixed(2));
  assert.ok(readFileSync(join(DIST, 'guides/principle/index.html'), 'utf8').includes(`${v.default_rbw_khz} kHz`), 'the page states it');
  for (const g of guides) {
    const html = readFileSync(join(DIST, g.path, 'index.html'), 'utf8');
    assert.ok(!html.includes('{{'), `${g.key}: every fact filled in`);
    assert.match(html, /"@type":"TechArticle"/, `${g.key}: a TechArticle`);
    const more = g.id === 'architecture' ? 2 : 0; // the parts of the program and the way of a sample
    assert.equal(html.match(/data-figure="(?!lab")/g).length, 1 + more, `${g.key}: its figure beside its labs`);
    // its relations are exactly the entities it links (and the guides that link it), each naming it back
    const own = Object.entries(g.relations).flatMap(([k, ids]) => ids.map((id) => `${k}:${id}`));
    assert.deepEqual(own.filter((k) => !k.startsWith('guide:')).sort(), g.data.mentions.filter((k) => !k.startsWith('guide:')).sort(), g.key);
    for (const key of g.data.mentions) {
      assert.ok(r.byKey.get(key).relations.guide.includes(g.id), `${key} is explained in ${g.key}`);
      const back = readFileSync(join(DIST, r.byKey.get(key).path, 'index.html'), 'utf8');
      const heading = key.startsWith('guide:') ? 'The other guides' : 'Explained in';
      assert.ok(back.includes(heading) && back.includes(`guides/${g.id}/`), `${key}: links ${g.key} back under ${heading}`);
    }
    const api = JSON.parse(readFileSync(join(DIST, `api/guides/${g.id}.json`), 'utf8'));
    assert.ok(!api.data.markdown.includes('{{') && api.data.sections.length === g.data.sections.length, `${g.key}: its API record`);
  }
  // no article, in either language, sends its reader to GitHub; only a source kept there is cited there, and a document for who writes one leads there
  for (const e of r.entities.filter((x) => ['guide', 'stage', 'mode', 'protocol'].includes(x.kind))) for (const lang of ['', 'cs']) {
    // but the tests, benchmarks and proofs of its code, which have no page of their own, stand in tables that name their file
    const main = /<main[\s\S]*<\/main>/.exec(readFileSync(join(DIST, lang, e.path, 'index.html'), 'utf8'))[0].replace(/<table id="(?:labs-)?(?:proven|theorems)"[\s\S]*?<\/table>/g, '');
    const cited = JSON.stringify(e.data.sources || []);
    assert.deepEqual([...main.matchAll(/href="(https?:\/\/(?:[\w-]+\.)*github\.com[^"]*)"/g)].map((m) => m[1]).filter((u) => !cited.includes(u) && !/\/(?:README|reference)\.md(?:#|$)/.test(u)), [], `${lang}/${e.key}`);
  }
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  assert.equal(/<!-- guides:begin -->\n([\s\S]*?)\n<!-- guides:end -->/.exec(readme)[1], markdownGuides(r));
  // the headline of a module: a docstring, comment lines, a sentence too long to show whole
  assert.equal(headline('//! A [`server`]. It serves.\n'), 'A `server`.');
  assert.equal(headline('#!/bin/sh\n# Builds it\n# twice.\n\nnot this'), 'Builds it twice.');
  assert.equal(headline('// @ts-check A tree (with leaves) of names.'), 'A tree of names.');
  assert.equal(headline(`// The first thing it explains: ${'word '.repeat(60)}`), 'The first thing it explains.');
  assert.match(headline(`// Many: ${'word, '.repeat(60)}`), /^Many: word(, word)*\.$/);

  // a job's states are drawn from its proof's cases, and an event the figure cannot name stops the build
  const { states, steps } = jobSteps(ROOT);
  assert.deepEqual([...states].sort(), Object.keys(JSON.parse(readFileSync(join(ROOT, 'test/job-states.json'), 'utf8')).states).sort());
  assert.ok(steps.every((s) => s.from !== s.to) && steps.some((s) => s.from === 'running' && s.to === 'elsewhere' && s.event === 'Other'));
  assert.deepEqual(jobWays([{ from: 'off', to: 'starting', event: 'Save' }, { from: 'off', to: 'starting', event: 'Start' }]),
    [{ id: 'off-starting-you', from: 'off', to: 'starting', modes: ['all', 'you'], says: 'saved, started' }]);
  assert.ok(jobWays(steps).every((w) => w.says), 'a line says what happens');
  assert.throws(() => jobWays([{ from: 'off', to: 'starting', event: 'Dance' }]), /the event Dance of a job has no name/);
  // every malformed guide, figure and link is refused, by name
  const front = 'title: X\ndescription: S';
  const place = { id: 'x', audience: ['listen'], figure: 'fm' };
  assert.throws(() => parseGuide('no front matter', 'x.md'), /x.md: no front matter/);
  assert.throws(() => parseGuide(`---\n${front}\n---\n`, 'x.md'), /x.md: docs\/guides\/guides.json gives it no place/);
  assert.throws(() => parseGuide(`---\n${front}\n---\n`, 'x.md', { ...place, figure: '' }), /x.md: it has no figure/);
  assert.throws(() => parseGuide('---\ntitle: X\n---\n', 'x.md', place), /x.md: it has no description/);
  assert.throws(() => parseGuide(`---\n${front}\norder: 1\n---\n`, 'x.md', place), /x.md: front matter names order/);
  assert.throws(() => fill('{{nothing_like_it}}', v, 'x.md'), /x.md: \{\{nothing_like_it\}\} is no fact/);
  const tctx = { r, link, href, esc, cls: 'c', root: ROOT };
  assert.equal(resolveTarget('https://example.test/', 'web', tctx, '', 'x'), '<a class="c" href="https://example.test/">web</a>');
  // a file is the page about it, and an article never sends its reader to GitHub
  assert.equal(resolveTarget('file:src/bands.js', '`src/bands.js`', tctx, '', 'x'), '<a class="c" href="modules/src-bands-js/"><code>src/bands.js</code></a>');
  assert.equal(resolveTarget('file:proofs/Waveglass/Budget.lean', '', tctx, '', 'x'), '<a class="c" href="modules/native-server-remote-rs/#proof"><code>proofs/Waveglass/Budget.lean</code></a>');
  assert.throws(() => resolveTarget('file:README.md', 'n', tctx, '', 'x.md'), /x.md: a link to README.md, which no page of the site is about/);
  for (const u of ['https://github.com/korczis/waveglass', 'http://GitHub.com', 'https://raw.githubusercontent.com/a/b']) {
    assert.throws(() => resolveTarget(u, 'n', tctx, '', 'x.md'), /an article keeps its reader on this site/);
  }
  assert.match(resolveTarget('https://korczis.github.io/algoglyph/', 'n', tctx, '', 'x.md'), /^<a/);
  assert.match(resolveTarget('https://notgithub.com/', 'n', tctx, '', 'x.md'), /^<a/);
  assert.equal(resolveTarget('site:app/', 'the radio', tctx, 'guides/x/', 'x'), '<a class="c" href="../../app/">the radio</a>');
  assert.equal(resolveTarget('catalogue:tools', 'the tools', tctx, 'guides/x/', 'x'), '<a class="c" href="../../tools/">the tools</a>');
  assert.throws(() => resolveTarget('catalogue:planets', 'n', tctx, '', 'x.md'), /x.md: a link to catalogue:planets, which is no entity/);
  assert.throws(() => resolveTarget('file:nowhere.md', 'n', tctx, '', 'x.md'), /x.md: a link to nowhere.md, which is no file/);
  assert.throws(() => resolveTarget('station:nowhere', 'n', tctx, '', 'x.md'), /x.md: a link to station:nowhere, which is no entity/);
  const res = (t, l) => resolveTarget(t, l, tctx, 'guides/x/', 'x.md');
  assert.equal(inline('a **b** `c<` [d](mode:wfm)', res),
    'a <strong>b</strong> <code>c&lt;</code> <a class="c" href="../../modes/wfm/">d</a>');
  assert.equal(inline('**`a` and [b](mode:wfm)** *not **bold*** 2 * 3 * 4', res).split('</strong>')[0], '<strong><code>a</code> and <a class="c" href="../../modes/wfm/">b</a>');
  assert.equal(inline('*One big table.* 2 * 3', res), '<em>One big table.</em> 2 * 3');
  const bctx = { r, root: ROOT, tables: [] };
  assert.equal(blocks(['> a', '> b', '>', '> c'], res, 'x.md', '', bctx), '<blockquote><p>a b</p><p>c</p></blockquote>');
  assert.equal(blocks(['3. a', '   - x', '     more', '   - y', '4. b'], res, 'x.md', '', bctx), '<ol start="3"><li>a<ul><li>x more</li><li>y</li></ul></li><li>b</li></ol>');
  assert.equal(blocks(['   one:', '   - x', '     more', '   - y', '   after'], res, 'x.md', '', bctx), '<p>one:</p><ul><li>x more</li><li>y</li></ul><p>after</p>');
  assert.equal(blocks(['one', 'two'], res, 'x.md', '', { ...bctx, say: (md) => md.toUpperCase() }), '<p>ONE TWO</p>');
  const html = blocks(['### Head', '', '| A | B |', '|---|---|', '| 1 | `2` |', '', '1. one', '   more', '2. two', '',
    '```sh', 'echo <hi>', '```', '```', 'x', '```', '![A figure](../figures/hero.svg)'], res, 'x.md', 'guides/x/', bctx);
  assert.match(html, /<h3[^>]*>Head<\/h3>/);
  assert.match(html, /<table id="article-table-1"[^>]*>.*<th scope="col"[^>]*>A<\/th>.*<th scope="row"[^>]*>1<\/th><td[^>]*><code>2<\/code><\/td>/);
  assert.match(html, /<ol><li>one more<\/li><li>two<\/li><\/ol>/); // .prose of styles/site.css draws lists
  assert.match(html, /aria-label="Commands"><code>echo &lt;hi&gt;<\/code>.*aria-label="Code"><code>x<\/code>/);
  assert.match(html, /<img [^>]*width="960" height="\d+" src="\.\.\/\.\.\/figures\/hero.svg" alt="A figure">/);
  assert.throws(() => blocks(['```', 'never closed'], res, 'x.md', '', bctx), /x.md: a code block that never ends/);
  assert.throws(() => blocks(['![x](../figures/none.svg)'], res, 'x.md', '', bctx), /x.md: an image that is no figure/);
  const sctx = { root: ROOT, r, data: load(ROOT), values: v, repo: 'https://example.test/r', revision: 'a'.repeat(40) };
  const guide = (body, figure = 'fm') => ({ path: 'guides/x/', data: parseGuide(`---\n${front}\n---\n${body}`, 'x.md', { ...place, figure }) });
  assert.equal(guideSpecs(guide('## One\n\ntext\n\n<!-- spec:figure -->\n\n<!-- spec:connections -->\n'), sctx).length, 3);
  assert.throws(() => guideSpecs(guide('stray\n## One\n'), sctx), /x.md: text outside a section: stray/);
  assert.throws(() => guideSpecs(guide('## One\n<!-- spec:carousel -->\n'), sctx), /x.md: no derived component carousel/);
  assert.throws(() => guideSpecs(guide('## One\ntext\n'), sctx), /x.md: a guide places its figure once/);
  const data = load(ROOT);
  const opens = { ...data.guides[0], meta: { ...data.guides[0].meta, opens: 'station:nowhere' } };
  assert.throws(() => routes(ROOT, { ...data, guides: [opens, ...data.guides.slice(1)] }), /opens station:nowhere, which is no entity/);

  // no page shows the backticks its registry writes code in
  const shown = readdirSync(DIST, { recursive: true }).filter((p) => p.endsWith('.html')).map((p) => [p, readFileSync(join(DIST, p), 'utf8').replace(/<(script|style|pre)\b[\s\S]*?<\/\1>/g, '')]);
  assert.deepEqual(shown.filter(([, t]) => />[^<]*`[^<]*</.test(t)).map(([p]) => p), []);
  // a link that stands alone in its paragraph is no link within a text: a finger has to hit it (WCAG 2.5.5)
  const lone = (t) => [...t.matchAll(/<p[^>]*>\s*<a\b([^>]*)>[^<]*<\/a>\s*<\/p>/g)].filter(([, its]) => !/\bmin-h-11\b/.test(its));
  assert.equal(lone('<p><a class="underline" href="#ref-1">[1]</a></p>').length, 1);
  assert.deepEqual(shown.filter(([, t]) => lone(t).length).map(([p]) => p), []);
  // every page names the newest recorded release, and the decisions come from their front matter
  const [newest] = records();
  assert.ok(readFileSync(join(DIST, 'cs/index.html'), 'utf8').includes(`href="${newest.notes_url}">${newest.tag}</a>`));
  assert.match(decisions(ROOT)[0].name, /^ADR 0001: /);

  // a tree with broken guides, topology, sources or README
  const dir = mkdtempSync(join(tmpdir(), 'wg-guides-'));
  mkdirSync(join(dir, '.ai/repo/adrs'), { recursive: true });
  writeFileSync(join(dir, '.ai/repo/adrs/0001-x.md'), '---\ntitle: X\nstatus: accepted\n---\n');
  mkdirSync(join(dir, 'docs/guides'), { recursive: true });
  writeFileSync(join(dir, 'docs/guides/decisions.json'), JSON.stringify({ says: {} }));
  assert.throws(() => decisions(dir), /adrs\/0001-x.md: front matter has no date/);
  const write = (n, text) => writeFileSync(join(dir, 'docs/guides', n), text);
  const places = (guides) => write('guides.json', JSON.stringify({ audiences: audiences(ROOT), guides }));
  write('a.md', `---\n${front}\n---\n`);
  places([place]);
  assert.throws(() => loadGuides(dir), /guides.json: x is no guide/);
  places([{ ...place, id: 'a', audience: ['nobody'] }]);
  assert.throws(() => loadGuides(dir), /docs\/guides\/a.md: audience nobody is none of listen/);
  places([{ ...place, id: 'a' }]);
  assert.throws(() => loadGuides(dir), /guides: no guide is written for connect/);
  const t = JSON.parse(readFileSync(join(ROOT, 'docs/guides/topology.json'), 'utf8'));
  const bad = (edit, re) => { write('topology.json', JSON.stringify(edit(structuredClone(t)))); assert.throws(() => topology(dir), re); };
  bad((x) => { x.edges[0].to = 'nowhere'; return x; }, /an edge from or to nowhere, which is no node/);
  bad((x) => { x.edges[0].modes = ['nowhere']; return x; }, /an edge in nowhere, which is no mode/);
  bad((x) => { delete x.edges[0].protocol; return x; }, /names no protocol/);
  write('topology.json', JSON.stringify({ ...t, nodes: t.nodes.map((n, i) => (i ? n : { ...n, link: 'station:nowhere' })) }));
  assert.throws(() => guideSpecs(guide('## One\n<!-- spec:figure -->\n', 'topology'), { ...sctx, root: dir }),
    /a figure links station:nowhere, which is no entity/);
  for (const f of ['native/radio/tuning.rs', 'src/demo.js', 'src/usb.js', 'deploy/waveglass.service']) {
    mkdirSync(join(dir, dirname(f)), { recursive: true });
    writeFileSync(join(dir, f), '');
  }
  mkdirSync(join(dir, 'drivers'));
  cpSync(join(ROOT, 'drivers/hackrf.json'), join(dir, 'drivers/hackrf.json'));
  assert.throws(() => facts(dir), /native\/radio\/tuning\.rs: cannot read FFTS/);
  writeFileSync(join(dir, 'README.md'), '# nothing\n');
  assert.throws(() => readmeTable(dir, 'Run it next to your radio'), /README.md has no section Run it next to your radio/);
  // the first table of the section, not those under its later ### headings
  writeFileSync(join(dir, 'README.md'), '# x\n\n## Run\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n### More\n\n| C | D |\n|---|---|\n| 3 | 4 |\n');
  assert.deepEqual(readmeTable(dir, 'Run'), { columns: ['A', 'B'], rows: [['1', '2']] });
});

check('server/entities.json is current, and --check refuses a stale one', () => {
  assert.equal(readFileSync(join(ROOT, ENTITIES), 'utf8'), serialise(r));
  assert.equal(entitiesJson(r).entities.length, r.entities.length);
  const dir = mkdtempSync(join(tmpdir(), 'wg-routes-'));
  for (const p of ['package.json', 'README.md', 'docs', 'examples', 'src', 'scripts', 'bench', 'proofs', 'server', 'drivers', 'sim', 'test', 'native', '.ai/repo', '.github']) {
    cpSync(join(ROOT, p), join(dir, p), { recursive: true, filter: (f) => !/native\/(?:.*\/)?target$/.test(f) });
  }
  const run = (...a) => spawnSync(process.execPath, [join(ROOT, 'scripts/routes.mjs'), '--root', dir, ...a], { encoding: 'utf8' });
  writeFileSync(join(dir, ENTITIES), '{}\n');
  const stale = run('--check');
  assert.equal(stale.status, 1, stale.stdout + stale.stderr);
  assert.match(stale.stderr, /stale: server\/entities.json/);
  assert.equal(run().status, 0);
  const now = run('--check');
  assert.equal(now.status, 0, now.stdout + now.stderr);
  assert.match(now.stdout, /is current/);
});

for (const [name, fn] of cases) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
}
console.log(failures ? `entities: ${failures} failed` : `entities: all ${cases.length} passed`);
process.exit(failures ? 1 : 0);

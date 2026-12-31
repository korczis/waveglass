// The gate of project.proven-and-measured refuses what it must. Run: node test/proven.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/cushion.js';
import '../src/sound-delay.js';
import '../src/patience.js';
import '../src/labs/kit.js';
import '../src/keep-up.js';
import '../src/pan.js';
import '../src/stations.js';
import '../src/remote-keys.js';
import '../src/rows.js';
import '../src/radios.js';
import '../src/auto-gain.js';
import '../src/gear/state.js';
import '../src/gear/params.js';
import '../src/gear/room.js';
import '../src/bands.js';
import '../src/setup-model.js';
import '../src/even-row.js';
import '../src/job-model.js';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/gear/local.js';
import '../src/flipper/view.js';
import { cost } from '../bench/measure.mjs';
import { byTest, covered, differs, jobs, judge, left, output, reported, twice, unbuilt, unseen } from '../scripts/proven.mjs';
import { SHARED, imports, names, short, touched } from '../scripts/touched.mjs';

const check = async (name, fn) => { await fn(); console.log(`ok   ${name}`); };
const text = { 'bench/b.mjs': 'src/a.js', 'proofs/A.lean': '/-- no sorry here -/\ntheorem a : True := trivial' };
const good = { files: ['src/a.js', 'src/old.js', 'test/a.mjs', 'bench/b.mjs', 'proofs/A.lean', 'native/tests/x.rs'], baseline: ['src/old.js'], was: ['src/old.js'],
  registry: { 'src/a.js': { test: 'test/a.mjs', bench: 'bench/b.mjs', proof: 'proofs/A.lean' } }, read: (f) => text[f] };
const refused = (change, why) => assert.match(judge({ ...good, ...change }).join('\n'), why);
const entry = (e) => ({ registry: { 'src/a.js': { ...good.registry['src/a.js'], ...e } } });

check('a module with its test, benchmark and proof passes, and one with a reason for no proof', () => {
  assert.deepEqual(judge(good), []);
  assert.deepEqual(judge({ ...good, ...entry({ proof: { none: 'it only draws' } }), was: null }), []);
});
check('a new module without them is refused', () => refused({ files: [...good.files, 'native/new.rs'] }, /native\/new\.rs: no test, benchmark and proof/));
check('a test runs once for all of its modules, and one it never loads is not covered', () => {
  const by = byTest({ 'src/a.js': { test: 't.mjs' }, 'src/labs/b.js': { test: 't.mjs' }, 'src/c.js': { test: 'u.mjs' }, 'native/d.rs': { test: 'd.sh' } });
  assert.deepEqual(by, { 't.mjs': ['src/a.js', 'src/labs/b.js'], 'u.mjs': ['src/c.js'] });
  const report = '# start of coverage report\n# file | line %\n# src   |  |\n#  labs  |  |\n#   b.js | 100.00 | 100.00 | 100.00 |\n# all files | 100.00 |';
  assert.deepEqual(unseen(by['t.mjs'], report), ['src/a.js']);
  assert.deepEqual(unseen(['src/labs/b.js'], report), []);
});
check('the baseline only shrinks', () => {
  refused({ was: [] }, /added to/);
  refused({ files: good.files.filter((f) => f !== 'src/old.js') }, /src\/old\.js: gone/);
  refused({ baseline: ['src/old.js', 'src/a.js'], was: null }, /registered, so it leaves/);
});
check('a missing test, benchmark, figure, proof or module is refused', () => {
  refused(entry({ test: 'test/no.mjs' }), /its test test\/no\.mjs is not there/);
  refused(entry({ bench: 'bench/no.mjs' }), /its bench bench\/no\.mjs is not there/);
  refused({ read: (f) => (f === 'bench/b.mjs' ? '' : text[f]) }, /has no figure of it/);
  refused(entry({ proof: 'proofs/No.lean' }), /its proof proofs\/No\.lean is not there/);
  refused({ files: good.files.filter((f) => f !== 'src/a.js') }, /no module of the repository/);
});
check('a proof with a hole, or without a theorem, is refused', () => {
  const lean = (s) => ({ read: (f) => (f.endsWith('.lean') ? s : text[f]) });
  refused(lean('theorem a : False := by sorry'), /says sorry/);
  refused(lean('axiom a : False\ntheorem b : False := a'), /says axiom/);
  refused(lean('def a := 1'), /proves nothing/);
});
await check('an answer other than the proven one is named', async () => {
  const page = { remoteKeys: globalThis.WaveglassRemoteKeys, pan: globalThis.WaveglassPan, cushion: globalThis.WaveglassCushion, rows: globalThis.WaveglassRows, gain: globalThis.WaveglassAutoGain, setup: globalThis.WaveglassSetupModel, patience: globalThis.WaveglassPatience, keepUp: globalThis.WaveglassKeepUp, labs: globalThis.WaveglassLabKit };
  page.stations = globalThis.WaveglassStations;
  assert.equal(await differs(['["raster",5000,10000,26970000,26975000,26965000,26975000]'], page), '');
  assert.match(await differs(['["raster",5000,10000,26970000,26980000,26965000,26975000]'], page), /the page says 26975000,26965000,26975000/);
  assert.match(await differs(['["echo",3,2,90200000,89600000,89600000]'], page),
    /the page says 90200000/);
  assert.match(await differs(['["remoteKey","A",2,1,"B",true,false,"B"]'], page),
    /the page says A/);
  const pan = '["pan",99700000,2400000,99200000,24000000,1766000000,100000,0,1,99700000,99200000]';
  page.view = globalThis.WaveglassFlipperView;
  page.link = globalThis.WaveglassFlipperLink;
  page.selector = globalThis.WaveglassRadios;
  assert.equal(await differs(['["selector","ArrowUp",0,3,2]'], page), '');
  assert.match(await differs(['["selector","ArrowDown",2,3,1]'], page), /the page says 0/);
  const retry = '["retry",3,false,true,"NetworkError",false]';
  const frame = '["route",22,7,7,"frame"]';
  assert.equal(await differs([retry, frame], page), '');
  assert.match(await differs([retry.replace('3,', '1,')], page), /the page says true/);
  assert.match(await differs([frame.replace('22,', '4,')], page), /the page says reply/);
  assert.equal(await differs([pan, '["cushion","d",43200,0,24001]', '["cushion","c",38880,0,24001]', '["rows",1000,1]', '["rows",1100,3]'], page), '');
  assert.match(await differs(['["rows",1000,2]'], page), /the page says 1/);
  page.delays = globalThis.WaveglassDelays;
  assert.equal(await differs(['["delay","short",7200,"",7200,0,7201]', '["delay","short",7200,"d",10800,0,7201]', '["delay","short",7200,"c",9720,0,7201]', '["delay","steady",72000,"",57600,0,72001]'], page), '');
  assert.match(await differs(['["delay","short",7200,"",7200,0,7200]'], page), /the page says 7200,0,7201/);
  assert.match(await differs([pan.replace(/99200000]$/, '99300000]')], page), /the page says 99700000,99200000/);
  assert.equal(await differs(['["alias",150,200,-50]'], page), '');
  assert.match(await differs(['["alias",150,200,50]'], page), /the page says -50/);
  assert.equal(await differs(['["pause",0,999,1001]'], page), '');
  assert.match(await differs(['["pause",9,0,16000]'], page), /the page says 15000/);
  assert.equal(await differs(['["rest",0,40,33,7,7]', '["waits",[1,2,3,5],[2,5]]'], page), '');
  assert.match(await differs(['["waits",[1,2,3],[3]]'], page), /the page says 2/);
  Object.assign(page, { gear: globalThis.WaveglassGear, params: globalThis.WaveglassParams });
  assert.equal(await differs(['["drawn",null,false,null]', '["drawn",null,true,true]', '["drawn",false,false,false]'], page), '');
  assert.match(await differs(['["drawn",null,true,false]'], page), /the page says true/);
  assert.equal(await differs(['["snap",0,40,8,13,16]', '["gear",[["seen",1],["open",1],["show",1],["unseen",1],["tick",0]],"- opening74 - 1"]', '["gear",[["seen",2],["open",2],["show",2]],"- - opening75 -"]'], page), '');
  assert.match(await differs(['["snap",0,40,8,13,8]'], page), /the page says 16/);
  page.room = globalThis.WaveglassRoom;
  const wish = '["share",[["wish",0,1,2,9,0],["confirm",1,3],["shown",1],["picture",1,4],["confirm",1,3],["looked",1],["confirm",1,3],["confirm",1,4],["wish",0,1,2,9,4],["drop",2],["revoke"]],[[0,1,2,1]]]';
  assert.equal(await differs([wish], page), '');
  assert.match(await differs([wish.replace('[[0,1,2,1]]]', '[]]')], page), /the page says 0,1,2,1/);
  const climb = '["climb",[[-90,-70],[-90,-60],[-90,-5]],1,"strong"]';
  assert.equal(await differs(['["gain",0,8,16,[0,0,8,16]]'.replace('0,0,8,16', '0,0,0,0,8,8,8,8,8,8,16,16,16,16'), climb], page), '');
  assert.match(await differs([climb.replace('1,"strong"', '2,"most"')], page), /the page says 1,strong/);
  assert.equal(await differs(['["id",[0,2],1]', '["id",[],0]'], page), '');
  assert.match(await differs(['["id",[0],2]'], page), /the page says attic-2/);
  // a receiver the job names is not the saved one's: 8000 is what the radio is saved with
  page.jobs = globalThis.WaveglassJobModel;
  assert.equal(await differs(['["setting",true,null,8000,12000,12000]', '["setting",true,6000,8000,12000,6000]', '["setting",false,null,8000,12000,8000]', '["setting",false,null,null,12000,12000]'], page), '');
  assert.match(await differs(['["setting",true,null,8000,12000,8000]'], page), /the page says 12000/);
  // five lines are a row among six and none among seven, where chance makes one
  page.evenRow = globalThis.WaveglassEvenRow;
  assert.equal(await differs(['["even",960,30,125,[0,960,1920,2880,3840],6,true]', '["even",960,30,125,[0,960,1920,2880,3840],7,false]'], page), '');
  assert.match(await differs(['["even",960,30,125,[0,960,1920,2880,3840],7,true]'], page), /the page says false/);
});
{
  const report = (row) => `# src/address.js passes\n# start of coverage report\n# file | line %\n# src  |  |\n${row}# all files | 100.00 |\n# end of coverage report\n`;
  assert.deepEqual([reported(report('#  address.js | 100.00 |\n'), 'src/address.js'), reported(report(''), 'src/address.js'), reported(report('#  my-address.js | 100.00 |\n'), 'src/address.js'), reported('', 'src/address.js')], [true, false, false, false]);
  console.log('ok   a module its test never loads is not covered, though the report reads 100 %');
}
{
  // a test no job names is run by nobody: the registry's own are run by scripts/proven.mjs
  const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const named = `${file('.github/workflows/ci.yml')}${file('proofs/registry.json')}`;
  const alone = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.test.mjs') && !named.includes(`test/${f}`));
  assert.deepEqual(alone, [], 'no CI job runs these');
  console.log('ok   every unit test is run by a CI job');
}
{
  // lake builds what proofs/Waveglass.lean imports: a proof it leaves out is checked by nobody
  const all = readFileSync(new URL('../proofs/Waveglass.lean', import.meta.url), 'utf8').split('\n');
  const alone = readdirSync(new URL('../proofs/Waveglass/', import.meta.url)).filter((f) => f.endsWith('.lean') && !all.includes(`import Waveglass.${f.slice(0, -5)}`));
  assert.deepEqual(alone, [], 'no build checks these proofs');
  console.log('ok   every proof is built');
}
{
  // a module two joined branches both registered: JSON alone would drop one entry in silence
  const entry = (f) => `"${f}": { "test": "test/a.test.mjs", "bench": "bench/a.mjs", "proof": "proofs/Waveglass/A.lean" }`;
  assert.deepEqual(twice(`{ ${entry('src/a.js')}, ${entry('native/b.rs')} }`), []);
  assert.deepEqual(twice(`{ ${entry('src/a.js')}, ${entry('native/b.rs')}, ${entry('src/a.js')}, ${entry('src/a.js')} }`), ['src/a.js']);
  console.log('ok   a module registered twice is named');
}
{
  // which modules a commit can break
  const text = { 'src/a.js': '', 'src/b.js': '', 'src/c.js': '', 'src/old.js': '', 'src/page.html': '', 'src/new.css': '', 'test/no-radio/env.json': '', 'test/ui.cjs': '', 'test/x.test.mjs': '',
    'test/a.test.mjs': "import '../src/a.js';\nimport { load } from './load.mjs';\nimport { alone } from './alone.mjs';\nread('../src/page.html');",
    'test/b.test.mjs': "import '../src/b.js';\nawait import('../src/a.js');\nimport { load } from './load.mjs';\nread(join(root, 'bands'));\n// see test/ui.cjs and src/c.js\n",
    'test/c.test.mjs': "import '../src/c.js';\nread(`../drivers/${id}.json`); read(`../${f}`); read('../src/wasm/rhai.wasm');",
    'test/load.mjs': '', 'test/alone.mjs': "import './deeper.mjs';", 'test/deeper.mjs': '', 'bench/one.mjs': "import '../src/a.js';\nimport '../src/b.js';", 'bench/two.mjs': "import '../src/c.js';" };
  const of = (test, bench) => ({ test, bench, proof: { none: 'x' } });
  const registry = { 'src/a.js': of('test/a.test.mjs', 'bench/one.mjs'), 'src/b.js': of('test/b.test.mjs', 'bench/one.mjs'), 'src/c.js': of('test/c.test.mjs', 'bench/two.mjs'), 'native/r.rs': of('native/tests/r.rs', 'native/bench.rs') };
  const ask = (changed, more = {}) => touched({ changed, registry, was: registry, old: ['src/old.js'], files: Object.keys(text), read: (f) => text[f], ...more });
  const some = (changed, modules, benches, lean = false, more = {}) => assert.deepEqual(ask(changed, more), { why: '', modules: modules.map((m) => `src/${m}.js`), benches: benches.map((b) => `bench/${b}.mjs`), lean }, String(changed));
  some(['src/b.js'], ['b'], ['one']);
  some(['src/a.js'], ['a', 'b'], ['one']); // the test of b reads a
  some(['test/c.test.mjs'], ['c'], []);
  some(['bench/one.mjs'], ['a', 'b'], ['one']);
  some(['src/page.html', 'test/deeper.mjs'], ['a'], []);
  some(['bands/fm.rhai'], ['b'], []);
  some(['drivers/x.json'], ['c'], []);
  some(['native/r.rs'], ['c'], []); // the page has it as wasm
  some(['src/old.js', 'test/ui.cjs', 'test/x.test.mjs', 'test/no-radio/env.json', 'README.md', 'docs/a.md', 'proofs/DECODER.md'], [], []);
  some(['proofs/Waveglass/A.lean'], [], [], true);
  some(['native/core/tests/proven.jsonl'], [], [], true);
  some(['proofs/registry.json'], ['b'], ['one'], false, { was: { ...registry, 'src/b.js': of('test/b.test.mjs', 'bench/two.mjs') } });
  some(['proofs/registry.json'], ['c'], ['two'], false, { was: { 'src/a.js': registry['src/a.js'], 'src/b.js': registry['src/b.js'] } });
  // what they share, and what cannot be told, is everything
  const all = (changed, why, more) => { const { why: said, ...what } = ask(changed, more); assert.match(said, why); assert.deepEqual(what, { modules: ['src/a.js', 'src/b.js', 'src/c.js'], benches: ['bench/one.mjs', 'bench/two.mjs'], lean: true }); };
  for (const f of SHARED) all([f], /is shared by all of them/);
  all(['test/load.mjs'], /test\/load\.mjs is shared by several tests/);
  all(['src/new.css'], /nobody says who reads src\/new\.css/);
  all(null, /git does not say/);
  all(['proofs/registry.json'], /the registry before this commit cannot be read/, { was: null });
  all(['src/b.js'], /test\/a\.test\.mjs imports test\/load\.mjs/, { files: Object.keys(text).filter((f) => f !== 'test/load.mjs') });
  assert.deepEqual(imports('test/a.test.mjs', Object.keys(text), (f) => text[f]).all, ['test/a.test.mjs', 'src/a.js', 'test/load.mjs', 'test/alone.mjs', 'test/deeper.mjs']);
  const said = names("at('x.json'); join('src', f); `../a/${b}.js`; `${any}`");
  assert.deepEqual(['test/x.json', 'src/deep/y.js', 'a/q.js', 'a/q.rs', 'b/q.js'].map(said), [true, true, true, false, false]);
  console.log('ok   a commit is asked for the modules it touches, and for all where that cannot be told');

  assert.deepEqual(left({ modules: ['src/a.js'], benches: ['bench/one.mjs'], lean: false }, Object.entries(registry).slice(0, 3), ''), ['left to the push and CI: 2 module(s), 1 benchmark(s), Lean and the cases it proves (PROVEN_NAMES=1 names them)']);
  assert.deepEqual(left({ modules: ['src/a.js', 'src/b.js'], benches: ['bench/one.mjs'], lean: true }, Object.entries(registry).slice(0, 3), '1'), ['left to the push and CI: 1 module(s), 1 benchmark(s)', '  left: src/c.js', '  left: bench/two.mjs']);
  console.log('ok   what is left is counted, and named when asked');
}
{
  // the short form is the hook's before a commit alone: neither a push, nor CI, nor a run by hand can get it
  const commit = { SURFACE_STAGE: 'pre-commit', SURFACE_FROM: 'HEAD^1' };
  assert.equal(short(commit), true);
  for (const env of [{}, { ...commit, SURFACE_STAGE: 'pre-push' }, { ...commit, SURFACE_STAGE: '' }, { ...commit, SURFACE_FROM: '' }, { ...commit, CI: 'true' }, { ...commit, CI: '1' }]) assert.equal(short(env), false, JSON.stringify(env));
  const root = fileURLToPath(new URL('..', import.meta.url));
  const file = (f) => readFileSync(join(root, f), 'utf8');
  for (const f of readdirSync(join(root, '.github/workflows'))) assert.doesNotMatch(file(`.github/workflows/${f}`), /SURFACE_STAGE|SURFACE_FROM/, f);
  assert.match(file('.github/workflows/ci.yml'), /node scripts\/proven\.mjs\n/, 'CI runs it, with no argument');
  assert.doesNotMatch(file('.ai/repo/ci/gates.yaml'), /SURFACE_STAGE|SURFACE_FROM/);
  // the hooks as they are: what each tells its gate, whatever the shell it was started from says
  const dir = mkdtempSync(join(tmpdir(), 'wg-short-'));
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))) }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  mkdirSync(join(dir, '.ai/repo/ci'), { recursive: true });
  mkdirSync(join(dir, 'scripts'));
  writeFileSync(join(dir, 'scripts/figures.mjs'), '');
  writeFileSync(join(dir, '.ai/repo/ci/gates.yaml'), 'gates:\n  - id: m\n    stage: [pre-commit, pre-push]\n    runs: echo "told $SURFACE_STAGE,$SURFACE_FROM"\nclasses:\n  - id: k\n    paths: [a]\n    gates: [m]\n');
  writeFileSync(join(dir, 'a'), '1');
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'one');
  writeFileSync(join(dir, 'a'), '2');
  git('add', 'a');
  const hook = (stage, input) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { main } from ${JSON.stringify(new URL('../scripts/surface-hook.mjs', import.meta.url).href)}; process.exit(main([${JSON.stringify(stage)}], { root: ${JSON.stringify(dir)}, stdin: ${JSON.stringify(input)} }))`],
    { encoding: 'utf8', env: { ...process.env, ...commit } }).stdout.match(/^told .*/m)[0];
  assert.equal(hook('pre-commit', ''), 'told pre-commit,HEAD^1');
  assert.equal(hook('pre-push', `refs/heads/x ${git('rev-parse', 'HEAD')} refs/heads/x ${'0'.repeat(40)}\n`), 'told pre-push,');
  rmSync(dir, { recursive: true, force: true });
  console.log('ok   only the hook before a commit gets the short form');

  // a commit that touches no module: it says what it left, and does not claim to have proven anything
  const run = (more) => spawnSync(process.execPath, [join(root, 'scripts/proven.mjs')], { encoding: 'utf8', env: { ...process.env, CI: '', SURFACE_STAGE: 'pre-commit', SURFACE_FROM: 'HEAD', ...more } });
  const none = run({ PROVEN_NAMES: '1' });
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stdout, /^proven: before a commit, 0 module\(s\) that it touches\nproven: left to the push and CI: \d+ module\(s\), \d+ benchmark\(s\), Lean and the cases it proves\nproven:   left: src\//);
  assert.match(none.stdout, /registered; this run did not ask everything of them\n$/);
}
{
  assert.deepEqual([jobs('', 18, 60), jobs('', 18, 4.5), jobs('', 4, 0), jobs('', 1, 9), jobs('3', 18, 60), jobs('99', 18, 0), jobs('-2', 4, 0)], [5, 13, 4, 1, 3, 18, 1], 'the free cores, a quarter at least, all at most');
  // side by side: each its own answer, in the order of the modules, and never more at once than allowed
  const dir = mkdtempSync(join(tmpdir(), 'wg-tests-'));
  const page = (n, body, test) => { writeFileSync(join(dir, `${n}.js`), body); writeFileSync(join(dir, `${n}.test.mjs`), `import '${dir}/${n}.js';\nimport { appendFileSync } from 'node:fs';\nappendFileSync('${dir}/log', '+');\nawait new Promise((r) => { setTimeout(r, 300); });\nappendFileSync('${dir}/log', '-');\n${test}`); return [`${n}.js`, { test: `${n}.test.mjs` }]; };
  const pages = [page('whole', 'globalThis.a = 1;\n', ''), page('part', 'globalThis.b = () => {\n  return 1;\n};\n', ''), page('red', 'globalThis.c = 1;\n', "throw new Error('no');"), page('last', 'globalThis.d = 1;\n', '')];
  // one test may have several modules: here the last is asked for one that it never loads
  const tests = pages.map(([f, { test }]) => [test, [f]]);
  tests[3][1].push('whole.js');
  const said = await covered(tests, 2, dir);
  assert.deepEqual(said.map((s) => s.status === 0), [true, false, false, true]);
  assert.deepEqual(said.map((s, i) => unseen(tests[i][1], s.out)), [[], [], [], ['whole.js']]);
  let [now, most] = [0, 0];
  for (const c of readFileSync(join(dir, 'log'), 'utf8')) { now += c === '+' ? 1 : -1; most = Math.max(most, now); }
  assert.ok(most <= 2, `${most} at once`);
  assert.deepEqual(await covered([], 4), []);
  rmSync(dir, { recursive: true, force: true });
  console.log('ok   the tests run side by side, each with its own answer');
}
{
  // a checkout that has not built the page's Rust says so, and how it is built
  const text = { 'test/a.test.mjs': "import './in.mjs';", 'test/in.mjs': "read('src/wasm/one.wasm');", 'test/b.test.mjs': '' };
  const ask = (asked, there) => unbuilt(asked, Object.keys(text), (f) => text[f], '#  src/wasm/one.wasm  x\ncp y src/wasm/one.wasm\ncp y src/wasm/two.wasm\n', there);
  assert.equal(ask(['test/a.test.mjs', 'test/b.test.mjs'], (f) => f.includes('one')), 'src/wasm/two.wasm: not built in this checkout, and 1 of the tests and benchmarks asked for read what is built. Build it with: scripts/native.sh --no-tests');
  assert.equal(ask(['test/a.test.mjs'], () => true), '');
  assert.equal(ask(['test/b.test.mjs'], () => false), '', 'nobody reads it');

  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wg-unbuilt-')));
  for (const d of ['src', 'test', 'bench', 'proofs']) mkdirSync(join(dir, d));
  cpSync(join(root, 'scripts'), join(dir, 'scripts'), { recursive: true });
  const put = { 'src/a.js': 'globalThis.a = 1;\n', 'test/a.test.mjs': "import '../src/a.js';\nimport { readFileSync } from 'node:fs';\nreadFileSync('src/wasm/rhai.wasm');\n",
    'bench/a.mjs': "import { readFileSync } from 'node:fs';\nreadFileSync('src/wasm/rhai.wasm'); // src/a.js\n", 'scripts/proven-baseline.json': '[]',
    'proofs/registry.json': JSON.stringify({ 'src/a.js': { test: 'test/a.test.mjs', bench: 'bench/a.mjs', proof: { none: 'nothing to prove' } } }) };
  for (const [f, t] of Object.entries(put)) writeFileSync(join(dir, f), t);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && !k.startsWith('SURFACE_')));
  assert.equal(spawnSync('git', ['init', '-q', dir], { env }).status, 0);
  const r = spawnSync(process.execPath, [join(dir, 'scripts/proven.mjs')], { cwd: dir, encoding: 'utf8', env: { ...env, NODE_V8_COVERAGE: '' } });
  rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /src\/wasm\/agdsp\.wasm, .*src\/wasm\/rhai\.wasm.*: not built in this checkout, .*Build it with: scripts\/native\.sh --no-tests/);
  assert.doesNotMatch(r.stderr + r.stdout, /ENOENT|past its bound|does not cover/);
  console.log('ok   what is not built is said, with the command that builds it');
}
{
  // a figure is what the code costs the processor: a busy machine adds nothing to it, and a slower code is refused
  let [at, k] = [0, 0];
  const RUNS = [900, 300, 500];
  assert.equal(await cost(() => { at += RUNS[Math.floor(k++ / 4)]; }, { rounds: 4, runs: 3, now: () => at }), 300, 'the least of the runs, for one call');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wg-figure-')));
  const bench = (of, ...args) => {
    writeFileSync(join(dir, 'a.mjs'), `import { cost, figure, judged } from ${JSON.stringify(new URL('../bench/measure.mjs', import.meta.url).href)};
      let sink = 0;
      const work = (n) => () => { for (let i = 0; i < n * 1e6; i += 1) sink += Math.sqrt(i); };
      const apart = () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); }; // as when others have the processor
      const usual = await cost(work(4));
      ${of}
      judged();
      if (!sink) throw new Error('nothing was computed');\n`);
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(dir, 'a.mjs'), ...args], { cwd: root, encoding: 'utf8' });
    assert.equal(stderr, '');
    return [status, stdout.split('\n').filter((l) => l.endsWith('  <- past its bound')).map((l) => l.split(':')[0])];
  };
  // a bound of four times what it costs; twice as slow as the bound allows is refused, by its name and no other's
  const all = "await figure('one', 4 * usual, work(4)); await figure('slow', 4 * usual, work(32)); await figure('apart', 40, apart, { unit: 'ms' });";
  assert.deepEqual(bench(all, '--check'), [1, ['slow']]);
  assert.deepEqual(bench(all), [0, ['slow']], 'without --check it only says so');
  assert.deepEqual(bench("await figure('one', 4 * usual, work(4));", '--check'), [0, []]);
  assert.deepEqual(bench("await figure('none', 1e9, () => {}, { runs: 0 }); await figure('no bound', undefined, work(1));", '--check'), [1, ['none', 'no bound']], 'a figure without a measurement or a bound holds nothing');
  rmSync(dir, { recursive: true, force: true });
  // and no benchmark of the page measures in a way of its own
  const own = [...new Set(Object.entries(JSON.parse(readFileSync(join(root, 'proofs/registry.json'), 'utf8'))).filter(([f]) => f.endsWith('.js')).map(([, r]) => r.bench))];
  for (const f of own) {
    const text = readFileSync(join(root, f), 'utf8');
    assert.match(text, /^import \{ figure, judged \} from '\.\/measure\.mjs';$/m, `${f} takes its figures with bench/measure.mjs`);
    assert.doesNotMatch(text, /performance\.now|hrtime|cpuUsage|Date\.now/, `${f} reads no clock of its own`);
  }
  assert.doesNotMatch(readFileSync(join(root, 'bench/measure.mjs'), 'utf8'), /process\.env/, 'no variable loosens a bound');
  console.log('ok   a figure is the processor\'s time: others take nothing from it, and a slower code is refused');
}
{
  const says = (code) => output(process.execPath, ['-e', code], {});
  assert.deepEqual(says("console.log('all')"), { said: 'all\n', wrong: null });
  assert.equal(says("console.log('a'); console.error('b'); process.exitCode = 1").wrong, 'a\nb');
  assert.equal(says('process.exitCode = 3').wrong, 'ended with 3');
  // past the limit by a little: the program ends well, and what it said is cut all the same (Node as the program ends too late for it)
  for (const more of [1, 5000]) assert.match(`${output('head', ['-c', String(1000 + more), '/dev/zero'], { maxBuffer: 1000 }).wrong}`, /ENOBUFS/);
  assert.match(output('/nonexistent/program', [], {}).wrong, /ENOENT/);
  console.log('ok   what a program says is taken whole or not at all');
}

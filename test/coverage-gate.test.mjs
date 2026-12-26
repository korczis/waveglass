// The coverage gate refuses what it must (rule project.new-code-tested): it is proven against
// the change it must refuse, not only run on the one it passes.
//
//   NODE_V8_COVERAGE=<dir> node test/coverage-gate.test.mjs   exit 0 every case held, 1 not
//
// Run under NODE_V8_COVERAGE, its child runs of the gate record the gate's own lines, which the
// gate's real run then judges (--node <dir>).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exemptions, changedLines, JUDGED, mergeBrowser, rustCoverage, wholePage } from '../scripts/coverage.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GATE = join(ROOT, 'scripts', 'coverage.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'wg-gate-'));
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const gate = (base, ...args) => spawnSync(process.execPath, [GATE, ...args],
  { cwd: ROOT, encoding: 'utf8', env: { ...process.env, COVERAGE_BASE: base } });
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
};

// The newest commit from whose parent on the page's code changed: a change of comments alone, or of a line with a reason, is not refused.
const page = readFileSync(join(ROOT, 'src/app.js'), 'utf8');
const { exempt: excused } = exemptions(page, false);
const code = page.split('\n').map((l, i) => !/^\s*(?:\/\/.*)?$/.test(l) && !excused.has(i + 1));
const base = git('log', '-50', '--format=%H^', '--', 'src/app.js').split('\n')
  .find((c) => [...(changedLines(c).get('src/app.js') || [])].some((n) => code[n - 1]));
const none = join(tmp, 'none.json');
writeFileSync(none, '{}');
const python = join(tmp, 'python.json');
writeFileSync(python, '{}');

check('a reading that is not there is refused, never a pass', () => {
  const r = gate(base, '--browser', join(tmp, 'absent.json'), '--python', python);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /no coverage reading for browser \(--browser .*absent\.json absent\)/);
});

check('a changed line of the page no test ran is refused, by file and line', () => {
  const r = gate(base, '--browser', none, '--python', python);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /missing src\/app\.js:\d+: never ran under the tests: /);
});

check('a changed Rust line no test ran is refused by file and line, and a file no reading holds is too', () => {
  const devices = git('log', '-1', '--format=%H', '--', 'native/devices.rs');
  const from = git('rev-parse', `${devices}^`);
  const changed = [...changedLines(from).get('native/devices.rs')];
  const lcov = (name, hits) => {
    const file = join(tmp, name);
    writeFileSync(file, `SF:${join(ROOT, 'native/devices.rs')}\n${changed.map((n) => `DA:${n},${hits}`).join('\n')}\nend_of_record\n`);
    return file;
  };
  const absent = gate(from, '--browser', none, '--python', python);
  assert.match(absent.stderr, /no coverage reading for rust \(native\/devices\.rs is not in a reading of --rust\)/);
  const unrun = lcov('unrun.lcov', 0);
  assert.match(gate(from, '--browser', none, '--python', python, '--rust', unrun).stderr, /missing native\/devices\.rs:\d+: never ran under the tests: /);
  assert.doesNotMatch(gate(from, '--browser', none, '--python', python, '--rust', unrun, '--rust', lcov('run.lcov', 1)).stderr, /native\/devices\.rs/);
  assert.equal(rustCoverage([unrun]).get('native/devices.rs').size, changed.length);
  const kind = (f) => (JUDGED.find((j) => j.test(f)) || {}).kind;
  assert.deepEqual(['native/abi.rs', 'native/server/mcp.rs', 'native/server/tests/mcp.rs', 'native/bench.rs', 'native/bench_receiver.rs', 'native/server/bench.rs'].map(kind),
    ['rust', 'rust', undefined, undefined, undefined, undefined]);
});

check('a changed server line no test ran is refused', () => {
  const server = git('log', '-1', '--format=%H', '--', 'server/fm.py');
  const r = gate(git('rev-parse', `${server}^`), '--browser', none, '--python', python);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no coverage reading for python \(server\/fm\.py is not in the reading\)|missing server\//);
});

check('a repository with no base to diff against is refused, never judged against nothing', () => {
  const repo = join(tmp, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  execFileSync('git', ['-C', repo, 'add', '.']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'one']);
  // a base that is no commit, no origin/main, no parent
  const r = spawnSync(process.execPath, [GATE], { cwd: repo, encoding: 'utf8',
    env: { ...process.env, COVERAGE_ROOT: repo, COVERAGE_BASE: 'deadbeef' } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /no base to measure the change from/);
});

check('every line reaches a reader that takes its time: the gate drains its output before it exits', () => {
  // CI runs 49582510764 and 49535571971 lost the tail of a 2,600-line refusal: process.exit()
  // dropped what the pipe still held. A reader that waits a second before reading must get it all.
  const from = git('rev-list', '--max-parents=0', 'HEAD').split('\n')[0]; // everything since the first commit: long whatever changed last
  const run = (sink) => spawnSync('sh', ['-c', `"${process.execPath}" "${GATE}" --browser "${none}" --python "${python}" 2>&1 >/dev/null ${sink}`],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, COVERAGE_BASE: from } }).stdout;
  const direct = run('');
  const slow = run('| (sleep 1; cat)');
  assert.ok(direct.split('\n').length > 1000, `a long refusal: ${direct.split('\n').length} lines`);
  assert.equal(slow.split('\n').length, direct.split('\n').length, 'a slow reader got every line');
  assert.match(slow, /no coverage reading for python \(server\/fm\.py is not in the reading\)/);
});

check('a changed server line the Python reading did not see run is refused, by file and line', () => {
  const server = git('log', '-1', '--format=%H', '--', 'server/fm.py');
  const from = git('rev-parse', `${server}^`);
  const lines = [...changedLines(from).get('server/fm.py')];
  const reading = join(tmp, 'python-fm.json');
  writeFileSync(reading, JSON.stringify({ 'server/fm.py': { executable: lines, executed: [] } }));
  const r = gate(from, '--browser', none, '--python', reading);
  assert.equal(r.status, 1);
  // CI (run 49535571971, attempt 1) once found no server/fm.py line in a long stderr, and
  // assert cuts its input at 10 000 characters, so say what was asked and what came back.
  assert.match(r.stderr, /missing server\/fm\.py:\d+: never ran under the tests: /,
    `asked ${lines.length} fm.py line(s) since ${from.slice(0, 12)} (${server.slice(0, 12)}); `
    + `the gate said: ${r.stdout.trim()}; its stderr names fm.py ${(r.stderr.match(/server\/fm\.py/g) || []).length} `
    + `time(s), ends: ${r.stderr.slice(-600)}`);
});

check('the change is read from git, line by line', () => {
  const lines = changedLines(base);
  assert.ok(lines.get('src/app.js') && lines.get('src/app.js').size > 0);
});

check('a marker without a reason is refused; one with a reason exempts its line or the next', () => {
  const { exempt, bad } = exemptions('a();\n// untested: because\nb();\nc(); // untested\nd(); // untested: why\n', false);
  assert.deepEqual(bad, [4]);
  assert.equal(exempt.get(3), 'because');
  assert.equal(exempt.get(5), 'why');
  const block = exemptions('// untested-begin: a block\nx();\n// untested-end\ny();\n// untested-begin: open\n', false);
  assert.equal(block.exempt.get(2), 'a block');
  assert.equal(block.exempt.has(4), false);
  assert.deepEqual(block.bad, [6], 'a block left open is refused (at the end of the file)');
  assert.deepEqual(exemptions('x()\n# untested-end\n', true).bad, [2], 'an end without a begin');
});

check('the page is judged whole: a line no browser ran, a file no page loads and a missing reading are refused', () => {
  const read = (f) => ({ 'src/a.js': 'a();\nb();\nc(); // untested: why\n', 'src/b.js': 'd(); // untested\n' })[f];
  const seen = { 'src/a.js': { covered: [1], uncovered: [2, 3] } };
  assert.deepEqual(wholePage(['src/a.js', 'src/b.js'], seen, read), { lines: 3, exempted: ['src/a.js:3: why'],
    missing: ['src/a.js:2: never ran in a browser: b();', 'src/b.js:1: an untested marker without a reason, or a block not closed', 'src/b.js: no page of the tests loads it'] });
  const empty = gate(base, '--whole', '--browser', none);
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /missing src\/app\.js: no page of the tests loads it/);
  assert.match(gate(base, '--whole').stderr, /no coverage reading for browser \(--browser\)/);
  assert.match(gate(base, '--whole', '--browser', join(tmp, 'absent.json')).stderr, /absent\.json/);
});

check('a script in a folder of src is judged like one beside it', () => {
  const kind = (file) => (JUDGED.find((j) => j.test(file)) || {}).kind;
  assert.equal(kind('src/app.js'), 'browser');
  assert.equal(kind('src/panels/log.js'), 'browser');
  assert.equal(kind('src/index.html'), undefined);
  assert.equal(kind('test/e2e.cjs'), undefined);
});

check('two readings merge: a line either ran is covered', () => {
  const a = join(tmp, 'a.json');
  const b = join(tmp, 'b.json');
  writeFileSync(a, JSON.stringify({ 'src/x.js': { covered: [1], uncovered: [2, 3] } }));
  writeFileSync(b, JSON.stringify({ 'src/x.js': { covered: [2], uncovered: [1, 3] } }));
  assert.deepEqual(mergeBrowser([a, b]), { 'src/x.js': { covered: [1, 2], uncovered: [3] } });
});

console.log(failures ? `coverage gate: ${failures} case(s) failed` : 'coverage gate: every case held');
process.exit(failures ? 1 : 0);

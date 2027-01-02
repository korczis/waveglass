// The readings of CI's parts (scripts/readings.mjs) against what they must refuse, and the shape of
// .github/workflows/ci.yml: one build, tested by every part, judged whole, then published.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { expected, jobs, judge, main } from '../scripts/readings.mjs';

const read = (f) => readFileSync(f, 'utf8');
const ci = jobs(read('.github/workflows/ci.yml'));
const want = expected(read('.github/workflows/ci.yml'), read);
const needs = (id) => ((/^ {4}needs: (.+)$/m.exec(ci.get(id)) || [, ''])[1].match(/[\w-]+/g) || []);

/** A folder with everything the parts leave, as the coverage job downloads it. */
function parts() {
  const dir = mkdtempSync(join(tmpdir(), 'wg-readings-'));
  for (const { job, files, node } of want) {
    mkdirSync(join(dir, `readings-${job}`, 'nodecov'), { recursive: true });
    for (const f of files) writeFileSync(join(dir, `readings-${job}`, f), '{}');
    if (node) writeFileSync(join(dir, `readings-${job}`, 'nodecov/coverage-1.json'), job);
  }
  return dir;
}

test('every reading of every part is put together, and the options name each line reading once', () => {
  const [dir, out] = [parts(), mkdtempSync(join(tmpdir(), 'wg-readings-'))];
  const r = spawnSync(process.execPath, ['scripts/readings.mjs', dir, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const files = want.flatMap((w) => w.files);
  const lines = files.filter((f) => !f.endsWith('.ui.json'));
  assert.equal(r.stdout.trim(), lines.map((f) => `--browser ${join(out, f)}`).join(' '));
  assert.deepEqual(readdirSync(out).sort(), [...files, 'nodecov'].sort());
  assert.deepEqual(readdirSync(join(out, 'nodecov')).sort(), want.filter((w) => w.node).map((w) => `${w.job}-coverage-1.json`).sort());
});
test('a missing job, suite or coverage of the scripts is refused by name, each one alone', () => {
  const out = mkdtempSync(join(tmpdir(), 'wg-readings-'));
  for (const { job, files, node } of want) {
    for (const gone of ['', ...files, ...(node ? ['nodecov/coverage-1.json'] : [])]) {
      const dir = parts();
      rmSync(join(dir, `readings-${job}`, gone), { recursive: true });
      assert.equal(main([dir, out]), 1, `${job} ${gone}`);
    }
  }
  assert.deepEqual(readdirSync(out), [], 'nothing is put together from less');
});
test('two jobs writing one reading, and a workflow without a suite, are refused', () => {
  const twice = [{ job: 'a', files: ['cov-x.json'] }, { job: 'b', files: ['cov-x.json'] }];
  assert.match(judge(twice, () => ['cov-x.json']).join(), /cov-x\.json: written by a and by b/);
  assert.match(judge([], () => []).join(), /names no browser suite/);
});
test('a suite that records no lines is asked for its controls alone', () => {
  const yml = '\njobs:\n  a:\n    steps:\n      - run: WG_COVERAGE=test/.out/cov-x.json node test/x.cjs --y\n  b:\n    steps: []\n';
  assert.deepEqual(expected(yml, () => ''), [{ job: 'a', files: ['cov-x.ui.json'], node: false }]);
  assert.deepEqual(expected(yml, () => "require('./browser-coverage.cjs')")[0].files, ['cov-x.ui.json', 'cov-x.json']);
});
test('a suite that records its lines through a helper of its own is asked for them, and helpers in a circle end', () => {
  const yml = '\njobs:\n  a:\n    steps:\n      - run: WG_COVERAGE=test/.out/cov-x.json node test/x.cjs\n';
  const asked = (texts) => expected(yml, (f) => texts[f])[0].files;
  const circle = { 'test/x.cjs': "require('./y.cjs')", 'test/y.cjs': "require('./x.cjs')" };
  assert.deepEqual(asked(circle), ['cov-x.ui.json']);
  assert.deepEqual(asked({ ...circle, 'test/y.cjs': "require('./x.cjs'); require('./browser-coverage.cjs')" }), ['cov-x.ui.json', 'cov-x.json']);
  // the suite's pages are opened by test/own-page.cjs, which records them
  const files = want.flatMap((w) => w.files);
  for (const f of ['cov-demo.json', 'cov-sim.json']) assert.ok(files.includes(f), `${f} is asked for`);
});
test('a reading that a job left and no gate would read is refused by name', () => {
  const left = (names) => judge([{ job: 'a', files: ['cov-x.ui.json'] }], () => names);
  assert.deepEqual(left(['cov-x.ui.json', 'audio-x.json', 'nodecov']), []);
  assert.deepEqual(left(['cov-x.ui.json', 'cov-x.json']), ['a: cov-x.json was left and no gate would read it']);
});
test('only the step that runs the script takes its job off the list, no comment or name that mentions it', () => {
  const names = (more) => expected(`\njobs:\n  a:\n    steps:\n${more}      - run: WG_COVERAGE=test/.out/cov-x.json node test/x.cjs\n`, () => '').map((w) => w.job);
  assert.deepEqual(names('      # scripts/readings.mjs asks for it; run: node scripts/readings.mjs a b\n'), ['a']);
  assert.deepEqual(names('      - name: run: node scripts/readings.mjs a b\n        run: true\n'), ['a']);
  assert.deepEqual(names('      - name: x\n        run: node scripts/readings.mjs a b\n'), []);
  assert.deepEqual(names('      - run: node scripts/readings.mjs a b\n'), []);
});
test('the jobs asked for are those that upload readings, and the suites those the workflow runs', () => {
  // read from the uploads and the commands themselves, not by the code under test
  const text = read('.github/workflows/ci.yml').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const all = (re) => [...text.matchAll(re)].map((m) => m[1]).sort();
  assert.deepEqual(want.map((w) => w.job).sort(), all(/^ {10}name: readings-([\w-]+)$/gm));
  assert.deepEqual(want.flatMap((w) => w.files).filter((f) => f.endsWith('.ui.json')).sort(), all(/\b(cov-[\w-]+)\.json node test\//g).map((n) => `${n}.ui.json`));
});
test('every step that names a reading or Node\'s coverage is one readings.mjs understands', () => {
  for (const { job, files, node } of want) {
    const text = ci.get(job);
    const suites = files.filter((f) => f.endsWith('.ui.json')).length;
    assert.equal(text.split('WG_COVERAGE=').length - 1, suites, `${job}: a WG_COVERAGE that is not test/.out/cov-<name>.json`);
    assert.match(text, new RegExp(`if: always\\(\\)\\n {8}with:\\n {10}name: readings-${job}\\n {10}path: test/\\.out/\\n`), `${job} keeps its readings`);
    if (node) assert.match(text, /cp -R "\$NODECOV" test\/\.out\/nodecov/, `${job} keeps Node's coverage`);
  }
});
test('CI builds once, every part tests that build, and it is published only when all of them passed', () => {
  const before = [...ci.keys()].filter((id) => id !== 'deploy' && !needs(id).includes('deploy'));
  const only = (re) => [...ci].filter(([, text]) => re.test(text)).map(([id]) => id);
  assert.deepEqual(only(/scripts\/native\.sh|scripts\/build\.mjs/), ['build']);
  assert.deepEqual(only(/actions\/upload-pages-artifact@/), ['build']);
  assert.deepEqual(only(/^ {10}name: built$/m), ['build'], 'one job hands the build on');
  assert.deepEqual(needs('deploy').sort(), before.sort(), 'the deploy needs every job');
  assert.deepEqual(needs('coverage').sort(), before.filter((id) => id !== 'coverage').sort(), 'the readings are of every job');
  for (const { job, files, node } of want) {
    if (job === 'build') continue;
    assert.deepEqual(needs(job), ['build'], job);
    assert.match(ci.get(job), /uses: \.\/\.github\/actions\/built\n/, `${job} reads the build`);
    assert.doesNotMatch(ci.get(job), /^ {4}(if|continue-on-error|strategy):/m, `${job} always runs`);
    assert.ok(files.length || node, `${job} leaves what it ran`);
  }
});
test('every test file runs in CI: by its name, or in the step that takes all the others from the folder', () => {
  const text = [...ci.values()].join('\n').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const step = 'others=$(for f in test/*.test.mjs; do grep -qF "node $f" .github/workflows/ci.yml || echo "$f"; done)';
  assert.ok(text.includes(step) && text.includes('NODE_V8_COVERAGE=$NODECOV node --test $others\n'), 'the step that runs them is there');
  // a name after `node` takes a file out of that step, so it must be a command that runs: in no comment, and alone on its line or after &&
  const named = (t) => [...t.matchAll(/node (test\/[\w-]+\.test\.mjs)/g)].map((m) => m[1]).sort();
  assert.deepEqual(named(read('.github/workflows/ci.yml')), named(text), 'a comment names one as if it ran');
  for (const l of text.split('\n').filter((l) => named(l).length)) assert.match(l, /^\s*(?:- run: |run: )?(?:(?:[A-Z_]\w*=\S+ )*node [\w./-]+(?: --?[\w-]+| [\w./-]+)*(?: && |$))+$/, l);
});
test('the production check fetches the page with every part it names, and refuses a page that names none', () => {
  const step = ci.get('verify').split(/^ {6}- /m).find((s) => s.includes('node test/radios.cjs --url'));
  const run = step.slice(step.indexOf('run: |\n') + 7).replace(/^ {10}/gm, '').replace(/\$\{\{ [\w.]+ \}\}/g, 'x');
  const go = (page, served) => {
    const dir = mkdtempSync(join(tmpdir(), 'wg-production-'));
    for (const d of ['bin', 'site', 'server/native']) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, 'server/native/waveglass'), '');
    for (const [name, text] of [['index.html', page], ...served.map((n) => [n, n])]) writeFileSync(join(dir, 'site', name), text);
    // curl: the last word is the address, the one after -o the file; node: notes that the suite began
    writeFileSync(join(dir, 'bin/curl'), '#!/bin/sh\nwhile [ $# -gt 1 ]; do [ "$1" = -o ] && out=$2; shift; done\nname=${1##*/}; cp "site/${name:-index.html}" "$out" 2>/dev/null || exit 22\n', { mode: 0o755 });
    writeFileSync(join(dir, 'bin/node'), '#!/bin/sh\n: > began\n', { mode: 0o755 });
    const r = spawnSync('bash', ['-e', '-c', run], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}` } });
    return { code: r.status, out: r.stdout, files: existsSync(join(dir, 'dist/app')) ? readdirSync(join(dir, 'dist/app')).sort() : [], began: existsSync(join(dir, 'began')) };
  };
  const page = "partOf('one.wasm'), partOf('two-2.wasm'), partOf('one.wasm')";
  assert.deepEqual(go(page, ['one.wasm', 'two-2.wasm']), { code: 0, out: '', files: ['index.html', 'one.wasm', 'two-2.wasm'], began: true });
  const none = go('a page', []);
  assert.deepEqual([none.code, none.out, none.began], [1, 'the published page names no .wasm\n', false]);
  const lost = go(page, ['one.wasm']);
  assert.deepEqual([lost.code !== 0, lost.began], [true, false], 'a part that is not served stops the check');
});

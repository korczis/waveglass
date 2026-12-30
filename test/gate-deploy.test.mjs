// The gate's deploy (scripts/gate-deploy.sh) against a git folder in place of the provider: what is pushed,
// that a second push stands on the first, and that a gate which answers from another commit is no success. And which
// commit it is (scripts/gate-due.sh): one whose run on main is green, and no other, whatever called for it.
//   node test/gate-deploy.test.mjs
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const COMMIT = 'c'.repeat(40);
const dir = mkdtempSync(join(tmpdir(), 'gate-deploy-'));
const git = (...args) => execFileSync('git', ['--git-dir', join(dir, 'provider'), ...args], { encoding: 'utf8' }).trim();
let served = COMMIT;
let away = 0; // so many questions get no answer of the gate's
const gate = createServer((_req, res) => { if (away > 0) { away -= 1; res.statusCode = 503; res.end(); } else res.end(JSON.stringify({ ok: true, revision: served })); });
await new Promise((r) => { gate.listen(0, '127.0.0.1', r); });
/** One deploy: its exit code and what it said. */
const deploy = (program, provider = join(dir, 'provider')) => new Promise((resolve) => {
  execFile(join(ROOT, 'scripts/gate-deploy.sh'), [join(dir, program)], { encoding: 'utf8', env: { ...process.env, WAVEGLASS_REVISION: COMMIT,
    GATE_REMOTE: provider, GATE_URL: `http://127.0.0.1:${gate.address().port}`, GATE_TRIES: '2', GATE_WAIT: '0' } },
  (e, out, err) => resolve({ code: e ? e.code : 0, out: out + err }));
});
try {
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', join(dir, 'provider')]);
  writeFileSync(join(dir, 'program'), `#!/bin/sh\n# ${COMMIT}\necho "WAVEGLASS_GATE_UPLINK is missing" >&2; exit 1\n`);
  writeFileSync(join(dir, 'older'), '#!/bin/sh\n');

  let r = await deploy('older');
  assert.equal(r.code, 1);
  assert.match(r.out, /was not built from c{40}/);

  r = await deploy('program');
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(git('ls-tree', '-r', '--format=%(objectmode) %(path)', 'main').split('\n'),
    ['100644 .buildpacks', '100644 Procfile', '100755 bin/compile', '100755 bin/detect', '100755 bin/release', '100755 waveglass']);

  // a provider that cannot be read is no empty one
  r = await deploy('program', join(dir, 'nowhere'));
  assert.equal(r.code, 1);
  assert.match(r.out, /repository cannot be read/);

  served = 'd'.repeat(40);
  r = await deploy('program'); // the weekly one: the same tree, a new commit on top
  assert.equal(r.code, 1);
  assert.match(r.out, /does not answer from c{40}/);
  assert.equal(git('rev-list', '--count', 'main'), '2');

  // the provider's hook takes a program that runs and refuses one that does not
  const slug = mkdtempSync(join(dir, 'slug-'));
  const compile = () => { try { execFileSync(join(ROOT, 'deploy/gate/bin/compile'), [slug], { env: { ...process.env, WAVEGLASS_GATE_UPLINK: 'set' } }); return true; } catch { return false; } };
  writeFileSync(join(slug, 'waveglass'), readFileSync(join(dir, 'program')));
  assert.equal(compile(), true);
  writeFileSync(join(slug, 'waveglass'), 'not a program');
  assert.equal(compile(), false);
  assert.match(execFileSync(join(ROOT, 'deploy/gate/bin/detect'), { encoding: 'utf8' }), /waveglass-gate/);

  // the page asks where the gate is put
  assert.match(JSON.parse(readFileSync(join(ROOT, 'server/remote.json'), 'utf8')).rendezvous, /^https:\/\/[^/]+$/);

  // ---- which commit, and whether it is due
  const tree = join(dir, 'tree');
  mkdirSync(join(tree, 'native/server'), { recursive: true });
  const at = (...args) => execFileSync('git', ['-C', tree, '-c', 'user.name=t', '-c', 'user.email=t', '-c', 'core.hooksPath=/dev/null', ...args], { encoding: 'utf8' }).trim();
  at('init', '-q', '-b', 'main');
  const commit = (file, text) => { writeFileSync(join(tree, file), text); at('add', '.'); at('commit', '-qm', file); return at('rev-parse', 'HEAD'); };
  const [first, page, server] = [commit('native/server/gate.rs', '1'), commit('page.js', '1'), commit('native/server/gate.rs', '2')];
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  // GitHub, as far as it is asked: the green runs of main, and the day
  const tool = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  tool('gh', 'case "$*" in "run list --workflow ci.yml --branch main --event push --status success "*) [ -s "$ASKED" ] || [ -z "$LATE" ] || GREEN=; echo x >> "$ASKED"; printf "%s\\n" $GREEN ;; *) exit 9 ;; esac');
  tool('date', 'echo "$DAY"');
  let late = '';
  let told = '';
  let put = ''; // the workflow's own file, where it gives one
  const due = (green, day, ...how) => new Promise((resolve) => {
    writeFileSync(join(dir, 'asked'), '');
    execFile(join(ROOT, 'scripts/gate-due.sh'), how, { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_OUTPUT: put, GREEN: green.join(' '), DAY: String(day), LATE: late, ASKED: join(dir, 'asked'), GATE_WAIT: '0',
      GATE_REPOSITORY: tree, GATE_URL: `http://127.0.0.1:${gate.address().port}` } }, (e, out, err) => { told = out + err; if (put) out = readFileSync(put, 'utf8'); resolve([e ? e.code : 0, (/^commit=(.*)$/m.exec(out) || [])[1], /^yes=1$/m.test(out)]); });
  });
  served = first;
  assert.deepEqual(await due([page, first], 2, 'push', server), [1, undefined, false], 'a commit whose run is not green is never deployed');
  assert.deepEqual(await due([server, page, first], 2, 'push', server), [0, server, true], `the server changed: ${told}`);
  // a program's output may be a socket, which Linux opens by no path: this test was red there and green on a Mac
  assert.ok(!readFileSync(join(ROOT, 'scripts/gate-due.sh'), 'utf8').includes('/dev/stdout'));
  put = join(dir, 'output');
  writeFileSync(put, 'before=1\n');
  assert.deepEqual(await due([server, page, first], 2, 'push', server), [0, server, true], told);
  assert.equal(readFileSync(put, 'utf8'), `before=1\ncommit=${server}\nyes=1\n`, 'beside what other steps have written');
  put = '';
  late = 'yes';
  assert.deepEqual(await due([server, first], 2, 'push', server), [0, server, true], 'a run that is not in the list at first is asked for again');
  late = '';
  assert.deepEqual(await due([page, first], 2, 'push', page), [0, undefined, false], 'nothing of the gate changed');
  assert.ok(told.includes(`${server} changes the gate and waits: its run on main is not green`), told);
  served = server;
  assert.deepEqual(await due([server], 2, 'push', server), [0, undefined, false], 'it is there already');
  assert.ok(!told.includes('waits'), told);
  away = 6;
  assert.deepEqual(await due([server], 2, 'push', server), [0, undefined, false], 'a gate that is being replaced is asked again');
  away = 7;
  assert.deepEqual(await due([server], 2, 'push', server), [0, server, true], 'and one that stays away is put there');
  for (const way of [['push', page], ['day'], ['hand']]) assert.deepEqual(await due([page, first], 1, ...way), [0, undefined, false], `${way[0]}: the gate that answers is newer`);
  for (const way of [['day'], ['hand']]) assert.deepEqual(await due([server], 1, ...way), [0, server, true], `${way[0]}: the same one again`);
  served = 'd'.repeat(40);
  assert.deepEqual(await due([page], 2, 'push', page), [0, page, true], 'nobody knows what answers there');
  for (const all of [[server, page, first], [first, page, server]]) { // an old run repeated is the last in time
    assert.deepEqual(await due(all, 2, 'push', first), [0, undefined, false], 'an old one is not put there because nobody answers');
    assert.deepEqual(await due(all, 2, 'hand'), [0, server, true], 'the newest is the one that has the others');
  }
  assert.deepEqual(await due([page, first], 1, 'day'), [0, page, true], 'the newest green one, on Monday');
  served = first;
  assert.deepEqual(await due([page, first], 2, 'day'), [0, undefined, false], 'on another day only what changed');
  assert.deepEqual(await due([server, page, first], 2, 'day'), [0, server, true], 'so a deploy that was lost is made up for');
  assert.deepEqual(await due([page, first], 2, 'hand'), [0, page, true], 'by hand, the newest green one too');
  assert.deepEqual(await due([], 1, 'day'), [1, undefined, false], 'none is green');
  assert.equal((await due([page], 1, 'now'))[0], 2);

  // the workflow asks it, and nothing starts a deploy past it
  const flow = readFileSync(join(ROOT, '.github/workflows/gate.yml'), 'utf8');
  const [, name] = /^name: (.+)$/m.exec(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  const on = flow.slice(flow.indexOf('\non:'), flow.indexOf('\npermissions:'));
  assert.deepEqual([...on.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]), ['workflow_run', 'pull_request', 'schedule', 'workflow_dispatch'], 'no push deploys by itself');
  assert.ok(on.includes(`workflows: [${name}]`), 'it waits for the run that has the tests');
  const job = flow.slice(flow.indexOf('\n  deploy:'), flow.indexOf('\n  check:'));
  for (const held of ["github.event_name != 'pull_request'", "workflow_run.conclusion == 'success'", "workflow_run.event == 'push'", 'head_repository.full_name == github.repository']) assert.ok(job.includes(held), held);
  assert.ok(!/^concurrency:/m.test(flow) && /\n {4}concurrency:\n {6}group: gate-deploy\n {6}cancel-in-progress: false\n/.test(job), 'a run that deploys nothing takes no place in the line');
  const [, ...steps] = job.split(/\n {6}- /);
  const asks = steps.findIndex((s) => s.includes('id: due'));
  assert.ok(asks > 0 && steps.length > asks + 3);
  for (const step of steps.slice(asks + 1)) assert.match(step, /\n {8}if: steps\.due\.outputs\.yes(\n|$)/, step);
  assert.ok(!job.includes('github.sha') && steps[asks + 1].includes('git checkout --detach'), 'it is that commit that is built');
  console.log('gate-deploy: ok');
} finally {
  gate.close();
  rmSync(dir, { recursive: true, force: true });
}

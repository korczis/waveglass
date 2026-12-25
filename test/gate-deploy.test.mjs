// The gate's deploy (scripts/gate-deploy.sh) against a git folder in place of the provider: what is pushed,
// that a second push stands on the first, and that a gate which answers from another commit is no success.
//   node test/gate-deploy.test.mjs
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const COMMIT = 'c'.repeat(40);
const dir = mkdtempSync(join(tmpdir(), 'gate-deploy-'));
const git = (...args) => execFileSync('git', ['--git-dir', join(dir, 'provider'), ...args], { encoding: 'utf8' }).trim();
let served = COMMIT;
const gate = createServer((_req, res) => res.end(JSON.stringify({ ok: true, revision: served })));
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
  console.log('gate-deploy: ok');
} finally {
  gate.close();
  rmSync(dir, { recursive: true, force: true });
}

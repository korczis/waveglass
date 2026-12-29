// The release script (scripts/release.mjs), replayed: what it publishes, what it keeps, what it
// refuses, and the record it writes from the archive a reader downloads.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../scripts/existence.mjs';
import { RECORDS, main, publish, records, shell, version } from '../scripts/release.mjs';

const test = (name, fn) => { fn(); console.log(`ok   ${name}`); };
const SHA = 'a'.repeat(40);

/** A tree that declares `v`, with one stable feature and no record. */
function tree(v = '1.2.0', crate = v) {
  const dir = mkdtempSync(join(tmpdir(), 'wg-rel-test-'));
  for (const d of ['native', RECORDS, '.ai/repo/features']) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: v }));
  writeFileSync(join(dir, 'native/Cargo.toml'), `[package]\nname = "x"\nversion = "${crate}"\n`);
  cpSync(join(ROOT, '.ai/repo/features/receiver.md'), join(dir, '.ai/repo/features/receiver.md'));
  return dir;
}

/** GitHub and git, replayed; `calls` is what was asked, `assets` what the release holds. */
function forge({ tagged = '', exists = false, verdict = 'success', served = SHA, broken = '' } = {}) {
  const f = { calls: [], assets: {}, notes: '', exists };
  f.run = (argv) => {
    const line = argv.join(' ');
    f.calls.push(line);
    const at = (flag) => argv[argv.indexOf(flag) + 1];
    const ok = (stdout = '') => ({ status: 0, stdout });
    if (broken && line.startsWith(broken)) return { status: 1, stdout: '' };
    if (line.startsWith('git ls-remote')) return ok(tagged && `${tagged}\trefs/tags/v1.2.0\n`);
    if (line.startsWith('curl')) return ok(`${served}\n`);
    if (line.includes('/jobs')) {
      const jobs = ['success', verdict].map((conclusion, i) => ({ name: `Verify production${i ? ' (part)' : ''}`, status: 'completed', conclusion }));
      return ok(spawnSync('jq', ['-r', at('--jq')], { input: JSON.stringify({ jobs }), encoding: 'utf8' }).stdout);
    }
    if (line.startsWith('gh api')) return ok('7\n');
    if (line.startsWith('gh release create')) { f.exists = true; f.notes = readFileSync(at('--notes-file'), 'utf8'); return ok(); }
    if (line.startsWith('gh release upload')) { f.assets[argv[4].split('/').pop()] = readFileSync(argv[4]); return ok(); }
    if (line.startsWith('gh release download')) { writeFileSync(join(at('-D'), at('-p')), f.assets[at('-p')]); return ok(); }
    if (line.startsWith('gh run download')) { writeFileSync(join(at('-D'), 'artifact.tar'), 'the deployed site'); return ok(); }
    if (!f.exists) return { status: 1, stdout: '' };
    return ok(JSON.stringify({ publishedAt: '2026-12-24T18:20:47Z', assets: Object.keys(f.assets).map((name) => ({ name })) }));
  };
  return f;
}
const quiet = () => {};

test('a release is what production serves: its notes, the deployed archive and the record read back', () => {
  const dir = tree();
  const f = forge();
  assert.equal(publish(f.run, dir, quiet), `${RECORDS}/v1.2.0.yaml`);
  assert.ok(f.calls.some((c) => c.startsWith(`gh release create v1.2.0 -R korczis/waveglass --target ${SHA}`)));
  assert.match(f.notes, /## What it does not do/);
  const bytes = f.assets['waveglass-site-v1.2.0.tar.gz'];
  assert.equal(gunzipSync(bytes).toString(), 'the deployed site');
  const [r] = records(dir);
  assert.deepEqual([r.version, r.commit, r.sha256, Number(r.size)],
    ['1.2.0', SHA, createHash('sha256').update(bytes).digest('hex'), bytes.length]);
  // again: recorded, so nothing is asked
  const again = forge();
  publish(again.run, dir, quiet);
  assert.deepEqual(again.calls, []);
});

test('what exists is kept: a tagged release gets only what it lacks, at the commit its tag names', () => {
  const dir = tree();
  const f = forge({ tagged: 'b'.repeat(40), exists: true });
  f.assets['waveglass-site-v1.2.0.tar.gz'] = Buffer.from('published before');
  publish(f.run, dir, quiet);
  assert.ok(!f.calls.some((c) => /curl|release create|release upload|run download/.test(c)), f.calls.join('\n'));
  assert.equal(records(dir)[0].commit, 'b'.repeat(40));
});

test('nothing unverified is released, and a refusal names its cause', () => {
  const says = (f, dir = tree()) => { let line = ''; assert.equal(main(['publish'], f.run, dir, (l) => { line = l; }), 1); return line; };
  const unverified = forge({ verdict: 'failure' });
  assert.match(says(unverified), /no run verified a{40} on production/);
  assert.ok(!unverified.calls.some((c) => c.startsWith('gh release')), 'the forge was not touched');
  assert.match(says(forge({ served: '<html>' })), /<html> is no commit/);
  assert.match(says(forge({ broken: 'gh run download' })), /the deployed artifact is gone \(gh run download exited 1\)/);
  assert.match(says(forge(), tree('1.2.0', '1.1.0')), /package.json declares 1.2.0, native\/Cargo.toml 1.1.0/);
});

test('records are ordered by version, and one that breaks its shape is refused', () => {
  const dir = tree();
  publish(forge().run, dir, quiet);
  const text = readFileSync(join(dir, RECORDS, 'v1.2.0.yaml'), 'utf8');
  const put = (n, t) => writeFileSync(join(dir, RECORDS, n), t);
  put('v1.10.0.yaml', text.replaceAll('1.2.0', '1.10.0'));
  assert.deepEqual(records(dir).map((r) => r.tag), ['v1.10.0', 'v1.2.0']);
  put('v9.0.0.yaml', text);
  assert.throws(() => records(dir), /v9.0.0.yaml: it records v1.2.0/);
  put('v9.0.0.yaml', text.replace(/commit: .*/, 'commit: main'));
  assert.throws(() => records(dir), /commit is main/);
  put('v9.0.0.yaml', text.replace(/ +size: .*\n/, ''));
  assert.throws(() => records(dir), /size is missing/);
  rmSync(join(dir, RECORDS), { recursive: true });
  assert.deepEqual(records(dir), []);
});

test('the command: a check of this tree, a usage line for anything else', () => {
  const cli = (...a) => spawnSync('node', [join(ROOT, 'scripts/release.mjs'), ...a], { encoding: 'utf8' });
  const ok = cli('--check');
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, new RegExp(`release: ${version()} declared, ${records().length} record\\(s\\) hold`));
  assert.equal(cli().status, 2);
  assert.match(shell(['git', '--version']).stdout, /^git version/);
  assert.deepEqual(shell(['false']), { status: 1, stdout: '' });
  // a recorded version is answered without the network
  const recorded = records().some((r) => r.version === version());
  if (recorded) assert.match(cli('publish').stdout, /is published and recorded/);
});

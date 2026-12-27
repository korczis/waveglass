// `just key` prints the owner's key from the Keychain. A stand-in for `security` answers here, so no
// test reads a real key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const service = read('justfile').match(/^key_service := .*'([^']+)'\)$/m)?.[1];
const recipe = read('justfile').match(/^key:\n {4}@(.+)$/m)?.[1];

/** The recipe's own line, run with a `security` that knows one entry. */
function key(name) {
  const dir = mkdtempSync(path.join(tmpdir(), 'waveglass-key-'));
  try {
    writeFileSync(path.join(dir, 'security'),
      `#!/bin/sh\n[ "$*" = "find-generic-password -s ${service} -w" ] || exit 44\necho not-a-real-key\n`);
    chmodSync(path.join(dir, 'security'), 0o755);
    return spawnSync('sh', ['-c', recipe.replaceAll('{{ key_service }}', name)],
      { encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test('the key is printed alone, so it can be piped', () => {
  const said = key(service);
  assert.equal(said.status, 0, said.stderr);
  assert.equal(said.stdout, 'not-a-real-key\n');
});

test('an entry that is not there is named, and the command fails', () => {
  const said = key('nobody.waveglass.key');
  assert.equal(said.status, 1);
  assert.equal(said.stdout, '');
  assert.match(said.stderr, /nobody\.waveglass\.key.*README/);
});

test('the README stores, loads and prints the entry the command reads', () => {
  const readme = read('README.md');
  assert.ok(readme.includes(`add-generic-password -U -a "$USER" -s ${service} -w\n`));
  assert.ok(readme.includes(
    `export WAVEGLASS_REMOTE_KEY="$(security find-generic-password -s ${service} -w)"`));
  assert.match(readme, /^just key /m);
});

test('git ignores the files that load it', () => {
  const ignored = read('.gitignore').split('\n');
  for (const file of ['.envrc', '.envrc.local']) assert.ok(ignored.includes(file), file);
});

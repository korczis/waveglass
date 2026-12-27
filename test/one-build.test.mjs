// One build of a checkout at a time (scripts/one-build.mjs), every line and branch.
// Run: node --test test/one-build.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { alone, running } from '../scripts/one-build.mjs';

const dir = mkdtempSync(join(tmpdir(), 'one-build-'));
after(() => rmSync(dir, { recursive: true }));

test('the first build takes the checkout, a second is refused by name, and the end gives it back', () => {
  const file = join(dir, 'cache/build.lock');
  let end;
  alone(file, { exit: (fn) => { end = fn; } });
  assert.equal(readFileSync(file, 'utf8'), String(process.pid));
  assert.throws(() => alone(file), { message: `a build of this checkout runs already (process ${process.pid}): wait for it, or delete ${file} when that process is no build` });
  end();
  assert.equal(existsSync(file), false);
});
test('a file left by a killed build is taken over, and one that says nothing too', () => {
  const file = join(dir, 'left.lock');
  for (const left of ['4242', '']) {
    writeFileSync(file, left);
    alone(file, { pid: 7, alive: (pid) => left === '' && running(pid), exit() {} });
    assert.equal(readFileSync(file, 'utf8'), '7');
  }
});
test('another error than a taken file is told as it is', () => {
  mkdirSync(join(dir, 'taken'));
  assert.throws(() => alone(join(dir, 'taken/x\0y')), /null bytes/);
});
test('a process of another user runs, one that is gone does not', () => {
  const fails = (code) => () => { throw Object.assign(new Error(code), { code }); };
  assert.deepEqual([running(process.pid), running(5, fails('EPERM')), running(5, fails('ESRCH')), running(0), running(NaN)], [true, true, false, false, false]);
});
test('a process that ends gives it back by itself', () => {
  const file = join(dir, 'real.lock');
  const module = fileURLToPath(new URL('../scripts/one-build.mjs', import.meta.url));
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { alone } from ${JSON.stringify(module)}; import { existsSync } from 'node:fs'; alone(${JSON.stringify(file)}); console.log(existsSync(${JSON.stringify(file)}));`], { encoding: 'utf8' });
  assert.deepEqual([r.stdout.trim(), existsSync(file)], ['true', false], r.stderr);
});

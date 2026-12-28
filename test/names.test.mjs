// Every name a browser suite uses is defined: a step that calls what nobody defines fails only in a browser, and
// leaves the page as it was for the steps after it. TypeScript reads test/*.cjs, no browser starts.
// Run: node --test test/names.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// Node's, a Worker's, Web Serial's, and what the page's own libraries define
const KNOWN = ['process', 'require', 'module', 'exports', 'Buffer', '__dirname', '__filename', 'importScripts', 'Serial', 'echarts', 'maplibregl', 'Alpine'];
/** `file:line: name` of each name in `files` that nothing defines. */
function undefinedNames(files) {
  const { stdout, status } = spawnSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '--ignoreConfig', '--allowJs', '--checkJs', '--noEmit',
    '--target', 'es2023', '--lib', 'es2023,dom,dom.iterable', '--module', 'preserve', ...files], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.ok(status !== null && !/error TS5\d\d\d:/.test(stdout), stdout.slice(0, 500));
  // no such name; no value in scope for { name }; used before it is made
  return [...stdout.matchAll(/^(\S+)\((\d+),\d+\): error TS(?:2304|2552|2591|2580|18004|2448): [^']*'([^']+)'/gm)]
    .filter(([, file, , name]) => !/node_modules\//.test(file) && !name.startsWith('node:') && !KNOWN.includes(name)).map(([, file, line, name]) => `${file}:${line}: ${name}`);
}
test('every name in the browser suites is defined', () => {
  const files = readdirSync(join(ROOT, 'test')).filter((f) => f.endsWith('.cjs')).map((f) => `test/${f}`);
  assert.ok(files.includes('test/e2e.cjs'));
  assert.deepEqual(undefinedNames(files), []);
});
test('one that is not is told, with its line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'names-'));
  try {
    const file = join(dir, 'a.cjs');
    writeFileSync(file, 'const page = require(\'node:fs\');\nconst step = async () => {\n  await selector(page);\n  return { gone };\n};\nstep();\n');
    assert.deepEqual(undefinedNames([file]).map((x) => x.split(':').slice(1).join(':')), ['3: selector', '4: gone']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Every package this public repository installs resolves from a public registry. A machine-local
// npm mirror can write its private host into yarn.lock (korczis/sig, 2026-12-15), and CI could not
// reach it; this test refuses any `resolved` URL outside registry.yarnpkg.com and registry.npmjs.org.
// Install with `yarn add <pkg> --registry https://registry.yarnpkg.com`.
//
//   node test/lockfiles.test.mjs   exit 0 every lockfile is public, 1 not
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCKFILES = ['yarn.lock'];
const PUBLIC = /^https:\/\/registry\.(yarnpkg\.com|npmjs\.org)\//;

/** The `resolved` URLs of a yarn v1 lockfile that name no public registry. */
export function foreignResolved(text) {
  return [...text.matchAll(/^\s*resolved "([^"]+)"/gm)].map((m) => m[1]).filter((url) => !PUBLIC.test(url));
}

const cases = [
  ['a lockfile entry on a private host is refused, a public one passes', () => {
    const planted = 'alpinejs@3:\n  resolved "https://mirror.internal:9453/npm/alpinejs/-/a.tgz#00"\n';
    assert.equal(foreignResolved(planted).length, 1);
    assert.deepEqual(foreignResolved('  resolved "https://registry.yarnpkg.com/a/-/a.tgz#00"\n'), []);
    assert.deepEqual(foreignResolved('  resolved "https://registry.npmjs.org/a/-/a.tgz#00"\n'), []);
  }],
  ...LOCKFILES.map((file) => [`${file} resolves every package from a public registry`, () => {
    const path = join(ROOT, file);
    assert.ok(existsSync(path), `${file} exists`);
    const text = readFileSync(path, 'utf8');
    assert.ok(/^\s*resolved "/m.test(text), `${file} has resolved entries`);
    const foreign = foreignResolved(text);
    // The URL itself is not printed: a private host must not reach a public CI log either.
    assert.equal(foreign.length, 0, `${file}: ${foreign.length} entries resolve outside the public registries`);
  }]),
];

let failures = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
}
console.log(failures ? `lockfiles: ${failures} failed` : `lockfiles: all ${cases.length} passed`);
process.exit(failures ? 1 : 0);

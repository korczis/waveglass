// The release notes say what the registry says and nothing more.
//
//   NODE_V8_COVERAGE=<dir> node test/release-notes.test.mjs   exit 0 every case held, 1 not
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT, features } from '../scripts/existence.mjs';
import { SITE, notes, section } from '../scripts/release-notes.mjs';

let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
};
const record = (id, status, text, short = `The ${id}`) => ({
  meta: { id, status, title: `Title of ${id}`, short_title: short, headline: `Do ${id}.` }, text,
});

check('a section ends at the next one, and a missing one is empty', () => {
  const text = '# x\n\n## What it does\n\nIt\nworks.\n\n## Evidence\n\n- test: a';
  assert.equal(section(text, 'What it does'), 'It works.');
  assert.equal(section(text, 'Evidence'), '- test: a');
  assert.equal(section(text, 'What it does not do'), '');
});
check('a draft is not released, a limit is stated, and a feature without one is not listed there', () => {
  const md = notes([record('a', 'stable', '## What it does not do\n\nIt never sends.\n'),
    record('b', 'stable', '', ''), record('c', 'draft', '')], 'https://x.test/');
  assert.ok(md.includes('- **[The a](https://x.test/features/a/)**: Do a.'));
  assert.ok(md.includes('- **[The a](https://x.test/features/a/)**: It never sends.'));
  assert.equal(md.split('[Title of b]').length, 2);
  assert.ok(!md.includes('features/c/'));
});
check('a registry with nothing stable is refused', () => {
  assert.throws(() => notes([record('c', 'draft', '')]), /nothing to release/);
});
check('the command prints every stable feature of this repository, at the site it is given', () => {
  const run = (...args) => execFileSync(process.execPath, [join(ROOT, 'scripts/release-notes.mjs'), ...args],
    { encoding: 'utf8' });
  const md = run();
  for (const f of features().filter((x) => x.meta.status === 'stable')) {
    assert.ok(md.includes(`${SITE}features/${f.meta.id}/`), f.meta.id);
  }
  assert.ok(run('--site', 'https://y.test/').includes('(https://y.test/app/)'));
});

process.exit(failures ? 1 : 0);

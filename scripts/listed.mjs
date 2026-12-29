// The files of a folder that git has: committed, or staged for the next commit. What is written into a
// committed or published file is made from these alone, so a private record that lies in a checkout and was
// never added (another radio's drivers/*.json, a guide in work) cannot reach the public repository or the
// site. A file left out is named on stderr, never passed over in silence. A tree that is no git checkout
// (an archive, a test's fixture) has no such difference and is read as it lies.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const told = new Set();

/** The files under `dir` of the checkout `root`, by their paths within `dir`, in order; of those left out, the ones that fit `of` are named. */
export function listed(root, dir, of = /\.\w+$/) {
  const at = join(root, dir);
  if (!existsSync(at)) return [];
  if (!existsSync(join(root, '.git'))) return readdirSync(at, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => join(e.parentPath, e.name).slice(join(at, '/').length)).sort();
  const git = (...kind) => execFileSync('git', ['ls-files', '-z', ...kind], { cwd: at, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean);
  for (const f of git('--others', '--exclude-standard').map((n) => join(dir, n)).filter((n) => of.test(n))) {
    if (!told.has(join(root, f))) console.error(`left out: ${f} is not in git: git add it if it belongs to the repository`);
    told.add(join(root, f));
  }
  return [...new Set(git('--cached'))].filter((n) => existsSync(join(at, n))).sort();
}

/** The same without what lies in folders below. */
export const beside = (root, dir) => listed(root, dir).filter((n) => !n.includes('/'));

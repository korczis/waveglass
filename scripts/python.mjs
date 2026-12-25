// No new Python (rule project.no-new-python): the server, its tools and their tests move to Rust and
// Rhai, so a Python file this repository does not list already is refused, and a file that was ported
// leaves the list. The list is scripts/python-baseline.json, judged as the other shrink-only
// baselines are (scripts/surface-baseline.mjs).
//
//   node scripts/python.mjs [--root <dir>]     exit 0 no new Python, 1 refused
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atBase, judge, readBaseline, report } from './surface-baseline.mjs';

const BASELINE = 'scripts/python-baseline.json';
const CHECK = 'python-file';

/** The Python files of a tree: by their name, or by the interpreter their first line asks for. */
export function pythonFiles(root) {
  const list = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return [...new Set(list.split('\0'))].filter((f) => f && statSync(join(root, f), { throwIfNoEntry: false })?.isFile()).filter((f) => {
    if (/\.pyw?$/.test(f)) return true;
    return !/\.[a-z0-9]+$/i.test(f) && /^#!.*python/.test(readFileSync(join(root, f), 'latin1').split('\n', 1)[0]);
  }).sort();
}

export function main(argv, env = process.env) {
  const i = argv.indexOf('--root');
  const root = i >= 0 ? argv[i + 1] : join(dirname(fileURLToPath(import.meta.url)), '..');
  const files = pythonFiles(root);
  const lines = files.reduce((n, f) => n + readFileSync(join(root, f), 'utf8').split('\n').length - 1, 0);
  const { entries, errors } = readBaseline(root, BASELINE);
  const base = atBase(root, BASELINE, 'scripts/python.mjs', env);
  const verdict = judge({ findings: files.map((finding) => ({ check: CHECK, finding })), judged: new Set([CHECK]), entries, errors,
    before: base.entries, sourceAtBase: base.source, file: BASELINE });
  console.log(`python: ${files.length} file(s), ${lines} line(s) still to port`);
  return report('python', { ...verdict, tolerated: [] }, base.note);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

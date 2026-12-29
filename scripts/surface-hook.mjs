// The surface gates on every commit and push, by hook (rule fleet.public-surfaces-stay-modern,
// item 6). .githooks/pre-commit and .githooks/pre-push call it after Majordomus's own check.
// Which gates run is declared once, in .ai/repo/ci/gates.yaml: a gate whose `stage` names the
// hook runs its `runs`, the same command CI and `majordomus finish` run, when the change touches
// a path of a class that names the gate.
//
//   node scripts/surface-hook.mjs pre-commit           the staged paths
//   node scripts/surface-hook.mjs pre-push [<remote>]  the paths of the commits pushed (git's ref
//                                                      lines on stdin)
//   node scripts/surface-hook.mjs wired                do commits and pushes here run .githooks/ at all?
//
// Before the gates, pre-commit rewrites what is derived and mechanical: the README's figures and
// regions (scripts/figures.mjs). A stale one is rewritten in the work tree and the commit
// refused until it is staged too. Exit: 0 pass, 1 refused, 2 usage.
//
// A clone that was never told `git config core.hooksPath .githooks` runs none of this and says nothing
// (found 2026-12-27: no surface gate had run on any commit or push of this clone), so `majordomus finish`
// asks `wired` (gate hooks-wired). CI makes no commit or push of its own and does not ask.
import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ZERO = /^0+$/;

/** The subset of YAML gates.yaml is written in: two lists of maps (gates, classes) whose values
 * are scalars or flow lists ([a, 'b']). Comments and other keys are passed over. */
export function readModel(text) {
  const model = { gates: [], classes: [] };
  let list = null;
  let item = null;
  const scalar = (v) => v.trim().replace(/^(['"])(.*)\1$/, '$2');
  const value = (v) => {
    const t = v.replace(/\s+#.*$/, '').trim();
    return t.startsWith('[') ? t.slice(1, -1).split(',').map(scalar).filter(Boolean) : scalar(t);
  };
  for (const line of text.split('\n')) {
    const top = /^([a-z]+):/.exec(line);
    if (top) { list = model[top[1]] || null; item = null; continue; }
    const m = /^ {2}(- )? {0,2}([a-z-]+):\s*(.*)$/.exec(line);
    if (!list || !m) continue;
    if (m[1]) { item = {}; list.push(item); }
    if (item) item[m[2]] = value(m[3]);
  }
  return model;
}

/** A git pathspec glob of the model (`*` within a segment, `**` any depth) as a RegExp. */
export function glob(pattern) {
  const re = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\/?|\*/g, (s) => (s === '*' ? '[^/]*' : '.*'));
  return new RegExp(`^${re}$`);
}

/** The gates of a hook stage that the changed paths select. */
export function selected(model, stage, changed) {
  return model.gates.filter((g) => [].concat(g.stage || []).includes(stage)
    && model.classes.some((c) => [].concat(c.gates || []).includes(g.id)
      && changed.some((p) => [].concat(c.paths || []).some((x) => glob(x).test(p)))));
}

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  .split('\n').filter(Boolean);

/** Why git runs no hook of `root`'s .githooks/, or null when it runs them. */
export function unwired(root) {
  const asked = git(root, ['rev-parse', '--git-path', 'hooks'])[0];
  const real = (p) => { try { return realpathSync(p); } catch { return p; } };
  if (real(resolve(root, asked)) !== real(join(root, '.githooks'))) {
    return `git runs the hooks of ${asked}, not .githooks: run git config core.hooksPath .githooks`;
  }
  for (const h of ['pre-commit', 'pre-push']) {
    try { accessSync(join(root, '.githooks', h), constants.X_OK); } catch { return `.githooks/${h} is missing or not executable, so git passes it over`; }
  }
  return null;
}

/** The paths the pushed commits touch, from git's pre-push lines. */
export function pushedPaths(root, lines, remote) {
  const paths = new Set();
  for (const line of lines.split('\n').filter(Boolean)) {
    const [, local, , remoteSha] = line.split(' ');
    if (ZERO.test(local)) continue; // a deletion pushes no commit
    const known = !ZERO.test(remoteSha)
      && spawnSync('git', ['cat-file', '-e', `${remoteSha}^{commit}`], { cwd: root }).status === 0;
    const range = known ? [`${remoteSha}..${local}`] : [local, '--not', `--remotes=${remote}`];
    for (const p of git(root, ['log', '--name-only', '--format=', ...range])) paths.add(p);
  }
  return [...paths];
}

// a gate is told which hook asks: before a commit no message is written yet (scripts/markdown.mjs)
const sh = (root, command, stage) => spawnSync('sh', ['-c', command], { cwd: root, stdio: 'inherit', env: { ...process.env, SURFACE_STAGE: stage } }).status;

export function main(argv, { root = ROOT, stdin = '', run = sh } = {}) {
  const [stage, remote = 'origin'] = argv;
  if (stage === 'wired') {
    const why = unwired(root);
    console.log(`surface-hook: ${why || 'commits and pushes here run .githooks/'}`);
    return why ? 1 : 0;
  }
  if (stage !== 'pre-commit' && stage !== 'pre-push') {
    console.error('usage: node scripts/surface-hook.mjs pre-commit | pre-push [<remote>] | wired');
    return 2;
  }
  if (stage === 'pre-commit' && run(root, 'node scripts/figures.mjs --check', stage) !== 0) {
    run(root, 'node scripts/figures.mjs', stage);
    console.error('surface-hook: the derived figures or README regions were stale and are rewritten '
      + 'now: review them, stage them and commit again');
    return 1;
  }
  const changed = stage === 'pre-commit'
    ? git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMRD'])
    : pushedPaths(root, stdin, remote);
  const model = readModel(readFileSync(join(root, '.ai/repo/ci/gates.yaml'), 'utf8'));
  const gates = selected(model, stage, changed);
  console.log(`surface-hook: ${stage}, ${changed.length} path(s): `
    + `${gates.length ? gates.map((g) => g.id).join(', ') : 'no surface gate selected'}`);
  const failed = gates.filter((g) => {
    console.log(`surface-hook: gate ${g.id}: ${g.runs}`);
    return run(root, g.runs, stage) !== 0;
  });
  for (const g of failed) console.error(`surface-hook: gate ${g.id} refused the ${stage.slice(4)}`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const stdin = process.argv[2] === 'pre-push' ? readFileSync(0, 'utf8') : '';
  process.exit(main(process.argv.slice(2), { stdin }));
}

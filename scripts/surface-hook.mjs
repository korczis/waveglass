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
// Both judge what is staged or pushed in a checkout of it alone, never the work tree, which may hold more:
// a table rewritten and not staged would pass here and be refused by CI.
//
// Before the gates, pre-commit asks whether what is derived and mechanical is current: the README's figures
// and regions (scripts/figures.mjs). A stale one is rewritten in the work tree and the commit
// refused until it is staged too. Exit: 0 pass, 1 refused, 2 usage.
//
// A clone that was never told `git config core.hooksPath .githooks` runs none of this and says nothing
// (found 2026-12-27: no surface gate had run on any commit or push of this clone), so `majordomus finish`
// asks `wired` (gate hooks-wired). CI makes no commit or push of its own and does not ask.
import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

const git = (root, args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8' })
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

// what git tells a hook of its own repository and index is not for a gate in another checkout
const plain = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(?:DIR|INDEX_FILE|WORK_TREE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY)$/.test(k)));
// a gate is told which hook asks: before a commit no message is written yet (scripts/markdown.mjs), and only what
// the commit touches is asked (scripts/proven.mjs): from the commit it stands on, the first parent of what is staged
const sh = (root, command, stage) => spawnSync('sh', ['-c', command], { cwd: root, stdio: 'inherit', env: { ...plain(), SURFACE_STAGE: stage, SURFACE_FROM: stage === 'pre-commit' ? 'HEAD^1' : '' } }).status;

/** What git does not have and the gates use, as this checkout built it; Lean's own is kept here, or each commit would check every proof again. */
const BUILT = ['node_modules', 'src/wasm', 'server/native', 'proofs/.lake'];

/** Runs `judge` in a checkout of `commit` alone: the work tree may hold what is not staged or not pushed. */
export function within(root, commit, judge) {
  const at = mkdtempSync(join(tmpdir(), 'wg-judged-'));
  const own = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8', env: plain(), stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    own('worktree', 'add', '--quiet', '--force', '--detach', at, commit);
    if (existsSync(join(root, 'proofs'))) mkdirSync(join(root, 'proofs/.lake'), { recursive: true });
    for (const b of BUILT) if (existsSync(join(root, b)) && !existsSync(join(at, b)) && existsSync(dirname(join(at, b)))) symlinkSync(join(root, b), join(at, b));
    return judge(at);
  } finally {
    rmSync(at, { recursive: true, force: true });
    own('worktree', 'prune');
  }
}

/** What is staged, as a commit no branch has. */
export function staged(root) {
  const parents = ['HEAD', 'MERGE_HEAD'].filter((r) => spawnSync('git', ['rev-parse', '--verify', '--quiet', r], { cwd: root }).status === 0);
  // it is nobody's work and no branch gets it, so it needs no name: a machine without one, as CI's, can make it too
  return git(root, ['-c', 'user.name=what is staged', '-c', 'user.email=staged@localhost', 'commit-tree', '-m', 'what is staged', ...parents.flatMap((p) => ['-p', p]), git(root, ['write-tree'])[0]])[0];
}

/** The gates that the paths select, run in `at`: how many refused. */
function gates(at, stage, changed, run) {
  const file = join(at, '.ai/repo/ci/gates.yaml');
  const chosen = existsSync(file) ? selected(readModel(readFileSync(file, 'utf8')), stage, changed) : [];
  console.log(`surface-hook: ${stage}, ${changed.length} path(s): ${chosen.map((g) => g.id).join(', ') || 'no surface gate selected'}`);
  const failed = chosen.filter((g) => {
    console.log(`surface-hook: gate ${g.id}: ${g.runs}`);
    return run(at, g.runs, stage) !== 0;
  });
  for (const g of failed) console.error(`surface-hook: gate ${g.id} refused the ${stage.slice(4)}`);
  return failed.length;
}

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
  if (stage === 'pre-commit') {
    return within(root, staged(root), (at) => {
      if (run(at, 'node scripts/figures.mjs --check', stage) !== 0) {
        run(root, 'node scripts/figures.mjs', stage);
        console.error('surface-hook: the derived figures or README regions that are staged are stale. They are rewritten '
          + 'now: review them, stage them and commit again');
        return 1;
      }
      return gates(at, stage, git(root, ['diff', '--cached', '--name-only', '--no-renames']), run) ? 1 : 0;
    });
  }
  // each commit that is pushed is judged as it is, whatever branch and files this checkout has
  const pushed = stdin.split('\n').filter((l) => l && !ZERO.test(l.split(' ')[1]));
  if (!pushed.length) console.log('surface-hook: pre-push, 0 path(s): no surface gate selected');
  return pushed.filter((l) => within(root, l.split(' ')[1], (at) => gates(at, stage, pushedPaths(root, l, remote), run))).length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const stdin = process.argv[2] === 'pre-push' ? readFileSync(0, 'utf8') : '';
  process.exit(main(process.argv.slice(2), { stdin }));
}

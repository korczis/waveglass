// New code is tested (rule project.new-code-tested): every line a change adds or modifies in
// waveglass's code must have run under the tests, or carry a written reason why it cannot.
//
//   src/**/*.js         the browser test's coverage of the page and its Workers (test/e2e.cjs
//                       with WG_COVERAGE: one reading per mode, sim and demo)
//   native/**/*.rs      cargo llvm-cov's reading of the crates' tests, as LCOV (scripts/rust-coverage.sh);
//                       tests and benchmarks are not judged
//   scripts/*.mjs|cjs   Node's own coverage of the CI's runs of them (NODE_V8_COVERAGE)
//
// The change is the diff from a base: COVERAGE_BASE when set (CI: the commit before the push, or
// the pull request's base), else the merge base with origin/main; where that is HEAD itself,
// HEAD when the working tree holds the change, else HEAD's first parent. In CI a base that was given
// and cannot be read refuses. Untracked files count
// whole.
//
// A line that cannot run under the tests says why, on itself or alone on the line above:
//   // untested: <reason>
// and a block between `// untested-begin: <reason>` and `// untested-end`. Every exemption is
// listed with its reason, so the count is visible in every run; a marker without a reason fails.
//
// With --whole the page's code and the Rust are judged whole, not only what the change touches: every line
// of every src/**/*.js ran in a browser and every line of native/ under the crates' tests, or says why it
// cannot.
//
//   node scripts/coverage.mjs --browser <sim.json> --browser <demo.json> --rust <lcov> \
//                             --node <dir> [--whole]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lost } from './surface-baseline.mjs';

// COVERAGE_ROOT judges another repository (test/coverage-gate.test.mjs: one with no base).
const ROOT = process.env.COVERAGE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const v8lines = require('../test/v8lines.cjs');

export const JUDGED = [
  { kind: 'browser', test: (f) => /^src\/(?:[^/]+\/)*[^/]+\.js$/.test(f) },
  { kind: 'node', test: (f) => /^scripts\/[^/]+\.(mjs|cjs)$/.test(f) },
  { kind: 'rust', test: (f) => /^native\/(?:[^/]+\/)*[^/]+\.rs$/.test(f) && !/(?:^|\/)(?:tests\/|examples\/|bench(?:_\w+)?\.rs$)/.test(f) },
];

function git(args, quiet = false) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'inherit'] });
  } catch (e) {
    return null;
  }
}

/** The commit the change is measured from. */
export function base() {
  if (process.env.COVERAGE_BASE && git(['cat-file', '-e', `${process.env.COVERAGE_BASE}^{commit}`], true) !== null) {
    return process.env.COVERAGE_BASE;
  }
  const head = (git(['rev-parse', 'HEAD'], true) || '').trim();
  const mb = (git(['merge-base', 'origin/main', 'HEAD'], true) || '').trim();
  if (mb && mb !== head) return mb;
  const dirty = (git(['status', '--porcelain', '--', 'src', 'server', 'scripts', 'native'], true) || '').trim();
  if (mb && dirty) return head;
  const parent = (git(['rev-parse', 'HEAD^1'], true) || '').trim();
  return parent || null;
}

/** File -> the line numbers (1-based, in the working tree) the change adds or modifies. */
export function changedLines(from) {
  const out = new Map();
  const diff = git(['diff', '-U0', '--no-color', '--no-ext-diff', from, '--', 'src', 'server', 'scripts', 'native']);
  // A diff git could not make is no reading, never "nothing changed".
  if (diff === null) throw new Error(`git diff from ${from} failed`);
  let file = null;
  for (const line of diff.split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) { file = f[1]; continue; }
    if (line.startsWith('+++ /dev/null')) { file = null; continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (h && file) {
      const start = Number(h[1]);
      const n = h[2] === undefined ? 1 : Number(h[2]);
      const set = out.get(file) || new Set();
      for (let i = 0; i < n; i++) set.add(start + i);
      out.set(file, set);
    }
  }
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', 'src', 'server', 'scripts', 'native']) || '';
  for (const file of untracked.split('\n').filter(Boolean)) {
    const n = readFileSync(join(ROOT, file), 'utf8').split('\n').length;
    out.set(file, new Set(Array.from({ length: n }, (_, i) => i + 1)));
  }
  return out;
}

/** Line -> its exemption's reason, from the markers in the source; markers without a reason. */
export function exemptions(source) {
  // The marker is the line's trailing comment; one quoted in prose (between backticks) is not.
  const marker = new RegExp(`(?:^|[\\s;{}(),])//\\s*untested(-begin|-end)?(?::\\s*([^\`]+?))?\\s*$`);
  const lines = source.split('\n');
  const exempt = new Map();
  const bad = [];
  let block = null;
  lines.forEach((text, i) => {
    const m = marker.exec(text);
    const n = i + 1;
    if (m && m[1] === '-end') {
      if (block === null) bad.push(n); // an end without a begin
      block = null;
      return;
    }
    if (m && m[1] === '-begin') {
      if (!m[2] || !m[2].trim()) bad.push(n);
      block = (m[2] || '').trim();
      return;
    }
    if (block !== null) { exempt.set(n, block); return; }
    if (m) {
      if (!m[2] || !m[2].trim()) { bad.push(n); return; }
      exempt.set(n, m[2].trim());
      // A marker alone on its line covers the next line.
      if (text.trim().startsWith('//')) exempt.set(n + 1, m[2].trim());
    }
  });
  if (block !== null) bad.push(lines.length); // a block left open would exempt the rest of the file
  return { exempt, bad };
}

/** File -> { covered, uncovered } from Node's own coverage files. */
function nodeCoverage(dir) {
  const out = new Map();
  if (!dir || !existsSync(dir)) return out;
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    let data;
    try { data = JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch (e) { continue; }
    for (const entry of data.result || []) {
      if (!entry.url || !entry.url.startsWith('file://')) continue;
      const file = relative(ROOT, fileURLToPath(entry.url));
      if (!/^scripts\/[^/]+\.(mjs|cjs)$/.test(file)) continue;
      const source = readFileSync(join(ROOT, file), 'utf8');
      const state = v8lines.paint(source, entry.functions);
      const was = out.get(file);
      out.set(file, was ? v8lines.merge(was, state) : state);
    }
  }
  const lines = new Map();
  for (const [file, state] of out) lines.set(file, v8lines.lines(readFileSync(join(ROOT, file), 'utf8'), state));
  return lines;
}

/** File -> line -> how often it ran, from LCOV: a line several readings hold ran if any of them ran it. */
function rustHits(files) {
  const out = new Map();
  for (const f of files) {
    let hits = null;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (line.startsWith('SF:')) {
        const file = relative(ROOT, line.slice(3));
        hits = out.get(file) || new Map();
        out.set(file, hits);
      } else if (line.startsWith('DA:')) {
        const [n, count] = line.slice(3).split(',').map(Number);
        hits.set(n, (hits.get(n) || 0) + count);
      }
    }
  }
  return out;
}

/** File -> its uncovered lines, from LCOV. */
export function rustCoverage(files) {
  return new Map([...rustHits(files)].map(([file, hits]) => [file, new Set([...hits].filter(([, c]) => c === 0).map(([n]) => n))]));
}

/** File -> { covered, uncovered }, as a browser's reading has it. */
export function rustLines(files) {
  const some = (hits, ran) => [...hits].filter(([, c]) => (c > 0) === ran).map(([n]) => n).sort((a, b) => a - b);
  return Object.fromEntries([...rustHits(files)].map(([file, hits]) => [file, { covered: some(hits, true), uncovered: some(hits, false) }]));
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : '';
}

/** Values following a repeatable option, up to the next option. */
function args(name) {
  const out = [];
  for (let i = 1; i < process.argv.length; i++) {
    if (process.argv[i] !== name) continue;
    if (process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) out.push(process.argv[++i]);
  }
  return out;
}

/** Combine browser readings (one per mode): a changed line ran if any reading ran it. */
export function mergeBrowser(readings) {
  const merged = {};
  for (const file of readings) {
    const reading = JSON.parse(readFileSync(file, 'utf8'));
    for (const [script, state] of Object.entries(reading)) {
      const current = merged[script] || { covered: [], uncovered: [] };
      const covered = new Set([...current.covered, ...(state.covered || [])]);
      const uncovered = new Set([...current.uncovered, ...(state.uncovered || [])]);
      merged[script] = { covered: [...covered].sort((a, b) => a - b),
        uncovered: [...uncovered].filter((n) => !covered.has(n)).sort((a, b) => a - b) };
    }
  }
  return merged;
}

const PAGE = { never: 'never ran in a browser', unread: 'no page of the tests loads it' };
const RUST = { never: 'never ran under the tests', unread: 'no test of its crate reads it' };

/** Every line of `files` that no reading ran: `missing` those without a reason, `exempted` the others. */
export function whole(files, readings, read, says = PAGE) {
  const missing = [];
  const exempted = [];
  let lines = 0;
  for (const file of files) {
    const source = read(file);
    const { exempt, bad } = exemptions(source);
    for (const n of bad) missing.push(`${file}:${n}: an untested marker without a reason, or a block not closed`);
    if (!readings[file]) { missing.push(`${file}: ${says.unread}`); continue; }
    const { covered, uncovered } = readings[file];
    lines += covered.length + uncovered.length;
    for (const n of uncovered) {
      if (exempt.has(n)) exempted.push(`${file}:${n}: ${exempt.get(n)}`);
      else missing.push(`${file}:${n}: ${says.never}: ${source.split('\n')[n - 1].trim().slice(0, 90)}`);
    }
  }
  return { missing, exempted, lines };
}

/** Whether anything in a Rust file runs: no reading names a list of modules or of types. */
const hasCode = (source) => /\bfn\s/.test(source);

function judgeWhole() {
  const read = (f) => readFileSync(join(ROOT, f), 'utf8');
  const judge = ({ kind, folder, name, of, says, runs }) => {
    const readings = args(`--${kind}`);
    const absent = readings.filter((f) => !existsSync(f));
    if (!readings.length || absent.length) {
      console.error(`missing no coverage reading for ${kind} (${absent.join(', ') || `--${kind}`})`);
      return false;
    }
    const mine = JUDGED.find((j) => j.kind === kind);
    const files = git(['ls-files', '--cached', '--others', '--exclude-standard', '--', folder]).split('\n')
      .filter((f) => mine.test(f) && existsSync(join(ROOT, f)) && runs(read(f)));
    const { missing, exempted, lines } = whole(files, of(readings), read, says);
    for (const l of exempted) console.log(`exempt  ${l}`);
    for (const m of missing) console.error(`missing ${m}`);
    console.log(`coverage: ${name} whole: ${lines} line(s) of ${files.length} file(s), ${exempted.length} exempt with a reason, ${missing.length} problem(s)`);
    return missing.length === 0;
  };
  // both are judged, so one run says all that is missing
  return [
    judge({ kind: 'browser', folder: 'src', name: 'the page', of: mergeBrowser, says: PAGE, runs: () => true }),
    judge({ kind: 'rust', folder: 'native', name: 'the Rust', of: rustLines, says: RUST, runs: hasCode }),
  ].every(Boolean);
}

function main() {
  if (process.argv.includes('--whole')) {
    process.exitCode = judgeWhole() ? 0 : 1;
    return;
  }
  const gone = lost(ROOT, process.env, 'COVERAGE_BASE'); // another base would judge other lines than the change's
  if (gone) {
    console.error(`coverage: ${gone}`);
    process.exitCode = 1;
    return;
  }
  const from = base();
  if (!from) {
    console.error('coverage: no base to measure the change from (no origin/main, no parent)');
    process.exitCode = 1;
    return;
  }
  // Every reading named must be there: a mode that wrote none is no reading, never a union
  // without it (its lines would be refused, or worse, judged by the other mode alone).
  const browserFiles = args('--browser');
  const absent = browserFiles.filter((f) => !existsSync(f));
  const browser = browserFiles.length && !absent.length ? mergeBrowser(browserFiles) : null;
  const node = nodeCoverage(arg('--node'));
  const rust = rustCoverage(args('--rust').filter((f) => existsSync(f)));
  const changed = changedLines(from);
  const missing = [];
  const listed = [];
  const unread = [];
  let judged = 0;
  for (const [file, set] of [...changed].sort()) {
    const kind = (JUDGED.find((j) => j.test(file)) || {}).kind;
    if (!kind || !existsSync(join(ROOT, file))) continue;
    const source = readFileSync(join(ROOT, file), 'utf8');
    const text = source.split('\n');
    const { exempt, bad } = exemptions(source);
    for (const n of bad) missing.push(`${file}:${n}: an untested marker without a reason, or a block not closed`);
    let uncovered;
    if (kind === 'browser') {
      if (!browser) {
        unread.push(`browser (--browser${absent.length ? ` ${absent.join(', ')} absent` : ''})`);
        continue;
      }
      uncovered = new Set((browser[file] || { uncovered: [] }).uncovered);
      // A script no page loaded is wholly unread: every executable changed line is uncovered.
      if (!browser[file]) text.forEach((t, i) => { if (!/^\s*(?:$|\/\/|\/\*|\*|[{}()[\];,]+\s*$)/.test(t)) uncovered.add(i + 1); });
    } else if (kind === 'node') {
      const lines = node.get(file);
      uncovered = new Set(lines ? lines.uncovered : []);
      if (!lines) text.forEach((t, i) => { if (!/^\s*(?:$|\/\/|\/\*|\*|[{}()[\];,]+\s*$)/.test(t)) uncovered.add(i + 1); });
    } else {
      if (!hasCode(source)) continue;
      if (!rust.has(file)) { unread.push(`rust (${file} is not in a reading of --rust)`); continue; }
      uncovered = rust.get(file);
    }
    for (const n of set) {
      if (!uncovered.has(n)) continue;
      judged += 1;
      if (exempt.has(n)) listed.push(`${file}:${n}: untested: ${exempt.get(n)}`);
      else missing.push(`${file}:${n}: never ran under the tests: ${text[n - 1].trim().slice(0, 90)}`);
    }
  }
  for (const u of [...new Set(unread)]) missing.push(`no coverage reading for ${u}`);
  const total = [...changed].filter(([f]) => JUDGED.some((j) => j.test(f))).reduce((a, [, s]) => a + s.size, 0);
  for (const l of listed) console.log(`exempt  ${l}`);
  for (const m of missing) console.error(`missing ${m}`);
  console.log(`coverage: ${total} changed line(s) since ${from.slice(0, 12)}, ${judged} not run by the tests: ` +
    `${listed.length} exempt with a reason, ${missing.length} problem(s)`);
  // exitCode, never exit(): exit() drops what a slow reader has not yet taken from the pipe,
  // and a loaded CI runner lost the tail of this list (the server/ lines, which sort last).
  process.exitCode = missing.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();

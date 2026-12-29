#!/usr/bin/env node
// CI runs the browser suites in several jobs, and two gates judge all of them together
// (scripts/coverage.mjs, scripts/ui-tested.mjs). This puts the readings of every job into one folder
// and refuses when one is missing, so the gates never judge less than was run. What must be there is
// read from .github/workflows/ci.yml, never listed: a suite added to any job is asked for from then on.
//
//   node scripts/readings.mjs <parts> <out>     <parts>/readings-<job>/ holds what that job left
//     prints the --browser options for scripts/coverage.mjs; exit 1 names what is missing
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The jobs of a workflow: id -> its text. */
export function jobs(workflow) {
  const parts = workflow.slice(workflow.indexOf('\njobs:\n')).split(/^ {2}([\w-]+):$/m).slice(1);
  return new Map(parts.flatMap((id, i) => (i % 2 ? [] : [[id, parts[i + 1]]])));
}

/** Whether a suite records the lines it ran, by itself or through a helper of its own (test/own-page.cjs is one). */
function records(file, suite, seen = new Set()) {
  if (file.endsWith('/browser-coverage.cjs')) return true;
  if (seen.has(file)) return false;
  seen.add(file);
  return [...suite(file).matchAll(/\brequire\('(\.[^']+\.cjs)'\)/g)]
    .some(([, to]) => records(posix.join(posix.dirname(file), to), suite, seen));
}

/** What each job that runs suites leaves: { job, files, node }. A suite leaves the controls it used, and
 *  the lines it ran where it records them; `node` says that Node's coverage of the scripts is there too. */
export function expected(workflow, suite) {
  const out = [];
  for (const [job, text] of jobs(workflow)) {
    if (/^ +(?:- )?run: node scripts\/readings\.mjs /m.test(text)) continue; // the job that reads them: its step, not a word about it
    const files = [...text.matchAll(/WG_COVERAGE=test\/\.out\/(cov-[\w-]+)\.json node (\S+)/g)]
      .flatMap(([, name, file]) => [`${name}.ui.json`, ...(records(file, suite) ? [`${name}.json`] : [])]);
    const node = text.includes('NODE_V8_COVERAGE=$NODECOV ');
    if (files.length || node) out.push({ job, files, node });
  }
  return out;
}

/** What is wrong with the parts: `list(dir)` gives the names in a folder, or null where there is none. */
export function judge(want, list) {
  const wrong = [];
  const from = new Map();
  if (!want.some((w) => w.files.length)) wrong.push('the workflow names no browser suite');
  for (const { job, files, node } of want) {
    const there = list(`readings-${job}`);
    if (!there) { wrong.push(`${job}: the job left no readings`); continue; }
    for (const f of files) {
      if (!there.includes(f)) wrong.push(`${job}: no ${f}`);
      if (from.has(f)) wrong.push(`${f}: written by ${from.get(f)} and by ${job}, so one would hide the other`);
      from.set(f, job);
    }
    // read by nobody, its lines would count as never run
    for (const f of there) if (/^cov-.*\.json$/.test(f) && !files.includes(f)) wrong.push(`${job}: ${f} was left and no gate would read it`);
    if (node && !(list(`readings-${job}/nodecov`) || []).some((f) => f.endsWith('.json'))) wrong.push(`${job}: no coverage of the scripts it ran`);
  }
  return wrong;
}

export function main([parts, out], root = ROOT) {
  const read = (f) => readFileSync(join(root, f), 'utf8');
  const want = expected(read('.github/workflows/ci.yml'), read);
  const list = (dir) => (existsSync(join(parts, dir)) ? readdirSync(join(parts, dir)) : null);
  const wrong = judge(want, list);
  for (const w of wrong) console.error(`missing ${w}`);
  if (wrong.length) return 1;
  mkdirSync(join(out, 'nodecov'), { recursive: true });
  for (const { job, files, node } of want) {
    const dir = join(parts, `readings-${job}`);
    for (const f of files) copyFileSync(join(dir, f), join(out, f));
    // two jobs may give a file the same name: each keeps its job's
    if (node) for (const f of list(`readings-${job}/nodecov`)) copyFileSync(join(dir, 'nodecov', f), join(out, 'nodecov', `${job}-${f}`));
  }
  const lines = want.flatMap((w) => w.files).filter((f) => !f.endsWith('.ui.json'));
  console.log(lines.map((f) => `--browser ${join(out, f)}`).join(' '));
  console.error(`readings: ${want.length} jobs, ${lines.length} suites' lines, ${want.flatMap((w) => w.files).length - lines.length} suites' controls`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));

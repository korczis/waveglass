#!/usr/bin/env node
// Is this work done? Majordomus asks it when a task finishes (gate done, at-finish,
// .ai/repo/ci/gates.yaml; rule fleet.done-means-deployed-and-verified). Work is done when
// three facts hold for the head:
//   merged     the head is on origin/main
//   served     the build GitHub Pages serves (revision.txt) contains the head
//   verified   the job "Verify production" of a CI run of that build succeeded, and every other job
//              whose name begins so: the check on production runs in parts beside each other
// A later landing that contains the head counts: containment is asked, not equality.
// A second production, the receiver on a radio host, is judged the same way when
// WAVEGLASS_LIVE_URL names it (the host's name is private, so it never sits in this file);
// unset, the line says it was not judged. Its server answers its commit in api/status
// ("revision"), the file it reads from /opt/waveglass/REVISION; it serves no revision.txt.
//
// usage: node scripts/done.mjs                  exit 0 done, 10 not yet, 12 could not tell
//        node scripts/done.mjs --head <commit>  ask about another commit than HEAD
// Tests: test/done.test.mjs replays recorded answers through judge() and runs this file.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://korczis.github.io/waveglass/';
export const REPO = 'korczis/waveglass';
const SHA = /^[0-9a-f]{40}$/;
/** What a run says of production, for `gh api --jq`: success when every job of the check succeeded, else
 *  what the first other one says, and nothing where the run has no such job. */
export const VERDICT = '[.jobs[] | select(.name | startswith("Verify production")) | .conclusion // .status] | (map(select(. != "success")) + .)[0] // empty';

// run(argv) answers { status, stdout }; every fact is read through it, so tests replay answers.
export function judge(run, head, live = '') {
  const answer = (code, line) => ({ code, line });
  const contains = (older, newer) => run(['git', 'merge-base', '--is-ancestor', older, newer]).status;
  const servedBy = (url) => {
    const page = run(['curl', '-fsS', '-m', '30', `${url}revision.txt?nocache=${Date.now()}`]);
    const served = page.stdout.trim();
    return page.status === 0 && SHA.test(served) ? served : null;
  };
  const runningOn = (url) => {
    const status = run(['curl', '-fsS', '-m', '30', `${url}api/status`]);
    let revision = '';
    try { revision = String(JSON.parse(status.stdout).revision || ''); } catch { revision = ''; }
    return status.status === 0 && SHA.test(revision) ? revision : null;
  };
  if (run(['git', 'fetch', '--quiet', 'origin', 'main']).status !== 0) {
    return answer(12, 'could not tell: git fetch failed');
  }
  const rev = run(['git', 'rev-parse', '--verify', `${head}^{commit}`]);
  if (rev.status !== 0) return answer(12, `could not tell: ${head} is no commit here`);
  const sha = rev.stdout.trim();
  const short = (s) => s.slice(0, 8);
  const merged = contains(sha, 'origin/main');
  if (merged !== 0 && merged !== 1) {
    return answer(12, 'could not tell: git could not compare the head with origin/main');
  }
  if (merged === 1) return answer(10, `not yet: ${short(sha)} is not on origin/main`);
  const served = servedBy(SITE);
  if (!served) return answer(12, 'could not tell: revision.txt gave no commit');
  const has = contains(sha, served);
  if (has !== 0 && has !== 1) {
    return answer(12, `could not tell: the served ${short(served)} is unknown here`);
  }
  if (has === 1) {
    return answer(10, `not yet: Pages serves ${short(served)}, which does not contain ${short(sha)}`);
  }
  const runs = run(['gh', 'api', `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${served}`,
    '--jq', '.workflow_runs[].id']);
  if (runs.status !== 0) return answer(12, 'could not tell: GitHub did not list the CI runs');
  const verdicts = [];
  for (const id of runs.stdout.split('\n').filter(Boolean)) {
    const jobs = run(['gh', 'api', `repos/${REPO}/actions/runs/${id}/jobs`, '--jq', VERDICT]);
    if (jobs.status !== 0) return answer(12, `could not tell: GitHub did not list the jobs of run ${id}`);
    verdicts.push(...jobs.stdout.split('\n').filter(Boolean));
  }
  if (!verdicts.includes('success')) {
    return answer(10, `not yet: Verify production of ${short(served)} is ${verdicts.join(', ') || 'missing'}`);
  }
  let receiver = 'the radio host was not judged (WAVEGLASS_LIVE_URL unset)';
  if (live) {
    const there = runningOn(live.endsWith('/') ? live : `${live}/`);
    if (!there) return answer(12, 'could not tell: the radio host gave no commit');
    const holds = contains(sha, there);
    if (holds !== 0 && holds !== 1) {
      return answer(12, `could not tell: the radio host's ${short(there)} is unknown here`);
    }
    if (holds === 1) {
      return answer(10, `not yet: the radio host serves ${short(there)}, which does not contain ${short(sha)}`);
    }
    receiver = `the radio host serves ${short(there)}`;
  }
  return answer(0, `done: ${short(sha)} is on main, served by ${short(served)} and verified there; ${receiver}`);
}

export const shell = ([cmd, ...args]) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout ?? '' };
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--head');
  const head = at > 0 ? process.argv[at + 1] : 'HEAD';
  const { code, line } = judge(shell, head, process.env.WAVEGLASS_LIVE_URL || '');
  console.log(line);
  process.exit(code);
}

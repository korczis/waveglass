// The done gate (scripts/done.mjs) on recorded answers: every exit it can give, each from the
// reading that causes it, and the file run as Majordomus runs it. Also the wiring that makes the
// gate matter: the gate runs at finish, the policy requires publication_current, and Verify
// production opens the deployed page in a real browser.
// usage: node test/done.test.mjs   (CI runs it under NODE_V8_COVERAGE for the coverage gate)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, SITE, REPO } from '../scripts/done.mjs';
import { jobs } from '../scripts/readings.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEAD = 'a'.repeat(40);
const SERVED = 'b'.repeat(40);
const LIVE = 'c'.repeat(40);
const ok = (stdout = '') => ({ status: 0, stdout });
const no = { status: 1, stdout: '' };
const lost = { status: 128, stdout: '' };
// GitHub's answers are recorded as the API's JSON, and the fake gh applies the very --jq filter
// done.mjs passes with the real jq: a filter that dropped its select() or read only .status would
// change a verdict below, not pass unseen.
const api = (json) => ({ status: 0, json });
const job = (name, status, conclusion = null) => ({ name, status, conclusion });
const jobsOf = (...jobs) => api({ jobs });
function gh(argv, answer) {
  if (answer.status !== 0 || !('json' in answer)) return answer;
  const filter = argv[argv.indexOf('--jq') + 1];
  assert.ok(argv.includes('--jq') && filter, `gh api without --jq: ${argv.join(' ')}`);
  const r = spawnSync('jq', ['-r', filter], { input: JSON.stringify(answer.json), encoding: 'utf8' });
  assert.equal(r.status, 0, `jq ${filter}: ${r.stderr}`);
  return ok(r.stdout);
}

// A world where everything holds; each case overrides one reading.
function world(over = {}) {
  const facts = {
    fetch: ok(),
    rev: ok(`${HEAD}\n`),
    merged: ok(),
    page: ok(`${SERVED}\n`),
    has: ok(),
    runs: api({ workflow_runs: [{ id: 11 }, { id: 12 }] }),
    // run 11: the build passed and its Verify production failed; run 12, a rerun, verified it
    jobs11: jobsOf(job('Receiver, page (one build)', 'completed', 'success'),
      job('Deploy Pages', 'completed', 'success'), job('Verify production', 'completed', 'failure')),
    jobs12: jobsOf(job('Receiver, page (one build)', 'completed', 'success'),
      job('Verify production', 'completed', 'success')),
    live: ok(JSON.stringify({ device: 'HackRF One', revision: LIVE })),
    holds: ok(),
    ...over,
  };
  const asked = [];
  const run = (argv) => {
    const a = argv.join(' ');
    asked.push(a);
    if (a === 'git fetch --quiet origin main') return facts.fetch;
    if (a === 'git rev-parse --verify HEAD^{commit}') return facts.rev;
    if (a === `git merge-base --is-ancestor ${HEAD} origin/main`) return facts.merged;
    if (a.startsWith(`curl -fsS -m 30 ${SITE}revision.txt?nocache=`)) return facts.page;
    if (a === 'curl -fsS -m 30 https://radio.example/api/status') return facts.live;
    if (a === `git merge-base --is-ancestor ${HEAD} ${SERVED}`) return facts.has;
    if (a === `git merge-base --is-ancestor ${HEAD} ${LIVE}`) return facts.holds;
    if (a.startsWith(`gh api repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${SERVED} `)) return gh(argv, facts.runs);
    if (a.startsWith(`gh api repos/${REPO}/actions/runs/11/jobs `)) return gh(argv, facts.jobs11);
    if (a.startsWith(`gh api repos/${REPO}/actions/runs/12/jobs `)) return gh(argv, facts.jobs12);
    throw new Error(`unexpected question: ${a}`);
  };
  return { run, asked };
}

const cases = [
  ['fetch fails', { fetch: no }, '', 12, /git fetch failed/],
  ['no such commit', { rev: no }, '', 12, /is no commit here/],
  ['trunk unreadable', { merged: lost }, '', 12, /could not compare/],
  ['not merged', { merged: no }, '', 10, /is not on origin\/main/],
  ['Pages unreachable', { page: no }, '', 12, /revision.txt gave no commit/],
  ['Pages answers no sha', { page: ok('<html>') }, '', 12, /revision.txt gave no commit/],
  ['served unknown', { has: lost }, '', 12, /is unknown here/],
  ['served older', { has: no }, '', 10, /does not contain/],
  ['runs unlisted', { runs: no }, '', 12, /did not list the CI runs/],
  ['jobs unlisted', { jobs11: no }, '', 12, /jobs of run 11/],
  ['verify running', { jobs12: jobsOf(job('Verify production', 'in_progress')) }, '', 10,
    /is failure, in_progress/],
  ['verify red, build green', { runs: api({ workflow_runs: [{ id: 11 }] }) }, '', 10, /is failure$/],
  ['verify cancelled', { jobs12: jobsOf(job('Verify production', 'completed', 'cancelled')) }, '', 10,
    /is failure, cancelled/],
  ['verify skipped', { jobs12: jobsOf(job('Receiver, page (one build)', 'completed', 'success'),
    job('Verify production', 'completed', 'skipped')) }, '', 10, /is failure, skipped/],
  ['one part of verify red', { jobs12: jobsOf(job('Verify production', 'completed', 'success'),
    job('Verify production (entity pages 2 of 2)', 'completed', 'failure')) }, '', 10, /is failure, failure/],
  ['one part of verify running', { jobs12: jobsOf(job('Verify production (entity pages 2 of 2)', 'in_progress'),
    job('Verify production', 'completed', 'success')) }, '', 10, /is failure, in_progress/],
  ['verified in parts', { jobs12: jobsOf(job('Verify production', 'completed', 'success'),
    job('Verify production (entity pages 2 of 2)', 'completed', 'success')) }, '', 0, /done: /],
  ['verify missing', { runs: api({ workflow_runs: [] }) }, '', 10, /is missing/],
  ['done, radio not judged', {}, '', 0, /done: .*not judged/],
  ['radio silent', { live: no }, 'https://radio.example', 12, /radio host gave no commit/],
  ['radio answers no JSON', { live: ok('<html>') }, 'https://radio.example', 12, /radio host gave no commit/],
  ['radio not built from git', { live: ok('{"revision":"dev"}') }, 'https://radio.example', 12,
    /radio host gave no commit/],
  ['radio unknown', { holds: lost }, 'https://radio.example/', 12, /radio host's .* is unknown/],
  ['radio older', { holds: no }, 'https://radio.example', 10, /radio host serves .* does not contain/],
  ['done everywhere', {}, 'https://radio.example/', 0, /radio host serves cccccccc$/],
];
for (const [name, over, live, code, line] of cases) {
  const w = world(over);
  const got = judge(w.run, 'HEAD', live);
  assert.equal(got.code, code, `${name}: ${got.line}`);
  assert.match(got.line, line, name);
}

// Negative control: a judge that took equality for containment, or skipped Verify production,
// would pass "served older" or "verify red"; both are asserted above as 10, and a world where
// every reading holds must be the only 0 without the radio host.
assert.equal(judge(world().run, 'HEAD').code, 0);

// The file as Majordomus runs it, on a PATH whose git refuses: it answers 12 and says why.
const bin = mkdtempSync(join(tmpdir(), 'wg-done-'));
try {
  writeFileSync(join(bin, 'git'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(bin, 'git'), 0o755);
  for (const extra of [[], ['--head', 'main']]) {
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/done.mjs'), ...extra], {
      encoding: 'utf8', env: { ...process.env, PATH: bin, WAVEGLASS_LIVE_URL: '' },
    });
    assert.equal(r.status, 12, r.stderr);
    assert.match(r.stdout, /git fetch failed/);
  }
} finally {
  rmSync(bin, { recursive: true, force: true });
}

// The wiring, read from the files themselves.
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const gates = read('.ai/repo/ci/gates.yaml');
// the gate done alone: from its own id line to the next gate (done-lib is another gate)
const gateAt = gates.search(/^ *- id: done$/m);
assert.ok(gateAt >= 0, 'the gate done exists');
const gate = gates.slice(gateAt).split(/\n(?= *- id: )/)[0];
assert.match(gate, /^\s*at-finish: true$/m, 'the gate done runs at finish');
assert.match(gate, /^\s*runs: node scripts\/done\.mjs$/m, 'the gate done runs scripts/done.mjs');
assert.match(read('.ai/repo/policy.yaml'), /finish_requires:\n(?: {4}.*\n)*? {4}- publication_current\n/,
  'the policy requires publication_current');
const ci = read('.github/workflows/ci.yml');
const verify = ci.slice(ci.indexOf('  verify:'));
assert.match(verify, /^ {4}name: Verify production$/m, 'the job is named Verify production');
// every job that waits for the deploy checks production, and its name begins so: done and release count it
const checks = [...jobs(ci).values()].filter((text) => /^ {4}needs: deploy$/m.test(text));
assert.ok(checks.length >= 2, 'the check on production runs in parts');
for (const text of checks) {
  assert.match(text, /^ {4}name: Verify production( \(|$)/m, 'a job after the deploy is named Verify production');
  assert.doesNotMatch(text, /^ {4}(if|continue-on-error):/m, 'Verify production has no job-level if');
}
assert.match(verify, /node test\/e2e\.cjs --mode demo .*--tag production --url/, 'it opens the deployed page');
assert.match(ci, /node test\/done\.test\.mjs/, 'CI runs this test');
assert.match(ci, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
  'a push to main never cancels the previous build\'s deploy or Verify production');
console.log(`done gate: ${cases.length} readings and the wiring hold`);

// The shrink-only baseline of the public-surface gates (rule fleet.public-surfaces-stay-modern):
// the failing checks a gate tolerates today, each with its reason and the issue that will fix it.
// scripts/site-audit.mjs and scripts/markdown.mjs judge with it; test/surface-gates.test.mjs
// proves each refusal.
//
// A baseline file:
//   { "description": "...",
//     "entries": [ { "check": "<check id>", "finding": "<one finding, as the gate prints it>",
//                    "reason": "<why it fails today>", "issue": "<the issue or PR that fixes it>" } ] }
// An entry without "finding" covers every finding of its check.
//
// The gate refuses
//   a failing check the baseline does not list (unlisted),
//   an entry that no longer fails: remove it, the baseline shrinks (stale),
//   an entry the baseline at the base commit did not have (grown), unless the check is new in
//     the gate's own source at that commit: the change that ships a new check lists what it
//     finds today, never the change it would refuse,
//   an entry without its check, reason or issue, or listed twice (malformed).
// The base commit: SURFACE_BASE, else COVERAGE_BASE (CI: the pull request's base or the commit
// before the push), else the merge base with origin/main. In CI a base that was given and cannot be
// read refuses; a run by hand has none, and says that no commit was compared. With no baseline at the base, this
// change seeds it, and growth is not judged; the run says so.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const key = (e) => `${e.check}\u0000${e.finding === undefined ? '*' : e.finding}`;
export const show = (e) => (e.finding === undefined ? `${e.check} (every finding)` : `${e.check}: ${e.finding}`);

/** The entries of a baseline's text, and what is wrong with it. */
export function parseBaseline(text, file) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { entries: [], errors: [`${file} is not JSON: ${e.message}`] };
  }
  if (!data || !Array.isArray(data.entries)) return { entries: [], errors: [`${file} has no "entries" list`] };
  const errors = [];
  const seen = new Set();
  const entries = [];
  data.entries.forEach((e, i) => {
    const at = `${file} entry ${i + 1}`;
    const text = (v) => typeof v === 'string' && v.trim() !== '';
    if (!e || !text(e.check)) { errors.push(`${at} names no check`); return; }
    if (e.finding !== undefined && !text(e.finding)) errors.push(`${at} (${e.check}): an empty finding`);
    if (!text(e.reason)) errors.push(`${at} (${show(e)}): no reason`);
    if (!text(e.issue)) errors.push(`${at} (${show(e)}): no issue that will fix it`);
    if (seen.has(key(e))) errors.push(`${at} (${show(e)}): listed twice`);
    seen.add(key(e));
    entries.push(e);
  });
  return { entries, errors };
}

/** The baseline in the working tree. */
export function readBaseline(root, file) {
  let text;
  try {
    text = readFileSync(join(root, file), 'utf8');
  } catch {
    return { entries: [], errors: [`${file} is missing: a gate with no baseline refuses every failing check`] };
  }
  return parseBaseline(text, file);
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

/** In CI: why the base it was given cannot be read (a push that rewrote main), or null. No other base would be the right one. */
export function lost(root, env = process.env, own = 'SURFACE_BASE') {
  const given = env[own] || env.COVERAGE_BASE;
  if (!env.CI || !given || readable(root, given)) return null;
  return `the base ${given} is not in this checkout, so nothing can be compared (a push that rewrote history?): push once more, or run it with ${own}=<commit>`;
}
const readable = (root, c) => { try { return git(root, ['rev-parse', '--verify', '--quiet', `${c}^{commit}`]).trim(); } catch { return null; } };

/** The commit the change is measured from, or null when none can be read. */
export function baseCommit(root, env = process.env) {
  for (const c of [env.SURFACE_BASE, env.COVERAGE_BASE]) {
    const found = c && readable(root, c); // not in this clone (a shallow checkout, a zero sha): try the next
    if (found) return found;
  }
  if (lost(root, env)) return null;
  try {
    return git(root, ['merge-base', 'HEAD', 'origin/main']).trim();
  } catch {
    return null;
  }
}

/**
 * The baseline at the base commit and the gate's source there:
 * { base, entries (null: none there), source (null: none there), note, errors }.
 */
export function atBase(root, file, sourceFile, env = process.env) {
  const base = baseCommit(root, env);
  const errors = [lost(root, env)].filter(Boolean);
  if (!base) return { base: null, entries: null, source: null, note: 'no base commit readable: growth is not judged', errors };
  const show1 = (f) => { try { return git(root, ['show', `${base}:${f}`]); } catch { return null; } };
  const text = show1(file);
  const source = show1(sourceFile);
  if (text === null) {
    return { base, entries: null, source, note: `no ${file} at the base ${base.slice(0, 12)}: this change seeds it`, errors };
  }
  const alone = base === readable(root, 'HEAD') ? ', which is HEAD itself: no commit was compared' : '';
  return { base, entries: parseBaseline(text, file).entries, source, note: `growth judged against ${base.slice(0, 12)}${alone}`, errors };
}

/**
 * The verdict on what a gate measured.
 *   findings  [{ check, finding }]: every failing item this run measured
 *   judged    the check ids this run judged (a check it skipped neither fails nor passes)
 *   known     every check id this run knows, judged or skipped (default: judged); an entry
 *             for a check it does not know is stale: the check was renamed or removed
 *   entries   the baseline's entries; errors: its malformations
 *   before    the entries at the base commit, or null when there are none
 *   sourceAtBase  the gate's source at the base commit (a check absent there is new)
 * Returns { refusals, tolerated, unjudged }.
 */
export function judge({ findings, judged, known = judged, entries, errors = [], before = null, sourceAtBase = null,
  file }) {
  const refusals = [...errors];
  const tolerated = [];
  const covers = (e, f) => e.check === f.check && (e.finding === undefined || e.finding === f.finding);
  for (const f of findings) {
    const e = entries.find((x) => covers(x, f));
    if (e) tolerated.push({ ...f, issue: e.issue });
    else refusals.push(`unlisted: ${show(f)} (fix it: ${file} only shrinks)`);
  }
  const unjudged = [];
  for (const e of entries) {
    if (!known.has(e.check)) {
      refusals.push(`stale: ${show(e)}: this run has no check ${e.check}: remove the entry from ${file}`);
    } else if (!judged.has(e.check)) unjudged.push(e);
    else if (!findings.some((f) => covers(e, f))) {
      refusals.push(`stale: ${show(e)} no longer fails: remove the entry from ${file}`);
    }
  }
  if (before) {
    const was = new Set(before.map(key));
    const isNew = (check) => sourceAtBase !== null && !sourceAtBase.includes(`'${check}'`);
    for (const e of entries) {
      if (!was.has(key(e)) && !isNew(e.check)) {
        refusals.push(`grown: ${show(e)} is not in ${file} at the base: the baseline only shrinks`);
      }
    }
  }
  return { refusals, tolerated, unjudged };
}

/** Prints the verdict; returns the exit code (0 pass, 1 refused). */
export function report(name, verdict, note) {
  for (const t of verdict.tolerated) console.log(`${name}: tolerated ${show(t)} [${t.issue}]`);
  for (const e of verdict.unjudged) console.log(`${name}: not judged by this run ${show(e)}`);
  if (note) console.log(`${name}: ${note}`);
  for (const r of verdict.refusals) console.error(`${name}: refused ${r}`);
  console.log(`${name}: ${verdict.tolerated.length} finding(s) in the baseline, `
    + `${verdict.refusals.length} refusal(s)`);
  return verdict.refusals.length ? 1 : 0;
}

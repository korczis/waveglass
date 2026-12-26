#!/usr/bin/env node
// Every control, page, form and address parameter was used by a test in a real browser (rule
// project.every-control-tested). The readings are what test/ui-probe.js saw while the browser suites
// ran; ui/tested.rhai says what a control is and, with a reason, what cannot be tried.
//
//   node scripts/ui-tested.mjs <cov-x.ui.json>... [--json <file>]     exit 1 names what nobody tried
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORDS = { page: 'opened', control: 'used', address: 'given in an address' };

/** The readings as one: what -> key -> whether any suite used it. */
export function join(readings) {
  const all = Object.fromEntries(Object.keys(WORDS).map((w) => [w, {}]));
  for (const r of readings) for (const [what, keys] of Object.entries(r)) for (const [k, used] of Object.entries(keys)) all[what][k] = all[what][k] || used;
  return all;
}

/** { findings, counts, untried } of the joined readings under the policy. */
export function judge(all, policy) {
  const [findings, counts, untried] = [[], {}, []];
  const reasons = policy.untried || {};
  for (const [what, keys] of Object.entries(all)) {
    const names = Object.keys(keys).sort();
    counts[what] = { all: names.length, used: names.filter((k) => keys[k]).length };
    if (!names.length) findings.push(`no ${what} was seen: the readings are not whole`);
    for (const k of names) {
      const why = reasons[`${what} ${k}`];
      if (keys[k] && why !== undefined) findings.push(`${what} ${k}: is tried now, so it leaves untried in ui/tested.rhai`);
      else if (!keys[k] && why) untried.push(`${what} ${k}: ${why}`);
      else if (!keys[k]) findings.push(`${what} ${k}: never ${WORDS[what]} by a test in a browser`);
    }
  }
  for (const [k, why] of Object.entries(reasons)) {
    const [what, ...rest] = k.split(' ');
    if (!String(why).trim()) findings.push(`${k}: untried without a reason`);
    if (!all[what] || !(rest.join(' ') in all[what])) findings.push(`${k}: untried in ui/tested.rhai, and no page has it`);
  }
  return { findings, counts, untried };
}

async function main(argv) {
  const at = argv.indexOf('--json');
  const out = at >= 0 ? argv.splice(at, 2)[1] : null;
  const missing = argv.filter((f) => !existsSync(f));
  if (!argv.length || missing.length) { console.log(`ui-tested: no reading ${missing.join(', ') || 'was named'}`); return 1; }
  const policy = await createRequire(import.meta.url)('../test/ui-record.cjs').readRules();
  const all = join(argv.map((f) => JSON.parse(readFileSync(f, 'utf8'))));
  const { findings, counts, untried } = judge(all, policy);
  for (const u of untried) console.log(`untried ${u}`);
  for (const f of findings) console.log(`REFUSED ${f}`);
  if (out) writeFileSync(out, `${JSON.stringify({ counts, untried: untried.length, refused: findings.length }, null, 1)}\n`);
  console.log(`ui-tested: ${Object.entries(counts).map(([w, c]) => `${c.used} of ${c.all} ${w}${c.all === 1 ? '' : w === 'address' ? ' parameters' : 's'}`).join(', ')}; ${untried.length} untried with a reason, ${findings.length} refused`);
  return findings.length ? 1 : 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main(process.argv.slice(2)));

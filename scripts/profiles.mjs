#!/usr/bin/env node
// The shipped receive profiles (ADR 0026): profiles/**/manifest.rhai evaluated by the interpreter the
// page also runs, checked by the registry (native/profile), and written to server/profiles.json, which
// the radio, the page, the site and the MCP server take them from.
//
//   node scripts/profiles.mjs [--root <dir>]            write server/profiles.json
//   node scripts/profiles.mjs --check [--root <dir>]    1: it is not what the packages say
// Exit 2: a package does not hold; each finding is one line.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';

const here = resolve(fileURLToPath(import.meta.url), '../..');
const FILE = 'server/profiles.json';
const about = 'The receive profiles, evaluated from profiles/**/manifest.rhai by node scripts/profiles.mjs; do not edit.';

/** Every package of a tree: { records: { file: record }, findings, registry }. The interpreter is this checkout's own. */
export async function evaluate(root) {
  const rhai = await globalThis.WaveglassBands.interpreter(readFileSync(join(here, 'src/wasm/rhai.wasm')));
  const records = {};
  const findings = [];
  const files = readdirSync(join(root, 'profiles'), { recursive: true }).filter((n) => n.endsWith('manifest.rhai')).sort();
  for (const name of files) {
    const file = `profiles/${name}`;
    const { ok, error } = rhai(readFileSync(join(root, file), 'utf8'));
    if (error) findings.push(`${file}:${error.line || 1}:${error.column || 1}: ${error.message}`);
    else records[file] = ok;
  }
  const { ok, error } = rhai.call({ op: 'registry', authority: 'shipped', shipped: records, own: {} });
  for (const r of error ? error.refusals : []) findings.push(`${r.entity}: ${r.field ? `${r.field}: ` : ''}${r.message}`);
  return { records, findings, registry: ok };
}
/** One package to a line: a change reads as what changed. Then all of them with every value filled in from
 *  its block, as a radio offers them: what the page, the bands and the site read. */
const text = (records, registry) => `{\n "about": ${JSON.stringify(about)},\n "profiles": {\n${Object.entries(records).map(([k, r]) => `  ${JSON.stringify(k)}: ${JSON.stringify(r)}`).join(',\n')}\n },\n "registry": ${JSON.stringify(registry)}\n}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  const root = at > 0 ? resolve(process.argv[at + 1]) : here;
  const { records, findings, registry } = await evaluate(root);
  for (const f of findings) console.error(f);
  const count = Object.keys(records).length;
  if (findings.length) process.exitCode = 2;
  else if (!process.argv.includes('--check')) { writeFileSync(join(root, FILE), text(records, registry)); console.log(`profiles: ${count} written to ${FILE}`); }
  else if (readFileSync(join(root, FILE), 'utf8') !== text(records, registry)) { console.error(`${FILE} is not what the packages say: run node scripts/profiles.mjs`); process.exitCode = 1; }
  else console.log(`profiles: ${count} current`);
}

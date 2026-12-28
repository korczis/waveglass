#!/usr/bin/env node
// The shipped receive profiles (ADR 0026): profiles/**/manifest.rhai evaluated by the interpreter the
// page also runs, checked by the registry (native/profile), and written to server/profiles.json, which
// the radio, the page, the site and the MCP server take them from.
//
// A receiver of symbols has no package of its own: algoglyph's list says all there is to say of one, so its
// profile is derived from its block (native/profile/live.json) and a new row there is received without a line here.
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
const LIVE = 'native/profile/live.json';
const about = `The receive profiles, evaluated from profiles/**/manifest.rhai, and those of symbols derived from ${LIVE}, by node scripts/profiles.mjs; do not edit.`;

/** What a receiver whose points have two places says besides: the same words as the constellation's. */
const TWO = 'With two points the receiver can say locked at a wrong symbol rate too, so the rate has to be known.';

/** The records of the receivers that give points, by where each comes from. A signal is as wide as its symbol
 *  rate and its roll-off make it; the spike in the middle of a band is kept out of the widest. */
export function symbols(blocks) {
  return Object.fromEntries(blocks.filter((b) => Object.values(b.outputs).some((o) => o.domain === 'symbols')).map((b) => {
    const row = b.id.split('.').pop();
    const of = (name, key) => b.parameters[name][key] / (b.parameters[name].per || 1);
    const wide = (key) => Math.round(of('symbol-rate', key) * (1 + of('rolloff', key)));
    return [`${LIVE}#${row}`, { schema: 1, host: 1, id: `waveglass.profile.symbols.${row}`, version: b.version, label: b.label, short: row.toUpperCase(),
      about: `A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound.${b.table.length === 2 ? ` ${TWO}` : ''}`,
      group: ['digital', 'symbols'], aliases: [row], compose: { receiver: { block: b.id } },
      presentation: { step: 1000, stay: 30, occupied: wide('default'), dc_guard: wide('max') / 2 } }];
  }));
}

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
  Object.assign(records, symbols(JSON.parse(readFileSync(join(root, LIVE), 'utf8'))));
  const { ok, error } = rhai.call({ op: 'registry', authority: 'shipped', shipped: records, own: {} });
  for (const r of error ? error.refusals : []) findings.push(`${r.entity}: ${r.field ? `${r.field}: ` : ''}${r.message}`);
  return { records, findings, registry: ok };
}
/** One package to a line: a change reads as what changed. Then all of them with every value filled in from
 *  its block, as a radio offers them: what the page, the bands and the site read. */
export const text = (records, registry) => `{\n "about": ${JSON.stringify(about)},\n "profiles": {\n${Object.entries(records).map(([k, r]) => `  ${JSON.stringify(k)}: ${JSON.stringify(r)}`).join(',\n')}\n },\n "registry": ${JSON.stringify(registry)}\n}\n`;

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

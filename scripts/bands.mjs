#!/usr/bin/env node
// The bands (ADR 0006): bands/<id>.rhai evaluated by the interpreter the page also runs, checked
// against server/band.schema.json, completed by the conventions, and written to server/bands.json,
// from which the radio, the MCP server, the site and the tests take them.
//
//   node scripts/bands.mjs [--root <dir>]            write server/bands.json
//   node scripts/bands.mjs --check [--root <dir>]    1: it is not what the scripts say
// Exit 2: a script does not run or breaks the contract; each finding is one line.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import '../src/profiles.js';
import '../src/band-list.js';

const here = resolve(fileURLToPath(import.meta.url), '../..');
const { interpreter, check, complete } = globalThis.WaveglassBands;
const FILE = 'server/bands.json';
const about = 'The bands, evaluated from bands/*.rhai by node scripts/bands.mjs; do not edit.';

/** Every band of a tree: { bands, findings }. The interpreter is this checkout's own. */
export async function evaluate(root) {
  const rhai = await interpreter(readFileSync(join(here, 'src/wasm/rhai.wasm')));
  const schema = JSON.parse(readFileSync(join(here, 'server/band.schema.json'), 'utf8'));
  const kinds = globalThis.WaveglassProfiles.of(JSON.parse(readFileSync(join(here, 'server/profiles.json'), 'utf8')).registry.profiles);
  const findings = [];
  const bands = [];
  for (const file of readdirSync(join(root, 'bands')).filter((n) => n.endsWith('.rhai')).sort()) {
    const id = file.slice(0, -'.rhai'.length);
    const { ok, error } = rhai(readFileSync(join(root, 'bands', file), 'utf8'));
    if (error) { findings.push(`bands/${file}:${error.line || 1}:${error.column || 1}: ${error.message}`); continue; }
    const wrong = check(ok, schema);
    for (const k of ['mode', 'hear']) if (!wrong.length && ok[k] !== undefined && !kinds.has(ok[k])) wrong.push(`${k} is ${ok[k]}, which no receive profile is called`);
    const slug = !wrong.length && ok.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slug && slug !== id) wrong.push(`the band "${ok.label}" stands in ${slug}.rhai: its page and links are named after it`);
    findings.push(...wrong.map((w) => `bands/${file}: ${w}`));
    if (!wrong.length) bands.push(complete(id, ok, kinds));
  }
  // as they lie in the spectrum, from the lowest frequency up
  const { edges } = globalThis.WaveglassBandList;
  bands.sort((a, b) => edges(a).from - edges(b).from || edges(a).to - edges(b).to);
  return { bands, findings };
}
/** One band to a line, one channel after another: a change reads as what changed. */
const text = (bands) => `{\n "about": ${JSON.stringify(about)},\n "bands": [\n${bands.map((b) => `  ${JSON.stringify(b)}`).join(',\n')}\n ]\n}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  const root = at > 0 ? resolve(process.argv[at + 1]) : here;
  const { bands, findings } = await evaluate(root);
  for (const f of findings) console.error(f);
  if (findings.length) process.exitCode = 2;
  else if (!process.argv.includes('--check')) { writeFileSync(join(root, FILE), text(bands)); console.log(`bands: ${bands.length} written to ${FILE}`); }
  else if (readFileSync(join(root, FILE), 'utf8') !== text(bands)) { console.error(`${FILE} is not what bands/*.rhai say: run node scripts/bands.mjs`); process.exitCode = 1; }
  else console.log(`bands: ${bands.length} current`);
}

#!/usr/bin/env node
// The bands (ADR 0006): bands/<id>.rhai evaluated by the interpreter the page also runs, checked
// against server/band.schema.json, completed by the conventions, and written to server/bands.json,
// from which the radio, the MCP server, the site and the tests take them.
//
// With the bands of the frequency plan beside them they are the modules a frequency can lead to (ADR 0029):
// server/modules.json, and native/server/tests/data/modules.jsonl, what the page answers for frequencies at
// and beside every edge, to which the server's own answers are held.
//
//   node scripts/bands.mjs [--root <dir>]            write the three files
//   node scripts/bands.mjs --check [--root <dir>]    1: it is not what the scripts say
// Exit 2: a script does not run or breaks the contract; each finding is one line.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import '../src/profiles.js';
import '../src/band-list.js';
import '../src/allocations.js';
import '../src/modules.js';
import { beside } from './listed.mjs';

const here = resolve(fileURLToPath(import.meta.url), '../..');
const { interpreter, check, complete } = globalThis.WaveglassBands;
const about = 'The bands, evaluated from bands/*.rhai by node scripts/bands.mjs; do not edit.';

/** Every band of a tree: { bands, findings }. The interpreter is this checkout's own. */
export async function evaluate(root) {
  const rhai = await interpreter(readFileSync(join(here, 'src/wasm/rhai.wasm')));
  const schema = JSON.parse(readFileSync(join(here, 'server/band.schema.json'), 'utf8'));
  const kinds = globalThis.WaveglassProfiles.of(JSON.parse(readFileSync(join(here, 'server/profiles.json'), 'utf8')).registry.profiles);
  const { protocols } = JSON.parse(readFileSync(join(here, 'server/protocols.json'), 'utf8'));
  const stages = beside(here, 'drivers').filter((n) => n.endsWith('.json')).flatMap((n) => JSON.parse(readFileSync(join(here, 'drivers', n), 'utf8')).gains || []).map((s) => s.id);
  const findings = [];
  const bands = [];
  for (const file of beside(root, 'bands').filter((n) => n.endsWith('.rhai')).sort()) {
    const id = file.slice(0, -'.rhai'.length);
    const { ok, error } = rhai(readFileSync(join(root, 'bands', file), 'utf8'));
    if (error) { findings.push(`bands/${file}:${error.line || 1}:${error.column || 1}: ${error.message}`); continue; }
    const wrong = check(ok, schema);
    for (const k of ['mode', 'hear']) if (!wrong.length && ok[k] !== undefined && !kinds.has(ok[k])) wrong.push(`${k} is ${ok[k]}, which no receive profile is called`);
    if (!wrong.length) for (const id of Object.keys(ok.gain || {})) if (!stages.includes(id)) wrong.push(`gain.${id} is no gain stage of drivers/*.json: ${[...new Set(stages)].join(', ')}`);
    const slug = !wrong.length && ok.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slug && slug !== id) wrong.push(`the band "${ok.label}" stands in ${slug}.rhai: its page and links are named after it`);
    const band = !wrong.length && complete(id, ok, kinds);
    if (band) wrong.push(...globalThis.WaveglassModules.lacks(band, protocols)); // a panel nothing could ever fill
    findings.push(...wrong.map((w) => `bands/${file}: ${w}`));
    if (!wrong.length) bands.push(band);
  }
  // as they lie in the spectrum, from the lowest frequency up
  const { edges } = globalThis.WaveglassBandList;
  bands.sort((a, b) => edges(a).from - edges(b).from || edges(a).to - edges(b).to);
  const plan = globalThis.WaveglassAllocations.trim(JSON.parse(readFileSync(join(here, 'server/allocations/cz.json'), 'utf8')), 6e9);
  const modules = [...bands, ...globalThis.WaveglassAllocations.views(plan, 'en', bands, kinds, protocols)];
  return { bands, modules, protocols, findings };
}
/** Frequencies that try every way to a module: its edges, its middle, a channel, and just beside each. */
function asked(modules) {
  const { edges } = globalThis.WaveglassBandList;
  const near = modules.flatMap((b) => { const { from, to } = edges(b); return [from, to, (from + to) / 2, ...b.plan.slice(0, 2).map((c) => c.mhz * 1e6)]; });
  return [...new Set(near.flatMap((hz) => [hz - 7000, hz, hz + 7000]).map((hz) => Math.round(hz) / 1e6))].filter((mhz) => mhz >= 0.001).sort((a, b) => a - b);
}
/** One band to a line, one channel after another: a change reads as what changed. */
const text = (about, key, bands) => `{\n "about": ${JSON.stringify(about)},\n "${key}": [\n${bands.map((b) => `  ${JSON.stringify(b)}`).join(',\n')}\n ]\n}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  const root = at > 0 ? resolve(process.argv[at + 1]) : here;
  const { bands, modules, protocols, findings } = await evaluate(root);
  const { told, decoders } = globalThis.WaveglassModules;
  const files = {
    'server/bands.json': text(about, 'bands', bands),
    'server/modules.json': text('Every module a frequency can lead to: the bands of bands/*.rhai, then those of the frequency plan (use), each with its decoders; by node scripts/bands.mjs; do not edit.',
      'modules', modules.map((b) => ({ ...b, decoders: decoders(b, protocols).map(({ id, label }) => ({ id, label })) }))),
    'native/server/tests/data/modules.jsonl': asked(modules).map((mhz) => { const { by, name, module } = told(modules, protocols, mhz); return `${JSON.stringify([mhz, by, name, module && module.id])}\n`; }).join(''),
  };
  for (const f of findings) console.error(f);
  if (findings.length) process.exitCode = 2;
  else if (!process.argv.includes('--check')) {
    for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); }
    console.log(`bands: ${bands.length} written, ${modules.length} modules`);
  } else {
    const stale = Object.entries(files).filter(([f, t]) => !existsSync(join(root, f)) || readFileSync(join(root, f), 'utf8') !== t).map(([f]) => f);
    for (const f of stale) console.error(`${f} is not what bands/*.rhai say: run node scripts/bands.mjs`);
    if (stale.length) process.exitCode = 1; else console.log(`bands: ${bands.length} current, ${modules.length} modules`);
  }
}

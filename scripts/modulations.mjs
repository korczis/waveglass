// Every modulation of algoglyph, as a committed snapshot the page, the API and MCP read.
//
// algoglyph lists its modulations itself (the capability algoglyph.dsp.modulations; its reference answer
// is kept in its repository and tested there). This takes that answer at the revision algoglyph's site
// serves, and from its catalogue the modulations that are planned.
//
//   node scripts/modulations.mjs            write server/modulations.json
//   node scripts/modulations.mjs --check    exit 0 current, 1 stale, 12 could not tell (no network)
//   [--root <dir>]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BASE, fetchCatalogue } from './plates.mjs';

const RAW = 'https://raw.githubusercontent.com/korczis/algoglyph/';
const ROWS = 'crates/algoglyph-kernels/fixtures/dsp-modulations/reference.result.json';
const FILE = 'server/modulations.json';

/** The planned modulations of the catalogue that no row is: "x-modulation" where no row is x or x-…. */
export function planned(entries, rows) {
  const made = (stem) => rows.some((r) => [r.id, ...r.aliases].some((n) => n === stem || n.startsWith(`${stem}-`)));
  return entries.filter((e) => e.status === 'planned' && e.id.endsWith('-modulation') && !made(e.id.slice(0, -'-modulation'.length)))
    .map((e) => ({ id: e.id, name: e.title, family: 'planned', family_name: 'Planned', aliases: [], live: false, planned: true, source: '' }));
}
export function snapshot(answer, entries, revision) {
  const rows = answer.result && answer.result.modulations;
  if (!Array.isArray(rows) || !rows.length) throw new Error('algoglyph gave no list of modulations');
  const kept = rows.map(({ id, name, family, family_name, aliases, live, source }) => ({ id, name, family, family_name, aliases, live, planned: false, source }));
  return { about: 'Every modulation algoglyph has or plans, by node scripts/modulations.mjs; do not edit.', source: `${RAW}${revision}/${ROWS}`, revision, modulations: [...kept, ...planned(entries, rows)] };
}
/** One modulation to a line. */
export const text = ({ modulations, ...head }) => `${JSON.stringify(head, null, 1).slice(0, -2)},\n "modulations": [\n${modulations.map((m) => `  ${JSON.stringify(m)}`).join(',\n')}\n ]\n}\n`;

export async function main(argv, { log = console.log, err = console.error, fetchImpl = fetch } = {}) {
  const at = argv.indexOf('--root');
  const file = join(at >= 0 ? resolve(argv[at + 1]) : join(dirname(fileURLToPath(import.meta.url)), '..'), FILE);
  let fresh;
  try {
    const { catalogue, revision } = await fetchCatalogue(process.env.ALGOGLYPH_BASE || BASE, fetchImpl);
    if (!revision) throw Object.assign(new Error('algoglyph does not say its revision'), { unreachable: true });
    const res = await fetchImpl(`${RAW}${revision}/${ROWS}`, { signal: AbortSignal.timeout(20000) })
      .catch((e) => { throw Object.assign(e, { unreachable: true }); });
    if (!res.ok) throw Object.assign(new Error(`${RAW}${revision}/${ROWS}: HTTP ${res.status}`), { unreachable: res.status !== 404 });
    fresh = snapshot(await res.json(), catalogue.entries, revision);
  } catch (e) {
    (e.unreachable ? log : err)(`${e.unreachable ? 'could not tell: ' : ''}${e.message}`);
    return e.unreachable ? 12 : 1;
  }
  if (!argv.includes('--check')) {
    writeFileSync(file, text(fresh));
    log(`${FILE}: ${fresh.modulations.length} modulations of algoglyph ${fresh.revision.slice(0, 8)}`);
    return 0;
  }
  // another revision with the same rows is no change
  const rows = (s) => JSON.stringify(s.modulations);
  if (rows(JSON.parse(readFileSync(file, 'utf8'))) === rows(fresh)) { log(`${FILE}: ${fresh.modulations.length} modulations, current`); return 0; }
  err(`${FILE} is not what algoglyph has now: run node scripts/modulations.mjs`);
  return 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));

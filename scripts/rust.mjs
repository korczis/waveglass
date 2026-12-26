// What the pages and the figures say of the server is read from its source, so a constant that moves
// or is renamed fails the build in words, and a page never states an old one.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/bands.js';
import '../src/profiles.js';

const number = (text) => Number(text.replace(/_/g, ''));
const source = (root, file) => readFileSync(join(root, file), 'utf8');

/** The match of `re` in a source, or an error that says what was looked for. */
export function find(root, file, re, what) {
  const m = re.exec(source(root, file));
  if (!m) throw new Error(`${file}: cannot read ${what}`);
  return m;
}

/** `const NAME: T = value;`: a number, a list of numbers, or the seconds of a Duration. */
export function constant(root, file, name) {
  const text = find(root, file, new RegExp(`^(?:pub(?:\\(crate\\))? )?const ${name}: [^=]+ = ([^;]+);`, 'm'), name)[1].trim();
  const list = /^\[(.*)\]$/s.exec(text);
  if (list) return list[1].split(',').map((x) => x.trim()).filter(Boolean).map(number);
  const n = number((/^Duration::from_secs\((\d+)\)$/.exec(text) || [0, text])[1]);
  if (Number.isNaN(n)) throw new Error(`${file}: ${name} is no number: ${text}`);
  return n;
}

/** What can be received: the shipped profiles with every value filled in (scripts/profiles.mjs), each with
 *  the name its page and its links go by. `path` is the older name of its receiver, for the DSP chain. */
export function modes(root) {
  const { profiles } = JSON.parse(source(root, 'server/profiles.json')).registry;
  const kinds = globalThis.WaveglassProfiles.of(profiles);
  return [...kinds.quick, ...kinds.others].map((p) => ({ ...p, name: kinds.name(p.id), id_full: p.id, id: p.aliases[0] || p.id.split('.').slice(2).join('-'), path: kinds.kin(p.id), width: p.parameters.width || null }));
}

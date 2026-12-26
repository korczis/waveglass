// What the pages and the figures say of the server is read from its source, so a constant that moves
// or is renamed fails the build in words, and a page never states an old one.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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

/** The receiver's modes, each with the range of its channel filter in Hz. */
export function modes(root) {
  const file = 'native/receiver.rs';
  const all = [...source(root, file).matchAll(/Mode \{ id: "(\w+)", label: "([^"]+)", width: ([\d_]+), min: ([\d_]+), max: ([\d_]+), step: ([\d_]+) \}/g)]
    .map((m) => ({ id: m[1], bandwidth: number(m[3]), min: number(m[4]), max: number(m[5]), step: number(m[6]), label: m[2] }));
  if (!all.length) throw new Error(`${file}: cannot read MODES`);
  return all;
}

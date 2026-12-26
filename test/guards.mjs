// The cases a proof carries in its own file, read for the page's code to answer: Lean holds the
// proven definitions to them while it builds (`#guard name arguments = answer`), and a test holds the
// module to the same lines, so that neither can move without the other.
//
//   for (const [args, answer, line] of guards('Tabs', 'beside')) assert.deepEqual(..., answer, line)
//
// Numbers, booleans and strings stand as they are; `none` is null, `some x` is x, a tuple is an array.
import { readFileSync } from 'node:fs';

/** The values written in `text`, one after another; `names` are the lists the file gives a name. */
export function values(text, names = {}) {
  const tokens = text.match(/"[^"]*"|-?\d+|\w+|[()[\],]/g) || [];
  let i = 0;
  const some = (end) => {
    const all = [];
    while (tokens[i] !== end) { all.push(value()); if (tokens[i] === ',') i += 1; }
    i += 1;
    return all;
  };
  function value() {
    const t = tokens[i++];
    if (t === '[') return some(']');
    if (t === '(') { const all = some(')'); return all.length > 1 ? all : all[0]; }
    if (t === 'some') return value();
    if (t in names) return names[t];
    if (!/^("|-?\d)|^(true|false)$|^none$/.test(t)) throw new Error(`${t} is no value: ${text}`);
    return t === 'none' ? null : JSON.parse(t);
  }
  const all = [];
  while (i < tokens.length) all.push(value());
  return all;
}

/** [arguments, answer, line] of each case of the definition `name` in proofs/Waveglass/<file>.lean. */
export function guards(file, name) {
  const text = readFileSync(new URL(`../proofs/Waveglass/${file}.lean`, import.meta.url), 'utf8');
  const names = Object.fromEntries([...text.matchAll(/^def (\w+) : List \S+ := (\[.*\])$/gm)].map(([, n, v]) => [n, values(v)[0]]));
  const cases = [...text.matchAll(new RegExp(`^#guard ${name} (.*) = (.*)$`, 'gm'))].map(([line, args, answer]) => [values(args, names), values(answer, names)[0], line]);
  if (!cases.length) throw new Error(`${file}.lean has no case of ${name}`);
  return cases;
}

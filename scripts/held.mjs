// What holds the code behind a page (rules project.proven-and-measured, project.no-thin-page): proofs/registry.json names
// for each module its test, its benchmark and its Lean proof, and this says which of its modules an entity rests on.
// Only what the repository states counts, and where it states nothing the page has no such table:
//   a DSP stage   the modules its article links, and the labs the article holds with the modules they run
//   a protocol    the same, and the files of the decoder its record names: its coding, its checks, the fields and the burst
//   a feature     the modules its record names, and those whose own test one of its lines of evidence is in. A test file that
//                 is registered for several modules says of none of them that it is meant, so it adds nothing
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { labs } from './labs.mjs';
import { parts } from './papers.mjs';

const REGISTRY = 'proofs/registry.json';
const DECODER = 'native/rhai/protocol';

/** The theorems of a Lean file with the line of each. */
export const theorems = (text) => text.split('\n').flatMap((l, i) => {
  const m = /^(?:@\[[^\]]*\]\s*)?(?:private |protected )?theorem ([^\s:({[]+)/.exec(l);
  return m ? [{ name: m[1], line: i + 1 }] : [];
});

/** The registry as a page says it: a module's name to its test, its benchmark and its proof, or why it has none. */
export function loadHeld(root) {
  const registry = JSON.parse(readFileSync(join(root, REGISTRY), 'utf8'));
  const read = {};
  return new Map(Object.entries(registry).map(([module, { test, bench, proof }]) => [module, { module, test, bench,
    ...(proof.none ? { none: proof.none } : { proof, theorems: read[proof] = read[proof] || theorems(readFileSync(join(root, proof), 'utf8')) }) }]));
}

/** The entries of `modules`, each once, in the order they are named; what is not registered is left out. */
const of = (held, modules) => [...new Set(modules)].flatMap((m) => held.get(m) || []);

/** The modules an article rests on: the files it links, its labs and what they run. */
const byArticle = ({ article }) => (article ? [...[...article.body.matchAll(/\]\(file:([^)#\s]+)\)/g)].map((m) => m[1]),
  ...parts(article.body).labs.flatMap((id) => [`src/labs/${id}.js`, ...(labs[id].uses || []).map((f) => `src/${f}`)])] : []);

/** The files of the decoder that a record of a keyed device goes through, as `Coding::of` and `proof` of native/rhai/protocol choose them. */
export function decoder({ line, checks }) {
  if (!line) return []; // aircraft have a receiver of their own
  const coding = line.code ? [line.code, 'cells'] : line.complement ? ['complement', 'pairs'] : ['pairs'];
  return [...coding.map((c) => `coding/${c}`), 'burst', 'field', ...(line.open ? ['states'] : []), ...new Set(checks.map((c) => `check/${c.kind}`))].map((f) => `${DECODER}/${f}.rs`);
}

export const ofStage = (held, s) => of(held, byArticle(s));
export const ofProtocol = (held, p) => of(held, [...decoder(p), ...byArticle(p)]);
export function ofFeature(held, f) {
  const files = f.row.cells.tested.evidence.map((e) => e.file);
  const tested = (file) => [...held.values()].filter((h) => h.test === file);
  return of(held, [...[...held.keys()].filter((m) => f.body.includes(m)), ...files, ...files.flatMap((x) => (tested(x).length === 1 ? [tested(x)[0].module] : []))]);
}

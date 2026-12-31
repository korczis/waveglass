// What the code behind a page is tested with and what of it is proven (rules project.proven-and-measured, project.no-thin-page):
// proofs/registry.json names for each module its test, its benchmark and its Lean proof. Which modules are an entity's is stated,
// never inferred: that an article links a file, or that one test file covers several, says nothing of what an entity rests on.
//   a DSP stage   the modules of STAGES below, whose stated subject is that stage; most stages are algoglyph's and have none here
//   a protocol    the files of the decoder its record goes through: its coding, its checks, the fields and the burst
//   a feature     the modules its record names, `- module: <path>` under `## Evidence`
//   an article    the labs it holds, in a table of their own: they show the subject and are not the receiver
// Every row says what the test and the proof are about in the words their own files begin with, and of a file that speaks of
// several modules only the theorems of those in use are shown.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parts } from './papers.mjs';

const REGISTRY = 'proofs/registry.json';
const DECODER = 'native/rhai/protocol';
/** What is written here for a stage; the rest of its work is done by algoglyph's kernels, which are proven and tested there. */
const STAGES = {
  waterfall: ['src/waterfall.js', 'src/rows.js', 'src/ramp.js'],
  'channel-filter': ['native/receiver.rs'],
  symbols: ['native/symbols.rs'],
};

const flat = (s) => s.replace(/\s+/g, ' ').trim();
const base = (path) => path.split('/').pop();
/** The comment a Lean file begins with, by its paragraphs and the points of its lists. */
export const header = (text) => (/\/-!?\s*([\s\S]*?)-\//.exec(text) || [, ''])[1].replace(/^# .*\n+/, '').trim().split(/\n\s*\n|\n(?=\s*- )/).map((p) => flat(p.replace(/\*\*/g, '').replace(/^\s*- /, ''))).filter(Boolean);
/** The first sentence a source or a Lean file says of itself. */
export function about(text) {
  const lines = text.split('\n');
  const end = lines.findIndex((l) => !/^\/\//.test(l));
  const said = flat(/^\/\//.test(text) ? lines.slice(0, end < 0 ? undefined : end).map((l) => l.replace(/^\/\/!? ?/, '')).join(' ') : header(text)[0] || '');
  return (/^(.+?[.])(?=\s|$)/.exec(said) || [, said])[1];
}

/** The pieces of a Lean file: each definition and theorem with its line, its own text and the headings and words before it. */
function pieces(text) {
  const out = [];
  let [section, doc] = ['', ''];
  text.split('\n').forEach((l, i) => {
    const m = /^(?:@\[[^\]]*\]\s*)?(?:private |protected )?(theorem|def|abbrev) ([^\s:({[]+)/.exec(l);
    if (/^\/-! /.test(l)) { section = ''; doc = l; } else if (/^\/-- /.test(l)) doc = l;
    else if (m) { out.push({ name: m[2], line: i + 1, theorem: m[1] === 'theorem', text: l, doc, section }); doc = ''; return; }
    else if (doc) doc += ` ${l}`;
    else if (out.length) out.at(-1).text += `\n${l}`;
    if (/^\/-! ## /.test(l)) section = String(i);
  });
  return out;
}
/** The theorems of a Lean file with the line of each. */
export const theorems = (text) => pieces(text).filter((p) => p.theorem).map(({ name, line }) => ({ name, line }));

/**
 * The theorems of a file that several modules share, without those that are only about modules not in use. A piece is a module's
 * where its name begins with it, its own words name `<module>.rs::`, or it speaks of a piece that is; what stands in one section
 * with such a definition belongs there too, and a lemma to those that use it; the theorems a file sets in bold are its own. What is nobody's is everybody's.
 */
export function theoremsOf(text, sharing, using) {
  const all = pieces(text);
  const stem = (m) => base(m).replace(/\.\w+$/, '');
  const ids = sharing.map(stem).filter((id) => id !== 'mod'); // a folder's own file speaks for all of it
  const has = (s, name) => new RegExp(`(?<![\\w.])${name.replace(/[.?']/g, '\\$&')}(?![\\w'])`).test(s);
  const own = new Map(all.map((p) => [p, new Set(ids.filter((id) => new RegExp(`^${id}(?:Of|_|$)`).test(p.name) || p.doc.includes(`${id}.rs::`)))]));
  for (const p of all) if (!own.get(p).size) for (const q of all) if (!q.theorem && own.get(q).size && has(p.text, q.name)) for (const id of own.get(q)) own.get(p).add(id);
  for (const p of all) if (!own.get(p).size && p.section) for (const q of all) if (!q.theorem && q.section === p.section) for (const id of own.get(q)) own.get(p).add(id);
  for (const p of [...all].reverse()) {
    const users = p.theorem && !p.doc.includes('**') && !own.get(p).size ? all.filter((q) => q.line > p.line && has(q.text, p.name)) : [];
    if (users.every((q) => own.get(q).size)) for (const q of users) for (const id of own.get(q)) own.get(p).add(id);
  }
  const used = using.map(stem);
  return all.filter((p) => p.theorem && (!own.get(p).size || used.some((id) => own.get(p).has(id)))).map(({ name, line }) => ({ name, line }));
}

/** The registry as a page says it: a module's name to its test, its benchmark and its proof, or why it has none. */
export function loadHeld(root) {
  const read = {};
  const text = (f) => (read[f] ??= readFileSync(join(root, f), 'utf8'));
  return new Map(Object.entries(JSON.parse(text(REGISTRY))).map(([module, { test, bench, proof }]) => [module, { module, test, testAbout: about(text(test)), bench,
    ...(proof.none ? { none: proof.none } : { proof, proofAbout: about(text(proof)) }) }]));
}

/** The entries of `modules`, each once and in their order. */
const of = (held, modules, who) => [...new Set(modules)].map((m) => {
  if (!held.has(m)) throw new Error(`${who}: ${m} is not in ${REGISTRY}`);
  return held.get(m);
});
/** The Lean files behind these modules: what each says it is about and where its limits are, and its theorems on them. */
export function proofsOf(root, held, its) {
  return [...new Set(its.flatMap((h) => h.proof || []))].map((file) => {
    const text = readFileSync(join(root, file), 'utf8');
    const by = (list) => list.filter((h) => h.proof === file).map((h) => h.module);
    const all = theorems(text);
    const decoder = its.every((h) => h.module.startsWith(`${DECODER}/`)); // elsewhere a file is shown whole
    return { file, says: header(text), all: all.length, theorems: decoder ? theoremsOf(text, by([...held.values()]), by(its)) : all };
  });
}

/** The files of the decoder that a record of a keyed device goes through, as `Coding::of` and `proof` of native/rhai/protocol choose them. */
export function decoder({ line, checks }) {
  if (!line) return []; // aircraft have a receiver of their own, algoglyph's
  const coding = line.code ? [line.code, 'cells'] : line.complement ? ['complement', 'pairs'] : ['pairs'];
  return [...coding.map((c) => `coding/${c}`), 'burst', 'field', ...(line.open ? ['states'] : []), ...new Set(checks.map((c) => `check/${c.kind}`))].map((f) => `${DECODER}/${f}.rs`);
}

export const ofStage = (held, s) => of(held, STAGES[s.id] || [], `stage ${s.id}`);
export const ofProtocol = (held, p) => of(held, decoder(p), `protocol ${p.id}`);
export const ofFeature = (held, f) => of(held, (f.sections.Evidence || []).flatMap(([k, v]) => (k === 'module' ? [v] : [])), f.path);
/** The labs an article holds: the lab's own file alone, not the arithmetic it shares with the others. */
export const ofLabs = (held, { article }, who) => of(held, article ? parts(article.body).labs.map((id) => `src/labs/${id}.js`) : [], who);
/** What a page shows of an entity: its modules, their proofs, and its article's labs, each only where there is one. */
export function heldBy(root, held, x, modules) {
  const labs = ofLabs(held, x, x.id);
  const [proofs, shown] = [proofsOf(root, held, modules), proofsOf(root, held, labs)];
  return { ...x, ...(modules.length && { proven: modules }), ...(proofs.length && { proofs }), ...(labs.length && { labs }), ...(shown.length && { labProofs: shown }) };
}

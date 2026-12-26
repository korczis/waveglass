// What makes an article of the site a paper (rule project.articles-are-papers): its equations, its
// literature, and the parts it must have. scripts/guide-render.mjs renders with it.
//
//   $…$                      mathematics in a sentence
//   $$ … $$                  an equation on its own lines; <a id="eq-<id>"></a> under it numbers it, and
//                            a \qquad in it is where a narrow page may break it
//   [(3)](#eq-<id>)          its number, which must be the one it has
//   [Shannon, 1949](#ref-<key>)   a work of docs/guides/references.json, by the label its entry gives
//   [any words](#lab-<id>)   a lab of this article
//   <!-- lab:<id> -->        the lab itself, a model of src/labs/ with tasks (scripts/labs.mjs)
//   <!-- references:begin --> … <!-- references:end -->   the works it cites, in the order it first does,
//                            written by scripts/figures.mjs under ## References, so GitHub shows them too
//
// The mathematics becomes MathML when the page is built (Temml), which every browser draws and a
// screen reader reads: the page loads nothing for it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import temml from 'temml';
import { esc } from './routes.mjs';

const FILE = 'docs/guides/references.json';
/** What an article is held to, once it is a paper. */
export const PAPER = { words: 2500, references: 5, equations: 5, labs: 2, opens: 'Abstract', says: ['Limits', 'Conclusion'] };

/** Mathematics as MathML, or an error naming where it cannot be read. */
export function math(tex, where, displayMode = false) {
  try {
    return temml.renderToString(tex.trim(), { displayMode, throwOnError: true });
  } catch (e) {
    throw new Error(`${where}: cannot read the mathematics ${tex.trim()}: ${e.message}`);
  }
}

/** Every work the site may cite, by its key. */
export const works = (root) => JSON.parse(readFileSync(join(root, FILE), 'utf8')).references;
const surname = (author) => author.replace(/^(?:\S+\. )+/, '');
/** The list of works in an article's Markdown, between its markers; the page renders its own. */
export const REFERENCES = /(<!-- references:begin -->\n)[\s\S]*?(<!-- references:end -->)/;
/** Where in its journal or series a work stands. */
const place = (w) => w.number || `${w.volume}(${w.issue}), ${w.pages}`;
/** How a text names a work: "Shannon, 1949", "Cooley and Tukey, 1965", "Rice et al., 1948". */
export function citation({ authors, year }) {
  const [a, b, c] = authors.map(surname);
  return `${c ? `${a} et al.` : b ? `${a} and ${b}` : a}, ${year}`;
}

/** The equations, works and labs of an article's Markdown, each in the order it first names it. */
export function parts(body) {
  const all = (re) => [...new Set([...body.matchAll(re)].map((m) => m[1]))];
  return { equations: all(/^<a id="eq-([a-z]+)"><\/a>$/gm), cites: all(/\]\(#ref-([a-z0-9]+)\)/g), labs: all(/^<!-- lab:([a-z]+) -->$/gm) };
}

/** Where a link inside the article leads, or an error: a number or a label is held to what it names. */
export function within(target, label, { equations, labs }, known, where) {
  const [, kind, id] = /^#(eq|ref|lab)-([a-z0-9]+)$/.exec(target) || [];
  const say = (what) => { throw new Error(`${where}: ${what}`); };
  if (kind === 'eq') {
    if (!equations.includes(id)) say(`a link to the equation ${id}, which it does not have`);
    const number = `(${equations.indexOf(id) + 1})`;
    if (label !== number) say(`the equation ${id} is ${number}, not ${label}`);
    return target;
  }
  if (kind === 'ref') {
    if (!known[id]) say(`it cites ${id}, which is no work of ${FILE}`);
    if (label !== citation(known[id])) say(`the work ${id} is cited as ${citation(known[id])}, not ${label}`);
    return target;
  }
  if (kind !== 'lab' || !labs.includes(id)) say(`a link to ${target}, which is no equation, work or lab of it`);
  return `${target}-frame`;
}

/** An equation on its own lines, with its number where it has one. */
export function equation(tex, id, number, where, cls) {
  return `<div class="not-prose flex items-center gap-3 my-3 py-2 overflow-x-auto ${cls}" tabindex="0" role="group" aria-label="${number ? `Equation ${number}` : 'An equation'}"${id ? ` id="eq-${id}"` : ''}>`
    + `<div class="flex flex-wrap grow gap-x-10 gap-y-2 justify-center text-sm sm:text-base" translate="no">${tex.split('\\qquad').map((part) => `<div>${math(part, where, true)}</div>`).join('')}</div>${number ? `<span class="shrink-0 text-body" translate="no">(${number})</span>` : ''}</div>`;
}

const doi = (w) => `https://doi.org/${w.doi}`;
/** The works an article cites, as a list a citation leads into. */
export function referencesSpec(cites, known, cls) {
  const item = (key) => {
    const w = known[key];
    return `<li id="ref-${key}">${esc(w.authors.join(', '))}: <a class="${cls}" href="${esc(doi(w))}">${esc(w.title)}</a>. <cite>${esc(w.in)}</cite> ${esc(place(w))}, ${w.year}.</li>`;
  };
  return { type: 'prose', id: 'references', anchor: true, wide: true, title: 'References', source: FILE,
    html: `<ol translate="no" lang="en">${cites.map(item).join('')}</ol>` };
}
/** An article's Markdown with its list of works written anew; one without a list stays as it is. */
export const withReferences = (text, known) => text.replace(REFERENCES, (_, a, b) => `${a}${parts(text).cites.map((k, i) => {
  const w = known[k];
  return `${i + 1}. <a id="ref-${k}"></a>${w.authors.join(', ')}: [${w.title}](${doi(w)}). *${w.in}* ${place(w)}, ${w.year}.\n`;
}).join('')}${b}`);
/** Each article's list written anew in its file, or with `check` only told of; how many were stale. */
export function writeReferences(root, paths, check) {
  const known = works(root);
  return paths.filter((path) => {
    const was = readFileSync(join(root, path), 'utf8');
    const now = withReferences(was, known);
    if (now === was) return false;
    if (check) console.error(`stale: the references of ${path} (run: node scripts/figures.mjs)`);
    else writeFileSync(join(root, path), now);
    return check;
  }).length;
}
/** The same for schema.org. */
export const citations = (cites, known) => cites.map((k) => ({ '@type': 'ScholarlyArticle', name: known[k].title, url: doi(known[k]),
  author: known[k].authors.map((name) => ({ '@type': 'Person', name })), datePublished: String(known[k].year) }));

/** What an article lacks to be a paper; empty when it is one. */
export function lacks({ body, sections }) {
  const { equations, cites, labs } = parts(body);
  const words = body.split(/\s+/).filter((w) => /[a-z]{2}/i.test(w)).length;
  const short = (have, need, what) => (have < need ? [`${have} ${what} of ${need}`] : []);
  return [...(sections[0] === PAPER.opens ? [] : [`it does not open with ${PAPER.opens}`]),
    ...PAPER.says.filter((s) => !sections.includes(s)).map((s) => `no section ${s}`),
    ...(REFERENCES.test(body) ? [] : ['no references']),
    ...short(words, PAPER.words, 'words'), ...short(equations.length, PAPER.equations, 'equations'),
    ...short(cites.length, PAPER.references, 'works cited'), ...short(labs.length, PAPER.labs, 'labs')];
}

/** What is wrong with the list of articles that are not papers yet. `was`: the trunk's, or null. */
export function judge(articles, baseline, was) {
  const wrong = [];
  for (const a of articles) {
    const gaps = lacks(a);
    if (gaps.length && !baseline.includes(a.path)) wrong.push(`${a.path}: ${gaps.join(', ')}`);
    if (!gaps.length && baseline.includes(a.path)) wrong.push(`${a.path}: it is a paper, so it leaves scripts/papers-baseline.json`);
  }
  for (const p of baseline) {
    if (!articles.some((a) => a.path === p)) wrong.push(`${p}: gone, so it leaves scripts/papers-baseline.json`);
    if (was && !was.includes(p)) wrong.push(`${p}: added to scripts/papers-baseline.json, which only shrinks`);
  }
  return wrong;
}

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
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import temml from 'temml';
import { GITHUB, esc } from './escape.mjs';

const FILE = 'docs/guides/references.json';
/** What an article is held to, once it is a paper. */
export const PAPER = { words: 2500, drawn: 2200, references: 5, equations: 5, labs: 2, opens: 'Abstract', says: ['Limits', 'Conclusion'] };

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

const CODE = /^```.*\n[\s\S]*?^```$/gm;
const EQUATION = /^\$\$\n([\s\S]*?)^\$\$$(?:\n<a id="eq-([a-z]+)"><\/a>$)?/gm;
/** An article's Markdown without its blocks of code, which are shown as they stand: nothing in them is a heading, an equation, a citation or a lab. */
export const read = (body) => body.replace(CODE, '');
/** A link of a text, not in its code and not without words: [what it says, where it leads]. */
const LINKS = /\[([^\]]*[^\]\s][^\]]*)\]\(([^)\s]+)\)/g;
/** Its sections, each with its heading as the page has it and what stands under it. */
export const sectionsOf = (body) => read(body).split(/^(?=## )/m).filter((s) => s.startsWith('## '))
  .map((s) => { const [head, ...lines] = s.split('\n'); return { title: head.slice(3).trim(), text: lines.join('\n') }; });

/** The equations, works and labs of an article's Markdown, each in the order it first names it. */
export function parts(body) {
  const once = (list) => [...new Set(list)];
  return { equations: once([...read(body).matchAll(EQUATION)].filter(([, tex, id]) => id && tex.trim()).map((m) => m[2])),
    cites: once([...read(body).replace(/`[^`]*`/g, '').matchAll(LINKS)].filter(([, , to]) => to.startsWith('#ref-')).map(([, , to]) => to.slice(5))),
    labs: once([...read(body).matchAll(/^<!-- lab:([a-z]+) -->$/gm)].map((m) => m[1])) };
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

/** A piece of a page as the text it shows, its marks taken off and its entities read. */
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
  .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', amp: '&' })[name]);
/** The words a reader reads in a piece of a page, each with letters in it: no formula, no code, and no mark. */
export const wordsOf = (html) => textOf(html.replace(/<(pre|code|math)\b[\s\S]*?<\/\1>/g, ' ')).split(/\s+/).filter((w) => /[a-z]{2}/i.test(w)).length;
/** Where the links of a piece of a page lead, those that show a letter or a digit. */
export const linksOf = (html) => [...html.matchAll(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].filter(([, , shown]) => /[\p{L}\p{N}]/u.test(textOf(shown))).map(([, to]) => to);
/** What the page of an article holds, from the parts it is made of (articleSpecs of scripts/guide-render.mjs): judged is what is drawn,
 *  so whatever Markdown drops, hides or turns into a formula is not counted. The list of works is not the article's own text. */
export function shown(specs) {
  const text = specs.filter((s) => s.type === 'prose' && s.id !== 'references');
  const html = text.map((s) => s.html).join('\n');
  return { sections: text.map((s) => s.title), words: wordsOf(html), references: specs.some((s) => s.id === 'references'),
    equations: new Set([...html.matchAll(/<div [^>]*aria-label="Equation \d+" id="(eq-[a-z]+)">([\s\S]*?<\/math>)/g)].filter(([, , tex]) => /<m[ino]\b[^>]*>[^<]/.test(tex)).map(([, id]) => id)).size,
    cites: new Set(linksOf(html).filter((to) => to.startsWith('#ref-'))).size, labs: specs.filter((s) => s.kind === 'lab').length };
}

/** What an article lacks to be a paper, of its Markdown and of the parts of its page; empty when it is one. */
export function lacks({ body }, specs) {
  const { sections, words, references, equations, cites, labs } = shown(specs);
  const written = body.split(/\s+/).filter((w) => /[a-z]{2}/i.test(w)).length;
  const short = (have, need, what) => (have < need ? [`${have} ${what} of ${need}`] : []);
  return [...(sections[0] === PAPER.opens ? [] : [`it does not open with ${PAPER.opens}`]),
    ...PAPER.says.filter((s) => !sections.includes(s)).map((s) => `no section ${s}`),
    ...(references ? [] : ['no references']),
    ...short(written, PAPER.words, 'words'), ...short(words, PAPER.drawn, 'words on its page'), ...short(equations, PAPER.equations, 'equations'),
    ...short(cites, PAPER.references, 'works cited'), ...short(labs, PAPER.labs, 'labs')];
}

/** The articles still to be written: for each folder that is judged, the paths of those in it that are no papers yet. */
export const BASELINE = 'scripts/papers-baseline.json';
/** The trunk's list, or null when the trunk has none; without a trunk to compare with, an error: nothing would say whether the list grew. */
export function trunkBaseline(root, trunk = 'origin/main') {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!git('ls-tree', '--name-only', trunk, BASELINE).trim()) return null;
  const was = JSON.parse(git('show', `${trunk}:${BASELINE}`));
  // it was a plain list while only the guides and the stages were judged
  return Array.isArray(was) ? Object.fromEntries(['docs/guides', 'docs/stages'].map((dir) => [dir, was.filter((path) => dirname(path) === dir)])) : was;
}
/**
 * What is wrong with the list of articles that are not papers yet. `was`: the trunk's, or null; `specsOf`: the parts of an article's page. A
 * folder the trunk does not judge yet comes with all it lacks; one it judges only gets shorter, and
 * never leaves the list, so that it cannot come back longer.
 */
export function judge(articles, baseline, was, specsOf) {
  const wrong = [];
  const held = new Set(Object.values(baseline).flat());
  for (const a of articles) {
    for (const url of a.body.match(/https?:\/\/[^\s)\]>"]+/g) || []) if (GITHUB.test(url)) wrong.push(`${a.path}: it sends its reader to ${url}; link the page of this site (file:<path> or an entity)`);
    const gaps = lacks(a, a.body ? specsOf(a) : []);
    if (gaps.length && !held.has(a.path)) wrong.push(`${a.path}: ${gaps.join(', ')}`);
    if (!gaps.length && held.has(a.path)) wrong.push(`${a.path}: it is a paper, so it leaves ${BASELINE}`);
  }
  for (const dir of new Set([...articles.map((a) => dirname(a.path)), ...Object.keys(was || {})])) {
    if (!baseline[dir]) wrong.push(`${dir}: it is judged, so it stays in ${BASELINE}, if only as an empty list`);
  }
  for (const [dir, paths] of Object.entries(baseline)) {
    if (!articles.some((a) => dirname(a.path) === dir)) wrong.push(`${dir}: no article stands there, so nothing judges it`);
    for (const path of paths) {
      if (dirname(path) !== dir) wrong.push(`${path}: it does not stand in ${dir}`);
      else if (!articles.some((a) => a.path === path)) wrong.push(`${path}: gone, so it leaves ${BASELINE}`);
      if (was && was[dir] && !was[dir].includes(path)) wrong.push(`${path}: added to ${BASELINE}, which only shrinks`);
    }
  }
  return wrong;
}

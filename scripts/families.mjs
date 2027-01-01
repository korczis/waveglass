// The papers of families (docs/papers/<id>.md, rule project.articles-are-papers): one paper for modes or protocols that
// share their mathematics, in place of one for each. Its front matter names them, and each has a section of its own there:
//
//   ---
//   title: Coherent phase keying
//   description: …
//   members: mode:bpsk, mode:qpsk
//   ---
//   ## BPSK: one bit in a sign        the member's own name, alone or before a colon; the section links its page
//
// An entity has a paper of its own or stands in one family, never both. The paper's page is of the kind `paper`
// (scripts/routes.mjs), each member's page leads to its section, and what a paper has to have is in scripts/papers.mjs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARRIERS, front, loadWritten, told } from './guides.mjs';
import { beside } from './listed.mjs';
import { linksOf, sectionsOf, wordsOf } from './papers.mjs';

export const PAPERS = 'docs/papers';
/** The kinds whose entities may share a paper. A DSP stage is one of its kind and has its own. */
const KINDS = ['mode', 'protocol'];
/** Words of a member's section, at least: under it a member is named, not treated. */
export const SECTION = 200;

/** A family paper of Markdown: its front matter, its article and its members' sections, or an error naming what is wrong. `names`: each entity that may be a member, by key. */
export function parsePaper(text, path, names) {
  const say = (what) => { throw new Error(`${path}: ${what}`); };
  const { fields, body } = front(text, path);
  const odd = Object.keys(fields).filter((k) => !['title', 'description', 'members'].includes(k));
  if (odd.length) say(`front matter names ${odd.join(', ')}; a paper has a title, a description and members`);
  for (const k of ['title', 'description', 'members']) if (!fields[k]) say(`it has no ${k}`);
  const keys = fields.members.split(',').map((k) => k.trim());
  if (keys.length < 2) say('a family has two members or more; a paper of one stands under its own name');
  if (new Set(keys).size < keys.length) say('it names a member twice');
  const article = { path, ...told(body) };
  const parted = sectionsOf(body);
  const members = keys.map((key) => {
    const name = names.get(key);
    if (!name) say(`the member ${key} is no ${KINDS.join(' or ')}`);
    const section = parted.map((s) => s.title).find((s) => s === name || s.startsWith(`${name}: `));
    if (!section) say(`its member ${key} has no section of its own: a heading "${name}", or "${name}: …"`);
    return { key, name, section };
  });
  return { id: path.slice(PAPERS.length + 1, -3), title: fields.title, summary: fields.description, members, article };
}

/** What is wrong with the sections of a paper's members, as its page draws them: one that does not lead to its member, and one that is thin. `to`: the address of a member from the paper. */
export const unheld = (members, specs, to) => members.flatMap(({ key, section }) => {
  const { html } = specs.find((s) => s.type === 'prose' && s.title === section);
  const words = wordsOf(html);
  return [...(linksOf(html).includes(to(key)) ? [] : [`the section "${section}" does not link ${key}`]),
    ...(words < SECTION ? [`the section "${section}" has ${words} words of ${SECTION}`] : [])];
});

/** Every family paper, or an error naming an entity that is treated twice. */
export function loadPapers(root) {
  const names = new Map(KINDS.flatMap((kind) => CARRIERS[kind].of(root).map((e) => [`${kind}:${e.id}`, e.name])));
  const papers = beside(root, PAPERS).filter((n) => n.endsWith('.md')).sort().map((n) => parsePaper(readFileSync(join(root, PAPERS, n), 'utf8'), `${PAPERS}/${n}`, names));
  const treated = new Map(KINDS.flatMap((kind) => [...loadWritten(root, kind)].map(([id, a]) => [`${kind}:${id}`, a.path])));
  for (const { article: { path }, members } of papers) {
    for (const { key } of members) {
      if (treated.has(key)) throw new Error(`${path}: its member ${key} is already treated in ${treated.get(key)}`);
      treated.set(key, path);
    }
  }
  return papers;
}

/** Each member's paper names it, and it names the paper back (the inverse scripts/routes.mjs adds). */
export function backlink(entities, byKey) {
  for (const p of entities.filter((e) => e.kind === 'paper')) for (const { key } of p.data.members) byKey.get(key).relations.paper = [p.id];
}

/** The page of a family paper, and what a member's page says of it. `of`: the page helpers of scripts/pages.mjs. */
export function paperSpecs({ alone, articleSpecs, contents, esc, href, link, related, slug, CELL_LINK, TITLES }) {
  const list = (items) => `<ul class="space-y-1">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return {
    paper(e, ctx) {
      const { members, article } = e.data;
      const specs = articleSpecs(e, article, ctx);
      const [wrong] = unheld(members, specs, (key) => href(ctx.r, ctx.r.byKey.get(key).path, e.path));
      if (wrong) throw new Error(`${article.path}: ${wrong}`);
      return [{ type: 'facts', id: 'facts', title: 'This paper', source: article.path, items: [
        ['It treats', list(members.map((m) => alone(ctx, m.key, e.path)))],
        ['The section of each', list(members.map((m) => `<a class="${CELL_LINK}" href="#${slug(m.section)}">${esc(m.section)}</a>`))],
        ['In it', contents(specs)]] },
      ...specs, ...related(ctx, e, TITLES)].map((s) => ({ ...s, wide: true }));
    },
    /** The facts of a member's page that lead to its paper; none for an entity of no family. */
    inFamily(e, ctx) {
      const [id] = e.relations.paper || [];
      if (!id) return [];
      const p = ctx.r.byKey.get(`paper:${id}`);
      const { section } = p.data.members.find((m) => m.key === e.key);
      return [['The paper that treats it', alone(ctx, p.key, e.path)], ['Its section there', link(ctx.r, p.key, e.path, { cls: CELL_LINK, label: section, hash: `#${slug(section)}` })]];
    },
  };
}

/** The entry of scripts/routes.mjs for the kind. */
export const PAPER_KIND = {
  kind: 'paper', plural: 'papers', name: 'Family papers', source: PAPERS,
  about: 'Papers that treat several modes or devices at once, because they share their mathematics. Each member has a section of its own here and a page of its own with an exercise.',
  items: (d) => d.papers,
  id: (p) => p.id,
  title: (p) => p.title,
  summary: (p) => p.summary,
  row: (p) => ({ treats: p.members.map((m) => m.name).join(', '), sections: p.article.sections.length }),
  app: () => null,
};

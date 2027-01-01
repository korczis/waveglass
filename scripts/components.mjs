// The data-driven components of the entity pages (rule project.every-entity-has-a-page): a page is
// a list of specs, each prepared here and rendered by site/templates/components.html
// (Zola, ADR 0004) to static markup that carries every fact, so a crawler or a
// reader without JavaScript sees it all; src/entity.js mounts the interactive parts (a chart from
// its props, a table's search and sort, maximize) from the same markup. Flowbite Pro cards, tables,
// breadcrumb, badges and buttons, adapted, in Flowbite 4's semantic tokens; the shell (navbar,
// footer, head) is the landing's, from scripts/shell.mjs.
//
//   facts    { title, items: [[label, html]], source }      a description list
//   stats    { items: [{ value, label }] }                  stat cards
//   table    { id, title, columns, rows: [[{ html, sort }]], source }   searchable and sortable
//   chart    { id, title, label, props, source }            ECharts bars, mounted from props
//   related  { title, groups: [{ title, links: [html] }] }  badges, each a link to an entity
//   prose    { id, title, html, anchor }                    text (anchor: the section is a link target)
//   explorer { id, title, items: [{ href, title, on }] }    Swagger UI over OpenAPI documents, loaded on use
//   figure   { id, kind, title, label, controls, readouts, props, caption, source }   a model the
//            reader drives (a guide's): its controls and readouts in the markup, drawn by
//            src/entity.js with ECharts loaded on use; controls are range, select, checkbox, radio
import { esc, description, href } from './routes.mjs';
import { NAME, UI, breadcrumbList, shellModel, website } from './shell.mjs';

/** A registry's sentence as HTML: escaped, and what it writes in backticks is code. */
export const prose = (text) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');
export const LINK = UI.link;
/** A link that stands alone in a cell or an item: a 44 px target. */
export const CELL_LINK = UI.target;
export const badgeClass = UI.badge;
const COLS = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** Where the site explains a file, from the page at `from`: { href, key, hash }; null where it does not, or that page is it. */
export function placeOf(ctx, file, from) {
  const at = ctx.r.place(file);
  if (!at) return null;
  const { path } = ctx.r.byKey.get(at.key);
  return path === from ? null : { href: href(ctx.r, path, from) + at.hash, ...at };
}
/** A file (or a directory) of the repository at the commit the page was built from, on GitHub: for the foot of a page. */
export const repoUrl = (ctx, file, line) => `${ctx.repo}/${/\.\w+$/.test(file) ? 'blob' : 'tree'}/${ctx.revision}/${file}${line ? `#L${line}` : ''}`;

/** A node graph as text, from the props it is drawn from: every node a link, every connection a line. */
function graphText(s, t = (x) => x) {
  const names = new Map(s.props.nodes.map((n) => [n.id, t(n.label)]));
  return s.props.nodes.map((n) => ({ href: n.href, label: n.label, lines: s.props.edges.filter((e) => e.from === n.id)
    .map((e) => `→ ${names.get(e.to)}${e.label || 'first' in e ? `: ${e.says}` : ''} (${e.modes.map((m) => t(s.modeNames[m])).join(', ')})`) }));
}
const options = (c) => (c.options ? { ...c, options: c.options.map(([value, label]) => ({ value: String(value), label, on: String(value) === String(c.value) })) } : c);

/** Whether the rows of a table stand below each other on a phone (styles/app.css, .stacks): one of more than two columns,
 *  unless it is a long list, which stays a table that scrolls. */
export const stacksOnPhone = (columns, rows) => columns.length > 2 && rows.length <= 24;

// What a component's template needs beside its spec.
const PREPARE = {
  facts: () => ({}),
  stats: (s) => ({ cols: COLS[Math.min(4, s.items.length)] }),
  // a few rows are read, not searched
  table: (s) => ({ count: String(s.rows.length), few: s.rows.length < 8, stacks: stacksOnPhone(s.columns, s.rows) }),
  chart: (s) => ({ json: json(s.props) }),
  related: () => ({}),
  prose: () => ({}),
  explorer: (s) => ({ json: json(s.items) }),
  figure: (s, ctx) => ({ json: json(s.props), controls: s.controls.map(options), ...(s.graph ? { text: graphText(s, ctx.t) } : {}) }),
};
export const COMPONENTS = Object.keys(PREPARE);

/** A spec as its template takes it, or an error naming a spec no component knows. */
export function prepare(spec, ctx) {
  const fn = PREPARE[spec.type];
  if (!fn) throw new Error(`components: no component ${spec.type}`);
  const { props, ...rest } = spec;
  return { ...rest, ...fn(spec, ctx), source: spec.source ? { file: spec.source, href: ctx.place ? ctx.place(spec.source) : null } : null };
}

/** The tab title: the page, its kind, the product, each once (a catalogue's kind is the product). */
// A search result shows about 65 characters: a longer title leaves out the kind, then the end of the name.
export const TITLE_MAX = 65;
export function pageTitle(...parts) {
  const all = [...new Set(parts.filter(Boolean))];
  const said = all.join(' · ');
  if (said.length <= TITLE_MAX || all.length < 2) return said;
  const [name, last] = [all[0], ` · ${all[all.length - 1]}`];
  const room = TITLE_MAX - last.length;
  return (name.length <= room ? name : `${name.slice(0, room - 1).replace(/[\s,;:(–-]+\S*$/, '')}…`) + last;
}

/** The model of a catalogue's or an entity's page: what site/templates/entity.html renders. */
export function pageModel(p, ctx) {
  const { r, t = (x) => x } = ctx;
  const named = (e) => (e.name === true ? e.title : t(e.title));
  const title = named(p);
  const from = p.path;
  const url = href(r, p.path, null);
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': p.ldType, '@id': url, name: title, description: t(p.summary), url,
      ...(p.ldType === 'DefinedTerm' ? { termCode: p.id, inDefinedTermSet: href(r, `${p.plural}/`, null) } : {}), ...p.ld,
      isPartOf: { '@id': `${r.site}#website` } },
    breadcrumbList(r, p.breadcrumbs.map((b, i) => ({ ...b, title: i === p.breadcrumbs.length - 1 ? title : t(b.title) }))),
    website(r),
  ] };
  const near = (key) => (key ? { name: r.byKey.get(key).name, title: r.byKey.get(key).title, href: href(r, r.byKey.get(key).path, from) } : null);
  const about = r.lang === 'en' ? p.description : description(t(p.summary), t('One of the pages of waveglass, a software-defined radio in your browser.'));
  return { ...shellModel({ r, from, repo: ctx.repo, t, head: { path: p.path, title: pageTitle(title, t(p.kindTitle), NAME), ogTitle: title,
    description: about, ld, ext: ctx.ext } }),
  search: true, trail: p.breadcrumbs.map((b) => ({ title: b.title, href: href(r, b.path, from) })),
  badge: p.badge, quoted: !!p.quoted, name: p.name === true, title: p.title, summary: prose(p.summary), actions: p.actions, prev: near(p.prev), next: near(p.next),
  charts: p.specs.some((s) => s.type === 'chart'), specs: p.specs.map((s) => prepare(s, { ...ctx, place: (file) => (placeOf(ctx, file, from) || {}).href || null })) };
}

// The data-driven components of the entity pages (rule project.every-entity-has-a-page): a page is
// a list of specs, each rendered here to static markup that carries every fact, so a crawler or a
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
//   prose    { title, html }                                text
import { esc } from './routes.mjs';
import { NAME, SEARCH, UI, breadcrumb, breadcrumbList, footer, head, navbar, shellScripts, website } from './shell.mjs';

const CARD = UI.card;
const H2 = 'mb-3 text-xl font-bold leading-tight text-heading';
const MUTED = 'text-sm text-body';
export const LINK = UI.link;
/** A link that stands alone in a cell or an item: a 44 px target. */
export const CELL_LINK = UI.target;
const BADGE = UI.badge;
const MAX_ICON = '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'
  + '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
const COLS = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** A file (or a directory) of the repository at the commit the page was built from. */
export const repoUrl = (ctx, file, line) => `${ctx.repo}/${/\.\w+$/.test(file) ? 'blob' : 'tree'}/${ctx.revision}/${file}${line ? `#L${line}` : ''}`;
/** Where a fact comes from: the file at the commit the page was built from. */
const sourceLine = (source, ctx) => (source
  ? `<p class="mt-3 text-sm text-body">From <a class="${LINK}" href="${esc(repoUrl(ctx, source))}">`
    + `<code>${esc(source)}</code></a> at <code>${esc(ctx.revision.slice(0, 7))}</code>.</p>` : '');

const RENDER = {
  facts: (s, ctx) => `<section class="${CARD}" aria-labelledby="${s.id}-title"><h2 id="${s.id}-title" class="${H2}">${esc(s.title)}</h2>`
    + '<dl class="divide-y divide-default">'
    + s.items.map(([k, v]) => '<div class="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-4">'
      + `<dt class="text-sm font-medium text-heading">${esc(k)}</dt>`
      + `<dd class="text-sm text-body break-words sm:col-span-2">${v}</dd></div>`).join('')
    + `</dl>${sourceLine(s.source, ctx)}</section>`,
  stats: (s) => `<section class="${CARD}" aria-label="${esc(s.title)}"><dl class="grid grid-cols-2 gap-4 ${COLS[Math.min(4, s.items.length)]}">`
    + s.items.map((x) => '<div class="flex flex-col">'
      + `<dt class="order-2 ${MUTED}">${esc(x.label)}</dt>`
      + `<dd class="order-1 text-2xl font-bold leading-none text-heading sm:text-3xl tabular-nums">${esc(x.value)}</dd></div>`).join('')
    + '</dl></section>',
  table: (s, ctx) => `<section class="${CARD}" aria-labelledby="${s.id}-title" data-table="${s.id}">`
    + `<div class="flex flex-wrap items-center justify-between gap-3 mb-3"><h2 id="${s.id}-title" class="${H2} mb-0">${esc(s.title)}</h2>`
    + `<div class="w-full sm:w-64"><label for="${s.id}-search" class="sr-only">Filter ${esc(s.title)}</label>`
    + `<input id="${s.id}-search" type="search" data-table-search="${s.id}" placeholder="Filter the rows" class="${UI.input}"></div></div>`
    + '<div class="relative overflow-x-auto rounded-base border border-default" tabindex="0" role="region" aria-label="' + esc(s.title) + '">'
    + `<table id="${s.id}" class="w-full text-sm text-left text-body">`
    + '<thead class="text-sm text-body bg-neutral-secondary-medium border-b border-default"><tr>'
    + s.columns.map((c, i) => `<th scope="col" class="px-3 py-1 font-medium" aria-sort="none"><button type="button" data-sort="${i}" `
      + `class="inline-flex min-h-11 min-w-11 items-center gap-1 hover:underline">${esc(c)}<span aria-hidden="true" class="text-body-subtle">↕</span></button></th>`).join('')
    + '</tr></thead><tbody>'
    + s.rows.map((row) => '<tr class="bg-neutral-primary-soft border-b border-default last:border-b-0">'
      + row.map((c, i) => `<${i ? 'td' : 'th scope="row"'} class="px-3 py-2${i ? '' : ' font-medium text-heading'}" `
        + `data-sort-value="${esc(c.sort)}">${c.html}</${i ? 'td' : 'th'}>`).join('') + '</tr>').join('')
    + `</tbody></table></div><p class="mt-2 ${MUTED}" data-table-count="${s.id}">${s.rows.length} shown</p>${sourceLine(s.source, ctx)}</section>`,
  chart: (s, ctx) => `<section id="${s.id}-frame" class="flex flex-col ${CARD}" aria-labelledby="${s.id}-title">`
    + `<div class="flex items-center justify-between gap-2 mb-2"><h2 id="${s.id}-title" class="${H2} mb-0">${esc(s.title)}</h2>`
    + `<button type="button" data-max="${s.id}-frame" class="${UI.icon}" title="Fill the screen, Escape restores">`
    + `<span class="sr-only">Fill the screen with ${esc(s.title)}</span>${MAX_ICON}</button></div>`
    + `<div id="${s.id}" data-chart="${s.id}" class="w-full h-72 viz-fill" role="img" aria-label="${esc(s.label)}"></div>`
    + `<script type="application/json" id="${s.id}-props">${json(s.props)}</script>`
    + `<p class="mt-2 ${MUTED}">${esc(s.caption)}</p>${sourceLine(s.source, ctx)}</section>`,
  related: (s) => `<section class="${CARD}" aria-labelledby="${s.id}-title"><h2 id="${s.id}-title" class="${H2}">${esc(s.title)}</h2>`
    + s.groups.map((g) => `<h3 class="mt-3 mb-2 text-sm font-semibold text-heading">${esc(g.title)}</h3>`
      + `<ul class="flex flex-wrap gap-2">${g.links.map((l) => `<li>${l}</li>`).join('')}</ul>`).join('')
    + '</section>',
  prose: (s) => `<section class="${CARD}" aria-labelledby="${s.id}-title"><h2 id="${s.id}-title" class="${H2}">${esc(s.title)}</h2>`
    + `<div class="space-y-2 text-body">${s.html}</div></section>`,
};
export const COMPONENTS = Object.keys(RENDER);
export const badgeClass = BADGE;

/** One component's markup, or an error naming a spec no renderer knows. */
export function render(spec, ctx) {
  const fn = RENDER[spec.type];
  if (!fn) throw new Error(`components: no component ${spec.type}`);
  return fn(spec, ctx);
}

/** The tab title: the page, its kind, the product, each once (a catalogue's kind is the product). */
export const pageTitle = (...parts) => [...new Set(parts.filter(Boolean))].join(' · ');

/**
 * A whole page: the shell (navbar with the catalogues and the search, breadcrumb, header with the
 * actions, the components, previous and next, footer) and its head (canonical, OpenGraph with the
 * page's card, JSON-LD with its breadcrumbs).
 */
export function page(p, ctx) {
  const { r, href, link } = ctx;
  const from = p.path;
  const up = href(r, '', from).replace(/^\.\/$/, '');
  const url = href(r, p.path, null);
  const title = pageTitle(p.title, p.kindTitle, NAME);
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': p.ldType, '@id': url, name: p.title, description: p.summary, url,
      ...(p.ldType === 'DefinedTerm' ? { termCode: p.id, inDefinedTermSet: href(r, `${p.plural}/`, null) } : {}),
      isPartOf: { '@id': `${r.site}#website` } },
    breadcrumbList(r, p.breadcrumbs),
    website(r),
  ] };
  const actions = p.actions.map((a, i) => `<a class="${i ? UI.secondary : UI.primary}" href="${esc(a.href)}">${esc(a.label)}</a>`).join('');
  const pagerLink = (key, label) => link(r, key, from, { cls: `${UI.secondary} max-w-full`, label: `${label}: ${r.byKey.get(key).title}` });
  const pager = p.prev || p.next ? '<nav class="flex flex-col justify-between gap-3 mt-6 sm:flex-row" aria-label="Previous and next">'
    + (p.prev ? pagerLink(p.prev, 'Previous') : '<span></span>')
    + (p.next ? pagerLink(p.next, 'Next') : '<span></span>') + '</nav>' : '';
  const charts = p.specs.some((s) => s.type === 'chart');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
${head({ r, path: p.path, title, ogTitle: p.title, description: p.description, ld, ext: ctx.ext })}
  <meta name="waveglass-revision" content="${esc(ctx.revision)}">
  <meta name="waveglass-root" content="${esc(up)}">
  <link rel="stylesheet" href="${esc(up)}assets/site.css">
</head>
<body class="bg-neutral-secondary font-sans text-base text-body antialiased">
  <a href="#main" class="sr-only z-50 rounded-base bg-brand px-4 py-3 font-medium text-white focus:not-sr-only focus:fixed focus:start-4 focus:top-4">Skip to the content</a>
  ${navbar({ r, from, search: SEARCH })}
  <main id="main" class="px-4 pt-20 pb-10 mx-auto max-w-screen-xl lg:px-6">
    ${breadcrumb({ r, from, trail: p.breadcrumbs })}
    <div id="entity-newer" class="hidden items-center p-4 mb-4 text-sm rounded-base border border-brand-subtle bg-brand-softer text-fg-brand-strong" role="status">
      <span>A newer build of this site is served.</span><a class="ms-2 ${LINK}" href="" id="entity-newer-reload">Reload the page</a>
    </div>
    <div class="mb-6">
      <span class="${UI.pill} mb-2">${esc(p.badge)}</span>
      <h1 class="mb-2 text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">${esc(p.title)}</h1>
      <p class="max-w-screen-md mb-4 text-base text-body sm:text-lg">${esc(p.summary)}</p>
      <div class="flex flex-wrap gap-3">${actions}</div>
    </div>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
${p.specs.map((s) => `      <div class="min-w-0${s.wide ? ' lg:col-span-2' : ''}" data-component="${s.type}">${render(s, ctx)}</div>`).join('\n')}
    </div>
    ${pager}
  </main>
  ${footer({ r, from, repo: ctx.repo, revision: ctx.revision })}
${shellScripts(up)}
${charts ? `  <script src="${esc(up)}assets/echarts.min.js"></script>\n` : ''}  <script src="${esc(up)}assets/entity.js"></script>
</body>
</html>
`;
}

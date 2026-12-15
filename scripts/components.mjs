// The data-driven components of the entity pages (rule project.every-entity-has-a-page): a page is
// a list of specs, each rendered here to static markup that carries every fact, so a crawler or a
// reader without JavaScript sees it all; src/entity.js mounts the interactive parts (a chart from
// its props, a table's search and sort, maximize) from the same markup. Flowbite Pro cards, tables,
// breadcrumb, badges and buttons, adapted; the shell matches the landing's.
//
//   facts    { title, items: [[label, html]], source }      a description list
//   stats    { items: [{ value, label }] }                  stat cards
//   table    { id, title, columns, rows: [[{ html, sort }]], source }   searchable and sortable
//   chart    { id, title, label, props, source }            ECharts bars, mounted from props
//   related  { title, groups: [{ title, links: [html] }] }  badges, each a link to an entity
//   prose    { title, html }                                text
import { esc } from './routes.mjs';

const CARD = 'p-4 bg-white border border-gray-200 rounded-lg shadow-sm sm:p-6 dark:bg-gray-800 dark:border-gray-700';
const H2 = 'mb-3 text-xl font-bold leading-none text-gray-900 dark:text-white';
const MUTED = 'text-sm text-gray-600 dark:text-gray-300';
export const LINK = 'font-medium text-primary-700 underline hover:no-underline dark:text-primary-400';
const BADGE = 'inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md bg-gray-100 text-gray-800 '
  + 'hover:bg-primary-100 hover:text-primary-800 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-primary-900 dark:hover:text-primary-200';
const MAX_ICON = '<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'
  + '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
const COLS = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** A file (or a directory) of the repository at the commit the page was built from. */
export const repoUrl = (ctx, file, line) => `${ctx.repo}/${/\.\w+$/.test(file) ? 'blob' : 'tree'}/${ctx.revision}/${file}${line ? `#L${line}` : ''}`;
/** Where a fact comes from: the file at the commit the page was built from. */
const sourceLine = (source, ctx) => (source
  ? `<p class="mt-3 text-xs text-gray-600 dark:text-gray-300">From <a class="${LINK}" href="${esc(repoUrl(ctx, source))}">`
    + `<code>${esc(source)}</code></a> at <code>${esc(ctx.revision.slice(0, 7))}</code>.</p>` : '');

const RENDER = {
  facts: (s, ctx) => `<section class="${CARD}" aria-labelledby="${s.id}-title"><h2 id="${s.id}-title" class="${H2}">${esc(s.title)}</h2>`
    + '<dl class="divide-y divide-gray-200 dark:divide-gray-700">'
    + s.items.map(([k, v]) => '<div class="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-4">'
      + `<dt class="text-sm font-medium text-gray-900 dark:text-white">${esc(k)}</dt>`
      + `<dd class="text-sm text-gray-600 break-words sm:col-span-2 dark:text-gray-300">${v}</dd></div>`).join('')
    + `</dl>${sourceLine(s.source, ctx)}</section>`,
  stats: (s) => `<section class="${CARD}" aria-label="${esc(s.title)}"><dl class="grid grid-cols-2 gap-4 ${COLS[Math.min(4, s.items.length)]}">`
    + s.items.map((x) => '<div class="flex flex-col">'
      + `<dt class="order-2 ${MUTED}">${esc(x.label)}</dt>`
      + `<dd class="order-1 text-2xl font-bold leading-none text-gray-900 sm:text-3xl dark:text-white tabular-nums">${esc(x.value)}</dd></div>`).join('')
    + '</dl></section>',
  table: (s, ctx) => `<section class="${CARD}" aria-labelledby="${s.id}-title" data-table="${s.id}">`
    + `<div class="flex flex-wrap items-center justify-between gap-3 mb-3"><h2 id="${s.id}-title" class="${H2} mb-0">${esc(s.title)}</h2>`
    + `<div class="w-full sm:w-64"><label for="${s.id}-search" class="sr-only">Filter ${esc(s.title)}</label>`
    + `<input id="${s.id}-search" type="search" data-table-search="${s.id}" placeholder="Filter the rows" class="bg-gray-50 border border-gray-300 `
    + 'text-gray-900 text-sm rounded-lg focus:ring-primary-500 focus:border-primary-500 block w-full p-2 dark:bg-gray-700 dark:border-gray-600 '
    + 'dark:placeholder-gray-400 dark:text-white"></div></div>'
    + '<div class="relative overflow-x-auto" tabindex="0" role="region" aria-label="' + esc(s.title) + '">'
    + `<table id="${s.id}" class="w-full text-sm text-left text-gray-600 dark:text-gray-300">`
    + '<thead class="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-700 dark:text-gray-300"><tr>'
    + s.columns.map((c, i) => `<th scope="col" class="px-3 py-3" aria-sort="none"><button type="button" data-sort="${i}" `
      + `class="inline-flex items-center gap-1 uppercase hover:underline">${esc(c)}<span aria-hidden="true" class="text-gray-400">↕</span></button></th>`).join('')
    + '</tr></thead><tbody>'
    + s.rows.map((row) => '<tr class="bg-white border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">'
      + row.map((c, i) => `<${i ? 'td' : 'th scope="row"'} class="px-3 py-2${i ? '' : ' font-medium text-gray-900 dark:text-white'}" `
        + `data-sort-value="${esc(c.sort)}">${c.html}</${i ? 'td' : 'th'}>`).join('') + '</tr>').join('')
    + `</tbody></table></div><p class="mt-2 ${MUTED}" data-table-count="${s.id}">${s.rows.length} shown</p>${sourceLine(s.source, ctx)}</section>`,
  chart: (s, ctx) => `<section id="${s.id}-frame" class="flex flex-col ${CARD}" aria-labelledby="${s.id}-title">`
    + `<div class="flex items-center justify-between gap-2 mb-2"><h2 id="${s.id}-title" class="${H2} mb-0">${esc(s.title)}</h2>`
    + `<button type="button" data-max="${s.id}-frame" class="p-2 text-gray-600 rounded-lg hover:text-gray-900 hover:bg-gray-100 `
    + `dark:text-gray-300 dark:hover:text-white dark:hover:bg-gray-700" title="Fill the screen, Escape restores">`
    + `<span class="sr-only">Fill the screen with ${esc(s.title)}</span>${MAX_ICON}</button></div>`
    + `<div id="${s.id}" data-chart="${s.id}" class="w-full h-72 viz-fill" role="img" aria-label="${esc(s.label)}"></div>`
    + `<script type="application/json" id="${s.id}-props">${json(s.props)}</script>`
    + `<p class="mt-2 ${MUTED}">${esc(s.caption)}</p>${sourceLine(s.source, ctx)}</section>`,
  related: (s) => `<section class="${CARD}" aria-labelledby="${s.id}-title"><h2 id="${s.id}-title" class="${H2}">${esc(s.title)}</h2>`
    + s.groups.map((g) => `<h3 class="mt-3 mb-2 text-sm font-semibold text-gray-900 dark:text-white">${esc(g.title)}</h3>`
      + `<ul class="flex flex-wrap gap-2">${g.links.map((l) => `<li>${l}</li>`).join('')}</ul>`).join('')
    + '</section>',
  prose: (s) => `<section class="${CARD}" aria-labelledby="${s.id}-title"><h2 id="${s.id}-title" class="${H2}">${esc(s.title)}</h2>`
    + `<div class="space-y-2 text-gray-600 dark:text-gray-300">${s.html}</div></section>`,
};
export const COMPONENTS = Object.keys(RENDER);
export const badgeClass = BADGE;

/** One component's markup, or an error naming a spec no renderer knows. */
export function render(spec, ctx) {
  const fn = RENDER[spec.type];
  if (!fn) throw new Error(`components: no component ${spec.type}`);
  return fn(spec, ctx);
}

const ICON = '<svg class="h-7 w-7 text-primary-600 dark:text-primary-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
  + 'stroke-width="2" aria-hidden="true"><path d="M2 12h3l2-6 3 12 3-9 2 3h7"/></svg>';
const FAVICON = 'data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%232563eb\' '
  + 'stroke-width=\'2.5\'%3E%3Cpath d=\'M2 12h3l2-6 3 12 3-9 2 3h7\'/%3E%3C/svg%3E';
const BUTTON = 'inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-lg focus:ring-4 focus:outline-none';
const PRIMARY = `${BUTTON} text-white bg-primary-700 hover:bg-primary-800 focus:ring-primary-300 dark:bg-primary-600 dark:hover:bg-primary-700 dark:focus:ring-primary-800`;
const SECONDARY = `${BUTTON} text-gray-900 bg-white border border-gray-300 hover:bg-gray-100 focus:ring-gray-100 dark:bg-gray-800 dark:text-white `
  + 'dark:border-gray-600 dark:hover:bg-gray-700 dark:focus:ring-gray-700';

/**
 * A whole page: the shell (navbar with the catalogues and the search, breadcrumb, header with the
 * actions, the components, previous and next, footer) and its head (canonical, OpenGraph, JSON-LD).
 */
/** The tab title: the page, its kind, the product, each once (a catalogue's kind is the product). */
export const pageTitle = (...parts) => [...new Set(parts.filter(Boolean))].join(' · ');

export function page(p, ctx) {
  const { r, href, link } = ctx;
  const from = p.path;
  const up = href(r, '', from).replace(/^\.\/$/, '');
  const url = href(r, p.path, null);
  const crumbs = p.breadcrumbs.map((b, i) => (i === p.breadcrumbs.length - 1
    ? `<li aria-current="page"><div class="flex items-center"><span class="mx-1 text-gray-400" aria-hidden="true">/</span>`
      + `<span class="text-sm font-medium text-gray-600 dark:text-gray-300">${esc(b.title)}</span></div></li>`
    : `<li><div class="flex items-center">${i ? '<span class="mx-1 text-gray-400" aria-hidden="true">/</span>' : ''}`
      + `<a class="text-sm font-medium text-gray-700 hover:text-primary-700 dark:text-gray-300 dark:hover:text-white" `
      + `href="${esc(href(r, b.path, from))}">${esc(b.title)}</a></div></li>`)).join('');
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': p.ldType, '@id': url, name: p.title, description: p.summary, url,
      ...(p.ldType === 'DefinedTerm' ? { termCode: p.id, inDefinedTermSet: href(r, `${p.plural}/`, null) } : {}),
      isPartOf: { '@type': 'WebSite', name: 'waveglass', url: r.site } },
    { '@type': 'BreadcrumbList', itemListElement: p.breadcrumbs.map((b, i) => ({ '@type': 'ListItem', position: i + 1,
      name: b.title, item: href(r, b.path, null) })) },
  ] };
  const actions = p.actions.map((a, i) => `<a class="${i ? SECONDARY : PRIMARY}" href="${esc(a.href)}">${esc(a.label)}</a>`).join('');
  const pager = p.prev || p.next ? '<nav class="flex justify-between gap-3 mt-6 text-sm text-gray-600 dark:text-gray-300" aria-label="Previous and next">'
    + (p.prev ? `<span>Previous: ${link(r, p.prev, from)}</span>` : '<span></span>')
    + (p.next ? `<span class="text-end">Next: ${link(r, p.next, from)}</span>` : '<span></span>') + '</nav>' : '';
  const browse = r.kinds.map((k) => `<li>${link(r, k.key, from, { label: `${k.title} (${k.count})`,
    cls: 'block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-600 dark:hover:text-white' })}</li>`).join('');
  const charts = p.specs.some((s) => s.type === 'chart');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(pageTitle(p.title, p.kindTitle, 'waveglass'))}</title>
  <meta name="description" content="${esc(p.summary)}">
  <meta name="waveglass-revision" content="${esc(ctx.revision)}">
  <meta name="waveglass-root" content="${esc(up)}">
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="waveglass">
  <meta property="og:title" content="${esc(p.title)}">
  <meta property="og:description" content="${esc(p.summary)}">
  <meta property="og:url" content="${esc(url)}">
  <meta name="twitter:card" content="summary">
  <link rel="icon" href="${FAVICON}">
  <script type="application/ld+json">${json(ld)}</script>
  <script>
    if (localStorage.getItem('color-theme') === 'dark' || (!('color-theme' in localStorage) &&
        window.matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  </script>
  <link rel="stylesheet" href="${esc(up)}assets/site.css">
</head>
<body class="bg-gray-50 dark:bg-gray-900">
  <a href="#main" class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:bg-white focus:text-primary-700">Skip to the content</a>
  <header>
    <nav class="fixed top-0 z-40 w-full bg-white border-b border-gray-200 px-3 lg:px-6 py-2.5 dark:bg-gray-800 dark:border-gray-700" aria-label="Main">
      <div class="flex items-center justify-between gap-2 mx-auto max-w-screen-xl">
        <a href="${esc(href(r, '', from))}" class="flex items-center shrink-0">${ICON}<span class="sr-only text-xl font-semibold text-gray-900 sm:not-sr-only sm:ms-2 dark:text-white">waveglass</span></a>
        <button id="browse-button" data-dropdown-toggle="browse-menu" type="button" class="inline-flex items-center px-3 py-2 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700">Browse<svg class="w-4 h-4 ms-1" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" clip-rule="evenodd"/></svg></button>
        <div id="browse-menu" class="z-50 hidden w-56 bg-white rounded-lg shadow-lg divide-y divide-gray-100 dark:bg-gray-700 dark:divide-gray-600"><ul class="py-2" aria-labelledby="browse-button">${browse}</ul></div>
        <div class="relative flex-1 min-w-0 max-w-md">
          <label for="entity-search" class="sr-only">Search every page</label>
          <input id="entity-search" type="search" autocomplete="off" placeholder="Search stations, bands, tools…" aria-controls="entity-search-results" class="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-primary-500 focus:border-primary-500 block w-full p-2 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white">
          <ul id="entity-search-results" class="absolute z-50 hidden w-full mt-1 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg max-h-80 dark:bg-gray-700 dark:border-gray-600" aria-label="Search results"></ul>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button id="theme-toggle" type="button" class="text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 focus:outline-none focus:ring-4 focus:ring-gray-200 dark:focus:ring-gray-700 rounded-lg text-sm p-2.5">
            <span class="sr-only">Toggle dark mode</span>
            <svg id="theme-toggle-dark-icon" class="hidden w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"></path></svg>
            <svg id="theme-toggle-light-icon" class="hidden w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="4"/><path d="M10 1v2M10 17v2M1 10h2M17 10h2M3.6 3.6l1.4 1.4M15 15l1.4 1.4M3.6 16.4 5 15M15 5l1.4-1.4" stroke="currentColor" stroke-width="2"/></svg>
          </button>
          <div class="hidden sm:block"><a href="${esc(href(r, 'app/', from))}" class="${PRIMARY}">Open the radio</a></div>
        </div>
      </div>
    </nav>
  </header>
  <main id="main" class="px-4 pt-20 pb-8 mx-auto max-w-screen-xl">
    <nav class="flex mb-4" aria-label="Breadcrumb"><ol class="inline-flex flex-wrap items-center gap-1">${crumbs}</ol></nav>
    <div id="entity-newer" class="hidden items-center p-4 mb-4 text-sm text-primary-800 rounded-lg bg-primary-50 dark:bg-gray-800 dark:text-primary-300" role="status">
      <span>A newer build of this site is served.</span><a class="ms-2 ${LINK}" href="" id="entity-newer-reload">Reload the page</a>
    </div>
    <div class="mb-6">
      <span class="inline-flex mb-2 px-2.5 py-0.5 text-xs font-medium rounded-md bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-300">${esc(p.badge)}</span>
      <h1 class="mb-2 text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">${esc(p.title)}</h1>
      <p class="max-w-screen-md mb-4 text-gray-600 dark:text-gray-300">${esc(p.summary)}</p>
      <div class="flex flex-wrap gap-3">${actions}</div>
    </div>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
${p.specs.map((s) => `      <div class="min-w-0${s.wide ? ' lg:col-span-2' : ''}" data-component="${s.type}">${render(s, ctx)}</div>`).join('\n')}
    </div>
    ${pager}
  </main>
  <footer class="p-4 bg-white border-t border-gray-200 sm:p-6 dark:bg-gray-800 dark:border-gray-700">
    <div class="mx-auto max-w-screen-xl md:flex md:justify-between md:items-center">
      <span class="text-sm text-gray-600 dark:text-gray-300">waveglass · MIT · built from <a class="font-mono hover:underline" href="${esc(`${ctx.repo}/commit/${ctx.revision}`)}">${esc(ctx.revision.slice(0, 7))}</a></span>
      <ul class="flex flex-wrap gap-4 mt-3 text-sm text-gray-600 md:mt-0 dark:text-gray-300">
        <li><a class="hover:underline" href="${esc(href(r, '', from))}">The project</a></li>
        <li><a class="hover:underline" href="${esc(href(r, 'app/', from))}">The radio</a></li>
        <li><a class="hover:underline" href="${esc(href(r, 'api/index.json', from))}">JSON API</a></li>
        <li><a class="hover:underline" href="${esc(href(r, 'api/openapi.json', from))}">OpenAPI</a></li>
        <li><a class="hover:underline" href="${esc(href(r, 'llms.txt', from))}">llms.txt</a></li>
        <li><a class="hover:underline" href="${esc(href(r, 'sitemap.xml', from))}">Sitemap</a></li>
        <li><a class="hover:underline" href="${esc(ctx.repo)}">GitHub</a></li>
      </ul>
    </div>
  </footer>
  <script src="${esc(up)}assets/flowbite.min.js"></script>
${charts ? `  <script src="${esc(up)}assets/echarts.min.js"></script>\n` : ''}  <script src="${esc(up)}assets/entity.js"></script>
</body>
</html>
`;
}

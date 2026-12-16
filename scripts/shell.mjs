// The site's shell, one for every page the build writes (rule project.every-entity-has-a-page): the
// head every page carries (title, description, canonical, OpenGraph and Twitter with the page's own
// card, JSON-LD, the theme before the first paint), the Flowbite Pro marketing navbar (fixed, a
// menu button under lg, 44 px targets, the Alpine theme toggle), the Pro sitemap footer, the
// breadcrumb, and the 404 page. The landing (src/landing.html), the catalogues and entity pages
// (scripts/components.mjs) and the radio's head and sidebar footer (src/index.html) take theirs
// from here, so a page's chrome is derived from its route and the routes, never typed per page.
// Flowbite 4 semantic tokens throughout (bg-neutral-*, text-heading, text-body, border-default,
// rounded-base, bg-brand, text-fg-brand).
import { esc, href, link } from './routes.mjs';

export const NAME = 'waveglass';
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** Flowbite 4 classes the shell and the pages share, named once. */
export const UI = {
  link: 'font-medium text-fg-brand underline hover:no-underline',
  // a link that stands alone (a table cell, a list item): a 44 px target
  target: 'inline-flex min-h-11 min-w-11 items-center font-medium text-fg-brand underline hover:no-underline',
  badge: 'inline-flex min-h-11 items-center rounded-base border border-default-medium bg-neutral-secondary-medium px-3 '
    + 'text-sm font-medium text-heading hover:border-brand-subtle hover:bg-brand-softer hover:text-fg-brand-strong',
  pill: 'inline-flex items-center rounded-sm border border-brand-subtle bg-brand-softer px-2 py-0.5 text-xs font-medium text-fg-brand-strong',
  primary: 'inline-flex min-h-11 items-center justify-center gap-2 rounded-base border border-transparent bg-brand px-4 '
    + 'text-sm font-medium text-white shadow-xs hover:bg-brand-strong focus:outline-none focus:ring-4 focus:ring-brand-medium',
  secondary: 'inline-flex min-h-11 items-center justify-center gap-2 rounded-base border border-default-medium '
    + 'bg-neutral-secondary-medium px-4 text-sm font-medium text-body shadow-xs hover:bg-neutral-tertiary-medium '
    + 'hover:text-heading focus:outline-none focus:ring-4 focus:ring-neutral-tertiary',
  icon: 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-base text-body hover:bg-neutral-tertiary-medium '
    + 'hover:text-heading focus:outline-none focus:ring-4 focus:ring-neutral-tertiary',
  input: 'block h-11 w-full rounded-base border border-default-medium bg-neutral-secondary-medium px-3 text-sm text-heading '
    + 'shadow-xs placeholder:text-body focus:border-brand focus:ring-brand',
  card: 'rounded-base border border-default bg-neutral-primary-soft p-4 shadow-xs sm:p-6',
};

export const ICON = '<svg class="h-7 w-7 text-fg-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
  + 'stroke-width="2" aria-hidden="true"><path d="M2 12h3l2-6 3 12 3-9 2 3h7"/></svg>';
export const FAVICON = 'data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' '
  + 'stroke=\'%232563eb\' stroke-width=\'2.5\'%3E%3Cpath d=\'M2 12h3l2-6 3 12 3-9 2 3h7\'/%3E%3C/svg%3E';
const MENU_ICON = '<svg class="h-6 w-6" aria-hidden="true" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" '
  + 'stroke-linecap="round" stroke-width="2" d="M5 7h14M5 12h14M5 17h14"/></svg>';
const CHEVRON = '<svg class="ms-1 h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" '
  + 'd="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" clip-rule="evenodd"/></svg>';

/** The card of the page at `path`: og/<name>.<ext>, one per page (scripts/og.mjs draws it). */
export const ogName = (path) => path.replace(/\/$/, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'index';
export const ogImage = (r, path, ext) => `${r.site}og/${ogName(path)}.${ext}`;

/** The theme before the first paint: the remembered choice (Flowbite's key), else the system's. */
export const THEME_SCRIPT = '<script>\n    try {\n      if (localStorage.getItem(\'color-theme\') === \'dark\' || (!(\'color-theme\' in localStorage) &&\n'
  + '          window.matchMedia(\'(prefers-color-scheme: dark)\').matches)) document.documentElement.classList.add(\'dark\');\n'
  + '      else document.documentElement.classList.remove(\'dark\');\n'
  + '    } catch (e) { /* storage blocked: the system\'s scheme */\n'
  + '      document.documentElement.classList.toggle(\'dark\', window.matchMedia(\'(prefers-color-scheme: dark)\').matches);\n'
  + '    }\n  </script>';

/**
 * The head of a page after its charset and viewport: title, description, canonical, OpenGraph and
 * Twitter with the page's card, JSON-LD, the favicon and the theme. Every address is absolute.
 */
export function head({ r, path, title, ogTitle = title, description, ld, ext, robots = '' }) {
  const url = href(r, path, null);
  const image = ogImage(r, path, ext);
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    robots ? `<meta name="robots" content="${esc(robots)}">` : `<link rel="canonical" href="${esc(url)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${NAME}">`,
    '<meta property="og:locale" content="en_US">',
    `<meta property="og:title" content="${esc(ogTitle)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${esc(`${ogTitle}: the page's card`)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(ogTitle)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    '<meta name="theme-color" content="#1d4ed8">',
    `<link rel="icon" href="${FAVICON}">`,
    `<link rel="alternate" type="text/plain" href="${esc(`${r.site}llms.txt`)}" title="llms.txt">`,
    `<script type="application/ld+json">${json(ld)}</script>`,
    THEME_SCRIPT,
  ].map((l) => `  ${l}`).join('\n');
}

/** The schema.org BreadcrumbList of a trail of { title, path }. */
export const breadcrumbList = (r, trail) => ({ '@type': 'BreadcrumbList', itemListElement: trail
  .map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: b.title, item: href(r, b.path, null) })) });

/** The website itself, which every page's JSON-LD is part of. */
export const website = (r) => ({ '@type': 'WebSite', '@id': `${r.site}#website`, name: NAME, url: r.site, inLanguage: 'en' });

/** The dark-mode toggle: an Alpine button over $store.theme (src/theme.js); CSS picks the icon. */
export const THEME_TOGGLE = `<button id="theme-toggle" type="button" x-data aria-pressed="false" :aria-pressed="String($store.theme.dark)" @click="$store.theme.toggle()" class="${UI.icon}">
            <span class="sr-only">Dark mode</span>
            <svg class="h-5 w-5 dark:hidden" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"/></svg>
            <svg class="hidden h-5 w-5 dark:block" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2"/><path stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
          </button>`;

const NAV_ITEM = 'flex min-h-11 items-center rounded-base px-3 text-base font-medium text-heading hover:bg-neutral-tertiary-medium '
  + 'lg:text-sm lg:text-body lg:hover:bg-transparent lg:hover:text-fg-brand';

/** The landing's sections the navbar names, as [label, anchor]. */
export const SECTIONS = [['Start here', 'start-here'], ['How it works', 'how'], ['For agents', 'agents'], ['Evidence', 'matrix']];

/**
 * The Pro marketing navbar of the page at `from` ('' the landing, null absolute): the home link,
 * the radio, a Browse menu of every catalogue, the landing's sections, the search where the page
 * has one, the theme toggle and the radio's button; under lg its menu folds behind a button.
 */
export function navbar({ r, from, search = '', bare = false }) {
  const to = (path) => esc(href(r, path, from));
  const home = from === '' ? '#top' : to('');
  const browse = r.kinds.map((k) => `<li>${link(r, k.key, from, { label: `${k.title} (${k.count})`,
    cls: 'flex min-h-11 items-center px-4 text-sm text-body hover:bg-neutral-tertiary-medium hover:text-heading' })}</li>`).join('');
  const items = [
    `<li><a href="${to('app/')}" class="${NAV_ITEM}">The radio</a></li>`,
    `<li><button id="browse-button" data-dropdown-toggle="browse-menu" data-dropdown-placement="bottom-start" type="button" class="${NAV_ITEM} w-full justify-between lg:w-auto">Browse${CHEVRON}</button>`
      + `<div id="browse-menu" class="z-50 hidden w-60 rounded-base border border-default-medium bg-neutral-primary-medium shadow-lg"><ul class="py-2" aria-labelledby="browse-button">${browse}</ul></div></li>`,
    ...SECTIONS.map(([label, id]) => `<li><a href="${from === '' ? `#${id}` : `${to('')}#${id}`}" class="${NAV_ITEM}">${label}</a></li>`),
  ].join('\n            ');
  const inner = navbarInner({ home, to, items, search });
  // bare: only what the <nav> holds, for a page that writes the element itself (src/landing.html)
  return bare ? inner : `<header>
    ${NAV_TAG}${inner}</nav>
  </header>`;
}

/** The navbar's own element: src/landing.html writes it literally, around <!--NAVBAR-->. */
export const NAV_TAG = '<nav class="fixed start-0 top-0 z-40 w-full border-b border-default bg-neutral-primary/90 backdrop-blur-md" aria-label="Main">';

/** What the navbar holds: the home link, the actions and the menu. */
export function navbarInner({ home, to, items, search }) {
  return `
      <div class="mx-auto flex max-w-screen-xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 lg:px-6">
        <a href="${home}" class="flex min-h-11 items-center gap-2 rounded-base focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-medium">${ICON}<span class="text-xl font-bold tracking-tight text-heading">${NAME}</span></a>
        <div class="flex items-center gap-1 lg:order-2">
          ${THEME_TOGGLE}
          <a href="${to('app/')}" class="${UI.primary.replace('inline-flex ', 'hidden sm:inline-flex ')}">Open the radio</a>
          <button data-collapse-toggle="site-menu" type="button" class="${UI.icon} lg:hidden" aria-controls="site-menu" aria-expanded="false">
            <span class="sr-only">Open the menu</span>${MENU_ICON}
          </button>
        </div>
        <div id="site-menu" class="hidden max-h-[calc(100dvh-4rem)] w-full overflow-y-auto lg:order-1 lg:flex lg:max-h-none lg:w-auto lg:flex-1 lg:items-center lg:gap-4 lg:overflow-visible">
          <ul class="flex flex-col gap-1 border-t border-default py-3 lg:flex-row lg:items-center lg:gap-1 lg:border-0 lg:py-0">
            ${items}
          </ul>${search}
        </div>
      </div>
    `;
}

/** The search over every page (search.json), for src/entity.js: inside the navbar's menu. */
export const SEARCH = `
          <div class="relative pb-3 lg:ms-auto lg:w-72 lg:pb-0">
            <label for="entity-search" class="sr-only">Search every page</label>
            <input id="entity-search" type="search" autocomplete="off" placeholder="Search stations, bands, tools…" aria-controls="entity-search-results" class="${UI.input}">
            <ul id="entity-search-results" class="absolute z-50 mt-1 hidden max-h-80 w-full overflow-y-auto rounded-base border border-default-medium bg-neutral-primary-medium shadow-lg" aria-label="Search results"></ul>
          </div>`;

const FOOT_LINK = 'inline-flex min-h-11 items-center text-body hover:text-heading hover:underline sm:min-h-9';

/** The footer's columns: [heading, [[label, absolute-or-site-path, external?]]]. */
export function footerColumns(r, repo) {
  return [
    ['The radio', [['Open the radio', 'app/'], ['Listen to the demo', 'app/?f=98.000&m=wfm&listen=99.1'],
      ['How it works', '#how'], ['The signal, explained', '#figures'], ['Run it next to your radio', '#run']]],
    ['Browse', r.kinds.map((k) => [k.title, k.path])],
    ['For agents', [['For scripts and agents', '#agents'], ['JSON API', 'api/index.json'], ['Its OpenAPI', 'api/openapi.json'],
      ['The radio\'s HTTP API', 'openapi.json'], ['llms.txt', 'llms.txt'], ['Sitemap', 'sitemap.xml']]],
    ['Source', [['GitHub', repo, true], ['The evidence matrix', '#matrix'], ['existence.json', 'existence.json'],
      ['algoglyph', 'https://github.com/korczis/algoglyph', true], ['korczis.github.io', 'https://korczis.github.io/', true]]],
  ];
}

/**
 * The Pro sitemap footer of the page at `from`: the brand, four link columns, the build (bare:
 * only what the <footer> holds, as for the navbar).
 */
export function footer({ r, from, repo, revision, bare = false }) {
  const to = (p, external) => esc(external ? p : p.startsWith('#') ? `${from === '' ? '' : href(r, '', from)}${p}` : href(r, p, from));
  const cols = footerColumns(r, repo).map(([title, links]) => `<div>
          <h2 class="mb-3 text-sm font-semibold uppercase tracking-wide text-heading">${esc(title)}</h2>
          <ul class="space-y-1 text-sm">${links.map(([label, p, ext]) => `<li><a class="${FOOT_LINK}" href="${to(p, ext)}">${esc(label)}</a></li>`).join('')}</ul>
        </div>`).join('\n        ');
  const inner = footerInner({ r, from, repo, revision, cols });
  return bare ? inner : `${FOOTER_TAG}${inner}</footer>`;
}

/** The footer's own element: src/landing.html writes it literally, around <!--FOOTER-->. */
export const FOOTER_TAG = '<footer class="border-t border-default bg-neutral-secondary-soft">';

/** What the footer holds: the brand, the link columns, the build. */
function footerInner({ r, from, repo, revision, cols }) {
  return `
    <div class="mx-auto max-w-screen-xl px-4 py-10 lg:px-6 lg:py-14">
      <div class="grid grid-cols-1 gap-10 lg:grid-cols-4">
        <div class="max-w-sm">
          <a href="${from === '' ? '#top' : esc(href(r, '', from))}" class="inline-flex min-h-11 items-center gap-2">${ICON}<span class="text-xl font-bold tracking-tight text-heading">${NAME}</span></a>
          <p class="mt-3 text-base text-body">A software-defined radio in the browser: spectrum, waterfall and a WFM, NFM and AM receiver with stereo and RDS, shared by every browser, script and agent on your network. Receive only.</p>
        </div>
        <div class="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-3">
        ${cols}
        </div>
      </div>
      <hr class="my-8 border-default">
      <div class="flex flex-col gap-2 text-sm text-body sm:flex-row sm:items-center sm:justify-between">
        <p>${NAME} · MIT · built from <a class="font-mono text-fg-brand hover:underline" href="${esc(`${repo}/commit/${revision}`)}">${esc(revision.slice(0, 7))}</a></p>
        <p>The demo's stations are invented; no recording of a real place.</p>
      </div>
    </div>
  `;
}

/** The Pro breadcrumb of a page below the landing, the visible twin of its BreadcrumbList. */
export function breadcrumb({ r, from, trail }) {
  const sep = '<svg class="h-4 w-4 shrink-0 text-body-subtle rtl:rotate-180" aria-hidden="true" fill="none" viewBox="0 0 24 24">'
    + '<path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 5 7 7-7 7"/></svg>';
  const items = trail.map((b, i) => (i === trail.length - 1
    ? `<li class="inline-flex min-w-0 items-center gap-1" aria-current="page">${sep}<span class="truncate text-sm font-medium text-body">${esc(b.title)}</span></li>`
    : `<li class="inline-flex items-center gap-1">${i ? sep : ''}<a class="inline-flex min-h-11 items-center text-sm font-medium text-body hover:text-fg-brand" `
      + `href="${esc(href(r, b.path, from))}">${esc(b.title)}</a></li>`)).join('');
  return `<nav class="mb-2 flex" aria-label="Breadcrumb"><ol class="inline-flex min-w-0 flex-wrap items-center gap-x-1">${items}</ol></nav>`;
}

/** The scripts every shell page ends with: Flowbite, the theme store, then Alpine (which starts it). */
export const shellScripts = (root) => [`${root}assets/flowbite.min.js`, `${root}assets/theme.js`, `${root}assets/alpine.min.js`]
  .map((s) => `  <script src="${esc(s)}"></script>`).join('\n');

/**
 * The 404 page GitHub Pages serves for any missing path under the site, at any depth: every link
 * and asset is root-relative (the site's own path), so it leads home from wherever it is served.
 */
export function notFound({ r, repo, revision, ext }) {
  const base = new URL(r.site).pathname;
  const title = 'Not found · waveglass';
  const description = 'This address is not a page of waveglass: the radio, the project and every station, band and tool have their own pages.';
  const ld = { '@context': 'https://schema.org', '@graph': [website(r), { '@type': 'WebPage', name: title, description, isPartOf: { '@id': `${r.site}#website` } }] };
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
${head({ r, path: '404.html', title, description, ld, ext, robots: 'noindex' })}
  <link rel="stylesheet" href="${esc(base)}assets/site.css">
</head>
<body class="bg-neutral-primary font-sans text-base text-body antialiased">
  <a href="#main" class="sr-only z-50 rounded-base bg-brand px-4 py-3 font-medium text-white focus:not-sr-only focus:fixed focus:start-4 focus:top-4">Skip to the content</a>
  ${navbar({ r, from: base })}
  <main id="main" class="mx-auto max-w-screen-md px-4 pb-16 pt-28 text-center">
    <p class="text-sm font-semibold uppercase tracking-wide text-fg-brand">404</p>
    <h1 class="mt-2 text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">This page is not here</h1>
    <p class="mx-auto mt-4 max-w-prose text-base text-body">${esc(description)}</p>
    <div class="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
      <a class="${UI.primary}" href="${esc(base)}">The project's home</a>
      <a class="${UI.secondary}" href="${esc(base)}app/">Open the radio</a>
    </div>
    <ul class="mt-10 flex flex-wrap justify-center gap-2">${r.kinds.map((k) => `<li>${link(r, k.key, base, { label: k.title, cls: UI.badge })}</li>`).join('')}</ul>
  </main>
  ${footer({ r, from: base, repo, revision })}
${shellScripts(base)}
</body>
</html>
`;
}

/** The radio's page: its title and description, the same in its head, its card and its JSON-LD. */
export const RADIO = { path: 'app/', title: 'The radio · waveglass',
  description: 'Spectrum, waterfall and a WFM, NFM and AM receiver for a software-defined radio, in the browser: the live demo, '
    + 'or your own radio behind the server.' };

/** The radio's head: its card, and JSON-LD naming it a web application below the landing. */
export function radioHead({ r, ext }) {
  const url = href(r, RADIO.path, null);
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebApplication', '@id': url, name: 'The waveglass radio', description: RADIO.description, url,
      applicationCategory: 'MultimediaApplication', operatingSystem: 'Any browser', isAccessibleForFree: true,
      isPartOf: { '@id': `${r.site}#website` } },
    breadcrumbList(r, [{ title: NAME, path: '' }, { title: 'The radio', path: RADIO.path }]),
    website(r),
  ] };
  return head({ r, path: RADIO.path, title: RADIO.title, description: RADIO.description, ld, ext });
}

/**
 * The radio's footer, at the foot of its sidebar (the Pro admin shell): the project and the
 * radio's own surfaces. Absolute, so the same page served by a radio host links to the site.
 */
export function radioFooter({ r, repo }) {
  const a = (label, url) => `<li><a class="flex min-h-11 items-center rounded-base px-2 text-sm text-body hover:bg-neutral-tertiary-medium hover:text-heading lg:min-h-9" href="${esc(url)}">${esc(label)}</a></li>`;
  return `<footer class="grid grid-cols-2 gap-x-2 pt-4" aria-label="The project">
            <div><h2 class="px-2 mb-1 text-xs font-semibold tracking-wide text-body uppercase">The project</h2><ul>${[
    a('Home', r.site), a('How it works', `${r.site}#how`), a('Stations', href(r, 'stations/', null)), a('Bands', href(r, 'bands/', null)),
    a('Every page', href(r, 'sitemap.xml', null))].join('')}</ul></div>
            <div><h2 class="px-2 mb-1 text-xs font-semibold tracking-wide text-body uppercase">This radio</h2><ul>${[
    a('API (OpenAPI)', 'openapi.json'), a('MCP tools', href(r, 'tools/', null)), a('Source and MCP server', repo),
    a('llms.txt', href(r, 'llms.txt', null))].join('')}</ul></div>
          </footer>`;
}

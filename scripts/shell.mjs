// The site's shell, one for every page (rule project.every-entity-has-a-page): the head every page
// carries (title, description, canonical, OpenGraph and Twitter with the page's own card, JSON-LD,
// the theme before the first paint), the classes the markup shares, and what the navbar, the footer
// and the 404 page link to. Their markup is site/templates/base.html, rendered by Zola (ADR 0004);
// the radio (src/index.html), one file a radio host serves without the site, takes its head and its
// sidebar footer from here. A page's chrome is derived from its route, never typed per page.
import { LANGS, prefix } from './i18n.mjs';
import { esc, href, inLanguage } from './routes.mjs';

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
  h2: 'mb-3 text-xl font-bold leading-tight text-heading',
  field: 'block mb-1 text-sm font-medium text-heading',
  // a choice a finger hits: the whole label is the 44 px target, the checked one in the brand's colour
  choice: 'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-base border border-default-medium '
    + 'bg-neutral-secondary-medium px-3 text-sm font-medium text-heading has-checked:border-brand has-checked:bg-brand-softer '
    + 'has-checked:text-fg-brand-strong',
};

export const FAVICON = 'data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' '
  + 'stroke=\'%232563eb\' stroke-width=\'2.5\'%3E%3Cpath d=\'M2 12h3l2-6 3 12 3-9 2 3h7\'/%3E%3C/svg%3E';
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
export function head({ r, path, title, ogTitle = title, description, ld, ext, robots = '', alternates = [], t = (x) => x }) {
  const url = href(r, path, null);
  const image = ogImage(r, prefix(r.lang) + path, ext);
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    robots ? `<meta name="robots" content="${esc(robots)}">` : `<link rel="canonical" href="${esc(url)}">`,
    ...alternates.map((l) => `<link rel="alternate" hreflang="${l.hreflang}" href="${esc(l.href)}">`),
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${NAME}">`,
    ...LANGS.filter((l) => alternates.length || l.id === r.lang).sort((a, b) => (b.id === r.lang) - (a.id === r.lang))
      .map((l, i) => `<meta property="og:locale${i ? ':alternate' : ''}" content="${l.locale}">`),
    `<meta property="og:title" content="${esc(ogTitle)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${esc(`${ogTitle}: ${t('the page\'s card')}`)}">`,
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
export const website = (r) => ({ '@type': 'WebSite', '@id': `${r.site}#website`, name: NAME, url: r.site, inLanguage: LANGS.map((l) => l.id) });

/** The dark-mode toggle: an Alpine button over $store.theme (src/theme.js); CSS picks the icon. */
export const THEME_TOGGLE = `<button id="theme-toggle" type="button" x-data aria-pressed="false" :aria-pressed="String($store.theme.dark)" @click="$store.theme.toggle()" class="${UI.icon}">
            <span class="sr-only">Dark mode</span>
            <svg class="h-5 w-5 dark:hidden" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"/></svg>
            <svg class="hidden h-5 w-5 dark:block" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2"/><path stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
          </button>`;

/** The landing's sections the navbar names, as [label, anchor]. */
export const SECTIONS = [['Start here', 'start-here'], ['How it works', 'how'], ['For agents', 'agents'], ['Evidence', 'matrix']];

/** The page of the API, with Swagger UI (scripts/pages.mjs). */
export const API_PATH = 'api/';

/** What the Pro marketing navbar of the page at `from` links to: the radio, every catalogue, the landing's sections. */
export function navModel(r, from) {
  const home = from === '' ? '#top' : href(r, '', from);
  return { home, radio: href(r, 'app/', from), api: href(r, API_PATH, from), at_api: from === API_PATH,
    browse: r.kinds.map((k) => ({ label: `${k.title} (${k.count})`, href: href(r, k.path, from) })),
    sections: SECTIONS.map(([label, id]) => ({ label, href: `${from === '' ? '' : home}#${id}` })) };
}

/** The footer's columns: [heading, [[label, absolute-or-site-path, external?]]]. */
export function footerColumns(r, repo) {
  return [
    ['The radio', [['Open the radio', 'app/'], ['Listen to the demo', 'app/?f=98.000&m=wfm&listen=99.1'],
      ['How it works', '#how'], ['The signal, explained', '#figures'], ['Run it next to your radio', '#run']]],
    ['Browse', r.kinds.map((k) => [k.title, k.path])],
    ['For agents', [['For scripts and agents', '#agents'], ['The API, to try', API_PATH], ['JSON API', 'api/index.json'], ['Its OpenAPI', 'api/openapi.json'],
      ['The radio\'s HTTP API', 'openapi.json'], ['llms.txt', 'llms.txt'], ['Sitemap', 'sitemap.xml']]],
    ['Source', [['GitHub', repo, true], ['The evidence matrix', '#matrix'], ['existence.json', 'existence.json'],
      ['algoglyph', 'https://github.com/korczis/algoglyph', true], ['korczis.github.io', 'https://korczis.github.io/', true]]],
  ];
}

/** The Pro sitemap footer of the page at `from`: its link columns, resolved. */
export function footModel(r, from, repo) {
  const to = (p, external) => (external ? p : p.startsWith('#') ? `${from === '' ? '' : href(r, '', from)}${p}` : href(r, p, from));
  return footerColumns(r, repo).map(([title, links]) => ({ title, links: links.map(([label, p, external]) => ({ label, href: to(p, external) })) }));
}

/** The page at `path` in every language, and the default for a reader of none of them. */
export const alternates = (r, path) => [...LANGS.map((l) => ({ hreflang: l.id, href: href(inLanguage(r, l.id), path, null) })),
  { hreflang: 'x-default', href: href(inLanguage(r, 'en'), path, null) }];

/** The same page in the other languages, as the switch in the navbar links it from the page at `path`. */
export const switches = (r, path) => LANGS.filter((l) => l.id !== r.lang).map((l) => ({ id: l.id, name: l.name,
  href: '../'.repeat((prefix(r.lang) + path).split('/').filter(Boolean).length) + prefix(l.id) + path || './' }));

/**
 * The switch of languages, one for the site's navbar and the radio's: a quiet button with the page's own language,
 * and a menu that leads to the same page in the others. `more` are attributes of the link.
 */
export function langSwitch(r, path, more = '') {
  const [to] = switches(r, path);
  const own = LANGS.find((l) => l.id === r.lang);
  const row = 'flex min-h-11 w-full items-center justify-between gap-4 rounded-base px-3 text-sm';
  const item = (l) => (l.id === own.id
    ? `<li><span aria-current="true" lang="${l.id}" class="${row} font-semibold text-heading">${esc(l.name)}<svg class="h-4 w-4 text-fg-brand" fill="none" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 12 5 5L20 7"/></svg></span></li>`
    : `<li><a id="lang-switch" href="${esc(to.href)}" hreflang="${l.id}" lang="${l.id}"${more} class="${row} text-body hover:bg-neutral-tertiary-medium hover:text-heading focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-medium">${esc(l.name)}</a></li>`);
  return `<div class="relative" x-data="{ open: false }" @click.outside="open = false" @keydown.escape="if (open) { $event.stopPropagation(); open = false; $refs.button.focus(); }"><button id="lang-button" x-ref="button" type="button" @click="open = !open" aria-expanded="false" :aria-expanded="String(open)" aria-controls="lang-menu" translate="no" class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-base px-2 text-sm font-medium text-body hover:bg-neutral-tertiary-medium hover:text-heading focus:outline-none focus:ring-2 focus:ring-neutral-tertiary">`
    + `<svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.500 2.500 3.500 5.500 3.500 9s-1 6.500-3.500 9c-2.500-2.500-3.500-5.500-3.500-9s1-6.500 3.500-9z"/></svg>`
    + `<span class="uppercase max-sm:sr-only" aria-hidden="true">${own.id}</span><span class="sr-only">${LANGS.map((l) => esc(l.name)).join(' / ')}</span></button>`
    + `<div id="lang-menu" hidden :hidden="!open" translate="no" class="absolute end-0 top-full z-50 mt-1 w-40 rounded-base border border-default-medium bg-neutral-primary-medium p-1 shadow-lg"><ul aria-labelledby="lang-button">${LANGS.map(item).join('')}</ul></div></div>`;
}

/** The radio's own switch; src/app.js adds the tuning in force. */
export const radioSwitch = (r) => langSwitch(r, RADIO.path);

/** What every page's model holds beside its own content: the head, the navbar, the footer and where the page stands. */
export function shellModel({ r, from, repo, head: h, t }) {
  const page = !h.robots;
  return { lang: r.lang, head: head({ r, t, ...h, ...(page ? { alternates: alternates(r, h.path) } : {}) }), nav: navModel(r, from),
    foot: footModel(r, from, repo), langs: page ? langSwitch(r, h.path, ' x-data @click="$el.hash = location.hash"') : '',
    at: { root: from.startsWith('/') ? from : '../'.repeat((prefix(r.lang) + from).split('/').filter(Boolean).length) } };
}

/** What every page shares (`c` in the templates): the classes, the theme toggle, the repository and the build. */
export const siteModel = ({ repo, revision, release = null, messages = null }) => ({ ui: UI, name: NAME, toggle: THEME_TOGGLE, repo, revision, release,
  short: revision.slice(0, 7), messages: messages && JSON.stringify(messages).replace(/</g, '\\u003c') });

/** The 404 page GitHub Pages serves for any missing path, at any depth: its links are root-relative. */
export function notFoundModel({ r, repo, ext }) {
  const base = new URL(r.site).pathname;
  const title = 'Not found · waveglass';
  const description = 'This address is not a page of waveglass: the radio, the project and every station, band and tool have their own pages.';
  const ld = { '@context': 'https://schema.org', '@graph': [website(r), { '@type': 'WebPage', name: title, description, isPartOf: { '@id': `${r.site}#website` } }] };
  return { ...shellModel({ r, from: base, repo, head: { path: '404.html', title, description, ld, ext, robots: 'noindex' } }),
    description, kinds: r.kinds.map((k) => ({ label: k.title, href: href(r, k.path, base) })) };
}

/** The radio's page: its title and description, the same in its head, its card and its JSON-LD. */
export const RADIO = { path: 'app/', title: 'The radio · waveglass',
  description: 'Spectrum, waterfall and a WFM, NFM, AM and SSB receiver for a software-defined radio, in the browser: the live demo, '
    + 'or your own radio behind the server.' };

/** The radio's head: its card, and JSON-LD naming it a web application below the landing. */
export function radioHead({ r, ext, t }) {
  const title = t(RADIO.title.split(' · ')[0]);
  const description = t(RADIO.description);
  const url = href(r, RADIO.path, null);
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebApplication', '@id': url, name: t('The waveglass radio'), description, url, inLanguage: r.lang,
      applicationCategory: 'MultimediaApplication', operatingSystem: t('Any browser'), isAccessibleForFree: true,
      isPartOf: { '@id': `${r.site}#website` } },
    breadcrumbList(r, [{ title: NAME, path: '' }, { title, path: RADIO.path }]),
    website(r),
  ] };
  return head({ r, t, path: RADIO.path, title: `${title} · ${NAME}`, description, ld, ext, alternates: alternates(r, RADIO.path) });
}

/**
 * The radio's footer, at the foot of its sidebar (the Pro admin shell): the project and the
 * radio's own surfaces. Absolute, so the same page served by a radio host links to the site.
 */
export function radioFooter({ r, repo }) {
  const a = (label, url) => `<li><a class="flex min-h-11 items-center rounded-base px-2 text-xs text-body hover:bg-neutral-tertiary-medium hover:text-heading lg:min-h-7" href="${esc(url)}">${esc(label)}</a></li>`;
  const column = (title, links) => `<div class="min-w-0"><h2 class="px-2 text-xs font-semibold text-heading">${esc(title)}</h2><ul>${links.join('')}</ul></div>`;
  return `<footer class="shrink-0 max-lg:mt-4 max-lg:-mx-2 max-lg:border-r-0 grid grid-cols-2 gap-x-2 px-2 py-2 bg-neutral-primary-soft border-t border-r border-default" aria-label="The project">
        ${column('The project', [a('Home', href(r, '', null)), a('How it works', `${href(r, '', null)}#how`)])}
        ${column('This radio', [a('API (OpenAPI)', 'openapi.json'), a('Source and MCP server', repo)])}
      </footer>`;
}
/** Where else to go from the radio: the rest of the site, in the pane about it. */
export function radioLinks({ r }) {
  const a = (label, path) => `<li><a class="flex min-h-11 items-center rounded-base px-2 text-sm text-body hover:bg-neutral-tertiary-medium hover:text-heading lg:min-h-9" href="${esc(href(r, path, null))}">${esc(label)}</a></li>`;
  return `<ul class="grid grid-cols-2 gap-x-2">${[a('Stations', 'stations/'), a('Bands', 'bands/'), a('MCP tools', 'tools/'), a('Every page', 'sitemap.xml'), a('llms.txt', 'llms.txt')].join('')}</ul>`;
}

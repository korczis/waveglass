// The landing page's derived parts (rule project.landing-is-derived): every block of
// site/templates/index.html that states a fact about the product is rendered here from the repository at
// build time, never typed: the feature cards from the registry (.ai/repo/features/*.md), the
// numbers from the stations, the API document, the MCP tools and the tests, the figures and their
// captions from README.md, the run block from README.md, the agent surface from server/mcp.json
// and server/openapi.json, and the existence matrix (scripts/existence.mjs) as data.
//
// scripts/build.mjs calls renderLanding(); scripts/existence.mjs calls cardsHtml() to judge the
// landing column from the very markup the page carries. Every mention of an entity (a feature, an
// MCP tool, an API operation, every kind and entity of the section "Everything it holds") links to
// its page through the one link function of scripts/routes.mjs. "Start here" routes each kind of
// reader (docs/guides/guides.json) to the guides whose `audience` names them, and on.
import { constant, modes } from './rust.mjs';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { prepare } from './components.mjs';
import { figureSize, topologyFigure } from './guide-render.mjs';
import { audiences, resolveTarget } from './guides.mjs';
import { NAME, UI, shellModel, website } from './shell.mjs';
import { LANGS } from './i18n.mjs';
import { href } from './routes.mjs';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// Inline icons by a feature's first tag (24x24, stroked, the app's own drawing style).
const ICONS = {
  dsp: 'M2 12h3l2-6 3 12 3-9 2 3h7',
  receiver: 'M4 10a8 8 0 0 1 16 0M7 13a5 5 0 0 1 10 0M12 16v5',
  ui: 'M4 5h16v11H4zM8 20h8M12 16v4',
  agents: 'M9 4h6v4H9zM5 8h14v10H5zM9 13h.01M15 13h.01M9 18v2M15 18v2',
  usb: 'M12 3v14M8 7l4-4 4 4M7 11v3h10v-3M12 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  storage: 'M5 4h14v16l-7-4-7 4z',
  record: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  quality: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  guide: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
};
const icon = (tags) => {
  const d = ICONS[(tags || []).find((t) => ICONS[t])] || ICONS.dsp;
  return `<svg class="w-5 h-5 text-fg-brand lg:w-6 lg:h-6" viewBox="0 0 24 24" fill="none" `
    + `stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
};

/** Where a feature's `opens` anchor leads: an app query, or an anchor of the landing. */
export const opensHref = (opens) => (opens.startsWith('#') ? opens : `app/${opens}`);

/** One card per stable feature, in weight order (Flowbite Pro feature section, icon list); with
 * `title(f)`, the card's title is that (a link to the feature's page). */
export function cardsHtml(features, title = (f) => esc(f.meta.short_title || f.meta.title)) {
  return features.map((f) => {
    const opens = (f.sections.Evidence || []).find(([k]) => k === 'opens');
    const link = opens ? `<a href="${esc(opensHref(opens[1]))}" class="inline-flex min-h-11 items-center mt-1 text-sm font-medium `
      + 'text-fg-brand underline hover:no-underline">'
      + `${opens[1].startsWith('#') ? 'See it here' : 'Open it in the radio'}<span class="sr-only">: ${esc(f.meta.short_title || f.meta.title)}</span>`
      + '<svg class="w-4 h-4 ms-1" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" '
      + 'd="M10.3 3.3a1 1 0 0 1 1.4 0l6 6a1 1 0 0 1 0 1.4l-6 6a1 1 0 0 1-1.4-1.4L14.6 11H3a1 1 0 1 1 0-2h11.6l-4.3-4.3a1 1 0 0 1 0-1.4z" clip-rule="evenodd"/></svg></a>' : '';
    return `<article id="feature-${esc(f.meta.id)}" class="flex flex-col p-4 rounded-base border border-default bg-neutral-primary-soft shadow-xs">`
      + '<div class="flex items-center gap-3 mb-1"><span class="flex shrink-0 justify-center items-center w-10 h-10 rounded-full bg-brand-softer">'
      + `${icon(f.meta.tags)}</span><h3 class="text-lg font-bold text-heading">${title(f)}</h3></div>`
      + `<p class="text-body max-md:line-clamp-4">${esc(f.meta.headline)}</p>`
      + `<div class="mt-auto pt-1">${link}</div></article>`;
  }).join('\n');
}

/** Markdown's inline code and links, as HTML (captions and run notes from README.md). */
const inline = (md) => esc(md).replace(/`([^`]+)`/g, '<code class="text-sm">$1</code>')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, `<a class="${UI.link}" href="$2">$1</a>`);

/** How many members of a list a card shows: on a phone, and on a wide screen where two cards stand side by side and
 *  the shorter is drawn as tall as the longer. The catalogue has them all, and the page keeps every link. */
const ON_PHONE = 6;
export const ON_WIDE = { badges: 24, rows: 12 };
/** The classes of the n-th member, and the link to the catalogue where some are not shown. */
export const shown = (n, wide) => (n < ON_PHONE ? '' : n < wide ? 'max-md:hidden' : 'hidden');
export const restShown = (count, wide) => (count > wide ? '' : count > ON_PHONE ? 'md:hidden' : null);

/** Every figure README.md shows from docs/figures, with the caption below it. */
export function figures(readme) {
  const out = [];
  for (const m of readme.matchAll(/!\[([^\]]*)\]\(docs\/figures\/([\w.-]+\.svg)\)/g)) {
    const cap = /\n\*([^*]+)\*/.exec(readme.slice(m.index));
    out.push({ file: m[2], alt: m[1], caption: cap ? cap[1].replace(/\s+/g, ' ').trim() : '' });
  }
  return out;
}

/** A section of README.md by its heading: its first ```sh block and the prose before it. */
export function readmeSection(readme, heading) {
  const at = readme.indexOf(`\n## ${heading}\n`);
  const body = readme.slice(at + heading.length + 5).split(/\n## /)[0];
  const code = /```sh\n([\s\S]*?)```/.exec(body);
  return { prose: body.slice(0, code ? code.index : body.length).trim(), code: code ? code[1] : '' };
}

/** The landing's tab title and description, the same in its head, its card and its JSON-LD. */
export const TITLE = 'waveglass · a software-defined radio in your browser';
export const DESCRIPTION = 'Spectrum, waterfall and a WFM, NFM, AM and SSB receiver with stereo and RDS, in the browser: shared by every browser, '
  + 'script and agent on your network. Try the live demo.';

/** The landing's model: every derived value and block of site/templates/index.html. */
export function renderLanding({ root, features, matrix, steps, units, revision, repo, entities, ext, t = (x) => x }) {
  const { r, link } = entities;
  const to = (key, label, cls) => link(r, key, '', { label, ...(cls ? { cls } : {}) });
  // a link that stands alone (a card's title, a tool's name): a 44 px target
  const plain = 'inline-flex min-h-11 min-w-11 items-center hover:underline';
  // from this page to what every language shares
  const up = r.lang === 'en' ? '' : '../';
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const stations = JSON.parse(readFileSync(join(root, 'sim/stations.json'), 'utf8')).stations;
  const openapi = JSON.parse(readFileSync(join(root, 'server/openapi.json'), 'utf8'));
  const mcp = JSON.parse(readFileSync(join(root, 'server/mcp.json'), 'utf8'));
  const demo = readFileSync(join(root, 'src/demo.js'), 'utf8');
  const algoglyph = /rev = "([0-9a-f]{40})"/.exec(readFileSync(join(root, 'native/Cargo.toml'), 'utf8'))[1];
  const receivers = modes(root);
  const count = (s) => matrix.rows.reduce((a, r) => a + matrix.columns.filter((c) => r.cells[c].state === s).length, 0);
  const stats = [
    [stations.length, 'invented stations on the simulated band', 'sim/stations.json'],
    [receivers.length, `receive profiles shipped (${receivers.filter((x) => !x.table).map((x) => x.short).join(', ')}, and ${receivers.filter((x) => x.table).length} digital modulations drawn as points); more are added while it runs`, 'profiles/receive'],
    [Object.keys(openapi.paths).length, 'HTTP routes in the API document', 'server/openapi.json'],
    [mcp.tools.length, 'MCP tools, stdio and WebMCP', 'server/mcp.json'],
    [steps.length, 'browser test steps in Chrome', 'test/e2e.cjs'],
    [units, 'unit and server tests', 'native/server/tests'],
  ];
  const blob = (file, line) => `${repo}/${statSync(join(root, file)).isDirectory() ? 'tree' : 'blob'}/${revision}/${file}${line ? `#L${line}` : ''}`;
  const statHtml = stats.map(([n, label, file]) => '<div class="flex flex-col items-center justify-center">'
    + `<dt class="mb-1 text-3xl font-extrabold text-heading md:text-4xl">${n}</dt>`
    + `<dd class="text-center text-body"><a class="inline-flex min-h-11 items-center hover:underline" href="${esc(blob(file))}">${esc(label)}</a></dd></div>`).join('');
  const figs = figures(readme).filter((f) => f.file !== 'hero.svg');
  const figHtml = figs.map((f) => '<figure class="p-4 rounded-base border border-default bg-neutral-primary-soft shadow-xs">'
    + `<a href="${esc(href(r, `figures/${f.file}`, ''))}"><img class="w-full h-auto rounded-base" loading="lazy" ${figureSize(root, f.file)} src="${esc(href(r, `figures/${f.file}`, ''))}" alt="${esc(f.alt)}"></a>`
    + `<figcaption class="mt-3 text-sm text-body">${inline(f.caption)}</figcaption></figure>`).join('\n');
  const run = readmeSection(readme, 'Run it next to your radio');
  // a list shows its first members and leads to its catalogue for the rest
  const theRest = (key, count, wide) => (restShown(count, wide) === null ? '' : `<li data-all class="${restShown(count, wide)}">${to(key, `All ${count}`, UI.target)}</li>`);
  const listed = (key, items) => items.map((x, i) => `<li class="py-2 ${shown(i, ON_WIDE.rows)}">${x}</li>`).join('') + theRest(key, items.length, ON_WIDE.rows);
  const tools = listed('tools', mcp.tools.map((t) => '<code class="font-semibold text-heading">'
    + `${to(`tool:${r.entities.find((e) => e.kind === 'tool' && e.data.name === t.name).id}`, t.name, plain)}</code><p class="text-sm text-body">${inline(t.description.split(/(?<=\.)\s/)[0])}</p>`));
  const routes = listed('operations', Object.entries(openapi.paths).flatMap(([p, ops]) => Object.entries(ops)
    .filter(([, op]) => op && op.summary).map(([method, op]) => `<span class="me-2 ${UI.pill}">`
      + `${method.toUpperCase()}</span><code class="font-semibold text-heading">`
      + `${to(`operation:${r.entities.find((e) => e.kind === 'operation' && e.data.method === method && e.data.path === p).id}`, p, plain)}</code>`
      + `<p class="text-sm text-body">${inline(op.summary)}</p>`)));
  // Everything the data holds: a card per kind, every entity a linked badge (scripts/routes.mjs).
  const badge = UI.badge;
  const kindsHtml = r.kinds.map((k) => '<div class="p-6 rounded-base border border-default bg-neutral-primary-soft shadow-xs">'
    + `<h3 class="mb-1 text-xl font-bold text-heading">${to(k.key, `${k.title} (${k.count})`, plain)}</h3>`
    + `<p class="mb-3 text-sm text-body">${esc(k.about)}</p><ul class="flex flex-wrap gap-2">`
    + k.entities.map((e, i) => `<li class="${shown(i, ON_WIDE.badges)}">${to(e.key, e.title, badge)}</li>`).join('')
    + theRest(k.key, k.count, ON_WIDE.badges) + '</ul></div>').join('');
  // Start here: a card per kind of reader, the guides written for them, then where to go next.
  const guides = r.kinds.find((k) => k.kind === 'guide').entities;
  const target = { r, link, href: entities.href, esc, cls: UI.target, repoUrl: blob, root };
  const forWho = (id) => guides.filter((g) => g.data.meta.audience.includes(id));
  const startHtml = audiences(root).map((a) => `<article id="start-${esc(a.id)}" class="flex flex-col p-6 rounded-base border border-default bg-neutral-primary-soft shadow-xs">`
    + `<h3 class="mb-2 text-xl font-bold text-heading">${esc(a.title)}</h3><p class="mb-4 text-body">${esc(a.who)}</p>`
    + `<h4 class="mb-1 text-sm font-semibold uppercase tracking-wide text-heading">Read</h4><ul class="mb-4 space-y-3">${forWho(a.id)
      .map((g) => `<li>${to(g.key, g.title, UI.target)}<p class="hidden text-sm text-body sm:block">${esc(g.summary)}</p></li>`).join('')}</ul>`
    + '<div class="mt-auto"><h4 class="mb-1 text-sm font-semibold uppercase tracking-wide text-heading">Then</h4><ul>'
    + a.links.map((x) => `<li>${resolveTarget(x.to, x.label, target, '', 'docs/guides/guides.json')}</li>`).join('') + '</ul></div></article>').join('');
  // the guides for a section's readers, after its own words
  const inDepth = (id, what) => `<p class="mt-8 max-w-screen-md text-body">${what}: ${forWho(id).map((g) => to(g.key, g.title)).join(', ')}.</p>`;
  // The matrix as data, each evidence with the link a reader follows.
  const data = { revision, columns: matrix.columns, labels: matrix.labels, rows: matrix.rows.map((r) => ({
    id: r.id, short: r.short, record: blob(r.path),
    cells: Object.fromEntries(matrix.columns.map((c) => [c, { state: r.cells[c].state, reason: r.cells[c].reason || '',
      evidence: r.cells[c].evidence.map((e) => ({ text: e.text, where: e.file === 'index.html' ? t('this page') : `${e.file}${e.line ? `:${e.line}` : ''}`,
        href: e.file === 'index.html' ? e.text : blob(e.file, e.line) })) }])) })) };
  const ctx = { root, ...entities, revision, repo, t };
  const description = t(DESCRIPTION);
  const ld = { '@context': 'https://schema.org', '@graph': [website(r),
    // a language's landing stands under the site's home
    ...(r.lang === 'en' ? [] : [{ '@type': 'BreadcrumbList', itemListElement: [[NAME, r.site], [LANGS.find((l) => l.id === r.lang).name, href(r, '', null)]]
      .map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) }]),
        { '@type': 'SoftwareApplication', '@id': `${r.site}#app`, name: NAME, description, url: `${r.site}app/`, sameAs: repo,
          applicationCategory: 'MultimediaApplication', operatingSystem: t('Any browser; the server on Linux or macOS'), license: 'https://opensource.org/licenses/MIT',
          isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' } }] };
  return {
    ...shellModel({ r, from: '', repo, t, head: { path: '', title: t(TITLE), description, ext, ld } }),
    topology: prepare(topologyFigure(ctx, ''), ctx),
    values: {
      radio: JSON.parse(readFileSync(join(root, 'server/remote.json'), 'utf8')).radio, // the one the landing offers
      features: String(features.length), cells_hold: String(count('yes')), cells_na: String(count('na')),
      cells_gap: String(count('gap')), revision, revision_short: revision.slice(0, 7), repo,
      algoglyph, algoglyph_short: algoglyph.slice(0, 8),
      dsp_rate_ks: String(Number(/const DSP_RATE = (\d+)/.exec(demo)[1]) / 1000),
      audio_rate_k: String(Number(/audio_rate: (\d+)/.exec(demo)[1]) / 1000),
      pilot_k: String(constant(root, 'native/sim.rs', 'PILOT') / 1000),
      stations: String(stations.length),
      entities: String(r.entities.length), entity_kinds: String(r.kinds.length), guides: String(guides.length),
    },
    blocks: {
      feature_cards: cardsHtml(features, (f) => to(`feature:${f.meta.id}`, f.meta.short_title || f.meta.title, plain)),
      entity_kinds: kindsHtml,
      start_here: startHtml,
      how_guides: inDepth('learn', 'Step by step, with a figure you drive'),
      connect_guides: inDepth('integrate', 'In depth'),
      run_guides: inDepth('connect', 'Explained in the guides'),
      stats: statHtml,
      figures: figHtml,
      run_prose: inline(run.prose.split('\n\n')[0].replace(/\n/g, ' ')),
      run_code: esc(run.code),
      mcp_tools: tools,
      api_routes: routes,
      existence: JSON.stringify(data).replace(/</g, '\\u003c'),
    },
    figures: figs.map((f) => f.file),
    existence: data,
  };
}

// Build the site into dist/ (ADR 0004): derive the model of every page, let Zola render them
// (scripts/zola.mjs, site/templates/), and build the radio, one self-contained file with its CSS and
// every <script data-inline-src> inlined, because a radio host serves it alone. No page uses a CDN.
//
//   dist/index.html        the landing (site/templates/index.html), its facts derived by scripts/landing.mjs
//   dist/app/index.html    the radio (src/index.html), and dist/cs/app/ in Czech; a link to the root that carries the radio's
//                          state is forwarded here by the landing
//   dist/existence.json    the existence matrix (scripts/existence.mjs) the landing draws
//   dist/cs/               the same landing, catalogues and pages in Czech (i18n/cs.json, scripts/i18n.mjs)
//   dist/figures/*.svg     the README's figures the landing and the guides show (dist/cs/figures: in Czech)
//   dist/<kind>/, dist/<kind>/<id>/   a catalogue per kind and a page per entity (scripts/routes.mjs,
//                          scripts/pages.mjs), with dist/assets/ the pages share
//   dist/api/              the entities as static JSON, described by dist/api/openapi.json
//   dist/sitemap.xml, dist/robots.txt, dist/llms.txt, dist/search.json, dist/404.html
//   dist/og/<page>.png     a card per page (scripts/og.mjs), named by every head (scripts/shell.mjs)
//   dist/app/api/status    the static site's answer where a radio server answers api/status
//   dist/openapi.json, dist/app/openapi.json, dist/revision.txt
//
//   node scripts/build.mjs        exit 0 built, 1 failed
import { execFileSync } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { features as registry, matrix as existence, parseSteps, unitTests } from './existence.mjs';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';
import { loadKnowledge, onTheAir, texts } from './knowledge.mjs';
import { topology } from './guides.mjs';
import { files as labFiles } from './labs.mjs';
import { beside } from './listed.mjs';
import { LANGS, complete, prefix, raised, said, translatePage, translateSvg, translator } from './i18n.mjs';
import { DESCRIPTION, renderLanding } from './landing.mjs';
import { format, writeCards } from './og.mjs';
import { siteModels, writeSite } from './pages.mjs';
import { current, renderChainHtml } from './plates.mjs';
import { entitiesJson, href, inLanguage, link, load, routes } from './routes.mjs';
import { RADIO, THEME_TOGGLE, radioFooter, radioLinks, radioHead, radioSwitch, siteModel } from './shell.mjs';
import { records, version } from './release.mjs';
import { renderSite } from './zola.mjs';
import { alone } from './one-build.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const dist = join(root, 'dist');
alone(join(root, '.build.lock')); // the checkout's own: many worktrees share one node_modules

/** The radio's template with every part of a folder of src/ where it says <!--SCRIPTS:<folder>-->: a
 *  panel or a card is one file, and being in its folder is what puts it in the page. A file the
 *  template already loads itself (a folder's kit) is left out. */
export function withParts(template, files) {
  return template.replace(/<!--SCRIPTS:([a-z]+)-->/g, (_, dir) => files(dir).filter((f) => f.endsWith('.js')).sort()
    .map((f) => `<script data-inline-src="./${dir}/${f}"></script>`).filter((tag) => !template.includes(tag)).join('\n  '));
}

export function inlineScripts(template, read) {
  return template.replace(/<script data-inline-src="([^"]+)"><\/script>/g, (_, src) => {
    const body = read(src).replace(/<\/script/gi, '<\\/script');
    return `<script>${body}</script>`;
  });
}

function read(src) {
  const file = src.startsWith('./') ? join(root, 'src', src.slice(2)) : join(nm, src);
  return readFileSync(file, 'utf8');
}

/** A page with nothing left unresolved and nothing loaded from a CDN, or an error. */
function checked(html, name) {
  const left = html.match(/<!--[A-Z_]+-->|\{\{[a-z_]+\}\}/);
  if (left) throw new Error(`${name}: a placeholder was left: ${left[0]}`);
  if (/data-inline-src=/.test(html)) throw new Error(`${name}: an inline script was left unresolved`);
  const cdn = /cdn\.|unpkg|jsdelivr/i.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''));
  if (cdn) throw new Error(`${name}: the page refers to a CDN`);
  return html;
}

const tmp = mkdtempSync(join(tmpdir(), 'waveglass-'));
/** A stylesheet of styles/, compiled and minified. */
function compiled(name) {
  const out = join(tmp, name);
  execFileSync(join(nm, '.bin/tailwindcss'), ['--input', join(root, 'styles', name), '--output', out, '--minify'],
    { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
  return readFileSync(out, 'utf8');
}
const css = compiled('app.css');
const siteCss = compiled('site.css');
const explorerCss = compiled('explorer.css');
rmSync(tmp, { recursive: true });

// algoglyph's DSP as wasm32 (scripts/native.sh builds it from the pinned revision): the page's
// receiver and transmitter, inlined as base64 so the page stays one file.
const inlined = (file) => {
  if (!existsSync(join(root, file))) throw new Error(`${file} is missing: run scripts/native.sh first`);
  return readFileSync(join(root, file)).toString('base64');
};
const wasm = inlined('src/wasm/agdsp.wasm');
const surveyWasm = inlined('src/wasm/survey.wasm'); // what the radio showed, remembered (native/survey)
// The bands and the agent tools, the same file the MCP server reads.
const mcp = JSON.stringify(JSON.parse(readFileSync(join(root, 'server/mcp.json'), 'utf8')));
const algoglyph = readFileSync(join(root, 'native/Cargo.toml'), 'utf8').match(/rev = "([0-9a-f]{40})"/)[1];
// The DSP chain and the algoglyph plate of each stage (scripts/plates.mjs): the committed
// snapshot, which must agree with the map; no network at build time.
const plates = current(root);
const chainHtml = renderChainHtml(plates.stages);
const chainJson = JSON.stringify(plates);
// The invented stations the in-page simulator plays: the same file the server's simulator reads.
const stations = JSON.stringify(JSON.parse(readFileSync(join(root, 'sim/stations.json'), 'utf8'))).replace(/</g, '\\u003c');
// Every entity, one route each (scripts/routes.mjs); the radio's WebMCP tool `entity` answers from it.
const data = load(root);
const r = routes(root, data);
const entities = JSON.stringify(entitiesJson(r)).replace(/</g, '\\u003c');
// The commit this page is built from: CI passes it, a local build asks git, else 'dev'.
let revision = process.env.WAVEGLASS_REVISION || '';
if (!revision) {
  try { revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); }
  catch { revision = 'dev'; }
}

// The cards are PNG where rsvg-convert runs (CI, so Pages), else SVG; every head names its own.
const ext = format();
if (ext !== 'png') console.warn('build: rsvg-convert is missing, so the cards are SVG (install librsvg for PNG)');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const repo = pkg.repository.url;

// The landing, every fact of it derived (scripts/landing.mjs).
const readme = readFileSync(join(root, 'README.md'), 'utf8');
const stable = registry(root).filter((f) => f.meta.status === 'stable');
const steps = beside(root, 'test').filter((n) => n.endsWith('.cjs')).flatMap((n) => parseSteps(root, `test/${n}`));
const units = unitTests(root).length;
const m = existence(root);
// Every page but the radio, in every language, rendered by Zola into an emptied dist/; then a page
// in another language gets its words from i18n/<lang>.json, which must have every one of them.
const langs = LANGS.map((l) => translator(root, l.id, null, texts(loadKnowledge(root))));
const inLang = ({ lang, t }) => ({ root, r: inLanguage(r, lang), data, href, link, revision, repo, ext, t });
const ctx = { ...inLang(langs[0]), langs };
// The radio in each language, one file with everything in it: a radio host serves it alone. The data
// its tools answer an agent with stays in English; what the page shows of it is in the messages.
// the page's own scripts, as src/index.html loads them: each file's texts are translated
const radioTemplate = withParts(readFileSync(join(root, 'src/index.html'), 'utf8'), (dir) => beside(root, `src/${dir}`));
const radioScripts = [...radioTemplate.matchAll(/data-inline-src="\.\/([^"]+)"/g)].map((m) => `src/${m[1]}`);
const answers = raised(root, ['native/rhai/driver.rs', 'src/gear/own.js', 'src/demo.js', 'src/usb.js', 'src/crystal.js', 'src/dsp.js', 'src/devices.js', 'src/remote.js', 'native/server/remote.rs', 'native/server/rendezvous.rs', 'native/server/jobs.rs', ...beside(root, 'native/server/jobs').map((f) => `native/server/jobs/${f}`), 'native/server/runner.rs', 'native/server/gate.rs', 'native/server/http.rs', 'native/server/web.rs', 'native/server/gateway.rs', 'native/receiver.rs', 'native/recording.rs',
  'native/profile/lib.rs', 'native/profile/choice.rs', 'native/rhai/profile.rs', 'native/server/profiles.rs', 'native/radio/crystal.rs', 'native/radio/tuning.rs', 'native/radio/engine.rs', 'native/radio/source.rs', 'native/radio/soapy.rs', 'native/server/worker.rs', 'native/server/front.rs', 'native/server/entrance.rs', 'native/server/drivers.rs', 'native/server/registry.rs', 'native/server/supervisor.rs']);
const radioLabels = beside(root, 'drivers').filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(join(root, 'drivers', n), 'utf8')))
  .flatMap((d) => [d.label, d.about, d.note, ...(d.gains || []).map((g) => g.label), ...(d.switches || []).map((x) => x.label)].filter(Boolean));
const radioSays = [...said(root, radioScripts), ...answers.filter((s) => /\{\d+\}/.test(s))];
// the words of the bands: their names, descriptions, channels and parts
const bandData = JSON.parse(readFileSync(join(root, 'server/bands.json'), 'utf8')).bands;
const bandTexts = [...new Set(bandData.flatMap((b) => [b.label, b.about, ...b.plan.flatMap((c) => [c.name, c.about]), ...b.parts.map((p) => p.name)]).filter(Boolean))];
// what can be received: the names and words of the shipped profiles and of their parameters
const receivers = JSON.parse(readFileSync(join(root, 'server/profiles.json'), 'utf8')).registry;
const receiverTexts = receivers.profiles.flatMap((p) => [p.label, p.about, ...Object.values(p.parameters).flatMap((x) => [x.label, x.help])]);
// the national frequency plan, as far as a radio tunes (server/band.schema.json)
const modulations = JSON.parse(readFileSync(join(root, 'server/modulations.json'), 'utf8')); // algoglyph's list
const plan = globalThis.WaveglassAllocations.trim(JSON.parse(readFileSync(join(root, 'server/allocations/cz.json'), 'utf8')), 6e9);
plan.known = onTheAir(loadKnowledge(root)); // and the signals of the knowledge base, by where they are on the air
// the device protocols and what their fields mean
const fromServer = (f) => JSON.parse(readFileSync(join(root, 'server', f), 'utf8'));
const deviceData = { protocols: fromServer('protocols.json').protocols, kinds: fromServer('kinds.json').kinds };
// what a radio's job takes, by its kind
const jobKinds = fromServer('jobs.json');
const jobTexts = [...Object.values(jobKinds.tuning).map((d) => d.name), ...jobKinds.kinds.flatMap((k) => [k.label, k.about, ...Object.values(k.hints || {}), ...k.fields.flatMap((f) => [f.name, f.hint])])].filter(Boolean);
const scriptOf = (id) => readFileSync(join(root, 'bands', `${id}.rhai`), 'utf8');
const inPage = (x) => JSON.stringify(x).replace(/</g, '\\u003c');
const radioData = [...radioLabels.filter((l) => / /.test(l)), ...answers.filter((s) => !/\{\d+\}/.test(s)), ...bandTexts, ...jobTexts, ...receiverTexts, ...plates.stages.map((s) => s.name),
  ...topology(root).modes.flatMap((x) => [x.label, x.about]), ...new Set(modulations.modulations.map((m) => m.family_name)), ...r.entities.filter((e) => ['band', 'mode', 'guide'].includes(e.kind)).map((e) => e.title),
  ...Object.values(deviceData.kinds).filter((k) => !k.personal).map((k) => k.label)];
function radio(tr) {
  const { r: own, t } = inLang(tr);
  const messages = tr.messages(radioSays);
  if (messages) for (const text of radioData) messages[text] = t(text);
  const html = checked(inlineScripts(radioTemplate, read)
    .replace('<!--LANG-->', () => tr.lang)
    .replace('<!--SEO_HEAD-->', () => radioHead({ r: own, ext, t }))
    .replace('<!--RADIO_LINKS-->', () => radioLinks({ r: own }))
    .replace('<!--RADIO_FOOTER-->', () => radioFooter({ r: own, repo }))
    .replace('<!--SITE-->', () => href(own, '', null))
    .replace('<!--LANG_SWITCH-->', () => radioSwitch(own))
    .replace('<!--THEME_TOGGLE-->', () => THEME_TOGGLE)
    .replace('<!--MESSAGES-->', () => (messages ? `<script id="messages" type="application/json" translate="no">${JSON.stringify(messages).replace(/</g, '\\u003c')}</script>\n  ` : ''))
    .replace('<!--APP_CSS-->', () => css)
    .replace('<!--REVISION-->', () => revision)
    .replace('<!--REMOTE-->', () => JSON.stringify(JSON.parse(readFileSync(join(root, 'server/remote.json'), 'utf8'))))
    .replace('<!--STATIONS-->', () => stations)
    .replace('<!--AGDSP_WASM-->', () => wasm)
    .replace('<!--SURVEY_WASM-->', () => surveyWasm)
    .replace('<!--ALGOGLYPH-->', () => algoglyph)
    .replace('<!--MCP-->', () => mcp.replace(/</g, '\\u003c'))
    .replace('<!--MODULATIONS-->', () => inPage(modulations))
    .replace('<!--BANDS-->', () => inPage(bandData))
    .replace('<!--PROFILES-->', () => inPage(receivers))
    .replace('<!--PROFILE_EXAMPLE-->', () => readFileSync(join(root, 'docs/examples/profiles/voice-narrow.rhai'), 'utf8').replace(/<\//g, '<\\/'))
    .replace('<!--DRIVERS-->', () => inPage(Object.fromEntries(beside(root, 'drivers').filter((n) => n.endsWith('.json')).map((n) => [n.slice(0, -5), JSON.parse(readFileSync(join(root, 'drivers', n), 'utf8'))]))))
    .replace('<!--PLAN-->', () => inPage(plan))
    .replace('<!--JOBS-->', () => inPage({ tuning: jobKinds.tuning, kinds: jobKinds.kinds }))
    .replace('<!--PROTOCOLS-->', () => inPage(deviceData))
    // the rows' names at their height before any script runs, so nothing under the list moves
    .replace('<!--BAND_ROWS-->', () => globalThis.WaveglassBandList.rows(bandData, { say: (x) => x, word: (x) => x, esc: (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), modes: Object.fromEntries(receivers.profiles.flatMap((p) => [p.id, ...p.aliases].map((name) => [name, { label: p.short }]))), limits: [0, Infinity] }).replace(/ title="[^"]*"/g, '')) // what a pointer reads comes with the script
    .replace('<!--BAND_SCRIPTS-->', () => inPage(Object.fromEntries(bandData.map((b) => [b.id, scriptOf(b.id)]))))
    .replace('<!--BAND_SCHEMA-->', () => inPage(JSON.parse(readFileSync(join(root, 'server/band.schema.json'), 'utf8'))))
    .replace('<!--DSP_CHAIN-->', () => chainHtml)
    .replace('<!--ENTITIES-->', () => entities)
    // the ways to run it, as the topology guide tells them: the explain view names the one in force
    .replace('<!--ARRANGEMENTS-->', () => JSON.stringify(topology(root).modes).replace(/</g, '\\u003c'))
    .replace('<!--DSP_CHAIN_JSON-->', () => chainJson.replace(/</g, '\\u003c')), 'src/index.html');
  return tr.lang === 'en' ? html : translatePage(html, t);
}
const radios = langs.map(radio);
const app = radios[0];
const scripts = said(root, ['src/entity.js', 'src/explorer.js', 'src/graph-figure.js', 'src/landing.js', ...labFiles.map((f) => `src/labs/${f}`)]);
const landings = langs.map((tr) => {
  const c = inLang(tr);
  const landing = renderLanding({ ...c, features: stable, matrix: m, steps, units, entities: { r: c.r, data, href, link } });
  Object.assign(landing.values, { pages: pkg.homepage, mcp_add: readme.match(/^claude mcp add .*$/m)[0] });
  landing.blocks.stations = stations;
  return landing;
});
version(root); // one version, declared alike in package.json and the receiver's crate
const [published] = records(root); // the newest release, named in every footer
renderSite({ root, out: dist, langs: langs.map((tr, i) => ({ lang: tr.lang, site: siteModel({ repo, revision, release: published, messages: tr.messages(scripts) }),
  pages: [{ path: '', section: true, template: 'index.html', model: landings[i] }, ...siteModels(inLang(tr))] })) });
for (const tr of langs.slice(1)) {
  const dir = join(dist, prefix(tr.lang));
  for (const f of readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.html'))) {
    writeFileSync(join(dir, f), translatePage(readFileSync(join(dir, f), 'utf8'), tr.t));
  }
}
const landing = landings[0];
// The README's figures the pages show, in each language: the same drawing, its words translated.
const figures = [...new Set([...landing.figures, ...[...data.guides, ...[...data.stages, ...data.modes, ...data.protocols, ...data.papers].flatMap((x) => x.article || [])].flatMap((g) => g.images)])];
for (const { lang, t } of langs) {
  const dir = join(dist, prefix(lang), 'figures');
  mkdirSync(dir, { recursive: true });
  for (const f of figures) {
    const svg = readFileSync(join(root, 'docs/figures', f), 'utf8');
    writeFileSync(join(dir, f), lang === 'en' ? svg : translateSvg(svg, t));
  }
}
// The sections and cards the landing has: a hash that names none of them belongs to the radio.
let page = '';
for (const { lang } of langs.toReversed()) {
  const file = join(dist, prefix(lang), 'index.html');
  page = readFileSync(file, 'utf8');
  const ids = [...new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]))];
  page = page.replace('/*LANDING_IDS*/[]', () => JSON.stringify(ids));
  writeFileSync(file, page);
}
writeFileSync(join(dist, 'existence.json'), `${JSON.stringify(landing.existence, null, 1)}\n`);

// Production says which commit it serves; the deploy check reads it.
writeFileSync(join(dist, 'revision.txt'), `${revision}\n`);
// The radio asks api/status whether a server stands behind it. A radio server answers JSON; this
// static site answers this file (not JSON), so the page runs its own simulator without a 404.
langs.forEach(({ lang }, i) => {
  const dir = join(dist, prefix(lang), 'app');
  mkdirSync(join(dir, 'api'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), radios[i]);
  copyFileSync(join(root, 'src/wasm/rhai.wasm'), join(dir, 'rhai.wasm')); // the band editor loads it on use
  copyFileSync(join(root, 'src/wasm/profile.wasm'), join(dir, 'profile.wasm')); // the radios of the page itself resolve with it
  copyFileSync(join(root, 'server/openapi.json'), join(dir, 'openapi.json'));
  writeFileSync(join(dir, 'api/status'), 'waveglass: a static site, with no radio server behind it; the page runs its own simulator.\n');
});
// What the landing's card and the radio's say.
const own = [...langs.map(({ lang, t }) => ({ path: prefix(lang), title: t('A software-defined radio in your browser'), kind: 'waveglass', description: t(DESCRIPTION) })),
  ...langs.map(({ lang, t }) => ({ path: prefix(lang) + RADIO.path, title: t('The radio'), kind: t('Live demo'), description: t(RADIO.description) }))];
// A page per entity and a catalogue per kind, the static API, the sitemap, llms.txt and the search index.
const { urls: routed, cards } = writeSite(ctx, { dist, css: siteCss, explorerCss, nm });
for (const tr of langs) {
  if (process.env.WAVEGLASS_I18N_MISSING) writeFileSync(process.env.WAVEGLASS_I18N_MISSING, JSON.stringify([...tr.missing], null, 1));
  else complete(tr);
}
// The cards last: drawing them takes longest, and by now nothing else can refuse the build.
await writeCards([...own, ...cards], { dir: join(dist, 'og'), site: r.site, ext, only: !!process.env.CI }); // CI keeps the cache between runs: only what is used
console.log(`dist/app/index.html ${(app.length / 1024).toFixed(0)} KiB (css ${(css.length / 1024).toFixed(0)} KiB, `
  + `dsp ${(wasm.length / 1024).toFixed(0)} KiB), dist/index.html ${(page.length / 1024).toFixed(0)} KiB `
  + `(${stable.length} features, ${landing.figures.length} figures), ${routed.length} addresses in the sitemap `
  + `(${r.kinds.map((k) => `${k.count} ${k.plural}`).join(', ')})`);

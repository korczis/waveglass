// Build the site into dist/: compile Tailwind 4 + Flowbite, inline the CSS and every
// <script data-inline-src>, so each page is one self-contained file with no CDN.
//
//   dist/index.html        the landing (src/landing.html), its facts derived by scripts/landing.mjs
//   dist/app/index.html    the radio (src/index.html); a link to the root that carries the radio's
//                          state is forwarded here by the landing
//   dist/existence.json    the existence matrix (scripts/existence.mjs) the landing draws
//   dist/figures/*.svg     the README's figures, shown on the landing
//   dist/<kind>/, dist/<kind>/<id>/   a catalogue per kind and a page per entity (scripts/routes.mjs,
//                          scripts/pages.mjs), with dist/assets/ the pages share
//   dist/api/              the entities as static JSON, described by dist/api/openapi.json
//   dist/sitemap.xml, dist/robots.txt, dist/llms.txt, dist/search.json
//   dist/openapi.json, dist/app/openapi.json, dist/revision.txt
//
//   node scripts/build.mjs        exit 0 built, 1 failed
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { features as registry, matrix as existence, parseSteps } from './existence.mjs';
import { esc, renderLanding } from './landing.mjs';
import { writeSite } from './pages.mjs';
import { current, renderChainHtml } from './plates.mjs';
import { entitiesJson, href, link, load, routes } from './routes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const dist = join(root, 'dist');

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

mkdirSync(join(dist, 'app'), { recursive: true });
mkdirSync(join(dist, 'figures'), { recursive: true });
const cssOut = join(dist, '.app.css');
execFileSync(join(nm, '.bin/tailwindcss'), ['--input', join(root, 'styles/app.css'), '--output', cssOut, '--minify'],
  { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
const css = readFileSync(cssOut, 'utf8');
rmSync(cssOut);

// algoglyph's DSP as wasm32 (scripts/native.sh builds it from the pinned revision): the page's
// receiver and transmitter, inlined as base64 so the page stays one file.
let wasm;
try { wasm = readFileSync(join(root, 'src/wasm/agdsp.wasm')).toString('base64'); }
catch { throw new Error('src/wasm/agdsp.wasm is missing: run scripts/native.sh first'); }
// The bands and the agent tools, the same file the MCP server reads.
const mcp = JSON.stringify(JSON.parse(readFileSync(join(root, 'server/mcp.json'), 'utf8')));
const algoglyph = readFileSync(join(root, 'native/Cargo.toml'), 'utf8').match(/rev = "([0-9a-f]{40})"/)[1];
// The DSP chain and the algoglyph plate of each stage (scripts/plates.mjs): the committed
// snapshot, which must agree with the map; no network at build time.
const plates = current(root);
const chainHtml = renderChainHtml(plates.stages);
const chainJson = JSON.stringify(plates);
// The invented stations the in-page simulator plays: the same file the Python simulator reads.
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

// The radio.
const app = checked(inlineScripts(readFileSync(join(root, 'src/index.html'), 'utf8'), read)
  .replace('<!--APP_CSS-->', () => css)
  .replace('<!--REVISION-->', () => revision)
  .replace('<!--STATIONS-->', () => stations)
  .replace('<!--AGDSP_WASM-->', () => wasm)
  .replace('<!--ALGOGLYPH-->', () => algoglyph)
  .replace('<!--MCP-->', () => mcp.replace(/</g, '\\u003c'))
  .replace('<!--DSP_CHAIN-->', () => chainHtml)
  .replace('<!--ENTITIES-->', () => entities)
  .replace('<!--DSP_CHAIN_JSON-->', () => chainJson.replace(/</g, '\\u003c')), 'src/index.html');
writeFileSync(join(dist, 'app/index.html'), app);

// The landing, every fact of it derived (scripts/landing.mjs).
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const repo = pkg.repository.url;
const readme = readFileSync(join(root, 'README.md'), 'utf8');
const stable = registry(root).filter((f) => f.meta.status === 'stable');
const steps = readdirSync(join(root, 'test')).filter((n) => n.endsWith('.cjs')).flatMap((n) => parseSteps(root, `test/${n}`));
const pyTests = readdirSync(join(root, 'tests')).filter((n) => /^test_.*\.py$/.test(n))
  .reduce((a, n) => a + (readFileSync(join(root, 'tests', n), 'utf8').match(/^\s*def test_\w+/gm) || []).length, 0);
const m = existence(root);
const landing = renderLanding({ root, features: stable, matrix: m, steps, pyTests, revision, repo, entities: { r, href, link } });
const values = { ...landing.values, pages: pkg.homepage, mcp_add: readme.match(/^claude mcp add .*$/m)[0] };
let page = inlineScripts(readFileSync(join(root, 'src/landing.html'), 'utf8'), read)
  .replace('<!--APP_CSS-->', () => css)
  .replace('<!--STATIONS-->', () => stations);
for (const [k, v] of Object.entries(landing.blocks)) page = page.replace(k, () => v);
page = page.replace(/\{\{([a-z_]+)\}\}/g, (all, k) => (k in values ? esc(values[k]) : all));
// The sections and cards this page has: a hash that names none of them belongs to the radio.
const ids = [...new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]))];
page = checked(page.replace('<!--LANDING_IDS-->', () => JSON.stringify(ids)), 'src/landing.html');
writeFileSync(join(dist, 'index.html'), page);
writeFileSync(join(dist, 'existence.json'), `${JSON.stringify(landing.existence, null, 1)}\n`);
for (const f of landing.figures) copyFileSync(join(root, 'docs/figures', f), join(dist, 'figures', f));

// The API description travels with the page, so the public demo documents the live API too.
copyFileSync(join(root, 'server/openapi.json'), join(dist, 'openapi.json'));
copyFileSync(join(root, 'server/openapi.json'), join(dist, 'app/openapi.json'));
// Production says which commit it serves; the deploy check reads it.
writeFileSync(join(dist, 'revision.txt'), `${revision}\n`);
// A page per entity and a catalogue per kind, the static API, the sitemap, llms.txt and the search index.
const routed = writeSite({ root, dist, r, data, css, revision, repo, nm });
console.log(`dist/app/index.html ${(app.length / 1024).toFixed(0)} KiB (css ${(css.length / 1024).toFixed(0)} KiB, `
  + `dsp ${(wasm.length / 1024).toFixed(0)} KiB), dist/index.html ${(page.length / 1024).toFixed(0)} KiB `
  + `(${stable.length} features, ${landing.figures.length} figures), ${routed.length} routes in the sitemap `
  + `(${r.kinds.map((k) => `${k.count} ${k.plural}`).join(', ')})`);

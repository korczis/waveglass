// Build dist/index.html: compile Tailwind 4 + Flowbite, inline the CSS and every
// <script data-inline-src>, so the page is one self-contained file with no CDN.
//
//   node scripts/build.mjs        exit 0 built, 1 failed
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { current, renderChainHtml } from './plates.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');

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

mkdirSync(join(root, 'dist'), { recursive: true });
const cssOut = join(root, 'dist', '.app.css');
execFileSync(join(nm, '.bin/tailwindcss'), ['--input', join(root, 'styles/app.css'), '--output', cssOut, '--minify'],
  { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
const css = readFileSync(cssOut, 'utf8');
rmSync(cssOut);

const template = readFileSync(join(root, 'src/index.html'), 'utf8');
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
const stations = JSON.stringify(JSON.parse(readFileSync(join(root, 'sim/stations.json'), 'utf8')));
// The commit this page is built from: CI passes it, a local build asks git, else 'dev'.
let revision = process.env.WAVEGLASS_REVISION || '';
if (!revision) {
  try { revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); }
  catch { revision = 'dev'; }
}
const html = inlineScripts(template, read)
  .replace('<!--APP_CSS-->', () => css)
  .replace('<!--REVISION-->', () => revision)
  .replace('<!--STATIONS-->', () => stations.replace(/</g, '\\u003c'))
  .replace('<!--AGDSP_WASM-->', () => wasm)
  .replace('<!--ALGOGLYPH-->', () => algoglyph)
  .replace('<!--MCP-->', () => mcp.replace(/</g, '\\u003c'))
  .replace('<!--DSP_CHAIN-->', () => chainHtml)
  .replace('<!--DSP_CHAIN_JSON-->', () => chainJson.replace(/</g, '\\u003c'));
if (['<!--STATIONS-->', '<!--APP_CSS-->', '<!--REVISION-->', '<!--AGDSP_WASM-->', '<!--ALGOGLYPH-->', '<!--MCP-->',
  '<!--DSP_CHAIN-->', '<!--DSP_CHAIN_JSON-->'].some((m) => html.includes(m))) throw new Error('a placeholder was left');
if (/data-inline-src=/.test(html)) throw new Error('an inline script was left unresolved');
if (/cdn\.|unpkg|jsdelivr/i.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) {
  throw new Error('the page refers to a CDN');
}
writeFileSync(join(root, 'dist/index.html'), html);
// The API description travels with the page, so the public demo documents the live API too.
copyFileSync(join(root, 'server/openapi.json'), join(root, 'dist/openapi.json'));
// Production says which commit it serves; the deploy check reads it.
writeFileSync(join(root, 'dist/revision.txt'), revision + '\n');
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KiB (css ${(css.length / 1024).toFixed(0)} KiB, dsp ${(wasm.length / 1024).toFixed(0)} KiB)`);

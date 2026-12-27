// The Open Graph card of every page, og/<name>.png (1200x630): drawn here as SVG from the page's
// route, title, kind and description (scripts/routes.mjs, scripts/shell.mjs ogName) and rendered
// to PNG by rsvg-convert (librsvg: `brew install librsvg`, `apt-get install librsvg2-bin`; CI
// installs it). Nothing on a card is typed per page. Where rsvg-convert is missing (a radio host
// that builds the page for itself), the cards stay SVG and the heads name them so: the build says
// which, and Pages, built in CI, always gets PNG (test/entities.test.mjs refuses anything else).
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { esc } from './routes.mjs';
import { ogName } from './shell.mjs';

export const WIDTH = 1200;
export const HEIGHT = 630;
const DRAWN = fileURLToPath(new URL('../node_modules/.cache/og', import.meta.url)); // cards drawn before, by content
const FONT = "'DejaVu Sans', Helvetica, Arial, sans-serif";

/** Words wrapped into at most `lines` lines of about `chars` characters; a cut ends in …. */
export function wrap(text, chars, lines) {
  const out = [];
  let line = '';
  for (const word of String(text).replace(/\s+/g, ' ').trim().split(' ')) {
    const w = word.length > chars ? `${word.slice(0, chars - 1)}…` : word;
    const next = line ? `${line} ${w}` : w;
    if (next.length <= chars) { line = next; continue; }
    out.push(line);
    line = w;
    if (out.length === lines) {
      out[lines - 1] = `${out[lines - 1].replace(/[\s,.;:]+$/, '')}…`;
      return out;
    }
  }
  out.push(line);
  return out;
}

const tspans = (lines, x, y, step) => lines.map((l, i) => `<tspan x="${x}" y="${y + i * step}">${esc(l)}</tspan>`).join('');

/** The SVG of a card: { path, title, kind, description }. It names no commit: a card is
 * drawn again when what it says changed, not after every commit. */
export function card(p, site) {
  const title = wrap(p.title, 30, 2);
  const desc = wrap(p.description, 58, 3);
  const pill = p.kind;
  const pillWidth = 40 + pill.length * 13;
  const text = (attrs, inner) => `<text font-family="${FONT}"${Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}>${inner}</text>`;
  const size = `width="${WIDTH}" height="${HEIGHT}"`;
  // a still band: the same simulated spectrum shape on every card, faint behind the text
  const band = Array.from({ length: 121 }, (_, i) => {
    const x = i * 10;
    const peaks = [[260, 90], [470, 150], [610, 60], [830, 120], [1010, 80]]
      .reduce((a, [c, h]) => a + h * Math.exp(-(((x - c) / 18) ** 2)), 0);
    return `${x},${(560 - 14 * Math.sin(i * 1.7) * Math.cos(i * 0.31) - peaks).toFixed(1)}`;
  }).join(' ');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${WIDTH} ${HEIGHT}">`,
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1a3a"/><stop offset="1" stop-color="#030712"/></linearGradient></defs>',
    `<rect ${size} fill="url(#bg)"/>`,
    `<polyline points="${band}" fill="none" stroke="#2563eb" stroke-opacity="0.45" stroke-width="3"/>`,
    `<rect x="0" y="${HEIGHT - 10}" width="${WIDTH}" height="10" fill="#1d4ed8"/>`,
    '<g transform="translate(72 64) scale(2.6)" fill="none" stroke="#60a5fa" stroke-width="2"><path d="M2 12h3l2-6 3 12 3-9 2 3h7"/></g>',
    text({ x: 150, y: 108, 'font-size': 38, 'font-weight': 700, fill: '#ffffff' }, 'waveglass'),
    `<rect x="372" y="74" width="${pillWidth}" height="44" rx="22" fill="#1e3a8a"/>`,
    text({ x: 372 + pillWidth / 2, y: 104, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 600, fill: '#bfdbfe' }, esc(pill)),
    text({ 'font-size': 64, 'font-weight': 800, fill: '#ffffff' }, tspans(title, 72, 230, 76)),
    text({ 'font-size': 28, fill: '#cbd5e1' }, tspans(desc, 72, 230 + title.length * 76 + 16, 40)),
    text({ x: 72, y: 600, 'font-size': 24, 'font-weight': 600, fill: '#93c5fd' }, esc(`${site.replace(/^https:\/\//, '')}${p.path}`)),
    '</svg>',
  ].join('\n');
}

/** The width and height of a PNG, or null when the bytes are no PNG. */
export function pngSize(bytes) {
  if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Whether the bytes are one whole PNG: every chunk as long as it says and with its CRC, IEND the last. */
export function wholePng(bytes) {
  if (!pngSize(bytes)) return false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const end = at + 12 + bytes.readUInt32BE(at);
    if (end > bytes.length || crc32(bytes.subarray(at + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) return false;
    if (bytes.toString('latin1', at + 4, at + 8) === 'IEND') return end === bytes.length;
    at = end;
  }
  return false;
}

/** 'png' when `bin` renders, else 'svg': the format every card of this build has. */
export function format(bin = 'rsvg-convert') {
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? 'png' : 'svg';
}

/** How many cards are drawn at a time: half of the processors, one at least and four at most. */
export const atOnce = (cores = availableParallelism()) => Math.min(4, Math.max(1, Math.floor(cores / 2)));

let draws = 0; // each draw writes a file of its own name

/** Whether the process that names a half-drawn card still runs. */
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/** Renders one card into `file`; a refusal names its page. */
function draw(bin, svg, file, path) {
  return new Promise((done, refuse) => {
    const child = spawn(bin, ['-w', String(WIDTH), '-h', String(HEIGHT), '-f', 'png', '-o', file], { stdio: ['pipe', 'ignore', 'pipe'] });
    let says = '';
    const no = (why) => refuse(new Error(`og: ${bin} refused the card of '${path}': ${why}`));
    child.stderr.on('data', (b) => { says += b; });
    child.stdin.on('error', () => {}); // a renderer that ends unread says why by its exit code
    child.on('error', no);
    child.on('close', (code, signal) => (code === 0 ? done() : no(says || signal || `exit ${code}`)));
    child.stdin.end(svg);
  });
}

/** Writes og/<name>.<ext> for every page into `dir`, `parallel` at a time; gives the names. A refused
 * card is an error, and one drawn before is copied from `drawn`: a build draws only the cards that
 * changed. One that is no whole PNG is drawn again. A card enters `drawn` by a rename once it is whole, so a build that was stopped leaves no
 * half card there to be copied by the next. With `only`, cards these pages do not use leave `drawn`. */
export async function writeCards(pages, { dir, site, ext, bin = 'rsvg-convert', drawn = DRAWN, parallel = atOnce(), only = false }) {
  mkdirSync(dir, { recursive: true });
  mkdirSync(drawn, { recursive: true });
  for (const f of readdirSync(drawn)) {
    const [, pid] = /\.(\d+)\.\d+\.part$/.exec(f) || [];
    if (pid && !alive(Number(pid))) rmSync(join(drawn, f), { force: true });
  }
  const used = new Map(); // each card's file in `drawn`, and when it is there, whole
  const whole = async (kept, svg, path) => {
    const good = (file) => existsSync(file) && wholePng(readFileSync(file));
    if (good(kept)) return;
    const part = `${kept}.${process.pid}.${draws += 1}.part`;
    try {
      await draw(bin, svg, part, path);
      if (!good(part)) throw new Error(`og: ${bin} left no whole PNG for the card of '${path}'`);
      renameSync(part, kept);
    } finally { rmSync(part, { force: true }); }
  };
  const one = async (p) => {
    const name = ogName(p.path);
    const svg = card(p, site);
    if (ext === 'svg') { writeFileSync(join(dir, `${name}.svg`), svg); return; }
    const kept = join(drawn, `${createHash('sha256').update(svg).digest('hex')}.png`);
    if (!used.has(kept)) used.set(kept, whole(kept, svg, p.path)); // a page with the same card waits for it
    await used.get(kept);
    copyFileSync(kept, join(dir, `${name}.png`));
  };
  const left = [...pages];
  const refused = [];
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (left.length && !refused.length) await one(left.shift()).catch((e) => refused.push(e));
  }));
  if (refused.length) throw refused[0];
  if (only) for (const f of readdirSync(drawn)) if (f.endsWith('.png') && !used.has(join(drawn, f))) rmSync(join(drawn, f));
  return pages.map((p) => ogName(p.path));
}

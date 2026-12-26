// The words of the sources: every quotation of the knowledge base (server/knowledge.json) looked for in
// the document it is cited from. Fetches the documents, so it runs weekly (.github/workflows/quotes.yml)
// and by hand after a record is added, never in a pull request.
//
//   node scripts/quotes.mjs [<source> ...]     exit 0 every quotation read stands there, 1 one does not
//
// A document that does not answer is named and judges nothing. Needs curl, and pdftotext (poppler) for PDF.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEAST = 150; // letters of a document: a page with fewer is a notice, not a source

/** Letters and digits alone: a PDF breaks lines, hyphens and spaces where it likes. */
export const letters = (s) => s.normalize('NFKD').replace(/&\w+;|&#\d+;/g, ' ').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export const words = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ');
/** A quotation stands in a text when each of its parts does; `…` leaves words out. */
export const stands = (quote, text) => quote.split(/\s*(?:…|\.\.\.)\s*/).every((p) => text.includes(letters(p)));

/** Where the text of a citation is served: a few publishers keep it beside the page people open. */
export function address(id, source, at) {
  const cfr = /^cfr47-(\d+)-(\d+)$/.exec(id);
  if (cfr) return `https://www.ecfr.gov/api/versioner/v1/full/${/\d{4}-\d\d-\d\d/.exec(source.edition)[0]}/title-47.xml?part=${cfr[1]}&section=${cfr[1]}.${cfr[2]}`;
  return at.startsWith('/') ? new URL(at.split(/[ ,;]/)[0], source.url).href : source.url;
}

/** Every citation once: { source, at, quote, record }. What stands only in a picture is for a person to read. */
export function citations(knowledge) {
  const out = new Map();
  const walk = (o, record) => {
    if (!o || typeof o !== 'object') return;
    if (o.source && o.quote && !out.has(o.source + o.quote)) out.set(o.source + o.quote, { source: o.source, at: o.at, quote: o.quote, record, drawn: /from the figure/.test(o.at) });
    for (const v of Object.values(o)) walk(v, record);
  };
  for (const r of knowledge.records) walk(r, r.id);
  return [...out.values()];
}

/** `read(address)` answers the letters of a document, or throws. */
export function judge(knowledge, read, only = []) {
  const found = { stand: 0, drawn: [], unread: [], missing: [] };
  const texts = new Map();
  for (const c of citations(knowledge)) {
    if (only.length && !only.includes(c.source)) continue;
    if (c.drawn) { found.drawn.push(c); continue; }
    const url = address(c.source, knowledge.sources[c.source], c.at);
    if (!texts.has(url)) { try { texts.set(url, read(url)); } catch { texts.set(url, ''); } }
    const text = texts.get(url);
    if (text.length < LEAST) found.unread.push(c); else if (stands(c.quote, text)) found.stand += 1; else found.missing.push(c);
  }
  return found;
}

export function fetched(url, run = execFileSync) {
  const dir = mkdtempSync(join(tmpdir(), 'quotes-'));
  const file = join(dir, 'source');
  try {
    run('curl', ['-sSL', '--compressed', '--fail', '--retry', '2', '--max-time', '120', '-o', file, url], { stdio: 'pipe' });
    if (readFileSync(file).subarray(0, 4).toString() !== '%PDF') return letters(words(readFileSync(file, 'utf8')));
    // a table reads in columns one way and in rows the other
    return ['-raw', '-layout'].map((how) => letters(String(run('pdftotext', ['-q', how, file, '-'], { maxBuffer: 1 << 29 })))).join(' ');
  } finally { rmSync(dir, { recursive: true }); }
}

export function report(found) {
  const say = (c) => `${c.source} (${c.record}, ${c.at}): ${c.quote}`;
  return [...found.missing.map((c) => `not in its source: ${say(c)}`), ...found.drawn.map((c) => `in a picture, read by a person: ${say(c)}`),
    ...[...new Set(found.unread.map((c) => c.source))].map((s) => `did not answer: ${s}`),
    `quotes: ${found.stand} stand in their source, ${found.missing.length} do not, ${found.unread.length} not read, ${found.drawn.length} in a picture`];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = judge(JSON.parse(readFileSync(join(ROOT, 'server/knowledge.json'), 'utf8')), fetched, process.argv.slice(2));
  console.log(report(found).join('\n'));
  process.exitCode = found.missing.length ? 1 : 0;
}

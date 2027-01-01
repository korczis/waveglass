// The site in another language (ADR 0004). Everything is written once, in English, where it is
// derived; Zola renders each page for each language, and translatePage() puts a page's own words in
// place of the English ones: every sentence a reader sees or a screen reader says, in the text, in
// the attributes and in the data the page's scripts draw. i18n/<lang>.json is the one catalogue:
//
//   messages  { "<English>": "<translation>" | { one, few, many, other } }   the form {1} asks for
//   same      ["<English>"]   what reads the same in both languages (a name, a term)
//
// A message is a whole sentence or label. A number in it is {1}, {2}, so a derived figure may change;
// `code` stands as it is; an element inside it is <1>…</1>, or <1/> when it holds no words. {*} in a
// key stands for any other message, translated on its own ("Filter {*}"). What says translate="no"
// (a name, a quoted source) is left alone. The build refuses a message without a translation and an
// entry nothing uses, so a page is never half in English.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/i18n.js';

const { fill } = globalThis.WaveglassI18n;
export const LANGS = [{ id: 'en', name: 'English', locale: 'en_US' }, { id: 'cs', name: 'Česky', locale: 'cs_CZ' }];
/** Where a language's pages stand: English at the root, another under its own code. */
export const prefix = (lang) => (lang === 'en' ? '' : `${lang}/`);

const NUMBER = /(?<![\w.,{])\d+(?:[.,]\d+)*(?![\w}])/g;
const UNITS = /\b(?:[kMG]?Hz|dBFS|dB|[kM]S\/s|[kM]bit\/s|ms|µs|MIT)\b/g;
/** Has it a word to translate? Numbers, units, abbreviations (at most five capitals), code and names
    of files have none; a longer word in capitals (a badge), or two such as EVERY MODE,
    is words. */
const HASH = /^[0-9a-f]{7,40}$/;
const wordy = (s) => /[a-z]{2,}|\b[A-Z][a-z]\b|\b[A-Z]{6,}\b|\b[A-Z]{5,} [A-Z]{4,}\b/.test(s.replace(/`[^`]*`|<\/?\d+\/?>|https?:\S+/g, ' ').replace(UNITS, ' ')
  .split(/\s+/).filter((w) => !HASH.test(w) && !/^[\w.]*[/#][\w./-]+$/.test(w)).join(' '));

/** The message and its numbers: "10 stations" is "{1} stations" with ["10"]. */
export function numbered(text) {
  const values = [];
  const parts = text.split(/(`[^`]*`|<\/?\d+\/?>)/);
  const key = parts.map((p, i) => (i % 2 ? p : p.replace(NUMBER, (n) => `{${values.push(n)}}`))).join('');
  return { key, values };
}

/** A translator into `lang`: t(text), and what it was asked for that it has not, and never used. */
export function translator(root, lang, catalogue = null, exact = {}) {
  if (lang === 'en') return { lang, t: (x) => x, missing: new Set(), unused: () => [], entries: () => [], messages: () => null };
  const file = `i18n/${lang}.json`;
  const c = catalogue || (existsSync(join(root, file)) ? JSON.parse(readFileSync(join(root, file), 'utf8')) : { messages: {}, same: [] });
  const same = new Set(c.same);
  const used = new Set();
  const missing = new Set();
  const patterns = Object.keys(c.messages).filter((k) => k.includes('{*}')).map((k) => ({ k,
    re: new RegExp(`^${k.split(/(\{\*\}|\{\d+\})/).map((p) => (p === '{*}' ? '(.+?)' : /^\{\d+\}$/.test(p) ? '(\\d+(?:[.,]\\d+)*)'
      : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`),
    slots: [...k.matchAll(/\{\*\}|\{\d+\}/g)].map((m) => m[0]) }));
  function t(text) {
    const s = String(text).replace(/\s+/g, ' ').trim();
    if (Object.hasOwn(exact, s)) return exact[s]; // what its own record says in both languages
    const { key, values } = numbered(s);
    if (same.has(key)) { used.add(key); return s; }
    if (c.messages[key] !== undefined) { used.add(key); return fill(c.messages[key], values, lang); }
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (!m) continue;
      used.add(p.k);
      const slots = m.slice(1);
      const others = slots.filter((_, i) => p.slots[i] === '{*}').map(t);
      return fill(c.messages[p.k], slots.filter((_, i) => p.slots[i] !== '{*}'), lang).replace(/\{\*\}/g, () => others.shift());
    }
    if (wordy(s)) missing.add(key);
    return s;
  }
  return { lang, t, missing,
    // each message with each form of its translation
    entries: () => Object.entries(c.messages).flatMap(([k, v]) => (typeof v === 'string' ? [v] : Object.values(v)).map((x) => [k, x])),
    unused: () => [...Object.keys(c.messages), ...same].filter((k) => !used.has(k)),
    // the messages the scripts of a page say, for its <script id="messages">
    messages: (keys) => Object.fromEntries(keys.map((k) => {
      if (c.messages[k] === undefined && !same.has(k)) missing.add(k);
      used.add(k);
      return [k, c.messages[k] || k];
    })) };
}

/** Every message the scripts of `files` say: each say('…'), what the board's keys are about, and the names of a device's buttons. */
export const said = (root, files) => [...new Set(files.flatMap((f) => [...readFileSync(join(root, f), 'utf8')
  .matchAll(/\b(?:say\(|about: |key: '\w+', label: )'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1].replace(/\\'/g, '\''))))];

/** What a Rust source refuses with: its owned and formatted sentences before its own tests, a value as {1}. A word
 *  about an option or a variable is for whoever starts the program, and stands in no page; nor does a line of
 *  the log (println!, and say! and complain! of native/server/log.rs). */
const refused = (source) => [...source.split('#[cfg(test)]')[0].matchAll(/(?<!(?:println|say|complain)!\()(format!\(|write!\(f, |(?:Refused::new|refused|error)\(\d+, |"error": |(?:answer|no)\("(?:error|unsupported)", &?|ok_or\(|Wrong::at\((?:"[^"]*"|\w+), |map_err\(\|_\| )?"((?:[^"\\\n]|\\.)*)"(\.into\(\)|\.to_owned\(\))?/g)]
  .filter((m) => (m[1] || m[3]) && !/^(?:(?:Bearer|GET,|waveglass) |WAVEGLASS_|--)/.test(m[2]) && /[a-z]{2} |[a-z] [a-z]{2}/.test(m[2])).map((m) => { let n = 0; return m[2].replace(/\\"/g, '"').replace(/\{[^}]*\}/g, () => `{${n += 1}}`); });

/** What `files` answer in English for the radio to show: their errors, notes and names, a value as {1}. */
export const raised = (root, files) => [...new Set(files.flatMap((f) => (f.endsWith('.rs') ? refused(readFileSync(join(root, f), 'utf8')) : [...readFileSync(join(root, f), 'utf8')
  .matchAll(/(?:(?:new Error|onState)\(|(?:note|label|station)["']?: |"error": )f?(?:'([^'\n]+)'|"([^"\n]+)"|`((?:[^`$]|\$\{[^}]*\})+)`)( \+)?/g)].map((m) => {
    let n = 0;
    return (m[1] || m[2] || m[3]).replace(/\$?\{[^}]*\}/g, () => `{${n += 1}}`) + (m[4] ? `{${n + 1}}` : '');
  }))))].filter((s) => / /.test(s));

// ---- a page's HTML, as a tree of what it holds
const VOID = /^(?:area|br|col|hr|img|input|link|meta|source|wbr)$/;
const TOKEN = /<!--[\s\S]*?-->|<(script|style)\b(?:"[^"]*"|[^">])*>[\s\S]*?<\/\1>|<\/?[a-zA-Z](?:"[^"]*"|[^">])*>|[^<]+|</g;
const INLINE = /^(?:a|b|strong|em|i|code|span|output|kbd|sub|sup|small|svg|math|cite|br|abbr)$/;
const ATTRS = / (aria-label|aria-roledescription|title|alt|placeholder|data-label)="([^"]*)"/g;
// the texts of the data a page's scripts draw (a figure's, a chart's, the matrix's)
const TEXT_KEYS = new Set(['label', 'title', 'about', 'name', 'yName', 'categories', 'short', 'reason', 'labels']);

const unesc = (s) => s.replace(/&#39;|&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function parse(html) {
  const top = { tag: '', open: '', close: '', kids: [] };
  const stack = [top];
  for (const [tok, raw] of html.matchAll(TOKEN)) {
    const here = stack[stack.length - 1];
    if (raw || tok.startsWith('<!') || (tok.startsWith('<') && tok.length === 1)) here.kids.push({ raw: tok, tag: raw });
    else if (tok.startsWith('</')) {
      const tag = tok.slice(2, -1).trim().toLowerCase();
      if (here.tag !== tag) throw new Error(`i18n: ${tok} closes <${here.tag}>`);
      here.close = tok;
      stack.pop();
    } else if (tok.startsWith('<')) {
      const tag = /^<([\w-]+)/.exec(tok)[1].toLowerCase();
      const node = { tag, open: tok, close: '', kids: [] };
      here.kids.push(node);
      if (!VOID.test(tag) && !tok.endsWith('/>')) stack.push(node);
    } else here.kids.push({ text: tok });
  }
  return top;
}
const out = (n) => (n.text !== undefined ? n.text : n.raw !== undefined ? n.raw : n.open + n.kids.map(out).join('') + n.close);
const textOf = (n) => (n.text !== undefined ? unesc(n.text) : n.raw !== undefined ? '' : n.kids.map(textOf).join(''));
const kept = (n) => / translate="no"/.test(n.open || '');
const inline = (n) => n.text !== undefined || (n.raw === undefined && INLINE.test(n.tag) && (/^(?:svg|math)$/.test(n.tag) || n.kids.every(inline)));

/** A run of text and inline elements as one message, and the way back. */
function message(run) {
  const held = [];
  const codes = new Map();
  const say = (n) => {
    if (n.text !== undefined) return unesc(n.text);
    const text = textOf(n);
    if (n.tag === 'code' && !kept(n) && !/`/.test(text) && !HASH.test(text)) {
      codes.set(text, out(n));
      return `\`${text}\``;
    }
    const i = held.push(n);
    const inner = kept(n) || /^(?:code|svg|br|math)$/.test(n.tag) || HASH.test(text) || (n.tag !== 'a' && !wordy(text)) ? '' : n.kids.map(say).join('');
    return inner.trim() ? `<${i}>${inner}</${i}>` : `<${i}/>`;
  };
  const text = run.map(say).join('').replace(/\s+/g, ' ');
  const back = (s) => {
    const build = (part) => part.split(/(`[^`]*`|<(\d+)>[\s\S]*?<\/\2>|<\d+\/>)/).filter((p, i) => i % 3 !== 2).map((p, i) => {
      if (i % 2 === 0) return esc(p || '');
      if (p.startsWith('`')) {
        return codes.get(p.slice(1, -1)) || esc(p); // marks the text itself writes stay
      }
      const n = held[Number(/\d+/.exec(p)[0]) - 1];
      if (!n) throw new Error(`i18n: a translation names ${p}, which its message does not hold: ${text}`);
      return p.endsWith('/>') ? out(n) : n.open + build(p.replace(/^<\d+>|<\/\d+>$/g, '')) + n.close;
    }).join('');
    return build(s);
  };
  return { text, back };
}

function json(value, t, key = '') {
  if (typeof value === 'string') return TEXT_KEYS.has(key) ? t(value) : value;
  if (Array.isArray(value)) return value.map((v) => json(v, t, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, json(v, t, key === 'labels' ? 'labels' : k)]));
  return value;
}

/** What stands between <main…> tags or in a whole body, in the translator's language. */
export function translateHtml(html, t) {
  const attrs = (n) => { n.open = n.open.replace(ATTRS, (_, name, v) => ` ${name}="${esc(t(unesc(v)))}"`); };
  const inlineAttrs = (n) => { if (n.open) { if (!kept(n)) attrs(n); if (n.kids) n.kids.forEach(inlineAttrs); } };
  const blank = (n) => n.tag === 'svg' || / aria-hidden="true"/.test(n.open || '') || (n.text !== undefined && !n.text.trim());
  function run(nodes) {
    let a = 0;
    let b = nodes.length;
    while (a < b && blank(nodes[a])) a += 1;
    while (b > a && blank(nodes[b - 1])) b -= 1;
    const mid = nodes.slice(a, b);
    if (!mid.length) return nodes;
    mid.forEach(inlineAttrs);
    const { text, back } = message(mid);
    const [, lead, , tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    return [...nodes.slice(0, a), { raw: lead + back(t(text)) + tail }, ...nodes.slice(b)];
  }
  function walk(n) {
    if (kept(n)) return;
    if (n.open) attrs(n);
    if (/^(?:code|pre|svg|math)$/.test(n.tag)) return;
    const kids = [];
    let group = [];
    const flush = () => {
      if (group.some((k) => k.text !== undefined && k.text.trim())) kids.push(...run(group));
      else { group.filter((k) => k.kids).forEach(walk); kids.push(...group); }
      group = [];
    };
    for (const k of n.kids) {
      if (inline(k)) { group.push(k); continue; }
      flush();
      if (k.tag === 'script' && /^<script[^>]* type="application\/json"/.test(k.raw) && !/ translate="no"/.test(k.raw.slice(0, k.raw.indexOf('>')))) {
        k.raw = k.raw.replace(/>([\s\S]*)<\/script>$/, (_, body) => `>${JSON.stringify(json(JSON.parse(body), t)).replace(/</g, '\\u003c')}</script>`);
      } else if (k.kids) walk(k);
      kids.push(k);
    }
    flush();
    n.kids = kids;
    // a cell sorts by the words it shows
    const sort = / data-sort-value="([^"]*)"/.exec(n.open);
    if (sort && wordy(unesc(sort[1]))) {
      const shown = textOf(parse(n.kids.map(out).join(''))).replace(/\s+/g, ' ').trim();
      n.open = n.open.replace(sort[0], ` data-sort-value="${esc(shown)}"`);
    }
  }
  const tree = parse(html);
  walk(tree);
  return out(tree);
}

/** A rendered page: its body in the translator's language (its head is written in it already). */
export function translatePage(html, t) {
  const at = html.indexOf('<body');
  const end = html.lastIndexOf('</body>');
  return html.slice(0, at) + translateHtml(html.slice(at, end) + '</body>', t) + html.slice(end + 7);
}

/** A drawing with its words in the translator's language: its shapes and places stay. */
export const translateSvg = (svg, t) => svg.replace(/(<text\b[^>]*>)([^<]+)(?=<\/text>)/g, (_, open, words) => open + esc(t(unesc(words))));

/** The marks of a message its translation must keep: code, elements, numbers. */
const marks = (s) => [...new Set(s.match(/`[^`]*`|<\d+\/?>|\{(?:\d+|\*)\}/g) || [])].sort().join(' ');

/** An error naming every message a language misses, every entry nothing uses, and every translation
 * that lost or invented a mark of its message. */
export function complete(tr) {
  const lines = [...[...tr.missing].map((m) => `no translation: ${m}`), ...tr.unused().map((m) => `nothing says: ${m}`),
    ...tr.entries().filter(([k, v]) => marks(k) !== marks(v)).map(([k, v]) => `keeps other marks (${marks(v)}, not ${marks(k)}): ${k}`)];
  if (lines.length) throw new Error(`i18n/${tr.lang}.json: ${lines.length} finding(s)\n  ${lines.join('\n  ')}`);
}

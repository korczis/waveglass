// The Markdown gate (rule fleet.public-surfaces-stay-modern): the published Markdown (README.md
// docs/**/*.md and the decisions of .ai/repo/adrs/, which the site links; GitHub renders them, the
// rest of .ai/ is the agents' and not judged here) has no
// relative link to a file that is not in the repository, no #anchor that no heading or id of its
// target defines, and no heading that skips a level. Judged against scripts/markdown-baseline.json,
// which only shrinks (scripts/surface-baseline.mjs). What readers are told to open or run is there:
// a source file the README, a guide, a feature, a rule or a service's unit names exists, and so does a
// command of `waveglass` (native/server/main.rs). The decisions and consensus records tell history and may name
// what is gone. A figure stale against its data is the
// other half of the gate: node scripts/figures.mjs --check.
//
//   node scripts/markdown.mjs [--root <dir>] [--baseline <file>]
//     the working tree, tracked and untracked files; CI and both hooks run this same command
//
// Links are read outside fenced code, code spans and HTML comments: [text](dest), ![alt](dest),
// [id]: dest, and <a href>, <img src>. A dest with a scheme (https:, mailto:) is a link off the
// repository, which test/landing.cjs and scripts/links.mjs judge. Anchors follow GitHub's: the
// heading's text, lower case, without punctuation, spaces as hyphens, -1, -2 for repeats.
// Exit: 0 pass, 1 refused.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atBase, judge, readBaseline, report } from './surface-baseline.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = 'scripts/markdown-baseline.json';
export const CHECKS = ['markdown.link', 'markdown.anchor', 'markdown.heading', 'markdown.named'];
export const published = (f) => f === 'README.md' || /^(docs\/.+|\.ai\/repo\/adrs\/\d{4}-.+)\.md$/.test(f);

/** What tells a reader what to open or run now, history apart. */
export const instructs = (f) => /^(?:README\.md|docs\/(?:guides|stages|modes|protocols)\/.+\.(?:md|json)|\.ai\/repo\/(?:features|rules\/project)\/.+\.md|deploy\/.+|package\.json|\.github\/workflows\/.+)$/.test(f);
const BUILT = /^(?:server\/native|src\/wasm|test\/\.out)\//; // build outputs, never committed

/** The source files a text names: [{ line, path }]. */
export function named(text) {
  const path = /(?<![\w./-])(?:(?:server|scripts|native|src|tests?|bench|bands|protocols|drivers|deploy|proofs|sim|site)\/[\w./-]*\w\.(?:py|mjs|cjs|js|rs|rhai|json|sh|md|lean|service|html))\b/g;
  return text.split('\n').flatMap((l, i) => [...l.matchAll(path)].map((m) => ({ line: i + 1, path: m[0] }))).filter((n) => !BUILT.test(n.path));
}

/** The commands of the program: the variants of `enum What` and the questions of native/survey. */
export function commands(main, survey) {
  const body = /enum What \{([\s\S]*?)\n\}/.exec(main)[1];
  const kebab = (s) => s.replace(/(?!^)[A-Z]/g, (c) => `-${c}`).toLowerCase();
  return new Set(['help', ...[...body.matchAll(/^ {4}([A-Z]\w+)/gm)].map((m) => kebab(m[1])), ...[...survey.matchAll(/\bname: "(\w+)"/g)].map((m) => m[1])]);
}

/** The commands of `waveglass` a text shows (in Markdown its code alone: a sentence may begin with the name): [{ line, command }]. */
export const ran = (text, markdown) => (markdown ? code(text) : text).split('\n').flatMap((l, i) => [...l.matchAll(/(?:(?:^|[`&(=;]|\|\|)\s*(?:\w+=\S+ )*|[\w./-]*\/)waveglass ([a-z][\w-]*)/g)]
  .map((m) => ({ line: i + 1, command: m[1] })));

/** The text with code (fences, spans) and HTML comments blanked, line breaks kept. */
export function prose(text) {
  const keep = (s) => s.replace(/[^\n]/g, ' ');
  const lines = text.replace(/<!--[\s\S]*?-->/g, keep).split('\n');
  let fence = null;
  return lines.map((line) => {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      return '';
    }
    if (f) { fence = f[1]; return ''; }
    return line.replace(/(`+)[^`]*?\1/g, keep);
  }).join('\n');
}

/** What `prose` blanks: the code of a text, each piece on its own line. */
function code(text) {
  const kept = prose(text).split('\n');
  return text.split('\n').map((l, i) => (kept[i] === '' ? l : [...l.matchAll(/`[^`]+`/g)].map((m) => m[0]).join(' '))).join('\n');
}

/** GitHub's anchor of a heading's text. */
export function slug(heading) {
  const text = heading
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`/g, '')
    .replace(/(^|[^\p{L}\p{N}])[*_]+|[*_]+(?=[^\p{L}\p{N}]|$)/gu, '$1');
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\p{Pc} -]/gu, '').replace(/ /g, '-');
}

/** Every ATX heading outside code: [{ line, level, text }]. */
export function headings(text) {
  const out = [];
  prose(text).split('\n').forEach((line, i) => {
    const h = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (h) out.push({ line: i + 1, level: h[1].length, text: (h[2] || '').trim() });
  });
  return out;
}

/** The anchors a Markdown file defines: its headings' slugs (repeats numbered) and HTML ids. */
export function anchors(text) {
  const out = new Set();
  const seen = new Map();
  for (const h of headings(text)) {
    const s = slug(h.text);
    const n = seen.get(s) || 0;
    seen.set(s, n + 1);
    out.add(n ? `${s}-${n}` : s);
  }
  for (const m of text.matchAll(/<[a-z][^>]*?\s(?:id|name)=["']([^"']+)["']/gi)) out.add(m[1]);
  return out;
}

/** Every link of a Markdown text: [{ line, dest }]. */
export function links(text) {
  const out = [];
  const label = String.raw`(?:[^\[\]\\]|\\.|\[(?:[^\[\]\\]|\\.)*\])*`;
  const inline = new RegExp(String.raw`!?\[${label}\]\(\s*(<[^>\n]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)`
    + String.raw`(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)`, 'g');
  const lines = prose(text).split('\n');
  lines.forEach((line, i) => {
    const add = (dest) => out.push({ line: i + 1, dest: dest.replace(/^<|>$/g, '') });
    for (const m of line.matchAll(inline)) add(m[1]);
    const ref = /^ {0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/.exec(line);
    if (ref) add(ref[1]);
    for (const m of line.matchAll(/<(?:a|img|source)\b[^>]*?\s(?:href|src)=["']([^"']+)["']/gi)) add(m[1]);
  });
  return out.filter((l) => l.dest !== '');
}

/**
 * The findings over a set of files: read(path) gives a file's text, paths lists every file of the
 * repository (published or not: a link may point anywhere in it).
 */
export function findings(paths, read) {
  const files = new Set(paths);
  const dirs = new Set(paths.flatMap((p) => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))));
  const cache = new Map();
  const anchorsOf = (f) => {
    if (!cache.has(f)) cache.set(f, anchors(read(f)));
    return cache.get(f);
  };
  const out = [];
  const add = (check, file, line, finding) => out.push({ check, finding: `${file}: ${finding}`,
    where: `${file}:${line}` });
  const known = files.has('native/server/main.rs') && commands(read('native/server/main.rs'), read('native/survey/lib.rs'));
  for (const file of paths.filter(instructs).sort()) {
    const text = read(file);
    for (const n of named(text)) if (!files.has(n.path)) add('markdown.named', file, n.line, `names ${n.path}, which is no file of the repository`);
    for (const n of known ? ran(text, file.endsWith('.md')) : []) if (!known.has(n.command)) add('markdown.named', file, n.line, `runs waveglass ${n.command}, which is no command of it`);
  }
  for (const file of paths.filter(published).sort()) {
    const text = read(file);
    let prev = 0;
    for (const h of headings(text)) {
      const said = `"${'#'.repeat(h.level)} ${h.text}" follows a level-${prev} heading`;
      if (prev && h.level > prev + 1) add('markdown.heading', file, h.line, said);
      prev = h.level;
    }
    for (const { line, dest } of links(text)) {
      if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(dest)) continue;
      const [pathPart, frag] = dest.split('#');
      let target = file;
      if (pathPart.split('?')[0] !== '') {
        const p = decodeURI(pathPart.split('?')[0]);
        const joined = p.startsWith('/') ? posix.normalize(p.slice(1)) : posix.join(posix.dirname(file), p);
        target = joined.replace(/\/$/, '');
        if (target.startsWith('..') || !(files.has(target) || dirs.has(target) || target === '.')) {
          add('markdown.link', file, line, `(${dest}) leads to no file of the repository`);
          continue;
        }
      }
      if (frag === undefined || frag === '' || !/\.md$/i.test(target) || !files.has(target)) continue;
      const want = decodeURIComponent(frag).toLowerCase();
      if (![...anchorsOf(target)].some((a) => a.toLowerCase() === want)) {
        add('markdown.anchor', file, line, `(${dest}) no heading or id of ${target} is #${frag}`);
      }
    }
  }
  return out;
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
}

export function main(argv, env = process.env) {
  const at = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const root = at('--root', ROOT);
  const file = at('--baseline', BASELINE);
  const list = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const paths = [...new Set(git(root, list).split('\0').filter(Boolean))]
    .filter((f) => existsSync(join(root, f)));
  const read = (f) => readFileSync(join(root, f), 'utf8');
  const found = findings(paths, read);
  for (const f of found) {
    console.log(`markdown: ${f.where}: ${f.check} ${f.finding.slice(f.finding.indexOf(': ') + 2)}`);
  }
  console.log(`markdown: ${paths.filter(published).length} published file(s)`);
  const { entries, errors } = readBaseline(root, file);
  const base = atBase(root, file, 'scripts/markdown.mjs', env);
  const verdict = judge({ findings: found, judged: new Set(CHECKS), entries, errors,
    before: base.entries, sourceAtBase: base.source, file });
  return report('markdown', verdict, base.note);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

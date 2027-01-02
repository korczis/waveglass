// The Markdown gate (rule fleet.public-surfaces-stay-modern): the published Markdown (README.md
// docs/**/*.md, the decisions of .ai/repo/adrs/, which the site links, and the two derived indexes;
// GitHub renders them, the rest of .ai/ is the agents' and not judged here) has no
// relative link to a file that is not in the repository, no #anchor that no heading or id of its
// target defines, and no heading that skips a level. Judged against scripts/markdown-baseline.json,
// which only shrinks (scripts/surface-baseline.mjs). What readers are told to open or run is there:
// a source file the README, a guide, a feature, a rule or a service's unit names exists. The decisions
// and consensus records tell history and may name what is gone. A figure stale against its data is the
// other half of the gate: node scripts/figures.mjs --check.
//
// It tells what there is, and nothing that is gone (rule project.markdown-in-sync):
//   untold  a command, an option, a route, a tool, a radio, a receiver, a script or a suite that says nothing
//           of itself, from which docs/reference.md is written (regions(), by scripts/figures.mjs); a
//           variable something reads that the reference has not; a route, tool or radio not in the README
//   gone    a command, an option, a variable, a route or a tool that a document tells and nothing has,
//           and a default in the README's table of settings that is not the program's
//   unread  a source of scripts/markdown-map.json changed since the base, and its document did not. A commit
//           message says why none is needed: "Markdown: <rule>: <reason>", three words or more, which the
//           gate prints. Before a commit it only tells: the message is not written yet.
//
//   node scripts/markdown.mjs [--root <dir>] [--baseline <file>]
//     the files git has, as they stand in the working tree; CI runs this same command, and both hooks run it
//     in a checkout of what is staged or pushed (scripts/surface-hook.mjs)
//
// Links are read outside fenced code, code spans and HTML comments: [text](dest), ![alt](dest),
// [id]: dest, and <a href>, <img src>. A dest with a scheme (https:, mailto:) is a link off the
// repository, which test/landing.cjs and scripts/links.mjs judge. Anchors follow GitHub's: the
// heading's text, lower case, without punctuation, spaces as hyphens, -1, -2 for repeats.
// Exit: 0 pass, 1 refused.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headline } from './guides.mjs';
import { listed } from './listed.mjs';
import { atBase, baseCommit, judge, lost, readBaseline, report } from './surface-baseline.mjs';
import { glob } from './surface-hook.mjs';
import { address, quick, shortcuts } from './ways.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = 'scripts/markdown-baseline.json';
export const MAP = 'scripts/markdown-map.json';
export const REFERENCE = 'docs/reference.md';
export const CHECKS = ['markdown.link', 'markdown.anchor', 'markdown.heading', 'markdown.named', 'markdown.untold', 'markdown.gone', 'markdown.unread'];
export const published = (f) => f === 'README.md' || /^(docs\/.+|\.ai\/repo\/(?:adrs|rules\/project)\/README|\.ai\/repo\/adrs\/\d{4}-.+)\.md$/.test(f);

/** What tells a reader what to open or run now, history apart. */
export const instructs = (f) => /^(?:README\.md|docs\/[^/]+\.md|docs\/(?:guides|stages|modes|protocols)\/.+\.(?:md|json)|(?:bands|protocols|profiles|knowledge|allocations)\/README\.md|\.ai\/repo\/(?:features|rules\/project)\/.+\.md|deploy\/.+|package\.json|\.github\/workflows\/.+)$/.test(f);
const BUILT = /^(?:server\/native|src\/wasm|test\/\.out)\//; // build outputs, never committed

/** The source files a text names: [{ line, path }]. */
export function named(text) {
  const path = /(?<![\w./-])(?:(?:server|scripts|native|src|tests?|bench|bands|protocols|drivers|deploy|proofs|sim|site)\/[\w./-]*\w\.(?:py|mjs|cjs|js|rs|rhai|json|sh|md|lean|service|html))\b/g;
  return text.split('\n').flatMap((l, i) => [...l.matchAll(path)].map((m) => ({ line: i + 1, path: m[0] }))).filter((n) => !BUILT.test(n.path));
}

/** The commands of `waveglass` a text shows (in Markdown its code alone: a sentence may begin with the name), with the options given: [{ line, command, flags }]. */
export const ran = (text, markdown) => (markdown ? code(text) : text).split('\n').flatMap((l, i) => [...l.matchAll(/(?:(?:^|[`&(=;]|\|\|)\s*(?:\w+=\S+ )*|[\w./-]*\/)waveglass ([a-z][\w-]*)([^`|;&#]*)/g)]
  .map((m) => ({ line: i + 1, command: m[1], flags: [...m[2].matchAll(/ (--[a-z][\w-]*)/g)].map((x) => x[1]) })));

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
const seen = (text) => text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' ')); // without comments, the lines kept
function code(text) {
  const kept = prose(text).split('\n');
  return seen(text).split('\n').map((l, i) => (kept[i] === '' ? l : [...l.matchAll(/`[^`]+`/g)].map((m) => m[0]).join(' '))).join('\n');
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

// ---------------------------------------------------------------------------------------------
// What there is, read from its sources: the program's commands and settings, the routes, the tools,
// the drivers, the receivers, the scripts, the suites and the jobs of CI

/** The parts of a Rust struct, enum or variant: [{ about, attrs, text }], cut at its own commas. */
export function parts(body) {
  const out = [];
  let now = { about: [], attrs: [], text: '' };
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const line = () => { const end = body.indexOf('\n', i); const s = body.slice(i, end < 0 ? body.length : end); i += s.length; return s; };
    const string = () => { const s = /^"(?:[^"\\]|\\[\s\S])*"/.exec(body.slice(i))[0]; i += s.length - 1; return s; };
    const c = body[i];
    if (body.startsWith('//', i)) {
      const l = line();
      if (depth) now.text += '\n' + l + '\n'; else if (l.startsWith('///')) now.about.push(l.slice(3).trim());
    } else if (c === '"') now.text += string();
    else if (c === '#' && !depth) {
      let attr = '';
      for (let d = 0; ; i += 1) {
        if (body[i] === '"') { attr += string(); continue; }
        attr += body[i];
        d += { '[': 1, ']': -1 }[body[i]] || 0;
        if (body[i] === ']' && !d) break;
      }
      now.attrs.push(attr);
    } else if (c === ',' && !depth) { out.push(now); now = { about: [], attrs: [], text: '' }; } else {
      depth += { '(': 1, '{': 1, '<': 1, '[': 1, ')': -1, '}': -1, '>': -1, ']': -1 }[c] || 0;
      now.text += c;
    }
  }
  out.push(now);
  return out.map((p) => ({ about: p.about.join(' '), attrs: p.attrs.join(' '), text: p.text.trim() })).filter((p) => p.text);
}

const kebab = (s) => s.replace(/_/g, '-').replace(/(?!^)[A-Z]/g, (c) => `-${c}`).toLowerCase();
const quoted = (s) => s.replace(/\\n/g, '\n').replace(/\\(["\\])/g, '$1');

/** The variables a help text names, a line each: "NAME[, NAME]  what it is". */
const told = (help, of) => [...quoted(help).matchAll(/^([A-Z_]+(?:, [A-Z_]+)*) {2,}(.+)$/gm)].flatMap(([, names, about]) => names.split(', ').map((env) => ({ env, about, of })));

/**
 * The program as clap has it (native/server/main.rs): commands [{ path, words, about, options }], the
 * settings [{ flag, env, value, about, of }] and the variables that are no option, from each command's
 * after_help, [{ env, about, of }]. `constant(module, name)` gives a default that is a constant's name.
 */
export function program(main, constant = () => null) {
  const types = new Map([...main.matchAll(/\b(?:struct|enum) (\w+) \{\n([\s\S]*?)\n\}/g)].map((m) => [m[1], m[2]]));
  const out = { commands: [], settings: [], secrets: [] };
  const value = (attrs) => {
    const text = /default_value(?:_t)? = (?:"((?:[^"\\]|\\.)*)"|([\w:]+))/.exec(attrs);
    if (!text) return '';
    if (text[1] !== undefined) return quoted(text[1]);
    if (text[2] === 'Ipv4Addr::BROADCAST') return '255.255.255.255';
    const [name, module] = text[2].split('::').reverse();
    return module ? String(constant(module, name)) : name;
  };
  const fields = (body, command) => {
    for (const p of parts(body)) {
      const m = /^(\w+): ([\s\S]+)$/.exec(p.text);
      if (!m) continue;
      const [, name, type] = m;
      if (/\bflatten\b/.test(p.attrs)) fields(types.get(type) || '', command);
      else if (/\bsubcommand\b/.test(p.attrs)) variants(types.get(type) || '', command);
      else if (/\barg\((?:.*\W)?long\b/.test(p.attrs)) {
        const flag = `--${kebab(name)}`;
        const env = (/\benv = "(\w+)"/.exec(p.attrs) || [])[1] || '';
        command.options.push(flag);
        const same = out.settings.find((s) => s.flag === flag && s.env === env && s.value === value(p.attrs) && s.about === p.about);
        if (same) same.of.push(command.path); else out.settings.push({ flag, env, value: value(p.attrs), about: p.about, of: [command.path] });
      } else {
        const shown = (/value_name = "([^"]+)"/.exec(p.attrs) || [, name])[1];
        command.words.push(/^Vec</.test(type) ? `[<${shown}>...]` : /^Option</.test(type) || /default_value/.test(p.attrs) ? `[<${shown}>]` : `<${shown}>`);
      }
    }
  };
  const variants = (body, parent) => {
    for (const p of parts(body)) {
      if (/\bexternal_subcommand\b/.test(p.attrs)) continue; // the questions of native/survey
      const m = /^(\w+)\s*(?:\((\w+)\)|\{([\s\S]*)\})?$/.exec(p.text);
      const command = { path: [parent && parent.path, kebab(m[1])].filter(Boolean).join(' '), words: [], about: p.about, options: [], hidden: /\bhide = true\b/.test(p.attrs) };
      const at = out.commands.push(command);
      out.secrets.push(...told((/after_help = "((?:[^"\\]|\\.)*)"/.exec(p.attrs) || [, ''])[1], [command.path]));
      fields((m[2] ? types.get(m[2]) : m[3]) || '', command);
      // a command that is only the head of others is told by them; what it takes, each of them takes
      const under = out.commands.slice(at);
      for (const u of under) u.options.unshift(...command.options);
    }
  };
  variants(types.get('What') || '', null);
  return out;
}

const literal = (s) => s.replace(/[.\/]/g, '\\$&');
const has = (paths, f) => paths.includes(f);
const sentence = (text) => (/^([\s\S]*?[.?!])(?:\s|$)/.exec(text || '') || [, text || ''])[1];
const front = (text, key) => ((new RegExp(`^${key}: *(.*)$`, 'm').exec((/^---\n([\s\S]*?)\n---\n/.exec(text) || [, ''])[1]) || [, ''])[1]).replace(/^"(.*)"$/, '$1');

/** The variables a source reads from its environment: a program's, a script's, a suite's. */
export function variables(file, text) {
  const from = /\.rs$/.test(file) ? [/"(WAVEGLASS_[A-Z\d_]+|STATE_DIRECTORY)"/g, /\bvar(?:_os)?\("([A-Z][A-Z\d_]+)"\)/g]
    : /\.sh$/.test(file) ? [/\$\{([A-Z][A-Z\d_]+):?-/g, /\$\{?(WAVEGLASS_[A-Z\d_]+)/g] : [/\benv\.([A-Z][A-Z\d_]+)/g, /\b\w+\.(WAVEGLASS_[A-Z\d_]+)/g];
  const bare = text.replace(/^\s*(?:\/\/|\*).*$/gm, '');
  return [...new Set(from.flatMap((re) => [...bare.matchAll(re)].map((m) => m[1])))].filter((v) => !SYSTEM.test(v));
}
// the machine's own, and those a test invents for a program it plays
const SYSTEM = /^(?:CI|HOME|PATH|USER|TMPDIR|CARGO_\w+|SOAPY_SDR_ROOT|FAKE_\w+)$/;

/** Everything the documents must tell, from its sources; what this tree has not is an empty list. */
export function facts(paths, read) {
  const json = (f, none) => (has(paths, f) ? JSON.parse(read(f)) : none);
  const text = (f) => (has(paths, f) ? read(f) : '');
  const constant = (module, name) => (new RegExp(`const ${name}: [^=]+= "?([^";]+)"?;`).exec(text(`native/server/${module}.rs`)) || [])[1];
  const survey = text('native/survey/lib.rs');
  const { tools } = json('server/mcp.json', { tools: [] });
  // a question's arguments are its tool's: a test of native/survey keeps the two the same
  const taken = (name) => { const s = (tools.find((t) => t.name === name) || {}).inputSchema || {}; return Object.entries(s.properties || {}).map(([k, a]) => ({ flag: `--${k}`, value: a.default === undefined ? '' : String(a.default),
    range: a.enum ? a.enum.join(', ') : `${a.minimum} to ${a.maximum}`, about: a.description || '', of: [name] })); };
  const said = (f) => ({ file: f, says: headline(read(f)) });
  const flows = paths.filter((f) => /^\.github\/workflows\/.+\.yml$/.test(f)).sort();
  const jobs = flows.flatMap((w) => read(w).replace(/(?:^| )#.*$/gm, '').split(/\n(?= {2}[\w-]+:\n)/).slice(1).map((text) => ({ flow: w.slice(18), id: /^ {2}([\w-]+):/.exec(text)[1], text })).filter((j) => /^ {4}runs-on:/m.test(j.text)));
  const runs = (f) => jobs.filter((j) => new RegExp(`${literal(f)}(?![\\w.])`).test(j.text)).map((j) => j.id);
  const proven = text('proofs/registry.json'); // scripts/proven.mjs runs the suites it names
  const suite = (f) => {
    const own = read(f);
    const rust = /^(native(?:\/\w+)?)\/tests\/(\w+)\.rs$/.exec(f);
    const run = rust ? `cargo test --manifest-path ${rust[1]}/Cargo.toml --test ${rust[2]}` : `node ${/from 'node:test'/.test(own) ? '--test ' : ''}${f}`;
    return { ...said(f), run, jobs: rust ? runs('scripts/rust-coverage.sh') : jobs.map((j) => j.id).filter((id) => runs(f).includes(id) || (proven.includes(`"${f}"`) && runs('scripts/proven.mjs').includes(id))) };
  };
  // how a script is run: the first line of usage in its header, else as CI or package.json runs it
  const command = (f) => {
    const run = `${f.endsWith('.sh') ? '' : 'node '}${f}`;
    const usage = new RegExp(`^(?://|#) {2,}((?:[A-Z_]+=\\S+ )*${literal(run)}(?: \\S+)*?)(?: {2,}.*)?$`, 'm').exec(read(f));
    return usage ? usage[1].replace(/ \\$/, '') : [...flows, 'package.json'].some((w) => text(w).includes(run)) ? run : '';
  };
  const main = text('native/server/main.rs');
  const questions = [...survey.matchAll(/\bQuestion \{ name: "(\w+)", about: "((?:[^"\\]|\\.)*)"/g)].map((m) => ({ path: m[1], words: [], about: sentence(m[2]), args: taken(m[1]), options: taken(m[1]).map((a) => a.flag) }));
  const all = program(main, constant);
  // what a question reads beside its arguments (native/server/main.rs, ASKED)
  if (questions.length) all.secrets.push(...told((/const ASKED: &str = "((?:[^"\\]|\\.)*)"/.exec(main) || [, ''])[1], questions.map((q) => q.path)));
  return {
    program: all,
    questions,
    routes: Object.entries(json('server/openapi.json', { paths: {} }).paths).flatMap(([path, ways]) => Object.entries(ways).map(([method, o]) => ({ method: method.toUpperCase(), path, about: o.summary || '', key: o['x-key'] || '' }))),
    tools: tools.map((t) => ({ name: t.name, about: sentence(t.description) })),
    drivers: paths.filter((f) => /^drivers\/[\w-]+\.json$/.test(f)).sort().map((f) => ({ id: f.slice(8, -5), file: f, ...json(f) })),
    address: has(paths, 'server/address.json') ? address(read('server/address.json')) : [],
    keys: /const SHORTCUTS = /.test(text('src/app.js')) ? shortcuts(text('src/app.js'), quick(json('server/profiles.json', { profiles: {} }).profiles)) : [],
    receivers: Object.values(json('server/profiles.json', { profiles: {} }).profiles),
    scripts: paths.filter((f) => /^scripts\/[\w-]+\.(?:mjs|cjs|sh)$/.test(f)).sort().map((f) => ({ ...said(f), run: command(f) })),
    suites: paths.filter((f) => /^test\/[\w-]+\.test\.mjs$|^native\/(?:\w+\/)?tests\/\w+\.rs$/.test(f) || (/^test\/[\w-]+\.cjs$/.test(f) && (runs(f).length || read(f).includes(`node ${f}`)))).sort().map(suite),
    jobs: jobs.map(({ flow, id, text }) => ({ flow, id, name: (/^ {4}name: (.+)$/m.exec(text) || [, id])[1], needs: (/^ {4}needs: \[?([^\]\n]+)/m.exec(text) || [, ''])[1] })),
    adrs: paths.filter((f) => /^\.ai\/repo\/adrs\/\d{4}-.+\.md$/.test(f)).sort().map((f) => ({ file: f.slice(14), title: front(read(f), 'title'), status: front(read(f), 'status') })),
    rules: paths.filter((f) => /^\.ai\/repo\/rules\/project\/.+\.v\d+\.md$/.test(f)).sort().map((f) => ({ file: f.slice(23), title: front(read(f), 'title'), id: front(read(f), 'id') })),
    reads: paths.filter((f) => /^(?:native\/.+\.rs|scripts\/[\w-]+\.\w+|test\/[\w.-]+\.[mc]?js)$/.test(f)).sort().flatMap((f) => variables(f, read(f)).map((name) => ({ name, file: f }))),
  };
}

// ---------------------------------------------------------------------------------------------
// What is written from it: scripts/figures.mjs puts each text between its marks, --check refuses a stale one

const cell = (s) => String(s).replace(/\|/g, '\\|').split(/(`[^`]*`)/).map((x, i) => (i % 2 ? x : x.replace(/</g, '&lt;'))).join('');
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n');
const tick = (s) => (s ? `\`${s}\`` : '');
const ticks = (xs) => xs.map(tick).join(', ');

/** The regions written from the sources: [{ file, mark, text }]. */
export function regions(paths, read) {
  const f = facts(paths, read);
  const { commands, settings, secrets } = f.program;
  const alone = [...new Set(secrets.map((s) => s.env))].map((env) => { const all = secrets.filter((s) => s.env === env); return [tick(env), ticks(all.flatMap((s) => s.of)), all[0].about]; });
  const asked = [];
  for (const a of f.questions.flatMap((q) => q.args)) { const same = asked.find((b) => ['flag', 'value', 'range', 'about'].every((k) => a[k] === b[k])); if (same) same.of.push(...a.of); else asked.push({ ...a, of: [...a.of] }); }
  const reference = [
    '## Commands', 'Each is `server/native/waveglass <command>`; `--help` after one lists what it takes.',
    table(['Command', 'What it does'], [...commands.filter((c) => !c.hidden), ...f.questions].map((c) => [tick([c.path, ...c.words].join(' ')), c.about])),
    '## Settings', 'An option wins over its variable.',
    table(['Option', 'Variable', 'Default', 'Of', 'What it is'], settings.map((s) => [tick(s.flag), tick(s.env), tick(s.value), ticks(s.of), s.about])),
    '### Options of the questions', 'An option with no default must be given.',
    table(['Option', 'Default', 'It takes', 'Of', 'What it is'], asked.map((s) => [tick(s.flag), tick(s.value), s.range, ticks(s.of), s.about])),
    '### Variables with no option', 'A secret is a variable alone: everybody on a machine can read the options of a running program. These commands take none of them as an option.',
    table(['Variable', 'Of', 'What it is'], alone),
    '## HTTP', 'The whole contract, with parameters and answers, is [`server/openapi.json`](../server/openapi.json).',
    'The last column says which key a request takes where listening needs one (`WAVEGLASS_LISTEN=key`): `listen` is any of the listening key, the tuning token and the admin key, or the session of a page that entered; `bearer` the same without the session; `token` the tuning token or the admin key; `tune` the tuning token, and at `waveglass serve` the admin key too (`waveglass bridge` and `web` take the token alone); `admin` the admin key alone; `none` no key.',
    table(['Request', 'What it answers', 'Key'], f.routes.map((r) => [tick(`${r.method} ${r.path}`), sentence(r.about), tick(r.key)])),
    '## Tools for agents', 'The arguments and what each may change are in [`server/mcp.json`](../server/mcp.json).',
    table(['Tool', 'What it answers'], f.tools.map((t) => [tick(t.name), t.about])),
    '## Radios and devices',
    table(['Record', 'Device', 'Tried on the real one', 'Gains', 'Switches'], f.drivers.map((d) => [`[\`${d.file}\`](../${d.file})`, d.label, (d.match || {}).driver === 'sim' ? '—' : d.tested ? 'yes' : 'no', (d.gains || []).map((g) => g.label).join(', '),
      (d.switches || []).map((s) => s.label + (s.powers_antenna ? ', which puts a voltage on the antenna' : '')).join(', ')])),
    '## The address of the radio', 'What stands behind `?` in the address of the radio\'s page, or behind `#`. The page writes most of them itself, so an address that is copied opens the same radio.',
    table(['Part', 'For example', 'What it does'], f.address.map((a) => [tick(a.key), tick(a.example.includes('=') ? a.example : `${a.key}=${a.example}`), a.about])),
    '## Keys', 'They work while the page has the focus and no field is being written in.',
    table(['Key', 'What it does'], f.keys.map((s) => [ticks(s.keys), s.what])),
    '## Receivers', 'Where a mode is asked for, in a link, over HTTP or by a tool, the short name and the id both work.',
    table(['Short name', 'Id', 'Receiver', 'What it receives'], f.receivers.map((p) => [ticks(p.aliases || []), tick(p.id), p.label, p.about])),
    '## Scripts', 'Those with a command are run by a person or CI; the others are parts of them.',
    table(['Script', 'Command', 'What it does'], f.scripts.map((s) => [tick(s.file), tick(s.run), s.says])),
    '## Suites', 'The jobs are those of the next table; one that no job runs needs what CI has not.',
    table(['Command', 'Job of CI', 'What it proves'], f.suites.map((s) => [tick(s.run), [...new Set(s.jobs)].join(', ') || 'none', s.says])),
    '## Jobs of CI',
    table(['Workflow', 'Job', 'Name', 'Waits for'], f.jobs.map((j) => [tick(j.flow), tick(j.id), j.name, j.needs])),
  ].join('\n\n');
  return [
    { file: REFERENCE, mark: 'reference', text: reference },
    { file: '.ai/repo/adrs/README.md', mark: 'adrs', text: table(['Decision', 'Status'], f.adrs.map((a) => [`[${a.file.slice(0, 4)}](${a.file}) ${a.title}`, a.status])) },
    { file: '.ai/repo/rules/project/README.md', mark: 'rules', text: table(['Rule', 'What it says'], f.rules.map((r) => [`[\`${r.id}\`](${r.file})`, r.title])) },
  ];
}

/** A document with a region's text between its marks, or null when it has no marks for it. */
export function filled(document, { mark, text }) {
  const re = new RegExp(`(<!-- ${mark}:begin -->\\n)[\\s\\S]*?(<!-- ${mark}:end -->)`);
  return re.test(document) ? document.replace(re, (_, a, b) => `${a}\n${text}\n\n${b}`) : null;
}

const preset = (about) => (/\[default: ([^\]]+)\]/.exec(about) || [, ''])[1];

/** What is there and told nowhere, and what is told and not there. */
function complete(paths, read, add) {
  const f = facts(paths, read);
  const { commands, settings, secrets } = f.program;
  const all = [...commands, ...f.questions];
  const nowhere = (file, what) => add('markdown.untold', file, 1, what);
  // the reference is written from these texts, so one that is missing is an empty cell there
  for (const c of commands) if (!c.about) nowhere('native/server/main.rs', `waveglass ${c.path} says nothing of itself`);
  for (const q of f.questions) if (!q.args.length) nowhere('server/mcp.json', `the question ${q.path} is no tool with arguments there`);
  for (const s of settings) if (!s.about) nowhere('native/server/main.rs', `${s.flag} of waveglass ${s.of[0]} says nothing of itself`);
  for (const s of [...f.scripts, ...f.suites]) if (!s.says) nowhere(s.file, 'its first comment does not say what it does');
  for (const r of f.routes) if (!r.about) nowhere('server/openapi.json', `${r.method} ${r.path} has no summary`);
  for (const t of [...f.tools.map((x) => [x.name, x.about, 'server/mcp.json']), ...f.receivers.map((p) => [p.id, p.about, 'server/profiles.json']), ...f.drivers.map((d) => [d.id, d.label, d.file])]) if (!t[1]) nowhere(t[2], `${t[0]} says nothing of itself`);

  const telling = paths.filter((p) => instructs(p));
  const named = new Set(code(has(paths, REFERENCE) ? read(REFERENCE) : '').match(/\b[A-Z][A-Z\d]*(?:_[A-Z\d]+)*\b/g));
  const known = new Set([...settings, ...secrets].map((s) => s.env));
  const untold = new Map(f.reads.filter((r) => !known.has(r.name) && !named.has(r.name)).map((r) => [r.name, r.file]));
  if (has(paths, REFERENCE)) for (const [name, file] of untold) nowhere(REFERENCE, `${name}, which ${file} reads, is not in it`);
  for (const r of f.reads) known.add(r.name);

  // a help text is typed: its default is held against the one the source takes
  for (const s of secrets) for (const { file } of f.reads.filter((r) => r.name === s.env && /^native\/server\/\w+\.rs$/.test(r.file))) {
    const own = read(file);
    const taken = (new RegExp(`\\bconst ${s.env.replace('WAVEGLASS_', '')}: \\w+ = ([\\d.]+);`).exec(own) || new RegExp(`env\\("${s.env}"\\)(?:, |.*\\|\\| )"([^"]+)"`).exec(own) || [])[1];
    if (taken && preset(s.about) !== (/^[\d.]+$/.test(taken) ? String(Number(taken)) : taken)) add('markdown.gone', PROGRAM, 1, `the help of ${s.env} says the default is ${preset(s.about) || 'none'}, and ${file} takes ${taken}`);
  }

  // README's own words: every route, tool, driver and receiver stands in it, each in its place
  const readme = seen(has(paths, 'README.md') ? read('README.md') : '');
  const tools = section(readme, 'tools-for-agents-mcp') || '';
  const rows = tools.split('\n').filter((l) => l.startsWith('| ')).map((l) => (l.split(' | ')[1] || '').replace(/\([^)]*\)/g, '')).join(' ');
  const listed = [...rows.matchAll(/`(\w+)`/g)].map((m) => m[1]);
  for (const t of f.tools) if (!listed.includes(t.name)) nowhere('README.md', `the tool ${t.name} is not in the table of Tools for agents (MCP)`);
  for (const t of listed) if (!f.tools.some((x) => x.name === t)) add('markdown.gone', 'README.md', 1, `the table of Tools for agents (MCP) has ${t}, which is no tool of server/mcp.json`);
  const open = (s) => s.replace(/<(\w+)>/g, '{$1}');
  for (const p of new Set(f.routes.map((r) => r.path))) if (!new RegExp(`${literal(p).replace(/[{}]/g, '\\$&')}(?![\\w{-]|/[\\w{*])`).test(open(readme))) nowhere('README.md', `the route ${p} is not in it`);
  for (const d of f.drivers) if (!readme.toLowerCase().includes(String(d.label).toLowerCase())) nowhere('README.md', `${d.label} (${d.file}) is not in it`);
  readme.split('\n').forEach((l, i) => {
    const alone = /^\|.*\| ((?:`[A-Z][A-Z_]+`(?:, )?)+) \|([^|]*)\|$/.exec(l);
    for (const [, env] of alone ? alone[1].matchAll(/`(\w+)`/g) : []) {
      const set = settings.filter((s) => s.env === env).map((s) => s.value);
      const values = (set.length ? set : secrets.filter((s) => s.env === env).map((s) => preset(s.about))).filter(Boolean);
      if (values.length && values.every((v) => !alone[2].includes(`\`${v}\``))) add('markdown.gone', 'README.md', i + 1, `the default of ${env} is ${values[0]}, not ${alone[2].trim()}`);
    }
    const m = /^\|.*`(--[a-z-]+)` \/ `([A-Z_]+)(?:=\w+)?` \|([^|]*)\|/.exec(l);
    if (!m) return;
    const same = settings.filter((s) => s.flag === m[1] && s.env === m[2]);
    if (!same.length) add('markdown.gone', 'README.md', i + 1, `${m[1]} / ${m[2]} is no setting of the program`);
    else if (same.every((s) => s.value && !m[3].includes(`\`${s.value}\``))) add('markdown.gone', 'README.md', i + 1, `the default of ${m[1]} is ${same[0].value}, not ${m[3].trim()}`);
  });

  const paths2 = f.routes.map((r) => r.path.split('/'));
  const answers = (said) => { const want = said.split('/'); return paths2.some((p) => want.every((w, i) => p[i] === w || /^[{<$]/.test(p[i] || '') || (p[i] && /^[{<$:]/.test(w)))); };
  for (const file of telling) {
    const text = read(file);
    const shown = file.endsWith('.md') ? code(text) : text;
    shown.split('\n').forEach((l, i) => {
      for (const m of l.matchAll(/\bWAVEGLASS_[A-Z\d_]*[A-Z\d]\b/g)) if (!known.has(m[0])) add('markdown.gone', file, i + 1, `${m[0]} is read by nothing`);
      if (f.routes.length) for (const m of l.matchAll(/(?<![\w./)}])\/api\/(?!v\d)[a-z][\w-]*(?:\/(?:[\w$:-]+|\{\w+\}|<\w+>))*(?![\w-]|\.json|\/?\*)/g)) if (!answers(m[0])) add('markdown.gone', file, i + 1, `${m[0]} is no route of server/openapi.json`);
    });
    if (!commands.length) continue;
    for (const n of ran(text, file.endsWith('.md'))) {
      if (n.command === 'help') continue;
      const mine = all.filter((c) => c.path.split(' ')[0] === n.command);
      if (!mine.length) { add('markdown.named', file, n.line, `runs waveglass ${n.command}, which is no command of it`); continue; }
      for (const flag of n.flags) if (!['--help', '--version'].includes(flag) && !mine.some((c) => c.options.includes(flag))) add('markdown.gone', file, n.line, `${flag} is no option of waveglass ${n.command}`);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// A change to a source comes with the document that describes it (scripts/markdown-map.json)

/** The text under a heading, to the next of its level or above; null when no heading has the anchor. */
export function section(text, anchor) {
  const all = headings(text);
  const at = all.findIndex((h) => slug(h.text) === anchor);
  if (at < 0) return null;
  const end = all.slice(at + 1).find((h) => h.level <= all[at].level);
  return text.split('\n').slice(all[at].line - 1, end ? end.line - 1 : undefined).join('\n');
}

/** A constant whose value stands on lines of its own, on one line. */
const joined = (text) => text.replace(/^[ \t]*(?:pub(?:\(\w+\))? )?(?:const|static) [A-Z][^;]*?\n[\s\S]*?;(?=[ \t]*(?:\/\/.*)?$)/gm, (m) => m.split('\n').map((l) => l.trim()).filter((l) => !l.startsWith('//')).join(' '));

/** A source without its comments, blank lines and who may call it: what a change to them alone leaves is the same. */
export const bare = (text) => joined(text).split('\n').map((l) => l.trim().replace(/^pub(?:\(\w+\))? /, '')).filter((l) => l && !/^(?:\/\/|#(?![[!])|\*|\/\*)/.test(l)).join('\n');

const minus = (a, b) => { const left = [...b]; return a.filter((x) => { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); return i < 0; }); };
/**
 * Whether a source says something else to a reader of the rule: not when it is only indented anew, and where
 * the rule counts some lines alone (`told`), not when they only moved or a constant only got another name.
 */
export function differs(r, path, was, now) {
  if (path.endsWith('.json')) {
    const data = (t) => { try { return JSON.stringify(JSON.parse(t)); } catch { return t; } }; // not there, or not JSON: as it stands
    return data(was) !== data(now);
  }
  const told = (t) => bare(t).split('\n').filter((l) => !r.told || r.told.test(l.trim())).map((l) => l.replace(/\s+/g, '').replace(/,(?=[)\]}])/g, ''));
  const [a, b] = [told(was), told(now)];
  if (!r.told) return a.join('') !== b.join('');
  const [out, into] = [minus(a, b), minus(b, a)];
  if (!out.length && !into.length) return false;
  const constant = (l) => /^(?:const|static)([A-Z]\w*)(.*)$/.exec(l) || [];
  const names = out.map((l) => constant(l)[1]);
  const values = (ls) => ls.map((l) => constant(l)[2]).sort().join('\n');
  return !([...out, ...into].every((l) => constant(l)[1]) && out.length === into.length && !into.some((l) => names.includes(constant(l)[1])) && values(out) === values(into));
}
const rules = (map) => map.rules.map((r) => ({ ...r, told: r.lines && new RegExp(map.lines[r.lines]) }));

/** The rules of the map that fit nothing: [text]. */
export function mapErrors(map, paths, read) {
  return map.rules.flatMap((r) => [
    ...['sources', 'documents'].filter((k) => !(r[k] || []).length).map((k) => `${r.id}: it names no ${k}`),
    ...r.sources.filter((s) => !paths.some((p) => glob(s).test(p))).map((s) => `${r.id}: ${s} is no file of the repository`),
    ...r.documents.filter((d) => { const [f, a] = d.split('#'); return !has(paths, f) || (a && section(read(f), a) === null); }).map((d) => `${r.id}: ${d} is no document or heading`),
  ]);
}

/**
 * The rules whose source changed and none of whose documents did, by the map and by the map of the base
 * (`before`): a rule that the change takes out or makes narrower still asks about that change. was(f) and
 * now(f) give a file's text at the base and now ('' where it is not), changed lists the paths between them,
 * and commits, the newest first, are [{ message, paths, now, was }], `was` with the texts of each parent. "Markdown: <rule>: <reason>" in a commit's message says why no
 * text is needed; it answers for the changes up to that commit, so a later one is asked again.
 */
export function unread({ map, before = map, changed, commits, was, now }) {
  const out = { findings: [], excused: [] };
  const same = (r) => JSON.stringify([r.id, r.sources, r.documents, String(r.told)]);
  const ours = rules(map);
  for (const r of [...ours, ...rules(before).filter((b) => !ours.some((o) => same(o) === same(b)))]) {
    if (out.findings.some((f) => f.id === r.id)) continue;
    const fits = (p) => r.sources.some((s) => glob(s).test(p));
    const touched = changed.filter((p) => fits(p) && differs(r, p, was(p), now(p)));
    if (!touched.length) continue;
    // a comment nobody sees and a line broken elsewhere are no other text
    const part = (d, of) => { const [f, a] = d.split('#'); return ((a ? section(of(f), a) : of(f)) || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim(); };
    if (r.documents.some((d) => part(d, was) !== part(d, now))) continue;
    // the newest commit that changed what is told; one that only changed a comment asks nothing anew
    const last = commits.findIndex((c) => c.paths.some((p) => touched.includes(p) && c.was.every((of) => differs(r, p, of(p), c.now(p)))));
    const why = commits.slice(0, last < 0 ? undefined : last + 1).map((c) => new RegExp(`^Markdown: ${r.id}: *(\\S+(?: +\\S+){2,})$`, 'm').exec(c.message)).find(Boolean);
    const said = why && `${r.id}: no text needed: ${why[1]}`;
    if (why) out.excused.push(...(out.excused.includes(said) ? [] : [said]));
    else out.findings.push({ id: r.id, touched, documents: r.documents });
  }
  return out;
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
  for (const file of paths.filter(instructs).sort()) {
    const text = read(file);
    for (const n of named(text)) if (!files.has(n.path)) add('markdown.named', file, n.line, `names ${n.path}, which is no file of the repository`);
  }
  complete(paths, read, add);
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
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
}

/** The map judged on the commits since the base; `at` is HEAD, or '' for what is staged. */
function changes(root, paths, read, at, env) {
  if (!has(paths, MAP)) return { findings: [], excused: [] };
  const map = JSON.parse(read(MAP));
  const errors = mapErrors(map, paths, read).map((e) => ({ check: 'markdown.unread', finding: `${MAP}: ${e}`, where: `${MAP}:1` }));
  const from = baseCommit(root, env);
  if (!from && lost(root, env)) return { findings: errors, excused: [] }; // refused with the baseline's
  if (!from) return { findings: errors, excused: ['no base commit readable: no change is held against its document'] };
  const base = git(root, ['merge-base', from, 'HEAD']).trim();
  const text = (rev) => (f) => { try { return execFileSync('git', ['show', `${rev}:${f}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
  const changed = git(root, ['diff', '--name-only', '--no-renames', ...(at ? [base, at] : ['--cached', base])]).split('\n').filter(Boolean);
  // -c: a merge lists what it made unlike each of its parents
  const commits = git(root, ['log', '-c', '--name-only', '--no-renames', '--format=%x00%H%x01%P%x01%B%x01', `${base}..HEAD`]).split('\0').slice(1)
    .map((c) => c.split('\u0001')).map(([sha, parents, message, files]) => ({ message, paths: files.split('\n').filter(Boolean), now: text(sha), was: parents.split(' ').map(text) }));
  const before = JSON.parse(text(base)(MAP) || 'null') || map;
  const { findings: open, excused } = unread({ map, before, changed, commits, was: text(base), now: text(at) });
  if (!changed.length) excused.push(`no commit since ${base.slice(0, 12)}: no change is held against its document`);
  const old = program(text(base)(PROGRAM));
  return { excused, findings: [...errors, ...retired(old, program(text(at)(PROGRAM)), paths, read), ...open.map((o) => ({ check: 'markdown.unread', where: `${o.touched[0]}:1`,
    finding: `${o.touched.join(', ')}: changed, and ${o.documents.join(' or ')} did not: read it and mend it, or say why not in a commit message: "Markdown: ${o.id}: <reason>"` }))] };
}

const PROGRAM = 'native/server/main.rs';
/** The options the program had and has no more, where a document still shows one, alone or with the program. */
export function retired(old, now, paths, read) {
  const all = (p) => new Set(p.commands.flatMap((c) => c.options));
  const has = all(now);
  const gone = [...all(old)].filter((o) => !has.has(o));
  return !gone.length ? [] : paths.filter((p) => instructs(p)).flatMap((file) => (file.endsWith('.md') ? code(read(file)) : read(file)).split('\n').flatMap((l, i) => gone
    // another program's option of the same name is its own
    .filter((o) => (l.match(/`[^`]*`/g) || [l]).some((s) => new RegExp(`(?<![\\w-])${o}(?![\\w-])`).test(s) && !/^`?\s*(?:\w+=\S+ )*(?:node|cargo|git|gh|curl|npm|yarn|just|scripts\/)/.test(s)))
    .map((o) => ({ check: 'markdown.gone', where: `${file}:${i + 1}`, finding: `${file}: ${o} was an option of the program and is none now` }))));
}

export function main(argv, env = process.env) {
  const at = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const root = at('--root', ROOT);
  const file = at('--baseline', BASELINE);
  const paths = listed(root, '.', /\.md$|^(?:drivers|scripts|test|native)\//); // what git has: another file is no part of the change
  const read = (f) => readFileSync(join(root, f), 'utf8');
  const found = findings(paths, read);
  const stage = env.SURFACE_STAGE || '';
  const asked = changes(root, paths, read, stage === 'pre-commit' ? '' : 'HEAD', env);
  for (const l of asked.excused) console.log(`markdown: ${l}`);
  if (stage === 'pre-commit') for (const f of asked.findings) console.log(`markdown: before the push: ${f.finding}`);
  else found.push(...asked.findings);
  for (const f of found) {
    console.log(`markdown: ${f.where}: ${f.check} ${f.finding.slice(f.finding.indexOf(': ') + 2)}`);
  }
  console.log(`markdown: ${paths.filter(published).length} published file(s)`);
  const { entries, errors } = readBaseline(root, file);
  const base = atBase(root, file, 'scripts/markdown.mjs', env);
  const verdict = judge({ findings: found, judged: new Set(CHECKS), entries, errors: [...errors, ...base.errors],
    before: base.entries, sourceAtBase: base.source, file });
  return report('markdown', verdict, base.note);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

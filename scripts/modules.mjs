// The modules and the decisions, as the site shows them: each file of the program and each recorded
// decision has a page of its own, so a link to one stays on the site (rule project.every-entity-has-a-page).
// Everything is read from the tree: what a module does from the first lines of its file, what it gives the
// others from its public names and the words over each, what it uses from its imports, what holds it from
// proofs/registry.json and from the tests that load it, who starts it from the workflow, and a decision's
// text from .ai/repo/adrs/. scripts/routes.mjs takes the two kinds from here, scripts/module-pages.mjs what
// their pages say, and places() answers where on the site a file of the repository is explained.
// Two kinds of code have no page here: the labs of the articles (src/labs/), which stand in their articles,
// and what others wrote (vendor/).
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { headline } from './guides.mjs';
import { beside, listed } from './listed.mjs';

const read = (root, p) => readFileSync(join(root, p), 'utf8');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const uniq = (xs) => [...new Set(xs)];

/** The parts of the program, each with the folders it lies in (a file belongs to the deepest that holds it), the module that
 *  stands for it, and what it is in plain words. */
export const PARTS = [
  { id: 'server', label: 'The server', dirs: ['native/server'], runs: 'server (Rust)', main: 'native/server/lib.rs',
    about: 'The program that runs beside the radio. It gives every browser, script and agent on the network the picture and the sound.' },
  { id: 'radio', label: 'The shared radio', dirs: ['native/radio'], runs: 'radio (Rust)', main: 'native/radio/lib.rs',
    about: 'Opens the radio, tunes it, and shares what it hears among everybody who asks.' },
  { id: 'receiver', label: 'The receiver', dirs: ['native'], runs: 'receiver and devices (Rust, also wasm)', main: 'native/receiver.rs',
    about: 'Turns the samples of the radio into sound, a spectrum, the names of stations and the messages of devices.' },
  { id: 'scanner', label: 'The scanner', dirs: ['native/core'], runs: 'scanner (Rust, also wasm)', main: 'native/core/lib.rs',
    about: 'Decides where to look next and keeps count of what was seen and what was not.' },
  { id: 'memory', label: 'The memory', dirs: ['native/survey', 'native/json'], runs: 'memory (Rust, also wasm)', main: 'native/survey/lib.rs',
    about: 'Answers questions about what the radio has seen: which signals there are, what is new, and why.' },
  { id: 'records', label: 'Records and profiles', dirs: ['native/rhai', 'native/profile'], runs: 'scripts (Rust, also wasm)', main: 'native/rhai/lib.rs',
    about: 'Reads the short scripts that describe bands, devices and receivers, so a new one needs no new program.' },
  { id: 'data', label: 'Plans, knowledge, archives', dirs: ['native/allocations', 'native/knowledge', 'native/waves', 'native/sigmf', 'native/examples'], runs: 'data (Rust, waves also wasm)', main: 'native/knowledge/lib.rs',
    about: 'Makes the frequency plan and the knowledge base from their sources, draws what a signal looks like, and packs a recording.' },
  { id: 'page', label: 'The page', dirs: ['src'], runs: 'page (browser)', main: 'src/app.js',
    about: 'What runs in your browser: the picture, the controls, the sound and the choice of a radio.' },
  { id: 'panels', label: 'Panels and cards', dirs: ['src/panels', 'src/cards'], runs: 'page (browser)', main: 'src/panels/kit.js',
    about: 'The building blocks of the view of a band: a board of channels, a map of aircraft, a log of who spoke.' },
  { id: 'gear', label: 'Radios and devices in the page', dirs: ['src/gear'], runs: 'page (browser)', main: 'src/gear/state.js',
    about: 'Finds what is plugged into your computer, opens it, and shares it with somebody else when you say so.' },
  { id: 'flipper', label: 'The Flipper Zero', dirs: ['src/flipper'], runs: 'page (browser)', main: 'src/flipper/view.js',
    about: 'Speaks with a Flipper Zero on USB from the page.' },
  { id: 'build', label: 'The build and its checks', dirs: ['scripts'], runs: 'build and gates (Node, shell)', main: 'scripts/build.mjs',
    about: 'Makes this site and the page of the radio from the data, and refuses a change that breaks a rule.' },
];
const deepest = (file, dirs) => dirs.filter((d) => file.startsWith(`${d}/`)).sort((a, b) => b.length - a.length)[0];
const partOf = (file) => { const dir = deepest(file, PARTS.flatMap((p) => p.dirs)); return PARTS.find((p) => p.dirs.includes(dir)); };
const CODE = /\.(?:rs|js|mjs|cjs|sh)$/;
const NOT_OURS = /(?:^|\/)(?:tests|vendor)\/|\/(?:bench\w*|build)\.rs$|^src\/labs\/(?!kit\.js$)/;
/** Every file of the program, by its path. */
export const files = (root) => ['native', 'src', 'scripts'].flatMap((dir) => listed(root, dir, CODE).map((n) => `${dir}/${n}`)).filter((f) => CODE.test(f) && !NOT_OURS.test(f));

/** Rust without what only its own tests are compiled with. */
const untested = (text) => text.replace(/^#\[cfg\(test\)\]\n(?:#\[[^\n]*\]\n)*(?:[^\n]*;\n?|[\s\S]*?^\}\n?)/gm, '');
/** The code of a file without its comments, and in Rust without its own tests. */
const bare = (file, text) => (file.endsWith('.rs') ? untested(text).replace(/^\s*\/\/.*$/gm, '')
  : file.endsWith('.sh') ? text.replace(/^\s*#.*$/gm, '')
    : text.replace(/(^|[\s;{(,])\/\/.*$/gm, '$1').replace(/(^|[\s(])\/\*[\s\S]*?\*\//g, '$1'));

/** The comment a file opens with, as paragraphs; one that is drawn, indented or a fenced example keeps its lines. */
export function opening(text) {
  const out = [[]];
  const fenced = new Set(); // the paragraphs that are code: between two fences, its empty lines with it
  let on = false;
  let code = false;
  for (const l of text.split('\n')) {
    if (l.startsWith('#!')) continue;
    const m = /^(?:\/\/!?|#)(?: ?)(.*)$/.exec(l);
    if (!m) { if (on) break; continue; }
    on = true;
    if (/^\s*```/.test(m[1])) {
      code = !code;
      if (out[out.length - 1].length) out.push([]);
      if (code) fenced.add(out[out.length - 1]);
    } else if (code || m[1].trim()) out[out.length - 1].push(m[1]);
    else if (out[out.length - 1].length) out.push([]);
  }
  return out.filter((p) => p.length).map((p) => ({ text: p.join('\n'), drawn: fenced.has(p) || p.some((l) => /^\s{2,}\S/.test(l)) }));
}

/** The crates of native/ by the name another writes: where each lies. */
const crates = (root) => new Map(listed(root, 'native', CODE).filter((n) => basename(n) === 'Cargo.toml').map((n) => join('native', dirname(n)))
  .map((d) => [/^name = "([^"]+)"/m.exec(read(root, `${d}/Cargo.toml`))[1].replace(/-/g, '_'), d]));

/** The paths of a `use` after its first word: `a::{b::c, d}` is a, b, c and a, d. */
export function paths(rest) {
  const m = /^\s*(\w+)\s*(::)?/.exec(rest);
  if (m) return m[2] ? paths(rest.slice(m[0].length)).map((p) => [m[1], ...p]) : [[m[1]]];
  if (!/^\s*\{/.test(rest)) return [[]];
  return inside(rest.slice(rest.indexOf('{'))).flatMap(paths);
}

const ROOTS = ['lib', 'main', 'mod'];
/** The folder the modules inside a Rust file lie in: its own, or that of a file that stands for its folder. */
const within = (file) => (ROOTS.includes(basename(file, '.rs')) ? dirname(file) : file.replace(/\.rs$/, ''));
/** What a Rust file uses: the modules it declares, those it names of its own crate, and those of the other crates. */
function rustUses(file, code, known, crate) {
  const own = within(file);
  const home = deepest(file, [...crate.values()]) || dirname(file);
  /** The file a path leads to from the folder `dir`: as deep as there is one, else the one that stands for the folder. */
  const leads = (dir, names, whole) => {
    let at = dir;
    let found = null;
    for (const n of names) {
      const next = [`${at}/${n}.rs`, `${at}/${n}/mod.rs`].find((f) => known.has(f));
      if (!next) break;
      found = next;
      at = `${at}/${n}`;
    }
    return found || (whole ? [`${dir}/mod.rs`, `${dir}.rs`, `${dir}/lib.rs`].find((f) => known.has(f)) : null);
  };
  const out = [...code.matchAll(/^\s*(?:pub(?:\([^)]*\))? )?mod (\w+);/gm)].map((m) => leads(own, [m[1]]));
  out.push(...[...code.matchAll(/#\[path = "([^"]+)"\]/g)].map((m) => join(dirname(file), m[1]))); // one it takes from another crate as its own
  for (const m of code.matchAll(new RegExp(`\\b(crate|(?:super::)*super|self|${[...crate.keys()].join('|') || 'crate'})::(?=[\\w{])`, 'g'))) {
    const dir = m[1] === 'crate' ? home : m[1] === 'self' ? own : m[1].startsWith('super') ? m[1].split('::').reduce((d) => dirname(d), own) : crate.get(m[1]);
    out.push(...paths(code.slice(m.index + m[0].length, m.index + 2000)).map((p) => leads(dir, p, !['crate', 'self'].includes(m[1]))));
  }
  return out.filter(Boolean);
}

/** Each wasm module the page loads, and the crate scripts/native.sh builds it from. */
function wasm(root) {
  const out = new Map();
  let dir = null;
  for (const [, manifest, name] of read(root, 'scripts/native.sh').replace(/^#.*$/gm, '').matchAll(/--manifest-path (\S+)\/Cargo\.toml|\bcp \S+ src\/wasm\/(\w+)\.wasm/g)) {
    if (manifest) dir = manifest;
    else out.set(name, `${dir}/lib.rs`);
  }
  return out;
}

/** What each file of `files` uses of the others: [file, those it uses], from their code. */
function uses(root, files) {
  const code = new Map(files.map((f) => [f, bare(f, read(root, f))]));
  const known = new Set(files);
  const crate = crates(root);
  const built = wasm(root);
  // what a script of the page gives the others under a name of its own, or adds to a shared one
  const gives = new Map();
  const adds = new Map();
  for (const [f, text] of code) {
    if (!f.startsWith('src/')) continue;
    for (const [, name] of text.matchAll(/\b[a-z]\w*\.(Waveglass\w+)\s*(?:\|\|)?=(?!=)/g)) if (!gives.has(name)) gives.set(name, f);
    for (const [, name] of text.matchAll(/\b(Waveglass\w+)\.\w+\s*=(?!=)/g)) adds.set(name, uniq([...(adds.get(name) || []), f]));
  }
  const page = (f, text) => uniq([...text.matchAll(/\bWaveglass\w+/g)].map((m) => m[0])).flatMap((name) => {
    const members = adds.get(name) || [];
    return [gives.get(name), ...(members.includes(f) || gives.get(name) === f ? [] : members)].filter(Boolean);
  }).concat([...text.matchAll(/\b(\w+)[-.]wasm\b/g)].map((m) => built.get(m[1])).filter(Boolean));
  const script = (f, text) => [...text.matchAll(/(?:from|import|require)\s*\(?'(\.{1,2}\/[^']+)'/g)].map((m) => join(dirname(f), m[1]))
    .concat(f.endsWith('.sh') ? [...text.matchAll(/scripts\/[\w-]+\.(?:mjs|sh)/g)].map((m) => m[0]) : []);
  return new Map([...code].map(([f, text]) => [f, uniq((f.endsWith('.rs') ? rustUses(f, text, known, crate) : f.startsWith('src/') ? page(f, text) : script(f, text))
    .filter((x) => x !== f && known.has(x))).sort()]));
}

/** A benchmark with its loops over a written list told out: a figure whose name holds the loop's word stands once for each of the list. */
export function unrolled(bench) {
  return bench.replace(/^( *)for \((\w+), [^\n]*?\) in \[([\s\S]*?)\] \{\n([\s\S]*?)^\1\}/gm, (all, _, word, list, body) => {
    const names = [...list.matchAll(/(?:^|[\s\[,])\("([^"]+)",/g)].map((m) => m[1]);
    const lines = body.split('\n').filter((l) => /\w\(&format!\("/.test(l) && l.includes(`{${word}}`));
    return all + lines.flatMap((l) => names.map((n) => `\n${l.replace(/&format!\(("[^"]*")\)/, '$1').replace(`{${word}}`, n)}`)).join('') + '\n';
  });
}

/** What a benchmark measures of `file`, as its own lines say: [{ what, bound, unit }]; a line that cannot be read gives none, and the page names the benchmark. */
export function bounds(text, file) {
  const bench = unrolled(text);
  const at = file.replace(/[.]/g, '\\.');
  const SAID = "((?:[^'\\\\\\n]|\\\\.)+)";
  const number = (n) => Number(n.replace(/_/g, ''));
  const page = [...bench.matchAll(new RegExp(`module: '${at}', name: (?:'${SAID}'|"([^"\\n]+)"),[^\\n]*?\\bbound: ([\\d.e_]+)`, 'g'))].map((m) => ({ what: m[1] || m[2], bound: number(m[3]), unit: 'ns' }));
  const listed_ = [...bench.matchAll(new RegExp(`\\['${at}(?:: |', ')${SAID}', (\\d+),`, 'g'))].map((m) => ({ what: m[1], bound: number(m[2]), unit: 'ms' }));
  const alone = [...bench.matchAll(new RegExp(`figure\\('${at}: ${SAID}', (\\d+),([\\s\\S]*?\\n)(?=await|\\S)`, 'g'))].map((m) => ({ what: m[1], bound: number(m[2]), unit: /unit: 'ms'/.test(m[3]) ? 'ms' : 'ns' }));
  const unit = (/\} (us|ms|ns)\b/.exec(bench) || [, 'us'])[1];
  const others = '(?:(?:,? and |, with |, )native/[\\w/]+\\.rs)*';
  // the bound stands right after the name, or last in the call
  const rust = [...bench.matchAll(new RegExp(`\\(\\s*"(?:native/[\\w/]+\\.rs(?:,? and |, with |, ))*${at}${others}[:,] ([^"]+)",(?:\\s*(?:[\\d_]+,\\s*)?([\\d_]+\\.\\d+),|([\\s\\S]{0,1500}?)[,<]\\s*([\\d_]+\\.\\d+)(?: &&[^;]*)?\\)[;,\\]])`, 'g'))]
    .map(([, what, first, rest = '', last]) => ({ what, bound: number(first || last) * (/\b100\.0 \* (\w+), "%", \1 $/.test(rest) ? 100 : 1), unit: (/"(%|us|ms|ns)"/.exec(rest) || [, unit])[1] })); // a share is told in hundredths
  return [...page, ...listed_, ...alone, ...rust].map((b) => ({ ...b, what: b.what.replace(/\\(.)/g, '$1') }));
}

/** Whether a benchmark says of `file` that there is nothing of it to measure: "native/radio/lib.rs has nothing to measure". */
export const unmeasured = (bench, file) => new RegExp(`${file.replace(/[.]/g, '\\.')}[^.]*\\bnothing (?:of it )?to measure`).test(bench);

/** What a Lean file proves: every theorem, with the words that stand over it, or '' where none do. */
export function theorems(lean) {
  const words = new Map(); // where the code goes on after a comment, and what the comment says
  const code = lean.replace(/(\/-[-!]?)([\s\S]*?)-\/|--[^\n]*/g, (all, open, says, at) => {
    if (open === '/--') words.set(at + all.length, says.replace(/\s+/g, ' ').trim());
    return all.replace(/[^\n]/g, ' ');
  });
  return [...code.matchAll(/^[ \t]*(?:@\[[^\]]*\]\s*)?(?:(?:private|protected|noncomputable) )*(?:theorem|lemma) ([\w.']+)/gm)].map((m) => {
    const over = [...words.keys()].filter((at) => at <= m.index + m[0].length && !code.slice(at, m.index + m[0].search(/\S/)).trim()).pop();
    return { name: m[1], says: over === undefined ? '' : words.get(over).replace(/^\p{Ll}/u, (c) => c.toUpperCase()) };
  });
}

/** The first sentence of the comment that ends above the line `i`, whichever way it is written, or that stands behind it. */
function wordsOver(lines, i) {
  const said = [];
  for (let k = i - 1; k >= 0; k -= 1) {
    const l = lines[k].trim();
    if (/^#\[/.test(l)) continue; // what Rust writes between the words and the name
    if (!/^(?:\/\/|\/\*\*|\*)/.test(l) || /-{4}/.test(l)) break; // a line of dashes heads a part of the file
    said.unshift(l.replace(/^(?:\/\/[/!]?|\/\*\*|\*(?!\/))\s?/, '').replace(/\s*\*\/$/, ''));
    if (l.startsWith('/**')) break;
  }
  const over = said.join('\n').split(/\n\s*\n|```/)[0].trim();
  const text = (over || (/\S.*?[;,{}] \/\/ (.+)$/.exec(lines[i]) || [, ''])[1]).replace(/\s+/g, ' ').replace(/\[(`[^`]+`)\]/g, '$1');
  return (/^((?:`[^`]*`|[^`])*?[.?!])(?:\s|$)/.exec(text) || [, text])[1]; // a stop inside a name ends no sentence
}
/** What stands between the brackets `text` opens with, cut at its commas. */
function inside(text) {
  const items = [''];
  let depth = 0;
  for (const c of text) {
    if (/[)}\]]/.test(c) && (depth -= 1) === 0) break;
    if (c === ',' && depth === 1) items.push('');
    else if (depth) items[items.length - 1] += c;
    if (/[({[]/.test(c)) depth += 1;
  }
  return items.map((x) => x.trim()).filter(Boolean);
}
/** What a function takes, and in Rust what it answers, as its first lines write it; a long one is cut. */
function shapeOf(lines, i, name) {
  const text = lines.slice(i, i + 12).join(' ').replace(/\s+/g, ' ');
  const from = text.indexOf('(', text.indexOf(name) + name.length);
  if (from < 0) return '';
  let depth = 0;
  let to = from;
  for (; to < text.length; to += 1) { if (text[to] === '(') depth += 1; else if (text[to] === ')' && (depth -= 1) === 0) break; }
  const takes = text.slice(from, to + 1).replace(/^\( /, '(').replace(/,? \)$/, ')');
  const answers = /^ -> ([^{;]+?)(?: where .*)? ?[{;]/.exec(text.slice(to + 1));
  return `${takes.length <= 90 ? takes : `${takes.slice(0, takes.lastIndexOf(' ', 88)).replace(/[,:]$/, '')} …)`}${answers ? ` -> ${answers[1]}` : ''}`;
}
/** The names a `use` or an `export` passes on: [as it is called here, its own name, the path before it]. */
export function passed(rest) {
  const m = /^\s*(\*|[\w]+)\s*(::)?\s*/.exec(rest);
  if (!m) return /^\s*\{/.test(rest) ? inside(rest.slice(rest.indexOf('{'))).flatMap(passed) : [];
  if (m[2]) return passed(rest.slice(m[0].length)).map(([as, name, path]) => [name === '*' ? `${m[1]}::${as}` : as, name, [m[1], ...path]]);
  return [[(/^as (\w+)/.exec(rest.slice(m[0].length)) || [, m[1]])[1], m[1], []]];
}
const KIND = { fn: 'function', function: 'function', struct: 'type', enum: 'type', trait: 'type', type: 'type', class: 'type' };
/** What a file gives the others: each public name, what it is, and what the words over it say: [{ name, takes, kind, says }]; `takes` is '' where it is no function. */
export function gives(file, text) {
  const out = [];
  const put = (name, kind, says, lines = [], i = 0, own = name) => { if (!out.some((x) => x.name === name)) out.push({ name, takes: kind === 'function' && lines.length ? shapeOf(lines, i, own) : '', kind, says }); };
  if (file.endsWith('.rs')) {
    const lines = untested(text).split('\n');
    let owner = null; // the type whose own functions these are; those of a trait say nothing new
    lines.forEach((l, i) => {
      const own = /^impl(?:<[^{]*?>)? (?:\w+(?:<[^{]*?>)? for )?(\w+)/.exec(l);
      if (own) owner = / for /.test(l) ? null : own[1];
      else if (/^\}/.test(l)) owner = null;
      const m = /^( {4})?pub(?:\([^)]*\))? (?:const (?=fn)|async |unsafe |extern "C" )*(fn|struct|enum|trait|type|const|static) (?:mut )?(\w+)/.exec(l);
      if (m && (!m[1] || owner)) put(m[1] ? `${owner}::${m[3]}` : m[3], KIND[m[2]] || 'value', wordsOver(lines, i), lines, i, m[3]);
      const mod = /^pub(?:\([^)]*\))? mod (\w+)/.exec(l);
      if (mod) put(mod[1], 'module', wordsOver(lines, i));
      const macro = /^macro_rules! (\w+)/.exec(l);
      const over = lines.slice(lines.slice(0, i).findLastIndex((x) => !/^(?:#\[|\/\/\/)/.test(x)) + 1, i); // the attributes and words right over it
      if (macro && over.includes('#[macro_export]')) put(`${macro[1]}!`, 'macro', wordsOver(lines, i));
      if (/^pub(?:\([^)]*\))? use /.test(l)) for (const [as] of passed(lines.slice(i, i + 20).join(' ').split(';')[0].replace(/^pub(?:\([^)]*\))? use /, ''))) put(as, 'passed on', wordsOver(lines, i));
    });
  } else if (!file.startsWith('src/')) {
    const lines = text.split('\n');
    lines.forEach((l, i) => {
      const m = /^export (?:async )?(function|const|let|class)\*? (\w+)( = (?:async )?(?:\([^=]*\)|\w+) =>)?/.exec(l);
      if (m) put(m[2], KIND[m[1]] || (m[3] ? 'function' : 'value'), wordsOver(lines, i), lines, i, m[2]);
      const on = /^export (?=\{)/.exec(l);
      if (on) for (const [as] of passed(lines.slice(i, i + 20).join(' ').slice(on[0].length))) put(as, 'passed on', wordsOver(lines, i));
    });
  } else {
    // a script of the page gives one object or one function under a name of its own
    const lines = text.split('\n');
    const at = (name) => lines.findIndex((l) => new RegExp(`^\\s*(?:async )?(?:function\\*? ${name}\\b|(?:const|let|class) ${name}\\b)`).test(l));
    const kindOf = (l) => (/function|=>|\bcreate\b.*\(/.test(l) ? 'function' : 'value');
    lines.forEach((l, i) => {
      const m = /^\s*(?:\w+)\.(Waveglass\w+(?:\.\w+)?)\s*(?:\|\|)?=(?!=)\s*(.*)$/.exec(l);
      if (!m) return;
      const whole = [m[2], ...lines.slice(i + 1, i + 400)].join('\n');
      const object = /^(?:Object\.assign\(\w+, )?(?=\{)/.exec(whole);
      const members = object ? inside(bare(file, whole.slice(object[0].length))).map((x) => (/^(?:async )?(\w+)\s*(\(|:\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>|:)?/.exec(x) || [])).filter(([, n]) => n) : [];
      const same = /^(\w+)(?:\(\))?;/.exec(m[2]);
      const made = same && at(same[1]) >= 0 ? at(same[1]) : i;
      put(m[1], members.length ? 'object' : kindOf(lines[made]), wordsOver(lines, made), lines, made, made === i ? m[1] : same[1]);
      for (const [, n, how] of members) { const k = at(n); put(`${m[1]}.${n}`, k < 0 ? (/^\(|=>$/.test(how || '') ? 'function' : 'value') : kindOf(lines[k]), k < 0 ? '' : wordsOver(lines, k), k < 0 ? [] : lines, k, n); }
    });
  }
  return out;
}

/** The names of the cases a test holds, as it writes them, … where the test puts a value in; a test of Rust is named by its function. */
export const cases = (file, text) => (file.endsWith('.rs') ? [...text.matchAll(/#\[test\]\s*(?:#\[[^\]]*\]\s*)*fn (\w+)/g)].map((m) => m[1].replace(/_/g, ' '))
  : [...text.matchAll(/^\s*(?:await )?(?:test|check|checked|step)\((['"`])((?:\\.|(?!\1)[^\\])*)\1/gm)].map((m) => (m[1] === '`' ? m[2].replace(/\$\{[^}]*\}/g, '…') : m[2]).replace(/\\(.)/g, '$1')));

const RAN = "((?:\\.{1,2}/)*(?:src|scripts)/[\\w/-]+\\.(?:mjs|cjs|js|sh))'";
const RUNS = [
  /(?:\bfrom|\bimport|\brequire|\bcreateRequire\(import\.meta\.url\))\s*\(?'(\.{1,2}\/[^']+)'/g, // taken in
  new RegExp(`\\b(?:load|page|inPlace|run)\\('${RAN}`, 'g'), // put into a made-up page by the tests' own helpers
  new RegExp(`\\brunIn(?:This)?Context\\([^'\\n]*'${RAN}`, 'g'),
  new RegExp(`\\b(?:spawn|spawnSync|execFile|execFileSync)\\((?:(?:process\\.execPath|'node'), \\[)?[^'\\n[]*'${RAN}`, 'g'), // started as a program
];
/** The files of the program a script takes in or starts: neither one it names in words nor one it reads as text. */
export const runs = (file, code) => uniq(RUNS.flatMap((re) => [...code.matchAll(re)].map((m) => (/^\.{1,2}\//.test(m[1]) ? join(dirname(file), m[1]) : m[1]))));

/** Every step of the workflow that names a script: Map(script → the steps' names). */
export function startedBy(workflow) {
  const out = new Map();
  for (const step of workflow.split(/^ {6}- (?=name:|uses:)/m).slice(1)) {
    const name = /^name: (.+)$/m.exec(step);
    if (!name) continue;
    for (const f of uniq((step.match(/\bscripts\/[\w-]+\.(?:mjs|cjs|sh)\b/g) || []))) out.set(f, uniq([...(out.get(f) || []), name[1].replace(/^"(.*)"$/, '$1')]));
  }
  return out;
}

const LEAN = 'proofs/Waveglass';
const OWED = 'scripts/proven-baseline.json'; // the modules older than the rule that each has a test, a benchmark and a proof
const BENCH = /(?:^|\/)bench\w*\.rs$/;
const WORKFLOW = '.github/workflows/ci.yml';
/** Every module of the program: what it says of itself, what it gives, what it uses and is used by, and what holds it. */
export function modules(root) {
  const registry = JSON.parse(read(root, 'proofs/registry.json'));
  const owed = existsSync(join(root, OWED)) ? JSON.parse(read(root, OWED)) : [];
  const all = files(root);
  const known = new Set(all);
  const graph = uses(root, all);
  const started = existsSync(join(root, WORKFLOW)) ? startedBy(read(root, WORKFLOW)) : new Map();
  const data = new Set(['server', 'sim', 'bands', 'protocols', 'profiles', 'drivers', 'knowledge', 'proofs', 'i18n', 'ui', 'docs', '.ai/repo', 'site'].flatMap((d) => listed(root, d).map((n) => `${d}/${n}`)));
  // the tests that load a file, whichever way: the page's and the build's by its path, Rust's by the name of its crate
  const tests = [...listed(root, 'test').map((n) => `test/${n}`), ...listed(root, 'native').map((n) => `native/${n}`)].filter((f) => /\.test\.mjs$|\.cjs$|\/tests\/[\w/]+\.rs$/.test(f));
  const crate = crates(root);
  /** What a test or an example runs, through the helpers beside it too. */
  const ran = (f, seen = new Set()) => {
    if (seen.has(f) || !existsSync(join(root, f))) return [];
    seen.add(f);
    const its = runs(f, bare(f, read(root, f)));
    return [...its.filter((x) => known.has(x)), ...its.filter((x) => dirname(x) === dirname(f)).flatMap((x) => ran(x, seen))];
  };
  const loads = tests.map((f) => [f, new Set(f.endsWith('.rs') ? rustUses(f, bare(f, read(root, f)), known, crate) : ran(f))]);
  const measures = listed(root, 'native').map((n) => `native/${n}`).filter((f) => BENCH.test(f)).map((f) => [f, bare(f, read(root, f))]).map(([f, code]) => [f, rustUses(f, code, known, crate)
    .filter((x) => gives(x, read(root, x)).some((g) => !['passed on', 'module'].includes(g.kind) && new RegExp(`\\b${g.name}\\b`).test(code)))]); // what it takes in by its own name, not what a file passes on
  const examples = listed(root, 'examples').filter((n) => n.endsWith('.mjs')).map((n) => [`examples/${n}`, ran(`examples/${n}`)]);
  // a proof no module registers alone, such as the time limits several keep together, stands with the first file it names
  const near = new Map();
  const taken = new Set(Object.values(registry).map((r) => r.proof));
  for (const p of listed(root, LEAN).map((n) => `${LEAN}/${n}`)) {
    const [file] = taken.has(p) ? [] : [...read(root, p).matchAll(/\b(?:native|src|scripts)\/[\w/.-]+\.(?:rs|js|mjs)\b/g)].map((m) => m[0]).filter((f) => known.has(f));
    if (file) near.set(file, [...(near.get(file) || []), p]);
  }
  const given = new Map(all.map((f) => [f, gives(f, read(root, f))]));
  /** What a name passed on is where it is made: its shape and its words. */
  const origin = (name, among) => { const [at] = among.map((of) => of.find((x) => x.name === name && x.kind !== 'passed on')).filter(Boolean); return at && { takes: at.takes, says: at.says }; };
  /** The theorems of a proof; one that gives none is a mistake of the registry or of the reader, never a page that says "none". */
  const proven = (p, file) => { const all_ = theorems(read(root, p)); if (!all_.length) throw new Error(`${p}: stands for ${file} in proofs/registry.json and states no theorem`); return { file: p, theorems: all_ }; };
  return all.map((file) => {
    const part = partOf(file);
    const text = read(root, file);
    const code = bare(file, text);
    const held = registry[file];
    const its = held ? held.test : tests.find((f) => file.startsWith('scripts/') && basename(f) === `${basename(file).replace(/\.\w+$/, '')}.test.mjs` && loads.some(([g, of]) => g === f && of.has(file))) || null;
    const inFile = file.endsWith('.rs') ? cases(file, text) : [];
    return { id: slug(file), file, part: part.id, layer: part.runs, says: headline(text), opening: opening(text), lines: text.trimEnd().split('\n').length,
      gives: given.get(file).map((g) => ({ ...g, ...(g.kind === 'passed on' && origin(g.name, graph.get(file).map((f) => given.get(f)))) })), uses: graph.get(file), usedBy: all.filter((f) => graph.get(f).includes(file)),
      // the test that is registered for it first, then the others that load it; its own cases in Rust stand in the file
      test: its, tests: [...(inFile.length ? [{ file, cases: inFile }] : []), ...uniq([...(its ? [its] : []), ...loads.filter(([, of]) => of.has(file)).map(([f]) => f)])
        .filter((f) => f !== file).map((f) => ({ file: f, cases: cases(f, read(root, f)) }))],
      bench: held ? held.bench : null, bounds: held ? bounds(read(root, held.bench), file) : [], unmeasured: Boolean(held) && unmeasured(read(root, held.bench), file),
      owed: owed.includes(file), measured: owed.includes(file) ? measures.filter(([, of]) => of.includes(file)).map(([f]) => f) : [],
      why: held && held.proof.none && !near.has(file) ? held.proof.none : null,
      proofs: [...(held && !held.proof.none ? [held.proof] : []), ...(near.get(file) || [])].map((p) => proven(p, file)),
      started: started.get(file) || [],
      examples: examples.filter(([, of]) => of.includes(file)).map(([f]) => f),
      settings: uniq([...code.matchAll(/\bprocess\.env\.([A-Z]\w+)|"(WAVEGLASS_\w+)"|\$\{?((?:WAVEGLASS|WG)_\w+)/g)].map((m) => m[1] || m[2] || m[3])).sort(),
      reads: uniq([...code.matchAll(/(['"`])([\w./-]+\.\w+)\1/g)].map((m) => m[2].replace(/^(?:\.\.?\/)+/, '')).filter((f) => data.has(f))).sort(),
      // the addresses of the server its code names, as `/api/tune`; one that goes on with a name ends in a stroke
      asks: uniq([...code.matchAll(/["'`}]\/?((?:api\/|healthz|readyz|metrics)[\w/.-]*)/g)].map((m) => `/${m[1]}`)).sort(),
      decisions: uniq([...text.matchAll(/\bADR (\d{4})\b/g)].map((m) => m[1])) };
  });
}

export const ADRS = '.ai/repo/adrs';
const PLAIN = 'docs/guides/decisions.json';
/** The sections of a record that say what changed since, and what its page says where it shows them. */
const CHANGED = /^(?:Since|Amendment|Added since)\b/;
const ADDED = /^Added since\b/; // the same for what stands as it was decided, and had more added to it
export const CHANGED_BELOW = 'some of what was decided no longer holds as written: what changed stands first, below';
export const ADDED_BELOW = 'what was decided holds, and more came to it: that stands first, below';
/** The numbers of the decisions in a text. */
const numbers = (text) => uniq([...text.matchAll(/\bADR (\d{4})\b/g)].map((m) => m[1]));
/** The decisions a record says it changes: "Amends ADR 0008: …", "Amends: ADR 0001 (…), ADR 0003 (…)", "This corrects ADR 0007's …". */
const changes = (body) => uniq([...body.matchAll(/\b(?:amends|corrects|replaces|supersedes):?\s+(ADR \d{4}\b(?:(?:\s*\([^)]*\))?(?:,| and)\s+ADR \d{4}\b)*)/gi)].flatMap((m) => numbers(m[1])));
/** The later decisions a record says it was changed by: those its Since and its amendments name, and "amended by" or "superseded by" one. */
const changedBy = (number, body, sections) => uniq([...sections.filter((s) => CHANGED.test(s.title)).flatMap((s) => numbers(s.body)).filter((x) => x > number),
  ...[...body.matchAll(/^- Superseded (?:[^\n]|\n(?= ))*/gm)].flatMap((m) => numbers(m[0])),
  ...[...body.matchAll(/\b(?:amended|superseded|replaced) by\s+(ADR \d{4})\b/gi)].flatMap((m) => numbers(m[1]))]).filter((x) => x !== number).sort();
/** The recorded decisions, in their order: the front matter Majordomus validates and the whole text, what stands before its first
 *  section under a title of its own and what changed since before all the rest. A record that says it changes an earlier
 *  one is refused while that one does not say so itself. */
export function decisions(root) {
  const { says: plain } = JSON.parse(read(root, PLAIN));
  const all = beside(root, ADRS).filter((n) => /^\d{4}-.+\.md$/.test(n)).map((n) => {
    const path = `${ADRS}/${n}`;
    const [, front, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(root, path)) || [];
    if (!front) throw new Error(`${path}: no front matter`);
    const get = (k) => {
      const m = new RegExp(`^${k}: "?(.+?)"?$`, 'm').exec(front);
      if (!m) throw new Error(`${path}: front matter has no ${k}`);
      return m[1].replace(/\\"/g, '"');
    };
    const number = n.slice(0, 4);
    const [before, ...rest] = body.split(/^## /m);
    const from = before.replace(/^# .*$/m, '').trim();
    const sections = [...(from ? [{ title: 'Where it comes from', body: from }] : []), ...rest.map((s) => ({ title: s.slice(0, s.indexOf('\n')).trim(), body: s.slice(s.indexOf('\n') + 1).trim() }))];
    const [title, status, date] = ['title', 'status', 'date'].map((k) => get(k));
    return { id: n.replace(/\.md$/, ''), number, path, title, name: `ADR ${number}: ${title}`, status, date, says: plain[number] || `${title}.`,
      changed: !sections.some((s) => CHANGED.test(s.title)) ? null : sections.every((s) => !CHANGED.test(s.title) || ADDED.test(s.title)) ? ADDED_BELOW : CHANGED_BELOW, changedBy: changedBy(number, body, sections), changes: changes(body),
      sections: [...sections.filter((s) => CHANGED.test(s.title)), ...sections.filter((s) => !CHANGED.test(s.title))],
      names: numbers(body).filter((x) => x !== number),
      files: uniq([...body.matchAll(/`((?:native|src|scripts)\/[\w/.-]+\.\w+)`/g)].map((m) => m[1])) };
  });
  const at = new Map(all.map((d) => [d.number, d]));
  for (const n of Object.keys(plain)) if (!at.has(n)) throw new Error(`${PLAIN}: ${n} is no recorded decision`);
  for (const d of all) {
    for (const n of [...d.changes, ...d.changedBy]) if (!at.has(n)) throw new Error(`${d.path}: names ADR ${n}, which is no recorded decision`);
    for (const n of d.changes) if (!at.get(n).changedBy.includes(d.number) || at.get(n).changed === ADDED_BELOW) throw new Error(`${at.get(n).path}: ADR ${d.number} says that it changes this record, which does not say so: name it under "## Since"`);
  }
  return all;
}

/** Where the shipped profile of a mode stands. */
export const manifest = (m) => `profiles/receive/${m.id_full.split('.').slice(2).join('/')}/manifest.rhai`;

/**
 * Where on the site a file of the repository is explained: { key, hash, shared } for the link function, or null
 * where no page is about it. A module and a decision have their own page; a test, a benchmark and a
 * proof stand on the page of the first module they hold, and are `shared` where they hold several; a record is its entity; what a kind of entity
 * is made from is that kind's catalogue.
 */
export function places(data, kinds) {
  const at = new Map();
  const put = (file, key, hash = '') => {
    if (!file) return;
    if (!at.has(file)) at.set(file, { key, hash, shared: false });
    else if (hash && at.get(file).hash && at.get(file).key !== key) at.get(file).shared = true;
  };
  for (const m of data.modules) put(m.file, `module:${m.id}`);
  for (const m of data.modules) {
    put(m.test, `module:${m.id}`, '#held-title');
    put(m.bench, `module:${m.id}`, '#held-title');
    for (const p of m.proofs) put(p.file, `module:${m.id}`, '#proof');
  }
  for (const d of data.decisions) put(d.path, `decision:${d.id}`);
  for (const p of data.protocols) put(`protocols/${p.id}.rhai`, `protocol:${p.id}`);
  for (const b of data.bands) put(`bands/${b.id}.rhai`, `band:${data.bandId(b)}`);
  put('bands/README.md', 'bands');
  for (const m of data.modes) put(manifest(m), `mode:${m.id}`);
  for (const d of data.drivers) put(`drivers/${d.id}.json`, `driver:${d.id}`);
  for (const f of data.jobs) put(f, 'guide:jobs', '#job-file-title'); // that guide shows each of them whole
  for (const x of data.examples || []) put(x.path, `example:${x.id}`);
  for (const g of data.guides) put(g.path, `guide:${g.meta.id}`);
  for (const k of kinds) put(k.source, k.plural);
  return (file) => at.get(file) || null;
}

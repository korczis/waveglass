#!/usr/bin/env node
// Interim Flowbite Pro verifier, until `majordomus design kit --check` ships.
//
//   node ~/.claude/skills/flowbite-pro/verify.mjs <repo> [<repo>...] [--json]
//   node ~/.claude/skills/flowbite-pro/verify.mjs [--json] [--write-status]   (every owned repo)
//
// Dependency-free, reads files only (no git, no network, no build). It implements the signals of
// the Rust capability `design.kit` under the same names, so the two can be compared:
//   S0 has a UI          S1 dependency        S2 plugin and source
//   S3 Flowbite JS       S4 no other kit      S5 Pro shell on each root layout
// Every finding is {signal, path, evidence, remedy}. A repository without a UI passes vacuously.
// Alpine is a notice, not a finding. Exemptions come only from the repository's policy,
// `.ai/repo/policy.yaml`:
//   design_kit:
//     profile: flowbite-pro
//     layouts: [path, ...]                     # optional: the root layouts, instead of discovery
//     roles: {page: [..], surface: [..], border: [..]}   # optional role aliases (token rule)
//     exempt:
//       - path: site/index.html                # a file, a directory or a glob
//         because: landing page built from the Pro marketing blocks
// An exempted finding is reported under `exempted` with its reason, never dropped. An exempted
// root layout is held to the marketing form instead (a navbar and a footer).
// Exit: 0 clean or no UI, 10 any finding, 2 a bad policy (e.g. an exemption without `because`).
import { readFileSync, readdirSync, lstatSync, statSync, existsSync, realpathSync,
  writeFileSync } from 'node:fs';
import { join, basename, dirname, resolve, posix } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ARGS = process.argv.slice(2);
const JSON_OUT = ARGS.includes('--json');
const WRITE_STATUS = ARGS.includes('--write-status');
const MAX_FILES = 150000;
const MAX_BYTES = 2 * 1024 * 1024;
const SKIP_DIRS = new Set(['node_modules', '.git', '_build', 'deps', 'vendor', 'target', 'dist',
  'build', '.next', '.nuxt', '.svelte-kit', '.turbo', '.cache', 'coverage', 'cover', '.elixir_ls',
  'tmp', '.venv', 'venv', '__pycache__', 'fixtures', '__fixtures__', 'testdata', '.flowbite-react']);
const SKIP_PATHS = [/^priv\/static(\/|$)/, /(^|\/)public\/(assets|build)(\/|$)/];
const TEMPLATE_EXT = /\.(html?|heex|eex|leex|tera|j2|jinja2?|njk|hbs|liquid|twig|erb|astro|svelte|vue)$/;
const JSX_EXT = /\.(jsx|tsx)$/;
const JS_EXT = /\.(m?js|cjs|ts|mts|cts|jsx|tsx|vue|svelte|astro)$/;
const CSS_EXT = /\.(css|scss|sass|less|pcss|postcss)$/;
const EX_EXT = /\.exs?$/;
const NOT_A_LAYOUT = /(^|\/)(e?mails?|mailers?|pdfs?|invoices?|print)(\/|$)|(email|mailer|invoice|pdf)[^/]*$/i;

const KITS = [
  { kit: 'daisyUI', names: /^daisyui(-theme)?$/ },
  { kit: 'Bootstrap', names: /^(bootstrap|react-bootstrap|bootstrap-vue(-next)?|@ng-bootstrap)$/ },
  { kit: 'Preline', names: /^(preline|@preline)$/ },
  { kit: 'TW Elements', names: /^tw-elements(-react)?$/ },
  { kit: 'shadcn', names: /^(shadcn|shadcn-ui|shadcn-vue|shadcn-svelte)$/ },
  { kit: 'Radix UI', names: /^@radix-ui$/ },
  { kit: 'Petal Components', names: /^petal_components$/ },
  { kit: 'MUI', names: /^(@mui|@material-ui)$/ },
  { kit: 'Ant Design', names: /^antd$/ },
  { kit: 'Bulma', names: /^bulma$/ },
  { kit: 'Chakra UI', names: /^@chakra-ui$/ },
  { kit: 'Foundation', names: /^(foundation-sites|foundation)$/ },
  { kit: 'Materialize', names: /^(materialize-css|materialize|@materializecss)$/ },
];
const ALPINE = /^(alpinejs|@alpinejs)$/;
const PRO_ROLES = {
  page: ['bg-gray-50', 'dark:bg-gray-900'],
  surface: ['bg-white', 'dark:bg-gray-800'],
  border: ['border-gray-200', 'dark:border-gray-700'],
};
// Flowbite 4 (src/themes/default.css) names the same roles with semantic tokens that carry their
// own dark values, so one token stands for a Pro role's light and dark pair (owner bar,
// CLAUDE.md 2.8.0; flowbite-pro SKILL.md item 8).
const FLOWBITE4_ROLES = {
  page: ['bg-neutral-primary', 'bg-neutral-primary-soft', 'bg-neutral-secondary',
    'bg-neutral-secondary-soft', 'bg-neutral-secondary-medium'],
  surface: ['bg-neutral-primary', 'bg-neutral-primary-soft', 'bg-neutral-primary-medium',
    'bg-neutral-secondary-soft', 'bg-neutral-secondary-medium'],
  border: ['border-default', 'border-default-subtle', 'border-default-medium',
    'border-default-strong'],
};
const FLOWBITE_ATTR = /\bdata-(drawer|dropdown|modal|tabs|collapse|tooltip)-[a-z][a-z-]*/;
const REIMPL = new RegExp(String.raw`(querySelector(?:All)?|closest|matches|getAttribute|`
  + String.raw`hasAttribute|toggleAttribute)\(\s*["'\x60][^"'\x60]*data-(drawer|dropdown|modal|`
  + String.raw`tabs|collapse|tooltip)-|\.dataset\.(drawer|dropdown|modal|tabs|collapse|tooltip)[A-Z]`);

// ---------------------------------------------------------------------------------------------
// Files

function gitignoreMatchers(dir, rel) {
  const p = join(dir, '.gitignore');
  if (!existsSync(p)) return [];
  const out = [];
  for (let line of safeRead(p).split('\n')) {
    line = line.replace(/\s+$/, '');
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const dirOnly = line.endsWith('/');
    if (dirOnly) line = line.slice(0, -1);
    const anchored = line.includes('/');
    if (line.startsWith('/')) line = line.slice(1);
    const re = new RegExp(`^${globToRe(line)}(/.*)?$`);
    out.push({ base: rel, anchored, dirOnly, re });
  }
  return out;
}

function globToRe(glob) {
  let s = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { s += '.*'; i++; if (glob[i + 1] === '/') i++; }
    else if (c === '*') s += '[^/]*';
    else if (c === '?') s += '[^/]';
    else s += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return s;
}

function ignored(matchers, rel, isDir) {
  for (const m of matchers) {
    if (m.dirOnly && !isDir) continue;
    const sub = m.base ? (rel.startsWith(`${m.base}/`) ? rel.slice(m.base.length + 1) : null) : rel;
    if (sub === null) continue;
    if (m.anchored ? m.re.test(sub) : m.re.test(basename(rel))) return true;
  }
  return false;
}

function walk(root) {
  const files = [];
  const visit = (dir, rel, matchers) => {
    let entries;
    try { entries = readdirSync(dir); } catch { return; }
    const ms = matchers.concat(gitignoreMatchers(dir, rel));
    for (const e of entries.sort()) {
      if (files.length >= MAX_FILES) return;
      const p = join(dir, e);
      const r = rel ? `${rel}/${e}` : e;
      let st;
      try { st = lstatSync(p); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(e) || e.startsWith('.') && e !== '.ai' && e !== '.github') continue;
        if (SKIP_PATHS.some((re) => re.test(r)) || ignored(ms, r, true)) continue;
        if (existsSync(join(p, '.git'))) continue; // a submodule or nested repository
        visit(p, r, ms);
      } else if (st.isFile() && st.size <= MAX_BYTES && !ignored(ms, r, false)) {
        files.push(r);
      }
    }
  };
  visit(root, '', []);
  return files;
}

function safeRead(p) {
  try {
    const b = readFileSync(p);
    return b.subarray(0, 4096).includes(0) ? '' : b.toString('utf8');
  } catch { return ''; }
}

// Comments are blanked (newlines kept, so line numbers hold); quoted strings are kept, so a glob
// such as "../lib/**/*.ex" is not mistaken for a comment.
function stripC(t, lineComments) {
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < t.length && t[j] !== c && !(c !== '`' && t[j] === '\n')) {
        j += t[j] === '\\' ? 2 : 1;
      }
      out += t.slice(i, j + 1);
      i = j;
    } else if (c === '/' && t[i + 1] === '*') {
      const j = t.indexOf('*/', i + 2);
      const end = j < 0 ? t.length : j + 2;
      out += t.slice(i, end).replace(/[^\n]/g, '');
      i = end - 1;
    } else if (lineComments && c === '/' && t[i + 1] === '/' && t[i - 1] !== '\\'
      && t[i - 1] !== ':') {
      const j = t.indexOf('\n', i);
      i = (j < 0 ? t.length : j) - 1;
    } else out += c;
  }
  return out;
}

const blank = (m) => m.replace(/[^\n]/g, '');

function stripComments(rel, text) {
  let t = text;
  if (TEMPLATE_EXT.test(rel) || JSX_EXT.test(rel) || EX_EXT.test(rel)) {
    t = t.replace(/<!--[\s\S]*?-->/g, blank).replace(/<%!--[\s\S]*?--%>/g, blank)
      .replace(/\{#[\s\S]*?#\}/g, blank).replace(/\{\{!--[\s\S]*?--\}\}/g, blank);
  }
  if (CSS_EXT.test(rel)) t = stripC(t, false);
  else if (JS_EXT.test(rel) && !/\.(vue|svelte|astro)$/.test(rel)) t = stripC(t, true);
  if (EX_EXT.test(rel)) t = t.replace(/^\s*#.*$/gm, '');
  return t;
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function snippet(text, index, len = 90) {
  const line = text.slice(text.lastIndexOf('\n', index) + 1).split('\n')[0].trim();
  return line.length > len ? `${line.slice(0, len)}...` : line;
}

// ---------------------------------------------------------------------------------------------
// Policy

function unquote(s) {
  s = s.trim();
  return /^(['"]).*\1$/.test(s) ? s.slice(1, -1) : s;
}

function flowList(s) {
  s = s.trim();
  if (!s.startsWith('[')) return s ? [unquote(s)] : [];
  return s.slice(1, -1).split(',').map(unquote).filter(Boolean);
}

function flowMap(s) {
  const out = {};
  for (const part of s.trim().replace(/^\{|\}$/g, '').split(/,(?![^[]*\])/)) {
    const m = part.match(/^\s*([\w-]+)\s*:\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim().startsWith('[') ? flowList(m[2]) : unquote(m[2]);
  }
  return out;
}

// Owner-level exemptions, ~/.claude/skills/flowbite-pro/exempt.yaml, keyed by repository name with the
// same {path, because} entries as design_kit.exempt. They exist because Majordomus doctor refuses an
// undeclared design_kit key in policy.yaml; once the product declares design_kit, the policy key
// replaces this file. Read in addition to the policy, never instead of it.
// exempt.yaml, then exempt.d/<name>.yaml (one file per repository, so that work on several
// repositories at once never edits one file); both use the same shape, keyed by name.
function ownerExemptions(name) {
  const files = [join(HERE, 'exempt.yaml'), join(HERE, 'exempt.d', `${name}.yaml`)];
  return files.filter((p) => existsSync(p)).flatMap((p) => exemptionsIn(p, name));
}
function exemptionsIn(p, name) {
  const source = p.startsWith(HERE) ? p.slice(HERE.length + 1) : p;
  const out = [];
  let mine = false, item = null;
  for (const raw of safeRead(p).split('\n')) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const top = line.match(/^([^\s:][^:]*):\s*$/);
    if (top) { mine = unquote(top[1].trim()) === name; item = null; continue; }
    if (!mine) continue;
    const dash = line.trim().match(/^-\s*([\w-]+)\s*:\s*(.*)$/);
    const kv = line.trim().match(/^([\w-]+)\s*:\s*(.*)$/);
    if (dash) { item = { [dash[1]]: unquote(dash[2]), source }; out.push(item); }
    else if (kv && item) item[kv[1]] = unquote(kv[2]);
  }
  return out;
}
function readPolicy(repo) {
  const policy = readRepoPolicy(repo);
  const owner = ownerExemptions(repoName(repo));
  for (const e of owner) {
    if (!e.path) policy.errors.push('exempt.yaml entry without a path');
    else if (!e.because || !String(e.because).trim()) policy.errors.push(`exempt.yaml ${e.path}: an exemption needs a because`);
  }
  policy.exempt.push(...owner.filter((e) => e.path && e.because));
  return policy;
}
function readRepoPolicy(repo) {
  const policy = { declared: false, layouts: null, roles: {}, exempt: [], errors: [] };
  const p = join(repo, '.ai/repo/policy.yaml');
  if (!existsSync(p)) return policy;
  const lines = safeRead(p).split('\n');
  const start = lines.findIndex((l) => /^design_kit:\s*(#.*)?$/.test(l));
  if (start < 0) return policy;
  policy.declared = true;
  let key = null;
  let item = null;
  for (const raw of lines.slice(start + 1)) {
    if (/^\S/.test(raw) && !raw.startsWith('#')) break;
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.match(/^ */)[0].length;
    const kv = line.trim().match(/^([\w-]+)\s*:\s*(.*)$/);
    if (indent <= 2 && kv) {
      key = kv[1];
      item = null;
      if (key === 'profile' && unquote(kv[2]) !== 'flowbite-pro') {
        policy.errors.push(`design_kit.profile is "${unquote(kv[2])}", only flowbite-pro is known`);
      }
      if (key === 'layouts' && kv[2]) policy.layouts = flowList(kv[2]);
      if (key === 'roles' && kv[2]) Object.assign(policy.roles, flowMap(kv[2]));
      if (key === 'exempt' && kv[2].startsWith('[')) {
        policy.errors.push('design_kit.exempt must be a block list of {path, because}');
      }
      continue;
    }
    const dash = line.trim().match(/^-\s*(.*)$/);
    if (key === 'layouts' && dash) (policy.layouts ||= []).push(unquote(dash[1]));
    else if (key === 'roles' && kv) policy.roles[kv[1]] = flowList(kv[2]);
    else if (key === 'exempt' && dash) {
      item = dash[1].startsWith('{') ? flowMap(dash[1]) : {};
      const m = dash[1].match(/^([\w-]+)\s*:\s*(.*)$/);
      if (m) item[m[1]] = unquote(m[2]);
      policy.exempt.push(item);
    } else if (key === 'exempt' && item && kv) item[kv[1]] = unquote(kv[2]);
  }
  for (const e of policy.exempt) {
    if (!e.path) policy.errors.push('design_kit.exempt entry without a path');
    else if (!e.because || !String(e.because).trim()) {
      policy.errors.push(`design_kit.exempt ${e.path}: an exemption needs a because`);
    }
  }
  for (const role of Object.keys(policy.roles)) {
    if (!PRO_ROLES[role]) policy.errors.push(`design_kit.roles.${role} is not a role`);
  }
  return policy;
}

function exemptionFor(policy, rel) {
  for (const e of policy.exempt) {
    if (!e.path || !e.because) continue;
    const pat = e.path.replace(/^\.\//, '').replace(/\/$/, '');
    if (rel === pat || rel.startsWith(`${pat}/`)) return e;
    if (/[*?]/.test(pat) && new RegExp(`^${globToRe(pat)}$`).test(rel)) return e;
  }
  return null;
}

// The repository's name, which owner exemptions are keyed by: a linked worktree
// (<repo>-wt/<branch>) is named after the repository it belongs to, never its own directory.
function repoName(repo) {
  const dotGit = join(repo, '.git');
  let st;
  try { st = statSync(dotGit); } catch { return basename(repo); }
  if (!st.isFile()) return basename(repo);
  const m = /^gitdir:\s*(.+)$/m.exec(safeRead(dotGit));
  if (!m) return basename(repo);
  // <main>/.git/worktrees/<id> -> <main>
  const gitdir = resolve(repo, m[1].trim());
  const common = /\/\.git\/worktrees\/[^/]+$/.test(gitdir) ? dirname(dirname(dirname(gitdir))) : null;
  return common ? basename(common) : basename(repo);
}

// ---------------------------------------------------------------------------------------------
// The scan

function scan(repoArg) {
  const repo = realpathSync(repoArg);
  const files = walk(repo);
  const fileSet = new Set(files);
  const cache = new Map();
  const stripped = new Map();
  const raw = (rel) => {
    if (!cache.has(rel)) cache.set(rel, safeRead(join(repo, rel)));
    return cache.get(rel);
  };
  const text = (rel) => {
    if (!stripped.has(rel)) stripped.set(rel, stripComments(rel, raw(rel)));
    return stripped.get(rel);
  };
  const has = (rel) => fileSet.has(rel);
  const findings = [];
  const notices = [];
  const add = (list, signal, path, evidence, remedy, extra = {}) => {
    list.push({ signal, path, evidence, remedy, ...extra });
  };
  const policy = readPolicy(repo);

  // dependencies: every package.json, every mix.exs
  const deps = new Map(); // name -> {path, version}
  for (const rel of files.filter((f) => /(^|\/)package\.json$/.test(f))) {
    let j;
    try { j = JSON.parse(raw(rel)); } catch { continue; }
    for (const k of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [name, version] of Object.entries(j[k] || {})) {
        if (!deps.has(name)) deps.set(name, { path: rel, version: String(version) });
      }
    }
  }
  const hex = new Map();
  for (const rel of files.filter((f) => /(^|\/)mix\.exs$/.test(f))) {
    for (const m of text(rel).matchAll(/\{\s*:(\w+)\s*,/g)) {
      if (!hex.has(m[1])) hex.set(m[1], { path: rel });
    }
  }

  // S0 has a UI
  const s0 = [];
  // UI manifests: the root and assets/ ones, every declared workspace, and every nested app
  // manifest (outside examples/fixtures/tests/vendor/docs) whose own subtree holds markup
  const wsGlobs = [];
  try {
    const w = JSON.parse(raw('package.json') || '{}').workspaces;
    wsGlobs.push(...(Array.isArray(w) ? w : (w && w.packages) || []));
  } catch { /* not JSON */ }
  if (has('pnpm-workspace.yaml')) {
    for (const m of text('pnpm-workspace.yaml').matchAll(/^\s*-\s*['"]?([^'"\s#]+)/gm)) wsGlobs.push(m[1]);
  }
  const wsRes = wsGlobs.map((g) => new RegExp(`^${globToRe(`${g.replace(/^\.\/|\/$/g, '')}/package.json`)}$`));
  const NOT_APP = /(^|\/)(examples?|fixtures?|tests?|__tests__|spec|vendor|docs|deps|priv|node_modules)\//;
  const markupIn = (dir) => files.some((f) => f.startsWith(`${dir}/`)
    && /\.(html?|heex|jsx|tsx|vue|svelte)$/.test(f));
  const uiManifests = ['package.json', 'assets/package.json'].filter(has).concat(
    files.filter((f) => /\/package\.json$/.test(f) && f !== 'assets/package.json')
      .filter((f) => wsRes.some((re) => re.test(f))
        || (!NOT_APP.test(f) && markupIn(f.slice(0, -'/package.json'.length)))));
  for (const rel of uiManifests) {
    let j = {};
    try { j = JSON.parse(raw(rel)); } catch { /* not JSON */ }
    const names = Object.keys({ ...j.dependencies, ...j.devDependencies, ...j.peerDependencies });
    const ui = names.filter((n) => /^(tailwindcss|@tailwindcss\/.+|react|next|vue|svelte)$/.test(n)
      || /^flowbite/.test(n));
    if (ui.length) s0.push(`${rel}: ${ui.join(', ')}`);
  }
  for (const rel of files.filter((f) => /(^|\/)mix\.exs$/.test(f))) {
    if (/\bphoenix_live_view\b/.test(text(rel))) s0.push(`${rel}: phoenix_live_view`);
  }
  const heex = files.filter((f) => f.endsWith('.heex'));
  if (heex.length) s0.push(`${heex.length} *.heex file(s), e.g. ${heex[0]}`);
  const tpl = files.filter((f) => /(^|\/)templates\/(.+\/)?[^/]+\.html$/.test(f));
  if (tpl.length) s0.push(`${tpl.length} templates/*.html file(s), e.g. ${tpl[0]}`);
  for (const rel of files.filter((f) => /(^|\/)app\/layout\.(tsx|jsx)$/.test(f))) s0.push(rel);
  // published pages: whatever a Pages deploy or a build/deploy script ships is a UI, generated or not.
  // Directories come from upload-pages-artifact `path:` in the workflows, the directories a
  // deploy/build/publish script, justfile or Makefile copies, and the conventional site roots; a
  // root index.html always counts. Render canvases and artwork leave through policy exemptions.
  const workflowText = files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f)).map(text).join('\n');
  const scriptText = files.filter((f) => /(^|\/)(deploy|publish|build|release)[\w.-]*\.(sh|m?js|ts|py)$|(^|\/)(justfile|Makefile)$/i.test(f))
    .map(text).join('\n');
  const publishDirs = new Set(['site', 'www', 'public']);
  for (const m of workflowText.matchAll(/upload-pages-artifact[\s\S]{0,400}?path:\s*['"]?([^\s'"#]+)/g)) {
    publishDirs.add(m[1].replace(/^\.\//, '').replace(/\/$/, ''));
  }
  for (const m of scriptText.matchAll(/(?:rsync|cp|scp|publish_dir|deploy)\b[^\n]*?\s\.?\/?([\w.-]+)\/(?:\*|\s|$)/g)) {
    if (!/^(node_modules|deps|_build|tmp|\.git)$/.test(m[1])) publishDirs.add(m[1]);
  }
  if (files.some((f) => /^docs\/(CNAME|\.nojekyll)$/.test(f)) || /path:\s*['"]?\.?\/?docs\b/.test(workflowText)) publishDirs.add('docs');
  // a single-file static app (src/index.html, app/index.html, web/index.html) is a UI too
  const appEntry = (f) => /^(src|app|web|client|ui)\/index\.html?$/.test(f);
  const published = files.filter((f) => /\.html?$/.test(f) && !SKIP_PATHS.some((re) => re.test(f))
    && (f === 'index.html' || appEntry(f) || [...publishDirs].some((d) => d === '.' || f.startsWith(`${d}/`))));
  if (published.length) {
    s0.push(`${published.length} published page(s) (${[...publishDirs].filter((d) => published.some((f) => f.startsWith(`${d}/`))).concat(published.includes('index.html') ? ['index.html'] : []).join(', ')}), e.g. ${published[0]}`);
  }
  if (!s0.length) {
    // S0 is exact; what it leaves out is reported, so a vacuous pass is never a silent one
    const nested = files.filter((f) => /\/package\.json$/.test(f) && !uiManifests.includes(f))
      .filter((f) => /"(tailwindcss|react|next|vue|svelte|flowbite[\w-]*)"\s*:/.test(raw(f)));
    const pages = files.filter((f) => /\.(html?|jsx|tsx|vue|svelte)$/.test(f));
    if (nested.length || pages.length) {
      add(notices, 'S0', nested[0] || pages[0], 'not a UI by S0, which reads package.json, assets/package.json, '
        + 'workspace and app manifests outside examples/fixtures/tests/vendor/docs, mix.exs, *.heex, templates/*.html and app/layout.tsx; but '
        + [nested.length && `${nested.length} nested package.json with UI deps (${nested[0]})`,
          pages.length && `${pages.length} page/component file(s) (${pages[0]})`]
          .filter(Boolean).join(' and '),
      'if this is a product UI, it owes S1-S5: move or declare it so S0 sees it');
    }
    return { repo: repoName(repo), path: repo, ui: false, s0, findings, notices, exempted: [],
      policyErrors: policy.errors, ok: policy.errors.length === 0 };
  }

  const markup = files.filter((f) => TEMPLATE_EXT.test(f) || JSX_EXT.test(f)
    || (f.endsWith('.ex') && /~H"""|~H"|~F"""/.test(raw(f))));
  const scripts = files.filter((f) => JS_EXT.test(f));
  const styles = files.filter((f) => CSS_EXT.test(f));
  const reactish = deps.has('react') || deps.has('next');
  const flowbiteDep = deps.get(reactish ? 'flowbite-react' : 'flowbite')
    || (reactish ? null : deps.get('flowbite-react'));
  const uiPackage = reactish ? (deps.get('next') || deps.get('react')).path
    : ['assets/package.json', 'package.json'].find(has) || uiManifests[0] || 'assets/package.json';

  // S1 dependency
  if (!flowbiteDep) {
    const want = reactish ? 'flowbite-react' : 'flowbite';
    const plain = reactish && deps.get('flowbite');
    add(findings, 'S1', uiPackage, plain
      ? `React/Next app (${deps.has('next') ? 'next' : 'react'}) declares flowbite but not `
        + 'flowbite-react'
      : `no package.json declares ${want}`
        + (has(uiPackage) ? '' : ` (there is no ${uiPackage})`),
    `add ${want} to ${uiPackage} (yarn add ${want}) and build it with the app`);
  }

  // S1 version pairing: flowbite 3+ is written for Tailwind 4 (its plugin builds base styles on
  // CSS variables that only a Tailwind 4 @theme defines), and flowbite 2.x for Tailwind 3. A
  // mismatched pair builds, passes every other signal, and renders form controls unstyled.
  const major = (v) => { const m = /(\d+)/.exec(String(v || '')); return m ? Number(m[1]) : null; };
  const fbMajor = flowbiteDep && !reactish ? major(flowbiteDep.version) : null;
  const twDep = deps.get('tailwindcss');
  const cliTw = files.filter((f) => /(^|\/)config\/config\.exs$/.test(f))
    .map((f) => /config\s+:tailwind[\s\S]{0,200}?version:\s*"(\d+)/.exec(text(f)))
    .find(Boolean);
  const twMajor = twDep ? major(twDep.version) : (cliTw ? Number(cliTw[1]) : null);
  if (fbMajor !== null && twMajor !== null && (fbMajor >= 3) !== (twMajor >= 4)) {
    add(findings, 'S1', flowbiteDep.path, `flowbite ${flowbiteDep.version} with Tailwind `
      + `${twDep ? twDep.version : `${cliTw[1]}.x (mix tailwind CLI)`}: flowbite ${fbMajor} is `
      + `written for Tailwind ${fbMajor >= 3 ? '4' : '3'}`,
    twMajor >= 4 ? 'use flowbite ^4 with Tailwind 4' : 'pin flowbite ^2.5.2 for Tailwind 3 (or '
      + 'move the project to Tailwind 4 and flowbite ^4)');
  }

  // S2 plugin and source
  const cdnTailwind = [];
  const cdnFlowbite = [];
  const tagUrl = /<(script|link)\b[^>]*?\b(src|href)\s*=\s*\{?["'`](https?:)?\/\/([^"'`]+)["'`]/gi;
  for (const rel of markup) {
    const t = text(rel);
    for (const m of t.matchAll(tagUrl)) {
      const url = m[4];
      if (/^cdn\.tailwindcss\.com|@tailwindcss\/browser/.test(url)) {
        cdnTailwind.push({ rel, ev: `line ${lineOf(t, m.index)}: //${url}` });
      }
      if (/(^|[/@.])flowbite([@/.-]|$)/i.test(url)) {
        cdnFlowbite.push({ rel, ev: `line ${lineOf(t, m.index)}: //${url}` });
      }
    }
  }
  for (const c of cdnTailwind) {
    add(findings, 'S2', c.rel, `Tailwind Play CDN: ${c.ev}`,
      'build Tailwind (tailwindcss in the package, or the mix/standalone binary) instead of the '
      + 'Play CDN');
  }
  if (!flowbiteDep) {
    for (const c of cdnFlowbite) {
      add(findings, 'S2', c.rel, `CDN-only Flowbite: ${c.ev}`,
        'declare flowbite as a dependency and load it from the build, not from a CDN');
    }
  }
  const v4Entries = styles.filter((f) => /@import\s+(url\()?\s*["']tailwindcss["']/.test(text(f)));
  const v3Configs = files.filter((f) => /(^|\/)tailwind\.config\.(js|cjs|mjs|ts)$/.test(f));
  const checkV3 = (rel, via) => {
    const t = text(rel);
    const plugin = /require\(\s*["']flowbite\/plugin["']\s*\)|from\s+["']flowbite\/plugin["']/.test(t)
      || /flowbite(React)?\.plugin\(\)|from\s+["']flowbite-react\/(tailwind|plugin[^"']*)["']/.test(t);
    const content = /["'`][^"'`\n]*flowbite[^"'`\n]*\*[^"'`\n]*["'`]/.test(t)
      || /flowbite(React)?\.content\(\)/.test(t);
    const where = via ? `${rel} (via @config in ${via})` : rel;
    if (!plugin) {
      add(findings, 'S2', rel, `Tailwind v3 config ${where} does not register flowbite/plugin`,
        "add require('flowbite/plugin') to plugins");
    }
    if (!content) {
      add(findings, 'S2', rel, `Tailwind v3 config ${where} has no content glob on flowbite`,
        "add './node_modules/flowbite/**/*.js' (relative to the config) to content");
    }
  };
  for (const rel of v4Entries) {
    const t = text(rel);
    const cfg = t.match(/@config\s+["']([^"']+)["']/);
    if (cfg) {
      const target = posix.normalize(posix.join(posix.dirname(rel), cfg[1]));
      if (has(target)) { checkV3(target, rel); continue; }
    }
    if (!/@plugin\s+["'][^"']*flowbite(-react)?\/plugin[^"']*["']/.test(t)) {
      add(findings, 'S2', rel, 'Tailwind v4 entry without @plugin "flowbite/plugin"',
        'add @plugin "flowbite/plugin"; after @import "tailwindcss"');
    }
    if (!/@source\s+["'][^"']*flowbite[^"']*["']/.test(t)) {
      add(findings, 'S2', rel, 'Tailwind v4 entry without an @source on flowbite',
        'add @source "<relative path>/node_modules/flowbite"; so its classes are generated');
    }
  }
  if (!v4Entries.length) {
    const used = v3Configs.filter((f) => !/(^|\/)(examples?|docs?)\//.test(f));
    for (const rel of used) checkV3(rel);
    if (!used.length && !cdnTailwind.length) {
      add(findings, 'S2', uiPackage, 'no Tailwind build: neither a v4 entry (@import "tailwindcss") '
        + 'nor a tailwind.config.*', 'build Tailwind with the flowbite plugin and source');
    }
  }

  // S3 Flowbite JS
  const loads = [];
  const importRe = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)["']([^"']+)["']/g;
  for (const rel of new Set([...scripts, ...markup])) {
    const t = text(rel);
    for (const m of t.matchAll(importRe)) {
      const spec = m[1];
      if (/^flowbite(\/(?!plugin)[^"']*)?$|^flowbite-react(\/(?!tailwind|plugin)[^"']*)?$/.test(spec)
        || (/^[./]/.test(spec) && /(^|\/)flowbite(\.phoenix)?(\.min)?(\.m?js)?$/.test(spec))) {
        loads.push(`${rel}: ${spec}`);
      }
    }
    if (/<script\b[^>]*\bsrc\s*=\s*\{?[~p]*["'`][^"'`]*flowbite[^"'`]*\.js/i.test(t)) {
      loads.push(`${rel}: <script src=...flowbite...>`);
    }
    if (/\binitFlowbite\s*\(/.test(t)) loads.push(`${rel}: initFlowbite()`);
  }
  let usage = null;
  let usageFiles = 0;
  for (const rel of markup) {
    const t = text(rel);
    const m = t.match(FLOWBITE_ATTR);
    if (m) {
      usageFiles++;
      if (!usage) usage = { rel, ev: `line ${lineOf(t, m.index)}: ${m[0]}` };
    }
  }
  if (usage && !loads.length) {
    add(findings, 'S3', usage.rel, `${usageFiles} file(s) use Flowbite data attributes (first `
      + `${usage.ev}) but no file loads Flowbite JS`,
    reactish ? 'use the flowbite-react components' : "import 'flowbite' (Phoenix: "
      + "'flowbite/dist/flowbite.phoenix.js') in the app entry");
  }
  for (const rel of new Set([...scripts, ...markup])) {
    const t = text(rel);
    const m = t.match(REIMPL);
    if (m) {
      add(findings, 'S3', rel, `hand-written re-implementation of Flowbite behaviour, line `
        + `${lineOf(t, m.index)}: ${snippet(t, m.index)}`,
      'delete it and load Flowbite JS; drive components through its data attributes or API');
    }
  }

  // S4 no other kit
  const seen = new Set();
  const kitHit = (name, rel, evidence, notice = false) => {
    const kit = KITS.find((k) => k.names.test(name));
    if (!kit && !(notice && ALPINE.test(name))) return;
    const label = kit ? kit.kit : 'Alpine.js';
    const key = `${label}|${rel}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (kit) {
      add(findings, 'S4', rel, `${label}: ${evidence}`,
        `remove ${label}; use the Flowbite Pro component or block for the same element`);
    } else {
      add(notices, 'S4', rel, `Alpine.js (reported, not refused): ${evidence}`,
        'prefer Flowbite JS or LiveView JS commands for interactive components');
    }
  };
  const candidates = (spec) => {
    const url = /^(https?:)?\/\//.test(spec);
    const path = spec.replace(/^(https?:)?\/\/[^/]+/, '').replace(/[?#].*$/, '');
    const segs = path.split('/').filter(Boolean)
      .map((s) => s.replace(/(.)@[^/]*$/, '$1')
        .replace(/(\.bundle)?(\.min)?\.(m?js|cjs|css|scss|sass)$/, ''));
    if (!url && !/^[./~]/.test(spec)) {
      return segs.slice(0, 1); // a bare specifier: its package
    }
    if (!url && !/(^|\/)(vendor|node_modules|deps)\//.test(path) && !/\.(s?css)$/.test(spec)) {
      return [];
    }
    return segs;
  };
  for (const [name, d] of deps) kitHit(scoped(name), d.path, `dependency ${name}@${d.version}`, true);
  for (const [name, d] of hex) kitHit(name, d.path, `mix dependency :${name}`, true);
  const specRes = [importRe, /@(?:import|plugin|use|forward)\s+(?:url\()?\s*["']([^"']+)["']/g,
    /<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*\{?[~p]*["'`]([^"'`]+)["'`]/gi];
  for (const rel of new Set([...scripts, ...styles, ...markup])) {
    const t = text(rel);
    for (const re of specRes) {
      for (const m of t.matchAll(re)) {
        for (const c of candidates(m[1])) {
          kitHit(c, rel, `line ${lineOf(t, m.index)}: ${m[1]}`, true);
        }
      }
    }
  }
  for (const rel of files.filter((f) => /\.exs?$/.test(f) && !/(^|\/)mix\.exs$/.test(f))) {
    const t = text(rel);
    const m = t.match(/\b(use|import)\s+PetalComponents\b/);
    if (m) kitHit('petal_components', rel, `line ${lineOf(t, m.index)}: ${m[0]}`);
  }
  for (const rel of files.filter((f) => /(^|\/)components\.json$/.test(f))) {
    if (/ui\.shadcn\.com/.test(raw(rel))) kitHit('shadcn', rel, 'shadcn components.json');
  }

  // S5 Pro shell on each root layout
  const layouts = rootLayouts(files, text, has, policy);
  const moduleIndex = new Map();
  const fnIndex = new Map();
  for (const rel of files.filter((f) => f.endsWith('.ex'))) {
    const t = text(rel);
    for (const m of t.matchAll(/defmodule\s+([\w.]+)\s+do/g)) moduleIndex.set(m[1], rel);
    for (const m of t.matchAll(/\bdef\s+(\w+)\(\s*assigns\s*\)/g)) {
      if (!fnIndex.has(m[1])) fnIndex.set(m[1], []);
      fnIndex.get(m[1]).push(rel);
    }
  }
  const unionOf = (rel) => shellUnion(rel, files, text, has, moduleIndex, fnIndex);
  const roles = Object.fromEntries(Object.entries(PRO_ROLES).map(([role, pro]) =>
    [role, { pro, alias: [...(policy.roles[role] || []), ...FLOWBITE4_ROLES[role]] }]));
  const exempted = [];
  const appLayouts = [];
  for (const rel of layouts) {
    const ex = exemptionFor(policy, rel);
    const u = unionOf(rel);
    const shell = shellChecks(rel, u, roles, reactish);
    if (ex) {
      for (const f of shell) exempted.push({ ...f, because: ex.because });
      // `surface: none` declares a file that is no UI surface at all (a render canvas, a
      // generated report, a document already sent); a marketing page still owes its blocks
      const marketing = [];
      if (ex.surface === 'none') continue;
      if (!/<(nav|Navbar)\b/.test(u.text)) marketing.push('navbar');
      if (!/<(footer|Footer)\b/.test(u.text)) marketing.push('footer');
      if (marketing.length) {
        add(findings, 'S5', rel, `exempted as a landing/marketing page (${ex.because}) but it `
          + `has no ${marketing.join(' and no ')}`,
        'build it from the Pro marketing blocks: a navbar and a footer', { exemptable: false });
      }
    } else {
      appLayouts.push(rel);
      findings.push(...shell);
    }
  }
  if (appLayouts.length) {
    const crumb = markup.find((f) => /<nav\b[^>]*aria-label\s*=\s*\{?["'](Breadcrumb|Drobečková navigace|Drobečky)["']|<Breadcrumb\b/
      .test(text(f)));
    if (!crumb) {
      add(findings, 'S5', appLayouts[0], 'no app page has nav[aria-label="Breadcrumb"] (interim: '
        + `checked across all ${markup.length} markup files)`,
      'give each app page the Pro page header: <nav class="flex mb-5" aria-label="Breadcrumb">'
        + ' with the actions beside it');
    }
  }

  // exemptions apply to every signal, and are reported
  const kept = [];
  for (const f of findings) {
    const ex = f.exemptable === false ? null : exemptionFor(policy, f.path);
    delete f.exemptable;
    if (ex) exempted.push({ ...f, because: ex.because });
    else kept.push(f);
  }
  return { repo: repoName(repo), path: repo, ui: true, s0, layouts, findings: kept, notices,
    exempted, policyErrors: policy.errors, ok: kept.length === 0 && policy.errors.length === 0 };
}

function scoped(name) {
  return name.startsWith('@') ? name.split('/')[0] : name;
}

function rootLayouts(files, text, has, policy) {
  if (policy.layouts) return policy.layouts.filter(has);
  const out = [];
  for (const rel of files) {
    if (!(TEMPLATE_EXT.test(rel) || JSX_EXT.test(rel)) || NOT_A_LAYOUT.test(rel)) continue;
    const t = text(rel);
    if (!/<html[\s>]/i.test(t)) continue;
    const body = (t.match(/<body\b[^>]*>([\s\S]*)<\/body>/i) || [])[1];
    const mount = body !== undefined && body.replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '')
      .replace(/<div\b[^>]*>\s*(%sveltekit\.body%)?\s*<\/div>|%sveltekit\.body%/g, '').trim() === '';
    if (!mount) { out.push(rel); continue; }
    // an SPA mount point: the shell lives in the app's root component
    const dir = posix.dirname(rel) === '.' ? '' : `${posix.dirname(rel)}/`;
    const entry = ['src/routes/+layout.svelte', 'src/App.tsx', 'src/App.jsx', 'src/App.vue',
      'src/App.svelte', 'src/app.tsx', 'src/app.jsx'].map((f) => dir + f).find(has);
    out.push(entry || rel);
  }
  return [...new Set(out)];
}

// The text a root layout renders: the file, its layout siblings, and what it includes or calls.
function shellUnion(rel, files, text, has, moduleIndex, fnIndex) {
  const parts = new Set([rel]);
  const queue = [[rel, 0]];
  const push = (f, depth) => {
    if (f && has(f) && !parts.has(f) && parts.size < 60) { parts.add(f); queue.push([f, depth]); }
  };
  const dir = posix.dirname(rel);
  if (rel.endsWith('.heex') && basename(dir) === 'layouts') {
    for (const f of files) {
      if (posix.dirname(f) === dir && f.endsWith('.heex') && !/<html[\s>]/i.test(text(f))
        && !NOT_A_LAYOUT.test(f)) push(f, 1);
    }
    push(`${posix.dirname(dir)}/layouts.ex`, 1);
  }
  while (queue.length) {
    const [f, depth] = queue.shift();
    if (depth >= 3) continue;
    const t = text(f);
    for (const m of t.matchAll(/\{%-?\s*(?:include|extends|import|from)\s+["']([^"']+)["']/g)) {
      const root = f.includes('templates/') ? f.slice(0, f.indexOf('templates/') + 10) : '';
      push([root + m[1], posix.join(posix.dirname(f), m[1])].find(has), depth + 1);
    }
    if (/\.(heex|eex|ex)$/.test(f)) {
      // what a template renders: <Module.fn ...>, module={Module}, <.fn ...>
      const mods = [...t.matchAll(/<([A-Z]\w*(?:\.[A-Z]\w*)*)\.[a-z_]\w*\b/g),
        ...t.matchAll(/\bmodule=\{\s*([A-Z][\w.]*)\s*\}/g)];
      for (const m of mods) push(moduleIndex.get(m[1]), depth + 1);
      for (const m of t.matchAll(/<\.(\w+)\b/g)) {
        for (const g of (fnIndex.get(m[1]) || []).slice(0, 3)) push(g, depth + 1);
      }
    }
    if (JS_EXT.test(f)) {
      for (const m of t.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']((?:\.{1,2}|@|~)\/[^"']+)["']/g)) {
        const base = m[1].startsWith('.') ? posix.join(posix.dirname(f), m[1])
          : m[1].replace(/^[@~]\//, '');
        const tries = [base, `src/${base}`].flatMap((b) => ['', '.tsx', '.jsx', '.ts', '.js',
          '.vue', '.svelte', '/index.tsx', '/index.jsx', '/index.ts', '/index.js'].map((e) => b + e));
        push(tries.find(has), depth + 1);
      }
    }
  }
  return { files: [...parts], text: [...parts].map(text).join('\n') };
}

function shellChecks(rel, union, roles, reactish) {
  const out = [];
  const t = union.text;
  const via = union.files.length > 1 ? ` (read with ${union.files.length - 1} included file(s))` : '';
  const f = (evidence, remedy) => out.push({ signal: 'S5', path: rel, evidence: evidence + via, remedy });
  const classOf = (tag) => (tag.match(/\bclass(?:Name)?\s*=\s*\{?\s*\[?\s*["'`]([^"'`]*)["'`]/)
    || [])[1] || '';
  const navs = [...t.matchAll(/<(nav|header|Navbar)\b[^>]*>/g)].map((m) => m[0]);
  if (!navs.some((tag) => /(^|\s)fixed(\s|$)/.test(classOf(tag)))) {
    f(navs.length ? `${navs.length} nav/header element(s), none fixed` : 'no top nav',
      'adopt the Pro navbar: <nav class="fixed z-30 w-full bg-white border-b border-gray-200 '
      + 'dark:bg-gray-800 dark:border-gray-700">');
  }
  const asides = [...t.matchAll(/<aside\b[^>]*>/g)].map((m) => m[0]);
  const sidebar = asides.find((tag) => /aria-label\s*=\s*\{?["']Sidebar["']/.test(tag));
  if (reactish && !sidebar && /<Sidebar\b[^>]*aria-label/.test(t)) {
    // flowbite-react's Sidebar renders aside[aria-label]; its drawer is state, not data attributes
  } else if (!sidebar) {
    const labels = asides.map((tag) => (tag.match(/aria-label\s*=\s*\{?["']([^"']*)["']/) || [])[1])
      .filter(Boolean);
    f(asides.length ? `${asides.length} aside element(s), none with aria-label="Sidebar"`
      + (labels.length ? ` (found ${labels.map((l) => `"${l}"`).join(', ')})` : '')
      : 'no aside[aria-label="Sidebar"]',
    'adopt the Pro sidebar drawer: <aside id="sidebar" aria-label="Sidebar" ...> toggled by '
      + 'data-drawer-target and data-drawer-toggle');
  } else {
    const id = (sidebar.match(/\bid\s*=\s*\{?["']([^"']+)["']/) || [])[1];
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const missing = id ? ['data-drawer-target', 'data-drawer-toggle'].filter((a) =>
      !new RegExp(`${a}\\s*=\\s*\\{?["']${esc(id)}["']`).test(t)) : ['an id on the aside'];
    if (missing.length) {
      f(`aside[aria-label="Sidebar"]${id ? `#${id}` : ''} is not targeted by ${missing.join(' and ')}`,
        `add a toggle button with data-drawer-target="${id || 'sidebar'}" data-drawer-toggle=`
        + `"${id || 'sidebar'}"`);
    }
  }
  for (const [role, { pro, alias }] of Object.entries(roles)) {
    const present = (tok) => new RegExp(`(^|[\\s"'\`{\\[])${tok.replace(/[.*+?^${}()|[\]\\:/]/g,
      '\\$&')}(?=[\\s"'\`}\\]]|$)`, 'm').test(t);
    if (alias.some(present)) continue;
    const absent = pro.filter((tok) => !present(tok));
    if (absent.length) {
      f(`${role} role lacks ${absent.join(' and ')}`
        + (alias.length ? ` (and no alias ${alias.join(', ')})` : ''),
      `use the Pro ${role} role: ${pro.join(' ')}`
        + ' (or declare role aliases in design_kit.roles where a token rule applies)');
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Discovery (no repo arguments): owned main checkouts under ~/dev, read from .git/config.

function discover() {
  const root = join(homedir(), 'dev');
  const excluded = new Set(existsSync(join(HERE, 'excluded.txt'))
    ? safeRead(join(HERE, 'excluded.txt')).split('\n').map((l) => l.replace(/#.*/, '').trim())
      .filter(Boolean) : []);
  const out = [];
  const visit = (d, depth) => {
    let entries = [];
    try { entries = readdirSync(d); } catch { return; }
    for (const e of entries) {
      const p = join(d, e);
      let st;
      try { st = lstatSync(p); } catch { continue; }
      if (e.startsWith('.') || !st.isDirectory()) continue;
      const g = join(p, '.git');
      if (existsSync(g) && lstatSync(g).isDirectory()) out.push(p);
      else if (!existsSync(g) && depth < 1) visit(p, depth + 1);
    }
  };
  visit(root, 0);
  return out.filter((r) => /url\s*=\s*\S*(^|[/:])(korczis)\//m
    .test(safeRead(join(r, '.git/config'))) && !excluded.has(basename(r)));
}

// ---------------------------------------------------------------------------------------------
// Output

const repoArgs = ARGS.filter((a) => !a.startsWith('--'));
if (ARGS.includes('--help') || ARGS.includes('-h')) {
  console.log('usage: node verify.mjs [<repo>...] [--json] [--write-status]');
  process.exit(0);
}
const targets = repoArgs.length ? repoArgs.map((r) => resolve(r)) : discover();
const results = [];
for (const t of targets) {
  if (!existsSync(t) || !lstatSync(realpathSync(t)).isDirectory()) {
    console.error(`verify.mjs: not a directory: ${t}`);
    process.exit(2);
  }
  results.push(scan(t));
}

const bySignal = (list) => {
  const n = {};
  for (const f of list) n[f.signal] = (n[f.signal] || 0) + 1;
  return Object.entries(n).sort().map(([s, c]) => `${s} ${c}`).join(', ');
};

if (WRITE_STATUS) {
  // status.md is derived from this run: never edit it by hand.
  const ui = results.filter((r) => r.ui);
  const notes = existsSync(join(HERE, 'status-notes.md'))
    ? `\n${safeRead(join(HERE, 'status-notes.md'))}` : '';
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  writeFileSync(join(HERE, 'status.md'), ['# Flowbite Pro compliance', '',
    `Derived by \`verify.mjs --write-status\` on ${stamp}: ${ui.filter((r) => r.ok).length}/`
    + `${ui.length} repositories with a UI pass signals S1-S5. Do not edit by hand.`, '',
    '| Repository | Status | Findings by signal | Exempted |', '|---|---|---|---|',
    ...ui.map((r) => `| ${r.repo} | ${r.ok ? 'PASS' : 'FAIL'} | ${bySignal(r.findings)} | `
      + `${r.exempted.length || ''} |`)].join('\n') + '\n' + notes);
}

if (JSON_OUT) {
  console.log(JSON.stringify(results, null, 1));
} else {
  const PER_SIGNAL = 8;
  for (const r of results) {
    if (!r.ui) {
      console.log(`PASS  ${r.repo}  (no UI: S0 false, vacuous pass)`);
      for (const f of r.notices) console.log(`      notice  ${f.signal} ${f.path}: ${f.evidence}`);
      continue;
    }
    const verdict = r.policyErrors.length ? 'BAD ' : r.ok ? 'PASS' : 'FAIL';
    console.log(`${verdict}  ${r.repo}  ${r.findings.length} finding(s)`
      + (r.findings.length ? ` [${bySignal(r.findings)}]` : '')
      + (r.exempted.length ? `, ${r.exempted.length} exempted` : '')
      + (r.notices.length ? `, ${r.notices.length} notice(s)` : ''));
    console.log(`      S0  ${r.s0.join('; ')}`);
    for (const e of r.policyErrors) console.log(`      policy  ${e}`);
    const shown = {};
    for (const f of r.findings) {
      shown[f.signal] = (shown[f.signal] || 0) + 1;
      if (shown[f.signal] > PER_SIGNAL) continue;
      console.log(`      ${f.signal}  ${f.path}: ${f.evidence}\n          -> ${f.remedy}`);
    }
    for (const [s, n] of Object.entries(shown)) {
      if (n > PER_SIGNAL) console.log(`      ${s}  ... and ${n - PER_SIGNAL} more (--json for all)`);
    }
    for (const f of r.exempted) {
      console.log(`      exempt  ${f.signal} ${f.path}: ${f.evidence} (because ${f.because})`);
    }
    for (const f of r.notices) console.log(`      notice  ${f.signal} ${f.path}: ${f.evidence}`);
  }
  if (results.length > 1) {
    const ui = results.filter((r) => r.ui);
    console.log(`\n${ui.filter((r) => r.ok).length}/${ui.length} repositories with a UI pass; `
      + `${results.length - ui.length} have no UI.`);
  }
}
if (results.some((r) => r.policyErrors.length)) process.exit(2);
process.exit(results.some((r) => r.findings.length) ? 10 : 0);
// vendored-begin
// Vendored for rule fleet.public-surfaces-stay-modern; scripts/site-audit.mjs runs it.
// A trailer, not a header: the audit's usage text is lines 3-21 of this file. Never edit
// above it: a /evolve run copies the skill's file over the body and rewrites these lines;
// test/surface-gates.test.mjs proves the body (all above this trailer) by body-sha256.
// skill: flowbite-pro verify.mjs of 2026-12-15 (unversioned), copied 2026-12-16
// upstream-sha256: 6cb60721c64baba245167097bdb78fd7778f0649ce9570ba347bfd77661ff4ae
// patch: one line of discover(), unused here, keeps the owner's public account only
// body-sha256: 4268594807a710214ab8e3226b01113a70a5ec08804be1cdee8e918b55ac31bc
// vendored-end

// The capability existence matrix (fleet rule fleet.capability-exists-on-every-surface, project
// rule project.landing-is-derived): for every feature of the registry (.ai/repo/features/*.md),
// whether it is tested, documented, enforced, on the landing, deployed, explained, in the UI and
// reachable by API and MCP, each cell derived from evidence in the tree and never typed.
//
// A feature names its anchors under `## Evidence` (`- test: <step name or test_ name>`,
// `- doc: <phrase of README.md>`, `- explained: <text in src/>`, `- ui: <element id>`,
// `- api: <path of server/openapi.json>`, `- mcp: <tool of server/mcp.json>`, `- opens: <app
// query or landing anchor>`, `- example: <path of an example>`, one of those
// scripts/examples.mjs makes a page of, which the pages of both link, and `- module: <path>`, a module of
// proofs/registry.json that is the feature's own: its page shows the module's test and proof), and its rules in the front matter. Every anchor must resolve, so a
// renamed step or a removed control fails the gate rather than leaving a stale claim. The rest is
// read from the tree:
//   tested      an anchor names a step of test/*.cjs, a check of test/*.test.mjs or such a file
//               itself (test/<name>.test.mjs), or a #[test]
//               function of native/ (scripts/rust-coverage.sh runs them)
//   documented  an anchor is a phrase of README.md, and every `docs:` file exists
//   enforced    a blocking rule the feature names is named by .github/workflows/ci.yml, and one
//               of its tests runs in a CI job before the deploy
//   landing     the landing renders the feature's card with a link into the app (scripts/landing.mjs)
//   deployed    one of its browser steps runs against production (the job named "production")
//   explained   an anchor is text of the page's own source (src/*.html, src/**/*.js, site/templates/*.html)
//   ui          an anchor is an element id of src/*.html or site/templates/*.html that a browser test drives (#id)
//   api_mcp     an anchor is a path of server/openapi.json and another a tool of server/mcp.json
// A column that does not apply says why under `## Existence` (`- <column>: not applicable,
// <reason>`); every run lists those reasons.
//
// The gate refuses, ratcheted against scripts/existence-baseline.json (the gaps it tolerates):
// a gap the baseline does not list, a baseline entry that is no longer a gap (--shrink writes the
// smaller one), a baseline that grew against the base commit (EXISTENCE_BASE, else COVERAGE_BASE,
// else the merge base with origin/main), in CI a base it was given and cannot read, an anchor that resolves nowhere, a malformed record, a
// "not applicable" without a reason or with evidence after all.
//
//   node scripts/existence.mjs [--root <dir>] [--json <file>] [--shrink | --init]
//   exit 0 holds, 1 refused
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardsHtml } from './landing.mjs';
import { examplePaths } from './examples.mjs';
import { beside, listed } from './listed.mjs';
import { lost } from './surface-baseline.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = 'scripts/existence-baseline.json';
export const COLUMNS = ['tested', 'documented', 'enforced', 'landing', 'deployed', 'explained', 'ui',
  'api_mcp'];
export const LABELS = { tested: 'Tested', documented: 'Documented', enforced: 'Enforced',
  landing: 'Landing', deployed: 'Deployed', explained: 'Explained', ui: 'UI', api_mcp: 'API + MCP' };
const KEYS = ['test', 'doc', 'explained', 'ui', 'api', 'mcp', 'opens', 'example', 'module'];
const MODES = ['sim', 'live', 'demo'];

const read = (root, p) => readFileSync(join(root, p), 'utf8');
const lines = (text) => text.split('\n');
const list = (root, dir, re) => (existsSync(join(root, dir))
  ? beside(root, dir).filter((n) => re.test(n)).map((n) => `${dir}/${n}`) : []);

/** The folders in `dir`. */
const folders = (root, dir) => (existsSync(join(root, dir))
  ? [...new Set(listed(root, dir).filter((n) => n.includes('/')).map((n) => `${dir}/${n.split('/')[0]}`))] : []);

/** The front matter (one-line values and [a, b] lists) and the body's `- key: value` sections. */
export function parseFeature(text, path) {
  const errors = [];
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!m) return { path, meta: {}, sections: {}, errors: ['no front matter'] };
  const meta = {};
  for (const line of lines(m[1])) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    meta[kv[1]] = v.startsWith('[') ? v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean) : v;
  }
  const sections = {};
  let current = null;
  lines(m[2]).forEach((line) => {
    const h = /^## (.+)$/.exec(line);
    if (h) { current = h[1].trim(); sections[current] = []; return; }
    const item = /^- ([a-z_]+): (.+)$/.exec(line);
    if (current && item) sections[current].push([item[1], item[2].trim()]);
  });
  for (const k of ['id', 'title', 'headline', 'summary', 'status']) {
    if (!meta[k]) errors.push(`front matter has no ${k}`);
  }
  for (const [k] of sections.Evidence || []) {
    if (!KEYS.includes(k)) errors.push(`## Evidence: unknown key ${k} (one of ${KEYS.join(', ')})`);
  }
  const na = {};
  for (const [k, v] of sections.Existence || []) {
    const r = /^not applicable, (.{20,})$/.exec(v);
    if (!COLUMNS.includes(k)) errors.push(`## Existence: unknown column ${k}`);
    else if (!r) errors.push(`## Existence: ${k} needs "not applicable, <a reason of 20 characters or more>"`);
    else na[k] = r[1];
  }
  return { path, meta, sections, na, errors };
}

/** Every step of the browser tests, with the modes it runs in (from the `if (MODE ...)` around it). */
export function parseSteps(root, file) {
  const out = [];
  const open = []; // { indent, modes }
  const cond = (c) => {
    const eq = /^MODE === '(\w+)'$/.exec(c);
    if (eq) return [eq[1]];
    const ne = /^MODE !== '(\w+)'$/.exec(c);
    if (ne) return MODES.filter((x) => x !== ne[1]);
    return c === 'simulated' ? MODES.filter((x) => x !== 'live') : MODES;
  };
  lines(read(root, file)).forEach((text, i) => {
    const indent = text.length - text.trimStart().length;
    while (open.length && indent <= open[open.length - 1].indent && /^\s*\}/.test(text)) open.pop();
    const block = /^\s*if \((.+)\) \{\s*$/.exec(text);
    let modes = open.reduce((acc, o) => acc.filter((x) => o.modes.includes(x)), MODES);
    const s = /\bstep\((['`])((?:\\.|(?!\1).)*)\1/.exec(text);
    if (s) {
      const inline = /^\s*if \((.+?)\) await step\(/.exec(text);
      if (inline) modes = modes.filter((x) => cond(inline[1]).includes(x));
      out.push({ file, line: i + 1, name: s[2].replace(/\\(.)/g, '$1'), modes });
    }
    if (block) open.push({ indent, modes: cond(block[1]) });
  });
  return out;
}

/** The Node unit tests: every `check('<name>', ...)` of test/*.test.mjs, and each file itself. */
export function parseChecks(root, file) {
  const out = [{ file, line: 1, name: file, kind: 'node', modes: [], whole: true }];
  lines(read(root, file)).forEach((text, i) => {
    const c = /\bcheck\((['`])((?:\\.|(?!\1).)*)\1/.exec(text);
    if (c) out.push({ file, line: i + 1, name: c[2].replace(/\\(.)/g, '$1'), kind: 'node', modes: [] });
  });
  return out;
}

/** The workflow's jobs: which test scripts each runs, in which mode, and what it names. */
export function parseCi(root, file = '.github/workflows/ci.yml') {
  const jobs = [];
  if (!existsSync(join(root, file))) return { file, jobs, text: [] };
  const text = lines(read(root, file));
  let job = null;
  text.forEach((t, i) => {
    const j = /^ {2}([\w-]+):\s*$/.exec(t);
    if (j) { job = { id: j[1], name: j[1], runs: [], line: i + 1 }; jobs.push(job); return; }
    if (!job) return;
    const n = /^ {4}name:\s*(.+)$/.exec(t);
    if (n) job.name = n[1].trim();
    const run = /node (test\/[\w.-]+\.[cm]js)\b(.*)$/.exec(t);
    if (run) job.runs.push({ file: run[1], mode: (/--mode (\w+)/.exec(run[2]) || [])[1] || '*', line: i + 1 });
    if (/scripts\/rust-coverage\.sh/.test(t)) job.runs.push({ file: 'native', mode: '*', line: i + 1 });
  });
  return { file, jobs, text };
}

const runsIn = (job, step) => job.runs.some((r) => r.file === step.file
  && (r.mode === '*' || step.modes.includes(r.mode)));

/** The first line of `file` that contains `needle`, as evidence, or null. */
function find(root, file, needle) {
  if (!existsSync(join(root, file))) return null;
  const at = lines(read(root, file)).findIndex((l) => l.includes(needle));
  return at < 0 ? null : { file, line: at + 1, text: needle };
}

/** The rules of the tree by id: { file, line, blocking }. */
function rules(root) {
  const out = new Map();
  for (const n of listed(root, '.ai/repo/rules').filter((f) => f.endsWith('.md'))) {
    const p = `.ai/repo/rules/${n}`;
    const t = read(root, p);
    const id = /^id: (\S+)$/m.exec(t);
    if (id) out.set(id[1], { file: p, line: 1, blocking: /^class: blocking$/m.test(t) });
  }
  return out;
}

/** The registry, read and parsed. */
export function features(root = ROOT) {
  return list(root, '.ai/repo/features', /^[a-z][a-z0-9-]*\.md$/)
    .map((p) => parseFeature(read(root, p), p))
    .sort((a, b) => (Number(a.meta.weight) || 0) - (Number(b.meta.weight) || 0) || a.path.localeCompare(b.path));
}

/** The unit and server tests: the #[test] functions of native/. */
export function unitTests(root = ROOT) {
  const named = (file) => lines(read(root, file)).flatMap((t, i, all) => {
    const name = /^\s*#\[test\]/.test(all[i - 1] || '') && /^\s*fn (\w+)/.exec(t);
    return name ? [{ file, line: i + 1, name: name[1], modes: [] }] : [];
  });
  const crates = folders(root, 'native').filter((d) => d !== 'native/target');
  const rust = ['native', ...crates, ...crates.map((d) => `${d}/tests`)].flatMap((d) => list(root, d, /\.rs$/));
  return rust.flatMap(named);
}

/** The matrix: one row per stable feature, a cell per column, each with its evidence. */
export function matrix(root = ROOT) {
  const steps = list(root, 'test', /\.cjs$/).flatMap((f) => parseSteps(root, f));
  const checks = list(root, 'test', /\.test\.mjs$/).flatMap((f) => parseChecks(root, f));
  const units = unitTests(root);
  const ci = parseCi(root);
  const production = ci.jobs.filter((j) => /production/i.test(j.name));
  const before = ci.jobs.filter((j) => !production.includes(j));
  const ruleIds = rules(root);
  const sources = [...['src', ...folders(root, 'src')].flatMap((d) => list(root, d, /\.(html|js)$/)), ...list(root, 'site/templates', /\.html$/)];
  const tests = list(root, 'test', /\.(cjs|mjs|js)$/);
  const BLOCKS = 'native/profile/blocks.json';
  const drawn = new Set(existsSync(join(root, BLOCKS)) ? JSON.parse(read(root, BLOCKS)).blocks.flatMap((b) => Object.keys(b.parameters || {}).map((k) => `in-${k}`)) : []);
  const openapi = existsSync(join(root, 'server/openapi.json')) ? JSON.parse(read(root, 'server/openapi.json')) : { paths: {} };
  const mcp = existsSync(join(root, 'server/mcp.json')) ? JSON.parse(read(root, 'server/mcp.json')) : { tools: [] };
  const modules = existsSync(join(root, 'proofs/registry.json')) ? JSON.parse(read(root, 'proofs/registry.json')) : {};
  const examples = examplePaths(root);
  const all = features(root);
  const landing = cardsHtml(all.filter((f) => f.meta.status === 'stable'));
  const rows = [];
  // a record that is no feature at all is a finding, never a silence
  const errors = all.filter((f) => !['stable', 'draft', 'deprecated'].includes(f.meta.status))
    .map((f) => `${f.path}: ${[...f.errors, 'status is none of stable, draft, deprecated'].join('; ')}`);
  for (const f of all) {
    if (f.meta.status !== 'stable') continue;
    const errors = [...f.errors];
    const ev = (k) => (f.sections.Evidence || []).filter(([key]) => key === k).map(([, v]) => v);
    const cells = {};
    const resolve = (k, fn, what) => ev(k).map((a) => {
      const e = fn(a);
      if (!e) errors.push(`${k}: "${a}" ${what}`);
      return e;
    }).filter(Boolean);
    // tested
    const named = resolve('test', (a) => steps.find((s) => s.name.includes(a)) || units.find((t) => t.name === a)
      || checks.find((c) => (c.whole ? c.name === a : c.name.includes(a))),
      'names no step of test/*.cjs, no check or file of test/*.test.mjs and no #[test] of native/');
    cells.tested = { evidence: named.map(({ file, line, name }) => ({ file, line, text: name })) };
    // documented
    const docs = resolve('doc', (a) => find(root, 'README.md', a), 'is no phrase of README.md');
    for (const d of f.meta.docs || []) if (!d.endsWith('.md') || !existsSync(join(root, d))) errors.push(`docs: ${d} is no Markdown file here`);
    cells.documented = { evidence: docs };
    resolve('example', (a) => examples.has(a), 'is no example here (scripts/examples.mjs)');
    resolve('module', (a) => a in modules, 'is in no entry of proofs/registry.json');
    // enforced: a blocking rule CI names, and a test of it that CI runs before the deploy
    const named_rules = (f.meta.rules || []).map((id) => {
      const r = ruleIds.get(id);
      if (!r) errors.push(`rules: ${id} is no rule of .ai/repo/rules`);
      return r && r.blocking ? { id, ...r } : null;
    }).filter(Boolean);
    const inCi = named_rules.map((r) => find(root, ci.file, r.id)).filter(Boolean);
    // a browser step runs where a job runs its file in its mode, a Node check where its file runs,
    // a Rust test where the crates' tests run
    const runner = (s) => (s.modes.length ? s.file : s.kind === 'node' ? s.file : 'native');
    const ciRun = named.map((s) => {
      const job = before.find((j) => (s.modes.length ? runsIn(j, s) : j.runs.some((r) => r.file === runner(s))));
      if (!job) return null;
      const run = job.runs.find((r) => r.file === runner(s));
      return { file: ci.file, line: run.line, text: `${job.name}: ${s.name}` };
    }).filter(Boolean);
    cells.enforced = { evidence: inCi.length && ciRun.length ? [inCi[0], ciRun[0]] : [] };
    // landing
    const opens = ev('opens');
    cells.landing = { evidence: landing.includes(`id="feature-${f.meta.id}"`) && opens.length
      ? [{ file: 'index.html', line: 0, text: `#feature-${f.meta.id}` }] : [] };
    // deployed: a browser step that runs against production
    const prod = named.filter((s) => s.modes.length).map((s) => {
      const job = production.find((j) => runsIn(j, s));
      return job ? { file: s.file, line: s.line, text: `${job.name}: ${s.name}` } : null;
    }).filter(Boolean);
    cells.deployed = { evidence: prod };
    // explained
    cells.explained = { evidence: resolve('explained', (a) => sources.map((s) => find(root, s, a)).find(Boolean),
      'is no text of src/*.html, src/**/*.js or site/templates/*.html') };
    // ui: an element of the page a browser test drives
    cells.ui = { evidence: resolve('ui', (a) => {
      // a receiver's parameter has no element of its own in the page: src/profiles.js draws one, in-<name>,
      // for each parameter the receive blocks have
      const el = sources.filter((s) => s.endsWith('.html')).map((s) => find(root, s, `id="${a}"`)).find(Boolean)
        || (drawn.has(a) ? find(root, BLOCKS, `"${a.slice(3)}": {`) : null);
      const driven = tests.map((t) => find(root, t, `#${a}`)).find(Boolean);
      return el && driven ? el : null;
    }, 'is no element id of src/*.html or site/templates/*.html, and no parameter of a receive block, that a test in test/ drives') };
    // api and mcp
    const api = resolve('api', (a) => (openapi.paths[a] ? find(root, 'server/openapi.json', `"${a}"`) : null),
      'is no path of server/openapi.json');
    const tools = resolve('mcp', (a) => (mcp.tools.some((t) => t.name === a) ? find(root, 'server/mcp.json', `"name": "${a}"`) : null),
      'is no tool of server/mcp.json');
    cells.api_mcp = { evidence: api.length && tools.length ? [api[0], tools[0]] : [] };
    for (const c of COLUMNS) {
      const cell = cells[c];
      if (f.na[c] !== undefined) {
        if (cell.evidence.length) errors.push(`${c} is declared not applicable but has evidence: drop the declaration`);
        cells[c] = { state: 'na', reason: f.na[c], evidence: [] };
      } else cell.state = cell.evidence.length ? 'yes' : 'gap';
    }
    rows.push({ id: f.meta.id, path: f.path, title: f.meta.title, short: f.meta.short_title || f.meta.title,
      headline: f.meta.headline, opens: opens[0] || '', cells, errors });
  }
  return { columns: COLUMNS, labels: LABELS, rows, errors };
}

export const gapsOf = (m) => Object.fromEntries(m.rows
  .map((r) => [r.id, COLUMNS.filter((c) => r.cells[c].state === 'gap')]).filter(([, cs]) => cs.length));
const pairs = (gaps) => Object.entries(gaps).flatMap(([f, cs]) => cs.map((c) => `${f}:${c}`));

export function readBaseline(root = ROOT) {
  return existsSync(join(root, BASELINE)) ? JSON.parse(read(root, BASELINE)).gaps || {} : null;
}

/** The baseline at the base commit, or null when there is none (the gate's own first change). */
export function baseBaseline(root = ROOT, env = process.env) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const base = env.EXISTENCE_BASE || env.COVERAGE_BASE || git('merge-base', 'HEAD', 'origin/main').trim();
    return JSON.parse(git('show', `${base}:${BASELINE}`)).gaps || {};
  } catch {
    return null;
  }
}

/** The gate's findings on a matrix, its baseline and the baseline at the base commit. */
export function judge(m, baseline, before) {
  const findings = [];
  const now = new Set(pairs(gapsOf(m)));
  const listed = new Set(pairs(baseline || {}));
  findings.push(...m.errors);
  for (const r of m.rows) {
    for (const e of r.errors) findings.push(`${r.path}: ${e}`);
    for (const c of COLUMNS) {
      if (r.cells[c].state === 'gap' && !listed.has(`${r.id}:${c}`)) {
        findings.push(`${r.path}: ${c}: a new gap; give it its evidence under ## Evidence, or declare it `
          + 'not applicable with a reason under ## Existence');
      }
    }
  }
  for (const p of listed) {
    if (!now.has(p)) findings.push(`${BASELINE}: ${p} is no longer a gap; write the smaller baseline: node scripts/existence.mjs --shrink`);
  }
  if (before) {
    const was = new Set(pairs(before));
    for (const p of listed) if (!was.has(p)) findings.push(`${BASELINE}: ${p} was added: the baseline only shrinks`);
  }
  return findings;
}

export function writeBaseline(root, gaps) {
  const body = Object.entries(gaps).sort(([a], [b]) => a.localeCompare(b))
    .map(([id, cs]) => `    ${JSON.stringify(id)}: ${JSON.stringify(cs).replace(/,/g, ', ')}`);
  mkdirSync(dirname(join(root, BASELINE)), { recursive: true });
  writeFileSync(join(root, BASELINE), '{\n  "description": "The gaps of the existence matrix that '
    + 'scripts/existence.mjs tolerates, feature: [columns]. It only shrinks: pay a gap and run '
    + `node scripts/existence.mjs --shrink; never add one by hand.",\n  "gaps": {${body.length ? `\n${body.join(',\n')}\n  ` : ''}}\n}\n`);
}

/** The README's table: one row per feature, a cell per column linking to its first evidence. */
export function markdownTable(m, pages) {
  const head = `| Feature | ${COLUMNS.map((c) => LABELS[c]).join(' | ')} |`;
  const rule = `|---|${COLUMNS.map(() => ':-:').join('|')}|`;
  const cell = (r, c) => {
    const x = r.cells[c];
    if (x.state === 'na') return 'n/a';
    if (x.state === 'gap') return '**gap**';
    const e = x.evidence[0];
    return e.file === 'index.html' ? `[yes](${pages}${e.text})` : `[yes](${e.file})`;
  };
  return [head, rule, ...m.rows.map((r) => `| [${r.short}](${r.path}) | ${COLUMNS.map((c) => cell(r, c)).join(' | ')} |`)].join('\n');
}

function main(argv) {
  const at = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const root = at('--root') || ROOT;
  const m = matrix(root);
  if (at('--json')) writeFileSync(at('--json'), JSON.stringify(m));
  const baseline = readBaseline(root);
  if (argv.includes('--init')) {
    if (baseline) { console.error(`existence: ${BASELINE} exists; it only shrinks (--shrink)`); return 1; }
    writeBaseline(root, gapsOf(m));
    console.log(`existence: wrote ${BASELINE}`);
    return 0;
  }
  if (argv.includes('--shrink')) {
    const now = gapsOf(m);
    const kept = Object.fromEntries(Object.entries(baseline || {})
      .map(([id, cs]) => [id, cs.filter((c) => (now[id] || []).includes(c))]).filter(([, cs]) => cs.length));
    writeBaseline(root, kept);
    console.log(`existence: wrote ${BASELINE}`);
  }
  for (const r of m.rows) {
    for (const c of COLUMNS) if (r.cells[c].state === 'na') console.log(`not applicable: ${r.id} ${c}: ${r.cells[c].reason}`);
  }
  const findings = [lost(root, process.env, 'EXISTENCE_BASE') || [], judge(m, readBaseline(root), baseBaseline(root))].flat();
  for (const f of findings) console.error(`refused ${f}`);
  const count = (s) => m.rows.reduce((a, r) => a + COLUMNS.filter((c) => r.cells[c].state === s).length, 0);
  console.log(`existence: ${m.rows.length} feature(s), ${count('yes')} cell(s) hold, ${count('na')} not applicable, `
    + `${count('gap')} gap(s) in the baseline: ${findings.length} finding(s)`);
  return findings.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

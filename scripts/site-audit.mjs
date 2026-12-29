// The site gate (rule fleet.public-surfaces-stay-modern): the owner's site-audit, vendored in
// scripts/vendor/site-audit/, on the exact build CI deploys, served under the production path,
// and again on production after each deploy; judged against scripts/site-audit-baseline.json,
// which only shrinks (scripts/surface-baseline.mjs).
//
//   node scripts/site-audit.mjs                 dist/ served as Pages serves it, under /waveglass/
//   node scripts/site-audit.mjs --url <site>    a served site (production: the Verify job)
//     [--dist <dir>] [--baseline <file>] [--out <prefix>] [--chrome <exe>] [--audit <script>]
//
// It always runs with --axe, --repo (this checkout: flowbite-pro's verify.mjs, vendored beside
// the audit) and --site-url (package.json homepage). WAVEGLASS_DENYLIST, set on the maintainer's
// machine only, adds the NDA check; the audit names a hit by denylist line, never by its word.
// Exit: 0 every failing check is in the baseline and every entry still fails; 1 refused;
// 2 the audit could not run (no browser, no dist/, a bad flag).
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atBase, judge, readBaseline, report } from './surface-baseline.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = 'scripts/site-audit-baseline.json';
export const AUDIT = 'scripts/vendor/site-audit/site-audit.cjs';
const VERIFY = 'scripts/vendor/site-audit/verify.mjs';
const EXEMPT = 'scripts/site-audit-exempt.yaml';
const CHROMES = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: '/usr/bin/google-chrome',
};
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.wasm': 'application/wasm',
};

/** dist under basePath as GitHub Pages serves it: index.html of a directory, a slash added by a
 * redirect, else 404.html with status 404. Resolves to the listening server. */
export function serve(dist, basePath) {
  const root = resolve(dist);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file = null;
    if (url.pathname.startsWith(basePath)) {
      const p = join(root, decodeURIComponent(url.pathname.slice(basePath.length)));
      if (p.startsWith(root) && existsSync(p) && statSync(p).isDirectory()) {
        if (!url.pathname.endsWith('/')) {
          res.writeHead(301, { location: `${url.pathname}/${url.search}` });
          res.end();
          return;
        }
        file = existsSync(join(p, 'index.html')) ? join(p, 'index.html') : null;
      } else if (p.startsWith(root) && existsSync(p)) file = p;
    }
    const f = file || join(root, '404.html');
    res.writeHead(file ? 200 : 404, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

/** The audit's JSON as the gate judges it: { findings, judged, known }. A check that did
 * not pass contributes each evidence line as a finding (its summary when it has none); evidence
 * the audit cut short counts as one more finding only an entry for the whole check covers. */
export function measured(audit) {
  const findings = [];
  const judged = new Set();
  const known = new Set(audit.checks.map((c) => c.id));
  for (const c of audit.checks) {
    if (c.status === 'SKIP' || c.status === 'INFO') continue;
    judged.add(c.id);
    if (c.status === 'PASS') continue;
    const ev = c.evidence && c.evidence.length ? c.evidence : [`${c.status}: ${c.summary}`];
    for (const finding of new Set(ev)) findings.push({ check: c.id, finding });
    const hidden = (c.evidenceTotal || 0) - ev.length;
    if (hidden > 0) findings.push({ check: c.id, finding: `${hidden} more finding(s) the audit did not print` });
  }
  const incomplete = audit.summary && audit.summary.incomplete
    ? [{ check: 'site-audit.complete', finding: `the run was cut short: ${audit.summary.budgetCut.join('; ')}` }] : [];
  return { findings: [...findings, ...incomplete], judged, known };
}

/** HOME for the audit: its flowbite.verify-mjs check runs ~/.claude/skills/flowbite-pro/
 * verify.mjs, so a temporary HOME holds the vendored copy there, and this repository's exemptions
 * beside it, on every machine alike. */
function auditHome() {
  const home = mkdtempSync(join(tmpdir(), 'site-audit-home-'));
  const skill = join(home, '.claude/skills/flowbite-pro');
  mkdirSync(skill, { recursive: true });
  copyFileSync(join(ROOT, VERIFY), join(skill, 'verify.mjs'));
  copyFileSync(join(ROOT, EXEMPT), join(skill, 'exempt.yaml'));
  return home;
}

export async function main(argv, env = process.env) {
  const at = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const root = resolve(at('--root', ROOT));
  const site = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage;
  const basePath = new URL(site).pathname;
  const dist = resolve(root, at('--dist', 'dist'));
  const out = resolve(root, at('--out', 'test/.out/site-audit'));
  const chrome = at('--chrome', env.CHROME || CHROMES[process.platform]);
  const file = at('--baseline', BASELINE);
  let url = at('--url', null);
  let server = null;
  if (!url) {
    if (!existsSync(join(dist, 'index.html'))) {
      console.error(`site-audit: no ${dist}/index.html: build it first (node scripts/build.mjs)`);
      return 2;
    }
    server = await serve(dist, basePath);
    url = `http://127.0.0.1:${server.address().port}${basePath}`;
  }
  mkdirSync(dirname(out), { recursive: true });
  rmSync(`${out}.json`, { force: true });
  const home = auditHome();
  const args = [resolve(at('--audit', join(ROOT, AUDIT))), url, '--site-url', site, '--axe',
    '--node-modules', join(root, 'node_modules'), '--repo', root, '--chromium', chrome,
    '--json', `${out}.json`, '--txt', `${out}.txt`];
  if (env.WAVEGLASS_DENYLIST) args.push('--denylist', env.WAVEGLASS_DENYLIST);
  console.log(`site-audit: ${url} as ${site}`);
  // Asynchronous: the server above answers the audit from this process.
  const run = await new Promise((ok) => {
    spawn(process.execPath, ['--require', join(ROOT, 'test/nobody-waits.cjs'), ...args], { cwd: root, env: { ...env, HOME: home }, stdio: 'inherit' })
      .on('close', (code) => ok(code));
  });
  if (server) server.close();
  rmSync(home, { recursive: true, force: true });
  if (run === 2 || !existsSync(`${out}.json`)) {
    console.error(`site-audit: the audit could not run (exit ${run}); see its message above`);
    return 2;
  }
  const audit = JSON.parse(readFileSync(`${out}.json`, 'utf8'));
  const { findings, judged, known } = measured(audit);
  const { entries, errors } = readBaseline(root, file);
  const base = atBase(root, file, AUDIT, env);
  const verdict = judge({ findings, judged, known, entries, errors: [...errors, ...base.errors], before: base.entries, sourceAtBase: base.source,
    file });
  return report('site-audit', verdict, base.note);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}

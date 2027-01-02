// The surface gates refuse what they must (rule fleet.public-surfaces-stay-modern): the baseline
// refuses an unlisted failure, a stale entry and a grown baseline; the site gate judges what the
// audit measured, on a fixture audit and once on the real vendored audit in Chrome; the Markdown
// gate finds a broken link, anchor and heading level; the hooks select the gates gates.yaml
// declares; the vendored files are the skill's.
//
//   NODE_V8_COVERAGE=<dir> node test/surface-gates.test.mjs   exit 0 every case held, 1 not
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atBase, baseCommit, judge, parseBaseline, readBaseline, report } from '../scripts/surface-baseline.mjs';
import * as site from '../scripts/site-audit.mjs';
import { beside, listed } from '../scripts/listed.mjs';
import * as md from '../scripts/markdown.mjs';
import * as python from '../scripts/python.mjs';
import * as hook from '../scripts/surface-hook.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'wg-surface-'));
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.stack}`); }
};
const quiet = async (fn) => {
  const { log, error } = console;
  const lines = [];
  console.log = (...a) => lines.push(a.join(' '));
  console.error = (...a) => lines.push(a.join(' '));
  try { return { value: await fn(), lines }; } finally { Object.assign(console, { log, error }); }
};
let n = 0;
const fixture = (files) => {
  const dir = join(tmp, `f${++n}`);
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  return dir;
};
const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t',
  '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, encoding: 'utf8' }).trim();
const repo = (files) => {
  const dir = fixture(files);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  return dir;
};
const entry = (check, finding, more = {}) => ({ check, ...(finding ? { finding } : {}), reason: 'r', issue: 'i', ...more });
const baseline = (entries) => `${JSON.stringify({ description: 'd', entries }, null, 2)}\n`;

// ---------------------------------------------------------------------------------------------
// The baseline

await check('a malformed baseline is refused, entry by entry', () => {
  assert.match(parseBaseline('{', 'b.json').errors[0], /b\.json is not JSON/);
  assert.match(parseBaseline('{}', 'b.json').errors[0], /no "entries" list/);
  const { errors, entries } = parseBaseline(JSON.stringify({ entries: [
    {}, { check: 'a', finding: ' ', reason: 'r', issue: 'i' }, { check: 'b' },
    entry('c', 'x'), entry('c', 'x')] }), 'b.json');
  assert.equal(entries.length, 4);
  assert.deepEqual(errors.map((e) => e.replace(/^b\.json entry \d+ /, '')), [
    'names no check', '(a): an empty finding', '(b (every finding)): no reason',
    '(b (every finding)): no issue that will fix it', '(c: x): listed twice']);
});

await check('a missing baseline refuses every failing check', () => {
  const dir = fixture({ 'b.json': baseline([entry('a', 'x')]) });
  assert.match(readBaseline(dir, 'none.json').errors[0], /none\.json is missing/);
  assert.deepEqual(readBaseline(dir, 'b.json'), { entries: [entry('a', 'x')], errors: [] });
});

await check('an unlisted failure, a stale entry and a grown baseline are refused', () => {
  const findings = [{ check: 'a', finding: 'x' }, { check: 'a', finding: 'y' }, { check: 'b', finding: 'z' }];
  const judged = new Set(['a', 'b', 'c']);
  const v = judge({ findings, judged, entries: [entry('a', 'x'), entry('c', 'gone')], before: [entry('a', 'x')],
    sourceAtBase: "'a' 'b' 'c'", file: 'b.json' });
  assert.deepEqual(v.refusals, [
    'unlisted: a: y (fix it: b.json only shrinks)',
    'unlisted: b: z (fix it: b.json only shrinks)',
    'stale: c: gone no longer fails: remove the entry from b.json',
    'grown: c: gone is not in b.json at the base: the baseline only shrinks']);
  assert.deepEqual(v.tolerated, [{ check: 'a', finding: 'x', issue: 'i' }]);
  const gone = judge({ findings: [], judged: new Set(), known: new Set(['s']), entries: [entry('s'), entry('v', 'x')], file: 'b.json' });
  assert.deepEqual(gone.refusals, ['stale: v: x: this run has no check v: remove the entry from b.json']);
  assert.deepEqual(gone.unjudged, [entry('s')]);
});

await check('a whole-check entry, a skipped check, a new check and a seeding change hold', () => {
  const findings = [{ check: 'a', finding: 'x' }, { check: 'a', finding: 'y' }, { check: 'n', finding: 'q' }];
  const entries = [entry('a'), entry('s', 'skipped'), entry('n', 'q')];
  const known = new Set(['a', 'n', 's']);
  const v = judge({ findings, judged: new Set(['a', 'n']), known, entries, before: [entry('a'), entry('s', 'skipped')],
    sourceAtBase: "'a' 's'", file: 'b.json' });
  assert.deepEqual(v.refusals, []);
  assert.deepEqual(v.unjudged, [entry('s', 'skipped')]);
  assert.equal(judge({ findings, judged: new Set(['a', 'n']), known, entries, file: 'b.json' }).refusals.length, 0);
});

await check('the report prints every verdict and exits 1 on a refusal', async () => {
  const pass = await quiet(() => report('g', { refusals: [], tolerated: [{ check: 'a', finding: 'x', issue: 'i' }],
    unjudged: [entry('s')] }, 'seeded'));
  assert.equal(pass.value, 0);
  assert.deepEqual(pass.lines, ['g: tolerated a: x [i]', 'g: not judged by this run s (every finding)', 'g: seeded',
    'g: 1 finding(s) in the baseline, 0 refusal(s)']);
  const fail = await quiet(() => report('g', { refusals: ['r'], tolerated: [], unjudged: [] }));
  assert.equal(fail.value, 1);
  assert.deepEqual(fail.lines, ['g: refused r', 'g: 0 finding(s) in the baseline, 1 refusal(s)']);
});

await check('the base commit is read from the environment, else the merge base, else none', () => {
  const dir = repo({ 'gate.js': "'a'\n" });
  const first = git(dir, 'rev-parse', 'HEAD');
  assert.equal(baseCommit(dir, { SURFACE_BASE: first }), first);
  assert.equal(baseCommit(dir, { SURFACE_BASE: '0'.repeat(40), COVERAGE_BASE: first }), first);
  assert.equal(baseCommit(dir, {}), null); // no origin/main in this clone
  git(dir, 'update-ref', 'refs/remotes/origin/main', first);
  assert.equal(baseCommit(dir, {}), first);
  const seeded = atBase(dir, 'b.json', 'gate.js', { SURFACE_BASE: first });
  assert.deepEqual([seeded.entries, seeded.source], [null, "'a'\n"]);
  assert.match(seeded.note, /no b\.json at the base [0-9a-f]{12}: this change seeds it/);
  writeFileSync(join(dir, 'b.json'), baseline([entry('a', 'x')]));
  git(dir, 'add', 'b.json');
  git(dir, 'commit', '-q', '-m', 'baseline');
  const head = git(dir, 'rev-parse', 'HEAD');
  const read = atBase(dir, 'b.json', 'gate.js', { SURFACE_BASE: head });
  assert.deepEqual(read.entries, [entry('a', 'x')]);
  assert.match(read.note, /growth judged against/);
  assert.match(atBase(fixture({}), 'b.json', 'gate.js', {}).note, /no base commit readable/);
  // in CI a base that was given and is not there refuses: no other one would be right (a push that rewrote main)
  const lost = { CI: 'true', SURFACE_BASE: '1'.repeat(40) };
  assert.equal(baseCommit(dir, lost), null);
  assert.match(atBase(dir, 'b.json', 'gate.js', lost).errors.join(), /^the base 1{40} is not in this checkout, so nothing can be compared/);
  assert.deepEqual([baseCommit(dir, { SURFACE_BASE: lost.SURFACE_BASE }), atBase(dir, 'b.json', 'gate.js', { SURFACE_BASE: lost.SURFACE_BASE }).errors], [first, []], 'at home the merge base will do');
  // a run by hand is given none: it says that it compared nothing
  assert.match(atBase(dir, 'b.json', 'gate.js', { CI: 'true', SURFACE_BASE: head }).note, /, which is HEAD itself: no commit was compared$/);
});

// ---------------------------------------------------------------------------------------------
// The site gate

await check('dist/ is served as GitHub Pages serves it', async () => {
  const dist = join(fixture({ 'd/index.html': 'home', 'd/a/index.html': 'a', 'd/b/x.txt': 'x', 'd/404.html': 'nf',
    'd/s.css': 'css', 'd/f.bin': 'bin' }), 'd');
  const server = await site.serve(dist, '/p/');
  const at = (p) => fetch(`http://127.0.0.1:${server.address().port}${p}`, { redirect: 'manual' });
  try {
    const got = async (p) => { const r = await at(p); return [r.status, r.headers.get('content-type'), r.headers.get('location'), await r.text()]; };
    assert.deepEqual(await got('/p/'), [200, 'text/html; charset=utf-8', null, 'home']);
    assert.deepEqual(await got('/p/a/'), [200, 'text/html; charset=utf-8', null, 'a']);
    assert.deepEqual(await got('/p/a?q=1'), [301, null, '/p/a/?q=1', '']);
    assert.deepEqual(await got('/p/b/'), [404, 'text/html; charset=utf-8', null, 'nf']);
    assert.deepEqual(await got('/p/s.css'), [200, 'text/css', null, 'css']);
    assert.deepEqual(await got('/p/f.bin'), [200, 'application/octet-stream', null, 'bin']);
    assert.deepEqual(await got('/p/none/'), [404, 'text/html; charset=utf-8', null, 'nf']);
    assert.deepEqual(await got('/other/'), [404, 'text/html; charset=utf-8', null, 'nf']);
  } finally {
    server.close();
  }
});

await check("the audit's JSON becomes findings: evidence, a summary, cut evidence, a cut run", () => {
  const m = site.measured({ summary: { incomplete: true, budgetCut: ['crawl'] }, checks: [
    { id: 'p', status: 'PASS' }, { id: 's', status: 'SKIP' }, { id: 'i', status: 'INFO', evidence: ['e'] },
    { id: 'f', status: 'FAIL', evidence: ['a', 'a', 'b'], evidenceTotal: 5 },
    { id: 'e', status: 'ERROR', summary: 'broke', evidence: [] }] });
  assert.deepEqual([...m.judged], ['p', 'f', 'e']);
  assert.deepEqual([...m.known], ['p', 's', 'i', 'f', 'e']);
  assert.deepEqual(m.findings.map((f) => `${f.check}: ${f.finding}`), ['f: a', 'f: b',
    'f: 2 more finding(s) the audit did not print', 'e: ERROR: broke', 'site-audit.complete: the run was cut short: crawl']);
  assert.deepEqual(site.measured({ summary: {}, checks: [{ id: 'f', status: 'FAIL', summary: 's' }] }).findings,
    [{ check: 'f', finding: 'FAIL: s' }]);
});

// A stand-in for the audit: records how it was called, writes the JSON the case asks for.
const FAKE = join(tmp, 'fake-audit.cjs');
writeFileSync(FAKE, `const fs = require('node:fs');
const a = process.argv.slice(2);
const at = (n) => a[a.indexOf(n) + 1];
const verify = ['verify.mjs', 'exempt.yaml'].every((f) => fs.existsSync(process.env.HOME + '/.claude/skills/flowbite-pro/' + f));
fs.writeFileSync(process.env.FAKE_ARGS, JSON.stringify({ args: a, verify }));
const go = async () => {
  if (a[0].startsWith('http://127.0.0.1')) fs.appendFileSync(process.env.FAKE_ARGS, '\\n' + (await fetch(a[0])).status);
  if (process.env.FAKE_JSON) fs.writeFileSync(at('--json'), process.env.FAKE_JSON);
  process.exit(Number(process.env.FAKE_EXIT || 0));
};
go();
`);
const siteRoot = (entries) => fixture({ 'package.json': JSON.stringify({ homepage: 'https://example.org/fx/' }),
  'dist/index.html': '<!doctype html><title>fx</title>', 'dist/404.html': 'nf',
  'scripts/site-audit-baseline.json': baseline(entries) });
const audit = (checks) => JSON.stringify({ summary: {}, checks });
const runSite = (root, extra, env) => quiet(() => site.main(['--root', root, '--audit', FAKE, '--chrome', '/c',
  '--out', join(root, 'out/a'), ...extra], { FAKE_ARGS: join(root, 'args'), ...env }));

await check('the site gate passes the baseline, refuses outside it, and says why it could not run', async () => {
  const root = siteRoot([entry('f', 'x')]);
  const ok = await runSite(root, [], { FAKE_EXIT: '1', FAKE_JSON: audit([{ id: 'f', status: 'FAIL', evidence: ['x'] }]) });
  assert.equal(ok.value, 0, ok.lines.join('\n'));
  const [called, status] = readFileSync(join(root, 'args'), 'utf8').split('\n');
  const { args, verify } = JSON.parse(called);
  assert.equal(status, '200'); // the gate's own server answered the audit
  assert.equal(verify, true); // the vendored verify.mjs and the exemptions, where the audit looks for them
  assert.match(args[0], /^http:\/\/127\.0\.0\.1:\d+\/fx\/$/);
  assert.deepEqual(args.slice(1, 4), ['--site-url', 'https://example.org/fx/', '--axe']);
  assert.ok(args.includes('--repo') && args.includes('--chromium') && !args.includes('--denylist'));
  assert.ok(ok.lines.includes('site-audit: no base commit readable: growth is not judged'));

  const refused = await runSite(root, [], { FAKE_EXIT: '1', FAKE_JSON: audit([{ id: 'f', status: 'PASS' },
    { id: 'g', status: 'FAIL', evidence: ['y'] }]),
    WAVEGLASS_DENYLIST: '/d' });
  assert.equal(refused.value, 1);
  assert.ok(refused.lines.includes('site-audit: refused unlisted: g: y (fix it: scripts/site-audit-baseline.json only shrinks)'));
  assert.ok(refused.lines.includes('site-audit: refused stale: f: x no longer fails: remove the entry from scripts/site-audit-baseline.json'));
  assert.ok(JSON.parse(readFileSync(join(root, 'args'), 'utf8').split('\n')[0]).args.join(' ').endsWith('--denylist /d'));

  const prod = await runSite(root, ['--url', 'https://example.org/fx/'], { FAKE_JSON: audit([{ id: 'f', status: 'FAIL', evidence: ['x'] }]) });
  assert.equal(prod.value, 0);
  assert.equal(JSON.parse(readFileSync(join(root, 'args'), 'utf8')).args[0], 'https://example.org/fx/');

  const env = await runSite(root, [], { FAKE_EXIT: '2' });
  assert.equal(env.value, 2);
  assert.ok(env.lines.includes('site-audit: the audit could not run (exit 2); see its message above'));
  const nojson = await runSite(root, [], { FAKE_EXIT: '1' });
  assert.equal(nojson.value, 2);

  const nodist = await runSite(root, ['--dist', 'none'], {});
  assert.equal(nodist.value, 2);
  assert.match(nodist.lines[0], /no .*none\/index\.html: build it first/);
});

await check('the real vendored audit in Chrome refuses a planted regression (a page without a canonical)', async () => {
  const chrome = process.env.CHROME || { darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform]
    || '/usr/bin/google-chrome';
  const root = siteRoot([]);
  symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'));
  writeFileSync(join(root, 'dist/index.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width"><title>A planted page</title></head>'
    + '<body><h1>Planted</h1></body></html>');
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/site-audit.mjs'), '--root', root, '--chrome', chrome,
    '--out', join(root, 'out/real')], { encoding: 'utf8', env: { ...process.env, SURFACE_BASE: '' } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /site-audit: refused unlisted: seo\.canonical: /);
  const json = JSON.parse(readFileSync(join(root, 'out/real.json'), 'utf8'));
  assert.equal(json.checks.find((c) => c.id === 'seo.h1').status, 'PASS');
});

await check('an outage of the rendezvous is no error of a page, and every other console error is one', async () => {
  const chrome = process.env.CHROME || { darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform]
    || '/usr/bin/google-chrome';
  const { rendezvous } = JSON.parse(readFileSync(join(ROOT, 'server/remote.json'), 'utf8'));
  const root = siteRoot([]);
  symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'));
  // a browser that finds neither the rendezvous nor any other host but this one
  const cut = join(root, 'chrome');
  writeFileSync(cut, `#!/bin/sh\nexec "${chrome}" --host-resolver-rules='MAP * ~NOTFOUND, EXCLUDE 127.0.0.1' "$@"\n`, { mode: 0o755 });
  const errors = (script) => {
    writeFileSync(join(root, 'dist/index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A page</title></head><body><h1>A page</h1><script>${script}</script></body></html>`);
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/site-audit.mjs'), '--root', root, '--chrome', cut,
      '--out', join(root, 'out/gate')], { encoding: 'utf8', env: { ...process.env, SURFACE_BASE: '' } });
    const found = JSON.parse(readFileSync(join(root, 'out/gate.json'), 'utf8')).checks.find((c) => c.id === 'runtime.console');
    return [found.status, r.stderr.split('\n').filter((l) => l.includes('runtime.console')).length, (found.evidence || []).join(' ')];
  };
  const asks = `fetch('${rendezvous}/radios?').then((r) => r.json()).then((l) => { if (l.radios.length) throw new Error('somebody waits'); });`;
  assert.deepEqual(errors(asks), ['PASS', 0, '']);
  const [status, refused, said] = errors(`${asks} fetch('https://elsewhere.example/radios').catch(() => {}); console.error('planted');`);
  assert.equal(status, 'FAIL');
  assert.equal(refused, 2);
  assert.match(said, /planted/);
  assert.match(said, /ERR_NAME_NOT_RESOLVED/);
});

// ---------------------------------------------------------------------------------------------
// The vendored audit

await check('the vendored files are the skill\'s, byte for byte above their trailer', () => {
  for (const f of ['site-audit.cjs', 'verify.mjs']) {
    const text = readFileSync(join(ROOT, 'scripts/vendor/site-audit', f), 'utf8');
    const at = text.lastIndexOf('// vendored-begin\n');
    assert.ok(at > 0 && text.endsWith('// vendored-end\n'), `${f}: no trailer`);
    const field = (k) => (new RegExp(`^// ${k}: (.+)$`, 'm').exec(text.slice(at)) || [])[1];
    const body = createHash('sha256').update(text.slice(0, at)).digest('hex');
    assert.equal(body, field('body-sha256'), `${f}: the body was edited`);
    assert.match(field('upstream-sha256'), /^[0-9a-f]{64}$/);
    if (!field('patch')) assert.equal(field('body-sha256'), field('upstream-sha256'), `${f}: unpatched, yet not upstream`);
    assert.match(field('skill'), /copied \d{4}-\d{2}-\d{2}$/);
  }
  const audit = readFileSync(join(ROOT, site.AUDIT), 'utf8');
  const version = /^const VERSION = '([\d.]+)';$/m.exec(audit)[1];
  assert.match(audit, new RegExp(`^// skill: site-audit ${version.replace(/\./g, '\\.')} `, 'm'));
});

// ---------------------------------------------------------------------------------------------
// The Markdown gate

await check('anchors follow GitHub: text, lower case, no punctuation, repeats numbered, ids', () => {
  assert.equal(md.slug('The `site` bar: [Flowbite](x) _4_, *now* — snake_case!'), 'the-site-bar-flowbite-4-now--snake_case');
  assert.equal(md.slug('![logo](l.png) Über'), 'logo-über');
  const a = md.anchors('# A\n## A\n```\n# Not\n```\n<!--\n# Hidden\n-->\n### <a id="x"></a>B ##\n<span name=\'y\'>\n#\n');
  assert.deepEqual([...a], ['a', 'a-1', 'b', '', 'x', 'y']);
});

await check('links are read outside code and comments: inline, images, references, HTML', () => {
  const text = 'See [a](a.md) and ![i](<i m.png> "t") and [[n]](n.md#x) `[c](c.md)`\n'
    + '[r]: r.md\n<a href="h.md">h</a> <img src=\'g.svg\'>\n~~~\n[f](f.md)\n~~~\n<!-- [x](x.md) -->\n[e]()\n';
  assert.deepEqual(md.links(text).map((l) => `${l.line}:${l.dest}`), ['1:a.md', '1:i m.png', '1:n.md#x', '2:r.md', '3:h.md', '3:g.svg']);
});

await check('a broken link, a missing anchor and a skipped level are found; the rest holds', () => {
  const files = {
    'README.md': '# T\n### Skipped\n## Back\n[ok](docs/a.md#b-c) [dir](docs) [dir2](docs/) [root](/docs/a.md) [q](docs/a.md?x=1)\n'
      + '[self](#back) [ext](https://example.org/x) [mail](mailto:someone) [proto](//example.org) [py](s.py#L1)\n'
      + '[gone](gone.md) [up](../out.md) [noanchor](docs/a.md#zz) [selfbad](#nope) [dot](.)\n',
    'docs/a.md': '# A\n## B c\n', 's.py': '', 'notes.md': '[broken](none.md)\n#### skip\n',
  };
  const found = md.findings(Object.keys(files), (f) => files[f]);
  assert.deepEqual(found.map((f) => `${f.where} ${f.check} ${f.finding}`), [
    'README.md:2 markdown.heading README.md: "### Skipped" follows a level-1 heading',
    'README.md:6 markdown.link README.md: (gone.md) leads to no file of the repository',
    'README.md:6 markdown.link README.md: (../out.md) leads to no file of the repository',
    'README.md:6 markdown.anchor README.md: (docs/a.md#zz) no heading or id of docs/a.md is #zz',
    'README.md:6 markdown.anchor README.md: (#nope) no heading or id of README.md is #nope']);
});

await check('a file or a command a reader is told of must be there; history may name what is gone', () => {
  const files = {
    'native/server/main.rs': 'enum What {\n    /// about\n    Serve(Serve),\n    AdminKey(State),\n    #[command(external_subcommand)]\n    Ask(Vec<String>),\n}\n',
    'native/survey/lib.rs': 'Question { name: "survey", about: "" }',
    'README.md': '# T\nwaveglass tunes a radio. `server/old.py` and `server/native/waveglass serve`, `waveglass dance`\n```sh\nTOKEN=x waveglass admin-key\nserver/native/waveglass fly --x\nwaveglass survey\n```\n',
    'docs/guides/topology.json': '{"label": "Radio host: server/gone.rs", "about": "see https://a.example/server/x.py"}',
    'docs/consensus/old.md': '# O\n`server/old.py`\n', 'deploy/a.service': 'ExecStart=/opt/waveglass/server/native/waveglass jump\n',
  };
  const found = md.findings(Object.keys(files), (f) => files[f]).filter((f) => f.check === 'markdown.named').map((f) => `${f.where} ${f.finding.split(': ')[1]}`).sort();
  assert.deepEqual(found, ['README.md:2 names server/old.py, which is no file of the repository', 'README.md:2 runs waveglass dance, which is no command of it',
    'README.md:5 runs waveglass fly, which is no command of it', 'deploy/a.service:1 runs waveglass jump, which is no command of it',
    'docs/guides/topology.json:1 names server/gone.rs, which is no file of the repository'].sort());
});

// A small program with a tree around it, everything told: each test below takes one thing away or adds one.
const MAIN = String.raw`//! The program.
/// The program
struct Cli {
    #[command(subcommand)]
    what: What,
}
enum What {
    /// The page, "quoted", and a [bracket]
    #[command(after_help = "WAVEGLASS_KEY, WAVEGLASS_CODE  the \"secret\"\nnot a variable")]
    Serve(Serve),
    /// Reads a file
    Read {
        file: PathBuf, // the file, no doc
        /// How its samples lie
        #[arg(long)]
        format: Option<String /* text */>,
        #[command(flatten)]
        state: State,
    },
    /// The radios
    Radio {
        #[command(subcommand)]
        what: Manage,
    },
    /// One radio of serve
    #[command(hide = true)]
    Worker { id: String },
    /// A question
    #[command(external_subcommand)]
    Ask(Vec<String>),
}
const ASKED: &str = "WAVEGLASS_AT  where it asks";
struct Serve {
    /// The port
    #[arg(long, env = "WAVEGLASS_PORT", default_value_t = 8073)]
    port: u16,
    /// Where the beacon goes
    #[arg(long, env = "WAVEGLASS_TO", default_value_t = Ipv4Addr::BROADCAST)]
    to: Ipv4Addr,
    /// The port of the beacons
    #[arg(long, env = "WAVEGLASS_BEACON", default_value_t = discovery::PORT)]
    beacon_port: u16,
    /// A level
    #[arg(long, default_value_t = LEVEL)]
    level: u8,
    #[command(flatten)]
    state: State,
}
struct State {
    /// The folder | its place
    #[arg(long, env = "WAVEGLASS_STATE", default_value = "~/x")]
    state: PathBuf,
}
enum Manage {
    /// Adds one
    Add { id: String, #[arg(value_name = "KEY=VALUE")] settings: Vec<String>, #[arg(default_value = "20")] count: String },
    /// Lists them
    List,
}
`;
const TREE = {
  'native/server/main.rs': MAIN,
  'native/server/discovery.rs': 'pub const PORT: u16 = 8074;\nlet told = env("WAVEGLASS_OWN");\n// "WAVEGLASS_COMMENT"\n',
  'native/survey/lib.rs': 'Question { name: "survey", about: "What was seen. And more." }\nQuestion { name: "changes", about: "What is new." }',
  'native/server/tests/web.rs': '//! The server over sockets.\nstd::env::var("OWN_WRITE")',
  'server/openapi.json': JSON.stringify({ paths: { '/api/radios/{id}': { get: { summary: 'One radio', 'x-key': 'admin' } }, '/api/tune': { post: { summary: 'Tunes' } } } }),
  'server/mcp.json': JSON.stringify({ tools: [{ name: 'tune', description: 'Tunes. Shared.' },
    { name: 'survey', description: 'What was seen.', inputSchema: { properties: { from_mhz: { minimum: 0, maximum: 9, default: 0, description: 'Where it begins' }, limit: { minimum: 1, maximum: 5, default: 3, description: 'The most' } } } },
    { name: 'changes', description: 'What is new.', inputSchema: { properties: { limit: { minimum: 1, maximum: 5, default: 3, description: 'The most' }, state: { enum: ['any', 'gone'], default: 'any', description: 'Which' }, mhz: { minimum: 1, maximum: 9, description: 'The frequency' } } } }] }),
  'server/profiles.json': JSON.stringify({ profiles: { a: { id: 'p.wfm', aliases: ['wfm'], label: 'WFM', about: 'Broadcast' }, b: { id: 'p.look', label: 'Look', about: 'Only seen' } } }),
  'drivers/one.json': JSON.stringify({ label: 'Radio One', tested: true, gains: [{ label: 'Gain' }], switches: [{ label: 'Bias', powers_antenna: true }, { label: 'Amp' }] }),
  'drivers/two.json': JSON.stringify({ label: 'Radio Two' }),
  'drivers/sim.json': JSON.stringify({ label: 'Made up', tested: true, match: { driver: 'sim' } }),
  'scripts/run.mjs': '// Runs it. Then more.\n//   A=1 node scripts/run.mjs --all <x> \\\nprocess.env.CHROME; process.env.CI;\n',
  'scripts/lib.mjs': '// A part of it.\n',
  'scripts/proven.mjs': '// Runs what the registry names.\n',
  'scripts/ci.sh': '#!/bin/sh\n# CI calls it.\necho "${TRIES:-4} $WAVEGLASS_DENY"\n',
  'test/a.test.mjs': "// Proves a.\nimport { test } from 'node:test';\n",
  'test/b.cjs': '// Proves b.\n//   node test/b.cjs\n',
  'test/help.cjs': '// Helps.\n',
  'proofs/registry.json': '{ "src/a.js": { "test": "test/a.test.mjs" } }',
  'package.json': '{}',
  '.github/workflows/ci.yml': 'name: x\njobs:\n  # node test/b.cjs is elsewhere\n  all:\n    name: All of it\n    runs-on: x\n    steps:\n      - run: scripts/ci.sh && node scripts/proven.mjs\n  last:\n    needs: [all]\n    runs-on: x\n    steps:\n      - run: node --test test/a.test.mjs\n',
  '.ai/repo/adrs/0001-a.md': '---\nid: adr-0001\ntitle: "One"\nstatus: accepted\n---\n# One\n',
  '.ai/repo/rules/project/a.v1.md': '---\nid: project.a\ntitle: A rule\n---\n# A\n',
  'docs/reference.md': '# R\n\n`WAVEGLASS_OWN` `OWN_WRITE` `CHROME` `TRIES` `WAVEGLASS_DENY`\n\n<!-- reference:begin -->\n<!-- reference:end -->\n',
  'README.md': '# T\n\nRadio One, radio two, made up. `GET /api/radios/<id>`, `/api/tune`, `/api/audio/*` `/api/x.json`\n\n| S | F | D |\n|---|---|---|\n'
    + '| Port | `--port` / `WAVEGLASS_PORT` | `8073` |\n\n## Tools for agents (MCP)\n\n| To | Tools |\n|---|---|\n| tune | `tune` (not `x`) |\n| ask | `survey`, `changes` |\n\n## Next\n\n'
    + '`waveglass serve --port 1 --help`, `waveglass survey --from_mhz 1 | x --no`, `waveglass help`, `waveglass radio add`\n',
};
const judged = (more) => {
  const files = { ...TREE, ...more };
  return md.findings(Object.keys(files), (f) => files[f]).map((f) => `${f.check} ${f.finding}`);
};

await check('what there is, is read from its sources, and the reference is written from it', () => {
  assert.deepEqual(judged({}), []);
  const regions = Object.fromEntries(md.regions(Object.keys(TREE), (f) => TREE[f]).map((r) => [r.mark, r]));
  const { text } = regions.reference;
  const rows = text.split('\n');
  for (const row of [
    '| `serve` | The page, "quoted", and a [bracket] |', '| `read <file>` | Reads a file |',
    '| `radio add <id> [<KEY=VALUE>...] [<count>]` | Adds one |', '| `survey` | What was seen. |',
    '| `--from_mhz` | `0` | 0 to 9 | `survey` | Where it begins |', '| `--limit` | `3` | 1 to 5 | `survey`, `changes` | The most |',
    '| `--state` | `any` | any, gone | `changes` | Which |', '| `--mhz` |  | 1 to 9 | `changes` | The frequency |',
    '| `WAVEGLASS_AT` | `survey`, `changes` | where it asks |', '| [`drivers/sim.json`](../drivers/sim.json) | Made up | — |  |  |',
    '| `--port` | `WAVEGLASS_PORT` | `8073` | `serve` | The port |',
    '| `--to` | `WAVEGLASS_TO` | `255.255.255.255` | `serve` | Where the beacon goes |',
    '| `--beacon-port` | `WAVEGLASS_BEACON` | `8074` | `serve` | The port of the beacons |',
    '| `--level` |  | `LEVEL` | `serve` | A level |', '| `--format` |  |  | `read` | How its samples lie |',
    '| `--state` | `WAVEGLASS_STATE` | `~/x` | `serve`, `read` | The folder \\| its place |',
    '| `WAVEGLASS_CODE` | `serve` | the "secret" |', '| `GET /api/radios/{id}` | One radio | `admin` |', '| `tune` | Tunes. |',
    '| [`drivers/one.json`](../drivers/one.json) | Radio One | yes | Gain | Bias, which puts a voltage on the antenna, Amp |',
    '| [`drivers/two.json`](../drivers/two.json) | Radio Two | no |  |  |',
    '| `wfm` | `p.wfm` | WFM | Broadcast |', '|  | `p.look` | Look | Only seen |',
    '| `scripts/run.mjs` | `A=1 node scripts/run.mjs --all <x>` | Runs it. |', '| `scripts/lib.mjs` |  | A part of it. |',
    '| `scripts/ci.sh` | `scripts/ci.sh` | CI calls it. |', '| `node --test test/a.test.mjs` | all, last | Proves a. |',
    '| `node test/b.cjs` | none | Proves b. |',
    '| `cargo test --manifest-path native/server/Cargo.toml --test web` | none | The server over sockets. |',
    '| `ci.yml` | `all` | All of it |  |', '| `ci.yml` | `last` | last | all |']) assert.ok(rows.includes(row), `${row}\n\n${text}`);
  assert.ok(!/worker|help\.cjs/.test(text), 'what is hidden and what only helps is not told');
  assert.match(regions.adrs.text, /\| \[0001\]\(0001-a\.md\) One \| accepted \|/);
  assert.match(regions.rules.text, /\| \[`project\.a`\]\(a\.v1\.md\) \| A rule \|/);
  const once = md.filled(TREE['docs/reference.md'], regions.reference);
  assert.ok(once.includes('## Commands'));
  assert.equal(md.filled(once, regions.reference), once, 'written again, it is the same');
  assert.equal(md.filled('# no marks\n', regions.reference), null);
  const empty = md.regions([], () => assert.fail('nothing is read')).map((r) => r.text);
  assert.ok(empty[0].includes('## Commands'), 'a tree with none of it has empty tables');
});

await check('what says nothing of itself, and what no document tells, is refused', () => {
  const refused = (more, want) => assert.deepEqual(judged(more), [`markdown.untold ${want}`]);
  const without = (f, a, b = '') => { assert.ok(TREE[f].includes(a), a); return { [f]: TREE[f].replace(a, () => b) }; };
  refused(without('native/server/main.rs', '    /// Lists them\n'), 'native/server/main.rs: waveglass radio list says nothing of itself');
  refused(without('native/server/main.rs', '    /// The port\n'), 'native/server/main.rs: --port of waveglass serve says nothing of itself');
  refused(without('scripts/lib.mjs', '// A part of it.', 'x();'), 'scripts/lib.mjs: its first comment does not say what it does');
  refused({ 'test/c.test.mjs': 'x();\n' }, 'test/c.test.mjs: its first comment does not say what it does');
  // the comment of a helper is not the suite's own, neither is one that stands after code
  refused({ 'native/core/tests/pace.rs': '\nuse a::B;\n/// Reads of 32768 samples.\nfn told() {}\n' }, 'native/core/tests/pace.rs: its first comment does not say what it does');
  refused({ 'native/core/tests/pace.rs': '/// Reads of 32768 samples.\nfn told() {}\n' }, 'native/core/tests/pace.rs: its first comment does not say what it does');
  refused({ 'test/c.test.mjs': 'x();\n// Helps.\n' }, 'test/c.test.mjs: its first comment does not say what it does');
  refused({ 'native/survey/lib.rs': `${TREE['native/survey/lib.rs']}\nQuestion { name: "why", about: "Why." }` }, 'server/mcp.json: the question why is no tool with arguments there');
  // a variable is told in the reference, where the README says all of them are; another document is not enough
  refused({ 'README.md': `${TREE['README.md']}\n\`WAVEGLASS_DEEP\`\n`, 'native/server/deep.rs': 'env("WAVEGLASS_DEEP")' }, 'docs/reference.md: WAVEGLASS_DEEP, which native/server/deep.rs reads, is not in it');
  refused(without('server/openapi.json', '"summary":"Tunes"', '"x":1'), 'server/openapi.json: POST /api/tune has no summary');
  refused(without('server/profiles.json', 'Only seen'), 'server/profiles.json: p.look says nothing of itself');
  refused(without('server/mcp.json', 'Tunes. Shared.'), 'server/mcp.json: tune says nothing of itself');
  refused(without('README.md', 'radio two'), 'README.md: Radio Two (drivers/two.json) is not in it');
  refused(without('README.md', '`/api/tune`, '), 'README.md: the route /api/tune is not in it');
  // a longer route is not a shorter one, a word in a comment or in the prose tells nothing
  assert.ok(judged(without('README.md', '`/api/tune`, ', '`/api/tuned`, `/api/tune/x`, <!-- /api/tune --> ')).includes('markdown.untold README.md: the route /api/tune is not in it'));
  refused(without('docs/reference.md', '`CHROME`', 'CHROME <!-- `CHROME` -->'), 'docs/reference.md: CHROME, which scripts/run.mjs reads, is not in it');
  refused(without('README.md', '`tune` (not', '(not'), 'README.md: the tool tune is not in the table of Tools for agents (MCP)');
  for (const [name, file] of [['WAVEGLASS_OWN', 'native/server/discovery.rs'], ['OWN_WRITE', 'native/server/tests/web.rs'], ['CHROME', 'scripts/run.mjs'], ['TRIES', 'scripts/ci.sh'], ['WAVEGLASS_DENY', 'scripts/ci.sh']]) {
    refused(without('docs/reference.md', `\`${name}\``), `docs/reference.md: ${name}, which ${file} reads, is not in it`);
  }
});

await check('what is published is made from the files git has: a private one in a checkout stays out, and is named', async () => {
  const dir = repo({ ...TREE, 'profiles/a/manifest.rhai': '' });
  const secret = { 'drivers/private.json': JSON.stringify({ label: 'A Secret Radio' }), 'scripts/private.mjs': '// A Secret script.\n', 'src/private.js': '' };
  for (const [f, text] of Object.entries(secret)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  const written = () => quiet(() => md.regions(listed(dir, '.', /^(?:drivers|scripts)\//), (f) => readFileSync(join(dir, f), 'utf8')).map((r) => r.text).join('\n'));
  const first = await written();
  assert.ok(first.value.includes('Radio One') && !/A Secret|private/.test(first.value), first.value);
  assert.deepEqual(first.lines, ['drivers/private.json', 'scripts/private.mjs'].map((f) => `left out: ${f} is not in git: git add it if it belongs to the repository`));
  assert.deepEqual((await written()).lines, [], 'named once');
  assert.deepEqual(beside(dir, 'profiles'), [], 'what lies in folders below is not beside');
  assert.deepEqual([listed(dir, 'profiles'), listed(dir, 'nowhere')], [['a/manifest.rhai'], []]);
  git(dir, 'add', 'drivers/private.json'); // staged, it is of the next commit, which the hook judges
  assert.match((await written()).value, /A Secret Radio/);
  rmSync(join(dir, 'drivers/one.json'));
  assert.ok(!listed(dir, 'drivers').includes('one.json'), 'a file removed is not read');
  const plain = fixture({ 'drivers/x.json': '{}', 'drivers/a/b.json': '{}' });
  assert.deepEqual([listed(plain, 'drivers'), beside(plain, 'drivers')], [['a/b.json', 'x.json'], ['x.json']], 'no checkout: as it lies');
});

await check('no script that writes reads a folder of the repository past git', () => {
  // what each other reader of folders reads: the built site, a report, another repository, or it only judges
  const other = { 'build.mjs': 'dist', 'pages.mjs': 'dist', 'og.mjs': 'drawn cards', 'coverage.mjs': 'reports', 'devices.mjs': 'judges', 'captures.mjs': "rtl_433's recordings",
    'ranking.mjs': "rtl_433's recordings", 'readings.mjs': 'reports', 'release.mjs': 'the record it has just written', 'listed.mjs': 'a tree without git', 'told.mjs': 'dist' };
  const reads = readdirSync(join(ROOT, 'scripts')).filter((f) => f.endsWith('.mjs') && /\breaddirSync\(/.test(readFileSync(join(ROOT, 'scripts', f), 'utf8')));
  assert.deepEqual(reads.sort(), Object.keys(other).sort());
});

await check('what a document tells and nothing has is refused, a default that is not the program\'s too', () => {
  const refused = (text, ...want) => assert.deepEqual(judged({ 'docs/guides/a.md': `# A\n\n${text}\n` }), want.map((w) => `markdown.gone docs/guides/a.md: ${w}`));
  refused('`waveglass serve --loud`, `waveglass radio list --port 1`', '--loud is no option of waveglass serve', '--port is no option of waveglass radio');
  refused('```sh\nWAVEGLASS_GONE=1 waveglass serve\n```', 'WAVEGLASS_GONE is read by nothing');
  refused('`GET /api/radios/<id>/x` and `/api/old`, `/api/radios/attic`, `/api/radios`', '/api/radios/<id>/x is no route of server/openapi.json', '/api/old is no route of server/openapi.json');
  refused('Prose may say /api/old and WAVEGLASS_GONE.');
  assert.deepEqual(judged({ 'deploy/x.service': 'Environment=WAVEGLASS_OLD=1\n' }), ['markdown.gone deploy/x.service: WAVEGLASS_OLD is read by nothing']);
  const readme = (a, b) => judged({ 'README.md': TREE['README.md'].replace(a, b) });
  assert.deepEqual(readme('`8073`', '`80`'), ['markdown.gone README.md: the default of --port is 8073, not `80`']);
  // a row that names variables alone is held to the defaults too, a help text to the source's
  const row = (cells, more = {}) => judged({ 'README.md': TREE['README.md'].replace('\n\n## Tools', () => `\n${cells}\n\n## Tools`), ...more });
  assert.deepEqual(row('| Port | `WAVEGLASS_PORT` | `8073` |\n| Two | `WAVEGLASS_KEY`, `WAVEGLASS_CODE` | none |'), []);
  assert.deepEqual(row('| Port | `WAVEGLASS_PORT` | `80` |'), ['markdown.gone README.md: the default of WAVEGLASS_PORT is 8073, not `80`']);
  const kept = (says, takes, source = 'keep.rs') => ({ 'native/server/main.rs': MAIN.replace('not a variable', `WAVEGLASS_KEEP_S  how long ${says}`), [`native/server/${source}`]: takes });
  const constant = 'const KEEP_S: f64 = 30.0;\nenv("WAVEGLASS_KEEP_S")';
  assert.deepEqual(row('| Keep | `WAVEGLASS_KEEP_S` | `30`, at most 600 |', kept('[default: 30]', constant)), []);
  assert.deepEqual(row('| Keep | `WAVEGLASS_KEEP_S` | `9` |', kept('[default: 30]', constant)), ['markdown.gone README.md: the default of WAVEGLASS_KEEP_S is 30, not `9`']);
  assert.deepEqual(row('', kept('[default: 9]', constant)), ['markdown.gone native/server/main.rs: the help of WAVEGLASS_KEEP_S says the default is 9, and native/server/keep.rs takes 30.0']);
  assert.deepEqual(row('', kept('', 'or(env("WAVEGLASS_KEEP_S"), "ten")')), ['markdown.gone native/server/main.rs: the help of WAVEGLASS_KEEP_S says the default is none, and native/server/keep.rs takes ten']);
  assert.deepEqual(readme('`--port` /', '`--gone` /'), ['markdown.gone README.md: --gone / WAVEGLASS_PORT is no setting of the program']);
  assert.deepEqual(readme('`tune` (', '`tune`, `sing` ('), ['markdown.gone README.md: the table of Tools for agents (MCP) has sing, which is no tool of server/mcp.json']);
});

await check('a changed source asks for its document, unless a commit message says why not', async () => {
  const map = { lines: { told: '\\bconst [A-Z]' }, rules: [
    { id: 'far', sources: ['native/far.rs', 'native/x/**'], lines: 'told', documents: ['README.md#far', 'docs/far.md'] }, { id: 'tree', sources: ['src/tree.d.ts'], documents: ['docs/far.md'] }] };
  const start = { 'README.md': '# T\n\n## Far\n\nIt waits 5 s.\n\n### Within\n\nMore.\n\n## Near\n\nNo.\n', 'docs/far.md': '# Far\n', 'native/far.rs': '// About.\npub const WAIT: u8 = 5;\nfn a() {}\n',
    'native/x/a.rs': 'fn a() {}\n', 'src/tree.d.ts': 'a\n', 'scripts/markdown-map.json': JSON.stringify(map), 'scripts/markdown-baseline.json': baseline([]), 'scripts/markdown.mjs': '// The gate.\n' + md.CHECKS.map((c) => `'${c}'`).join() };
  const dir = repo(start);
  const env = { SURFACE_BASE: git(dir, 'rev-parse', 'HEAD') };
  const put = (f, text) => { writeFileSync(join(dir, f), text); git(dir, 'add', f); };
  const commit = (message) => git(dir, 'commit', '-q', '-m', message);
  const run = (more = {}) => quiet(() => md.main(['--root', dir], { ...env, ...more }));
  const asks = (r) => r.lines.filter((l) => l.startsWith('markdown: refused') || l.startsWith('markdown: before') || l.includes('no text needed'));
  assert.deepEqual(asks(await run()), []);

  put('native/far.rs', '// About it.\n\npub(crate) const WAIT: u8 = 5;\nfn b() {}\n');
  commit('refactor: the comments, who may call it, and what no document tells');
  assert.equal((await run()).value, 0, 'none of it is told, so nothing is asked');

  put('native/far.rs', 'pub const WAIT: u8 = 9;\n');
  const early = await run({ SURFACE_STAGE: 'pre-commit' });
  assert.equal(early.value, 0, 'before a commit it only reminds');
  assert.match(asks(early).join(), /^markdown: before the push: native\/far\.rs: changed, and README\.md#far or docs\/far\.md did not/);
  assert.equal((await run()).value, 0, 'what is not committed is not judged');
  commit('feat: it waits longer');
  const refused = await run();
  assert.equal(refused.value, 1);
  assert.deepEqual(asks(refused), ['markdown: refused unlisted: markdown.unread: native/far.rs: changed, and README.md#far or docs/far.md did not: read it and mend it, '
    + 'or say why not in a commit message: "Markdown: far: <reason>" (fix it: scripts/markdown-baseline.json only shrinks)']);

  put('README.md', start['README.md'].replace('No.', 'Yes.'));
  commit('docs: another section');
  assert.equal((await run()).value, 1, 'another section is not its document');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'chore: x\n\nMarkdown: far: because\nMarkdown: near: not this rule at all');
  assert.equal((await run()).value, 1, 'one word is no reason, and another rule is not this one');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'chore: x\n\nMarkdown: far: the text names no number');
  const excused = await run();
  assert.equal(excused.value, 0, excused.lines.join('\n'));
  assert.deepEqual(asks(excused), ['markdown: far: no text needed: the text names no number']);
  put('native/far.rs', 'pub const WAIT: u8 = 10;\n');
  commit('feat: and longer still');
  assert.equal((await run()).value, 1, 'a later change is asked again');
  put('README.md', start['README.md'].replace('More.', 'It waits 10 s.'));
  commit('docs: how long it waits');
  assert.deepEqual([(await run()).value, asks(await run())], [0, []], 'its section told it, a part of the section too');

  git(dir, 'rm', '-q', 'src/tree.d.ts');
  commit('refactor: no tree');
  const gone = asks(await run());
  assert.match(gone[0], /scripts\/markdown-map\.json: tree: src\/tree\.d\.ts is no file of the repository/);
  assert.match(gone[1], /src\/tree\.d\.ts: changed, and docs\/far\.md did not/);
  assert.deepEqual(md.mapErrors({ rules: [{ id: 'r', sources: ['a'], documents: ['b.md', 'c.md#gone', 'c.md#c', 'c.md'] }] }, ['a', 'c.md'], () => '# C\n'),
    ['r: b.md is no document or heading', 'r: c.md#gone is no document or heading']);

  const lost = await run({ CI: 'true', SURFACE_BASE: 'nothing' });
  assert.equal(lost.value, 1, 'CI refuses where it cannot tell');
  assert.match(lost.lines.join('\n'), /markdown: refused the base nothing is not in this checkout/);
  assert.match((await run({ CI: 'true', SURFACE_BASE: git(dir, 'rev-parse', 'HEAD') })).lines.join('\n'), /markdown: no commit since [0-9a-f]{12}: no change is held against its document/);
  const bare = await run({ SURFACE_BASE: 'nothing' });
  assert.ok(bare.lines.includes('markdown: no base commit readable: no change is held against its document'));
});

/** A repository with a map of one source and its document, and what a case does in it. */
const mapped = (more = {}) => {
  const map = { lines: { told: '\\bconst [A-Z]|^"' }, rules: [{ id: 'far', sources: ['native/x/**', 'server/far.json'], lines: 'told', documents: ['docs/far.md'] }] };
  const dir = repo({ 'docs/far.md': '# Far\n\nIt waits 5 s.\n', 'native/x/a.rs': 'const WAIT: u8 = 5;\nconst GAP: u8 = 7;\nfn a() {}\n', 'server/far.json': '{"a":1,"b":[2]}\n', 'scripts/markdown-map.json': JSON.stringify(map),
    'scripts/markdown-baseline.json': baseline([]), 'scripts/markdown.mjs': '// The gate.\n' + md.CHECKS.map((c) => `'${c}'`).join(), ...more });
  const base = git(dir, 'rev-parse', 'HEAD');
  const commit = (files, message = 'x') => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); git(dir, 'add', f); } git(dir, 'commit', '-q', '--allow-empty', '-m', message); };
  const run = async (from = base) => { const r = await quiet(() => md.main(['--root', dir], { SURFACE_BASE: from })); return r.lines.filter((l) => /refused unlisted|no text needed/.test(l)).join('\n'); };
  return { dir, base, map, commit, run };
};
const ASKED = /markdown\.unread: .*changed, and docs\/far\.md did not/;

await check('what is the same to a reader is not asked about, and what is another number is', async () => {
  const same = [{ 'native/x/a.rs': 'fn a() {}\nconst GAP: u8 = 7;\nconst WAIT: u8 = 5;\n' }, { 'native/x/a.rs': 'const PAUSE: u8 = 5;\nconst GAP: u8 = 7;\nfn a() {}\n' },
    { 'native/x/a.rs': 'const WAIT: u8 =\n    // how long\n    5;\nconst GAP: u8 = 7;\nfn a() {}\n' }, { 'server/far.json': '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}\n' }];
  for (const files of same) { const r = mapped(); r.commit(files); assert.equal(await r.run(), '', JSON.stringify(files)); }
  const other = [{ 'native/x/a.rs': 'const WAIT: u8 = 7;\nconst GAP: u8 = 5;\nfn a() {}\n' }, { 'native/x/a.rs': 'const WAIT: u8 =\n    6;\nconst GAP: u8 = 7;\n' },
    { 'native/x/a.rs': 'const GAP: u8 = 7;\n' }, { 'server/far.json': '{"a":1,"b":[3]}' }, { 'native/x/čas.rs': 'const LONG: u8 = 9;\n' }];
  for (const files of other) { const r = mapped(); r.commit(files); assert.match(await r.run(), ASKED, JSON.stringify(files)); }
  assert.equal(md.bare('/// It waits.\n// so\n# not Rust\n\n  pub(crate) const A: u8 = 1;\n/* a\n* b */\n#[test]'), 'const A: u8 = 1;\n#[test]');
  // where a rule counts every line, their order counts
  assert.equal(md.differs({}, 'a.d.ts', 'a\nb\n', 'b\na\n'), true);
  // a space, a line broken elsewhere and a comment nobody sees are no answer of the document
  for (const text of ['# Far\n\nIt  waits\n5 s.\n', '# Far\n\nIt waits 5 s.\n<!-- 6 -->\n']) {
    const r = mapped();
    r.commit({ 'native/x/a.rs': 'const WAIT: u8 = 6;\nconst GAP: u8 = 7;\n', 'docs/far.md': text });
    assert.match(await r.run(), ASKED, text);
  }
});

await check('a source moved out of the map, and a map that asks less, still ask in the change that does it', async () => {
  const moved = mapped({ 'native/x/b.rs': 'fn b() {}\n' });
  mkdirSync(join(moved.dir, 'native/y'));
  git(moved.dir, 'mv', 'native/x/a.rs', 'native/y/a.rs');
  moved.commit({});
  assert.match(await moved.run(), ASKED, 'a rename is a source that is gone');
  const change = { 'native/x/a.rs': 'const WAIT: u8 = 6;\nconst GAP: u8 = 7;\n' };
  for (const [name, rules] of Object.entries({ deleted: [], emptied: [{ id: 'far', sources: [], documents: ['docs/far.md'], lines: 'told' }], narrowed: [{ id: 'far', sources: ['server/far.json'], documents: ['docs/far.md'], lines: 'told' }] })) {
    const r = mapped();
    r.commit({ ...change, 'scripts/markdown-map.json': JSON.stringify({ ...r.map, rules }) });
    assert.match(await r.run(), ASKED, name);
    if (name === 'emptied') assert.match(await r.run(), /scripts\/markdown-map\.json: far: it names no sources/);
  }
  const wider = mapped(); // both maps ask, and it is said once
  wider.commit({ ...change, 'scripts/markdown-map.json': JSON.stringify({ ...wider.map, rules: [{ ...wider.map.rules[0], sources: ['native/x/**'] }] }) });
  assert.equal((await wider.run()).match(/unlisted: markdown\.unread/g).length, 1);
  wider.commit({}, 'x\n\nMarkdown: far: the text names no number');
  assert.equal(await wider.run(), 'markdown: far: no text needed: the text names no number');
});

await check('a reason holds through a later comment, and answers for a change made in a merge', async () => {
  const later = mapped();
  later.commit({ 'native/x/a.rs': 'const WAIT: u8 = 6;\nconst GAP: u8 = 7;\n' }, 'x\n\nMarkdown: far: the text names no number');
  later.commit({ 'native/x/a.rs': '// How long.\nconst WAIT: u8 = 6;\nconst GAP: u8 = 7;\n' });
  assert.match(await later.run(), /no text needed/);
  const { dir, base, commit, run } = mapped();
  git(dir, 'checkout', '-q', '-b', 'side');
  commit({ 'side.txt': 'x' });
  git(dir, 'checkout', '-q', 'main');
  commit({ 'main.txt': 'x' });
  const merge = (message) => { git(dir, 'merge', '-q', '--no-commit', '--no-ff', 'side'); writeFileSync(join(dir, 'native/x/a.rs'), 'const WAIT: u8 = 6;\nconst GAP: u8 = 7;\n'); git(dir, 'add', 'native/x/a.rs'); git(dir, 'commit', '-q', '-m', message); };
  merge('merge');
  assert.match(await run(), ASKED);
  git(dir, 'reset', '-q', '--hard', 'HEAD^1');
  merge('merge\n\nMarkdown: far: the text names no number');
  assert.match(await run(base), /no text needed/);
});

await check('what main got meanwhile does not answer for a pull request', async () => {
  const { dir, base, commit, run } = mapped();
  git(dir, 'checkout', '-q', '-b', 'side');
  commit({ 'native/x/a.rs': 'const WAIT: u8 = 6;\nconst GAP: u8 = 7;\n' });
  git(dir, 'checkout', '-q', 'main');
  commit({ 'docs/far.md': '# Far\n\nAnother sentence.\n' });
  git(dir, 'checkout', '-q', 'side');
  assert.match(await run('main'), ASKED, 'the branch is measured from where it left main, not from its tip');
  git(dir, 'checkout', '-q', '--detach', 'main');
  git(dir, 'merge', '-q', '--no-ff', '-m', 'the merge CI checks out', 'side');
  assert.equal(await run(base), '', 'by the sha the pull request was opened on, main answers for it');
  assert.match(await run('HEAD^1'), ASKED);
  const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const bases = [...ci.matchAll(/_BASE: \$\{\{ (.*?) \}\}/g)].map((m) => m[1]);
  assert.ok(bases.length >= 5);
  for (const b of bases) assert.equal(b, "github.event_name == 'pull_request' && 'HEAD^1' || github.event.before");
});

await check('an option the program had is gone from every document, and is another program\'s where that has it', async () => {
  const { commit, run } = mapped({ 'native/server/main.rs': MAIN, 'docs/guides/a.md': '# A\n\nThe sites of `--port` may, `--port=1` too; `node x.mjs --port 1`, `--port-range` and --port in prose are others.\n' });
  commit({ 'native/server/main.rs': MAIN.replace('    port: u16', '    door: u16') });
  const said = await run();
  assert.equal(said.split('\n').filter((l) => l.includes('docs/guides/a.md: --port was an option of the program and is none now')).length, 1, said);
});

await check('the Markdown gate judges the tree against its baseline and the base', async () => {
  const dir = repo({ 'README.md': '# T\n[x](gone.md)\n', 'scripts/markdown-baseline.json': baseline([entry('markdown.link',
    'README.md: (gone.md) leads to no file of the repository')]), 'scripts/markdown.mjs': "// The gate: 'markdown.link' 'markdown.heading'\n" });
  const first = git(dir, 'rev-parse', 'HEAD');
  const run = () => quiet(() => md.main(['--root', dir], { SURFACE_BASE: first }));
  const pass = await run();
  assert.equal(pass.value, 0, pass.lines.join('\n'));
  assert.ok(pass.lines.includes('markdown: README.md:2: markdown.link (gone.md) leads to no file of the repository'));
  assert.ok(pass.lines.includes('markdown: 1 published file(s)'));
  writeFileSync(join(dir, 'docs.md'), 'not published');
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs/new.md'), '# N\n[y](../README.md#nope)\n');
  assert.equal((await run()).value, 0, 'a file git does not have is no part of the change');
  git(dir, 'add', 'docs/new.md');
  writeFileSync(join(dir, 'scripts/markdown-baseline.json'), baseline([entry('markdown.link', 'README.md: (gone.md) '
    + 'leads to no file of the repository'), entry('markdown.heading', 'README.md: gone')]));
  const fail = await run();
  assert.equal(fail.value, 1);
  assert.deepEqual(fail.lines.filter((l) => l.includes('refused')), [
    'markdown: refused unlisted: markdown.anchor: docs/new.md: (../README.md#nope) no heading or id of README.md is #nope '
      + '(fix it: scripts/markdown-baseline.json only shrinks)',
    'markdown: refused stale: markdown.heading: README.md: gone no longer fails: remove the entry from scripts/markdown-baseline.json',
    'markdown: refused grown: markdown.heading: README.md: gone is not in scripts/markdown-baseline.json at the base: the baseline only shrinks']);
});

await check("the repository's own Markdown holds against its baseline", () => {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/markdown.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

// ---------------------------------------------------------------------------------------------
// The hooks and the CI model

await check('gates.yaml declares the surface gates, their stages and classes, and CI runs them', () => {
  const model = hook.readModel(readFileSync(join(ROOT, '.ai/repo/ci/gates.yaml'), 'utf8'));
  const gate = (id) => model.gates.find((g) => g.id === id);
  assert.deepEqual([gate('markdown').stage, gate('markdown')['at-finish']], [['pre-commit', 'pre-push'], 'true']);
  for (const r of JSON.parse(readFileSync(join(ROOT, md.MAP), 'utf8')).rules) for (const s of r.sources) assert.ok(hook.selected(model, 'pre-push', [s]).some((g) => g.id === 'markdown'), `${s}: a push that changes it is not asked`);
  assert.equal(gate('site-audit').stage, undefined); // it starts Chrome: CI alone runs it
  assert.equal(gate('site-audit-production').job, 'verify');
  for (const g of model.gates.filter((x) => x.stage)) {
    assert.ok(model.classes.some((c) => [].concat(c.gates).includes(g.id)), `${g.id}: no class selects it`);
  }
  const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const test = ci.slice(ci.indexOf('\n  test:\n'), ci.indexOf('\n  deploy:\n'));
  const verify = ci.slice(ci.indexOf('\n  verify:\n'));
  assert.match(test, /node scripts\/site-audit\.mjs/);
  assert.match(test, /node scripts\/markdown\.mjs/);
  assert.match(test, /node test\/surface-gates\.test\.mjs/);
  assert.match(verify, /node scripts\/site-audit\.mjs --url "https:\/\//);
  assert.match(ci.slice(ci.indexOf('\n  deploy:\n'), ci.indexOf('\n  verify:\n')), /needs: \[.*\btest\b.*\bpages\b.*\bcoverage\b.*\]/);
  for (const h of ['pre-commit', 'pre-push']) {
    assert.match(readFileSync(join(ROOT, '.githooks', h), 'utf8'), new RegExp(`scripts/surface-hook\\.mjs" ${h}`));
  }
});

await check('globs and stages select the gates a change needs', () => {
  assert.ok(hook.glob('docs/**').test('docs/a/b.md'));
  assert.ok(hook.glob('**').test('x'));
  assert.ok(hook.glob('src/*.js').test('src/a.js') && !hook.glob('src/*.js').test('src/a/b.js'));
  assert.ok(!hook.glob('README.md').test('READMExmd'));
  const model = hook.readModel('version: 1\ngates:\n  # c\n  - id: a\n    stage: [pre-commit]\n    runs: run a  # note\n'
    + '  - id: b\n    stage: [pre-push, "pre-commit"]\n    runs: run b\n  - id: c\n    runs: run c\nclasses:\n'
    + "  - id: k\n    paths: ['x/**']\n    gates: [a, b, c]\n  - id: all\n    paths: ['**']\n    gates: full\n");
  assert.deepEqual(model.gates.map((g) => g.runs), ['run a', 'run b', 'run c']);
  assert.deepEqual(hook.selected(model, 'pre-commit', ['x/1']).map((g) => g.id), ['a', 'b']);
  assert.deepEqual(hook.selected(model, 'pre-push', ['x/1']).map((g) => g.id), ['b']);
  assert.deepEqual(hook.selected(model, 'pre-commit', ['y']).map((g) => g.id), []);
});

await check('a new Python file is refused, by its name or by its first line, and a ported one leaves the list', async () => {
  const entry = (finding) => ({ check: 'python-file', finding, reason: 'old', issue: 'o/r#1' });
  const list = (...files) => JSON.stringify({ entries: files.map(entry) });
  const dir = repo({ 'a.py': 'x = 1\n', 'scripts/python-baseline.json': list('a.py'), 'scripts/python.mjs': "const CHECK = 'python-file';\n", 'notes.md': '#!/usr/bin/env python3\n' });
  const env = { SURFACE_BASE: git(dir, 'rev-parse', 'HEAD') };
  const run = () => quiet(() => python.main(['--root', dir], env));
  const listed = await run();
  assert.equal(listed.value, 0, listed.lines.join('\n'));
  assert.match(listed.lines.join('\n'), /1 file\(s\), 1 line\(s\) still to port/);
  writeFileSync(join(dir, 'a.py'), 'x = 1\ny = 2\n');
  const longer = await run();
  assert.equal(longer.value, 1);
  assert.match(longer.lines.join('\n'), /grown: 2 line\(s\) of Python, 1 at/, 'an old file takes no new line');
  writeFileSync(join(dir, 'a.py'), 'x = 2\n');
  assert.equal((await run()).value, 0, 'a line may be corrected');
  writeFileSync(join(dir, 'tool'), '#!/usr/bin/env python3\nprint(1)\n');
  writeFileSync(join(dir, 'b.py'), '');
  const added = await run();
  assert.equal(added.value, 1);
  assert.match(added.lines.join('\n'), /unlisted: python-file: b\.py[\s\S]*unlisted: python-file: tool/);
  writeFileSync(join(dir, 'scripts/python-baseline.json'), list('a.py', 'b.py', 'tool'));
  assert.match((await run()).lines.join('\n'), /grown: python-file: b\.py/, 'listing it is no way in');
  for (const f of ['a.py', 'b.py', 'tool']) rmSync(join(dir, f));
  writeFileSync(join(dir, 'scripts/python-baseline.json'), list('a.py'));
  assert.match((await run()).lines.join('\n'), /stale: python-file: a\.py no longer fails/);
  const here = spawnSync(process.execPath, [join(ROOT, 'scripts/python.mjs')], { encoding: 'utf8' });
  assert.equal(here.status, 0, here.stdout + here.stderr);
});

await check('the pushed paths are the commits a push sends', () => {
  const dir = repo({ 'a.txt': 'a' });
  const first = git(dir, 'rev-parse', 'HEAD');
  writeFileSync(join(dir, 'b.txt'), 'b');
  git(dir, 'add', 'b.txt');
  git(dir, 'commit', '-q', '-m', 'b');
  const head = git(dir, 'rev-parse', 'HEAD');
  const zero = '0'.repeat(40);
  assert.deepEqual(hook.pushedPaths(dir, `refs/heads/x ${head} refs/heads/x ${first}\n`, 'origin'), ['b.txt']);
  assert.deepEqual(hook.pushedPaths(dir, `refs/heads/x ${head} refs/heads/x ${zero}\n`, 'origin').sort(), ['a.txt', 'b.txt']);
  assert.deepEqual(hook.pushedPaths(dir, `(delete) ${zero} refs/heads/x ${head}\n`, 'origin'), []);
  assert.deepEqual(hook.pushedPaths(dir, `refs/heads/x ${head} refs/heads/x ${'1'.repeat(40)}\n`, 'origin').sort(), ['a.txt', 'b.txt']);
});

await check('the hooks rewrite stale figures, run the selected gates and refuse on a failure', async () => {
  const dir = repo({ '.ai/repo/ci/gates.yaml': 'gates:\n  - id: m\n    stage: [pre-commit, pre-push]\n    runs: gate m\n'
    + "classes:\n  - id: k\n    paths: ['docs/**']\n    gates: [m]\n", 'docs/a.md': '# A\n' });
  const calls = [];
  const stages = new Set();
  const runner = (codes) => (root, command, stage) => { calls.push(command); stages.add(stage); return codes[command] || 0; };
  const usage = await quiet(() => hook.main(['pre-merge'], { root: dir }));
  assert.equal(usage.value, 2);
  const stale = await quiet(() => hook.main(['pre-commit'], { root: dir, run: runner({ 'node scripts/figures.mjs --check': 1 }) }));
  assert.equal(stale.value, 1);
  assert.deepEqual(calls.splice(0), ['node scripts/figures.mjs --check', 'node scripts/figures.mjs']);
  assert.match(stale.lines.join('\n'), /staged are stale\. They are rewritten now: review them, stage them and commit again/);
  writeFileSync(join(dir, 'docs/a.md'), '# B\n');
  git(dir, 'add', 'docs/a.md');
  const refused = await quiet(() => hook.main(['pre-commit'], { root: dir, run: runner({ 'gate m': 1 }) }));
  assert.equal(refused.value, 1);
  assert.deepEqual(calls.splice(0), ['node scripts/figures.mjs --check', 'gate m']);
  assert.deepEqual(refused.lines, ['surface-hook: pre-commit, 1 path(s): m', 'surface-hook: gate m: gate m',
    'surface-hook: gate m refused the commit']);
  const head = git(dir, 'rev-parse', 'HEAD');
  const pushed = await quiet(() => hook.main(['pre-push', 'origin'], { root: dir, run: runner({}),
    stdin: `refs/heads/main ${head} refs/heads/main ${'0'.repeat(40)}\n` }));
  assert.equal(pushed.value, 0);
  assert.deepEqual(calls.splice(0), ['gate m']);
  const none = await quiet(() => hook.main(['pre-push'], { root: dir, run: runner({}), stdin: '' }));
  assert.deepEqual([none.value, none.lines[0]], [0, 'surface-hook: pre-push, 0 path(s): no surface gate selected']);
  assert.deepEqual([...stages], ['pre-commit', 'pre-push'], 'a gate is told which hook asks');
  assert.equal(git(dir, 'worktree', 'list').split('\n').length, 1, 'no checkout is left behind');
});

await check('the hooks judge what is staged or pushed, not what the work tree holds', async () => {
  // the gate itself, run by a shell: it reads the document, and tells which hook asks
  const dir = repo({ '.ai/repo/ci/gates.yaml': 'gates:\n  - id: m\n    stage: [pre-commit, pre-push]\n    runs: test "$SURFACE_STAGE" != "" && test -L node_modules && test -L proofs/.lake && grep -q good docs/č.md\n'
    + "classes:\n  - id: k\n    paths: ['docs/**']\n    gates: [m]\n", 'docs/č.md': 'good\n', 'proofs/A.lean': '', '.gitignore': '.lake\nnode_modules\n', 'scripts/figures.mjs': 'process.exit(0);\n' });
  symlinkSync(tmp, join(dir, 'node_modules'));
  const put = (text) => writeFileSync(join(dir, 'docs/č.md'), text);
  const commit = () => quiet(() => hook.main(['pre-commit'], { root: dir }));
  const push = (sha) => quiet(() => hook.main(['pre-push', 'origin'], { root: dir, stdin: `refs/heads/x ${sha} refs/heads/x ${'0'.repeat(40)}\n` }));
  put('bad\n');
  git(dir, 'add', 'docs/č.md');
  put('good\n'); // mended, and not staged
  const refused = await commit();
  assert.equal(refused.value, 1, refused.lines.join('\n'));
  assert.ok(refused.lines.includes('surface-hook: gate m refused the commit'));
  git(dir, 'commit', '-q', '-m', 'bad');
  assert.equal((await push('HEAD')).value, 1, 'mended, and not committed');
  git(dir, 'add', 'docs/č.md');
  put('bad\n');
  assert.equal((await commit()).value, 0, 'what is staged is good');
  git(dir, 'commit', '-q', '-m', 'good');
  assert.equal((await push('HEAD')).value, 0);
  git(dir, 'checkout', '-q', '-f', '-B', 'side', 'HEAD^');
  assert.equal((await push('main')).value, 0, 'another branch than the one checked out');
  git(dir, 'checkout', '-q', '-f', 'main');
  git(dir, 'merge', '-q', '--no-commit', '--no-ff', '-s', 'ours', git(dir, 'commit-tree', '-m', 'other', 'HEAD^{tree}'), '--allow-unrelated-histories');
  assert.equal(git(dir, 'rev-list', '--parents', '-1', hook.staged(dir)).split(' ').length, 3, 'a merge in work has both parents');
  // a machine where git knows nobody, as CI's, makes that commit too
  git(dir, 'config', 'user.useConfigOnly', 'true');
  const nobody = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: '', GIT_AUTHOR_EMAIL: '', GIT_COMMITTER_NAME: '', GIT_COMMITTER_EMAIL: '', EMAIL: '' };
  const before = Object.keys(nobody).map((k) => [k, process.env[k]]);
  const set = (all) => { for (const [k, v] of all) if (v) process.env[k] = v; else delete process.env[k]; };
  set(Object.entries(nobody));
  try { assert.match(hook.staged(dir), /^[0-9a-f]{40}$/); } finally { set(before); }
});

await check('a clone whose git does not run .githooks/ is told so, and how to mend it', async () => {
  const dir = repo({ '.githooks/pre-commit': '#!/bin/sh\n', '.githooks/pre-push': '#!/bin/sh\n' });
  const ask = () => quiet(() => hook.main(['wired'], { root: dir }));
  git(dir, 'config', 'core.hooksPath', '.git/hooks');
  const no = await ask();
  assert.equal(no.value, 1);
  assert.match(no.lines[0], /git runs the hooks of .*hooks, not \.githooks: run git config core\.hooksPath \.githooks/);
  git(dir, 'config', 'core.hooksPath', 'nowhere');
  assert.equal((await ask()).value, 1);
  git(dir, 'config', 'core.hooksPath', '.githooks');
  chmodSync(join(dir, '.githooks/pre-commit'), 0o755);
  chmodSync(join(dir, '.githooks/pre-push'), 0o644);
  assert.match((await ask()).lines[0], /\.githooks\/pre-push is missing or not executable/);
  chmodSync(join(dir, '.githooks/pre-push'), 0o755);
  assert.deepEqual(await ask(), { value: 0, lines: ['surface-hook: commits and pushes here run .githooks/'] });
  const gates = readFileSync(join(ROOT, '.ai/repo/ci/gates.yaml'), 'utf8');
  assert.match(gates, /- id: hooks-wired\n(?: {4}.*\n)*? {4}at-finish: true\n(?: {4}.*\n)*? {4}runs: node scripts\/surface-hook\.mjs wired\n/);
});

await check('the hook runs from the command line, on this repository', () => {
  const push = spawnSync(process.execPath, [join(ROOT, 'scripts/surface-hook.mjs'), 'pre-push', 'origin'],
    { encoding: 'utf8', input: `(delete) ${'0'.repeat(40)} refs/heads/x ${'0'.repeat(40)}\n` });
  assert.equal(push.status, 0, push.stdout + push.stderr);
  assert.match(push.stdout, /pre-push, 0 path\(s\): no surface gate selected/);
  // With nothing staged in a clean checkout of this repository: the figures are current, no gate.
  const dirty = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: ROOT, encoding: 'utf8' }).trim();
  if (!dirty) {
    const commit = spawnSync(process.execPath, [join(ROOT, 'scripts/surface-hook.mjs'), 'pre-commit'], { encoding: 'utf8' });
    assert.equal(commit.status, 0, commit.stdout + commit.stderr);
    assert.match(commit.stdout, /pre-commit, 0 path\(s\): no surface gate selected/);
  }
});

rmSync(tmp, { recursive: true, force: true });
if (existsSync(tmp)) failures += 1;
console.log(failures ? `surface-gates: ${failures} failed` : 'surface-gates: every case held');
process.exit(failures ? 1 : 0);

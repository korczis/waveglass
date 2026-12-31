// The existence gate refuses what it must (rule project.landing-is-derived): proven on fixture
// trees broken one way at a time, not only run on the tree it passes.
//
//   NODE_V8_COVERAGE=<dir> node test/existence.test.mjs   exit 0 every case held, 1 not
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASELINE, ROOT, baseBaseline, gapsOf, judge, markdownTable, matrix, parseChecks, parseCi, parseFeature,
  parseSteps, readBaseline, unitTests } from '../scripts/existence.mjs';

const GATE = join(ROOT, 'scripts', 'existence.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'wg-existence-'));
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
};

const FEATURE = (id, evidence, extra = '') => `---\nschema: feature/v1\nid: ${id}\nkind: feature\n`
  + `title: The ${id} feature\nshort_title: ${id}\nheadline: The ${id} headline.\nsummary: The ${id} summary.\n`
  + `status: stable\nweight: 1\nrules: [project.r]\ndocs: [README.md]\ntags: [ui]\n---\n\n## What it does\n\nIt works.\n\n`
  + `## Evidence\n\n${evidence.map((e) => `- ${e}`).join('\n')}\n${extra}`;
const FULL = (id) => [`test: ${id} plays`, `test: test_${id}`, `doc: The ${id} paragraph`, `explained: How ${id} works`,
  `ui: ${id}-knob`, 'api: /api/tune', 'mcp: tune', `opens: ?f=${id}`];
const E2E = [
  "'use strict';",
  "await step('alpha plays', async () => {});",
  "if (MODE === 'demo') {",
  "  await step('beta plays', async () => {});",
  '}',
  "if (MODE !== 'demo') {",
  "  await step('gamma plays only beside a server', async () => {",
  "    if (x) {",
  "    } else {",
  "    }",
  '  });',
  '}',
  'if (simulated) {',
  "  if (MODE === 'sim') await step('delta plays on the simulator', async () => {});",
  "  await step(`epsilon (${MODE})`, async () => {});",
  '}',
  "await page.click('#alpha-knob'); await page.click('#beta-knob'); await page.click('#gamma-knob');",
].join('\n');
const CI = ['jobs:', '  test:', '    name: Unit and browser', '    steps:',
  '      - run: scripts/rust-coverage.sh out', '      - name: gate (rule project.r)',
  '        run: node test/e2e.cjs --mode sim', '      - run: node test/e2e.cjs --mode demo',
  '  verify:', '    name: Verify production', '    steps:', '      - run: node test/e2e.cjs --mode demo --url x', ''].join('\n');

/** A fixture tree where alpha holds everywhere, beta too, and gamma lacks only what `change` takes. */
function fixture(change = {}) {
  const root = mkdtempSync(join(tmp, 'tree-'));
  const files = {
    '.ai/repo/features/alpha.md': FEATURE('alpha', FULL('alpha')),
    '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta')),
    '.ai/repo/features/draft.md': FEATURE('draft', ['test: nothing']).replace('status: stable', 'status: draft'),
    '.ai/repo/rules/project/r.v1.md': '---\nid: project.r\nclass: blocking\n---\n',
    '.ai/repo/rules/project/advice.v1.md': '---\nid: project.advice\nclass: advisory\n---\n',
    '.ai/repo/rules/project/notes.md': 'no front matter\n',
    '.github/workflows/ci.yml': CI,
    'test/e2e.cjs': E2E,
    'native/a.rs': '#[test]\nfn test_alpha() {}\n#[test]\nfn test_beta() {}\n',
    'README.md': 'The alpha paragraph.\nThe beta paragraph.\n',
    'src/index.html': '<div id="alpha-knob" title="How alpha works"></div><div id="beta-knob">How beta works</div>',
    'server/openapi.json': JSON.stringify({ paths: { '/api/tune': {} } }, null, 1),
    'server/mcp.json': JSON.stringify({ tools: [{ name: 'tune' }] }, null, 1),
    [BASELINE]: JSON.stringify({ gaps: {} }),
    ...change,
  };
  for (const [p, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), content);
  }
  return root;
}
const gate = (root, ...args) => spawnSync(process.execPath, [GATE, '--root', root, ...args],
  { encoding: 'utf8', env: { ...process.env, EXISTENCE_BASE: 'no-such-commit', CI: '' } });
const findings = (root) => judge(matrix(root), readBaseline(root), null);

check('the fixture holds, and the gate passes it', () => {
  const root = fixture();
  assert.deepEqual(findings(root), []);
  const r = gate(root);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /existence: 2 feature\(s\), 16 cell\(s\) hold, 0 not applicable, 0 gap\(s\) in the baseline: 0 finding\(s\)/);
});

check('a #[test] of native/ is evidence, where CI runs them; a function that is no test is none', () => {
  const files = { 'native/server/tests/a.rs': '#[test]\nfn it_holds() {}\nfn helper() {}\n' };
  assert.deepEqual(unitTests(fixture(files)).map((t) => `${t.file}:${t.line} ${t.name}`),
    ['native/a.rs:2 test_alpha', 'native/a.rs:4 test_beta', 'native/server/tests/a.rs:2 it_holds']);
  const names = (test) => matrix(fixture({ ...files, '.ai/repo/features/beta.md': FEATURE('beta', [`test: ${test}`]) }))
    .rows.find((r) => r.id === 'beta');
  assert.equal(names('it_holds').errors.some((e) => e.startsWith('test:')), false);
  assert.equal(names('helper').errors.some((e) => e.startsWith('test:')), true);
});

check('a planted gap fails the gate, by feature and column', () => {
  const root = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !e.startsWith('ui:'))) });
  const r = gate(root);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /refused \.ai\/repo\/features\/beta\.md: ui: a new gap/);
});

check('a gap the baseline lists is tolerated; once paid, the baseline must shrink, and --shrink writes it', () => {
  const gapped = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !e.startsWith('ui:'))),
    [BASELINE]: JSON.stringify({ gaps: { beta: ['ui'] } }) });
  assert.deepEqual(findings(gapped), []);
  const paid = fixture({ [BASELINE]: JSON.stringify({ gaps: { beta: ['ui'], alpha: ['api_mcp'] } }) });
  const r = gate(paid);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /beta:ui is no longer a gap; write the smaller baseline/);
  const s = gate(paid, '--shrink');
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.deepEqual(readBaseline(paid), {});
  // a shrink keeps what is still a gap
  const half = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !e.startsWith('ui:'))),
    [BASELINE]: JSON.stringify({ gaps: { beta: ['ui', 'tested'] } }) });
  gate(half, '--shrink');
  assert.deepEqual(readBaseline(half), { beta: ['ui'] });
});

check('a baseline that grew against the base commit is refused', () => {
  const m = matrix(fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !e.startsWith('ui:'))) }));
  const out = judge(m, { beta: ['ui'] }, {});
  assert.ok(out.some((f) => /beta:ui was added: the baseline only shrinks/.test(f)), out.join('\n'));
  assert.deepEqual(judge(m, { beta: ['ui'] }, { beta: ['ui'] }), []);
});

check('the baseline at the base commit is read from git, and a base that is no commit gives none', () => {
  const root = fixture({ [BASELINE]: JSON.stringify({ gaps: { beta: ['ui'] } }) });
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
  assert.deepEqual(baseBaseline(root, { EXISTENCE_BASE: 'HEAD' }), { beta: ['ui'] });
  assert.deepEqual(baseBaseline(root, { COVERAGE_BASE: 'HEAD' }), { beta: ['ui'] });
  assert.equal(baseBaseline(root, { EXISTENCE_BASE: 'no-such-commit' }), null);
  assert.equal(baseBaseline(root, {}), null, 'no origin/main: no base');
  // CI refuses a base it was given and cannot read: whether the baseline grew is then unknown
  const run = (base, CI) => spawnSync(process.execPath, [GATE, '--root', root], { encoding: 'utf8', env: { ...process.env, COVERAGE_BASE: '', EXISTENCE_BASE: base, CI } }).stderr;
  assert.match(run('no-such-commit', 'true'), /refused the base no-such-commit is not in this checkout, so nothing can be compared .*EXISTENCE_BASE=<commit>/);
  for (const [base, ci] of [['no-such-commit', ''], ['HEAD', 'true'], ['', 'true']]) assert.ok(!run(base, ci).includes('is not in this checkout'), base + ci);
});

check('an anchor that resolves nowhere is refused, whatever the baseline says', () => {
  const stale = ['test: a step nobody wrote', 'doc: a phrase nobody wrote', 'explained: nothing says this',
    'ui: no-such-knob', 'api: /api/none', 'mcp: none'];
  const root = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', [...FULL('beta'), ...stale]) });
  const out = findings(root).join('\n');
  for (const what of ['names no step', 'is no phrase of README.md', 'is no text of src', 'is no element id',
    'is no path of server/openapi.json', 'is no tool of server/mcp.json']) assert.match(out, new RegExp(what));
});

check('an element no test drives is no UI evidence', () => {
  const root = fixture({ 'test/e2e.cjs': E2E.replace("await page.click('#beta-knob'); ", '') });
  assert.ok(findings(root).some((f) => /ui: "beta-knob" is no element id of src\/\*\.html or site\/templates\/\*\.html, and no parameter of a receive block, that a test in test\/ drives/.test(f)));
});

check('a malformed record is refused: no front matter, an unknown key or column, a missing rule or document', () => {
  const root = fixture({
    '.ai/repo/features/broken.md': 'no front matter here\n',
    '.ai/repo/features/beta.md': FEATURE('beta', [...FULL('beta'), 'colour: blue', 'example: examples/none.mjs', 'example: README.md', 'example: examples/one.mjs', 'module: src/none.js', 'module: src/one.js'],
      '\n## Existence\n\n- colour: not applicable, colour is no column of the matrix at all\n')
      .replace('rules: [project.r]', 'rules: [project.r, project.none, project.advice]').replace('docs: [README.md]', 'docs: [docs/none.md]'),
    'examples/one.mjs': '', 'proofs/registry.json': '{ "src/one.js": {} }',
  });
  const out = findings(root).join('\n');
  assert.match(out, /## Evidence: unknown key colour/);
  assert.deepEqual([...out.matchAll(/(?:example|module): "([^"]+)" is (?:no example here|in no entry)/g)].map((m) => m[1]), ['examples/none.mjs', 'README.md', 'src/none.js'], 'a file that is there is no example yet');
  assert.match(out, /## Existence: unknown column colour/);
  assert.match(out, /rules: project\.none is no rule/);
  assert.match(out, /docs: docs\/none\.md is no Markdown file here/);
  assert.deepEqual(parseFeature('no front matter', 'x.md').errors, ['no front matter']);
  assert.match(parseFeature('---\nid: x\n---\n', 'x.md').errors.join(), /front matter has no title/);
  assert.match(out, /broken\.md: no front matter; status is none of stable, draft, deprecated/);
});

check('"not applicable" needs a reason, and a cell that has evidence cannot be declared not applicable', () => {
  const root = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !/^(api|mcp):/.test(e)),
    '\n## Existence\n\n- api_mcp: not applicable\n- ui: not applicable, beta has a knob after all, says this line\n') });
  const out = findings(root).join('\n');
  assert.match(out, /api_mcp needs "not applicable, <a reason/);
  assert.match(out, /ui is declared not applicable but has evidence/);
  const ok = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !/^(api|mcp):/.test(e)),
    '\n## Existence\n\n- api_mcp: not applicable, beta keeps its state in the page and serves nothing\n') });
  const r = gate(ok);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /not applicable: beta api_mcp: beta keeps its state in the page/);
});

check('modes: a step only the server or the simulator runs is no production check', () => {
  const steps = parseSteps(fixture(), 'test/e2e.cjs');
  const modes = Object.fromEntries(steps.map((s) => [s.name, s.modes.join(',')]));
  assert.deepEqual(modes, { 'alpha plays': 'sim,live,demo', 'beta plays': 'demo', 'gamma plays only beside a server': 'sim,live',
    'delta plays on the simulator': 'sim', 'epsilon (${MODE})': 'sim,demo' });
  const root = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').map((e) => e.replace('test: beta plays', 'test: gamma plays'))) });
  const out = findings(root).join('\n');
  assert.match(out, /beta\.md: deployed: a new gap/);
  // with no workflow at all nothing is enforced or deployed
  assert.deepEqual(parseCi(fixture({ '.github/workflows/ci.yml': null })).jobs, []);
  const bare = matrix(fixture({ '.github/workflows/ci.yml': null, 'native/a.rs': null }));
  assert.deepEqual(gapsOf(bare).alpha, ['enforced', 'deployed']);
});

check('a test the CI never runs enforces nothing', () => {
  const root = fixture({ '.github/workflows/ci.yml': CI.replace(/\n {6}- run: scripts\/rust-coverage\.sh out/, '')
    .replace('node test/e2e.cjs --mode sim', 'echo'), '.ai/repo/features/beta.md': FEATURE('beta',
    FULL('beta').map((e) => e.replace('test: beta plays', 'test: delta plays'))) });
  assert.ok(findings(root).some((f) => /beta\.md: enforced: a new gap/.test(f)));
});

check('a Node unit test is evidence by its check or its file, and enforces only where CI runs it', () => {
  const unit = "check('beta unit holds', () => {});\ncheck(`beta's other case`, () => {});\n";
  const ci = `${CI}      - run: node test/unit.test.mjs\n`.replace('  verify:', '      - run: node test/unit.test.mjs\n  verify:');
  const nodeOnly = FEATURE('beta', FULL('beta').map((e) => e.replace('test: beta plays', 'test: beta unit holds')
    .replace('test: test_beta', 'test: test/unit.test.mjs')));
  const root = fixture({ 'test/unit.test.mjs': unit, '.github/workflows/ci.yml': ci, '.ai/repo/features/beta.md': nodeOnly });
  assert.deepEqual(parseChecks(root, 'test/unit.test.mjs').map((c) => c.name),
    ['test/unit.test.mjs', 'beta unit holds', "beta's other case"]);
  const beta = matrix(root).rows.find((r) => r.id === 'beta');
  assert.deepEqual(beta.cells.tested.evidence.map((e) => e.text), ['beta unit holds', 'test/unit.test.mjs']);
  assert.equal(beta.cells.enforced.state, 'yes');
  assert.match(beta.cells.enforced.evidence[1].text, /^Unit and browser: beta unit holds$/);
  assert.equal(beta.cells.deployed.state, 'gap', 'a unit test is no production check');
  // the file is an anchor only by its whole path; a check matches by part of its name
  const partial = fixture({ 'test/unit.test.mjs': unit, '.ai/repo/features/beta.md': nodeOnly
    .replace('test: test/unit.test.mjs', 'test: unit.test') });
  assert.ok(findings(partial).some((f) => /beta\.md: test: "unit\.test" names no step/.test(f)));
  // not run by CI: tested still, enforced no longer
  const unrun = fixture({ 'test/unit.test.mjs': unit, '.ai/repo/features/beta.md': nodeOnly });
  assert.equal(matrix(unrun).rows.find((r) => r.id === 'beta').cells.enforced.state, 'gap');
});

check('--init writes the first baseline and refuses a second', () => {
  const root = fixture({ [BASELINE]: null, '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !e.startsWith('doc:'))) });
  assert.equal(readBaseline(root), null);
  const first = gate(root, '--init');
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.deepEqual(readBaseline(root), { beta: ['documented'] });
  const again = gate(root, '--init');
  assert.equal(again.status, 1);
  assert.match(again.stderr, /exists; it only shrinks/);
  const json = join(root, 'm.json');
  const j = gate(root, '--json', json);
  assert.equal(j.status, 0, j.stdout + j.stderr);
  assert.equal(JSON.parse(readFileSync(json, 'utf8')).rows.length, 2);
});

check('the README table says yes, n/a and gap, and links each yes to its evidence', () => {
  const root = fixture({ '.ai/repo/features/beta.md': FEATURE('beta', FULL('beta').filter((e) => !/^(api|mcp|doc):/.test(e)),
    '\n## Existence\n\n- api_mcp: not applicable, beta keeps its state in the page and serves nothing\n') });
  const table = markdownTable(matrix(root), 'https://example.org/');
  assert.match(table, /^\| Feature \| Tested \| Documented \| Enforced \| Landing \| Deployed \| Explained \| UI \| API \+ MCP \|/);
  assert.match(table, /\| \[beta\]\(\.ai\/repo\/features\/beta\.md\) \| \[yes\]\(test\/e2e\.cjs\) \| \*\*gap\*\* \|.*\[yes\]\(https:\/\/example\.org\/#feature-beta\).* \| n\/a \|$/m);
});

check('the repository itself holds', () => {
  const r = spawnSync(process.execPath, [GATE], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `existence: ${failures} failed` : 'existence: every case held');
process.exit(failures ? 1 : 0);

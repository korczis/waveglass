// The gate of project.every-control-tested against what it must refuse.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { join, judge } from '../scripts/ui-tested.mjs';

const whole = (control) => ({ page: { home: true }, address: { 'home q': true }, control });

test('a control one suite used is used, whichever suite it was', () => {
  const all = join([whole({ 'home button #go': false }), whole({ 'home button #go': true })]);
  assert.deepEqual(judge(all, {}).findings, []);
  assert.deepEqual(judge(all, {}).counts.control, { all: 1, used: 1 });
});
test('what nobody used is refused by name: a control, a page, a parameter', () => {
  const { findings } = judge(join([{ page: { home: false }, address: { 'home q': false }, control: { 'home button #go': false } }]), {});
  assert.deepEqual(findings, ['page home: never opened by a test in a browser', 'control home button #go: never used by a test in a browser',
    'address home q: never given in an address by a test in a browser']);
});
test('a reason lets a control pass, and is listed', () => {
  const r = judge(join([whole({ 'home button #usb': false })]), { untried: { 'control home button #usb': 'needs the device' } });
  assert.deepEqual([r.findings, r.untried], [[], ['control home button #usb: needs the device']]);
});
test('a reason that is empty, stale or for nothing is refused', () => {
  const of = (used, untried) => judge(join([whole({ 'home button #go': used })]), { untried }).findings.join('\n');
  assert.match(of(false, { 'control home button #go': ' ' }), /untried without a reason/);
  assert.match(of(true, { 'control home button #go': 'was hard' }), /is tried now/);
  assert.match(of(true, { 'control home button #gone': 'was hard' }), /no page has it/);
});
test('a field of a form is one control, whichever radio it is for and wherever the form stands', () => {
  const { window } = new JSDOM(`<div data-radio="loft"><input id="job-loft-tuning-freq" type="text"><details id="job-loft-advanced"><summary>More</summary></details></div>
    <div data-radio="attic-2"><input id="job-attic-2-tuning-freq" type="text"><details id="job-attic-2-advanced"><summary>More</summary></details></div>
    <div data-of="here"><input id="job-here-tuning-freq" type="text"><details id="job-here-advanced"><summary>More</summary></details></div>
    <input id="job-loft-tuning-freq-of-no-row" type="text">`, { url: 'http://localhost/', runScripts: 'outside-only' });
  const rules = { rows: /rows: (\[.*\])/.exec(readFileSync('ui/tested.rhai', 'utf8'))[1], kinds: [{ kind: 'button', selector: 'summary', proof: [] }, { kind: 'field', selector: 'input', proof: [] }] };
  window.eval(`(${readFileSync('test/ui-probe.js', 'utf8').replace(/^(\/\/.*\n)+/, '')})(${JSON.stringify({ ...rules, rows: JSON.parse(rules.rows), each: [], lists: [], drawn: [], build: '' })})`);
  assert.deepEqual([...new Set(window.__uiControls().map((c) => c.key))],
    ['other field #job-*-tuning-freq', 'other button #job-*-advanced summary', 'other field #job-loft-tuning-freq-of-no-row']);
});
test('what a library draws is named by its tag and class, not by an id it makes anew; a link by where it leads', async () => {
  const { window } = new JSDOM(`<div id="api" data-explorer><button id="+hsDtjk=" class="tablinks">Example</button><button id="Zz9/x=" class="tablinks inactive">Schema</button>
    <button class="btn execute big">Execute</button><button class="btn">Bare</button><select id="get_api_bands__id__json_select" class="content-type"></select><a href="/waveglass/bands/">Bands</a></div>
    <button id="own" class="tablinks">Not in it</button>`, { url: 'http://localhost/waveglass/', runScripts: 'outside-only' });
  const rules = await createRequire(import.meta.url)('./ui-record.cjs').readRules();
  window.eval(`(${readFileSync('test/ui-probe.js', 'utf8').replace(/^(\/\/.*\n)+/, '')})(${JSON.stringify({ ...rules, build: '' })})`);
  assert.deepEqual([...new Set(window.__uiControls().map((c) => c.key))], ['other button [data-explorer] button.tablinks', 'other button [data-explorer] button.execute',
    'other button [data-explorer] button', 'other picker [data-explorer] select.content-type', 'other link #api a>bands', 'other button #own']);
  assert.equal(window.__uiAll('other button [data-explorer] button.tablinks').length, 2);
});
test('a link a script makes to save a file and takes away is no control; one a reader can press is', async () => {
  const { window } = new JSDOM(`<a href="blob:http://localhost/1" download="response.json" style="display: none"></a><main><a href="blob:http://localhost/2" download="clip.wav">Save</a></main>
    <a href="/waveglass/bands/">Bands</a>`, { url: 'http://localhost/waveglass/', runScripts: 'outside-only' });
  const rules = await createRequire(import.meta.url)('./ui-record.cjs').readRules();
  window.eval(`(${readFileSync('test/ui-probe.js', 'utf8').replace(/^(\/\/.*\n)+/, '')})(${JSON.stringify({ ...rules, build: '' })})`);
  assert.deepEqual([...window.__uiControls().map((c) => c.key)], ['other link main a>blob:', 'other link body a>bands']);
});
test('readings that saw nothing are not whole', () => {
  assert.equal(judge(join([]), {}).findings.length, 3);
});
test('a suite leaves its reading where no folder was, and one that cannot be written fails the suite', () => {
  const dir = mkdtempSync(path(tmpdir(), 'ui-record-'));
  const suite = (out, end) => spawnSync(process.execPath, ['-e', `require('./test/ui-record.cjs').seen.page = { home: true }; ${end}`],
    { encoding: 'utf8', env: { ...process.env, WG_COVERAGE: out } });
  for (const end of ['', 'process.exit(0)']) {
    const out = path(dir, `fresh${end.length}/deep/cov-x.json`);
    assert.equal(suite(out, end).status, 0);
    assert.deepEqual(JSON.parse(readFileSync(out.replace('.json', '.ui.json'), 'utf8')), { page: { home: true } });
  }
  writeFileSync(path(dir, 'file'), 'no folder can stand here');
  for (const end of ['', 'process.exit(0)']) {
    const r = suite(path(dir, 'file/cov-x.json'), end);
    assert.notEqual(r.status, 0, 'a lost reading is a failure');
    assert.match(r.stderr, /ui-record: the reading is lost: /);
  }
  assert.equal(suite(path(dir, 'file/cov-x.json'), 'process.exit(3)').status === 0, false);
});
test('the command refuses a missing reading and an unused control, and passes a used one', () => {
  const dir = mkdtempSync(path(tmpdir(), 'ui-tested-'));
  const file = (name, v) => { const f = path(dir, name); writeFileSync(f, JSON.stringify(v)); return f; };
  const run = (...a) => spawnSync(process.execPath, ['scripts/ui-tested.mjs', ...a], { encoding: 'utf8' });
  assert.equal(run().status, 1);
  assert.match(run(path(dir, 'none.json')).stdout, /no reading .*none\.json/);
  const bad = run(file('bad.json', whole({ 'home button #never': false })));
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /REFUSED control home button #never/);
  const out = path(dir, 'counts.json');
  assert.match(execFileSync(process.execPath, ['scripts/ui-tested.mjs', file('good.json', whole({ 'home button #go': true })), '--json', out], { encoding: 'utf8' }), /1 of 1 control;|1 of 1 control,/);
});

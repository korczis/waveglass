// The gate of project.every-control-tested against what it must refuse.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import test from 'node:test';
import { join, judge } from '../scripts/ui-tested.mjs';

const whole = (control) => ({ page: { home: true }, address: { 'home ?q': true }, control });

test('a control one suite used is used, whichever suite it was', () => {
  const all = join([whole({ 'home button #go': false }), whole({ 'home button #go': true })]);
  assert.deepEqual(judge(all, {}).findings, []);
  assert.deepEqual(judge(all, {}).counts.control, { all: 1, used: 1 });
});
test('what nobody used is refused by name: a control, a page, a parameter', () => {
  const { findings } = judge(join([{ page: { home: false }, address: { 'home ?q': false }, control: { 'home button #go': false } }]), {});
  assert.deepEqual(findings, ['page home: never opened by a test in a browser', 'control home button #go: never used by a test in a browser',
    'address home ?q: never given in an address by a test in a browser']);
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
test('readings that saw nothing are not whole', () => {
  assert.equal(judge(join([]), {}).findings.length, 3);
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

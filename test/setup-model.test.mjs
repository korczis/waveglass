// What the set-up view decides about radios (src/setup-model.js). Run: node --test test/setup-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

await import('../src/setup-model.js');
const { own, same, changed, idOf, standing, plan } = globalThis.WaveglassSetupModel;
const attic = { id: 'attic', name: 'Attic', driver: 'sim', revision: 3, state: { process: 'up' } };

test('what the server leaves out is empty, and its own words of a radio are not the operator\'s', () => {
  assert.deepEqual(own(attic), { id: 'attic', name: 'Attic', driver: 'sim', device: {}, enabled: false, start: {} });
  assert.ok(same({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 }));
  assert.ok(!same([1, 2], [2, 1]));
  assert.deepEqual(changed(attic, { ...attic, state: {}, enabled: true, start: { freq: 1 } }), ['start', 'enabled']);
});

test('a name gives an id the server takes, and one nobody has', () => {
  assert.equal(idOf('Půda č. 2', []), 'puda-c-2');
  assert.equal(idOf('***', ['radio', 'radio-2']), 'radio-3');
  assert.match(idOf('x'.repeat(27) + ' long', ['x'.repeat(27)]), /^x{27}-2$/);
});

test('a draft stands, is renewed, or clashes with what somebody else saved', () => {
  const now = { ...attic, revision: 4, name: 'Theirs' };
  assert.equal(standing({ ...own(attic), name: 'Mine' }, attic, attic), 'keep');
  assert.equal(standing(null, attic, now), 'renew');
  assert.equal(standing(own(attic), attic, now), 'renew');
  assert.equal(standing({ ...own(attic), name: 'Mine' }, attic, now), 'clash');
  assert.equal(standing({ ...own(attic), name: 'Mine' }, attic, { ...attic, revision: 4 }), 'renew');
  // a job is set in a form of its own: it takes no draft of the settings away
  const works = { ...attic, revision: 4, job: { kind: 'watch' } };
  assert.deepEqual([standing({ ...own(attic), name: 'Mine' }, attic, works), standing(null, attic, works), changed(attic, works), own(works).job], ['keep', 'renew', ['job'], { kind: 'watch' }]);
});

test('an import is told a line a radio', () => {
  const was = [attic, { ...attic, id: 'b' }, { ...attic, id: 'c' }];
  const next = [{ ...attic, name: 'Loft' }, was[1], { ...attic, id: 'd' }];
  assert.deepEqual(plan(was, next).map((l) => [l.what, l.radio.id, l.fields]), [['changed', 'attic', ['name']], ['same', 'b', []], ['added', 'd', []], ['removed', 'c', []]]);
});

// The rules of a receive profile as the page asks them, of the module scripts/native.sh builds: the cases
// native/rhai/tests/rules.rs holds the library to, and the proven ones. Run: node --test test/rules.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/bands.js';
import '../src/rules.js';
import { guards } from './guards.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const { of, floors, said } = globalThis.WaveglassRules;
const module = new WebAssembly.Module(read('src/wasm/rhai.wasm'));
const asks = of(module, globalThis.WaveglassBands.asker);
const CASES = JSON.parse(read('test/rule-cases.json'));

test('every case is answered as the library answers it', () => {
  for (const c of CASES.cases) {
    const line = JSON.stringify(c);
    const given = { ...CASES[c.name], ...c.given };
    if (c.rule === null || c.refused !== undefined) continue; // the page asks nothing then, see below
    const by = asks({ [c.name]: c.rule })(c.name, given);
    assert.deepEqual(by.value, c.value, line);
    if (c.wrong) assert.ok(by.wrong.includes(c.wrong), `${line}: ${by.wrong}`); else assert.equal(by.wrong, undefined, line);
  }
});
test('a profile without rules is not asked, and one asks only for what it decides', () => {
  assert.deepEqual([asks(undefined), asks({})], [null, null]);
  assert.equal(asks({ afc: '0' })('squelch', CASES.squelch), null);
});
test('a rule that is not taken leaves the usual decision and says so', () => {
  const by = asks({ floor: 'nothing' })('floor', CASES.floor);
  assert.deepEqual([by.value, by.wrong.includes('nothing')], [CASES.floor.usual, true]);
  assert.equal(asks({ squelch: '' })('squelch', CASES.squelch), null, 'no text, no rule');
});
test('the usual squelch is the proven one', () => {
  for (const [[open, noise, opens, closes], answer, line] of guards('Rules', 'quieted')) {
    const given = { ...CASES.squelch, open, noise_db: noise / 10, open_db: opens / 10, close_db: closes / 10 };
    assert.equal(asks({ squelch: 'usual' })('squelch', given).value, answer, line);
  }
});
test('a frame is held against the floors a rule gives, a frame of one floor too', () => {
  const ask = asks({ floor: 'raise(usual, 5)' });
  assert.deepEqual(floors(ask, { floor: -80, floors: [-80, -70] }).value, [-75, -65]);
  assert.deepEqual(floors(ask, { floor: -80 }).value, new Array(33).fill(-75));
  assert.equal(floors(null, { floor: -80 }), null);
});
test('the interpreter is loaded with the first rules, and after a failure with the next tuning', async () => {
  const [loads, rules] = [[], { floor: 'median' }];
  let fails = true;
  const late = globalThis.WaveglassRules.late(async () => { loads.push(1); if (fails) throw new Error('no line'); return module; });
  assert.deepEqual([late(undefined), loads.length], [null, 0]);
  assert.deepEqual([late(rules), late(rules), loads.length], [null, null, 1]);
  await new Promise(setImmediate);
  fails = false;
  // why it did not come is said of every decision, which stands as it is, until it is there
  const lost = late(rules);
  assert.deepEqual([lost.wrong, lost('floor', { usual: 7 }), lost('squelch', { usual: 1 }), loads.length], ['no line', { value: 7, wrong: 'no line' }, null, 1]);
  assert.equal(said({ squelch: 'usual' }, null, lost).wrong, 'no line', 'where the frame asks no rule of its own too');
  assert.deepEqual([late({ ...rules }).wrong, late(undefined), loads.length], ['no line', null, 2]);
  await new Promise(setImmediate);
  assert.deepEqual([late(rules)('floor', CASES.floor).value, said(rules, late(rules)).wrong], [[-80, -80, -80], null]);
});
test('what a frame says of the rules', () => {
  assert.equal(said(undefined), null);
  assert.deepEqual(said({ afc: '0', squelch: 'usual' }, null, { value: 1 }), { for: ['afc', 'squelch'], wrong: null });
  assert.deepEqual(said({ afc: '0' }, { wrong: 'late' }), { for: ['afc'], wrong: 'late' });
});

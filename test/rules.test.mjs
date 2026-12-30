// The rules of a receive profile as the page asks them, of the module scripts/native.sh builds: the cases
// native/rhai/tests/rules.rs holds the library to, and the proven ones. Run: node --test test/rules.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import '../src/bands.js';
import '../src/rules.js';
import { guards } from './guards.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const { of, floors, said } = globalThis.WaveglassRules;
const module = new WebAssembly.Module(read('src/wasm/rhai.wasm'));
const asks = of(module, globalThis.WaveglassBands.asker);
/** The page's own words, in Czech. */
const czech = () => {
  const page = createContext({ document: { documentElement: { lang: 'cs' }, getElementById: () => ({ textContent: JSON.stringify(JSON.parse(read('i18n/cs.json')).messages) }) } });
  runInContext(String(read('src/i18n.js')), page);
  return page.WaveglassI18n;
};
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
test('all the radios of a page ask one interpreter, which keeps nothing between two of them', async (t) => {
  let made = 0;
  const { Instance } = WebAssembly;
  t.mock.method(WebAssembly, 'Instance', function (...a) { made += 1; return new Instance(...a); });
  const its = new WebAssembly.Module(read('src/wasm/rhai.wasm'));
  const [floor, other] = [{ floor: 'raise(usual, 5)' }, { floor: 'median', squelch: '!usual' }];
  const radios = [];
  for (let i = 0; i < 50; i++) { // a radio chosen again and again
    const late = globalThis.WaveglassRules.late(async () => its);
    late(floor);
    await new Promise(setImmediate);
    radios.push(late);
  }
  assert.equal(made, 1);
  // what one is told changes nothing for the next: a rule refused, one that fails, another profile, in any order
  const alone = (rules, name) => of(its, globalThis.WaveglassBands.asker)(rules)(name, CASES[name]);
  const bad = [{ floor: 'nothing' }, { floor: '(' }, { squelch: '1 +' }];
  for (const [i, late] of radios.entries()) {
    const wrong = bad[i % 3];
    const [name] = Object.keys(wrong);
    assert.deepEqual(late(wrong)(name, CASES[name]), alone(wrong, name));
    assert.deepEqual(late(floor)('floor', CASES.floor), alone(floor, 'floor'));
    assert.deepEqual(late(other)('squelch', CASES.squelch), alone(other, 'squelch'));
  }
});
test('an interpreter that finds no room is said, as one that did not load', async (t) => {
  t.mock.method(WebAssembly, 'Instance', function () { throw new RangeError('Out of memory'); });
  const late = globalThis.WaveglassRules.late(async () => new WebAssembly.Module(read('src/wasm/rhai.wasm')));
  const rules = { floor: 'median' };
  late(rules);
  await new Promise(setImmediate);
  assert.deepEqual(late(rules)('floor', { usual: 7 }), { value: 7, wrong: 'Out of memory' });
});
test('an interpreter that did not come is asked for again with the next tuning of the same rules, not with every frame', async () => {
  const [rules, [first, second, third]] = [{ floor: 'median' }, [{}, {}, {}]];
  let loads = 0;
  const waits = [];
  const late = globalThis.WaveglassRules.late(() => { loads += 1; return new Promise((...ends) => { waits.push(ends); }); });
  for (let i = 0; i < 9; i++) late(rules, first);
  late(rules, second);
  assert.equal(loads, 1, 'one that is loading is waited for');
  waits[0][1](new RangeError('Out of memory'));
  await new Promise(setImmediate);
  for (let i = 0; i < 9; i++) assert.equal(late(rules, second).wrong, 'Out of memory');
  assert.equal(loads, 2);
  waits[1][1](new Error('no line'));
  await new Promise(setImmediate);
  for (let i = 0; i < 9; i++) late(rules, second);
  assert.equal(loads, 2);
  late(rules, third);
  waits[2][0](module);
  await new Promise(setImmediate);
  assert.deepEqual(late(rules, third)('floor', CASES.floor).value, [-80, -80, -80]);
  // the radios of this page tell it of each tune by their settings, which are new with it
  for (const f of ['src/demo.js', 'src/usb.js']) assert.match(String(read(f)), /const ask = asks\(rules, params\);/, f);
});
test('the page says in its own language that a rule found no memory', () => {
  const app = String(read('src/app.js'));
  const line = app.slice(app.indexOf('    const broke = '), app.indexOf('    // the invented stations have pages'));
  const says = { textContent: '' };
  const shows = new Function('frame', '$', 'say', 'heard', line);
  const { say, heard } = czech();
  shows({ rules: { wrong: 'WebAssembly.Instance(): Out of memory: Cannot allocate Wasm memory for new instance' } }, () => says, say, heard);
  assert.equal(says.textContent, 'Pravidlo neplatí: tomuto prohlížeči na to nezbývá paměť. Rozhoduje se obvyklým způsobem.');
  assert.equal(heard('the receiver could not be loaded: Out of memory'), 'přijímač se nepodařilo načíst: tomuto prohlížeči na to nezbývá paměť');
  assert.deepEqual([heard(undefined), heard('nonsense')], [undefined, 'nonsense']);
});
test('what a frame says of the rules', () => {
  assert.equal(said(undefined), null);
  assert.deepEqual(said({ afc: '0', squelch: 'usual' }, null, { value: 1 }), { for: ['afc', 'squelch'], wrong: null });
  assert.deepEqual(said({ afc: '0' }, { wrong: 'late' }), { for: ['afc'], wrong: 'late' });
});

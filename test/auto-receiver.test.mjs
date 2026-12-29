// When the receiver follows the frequency (src/auto-receiver.js), over the shipped profiles and modules.
// Run: node --test test/auto-receiver.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/band-list.js';
import '../src/modules.js';
import '../src/profiles.js';
import '../src/auto-receiver.js';
import { registry } from './receivers.mjs';

const { picked, next, theirs, over, silent } = globalThis.WaveglassAutoReceiver;
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const { modules } = json('server/modules.json');
const kinds = globalThis.WaveglassProfiles.of(json('server/profiles.json').registry.profiles);
const LOOKS = 'waveglass.profile.analysis.spectrum';
const at = (mhz) => globalThis.WaveglassModules.resolve(modules, { freq: mhz * 1e6, listen: mhz * 1e6, rate: 8e6 }).band;

test('a link of the page says a receiver was picked only with hand=1; one written by somebody means what it says', () => {
  const q = (s) => new URLSearchParams(s);
  assert.equal(picked(q('f=98')), false);
  assert.equal(picked(q('f=98&m=nfm')), true);
  assert.equal(picked(q('f=98&m=nfm&de=50&hb=1&st=1')), false);
  assert.equal(picked(q('f=98&m=nfm&de=50&hb=1&st=1&hand=1')), true);
  assert.equal(picked(q('f=98&hand=1')), false, 'no receiver is named');
});
test('the three links the owner reported on 2026-12-27 play no noise by themselves', () => {
  const reported = [[445.1, 'nfm'], [204.6, 'wfm'], [400.2, 'nfm']];
  const told = reported.map(([mhz, now]) => { const band = at(mhz); const go = next({ hand: false, now, band }, kinds); return [band.label, go, silent({ hand: false, now: go || now, band }, kinds)]; });
  assert.deepEqual(told, [['Land mobile', null, false], ['T-DAB+', LOOKS, true], ['Sondes', LOOKS, true]]);
});
test('it goes over only to a receiver the radio has and does not run yet, and never against the hand', () => {
  const air = at(121.5);
  assert.equal(next({ hand: false, now: 'nfm', band: air }, kinds), 'am');
  assert.equal(next({ hand: false, now: 'am', band: air }, kinds), null);
  assert.equal(next({ hand: true, now: 'nfm', band: air }, kinds), null);
  assert.equal(next({ hand: false, now: 'nfm', band: undefined }, kinds), null, 'outside every band');
  assert.equal(next({ hand: false, now: 'nfm', band: { ...air, mode: 'nobody' } }, kinds), null, 'not in this radio');
  assert.equal(next({ hand: false, now: 'nobody', band: air }, kinds), 'am', 'what ran is not known here');
});
test('a receiver that is not the band\'s own stays while somebody else is on the radio, and is only left behind with nobody there', () => {
  const fm = at(99.1);
  assert.equal(theirs({ radio: { viewers: 1, listeners: 0 }, now: 'nfm', band: fm }, kinds), true, 'another one looks');
  assert.equal(theirs({ radio: { viewers: 0, listeners: 1 }, now: 'nfm', band: fm }, kinds), true, 'another one listens');
  assert.equal(theirs({ radio: { viewers: 0, listeners: 0 }, now: 'nfm', band: fm }, kinds), false, 'alone');
  assert.equal(theirs({ radio: { viewers: 1, listeners: 0, job_viewers: 1 }, now: 'nfm', band: fm }, kinds), false, 'alone with its job');
  assert.equal(theirs({ radio: { viewers: 2, listeners: 0, job_viewers: 1 }, now: 'nfm', band: fm }, kinds), true, 'another one looks beside its job');
  for (const radio of [undefined, {}]) assert.equal(theirs({ radio, now: 'nfm', band: fm }, kinds), false, 'an older program says no number');
  assert.equal(theirs({ radio: { viewers: 2, listeners: 1 }, now: 'wfm', band: fm }, kinds), false, 'the band\'s own was picked by nobody');
  assert.equal(theirs({ radio: { viewers: 1 }, now: 'nfm', band: undefined }, kinds), false, 'outside every band none is the own');
});
test('a receiver the page took by itself has the squelch and the rules of its own, not what waited for the one before', async () => {
  const all = await registry();
  const radio = globalThis.WaveglassProfiles.chosen(all);
  const go = (update) => radio.set(radio.ask(update, { rate: 8e6, offset: 0 }));
  const { default: shipped } = kinds.get('nfm').parameters.squelch;
  assert.ok(shipped > 0, 'a voice channel is silent between calls');
  go({ mode: 'am', parameters: { squelch: 0, width: 6000 } });
  // the squelch was moved, and the dial left for handhelds before it was sent
  const given = { listen: 446.05625e6 };
  const update = { ...over({ parameters: { squelch: 9 }, width: 5000, ...given }, given), mode: next({ hand: false, now: 'am', band: at(446.05625) }, kinds) };
  assert.deepEqual(update, { listen: 446.05625e6, mode: 'nfm' });
  go({ mode: update.mode, parameters: update.parameters });
  assert.equal(radio.how.values.squelch, shipped);
  assert.deepEqual(over({ parameters: { squelch: 9 }, width: 5000 }, { mode: 'nfm', width: 5000 }), { width: 5000 }, 'what the tune says itself stays');
  // a band may name a receiver of one's own, which decides by an expression of its own
  const { id } = await all.install(readFileSync(new URL('../docs/examples/profiles/only-our-group.rhai', import.meta.url), 'utf8'), true);
  const mine = globalThis.WaveglassProfiles.of(all.registry.profiles);
  const own = next({ hand: false, now: 'nfm', band: { mode: id } }, mine);
  go({ mode: own, parameters: over({ parameters: { squelch: 9 } }, {}).parameters });
  assert.deepEqual([own, radio.how.rules, radio.how.values.squelch], [id, mine.get(id).rules, mine.get(id).parameters.squelch.default]);
  assert.ok(radio.how.rules.squelch);
  radio.leave();
});
test('nothing to listen to: a receiver without sound, or a band without any unless the hand asked', () => {
  const dab = at(204.6);
  assert.equal(silent({ hand: true, now: LOOKS, band: dab }, kinds), true);
  assert.equal(silent({ hand: false, now: 'nfm', band: dab }, kinds), true, 'an older radio stays in NFM');
  assert.equal(silent({ hand: true, now: 'wfm', band: dab }, kinds), false);
  assert.equal(silent({ hand: false, now: 'nfm', band: undefined }, kinds), false);
});
test('no module that has nothing to hear names a receiver with sound, and every other one names one', () => {
  for (const b of modules) assert.equal(kinds.hears(b.mode), b.audible, `${b.id} (${b.label}): ${b.mode}`);
});
test('every numbered channel of the plan that is wide leads to its own module over its whole width', () => {
  const wide = modules.filter((b) => b.use && b.width > 1e6 && b.plan.length > 1);
  assert.ok(wide.some((b) => b.label === 'T-DAB+'));
  for (const b of wide) for (const c of b.plan) for (const off of [-0.4, 0, 0.4]) {
    const found = at(c.mhz + (off * b.width) / 1e6);
    assert.ok(found.width > 1e6, `${b.label} ${c.name} ${off}: ${found.label}`);
  }
});

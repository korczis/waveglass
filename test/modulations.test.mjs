// The menu of every modulation (src/modulations.js) and the snapshot it is drawn from (scripts/modulations.mjs).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/profiles.js';
import '../src/modulations.js';
import { main, planned, snapshot, text } from '../scripts/modulations.mjs';

const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const { modulations } = json('server/modulations.json');
const { profiles } = json('server/profiles.json').registry;
const { families, menu, STATES } = globalThis.WaveglassModulations;
const kinds = globalThis.WaveglassProfiles.of(profiles);
const plain = { esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), word: (w) => (w && w.en) || String(w), say: (s) => s };

test('every modulation is in the menu once, under its family, and only what the radio receives can be chosen', () => {
  const groups = families(modulations, kinds);
  assert.deepEqual(groups.flatMap((g) => g.rows.map((r) => r.id)), modulations.map((m) => m.id));
  const n = Object.fromEntries(STATES.map((s) => [s, groups.flatMap((g) => g.rows).filter((r) => r.state === s).length]));
  assert.equal(STATES.reduce((sum, s) => sum + n[s], 0), modulations.length);
  assert.ok(n.here >= 3 && n.planned > 0);
  const html = menu(modulations, kinds, plain);
  assert.equal(html.match(/data-modulation=/g).length, modulations.length);
  for (const [, state, rest] of html.matchAll(/data-state="(\w+)"([^>]*)>/g)) assert.equal(rest.includes('disabled'), state !== 'here');
  assert.match(html, /<option value="waveglass\.profile\.analysis\.spectrum"/, 'a receiver that is no modulation stays');
  assert.deepEqual([...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]).sort(), profiles.map((p) => p.id).sort(), 'every receiver is offered once');
});
test('beside the menu and the steps stand only squares, so both can be read on a phone', () => {
  const { document } = new JSDOM(readFileSync(new URL('../src/index.html', import.meta.url), 'utf8')).window;
  const box = document.getElementById('in-profile').parentElement;
  // under the row of the five buttons; what is hidden, and the settings, which open under it, take no room
  const row = [...box.children].slice([...box.children].findIndex((e) => e.id === 'mode-group') + 1).filter((e) => !['sr-only', 'hidden'].some((c) => e.classList.contains(c)));
  assert.deepEqual(row.map((e) => e.id), ['in-profile', 'btn-settings', 'in-step', 'now-mode']);
  const [lists, others] = [row.filter((e) => e.matches('select')), row.filter((e) => !e.matches('select'))];
  assert.ok(lists.every((e) => e.classList.contains('max-lg:flex-1')) && box.classList.contains('gap-2'));
  for (const e of others) {
    assert.ok(['h-11', 'w-11', 'shrink-0'].every((c) => e.classList.contains(c)), `${e.id} is 44 px square`);
    assert.ok(e.querySelector('.sr-only').textContent.trim() && e.querySelector('svg[aria-hidden="true"]'), `${e.id} has a sign, and a name for a reader`);
  }
  assert.match(document.getElementById('btn-settings').title, /^Settings: /);
  const inside = 390 - 64; // px at a 390 px phone, as test/profiles.cjs finds it
  assert.ok((inside - 8 * (row.length - 1) - 44 * others.length) / lists.length >= 100);
});
test('a row opens by itself once a profile brings its block, and one receiver is offered once', () => {
  const own = { ...profiles[0], id: 'x.phase', aliases: [], compose: { receiver: { block: 'waveglass.block.algoglyph.qpsk' } }, presentation: { ...profiles[0].presentation, quick: undefined } };
  const before = profiles.filter((p) => !p.table); // as a radio older than the receivers of symbols has them
  const [older, more] = [before, [...before, own]].map(globalThis.WaveglassProfiles.of);
  const at = (k, id) => families(modulations, k).flatMap((g) => g.rows).find((r) => r.id === id);
  assert.equal(at(kinds, 'qpsk').receiver, 'waveglass.profile.symbols.qpsk', 'the shipped one');
  assert.deepEqual([at(older, 'qpsk').state, at(more, 'qpsk').state, at(more, 'qpsk').receiver], ['live', 'here', 'x.phase']);
  assert.equal(at(kinds, 'ofdm').state, 'read');
  const heard = families(modulations, kinds, json('server/protocols.json').protocols).flatMap((g) => g.rows).filter((r) => r.state === 'devices').map((r) => r.id);
  assert.deepEqual(heard, ['ook', 'ppm'], 'remotes and aircraft are read without choosing a receiver');
  const bare = families(modulations, { list: [{ id: 'x.bare' }] }).flatMap((g) => g.rows);
  assert.ok(bare.every((r) => r.receiver === null && r.state !== 'here'), 'a profile that names no modulation and no block opens no row');
  const twice = [{ id: 'qpsk', name: 'A', family: 'f', family_name: 'F' }, { id: 'qpsk', name: 'B', family: 'f', family_name: 'F' }];
  assert.equal(menu(twice, more, plain).match(/value="x\.phase"/g).length, 1);
});

test('what is used at a frequency stands first, with the receiver of the band there', () => {
  const names = { fm: 'FM', ofdm: 'OFDM', 'am-dsb': 'AM (A3E)', odd: 'Odd' };
  const { protocols } = json('server/protocols.json');
  const { used } = globalThis.WaveglassModulations;
  const at = (ids, mode) => used(ids, names, modulations, kinds, protocols, mode);
  assert.deepEqual(['wfm', 'nfm', 'am'].map((m) => kinds.name(at(['fm'], m)[0].receiver)), ['wfm', 'nfm', 'nfm']);
  const CB = 'waveglass.profile.analog.fm.citizens-band';
  assert.deepEqual([at(['fm'], CB)[0], at(['am-dsb'], CB)[0].receiver].map((r) => r.receiver || r), [CB, 'waveglass.profile.analog.am.voice'], 'FM on CB is the receiver of CB');
  assert.equal(kinds.name(at(['fm'], 'x.unknown')[0].receiver), 'nfm', 'a band whose receiver this radio lacks');
  assert.deepEqual(at(['ofdm', 'odd'], 'nfm').map((r) => [r.state, r.receiver]), [['read', null], ['read', null]]);
  // TETRA sends pi/4-DQPSK by itself, DAB+ on the carriers of OFDM
  const digital = (carried) => used(['ofdm', 'pi4-dqpsk'], names, modulations, kinds, protocols, 'nfm', carried).map((r) => [r.state, !!r.receiver]);
  assert.deepEqual([digital([]), digital(['pi4-dqpsk'])], [[['read', false], ['here', true]], [['read', false], ['carried', false]]]);
  assert.match(menu(modulations, kinds, plain, protocols, used(['pi4-dqpsk'], { 'pi4-dqpsk': 'D' }, modulations, kinds, protocols, 'nfm', ['pi4-dqpsk'])), /data-used="pi4-dqpsk" data-state="carried" disabled>D · here only inside OFDM</);
  const html = menu(modulations, kinds, plain, protocols, at(['am-dsb', 'ofdm'], 'am'));
  assert.match(html, /<optgroup label="Used at this frequency"><option value="[^"]+" data-used="am-dsb" data-state="here">AM \(A3E\)<\/option><option value="" data-used="ofdm" data-state="read" disabled>/);
  // every modulation a signal of the knowledge base is sent in has its row
  const records = json('server/knowledge.json').records;
  const sent = [...new Set(records.filter((r) => r.kind === 'signal').flatMap((r) => r.modulation || []))];
  assert.deepEqual(sent.filter((id) => !used([id], {}, modulations, kinds, protocols, 'nfm')[0].state), []);
});

const row = { id: 'qam-4', name: '4-QAM', family: 'q', family_name: 'Q', aliases: [], live: true, source: 's', settings: [] };
const entry = (id, status) => ({ id, status, title: id });
const REV = 'a'.repeat(40);
const net = (answers) => async (url) => {
  const found = Object.entries(answers).find(([end]) => url.endsWith(end));
  if (!found) throw new Error('no network');
  const [, body] = found;
  return typeof body === 'number' ? { ok: false, status: body } : { ok: true, headers: new Headers(), json: async () => body, text: async () => body };
};
test('a planned modulation is one no row is yet', () => {
  assert.deepEqual(planned([entry('qam-modulation', 'planned'), entry('delta-modulation', 'planned'), entry('am-modulation', 'live'), entry('gold-codes', 'planned')], [row]).map((p) => p.id), ['delta-modulation']);
  assert.throws(() => snapshot({}, [], REV), /no list/);
});
test('the snapshot is written, checked, and says when it cannot tell', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-mod-'));
  mkdirSync(join(dir, 'server'));
  const said = [];
  const run = (answers, ...argv) => main(['--root', dir, ...argv], { log: (l) => said.push(l), err: (l) => said.push(l), fetchImpl: net(answers) });
  const good = { 'catalogue.json': { entries: [entry('delta-modulation', 'planned')] }, 'revision.txt': REV, 'reference.result.json': { result: { modulations: [row] } } };
  try {
    assert.equal(await run(good), 0);
    const kept = JSON.parse(readFileSync(join(dir, 'server/modulations.json'), 'utf8'));
    assert.deepEqual([kept.revision, kept.modulations.map((m) => m.id), 'settings' in kept.modulations[0]], [REV, ['qam-4', 'delta-modulation'], false]);
    assert.equal(await run({ ...good, 'revision.txt': 'b'.repeat(40) }, '--check'), 0, 'another revision with the same rows is no change');
    writeFileSync(join(dir, 'server/modulations.json'), text({ ...kept, modulations: [] }));
    assert.equal(await run(good, '--check'), 1);
    assert.equal(await run({}, '--check'), 12);
    assert.equal(await run({ ...good, 'revision.txt': 'x' }, '--check'), 12);
    assert.equal(await run({ 'catalogue.json': good['catalogue.json'], 'revision.txt': REV }), 12);
    assert.equal(await run({ ...good, 'reference.result.json': 500 }), 12);
    assert.equal(await run({ ...good, 'reference.result.json': 404 }), 1);
  } finally { rmSync(dir, { recursive: true }); }
});

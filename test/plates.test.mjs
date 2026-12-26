// scripts/plates.mjs derives the DSP chain's algoglyph plates and checks them: proven here
// against catalogues made for the purpose, a fake fetch, and a scratch copy of the repository.
//
//   NODE_V8_COVERAGE=<dir> node test/plates.test.mjs   exit 0 every case held, 1 not
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BEGIN, END, compare, current, deriveStages, fetchCatalogue, main, makeSnapshot, pickEntries,
  plateUrl, renderChainHtml, renderReadme, replaceRegion,
} from '../scripts/plates.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://example.test/ag/';
let failures = 0;
const cases = [];
const check = (name, fn) => cases.push([name, fn]);

const MAP = { stages: [
  { id: 'fft', name: 'FFT', part: 'spectrum', modes: null, does: 'power per bin', entry: 'fft-butterfly' },
  { id: 'pll', name: 'Pilot <PLL>', part: 'receiver', modes: ['wfm'], does: 'locks | to 19 kHz', entry: 'digital-pll' },
  { id: 'rds', name: 'RDS', part: 'receiver', modes: ['wfm', 'nfm', 'am'], does: 'blocks', entry: null },
  { id: 'nco', name: 'NCO', part: 'receiver', modes: ['am'], does: 'mixes', entry: 'direct-digital-synthesis' },
] };
const CATALOGUE = { entries: [
  { id: 'fft-butterfly', status: 'live', title: 'Fast Fourier transform' },
  { id: 'digital-pll', status: 'planned', title: 'Digital phase-locked loop' },
  { id: 'direct-digital-synthesis', status: 'planned', title: 'Direct digital synthesis' },
  { id: 'other', status: 'live', title: 'Other' },
] };
const REV = 'a'.repeat(40);
const META = { base: BASE, revision: REV, lastModified: '2026-12-13T08:06:17.000Z', fetched: '2026-12-14' };
const withEntries = (changes) => ({ entries: CATALOGUE.entries.map((e) => ({ ...e, ...(changes[e.id] || {}) }))
  .filter((e) => !e.gone) });

// A fetch that answers from a table of path -> {status, body, headers}; a missing path throws.
const fakeFetch = (table) => async (url) => {
  const hit = table[url.replace(BASE, '')];
  if (!hit) throw new Error('fetch failed');
  const body = typeof hit.body === 'string' ? hit.body : JSON.stringify(hit.body);
  return new Response(body, { status: hit.status || 200, headers: hit.headers || {} });
};
const served = (catalogue, extra = {}) => fakeFetch({
  'catalogue.json': { body: catalogue, headers: { 'last-modified': 'Sun, 13 Dec 2026 08:06:17 GMT' } },
  'revision.txt': { body: REV + '\n' }, ...extra,
});

// A scratch repository: the map, a snapshot and a README with the markers.
function scratch(map = MAP, catalogue = CATALOGUE) {
  const dir = mkdtempSync(join(tmpdir(), 'wg-plates-'));
  mkdirSync(join(dir, 'server'));
  writeFileSync(join(dir, 'server/dsp-chain.json'), JSON.stringify(map));
  const snap = makeSnapshot(map, catalogue, META);
  writeFileSync(join(dir, 'server/algoglyph-plates.json'), JSON.stringify(snap, null, 2) + '\n');
  writeFileSync(join(dir, 'README.md'), `# x\n\n${BEGIN}\n${renderReadme(snap)}\n${END}\nrest\n`);
  return dir;
}
const quiet = () => { const out = { log: [], err: [] };
  return [out, { log: (m) => out.log.push(m), err: (m) => out.err.push(m) }]; };
const run = async (args, fetchImpl) => { const [out, io] = quiet();
  return { code: await main(args, { ...io, fetchImpl }), ...out }; };

check('the entries the map names, as the catalogue has them; one it lacks is absent', () => {
  const e = pickEntries(withEntries({ 'digital-pll': { gone: true } }), MAP);
  assert.deepEqual(e['fft-butterfly'], { status: 'live', title: 'Fast Fourier transform' });
  assert.deepEqual(e['digital-pll'], { status: 'absent', title: null });
  assert.equal(Object.keys(e).length, 3, 'a stage with no entry names none');
  assert.throws(() => pickEntries({ nodes: [] }, MAP), /not an algoglyph catalogue/);
});

check('a stage links only to a live plate; planned and none are plain', () => {
  const s = deriveStages(MAP, pickEntries(CATALOGUE, MAP), BASE);
  assert.equal(s[0].plate.url, `${BASE}#/p/fft-butterfly`);
  assert.equal(s[0].plate.url, plateUrl(BASE, 'fft-butterfly'));
  assert.deepEqual(s[1].plate, { id: 'digital-pll', title: 'Digital phase-locked loop', status: 'planned', url: null });
  assert.deepEqual(s[2].plate, { id: null, title: null, status: 'none', url: null });
  assert.throws(() => deriveStages(MAP, {}, BASE), /no entry fft-butterfly: run node scripts\/plates.mjs --refresh/);
  assert.throws(() => deriveStages({ stages: [{ ...MAP.stages[3], modes: null }] }, pickEntries(CATALOGUE, MAP), BASE), /nco is a stage of the receiver: name the modes/);
});

check('the snapshot records where, which revision, when, and the catalogue\'s size', () => {
  const snap = makeSnapshot(MAP, CATALOGUE, META);
  assert.equal(snap.source, `${BASE}catalogue.json`);
  assert.equal(snap.revision, REV);
  assert.deepEqual(snap.catalogue, { entries: 4, live: 2 });
  assert.equal(snap.stages.length, 4);
});

check('compare: a live plate that went planned or away breaks a link; newly live and renamed are notes', () => {
  const snap = makeSnapshot(MAP, CATALOGUE, META);
  assert.deepEqual(compare(snap, CATALOGUE), { broken: [], newlyLive: [], renamed: [] });
  assert.match(compare(snap, withEntries({ 'fft-butterfly': { status: 'planned' } })).broken[0], /live in the snapshot, planned/);
  assert.match(compare(snap, withEntries({ 'fft-butterfly': { gone: true } })).broken[0], /absent in the catalogue/);
  const d = compare(snap, withEntries({ 'digital-pll': { status: 'live', title: 'PLL' } }));
  assert.deepEqual(d.newlyLive, ['digital-pll']);
  assert.match(d.renamed[0], /"Digital phase-locked loop" is now "PLL"/);
});

check('the page\'s list: the stage name is the link, in a new tab, its accessible name says so', () => {
  const stages = makeSnapshot(MAP, CATALOGUE, META).stages;
  stages.push({ ...stages[3], id: 'gone', plate: { id: 'x', title: null, status: 'absent', url: null } });
  stages.push({ ...stages[3], id: 'old', plate: { id: 'y', title: 'Y', status: 'retired', url: null } });
  const html = renderChainHtml(stages).split('\n');
  assert.match(html[0], /<a href="https:\/\/example.test\/ag\/#\/p\/fft-butterfly" target="_blank" rel="noopener"/);
  assert.match(html[0], /FFT<span class="sr-only"> \(algoglyph plate: Fast Fourier transform, opens in a new tab\)/);
  assert.match(html[0], /spectrum<\/span>/);
  assert.doesNotMatch(html[1], /<a /);
  assert.match(html[1], /Pilot &lt;PLL&gt;.*planned in algoglyph.*WFM/);
  assert.match(html[2], /no algoglyph plate yet.*WFM, NFM, AM/);
  assert.match(html[3], /planned in algoglyph.*AM/);
  assert.match(html[4], /not in algoglyph's catalogue/);
  assert.match(html[5], /retired in algoglyph/);
});

check('the README table: links where live, what algoglyph says elsewhere, the source and date', () => {
  const snap = makeSnapshot(MAP, CATALOGUE, META);
  const md = renderReadme(snap);
  assert.match(md, /\| 1 \| \[FFT\]\(https:\/\/example.test\/ag\/#\/p\/fft-butterfly\) \|/);
  assert.match(md, /locks \\\| to 19 kHz/);
  assert.match(md, /planned in algoglyph: \*Digital phase-locked loop\* \(`digital-pll`\)/);
  assert.match(md, /revision `aaaaaaa`, fetched 2026-12-14/);
  const bare = { ...snap, revision: null, stages: [{ ...snap.stages[1], plate: { id: 'z', title: null, status: 'absent', url: null } }] };
  const md2 = renderReadme(bare);
  assert.match(md2, /\(fetched 2026-12-14\)/);
  assert.match(md2, /not in algoglyph's catalogue: \*z\*/);
  assert.throws(() => replaceRegion('no markers', md), /no dsp-chain markers/);
});

check('fetchCatalogue: the catalogue, its revision and date; what is not there is null', async () => {
  const got = await fetchCatalogue(BASE, served(CATALOGUE));
  assert.equal(got.revision, REV);
  assert.equal(got.lastModified, '2026-12-13T08:06:17.000Z');
  const bare = await fetchCatalogue(BASE, fakeFetch({ 'catalogue.json': { body: CATALOGUE }, 'revision.txt': { status: 404, body: '' } }));
  assert.equal(bare.revision, null);
  assert.equal(bare.lastModified, null);
  const odd = await fetchCatalogue(BASE, fakeFetch({ 'catalogue.json': { body: CATALOGUE }, 'revision.txt': { body: '<html>' } }));
  assert.equal(odd.revision, null);
  await assert.rejects(fetchCatalogue(BASE, fakeFetch({})), /catalogue.json: fetch failed/);
  await assert.rejects(fetchCatalogue(BASE, fakeFetch({ 'catalogue.json': { status: 503, body: '' } })), /HTTP 503/);
  await assert.rejects(fetchCatalogue(BASE, fakeFetch({ 'catalogue.json': { body: '<html>' } })), /is not JSON/);
});

check('--check: current is 0; a link that would break is 1; newly live and renamed only note', async () => {
  process.env.ALGOGLYPH_BASE = BASE;
  const dir = scratch();
  let r = await run(['--check', '--root', dir], served(CATALOGUE));
  assert.equal(r.code, 0, r.err.join('\n'));
  assert.match(r.log.join('\n'), /every plate link is live/);
  r = await run(['--check', '--root', dir], served(withEntries({ 'fft-butterfly': { status: 'planned' } })));
  assert.equal(r.code, 1);
  assert.match(r.err.join('\n'), /a link would break: fft-butterfly/);
  r = await run(['--check', '--root', dir], served(withEntries({ 'digital-pll': { status: 'live', title: 'PLL' } })));
  assert.equal(r.code, 0);
  assert.match(r.log.join('\n'), /digital-pll is live now[\s\S]*renamed digital-pll/);
  r = await run(['--check', '--root', dir], served({ nodes: [] }));
  assert.equal(r.code, 1);
  assert.match(r.err.join('\n'), /no algoglyph catalogue/);
});

check('--check: no catalogue is "could not tell" (12), unless the repository is stale anyway (1)', async () => {
  const dir = scratch();
  let r = await run(['--check', '--root', dir], fakeFetch({}));
  assert.equal(r.code, 12);
  assert.match(r.log.join('\n'), /could not tell: .*the committed snapshot .* stands/);
  writeFileSync(join(dir, 'README.md'), readFileSync(join(dir, 'README.md'), 'utf8').replace('| 1 |', '| one |'));
  r = await run(['--check', '--root', dir], fakeFetch({}));
  assert.equal(r.code, 1);
  assert.match(r.err.join('\n'), /README.md's DSP chain table is stale/);
});

check('a map edited without re-deriving: --check and the build refuse; plain re-derives offline', async () => {
  const dir = scratch();
  const map = { stages: MAP.stages.map((s) => (s.id === 'fft' ? { ...s, does: 'new words' } : s)) };
  writeFileSync(join(dir, 'server/dsp-chain.json'), JSON.stringify(map));
  let r = await run(['--check', '--root', dir], served(CATALOGUE));
  assert.equal(r.code, 1);
  assert.match(r.err.join('\n'), /lags server\/dsp-chain.json/);
  assert.throws(() => current(dir), /lags server\/dsp-chain.json/);
  r = await run(['--root', dir]);
  assert.equal(r.code, 0);
  assert.equal(current(dir).stages[0].does, 'new words');
  assert.match(readFileSync(join(dir, 'README.md'), 'utf8'), /new words/);
  // a new entry in the map needs the catalogue: offline it is refused, by name
  writeFileSync(join(dir, 'server/dsp-chain.json'), JSON.stringify({ stages: [...map.stages, { ...MAP.stages[0], id: 'x', entry: 'other' }] }));
  r = await run(['--root', dir]);
  assert.equal(r.code, 1);
  assert.match(r.err.join('\n'), /no entry other: run node scripts\/plates.mjs --refresh/);
});

check('--refresh writes the snapshot and the README from the catalogue; an entry it lacks is refused', async () => {
  const dir = scratch();
  const r = await run(['--refresh', '--root', dir], served(withEntries({ 'digital-pll': { status: 'live' } })));
  assert.equal(r.code, 0, r.err.join('\n'));
  assert.match(r.log[0], /2 of 4 stages link a live plate \(algoglyph a{40}\)/);
  const snap = current(dir);
  assert.equal(snap.stages[1].plate.url, `${BASE}#/p/digital-pll`);
  assert.match(snap.fetched, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(readFileSync(join(dir, 'README.md'), 'utf8'), /\[Pilot <PLL>\]\(https:\/\/example.test\/ag\/#\/p\/digital-pll\)/);
  const r2 = await run(['--refresh', '--root', dir], served(withEntries({ 'digital-pll': { gone: true } }), { 'revision.txt': { status: 404, body: '' } }));
  assert.equal(r2.code, 1);
  assert.match(r2.err.join('\n'), /names entries the catalogue does not have: digital-pll/);
});

check('the command line: an unreachable catalogue exits 12, and the repository\'s own snapshot is current', () => {
  const dir = scratch();
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/plates.mjs'), '--check', '--root', dir],
    { encoding: 'utf8', env: { ...process.env, ALGOGLYPH_BASE: 'http://127.0.0.1:9/' } });
  assert.equal(r.status, 12, r.stdout + r.stderr);
  assert.match(r.stdout, /could not tell/);
  // the committed snapshot agrees with the committed map (what the build refuses otherwise)
  const own = current(ROOT);
  assert.ok(own.stages.some((s) => s.plate.url) && own.stages.some((s) => !s.plate.url));
});

for (const [name, fn] of cases) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
}
console.log(failures ? `plates: ${failures} failed` : `plates: all ${cases.length} passed`);
process.exit(failures ? 1 : 0);

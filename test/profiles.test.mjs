// node test/profiles.test.mjs: the receive profiles outside a browser: what the packages of this tree say,
// what the page's own registry (src/profiles.js over profile.wasm and rhai.wasm) makes of them and of a
// package put in later, and that a refusal of any kind leaves everything as it was.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import '../src/profiles.js';
import { guards } from './guards.mjs';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const { of, span, dialFor, tuned, following, offered, missing, stand, local, chosen, parted, controls, valueOf, fill, ID } = globalThis.WaveglassProfiles;
const SHIPPED = JSON.parse(read('server/profiles.json')).registry;
const PACKAGE = read('docs/examples/profiles/voice-narrow.rhai');
const NARROW = 'local.profile.analog.fm.voice-narrow';
const FM = 'waveglass.profile.analog.fm.broadcast';
const CB = 'waveglass.profile.analog.fm.citizens-band';
const LOOK = 'waveglass.profile.analysis.spectrum';
const AT = { rate: 8_000_000, offset: 100_000, target: 'wasm' };
let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 900)); }
}
/** A browser's storage; `full` makes it refuse. */
function store(kept = {}) {
  return { kept, full: false, getItem: (k) => kept[k] ?? null, setItem(k, v) { if (this.full) throw new Error('the storage is full'); kept[k] = v; } };
}
const page = (storage) => local({ wasm: async () => readFileSync(join(ROOT, 'src/wasm/profile.wasm')), rhai: async () => readFileSync(join(ROOT, 'src/wasm/rhai.wasm')), storage });

await test('the build refuses a package that does not hold, and a list that lags behind', () => {
  const dir = mkdtempSync(join(tmpdir(), 'waveglass-profiles-'));
  const run = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts/profiles.mjs'), ...args, '--root', dir], { encoding: 'utf8' });
  try {
    cpSync(join(ROOT, 'profiles'), join(dir, 'profiles'), { recursive: true });
    mkdirSync(join(dir, 'server'));
    mkdirSync(join(dir, 'native/profile'), { recursive: true });
    cpSync(join(ROOT, 'native/profile/live.json'), join(dir, 'native/profile/live.json')); // the receivers of symbols are derived from it
    assert.equal(run().status, 0);
    assert.equal(readFileSync(join(dir, 'server/profiles.json'), 'utf8'), read('server/profiles.json'), 'the committed one is what the packages say');
    assert.equal(run('--check').status, 0);
    writeFileSync(join(dir, 'server/profiles.json'), '{}');
    assert.deepEqual([run('--check').status, /run node scripts\/profiles\.mjs/.test(run('--check').stderr)], [1, true]);
    const am = join(dir, 'profiles/receive/analog/am/voice/manifest.rhai');
    writeFileSync(am, readFileSync(am, 'utf8').replace('receiver.am-voice', 'receiver.lsb'));
    const unknown = run();
    assert.deepEqual([unknown.status, /am\/voice\/manifest\.rhai: compose\.receiver: no block waveglass\.block\.receiver\.lsb is compiled in/.test(unknown.stderr)], [2, true], unknown.stderr);
    writeFileSync(am, '#{\n schema: }');
    assert.match(run().stderr, /am\/voice\/manifest\.rhai:2:\d+: /);
    assert.equal(readFileSync(join(dir, 'server/profiles.json'), 'utf8'), '{}', 'and nothing is written');
  } finally { rmSync(dir, { recursive: true }); }
});

await test('one registry: the page makes of the shipped packages what the build and the server do', async () => {
  const { registry } = await page(store());
  assert.match(registry.authority, /^browser-[0-9a-f]{12}$/);
  assert.deepEqual({ ...registry, authority: 'shipped' }, SHIPPED);
});

/** Where the descriptions of the tools and of the HTTP API say another limit than the registry: they are written
 *  by hand, as sentences a reader needs whole, so they are held to it here and not made from it. */
function differs({ profiles, blocks, source }, mcp, api) {
  const kilo = (hz) => hz / 1000;
  const tool = (name) => mcp.tools.find((t) => t.name === name);
  const [tune, one] = [tool('tune'), tool('receiver_profile').inputSchema.properties];
  const [asks, params] = [tune.inputSchema.properties, api.components.schemas.Params.properties];
  const [iq, audio] = ['/api/iq', '/api/audio'].map((p) => api.paths[p].get.summary);
  const heard = profiles.filter((p) => p.gives.includes('audio') && p.aliases.length); // the sentences name those with a short name
  const widths = heard.map((p) => p.parameters.width);
  const [low, high] = [Math.min(...widths.map((w) => w.min)), Math.max(...widths.map((w) => w.max))];
  const { deemph, blend } = Object.assign({}, ...heard.map((p) => p.parameters));
  const names = heard.flatMap((p) => p.aliases).join(', ');
  const shorts = heard.map((p) => p.short);
  const reach = Math.max(...blocks.filter((b) => b.guard).map((b) => b.guard.beyond + (b.guard.half_of ? b.parameters[b.guard.half_of].max / 2 : 0)));
  const rates = [...new Set(blocks.flatMap((b) => b.outputs.audio?.exactly ?? []))];
  return Object.entries({
    'mcp tune: modes': tune.description.includes(`(what is received: ${names}, or`),
    'mcp tune: de-emphasis': tune.description.includes(`deemph (${deemph.values.join(' or ')})`),
    'mcp tune: widths': widths.every((w, i) => new RegExp(`\\b${shorts[i]}( and [A-Z]+)? ${kilo(w.min)}-${kilo(w.max)}[,;]`).test(tune.description)), // two alike are said once
    'mcp tune.mode': asks.mode.description.includes(`profile: ${names}, or`),
    'mcp tune.deemph': String(asks.deemph.enum) === String(deemph.values),
    'mcp tune.width_khz': asks.width_khz.minimum === kilo(low) && asks.width_khz.maximum === kilo(high),
    'mcp receiver_profile.profile': one.profile.description.includes(`(${names})`),
    'openapi info': api.info.summary.includes(`a ${shorts.slice(0, -1).join(', ')} and ${shorts.at(-1)} receiver`),
    'openapi /api/iq: rate': iq.includes(`brought to ${kilo(source.multiple_of)} kS/s`),
    'openapi /api/iq: passband': Number(/passing (\d+) kHz either side/.exec(iq)?.[1]) >= kilo(high / 2),
    'openapi /api/audio: rate': audio.includes(`: ${rates.map(kilo)} kHz stereo`),
    'openapi Params.listen': params.listen.description.includes(` ${kilo(reach)} kHz from its edge`),
    'openapi Params.deemph': String(params.deemph.enum) === String(deemph.values),
    'openapi Params.deemph: places': params.deemph.description.includes(`(${deemph.values.map((v, i) => `${v} ${['Europe', 'Americas'][i]}`).join(', ')})`),
    'openapi Params.mode': params.mode.description.includes(`(${names})`),
    'openapi Params.blend': params.blend.description.includes(`below ${/(\d+) dB SNR/.exec(blend.help)?.[1]} dB,`),
  }).filter(([, holds]) => !holds).map(([where]) => where);
}

await test('the tools and the HTTP API say the limits the blocks have, and a difference on either side is refused', () => {
  const told = () => ['server/mcp.json', 'server/openapi.json'].map((f) => JSON.parse(read(f)));
  const contracts = JSON.parse(read('native/profile/blocks.json'));
  assert.deepEqual([SHIPPED.source, contracts.blocks.map((b) => SHIPPED.blocks.find((x) => x.id === b.id))], [contracts.source, contracts.blocks], 'the registry was made from these blocks');
  assert.deepEqual(differs(SHIPPED, ...told()), []);
  /** What differs once `change` was made to a copy of the registry: its receivers by their short names, its blocks. */
  const planted = (change, docs = told()) => {
    const r = structuredClone(SHIPPED);
    change({ r, p: Object.fromEntries(r.profiles.map((x) => [x.short, x])), block: (id) => r.blocks.find((b) => b.id.endsWith(id)) });
    return differs(r, ...docs);
  };
  const DEEMPH = ['mcp tune: de-emphasis', 'mcp tune.deemph', 'openapi Params.deemph', 'openapi Params.deemph: places'];
  const NAMES = ['mcp tune: modes', 'mcp tune.mode', 'mcp receiver_profile.profile', 'openapi Params.mode'];
  for (const [change, where] of [
    [({ p }) => { p.WFM.parameters.width.max = 280000; }, ['mcp tune: widths', 'mcp tune.width_khz', 'openapi /api/iq: passband']],
    [({ p }) => { p.AM.parameters.width.min = 1000; }, ['mcp tune: widths', 'mcp tune.width_khz']],
    [({ p }) => { p.NFM.parameters.width.min = 5000; }, ['mcp tune: widths']],
    [({ p }) => { p.WFM.parameters.deemph.values = [50]; }, DEEMPH],
    [({ p }) => { p.WFM.parameters.blend.help = 'until the audio reaches 40 dB SNR.'; }, ['openapi Params.blend']],
    [({ p }) => { p.AM.aliases = ['a3e']; }, NAMES],
    [({ p }) => { p.AM.short = 'A3E'; }, ['mcp tune: widths', 'openapi info']],
    [({ block }) => { block('fm-broadcast').guard.beyond = 70000; }, ['openapi Params.listen']],
    [({ block }) => { block('am-voice').outputs.audio.exactly = 24000; }, ['openapi /api/audio: rate']],
    [({ r }) => { r.source.multiple_of = 500000; }, ['openapi /api/iq: rate']],
  ]) assert.deepEqual(planted(change), where);
  // and it stays refused until both files say it
  const other = ({ p }) => { p.WFM.parameters.deemph.values = [50, 70]; };
  const docs = told();
  const [tune, { deemph }] = [docs[0].tools.find((t) => t.name === 'tune'), docs[1].components.schemas.Params.properties];
  tune.inputSchema.properties.deemph.enum = [50, 70];
  tune.description = tune.description.replace('50 or 75', '50 or 70');
  assert.deepEqual(planted(other, docs), DEEMPH.slice(2));
  deemph.enum = [50, 70];
  deemph.description = deemph.description.replace('75 Americas', '70 Americas');
  assert.deepEqual(planted(other, docs), []);
  assert.deepEqual(differs(SHIPPED, ...docs), DEEMPH, 'nor may the two files change alone');
});

await test('what one radio offers is looked up by id and by older name, and what is missing is no other one', () => {
  const kinds = of(SHIPPED.profiles);
  const symbols = kinds.list.filter((p) => kinds.draws(p.id));
  assert.deepEqual([kinds.quick.map((p) => p.short), kinds.others.map((p) => p.id)], [['WFM', 'NFM', 'AM', 'USB', 'LSB'], [CB, LOOK, ...symbols.map((p) => p.id)]]);
  assert.deepEqual([kinds.get('wfm').id, kinds.name(FM), kinds.kin(FM), kinds.kin(LOOK), kinds.kin('x')], [FM, 'wfm', 'wfm', null, null]);
  assert.deepEqual([kinds.hears('am'), kinds.hears(LOOK), kinds.hears('x'), kinds.has('x'), kinds.name('x')], [true, false, false, false, 'x']);
  assert.equal(kinds.name(LOOK), LOOK, 'one with no older name keeps its id');
  // a receiver of symbols: its points are no sound, and its whole numbers become what the kernel takes
  assert.deepEqual([symbols.length, kinds.hears('qpsk'), kinds.draws('qpsk'), kinds.draws('am'), kinds.draws('x')], [15, false, true, false, false]);
  assert.ok(symbols.every((p) => / at a wrong symbol rate too, so the rate has to be known\.$/.test(p.about) === (p.table.length === 2)), 'two places, and only they, say what their lock does not prove');
  assert.ok(symbols.every((p) => p.table.length === kinds.get(p.id).table.length && p.table.length > 1 && !p.parameters.width));
  assert.deepEqual(kinds.how({ mode: 'qpsk', parameters: { rolloff: 20 } }), { block: 'waveglass.block.algoglyph.qpsk', station: false, values: { 'carrier-loop': 1, rolloff: 0.2, 'symbol-rate': 4800 } });
  assert.deepEqual([kinds.wide({ mode: 'qpsk', parameters: { rolloff: 20 } }), kinds.wide({ mode: 'am' })], [5760, 0]);
  const gone = kinds.get('local.profile.gone');
  assert.deepEqual([gone.missing, gone.short, gone.parameters, gone.gives], [true, 'gone', {}, []]);
  assert.deepEqual(kinds.how({ mode: 'wfm', width: 150000, parameters: { stereo: false } }), { block: 'waveglass.block.receiver.fm-broadcast', station: true, values: { blend: true, deemph: 50, stereo: false, width: 150000 } });
  assert.deepEqual(parted({ freq: 1, mode: 'am', deemph: 75, expect: 4 }), { radio: { freq: 1 }, choice: { mode: 'am', deemph: 75 }, expect: 4 });
});

await test('a server older than profiles is read by its modes, with its own limits', () => {
  const modes = { nfm: { bandwidth: 10000, min: 5000, max: 15000, step: 1000 } };
  const list = offered({ modes }, SHIPPED.profiles);
  assert.deepEqual(list.map((p) => [p.short, p.parameters.width.default, p.parameters.width.max]), [['NFM', 10000, 15000]]);
  assert.equal(offered({ profiles: list }, SHIPPED.profiles), list);
  // it has no squelch by noise and follows no carrier: no slider sets them there, and the page's level decides
  const nfm = of(offered({ modes: { ...modes, am: modes.nfm } }, SHIPPED.profiles));
  assert.deepEqual(['nfm', 'am'].map((m) => Object.keys(nfm.get(m).parameters).sort()), [['audio_cut', 'deviation', 'width'], ['width']]);
  assert.deepEqual(nfm.how({ mode: 'nfm', width: 9000 }).values, { width: 9000, deviation: 5000, audio_cut: 3500 });
  // a program older than the sidebands: what it lacks is named, and what is no button is not missed
  const old = SHIPPED.profiles.filter((p) => ['wfm', 'nfm', 'am'].includes(p.aliases[0]));
  assert.deepEqual(missing(SHIPPED.profiles, of(old)).map((p) => p.short), ['USB', 'LSB']);
  assert.deepEqual(missing(SHIPPED.profiles, of(SHIPPED.profiles)), []);
});

await test('a radio that lacks the profile of CB receives it with the one it has, as narrow as it can', () => {
  const kinds = of(SHIPPED.profiles);
  const old = (modes) => of(offered({ modes }, SHIPPED.profiles));
  const nfm = { bandwidth: 12000, min: 4000, max: 16000, step: 500 };
  assert.deepEqual(stand(old({ nfm }), kinds, CB), { mode: 'nfm', width: 8000 });
  assert.deepEqual(stand(old({ nfm: { ...nfm, min: 9000 } }), kinds, CB), { mode: 'nfm', width: 9000 });
  assert.equal(stand(old({ am: nfm }), kinds, CB), null, 'a radio without FM');
  assert.equal(stand(kinds, kinds, LOOK), null, 'nothing to hear, nothing to stand in');
});

await test('CB is received at its own deviation and between its own neighbours', () => {
  const band = JSON.parse(read('server/bands.json')).bands.find((b) => b.id === 'cb-radio');
  const { parameters: p, presentation } = of(SHIPPED.profiles).get(band.mode);
  assert.equal(band.mode, CB);
  assert.deepEqual([p.width.default, p.deviation.default, p.audio_cut.default, presentation.step], [8000, 2500, 3000, band.step]);
  assert.ok(p.width.default / 2 + 2000 < band.step, 'the filter has stopped before the next carrier');
});

await test('CB is heard beside a neighbour a hundred times as strong, which the receiver for handheld radios is not up to', async () => {
  globalThis.window = globalThis; // src/dsp.js is a page's file
  await import('../src/dsp.js');
  const { load, transmitter, receiver } = globalThis.WaveglassDsp;
  const x = await load(await WebAssembly.compile(readFileSync(join(ROOT, 'src/wasm/agdsp.wasm'))));
  const kinds = of(SHIPPED.profiles);
  const [rate, at, tone] = [2_000_000, 300_000, 1000];
  const air = (level, hz, sounds) => transmitter(x, 'nfm', rate, hz, level, sounds, 2000).make(rate); // one second
  const wanted = air(-40, at, tone);
  /** The tone's loudness against full scale and how far it stands above all the rest, dB. */
  const heard = (choice, ...signals) => {
    const rx = receiver(x, kinds.how(choice), rate, at);
    const audio = rx.process(Float32Array.from(signals[0], (v, i) => signals.reduce((sum, s) => sum + s[i], 0))).slice(-24_000);
    rx.free();
    const part = (wave) => audio.reduce((sum, v, i) => sum + v * wave((2 * Math.PI * tone * i) / 48_000), 0) / 12_000;
    const power = (part(Math.sin) ** 2 + part(Math.cos) ** 2) / 2;
    const rest = audio.reduce((sum, v) => sum + v * v, 0) / audio.length - power;
    return { loud: 10 * Math.log10(2 * power), above: 10 * Math.log10(power / rest) };
  };
  const alone = heard({ mode: CB }, wanted);
  assert.ok(Math.abs(alone.loud + 1.94) < 0.3 && alone.above > 40, JSON.stringify(alone));
  // the higher the neighbour's voice, the further it reaches: at 1900 Hz a part of it lies in this very channel
  for (const [sounds, least] of [[1250, 20], [1900, 10]]) {
    const beside = air(-20, at + 10_000, sounds);
    // its squelch is open: closed, as it comes, it gives nothing at all of this
    const [own, handheld] = [heard({ mode: CB }, wanted, beside).above, heard({ mode: 'nfm', parameters: { squelch: 0 } }, wanted, beside).above];
    assert.ok(own > least && handheld < 0, `${sounds} Hz beside it: ${own.toFixed(1)} dB, and ${handheld.toFixed(1)} dB in the receiver CB had`);
  }
});

await test('a package gets in whole, is kept over a visit, and goes', async () => {
  const storage = store();
  const all = await page(storage);
  const before = all.registry;
  const seen = [];
  all.onChange((r) => seen.push(r.revision));
  const p = await all.install(PACKAGE);
  assert.deepEqual([p.id, p.origin, p.parameters.width.max, p.presentation.step, p.presentation.dc_guard], [NARROW, before.authority, 10000, 6250, 30000]);
  assert.match(p.id, ID);
  const again = await page(storage);
  assert.deepEqual([again.registry.revision, again.registry.authority], [all.registry.revision, before.authority]);
  assert.deepEqual(again.own(), [{ id: NARROW, source: PACKAGE, broken: '' }]);
  await all.install(PACKAGE.replace('1.0.0', '1.0.1'));
  assert.equal(all.own().length, 1, 'a newer one takes its place');
  all.remove(NARROW);
  assert.deepEqual(all.registry, before);
  assert.equal(seen.length, 3);
});

await test('whatever is refused leaves the registry, the store and the watchers as they were', async () => {
  const storage = store();
  const all = await page(storage);
  const radio = chosen(all);
  await all.install(PACKAGE);
  radio.set(radio.ask({ profile: NARROW, parameters: { width: 10000 } }, AT));
  const [was, kept] = [all.registry, JSON.stringify(storage.kept)];
  all.onChange(() => assert.fail('nobody is told of what did not happen'));
  const no = async (source, code) => { await assert.rejects(all.install(source), (e) => { assert.equal(e.refusals[0]?.code, code, e.message); return true; }); };
  await no('compose([', 'script');
  await no('5', 'unsupported_version');
  await no(PACKAGE.replace('2500', '2501'), 'bad_parameter');
  await no(PACKAGE.replace('local.', 'waveglass.'), 'reserved');
  await no(PACKAGE.replaceAll('10000', '9000'), 'bad_value'); // what is received now would no longer fit
  assert.throws(() => all.remove(NARROW), /no profile/, 'nor is it taken from under a listener');
  storage.full = true;
  await assert.rejects(all.install(PACKAGE.replace('1.0.0', '1.0.1')), /full/);
  assert.equal(all.registry, was);
  assert.equal(JSON.stringify(storage.kept), kept);
});

await test('a package with rules gets in once they were accepted, and its receiver carries them', async () => {
  const all = await page(store());
  const ruled = read('docs/examples/profiles/only-our-group.rhai');
  const id = 'local.profile.analog.fm.our-group';
  await assert.rejects(all.install(ruled), (e) => { assert.deepEqual([e.refusals[0].code, Object.keys(e.refusals[0].value)], ['carries_rules', ['afc', 'squelch']]); return true; });
  assert.equal(all.own().length, 0);
  const p = await all.install(ruled, true);
  assert.deepEqual([p.id, p.rules.squelch], [id, 'usual && tone_hz == 88.5']);
  const radio = chosen(all);
  radio.set(radio.ask({ profile: id }, AT));
  assert.deepEqual([radio.how.rules, radio.how.values.squelch], [p.rules, 6]);
  assert.deepEqual(of([p]).how({ mode: id, profile: id, parameters: {} }).rules, p.rules);
  await assert.rejects(all.install(ruled.replace('tone_hz', 'tune_hz'), true), (e) => e.refusals[0].code === 'bad_rule');
  const flat = await all.install(read('docs/examples/profiles/one-flat-floor.rhai'), true);
  assert.deepEqual(flat.rules, { floor: 'median + 2' });
});

await test('a kept package this build no longer takes is said and kept, and the rest works', async () => {
  const storage = store();
  await (await page(storage)).install(PACKAGE);
  const kept = JSON.parse(storage.kept['waveglass.profiles']);
  kept.packages['local.profile.old'] = { file: 'old.rhai', source: 'old', record: { schema: 0 } };
  storage.kept['waveglass.profiles'] = JSON.stringify(kept);
  const all = await page(storage);
  assert.equal(all.registry.profiles.length, SHIPPED.profiles.length + 1);
  assert.match(all.own().find((p) => p.id === 'local.profile.old').broken, /schema is 1 here/);
  all.remove('local.profile.old');
  assert.equal(all.own().length, 1);
  for (const broken of ['{', 'null', '{"authority":"me","packages":{}}']) assert.equal((await page(store({ 'waveglass.profiles': broken }))).own().length, 0);
});

await test('what is received: counted when it changes, planned without a change, let go of at the end', async () => {
  const all = await page(store());
  const radio = chosen(all);
  radio.set(radio.ask({}, AT));
  assert.deepEqual([radio.told.mode, radio.number, radio.plan().plan.target], ['wfm', 1, 'wasm']);
  radio.set(radio.ask({ mode: 'wfm' }, AT));
  assert.equal(radio.number, 1, 'the same again is no change');
  // who asked for a value, and in what words, is told and restarts nothing
  const width = () => { const p = radio.plan().plan.parameters.width; return [p.requested, p.value, p.origin]; };
  assert.equal(width()[2], 'profile');
  const same = radio.ask({ width: String(width()[1]) }, AT);
  assert.equal(radio.preview(same).restarts, false);
  radio.set(same);
  assert.deepEqual([radio.number, width()], [1, [String(same.told.width), same.told.width, 'request']]);
  radio.set(radio.ask({}, AT));
  assert.deepEqual([radio.number, width()[2]], [1, 'saved']);
  const next = radio.ask({ mode: 'nfm', parameters: { deviation: 2500 } }, AT);
  assert.deepEqual([radio.preview(next).restarts, radio.preview(radio.ask({}, AT)).restarts, radio.told.mode], [true, false, 'wfm']);
  // an answer has every field the API promises and none it does not describe
  const { Plan } = JSON.parse(read('server/openapi.json')).components.schemas;
  assert.deepEqual([Object.keys(radio.plan()).sort(), Object.keys(radio.preview(next)).sort()], [[...Plan.required].sort(), Object.keys(Plan.properties).sort()]);
  radio.set(next);
  assert.deepEqual([radio.number, radio.how], [2, { block: 'waveglass.block.receiver.fm-voice', station: false, values: { afc: 2500, audio_cut: 3500, ctcss: true, deviation: 2500, hang: 250, squelch: 4, width: 12000 } }]);
  assert.throws(() => radio.ask({ mode: 'ssb' }, AT), (e) => e.refusals[0].code === 'unknown_profile');
  assert.throws(() => radio.ask({}, { ...AT, offset: 3_999_000 }), /does not fit/);
  assert.throws(() => radio.ask({ parameters: 5 }, AT), (e) => { assert.deepEqual(e.refusals, []); return true; });
  radio.leave();
});

await test('a parameter is a control of its own kind, and what a package says is text, not markup', () => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = controls({ parameters: { width: {}, a: { label: '<b>A', help: 'h', unit: 'Hz', min: 1, max: 9, step: 2, default: 3 }, b: { label: 'B', help: '', values: [50, 75], unit: 'us', default: 50 }, d: { label: 'D', help: '', values: ['x'], default: 'x' }, c: { label: 'C', help: '', default: true } } }, { esc, word: (x) => x });
  assert.ok(!html.includes('<b>') && html.includes('&lt;b&gt;A') && !html.includes('in-width'));
  const own = controls({ parameters: { squelch: {} }, rules: { squelch: '1 < 2', other: 'x' } }, { esc, word: (x) => x });
  assert.ok(own.includes('Squelch: <code class="break-words">1 &lt; 2</code>') && own.includes('other: ') && own.includes('rules-wrong') && !own.includes('in-squelch'));
  assert.ok(!html.includes('rules-wrong'));
  assert.match(html, /<input id="in-a"[^>]*type="number"[^>]*min="1" max="9" step="2"/);
  assert.match(html, /<select id="in-b"[^>]*>.*<option value="75">75 us<\/option>/);
  assert.match(html, /<input id="in-c"[^>]*type="checkbox"/);
  assert.deepEqual([{ type: 'checkbox', checked: false }, { tagName: 'SELECT', value: '75' }, { tagName: 'SELECT', value: 'x' }, { type: 'number', value: '5' }].map(valueOf), [false, 75, 'x', 5]);
  const boxes = [{ type: 'checkbox', dataset: { parameter: 'c' } }, { type: 'number', dataset: { parameter: 'a' } }];
  fill({ querySelectorAll: () => boxes }, { parameters: { a: 7, c: false } });
  assert.deepEqual([boxes[0].checked, boxes[1].value], [false, '7']);
  fill({ querySelectorAll: () => boxes }, { a: 5 });
  assert.deepEqual([boxes[0].checked, boxes[1].value], [true, '5']);
});

await test('a channel lies on both sides of the dial, and a sideband on its own, as proven', () => {
  // the proof counts in halves of a hertz
  for (const [[side, width], is, line] of guards('Profile', 'edges')) assert.deepEqual(span(side ? { side } : {}, width).map((hz) => 2 * hz), is, line);
});

await test('a sideband is tuned beside a voice, where its carrier is expected, and the signals are stepped through', () => {
  const [usb, lsb, am] = [{ side: 'upper' }, { side: 'lower' }, {}];
  const voices = [{ hz: 7.1e6, at: 7100230 }, { hz: 7.105e6, at: 7105020 }];
  assert.deepEqual([usb, lsb, am].map((p) => dialFor(p, voices[0])), [7099700, 7100700, 7.1e6]);
  for (const p of [usb, lsb]) for (const s of voices) {
    const [from, to] = span(p, 1200).map((hz) => hz + dialFor(p, s));
    assert.ok(from <= s.at && s.at <= to, 'the peak itself is in the narrowest channel');
  }
  assert.deepEqual([following(usb, voices, 7e6, 1), following(usb, voices, 7.2e6, -1)], [7099700, 7104500]);
  // tuned by ear 300 Hz further it is still that signal, so the next key goes to the other one
  assert.equal(tuned(usb, voices, 7.1e6), voices[0]);
  assert.equal(tuned(usb, voices, 7.102e6), undefined);
  assert.deepEqual([following(usb, voices, 7099400, 1), following(usb, voices, 7104800, -1), following(usb, voices, 7104300, 1)], [7104500, 7099700, 7099700]);
  // with a carrier it is the row's own frequency, as before
  assert.equal(tuned(am, voices, 7.1e6), voices[0]);
  assert.deepEqual([following(am, voices, 7.1e6, 1), following(am, voices, 7.1e6, -1), following(am, voices, 7.103e6, -1)], [7.105e6, 7.105e6, 7.1e6]);
  assert.deepEqual([following(usb, voices.slice(0, 1), 7099700, 1), following(usb, [], 7e6, 1)], [7099700, null]);
});

console.log(failed ? `profiles: ${failed} failed` : 'profiles: all passed');
process.exitCode = failed ? 1 : 0;

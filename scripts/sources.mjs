// What decoders the known projects have, and what became of each here: protocols/sources/inventory.json.
//
//   node scripts/sources.mjs --from <directory>   read the pinned clones (rtl_433, flipper, mayhem, tests) again
//   node scripts/sources.mjs                      judge the kept list against the records, and write its numbers
//   node scripts/sources.mjs --check              the same, and refuse a file that is stale
//
// Only --from needs the clones. A build reads what is kept, without a network. From an upstream come facts
// alone: a symbol, a path, the keying it registers, the bands it names. The words it describes a device
// with are its own and stay there.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BANDS = [[310, 320, '315'], [340, 350, '345'], [387, 392, '390'], [433, 435, '433'], [863, 870, '868'], [902, 928, '915']];

/** The bands a text names in megahertz. */
export const bandsIn = (text) => [...new Set([...text.matchAll(/\b(\d{3})(?:\.\d+)? ?M(?:Hz)?\b/gi)]
  .map(([, mhz]) => (BANDS.find(([a, b]) => mhz >= a && mhz < b) || [])[2]).filter(Boolean))].sort();

/** How a decoder of rtl_433 says its signal is keyed, in this library's words. */
export function keying(modulation) {
  const [, how, coding = ''] = /^(OOK|FSK|PSK|LORA)(?:_PULSE)?_?(.*)$/.exec(modulation) || [, 'other'];
  return { keying: how.toLowerCase(), ...(coding ? { coding: coding.toLowerCase().replace(/_/g, '-') } : {}) };
}

/** The decoders one C file of rtl_433 registers. */
export function registered(text) {
  return [...text.matchAll(/^(?:static )?r_device (?:const )?(\w+)\s*=\s*\{([\s\S]*?)\};/gm)]
    .map(([, symbol, body]) => ({ symbol, ...keying((/\.modulation\s*=\s*(\w+)/.exec(body) || [, ''])[1]) }));
}

/** What became of one decoder: whether it is for this library, and how far it is. */
export function dispose(e, decisions, records) {
  const covers = decisions.covers[e.id];
  const out = Object.entries(decisions.out).find(([, ids]) => ids.includes(e.id));
  const elsewhere = e.bands.length > 0 && !e.bands.includes('433');
  const [eligibility, reason] = covers ? ['eligible', '']
    : e.of ? ['out_of_scope', e.of] : out ? ['out_of_scope', out[0]]
    : elsewhere ? ['reference_only', `states ${e.bands.join(', ')} MHz only`]
    : !e.bands.length ? ['reference_only', 'nothing at hand states 433 MHz']
    : e.keying === 'ook' ? ['eligible', 'needs a specification that is not the GPL source'] : ['eligible', `needs a receiver of ${e.keying}, which algoglyph has not`];
  return { eligibility, ...(reason ? { reason } : {}), implementation: covers ? 'implemented' : 'not_started',
    ...(covers ? { covers, verification: records.find((r) => r.id === covers)?.verification || 'synthetic_tested' } : {}) };
}

/** What is wrong between the kept list, the decisions and the records. */
export function findings(entries, decisions, records) {
  const ids = new Set(entries.map((e) => e.id));
  const out = [];
  if (ids.size !== entries.length) out.push('two decoders have one id');
  for (const [id, to] of Object.entries(decisions.covers)) {
    if (!ids.has(id)) out.push(`decisions.json covers ${id}, which no upstream has`);
    if (!records.some((r) => r.id === to)) out.push(`decisions.json: ${id} is covered by ${to}, which is no protocol`);
  }
  for (const id of Object.values(decisions.out).flat()) {
    if (!ids.has(id)) out.push(`decisions.json leaves out ${id}, which no upstream has`);
    if (id in decisions.covers) out.push(`decisions.json both covers and leaves out ${id}`);
  }
  return out;
}

/** The numbers, each with what it is a part of. */
export function count(entries, records) {
  const by = (list, key) => list.reduce((n, e) => ({ ...n, [e[key]]: (n[e[key]] || 0) + 1 }), {});
  const eligible = entries.filter((e) => e.eligibility === 'eligible');
  return { decoders: entries.length, by_upstream: by(entries, 'upstream'), by_eligibility: by(entries, 'eligibility'), eligible: eligible.length,
    eligible_covered: eligible.filter((e) => e.implementation === 'implemented').length, protocols: records.length };
}

/** Everything the pinned clones say. */
export function gather(from, { upstreams }) {
  const git = (dir, ...a) => execFileSync('git', ['-C', join(from, dir), ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  for (const [name, dir] of [['rtl_433', 'rtl_433'], ['flipper', 'flipper'], ['mayhem', 'mayhem'], ['rtl_433_tests', 'tests']]) {
    const at = git(dir, 'rev-parse', 'HEAD').trim();
    if (at !== upstreams[name].commit) throw new Error(`${dir} stands at ${at}, upstreams.json pins ${upstreams[name].commit}`);
  }
  const tree = (dir, like) => git(dir, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n').filter((f) => like.test(f));
  // recordings: under which model they are filed, and on which band they were made
  const recorded = {};
  for (const f of tree('tests', /\.json$/)) {
    const path = join(from, 'tests', f);
    if (!existsSync(path)) throw new Error(`${path} is not checked out`);
    const bands = bandsIn(basename(f).replace(/_/g, ' '));
    for (const [, model] of readFileSync(path, 'utf8').matchAll(/"model"\s*:\s*"([^"]+)"/g)) (recorded[model] ||= []).push(...bands);
  }
  const listed = new Set([...git('rtl_433', 'show', 'HEAD:include/rtl_433_devices.h').matchAll(/^\s+DECL\((\w+)\)/gm)].map((m) => m[1]).filter((s) => s !== 'new_template')); // the project's pattern for a new one
  const entries = [];
  for (const path of tree('rtl_433', /^src\/devices\/[\w.-]+\.c$/)) {
    const text = readFileSync(join(from, 'rtl_433', path), 'utf8');
    const stated = bandsIn(text);
    const models = Object.keys(recorded).filter((m) => text.includes(`"${m}"`));
    const heard = [...new Set(models.flatMap((m) => recorded[m]))].sort();
    for (const d of registered(text)) {
      if (!listed.delete(d.symbol)) continue; // registered, and not in the list the program runs
      entries.push({ id: `rtl_433:${d.symbol}`, upstream: 'rtl_433', path, ...d, bands: [...new Set([...stated, ...heard])].sort(),
        ...(stated.length || heard.length ? { evidence: [stated.length && 'source', heard.length && 'recordings'].filter(Boolean) } : {}),
        ...(/tpms/.test(path) || /^tpms|^schra|_tpms/.test(d.symbol) ? { of: 'a tyre sensor' } : {}) });
    }
  }
  if (listed.size) throw new Error(`rtl_433 lists ${[...listed].join(', ')}, and no file registers them`);
  const kinds = {};
  for (const path of tree('flipper', /subghz\/protocols\/\w+\.c$/)) {
    const text = git('flipper', 'show', `HEAD:${path}`);
    const [, type] = /\.type = SubGhzProtocolType(\w+)/.exec(text) || [];
    if (!/^(Static|Dynamic)$/.test(type)) continue; // a helper, or a recording and no protocol
    const symbol = basename(path, '.c');
    const flags = [...text.matchAll(/SubGhzProtocolFlag_(\w+)/g)].map((m) => m[1]);
    kinds[symbol] = { of: type === 'Dynamic' ? 'a rolling code' : undefined, bands: ['315', '433', '868'].filter((b) => flags.includes(b)), keying: flags.includes('FM') && !flags.includes('AM') ? 'fsk' : 'ook' };
    entries.push({ id: `flipper:${symbol}`, upstream: 'flipper', path, symbol, keying: kinds[symbol].keying, bands: kinds[symbol].bands, ...(kinds[symbol].bands.length ? { evidence: ['source'] } : {}),
      ...(kinds[symbol].of ? { of: kinds[symbol].of } : {}) });
  }
  const same = (s) => Object.keys(kinds).find((k) => k.replace(/_/g, '') === s.replace(/_/g, ''));
  for (const path of tree('mayhem', /fprotos\/[swc]-[\w-]+\.hpp$/)) {
    const symbol = basename(path, '.hpp');
    const twin = kinds[same(symbol.slice(2))];
    const text = git('mayhem', 'show', `HEAD:${path}`);
    const bands = [...new Set([...bandsIn(text), ...(twin ? twin.bands : [])])].sort();
    const of = symbol.startsWith('c-') ? 'a car key' : twin && twin.of;
    entries.push({ id: `mayhem:${symbol}`, upstream: 'mayhem', path, symbol, keying: /modulation = FPM_(?:2?FSK|FM)/.test(text) ? 'fsk' : 'ook', bands,
      ...(bands.length ? { evidence: [twin && twin.bands.length ? 'its twin in flipper' : 'source'] } : {}), ...(of ? { of } : {}) });
  }
  return entries.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/* the command, not the functions above */
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const root = resolve(fileURLToPath(import.meta.url), '../..');
  const at = (f) => join(root, 'protocols/sources', f);
  const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const [pins, decisions] = [json(at('upstreams.json')), json(at('decisions.json'))];
  const measured = json(join(root, 'protocols/captures.json')).protocols;
  const records = json(join(root, 'server/protocols.json')).protocols.map((r) => ({ id: r.id, verification: (measured[r.id] || {}).right ? 'reference_tested' : 'synthetic_tested' }));
  const from = process.argv.indexOf('--from');
  const kept = existsSync(at('inventory.json')) ? json(at('inventory.json')).decoders : [];
  const facts = from > 0 ? gather(resolve(process.argv[from + 1]), pins) : kept.map(({ eligibility, reason, implementation, covers, verification, ...e }) => e);
  const wrong = findings(facts, decisions, records);
  if (wrong.length) { console.error(wrong.map((w) => `sources: ${w}`).join('\n')); process.exit(1); }
  const decoders = facts.map((e) => ({ ...e, ...dispose(e, decisions, records) }));
  const text = `{\n "schema": "waveglass-decoder-sources/1",\n "read": ${JSON.stringify(pins.read)},\n "counts": ${JSON.stringify(count(decoders, records))},\n "decoders": [\n${decoders.map((d) => `  ${JSON.stringify(d)}`).join(',\n')}\n ]\n}\n`;
  if (process.argv.includes('--check')) {
    if (!existsSync(at('inventory.json')) || readFileSync(at('inventory.json'), 'utf8') !== text) { console.error('sources: protocols/sources/inventory.json is stale: run node scripts/sources.mjs'); process.exit(1); }
  } else writeFileSync(at('inventory.json'), text);
  console.log(`sources: ${JSON.stringify(count(decoders, records))}`);
}

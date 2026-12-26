#!/usr/bin/env node
// The device protocols (ADR 0009): protocols/<id>.rhai composed from the levels of protocols/base/,
// checked against server/protocol.schema.json and the rules of scripts/protocol-contract.mjs, proven by its own
// example, and written to server/protocols.json, from which the decoder, the site and the API take them.
//
//   node scripts/protocols.mjs [--root <dir>]            write server/protocols.json
//   node scripts/protocols.mjs --check [--root <dir>]    1: it is not what the scripts say
// Exit 2: a script does not run or breaks a rule; each finding is one line.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import { OWNS, complete, proven, runs, wrong } from './protocol-contract.mjs';

const here = resolve(fileURLToPath(import.meta.url), '../..');
const { interpreter, check } = globalThis.WaveglassBands;
const FILE = 'server/protocols.json';
const about = 'The device protocols, evaluated from protocols/*.rhai by node scripts/protocols.mjs; do not edit.';
const scripts = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.rhai')).sort() : []);

/** The levels a protocol may stand on: { 'coding/pairs': source }. */
export function levels(root) {
  const dir = join(root, 'protocols/base');
  return Object.fromEntries(readdirSync(dir).sort().flatMap((part) => scripts(join(dir, part))
    .map((n) => [`${part}/${n.slice(0, -'.rhai'.length)}`, readFileSync(join(dir, part, n), 'utf8')])));
}

/** Every protocol of a tree: { protocols, findings }. The host is this checkout's own. */
export async function evaluate(root) {
  const host = await interpreter(readFileSync(join(here, 'src/wasm/rhai.wasm')));
  const { exports: dsp } = await WebAssembly.instantiate(await WebAssembly.compile(readFileSync(join(here, 'src/wasm/agdsp.wasm'))), {});
  const json = (f) => JSON.parse(readFileSync(join(here, f), 'utf8'));
  const [schema, { kinds }] = [json('server/protocol.schema.json'), json('server/kinds.json')];
  const [bases, findings, protocols] = [levels(root), [], []];
  const said = (file, e) => `${file}:${e.line || 1}:${e.column || 1}: ${e.message}`;
  for (const [name, source] of Object.entries(bases)) {
    const file = `protocols/base/${name}.rhai`;
    const { ok, error } = host.call({ op: 'record', source, bases });
    const owned = OWNS[name.split('/')[0]];
    if (error) findings.push(said(file, error));
    else if (!owned) findings.push(`${file}: base/ has the folders ${Object.keys(OWNS).join(', ')}`);
    else for (const k of Object.keys(ok)) if (!owned.includes(k)) findings.push(`${file}: states ${k}, and may state only ${owned.join(', ')}`);
  }
  for (const name of scripts(join(root, 'protocols'))) {
    const [file, id] = [`protocols/${name}`, name.slice(0, -'.rhai'.length)];
    const { ok, error } = host.call({ op: 'record', source: readFileSync(join(root, file), 'utf8'), bases });
    if (error) { findings.push(said(file, error)); continue; }
    let found = check(ok, schema, 'the protocol').map((f) => f.replace('the protocol.', ''));
    if (!found.length) {
      const slug = ok.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (slug !== id) found.push(`the protocol "${ok.label}" stands in ${slug}.rhai: its page and links are named after it`);
      found.push(...wrong(ok, kinds));
    }
    const whole = !found.length && complete(id, ok, kinds);
    if (whole) found = proven(host, whole, dsp);
    findings.push(...found.map((f) => `${file}: ${f}`));
    if (whole && !found.length) protocols.push(whole);
  }
  // an example two records read is one a listener could not name
  for (const p of protocols) {
    const sent = runs(host, p);
    p.example = { ...p.example, runs: sent }; // what the simulated radio sends
    if (p.radio.kind !== 'ook') continue; // no burst: no record of bursts is asked about it
    // a rival a record names may read it, and then only as the weaker of the two
    const said = host.call({ op: 'examine', records: protocols, burst: { runs: sent, hz: p.radio.mhz * 1e6 } }).ok;
    for (const r of said.candidates.filter((c) => c.status === 'valid' && c.protocol !== p.id)) {
      const both = protocols.find((x) => x.id === r.protocol).rivals?.includes(p.id) && said.status === 'ambiguous'; // each names the other: nothing decides
      if (!(p.rivals || []).includes(r.protocol) || !(both || said.reading?.protocol === p.id)) findings.push(`protocols/${p.id}.rhai: its example is read by ${r.protocol} too`);
    }
    for (const id of p.rivals || []) if (!protocols.some((x) => x.id === id)) findings.push(`protocols/${p.id}.rhai: its rival ${id} is no protocol`);
  }
  return { protocols, findings };
}
const text = (all) => `{\n "about": ${JSON.stringify(about)},\n "protocols": [\n${all.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n ]\n}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  const root = at > 0 ? resolve(process.argv[at + 1]) : here;
  const { protocols, findings } = await evaluate(root);
  for (const f of findings) console.error(f);
  if (findings.length) process.exitCode = 2;
  else if (!process.argv.includes('--check')) { writeFileSync(join(root, FILE), text(protocols)); console.log(`protocols: ${protocols.length} written to ${FILE}`); }
  else if (readFileSync(join(root, FILE), 'utf8') !== text(protocols)) { console.error(`${FILE} is not what protocols/ say: run node scripts/protocols.mjs`); process.exitCode = 1; }
  else console.log(`protocols: ${protocols.length} current`);
}

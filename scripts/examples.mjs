// The examples of the repository (examples/, docs/examples/), each a page of the site (rule project.every-entity-has-a-page).
// Nothing of them is written twice: what an example shows is its own first comment, how it is run stands there too or
// follows from its folder, what runs it is found in the tests and in CI, and what it touches is what its source names.
//
//   an example    a file, or the folder of a package (examples/protocols/<category>/<id>/)
//   its comment   paragraphs; a line set in by two spaces or more is a command, what follows it after two spaces says what it does
//   a job         is JSON and has no comment: server/jobs.json says what its kind does and what each value is
//   words         examples/cs.json, the Czech words of the panel and the card, stands on their pages
//
// A folder nobody says how to use, an example without words of its own, a program that does not say how it is started,
// and an example no test names are errors, never a poorer page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listed } from './listed.mjs';
import '../src/band-list.js';

const { edges } = globalThis.WaveglassBandList;
const HZ = 1e6;
const WORDS = 'examples/cs.json';
const STATE = '~/.local/state/waveglass';
const WAVEGLASS = 'server/native/waveglass';
const step = (does, command = '') => ({ does: `${does}${command ? ':' : '.'}`, command });
const label = (text) => (/\blabel: "([^"]+)"/.exec(text) || [])[1];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const base = (path) => path.split('/').pop();
/** A panel and a card go the same way into the page. */
const part = (folder, asks) => (x) => [step(`Copy it to \`src/${folder}/\``, `cp ${x.path} src/${folder}/`),
  step(`Add its name to the names of \`${folder}\` in \`server/band.schema.json\`, and let a band ask for it with ${asks(base(x.path).replace('.js', ''))}`, 'node scripts/bands.mjs'),
  step('Put its words into `i18n/cs.json`: the build names each one that is missing', 'node scripts/routes.mjs && node scripts/build.mjs')];

/** What stands in each folder: what it is, where a reader learns more, and how one is used. */
const FOLDERS = {
  programs: { sort: 'A program', more: 'docs/reference.md#http', run: (x) => x.commands },
  bands: { sort: 'A band', more: 'bands/README.md', run: (x) => [
    step('In the radio: choose "Edit this view" beside the band, or "Write a module" where there is none, then "Open a file" and "Apply". It stays in this browser'),
    step('Or in the repository: copy it under the name its `label` gives', `cp ${x.path} bands/${slug(x.label)}.rhai`), step('Check it and write the list of the bands', 'node scripts/bands.mjs')] },
  panels: { sort: 'A panel of a view', more: 'bands/README.md', words: true, run: part('panels', (id) => `\`panels: ["${id}"]\``) },
  cards: { sort: 'A card beside the dial', more: 'bands/README.md', words: true, run: part('cards', (id) => `\`card: "${id}"\``) },
  drivers: { sort: 'A driver', more: 'docs/reference.md#radios-and-devices', run: (x) => [
    step('See the record it makes, or what is wrong with it', `${WAVEGLASS} driver check ${x.path}`), step('Give it to a server of yours; it counts from the next start of the radio', `mkdir -p ${STATE}/drivers && cp ${x.path} ${STATE}/drivers/`),
    step('Or in the page: "Radios", "Add a radio", "It is not in the list". It stays in this browser')] },
  jobs: { sort: 'A job of a radio', more: 'docs/reference.md#commands', run: (x) => [
    step('Give the server\'s admin key to the command line', 'export WAVEGLASS_ADMIN_KEY=<key>'), step('Give the job to a radio of the server, by its id', `${WAVEGLASS} radio job <id> ${x.path}`),
    step('See how it fares', `${WAVEGLASS} radio job <id>`)] },
  profiles: { sort: 'A receiver', more: 'profiles/README.md', run: (x) => [
    step('In the radio: "Sound", "Receivers…", "Open a file", then "Check and add"'),
    step('Or send it to a server of yours, with its admin key', `jq -Rs '{source: .}' ${x.path} | curl -H "Authorization: Bearer $WAVEGLASS_ADMIN_KEY" -H 'Content-Type: application/json' -d @- http://127.0.0.1:8073/api/profiles`)] },
  protocols: { sort: 'A device protocol', more: 'protocols/README.md', run: (x) => [
    step('Copy its folder to the state folder of a server of yours', `mkdir -p ${STATE}/${x.path.split('/').slice(1, -1).join('/')} && cp -R ${x.path} ${STATE}/${x.path.split('/').slice(1, -1).join('/')}/`),
    step('Check it, or see what is wrong and on which line', `${WAVEGLASS} protocol check`), step('Switch the radio off and on: a change counts from its next start')] },
};

/** What the comment a source begins with says: its paragraphs, and the commands it gives. */
export function comment(source) {
  const lines = source.split('\n');
  const end = lines.findIndex((l) => !l.startsWith('//'));
  const [about, commands] = [[''], []];
  for (const l of lines.slice(0, end < 0 ? undefined : end).map((x) => x.slice(2))) {
    const c = /^ {2,}(\S.*?)(?: {2,}(.*))?$/.exec(l);
    if (c) commands.push(step(c[2] ? c[2][0].toUpperCase() + c[2].slice(1) : 'From the root of the repository', c[1]));
    else if (!l.trim()) about.push('');
    else about.push(`${about.pop()} ${l.trim()}`.trim());
  }
  return { about: about.filter(Boolean), commands };
}

/** A job's words: what its kind does, and each of its values as a person reads it. */
export function job(record, { tuning, kinds }) {
  const kind = kinds.find((k) => k.id === record.kind);
  const known = { ...Object.fromEntries(Object.entries(tuning).map(([k, f]) => [`tuning.${k}`, f])), ...Object.fromEntries(kind.fields.map((f) => [f.at, f])) };
  const flat = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${at}${k}.`) : [[at + k, v]]));
  const shown = (f, v) => (Array.isArray(v) ? v.join(', ') : f.of === 'rates' ? `${v / HZ} MHz` : `${f.scale ? v / f.scale : v}${f.unit ? ` ${f.unit}` : ''}`);
  return { about: [kind.about], values: flat(record).filter(([at]) => at !== 'kind').map(([at, v]) => ({ at, name: known[at].name, value: shown(known[at], v) })) };
}

const TESTS = /^(?:test\/[^/]+\.(?:test\.mjs|cjs)|native\/(?:[\w-]+\/)*tests\/[\w-]+\.rs)$/;
const CI = '.github/workflows/ci.yml';
const deep = (l) => l.search(/\S/);
/** The lines a line stands in, from the nearest out: each is set in less than the one before. */
function around(lines, at) {
  const out = [];
  for (let i = at, least = deep(lines[at]); i >= 0 && least > 0; i -= 1) if (lines[i].trim() && deep(lines[i]) < least) { least = deep(lines[i]); out.push(i); }
  return out;
}
/**
 * The name of the test a line belongs to: the one it stands in, or, where it only gives a value or a helper its name, the first
 * test that uses that name. Nothing where the file is one test without a name.
 */
export function testOf(lines, at, path, seen = new Set()) {
  const stands = around(lines, at);
  for (const i of [at, ...stands]) {
    const m = /\b(?:test|check|checked|step)\((['"`])((?:\\.|(?!\1).)*)\1/.exec(lines[i]) || (/#\[test\]/.test(lines[i - 1]) && /^\s*fn ()(\w+)\(/.exec(lines[i]));
    if (m) return m[2].replace(/\\(.)/g, '$1');
  }
  const [, name, several] = /^\s*(?:const|let|static|async function|function|fn) (?:(\w+)|\[([^\]]+)\])/.exec(lines[stands.length ? stands.at(-1) : at]) || [];
  const [, key] = new RegExp(`(\\w+): ['"]${path.replace(/\./g, '\\.')}`).exec(lines[at]) || [];
  for (const id of name ? [key ? `${name}.${key}` : name] : (several || '').split(/,\s*/).filter(Boolean)) {
    if (seen.has(id)) continue;
    seen.add(id);
    for (let i = at + 1; i < lines.length; i += 1) {
      const found = new RegExp(`(?<![\\w'./-])${id.replace('.', '\\.')}(?![\\w-])`).test(lines[i]) && testOf(lines, i, path, seen);
      if (found) return found;
    }
  }
  return '';
}
/** What runs or reads an example: a test that names its path or goes through its folder, and a step of CI. Each once by its name. */
export function runs(root) {
  const files = listed(root, '.', /^(?:test|native|\.github)\//).filter((f) => TESTS.test(f));
  const texts = files.map((f) => [f, readFileSync(join(root, f), 'utf8').split('\n')]);
  const ci = readFileSync(join(root, CI), 'utf8').split('\n');
  return (path) => {
    const folder = path.slice(0, path.lastIndexOf('/'));
    const named = (l) => new RegExp(`(?<![\\w-])${path.replace(/[.]/g, '\\.')}(?![\\w-])`).test(l) || (/read_?dir/i.test(l) && new RegExp(`${folder}/?['"]`).test(l));
    const found = texts.flatMap(([file, lines]) => lines.flatMap((l, i) => (!/^\s*\/\//.test(l) && named(l) ? [{ file, line: i + 1, name: testOf(lines, i, path) }] : [])));
    const steps = ci.flatMap((l, i) => (new RegExp(`node ${path}(?!\\S)`).test(l) ? [{ file: CI, line: i + 1, name: /- name: (.*)$/.exec(ci.slice(0, i + 1).filter((x) => /- name: /.test(x)).pop())[1] }] : []));
    const all = [...found, ...steps];
    const said = all.filter((x) => x.name || !all.some((y) => y.name && y.file === x.file)); // a line above every test says less than the test
    return said.filter((x, i) => said.findIndex((y) => y.file === x.file && y.name === x.name) === i);
  };
}

/** Every example of the tree, or an error that names the one which does not say what it has to. */
export function loadExamples(root) {
  const read = (f) => ({ file: f, text: readFileSync(join(root, f), 'utf8') });
  const kinds = JSON.parse(readFileSync(join(root, 'server/jobs.json'), 'utf8'));
  const all = ['examples', 'docs/examples'].flatMap((dir) => listed(root, dir).map((f) => ({ file: `${dir}/${f}`, within: f.split('/') })));
  const packages = new Map();
  for (const { file, within: [folder, ...rest] } of all.filter((x) => x.file !== WORDS)) {
    const path = rest.length > 1 ? file.slice(0, file.lastIndexOf('/')) : file; // deeper than its folder: a package
    packages.set(path, { path, folder: rest.length ? folder : 'programs', files: [...((packages.get(path) || {}).files || []), file] });
  }
  const ran = runs(root);
  return [...packages.values()].map(({ path, folder, files }) => {
    const wrong = (what) => new Error(`${path}: ${what}`);
    const how = FOLDERS[folder];
    if (!how) throw wrong(`scripts/examples.mjs does not say how what stands in ${folder}/ is used`);
    const own = files.map(read).sort((a, b) => /protocol\.rhai$/.test(b.file) - /protocol\.rhai$/.test(a.file)); // the record before what is drawn of it
    const [{ text }] = own;
    const said = /\.json$/.test(path) ? { commands: [], ...job(JSON.parse(text), kinds) } : comment(text);
    if (!said.about.length) throw wrong('it does not begin with a comment that says what it shows');
    const x = { path, folder, ...said, ...(label(text) && { label: label(text) }) };
    const run = how.run(x);
    if (!run.length) throw wrong('its first comment has no line that starts it, set in by two spaces');
    const tests = ran(path);
    if (!tests.length) throw wrong(`no test names it, and no step of ${CI} runs it`);
    return { id: slug(path.replace(/^(?:docs\/)?examples\//, '').replace(/\.\w+$/, '')), name: base(path), path, sort: how.sort, ...(x.label && { label: x.label }), about: said.about,
      ...(said.values && { values: said.values }), run, files: [...own, ...(how.words ? [read(WORDS)] : [])], tests, more: how.more };
  });
}

/** The frequencies an example states, in MHz: of a job, of a band, of a program and of the commands it gives. */
function stated({ files: [{ text }], path, run }) {
  if (path.endsWith('.json')) { const { from, to, tuning: { freq, listen } } = JSON.parse(text); return [from && to ? [from / HZ, to / HZ] : [(listen || freq) / HZ, (listen || freq) / HZ]]; }
  const at = path.endsWith('.rhai') ? [...text.matchAll(/\bmhz: ([\d.]+)/g)].map((m) => m[1])
    : [...[...text.matchAll(/\b([\d.]+)e6\b/g)].map((m) => m[1]), ...run.flatMap((s) => s.command.split(' ').filter((w) => /^\d+(?:\.\d+)?$/.test(w)))];
  return at.map(Number).map((v) => [v, v]);
}
/** What an example touches, by kind: only what its source names, by its id, its address or its frequency. */
export function touches(x, d) {
  const text = x.files.filter((f) => f.file !== WORDS).map((f) => f.text).join('\n');
  const word = (id) => new RegExp(`(?<![\\w./-])${id}(?![\\w-])`).test(text);
  const quoted = (id) => new RegExp(`['"]${id.replace(/\./g, '\\.')}['"]`).test(text);
  const program = /\.mjs$/.test(x.path);
  const at = stated(x);
  const holds = (b) => { const { from, to } = edges(b); return at.some(([lo, hi]) => (lo === hi ? lo * HZ >= from && lo * HZ <= to : lo * HZ < to && hi * HZ > from)); };
  const [, receiver] = /["']?(?:profile|mode)["']?: ["']([\w.-]+)["']/.exec(text) || [];
  return {
    feature: d.features.filter((f) => (f.sections.Evidence || []).some(([k, v]) => k === 'example' && v === x.path)).map((f) => f.meta.id),
    band: d.bands.filter((b) => holds(b) || (program && d.bandId(b).includes('-') && word(d.bandId(b))) || (program && quoted(d.bandId(b)))).map(d.bandId),
    mode: d.modes.filter((m) => m.name === receiver || quoted(m.id_full)).map((m) => m.id),
    protocol: d.protocols.filter((p) => quoted(p.id)).map((p) => p.id),
    driver: d.drivers.filter((v) => text.includes(`base("${v.id}")`)).map((v) => v.id),
    tool: d.tools.filter((t) => program && text.includes(`name: '${t.name}'`)).map((t) => slug(t.name)),
    operation: d.operations.filter((o) => program && new RegExp(`['"\`}]${o.path}(?=['"\`?])`).test(text)
      && (d.operations.filter((q) => q.path === o.path).length === 1 || o.method === 'get')).map((o) => slug(`${o.method} ${o.path}`)),
  };
}

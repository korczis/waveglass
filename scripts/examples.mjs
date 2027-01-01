// The examples of the repository (examples/, docs/examples/), each a page of the site (rule project.every-entity-has-a-page).
// Nothing of them is written twice: what an example shows is its own first comment, how it is run stands there too or
// follows from its folder, what runs it is found in the tests and in CI, and what it touches is what its source names.
//
//   an example    a file, or the folder of a package (examples/protocols/<category>/<id>/)
//   its comment   paragraphs; a line set in by two spaces or more is a command, and what stands after ` # ` on it says what it does
//   a job         is JSON and has no comment: server/jobs.json says what its kind does and what each value is
//   its tests     every test that uses it, by name: not a mention in a comment, nor a test that is skipped
//   words         examples/cs.json, the Czech words of the panel and the card, stands on their pages
//
// A folder nobody says how to use, an example without words of its own, a program that does not say how it is started,
// and an example no test names are errors, never a poorer page.
import { existsSync, readFileSync } from 'node:fs';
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
/** What the site still has to be told of a band, a panel or a card: its words in Czech; then the pages follow. */
const WORDED = step('Put its words into `i18n/cs.json`: the build names each one that is missing', 'node scripts/routes.mjs && node scripts/build.mjs');
/** A panel and a card go the same way into the page. */
const part = (folder, asks) => (x) => [step(`Copy it to \`src/${folder}/\``, `cp ${x.path} src/${folder}/`),
  step(`Add its name to the names of \`${folder}\` in \`server/band.schema.json\`, and let a band ask for it with ${asks(base(x.path).replace('.js', ''))}`, 'node scripts/bands.mjs'), WORDED];
const BUILD = step('Build the program where you have not yet: `scripts/native.sh` makes it, and needs Rust', 'scripts/native.sh');
/** The key that manages a server's radios: made once, kept by whoever made it. */
const KEY = [step('Make the admin key where the server has none yet. It is shown this once; a new one makes the one before it void, and counts from the next start of the server', `${WAVEGLASS} admin-key`),
  step('Give the key to the command line', 'export WAVEGLASS_ADMIN_KEY=<key>')];
const send = (x) => `jq -Rs '{source: .${x.rules ? ', accept_rules: true' : ''}}' ${x.path} | curl -H "Authorization: Bearer $WAVEGLASS_ADMIN_KEY" -H 'Content-Type: application/json' -d @- http://127.0.0.1:8073/api/profiles`;

/** What stands in each folder: what it is, where a reader learns more, and how one is used. */
const FOLDERS = {
  programs: { sort: 'A program', more: 'docs/reference.md#http', run: (x) => (x.starts ? [BUILD, ...x.commands] : x.commands) },
  bands: { sort: 'A band', more: 'bands/README.md', run: (x) => [
    step('In the radio: choose "Edit this view" beside the band, or "Write a module" where there is none, then "Open a file" and "Apply". It stays in this browser'),
    x.replaces ? { ...step('Or in the repository. It takes the place of the shipped band of this name, and what only that one says is gone from it: the names below. `git restore` brings it back', `cp ${x.path} ${x.shipped}`), names: x.replaces }
      : step('Or in the repository: copy it under the name its `label` gives', `cp ${x.path} ${x.shipped}`),
    step('Check it and write the list of the bands', 'node scripts/bands.mjs'), WORDED] },
  panels: { sort: 'A panel of a view', more: 'bands/README.md', words: true, run: part('panels', (id) => `\`panels: ["${id}"]\``) },
  cards: { sort: 'A card beside the dial', more: 'bands/README.md', words: true, run: part('cards', (id) => `\`card: "${id}"\``) },
  drivers: { sort: 'A driver', more: 'docs/reference.md#radios-and-devices', run: (x) => [
    step('In the page: "Radios", "Add a radio", "It is not in the list". It stays in this browser'), BUILD,
    step('See the record it makes, or what is wrong with it', `${WAVEGLASS} driver check ${x.path}`), step('Give it to a server of yours; it counts from the next start of the radio', `mkdir -p ${STATE}/drivers && cp ${x.path} ${STATE}/drivers/`)] },
  jobs: { sort: 'A job of a radio', more: 'docs/reference.md#commands', run: (x) => [BUILD, ...KEY,
    step('Give the job to a radio of the server, by its id', `${WAVEGLASS} radio job <id> ${x.path}`), step('See how it fares', `${WAVEGLASS} radio job <id>`)] },
  profiles: { sort: 'A receiver', more: 'profiles/README.md', run: (x) => [
    step('In the radio: "Sound", "Receivers…", "Open a file", then "Check and add"'),
    ...(x.rules ? [step('It decides by expressions of its own, so the page shows them first and asks for a second press: "Add it with these expressions". Read them before you do'), BUILD, ...KEY,
      step('Or send it to a server of yours. Without `accept_rules` the server refuses it and answers with the expressions', send(x))]
      : [BUILD, ...KEY, step('Or send it to a server of yours', send(x))])] },
  protocols: { sort: 'A device protocol', more: 'protocols/README.md', run: (x) => [
    step('Copy its folder to the state folder of a server of yours', `mkdir -p ${STATE}/${x.path.split('/').slice(1, -1).join('/')} && cp -R ${x.path} ${STATE}/${x.path.split('/').slice(1, -1).join('/')}/`), BUILD,
    step('Check it, or see what is wrong and on which line', `${WAVEGLASS} protocol check`), step('Switch the radio off and on: a change counts from its next start')] },
};

/** What the comment a source begins with says: its paragraphs, and the commands it gives. */
export function comment(source) {
  const lines = source.split('\n');
  const end = lines.findIndex((l) => !l.startsWith('//'));
  const [about, commands] = [[''], []];
  for (const l of lines.slice(0, end < 0 ? undefined : end).map((x) => x.slice(2))) {
    const c = /^ {2,}(\S.*?)(?:\s+# (.*))?$/.exec(l);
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
  return { about: [kind.about], values: flat(record).map(([at, v]) => (at === 'kind' ? { at, name: 'Kind of job', value: kind.label, word: true } : { at, name: known[at].name, value: shown(known[at], v) })) };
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
const TEST = /\b(?:test|check|checked|step)((?:\.\w+)?)\((['"`])((?:\\.|(?!\2).)*)\2/;
/** The test that begins on a line, `{ name, idle }`, idle where it is skipped, or nothing. */
function begins(lines, i) {
  const js = TEST.exec(lines[i]);
  if (js) return { name: js[3].replace(/\\(.)/g, '$1').replace(/\$\{[^}]*\}/g, '…'), idle: /skip|todo/.test(js[1]) || /\{[^}]*\b(?:skip|todo): (?:true|['"`])/.test(lines[i].slice(js.index + js[0].length)) };
  const [, rust] = /^\s*(?:async )?fn (\w+)\(/.exec(lines[i]) || [];
  if (!rust) return null;
  let above = '';
  for (let k = i - 1; k >= 0 && /^\s*#\[/.test(lines[k]); k -= 1) above += lines[k];
  return above.includes('#[test]') ? { name: rust, idle: above.includes('#[ignore') } : null;
}
/** A line without what a person wrote on it for another person. */
const bare = (l) => (/^\s*(?:\/?\*|#(?!\[))/.test(l) ? '' : l.replace(/(^|\s)\/\/.*$/, '$1'));
/**
 * The tests a line belongs to, `{ line, name }` each: the one it stands in, or, where it only gives a value or a helper its name,
 * every test that uses that name. None where it is in no test, or only in one that is skipped.
 */
export function testsOf(lines, at, path, seen = new Set()) {
  const stands = around(lines, at);
  for (const i of [at, ...stands]) { const t = begins(lines, i); if (t) return t.idle ? [] : [{ line: i + 1, name: t.name }]; }
  const [, name, several] = /^\s*(?:const|let|static|async function|function|fn) (?:(\w+)|\[([^\]]+)\])/.exec(lines[stands.length ? stands.at(-1) : at]) || [];
  const [, key] = new RegExp(`(\\w+): ['"]${path.replace(/\./g, '\\.')}`).exec(lines[at]) || [];
  const found = (name ? [key ? `${name}.${key}` : name] : (several || '').split(/,\s*/).filter(Boolean)).filter((id) => !seen.has(id) && seen.add(id)).flatMap((id) => {
    const uses = new RegExp(`(?<![\\w'./-])${id.replace('.', '\\.')}(?![\\w-])`);
    return lines.flatMap((l, i) => (i > at && uses.test(bare(l)) ? testsOf(lines, i, path, seen) : []));
  });
  return found.filter((t, i) => found.findIndex((u) => u.line === t.line) === i);
}
/** The steps of a workflow with the lines each runs, those that never run left out. */
const stepsOf = (text) => text.split(/^(?= *- )/m).reduce(({ line, out }, part) => ({ line: line + part.split('\n').length - 1, out: [...out, { line, text: part }] }), { line: 1, out: [] }).out
  .filter(({ text: s }) => !/^ +(?:- )?if: (?:false|\$\{\{ *false *\}\})/m.test(s)).map(({ line, text: s }) => ({ name: (/- name: (.*)/.exec(s) || [])[1], commands: s.split('\n').flatMap((l, i) => (/\bnode /.test(l) && !/^\s*#/.test(l) ? [{ line: line + i, text: l }] : [])) }));
/**
 * What runs or reads an example: each test that uses its path or goes through its folder, and each step of CI that starts it. A file
 * whose tests have no names is one test itself; a step that starts several things is named by what it starts of this.
 */
export function runs(root) {
  const files = listed(root, '.', /^(?:test|native|\.github)\//).filter((f) => TESTS.test(f));
  const texts = files.map((f) => [f, readFileSync(join(root, f), 'utf8').split('\n')]);
  const whole = new Set(texts.filter(([, lines]) => !lines.some((_, i) => begins(lines, i))).map(([f]) => f));
  const steps = stepsOf(readFileSync(join(root, CI), 'utf8'));
  return (path) => {
    const folder = path.slice(0, path.lastIndexOf('/'));
    const named = (l) => new RegExp(`(?<![\\w-])${path.replace(/[.]/g, '\\.')}(?![\\w-])`).test(l) || (/read_?dir/i.test(l) && new RegExp(`${folder}/?['"]`).test(l));
    const starts = new RegExp(`\\bnode ${path.replace(/[.]/g, '\\.')}(?!\\S)`);
    const all = [...texts.flatMap(([file, lines]) => lines.flatMap((l, i) => (named(bare(l)) ? (whole.has(file) ? [{ line: i + 1, name: '' }] : testsOf(lines, i, path)).map((t) => ({ file, ...t })) : []))),
      ...steps.flatMap(({ name, commands }) => commands.filter((c) => starts.test(c.text)).map((c) => ({ file: CI, line: c.line, name: name && commands.length === 1 ? name : `node ${path}` })))];
    return all.filter((x, i) => all.findIndex((y) => y.file === x.file && y.name === x.name) === i);
  };
}

/** The examples of the tree by their paths, each with its files: a file, or the folder of a package. */
export function examplePaths(root) {
  const all = ['examples', 'docs/examples'].flatMap((dir) => (existsSync(join(root, dir)) ? listed(root, dir) : []).map((f) => ({ file: `${dir}/${f}`, within: f.split('/') })));
  const packages = new Map();
  for (const { file, within: [folder, ...rest] } of all.filter((x) => x.file !== WORDS)) {
    const path = rest.length > 1 ? file.slice(0, file.lastIndexOf('/')) : file; // deeper than its folder: a package
    packages.set(path, { path, folder: rest.length ? folder : 'programs', files: [...((packages.get(path) || {}).files || []), file] });
  }
  return packages;
}
/** What a shipped band says that the one that would take its place does not: names of the contract, as each script writes them, and panels. */
function lost(root, shipped, text) {
  const names = Object.keys(JSON.parse(readFileSync(join(root, 'server/band.schema.json'), 'utf8')).properties);
  const says = (s) => names.filter((k) => new RegExp(`(?<![\\w.])${k}: `).test(s.replace(/^ *let [\s\S]*?;$/gm, '')));
  const here = says(text);
  const was = readFileSync(join(root, shipped), 'utf8').split('\n#{').pop();
  const panels = here.includes('panels') ? [...(/\bpanels: \[([^\]]*)\]/.exec(was) || [, ''])[1].matchAll(/"([\w-]+)"/g)].map((m) => m[1]).filter((id) => !text.includes(`"${id}"`)) : [];
  return [...says(was).filter((k) => !here.includes(k)), ...panels.map((id) => `panels: ${id}`)];
}

/** Every example of the tree, or an error that names the one which does not say what it has to. */
export function loadExamples(root) {
  const read = (f) => ({ file: f, text: readFileSync(join(root, f), 'utf8') });
  const kinds = JSON.parse(readFileSync(join(root, 'server/jobs.json'), 'utf8'));
  const ran = runs(root);
  return [...examplePaths(root).values()].map(({ path, folder, files }) => {
    const wrong = (what) => new Error(`${path}: ${what}`);
    const how = FOLDERS[folder];
    if (!how) throw wrong(`scripts/examples.mjs does not say how what stands in ${folder}/ is used`);
    const own = files.map(read).sort((a, b) => /protocol\.rhai$/.test(b.file) - /protocol\.rhai$/.test(a.file)); // the record before what is drawn of it
    const [{ text }] = own;
    const said = /\.json$/.test(path) ? { commands: [], ...job(JSON.parse(text), kinds) } : comment(text);
    if (!said.about.length) throw wrong('it does not begin with a comment that says what it shows');
    const shipped = folder === 'bands' && `bands/${slug(label(text))}.rhai`;
    const x = { path, folder, ...said, ...(label(text) && { label: label(text) }), ...(shipped && { shipped }), ...(shipped && existsSync(join(root, shipped)) && { replaces: lost(root, shipped, text) }),
      rules: /^\s*rules: #\{/m.test(text), starts: folder === 'programs' && text.includes(WAVEGLASS) };
    const run = how.run(x);
    if (!run.length) throw wrong('its first comment has no line that starts it, set in by two spaces');
    for (const [, other] of x.commands.flatMap((s) => [...s.command.matchAll(/\bnode (\S+)/g)])) if (other !== path) throw wrong(`its first comment starts ${other}, and not itself`);
    if (folder === 'programs' && !x.commands.some((s) => s.command.includes(`node ${path}`))) throw wrong('no command of its first comment starts it');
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

// Whether a page of the reference says what its record holds (rule project.no-thin-page): every value of a station, a
// band, a tool, an operation, a radio, a receiver of symbols, an example, a module and a decision, and what tests and proves the code of a
// stage, a protocol and a feature, stands on its page, in both languages, under its own label or in its own row, or is
// left out here with a reason. What a page claims of tests and proofs is compared both ways, with where each link leads:
// a row the record does not give is refused too. Counting words would pass a page that is long and wrong; this reads
// the built page and compares it with the record, so a value that is missing, or another one, is refused by name. A module
// and a decision are compared both ways: what stands on their page and in no record is refused too. And an
// owner's words, a session and a home are refused wherever they reach the site, and in the records of the decisions of the consultations and of the rules themselves (PRIVATE).
//
//   node scripts/told.mjs [--dist dist]      after scripts/build.mjs; exit 0 all told, 1 a finding for each that is not
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveTarget } from './guides.mjs';
import { blocks, tablesOf as written } from './guide-render.mjs';
import { LANGS, prefix, translateHtml, translator } from './i18n.mjs';
import { texts } from './knowledge.mjs';
import { ADDED_BELOW, ADRS, PARTS, places as standing } from './modules.mjs';
import { READ } from './pages.mjs';
import { KEYING, WAY, fields, parameters } from './reference.mjs';
import { pageTitle } from './components.mjs';
import { beside, listed as tracked } from './listed.mjs';
import { NOTHING_MEASURED, OWED_PROOF, OWED_SPEED } from './module-pages.mjs';
import { KINDS, ROOT, description, esc, href, link, load, routes, slug } from './routes.mjs';
import { sequenceSpecs } from './sequence.mjs';

const fact = (label, ...values) => values.map((value) => ({ label, value: String(value) }));
/** A fact whose sentence holds names the page leaves as they are: `<1/>` in it is the first of them. */
const filled = (label, value, ...held) => [{ label, value, held }];
/** A number with its word, in the form English has for one and for more. */
export const count = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const row = (table, ...cells) => ({ table, cells: cells.map(String) });
/** A field of a schema with what it is; `x.*` is any entry of x, which x's own row describes. */
const field = (table, f) => row(table, f.path, ...(f.path.endsWith('.*') && !f.about ? [] : [f.about || `${f.path} has no description in server/openapi.json`]));
/** Words that stand on the page outside its code, and a block of code that holds exactly this. */
const says = (text) => (text ? [{ says: text }] : []);
const copy = (text) => (text ? [{ copy: text.trim() }] : []);
/** A table that holds exactly these rows, no more and no fewer: a cell is its text and the places in the repository it links, `<file>#L<line>`. */
const exact = (table, rows) => [{ exact: table, rows }];
const to = (text, ...links) => ({ text, links: links.length ? links : [text] });
const words = (text, translated = true) => ({ text, links: [], translated });
/** What an entity's modules are tested with and what of them is proven: a row for each module, and one for each Lean file with its theorems. */
const modules = (table) => (all, x, d) => exact(table, all.map((h) => [to(h.module, ...d.modules.filter((m) => m.file === h.module).map((m) => `modules/${m.id}/`)), to(`${h.test} ${h.testAbout}`, h.test), to(h.bench), h.proof ? to(`${h.proof} ${h.proofAbout}`, h.proof) : words(h.none)]));
const proofs = (table) => (all) => exact(table, all.map((p) => [to(`${p.file} ${p.says.join(' ')}`, p.file),
  { count: p.theorems.length === p.all ? `Theorems, all of the file: ${p.all}` : `Theorems about these modules: ${p.theorems.length} of the ${p.all} of the file`, text: p.theorems.map((x) => x.name).join(' '), links: p.theorems.map((x) => `${p.file}#L${x.line}`) }]));
/** Running text a section of the page is, whole: `blocks` is Markdown of a record, which each language says in its own words. */
const text = (part, value) => ({ part, value });
const section = (d, s) => ({ part: slug(s.title), title: s.title, blocks: s.body, path: d.path });
/** The pages the section `part` leads to, all of them. */
const leads = (part, to) => (to.length ? [{ part, to }] : []);
/** Those of an entity's relations that stand under Connected to: the kinds its page has no table of. */
const connected = (rel, shown) => leads('related', Object.entries(rel).filter(([k]) => !shown.includes(k)).flatMap(([k, ids]) => ids.map((id) => `${KINDS.find((x) => x.kind === k).plural}/${id}/`)));
/** The tables of an article, row by row as its Markdown has them, each link where it leads from the page of an entity. */
const article = (a, x, d) => {
  const ctx = { r: pagesOf(d), link, href, esc, cls: '', root: ROOT };
  const res = (to, label) => (to.startsWith('#') ? `<a href="${to}">${esc(label)}</a>` : resolveTarget(to, label, ctx, 'kind/id/', a.path));
  return written(a.body, res).flatMap((rows, i) => exact(`article-table-${i + 1}`, rows.map((r) => r.map((html) => ({ text: plain(html), html })))));
};
const known = new WeakMap();
/** The pages there are, once for the same data. */
const pagesOf = (d) => known.get(d) || known.set(d, routes(ROOT, d)).get(d);
const out = (reason) => ({ reason });
/** Whether a test is the module's own: registered for it, named like it, or standing in its file. */
const own = (m, file) => file === m.file || file === m.test;
const mhz = (v) => `${v} MHz`;
const khz = (hz) => `${hz / 1000} kHz`;
const flag = (a, yes, no) => (a ? yes : no);
const FEATURE = KINDS.find((k) => k.kind === 'feature');
/** The modules and the decisions of a table: each linked to its page, with what it says of itself. */
const listed = (table, all, plural, name) => exact(table, all.map((x) => [{ ...to(x[name], `${plural}/${x.id}/`), translated: name !== 'file' }, words(x.says)]));
/** What stands in the place of a theorem's words where its file has none. */
const NAMELESS = 'no words stand over it';
const HELD = { proven: modules('proven'), proofs: proofs('theorems'), labs: modules('labs-proven'), labProofs: proofs('labs-theorems') };

/**
 * For each kind, each field of its record by its path ([] an entry of a list, * any name): what the page must hold,
 * `(value, record, whole entry of the list) => [facts and rows]`, or `out(reason)`. A field that is not here is refused.
 */
export const TOLD = {
  station: {
    name: (v) => fact('Name', v), mhz: (v) => fact('Frequency', mhz(v)), dbfs: (v) => fact('Level', `${v} dBFS`), kind: (v, s, d) => fact('Sent as', KEYING[v] || d.modes.find((m) => m.name === v).short),
    tone_hz: (v) => fact('Tone', `${v} Hz`), right_tone_hz: () => fact('Tone', ''), deviation_hz: (v) => fact('Deviation', khz(v)),
    depth: (v) => fact('Modulation depth', `${Math.round(v * 100)} %`), pilot: (v) => fact('Stereo pilot', flag(v, 'yes, 19 kHz', 'no')),
    'rds.pi': (v) => fact('RDS', v), 'rds.pty': (v) => fact('RDS', v), 'rds.ps': (v) => fact('RDS', v), 'rds.rt': (v) => fact('RDS', v),
    symbol_rate: (v) => fact('Symbol rate', `${v} Bd`), rolloff: (v) => fact('Roll-off', `${Math.round(v * 100)} %`),
    'burst.on_s': (v, s) => fact('On the air', `${v} s of every ${s.burst.every_s} s`), 'burst.every_s': (v, s) => fact('On the air', `${s.burst.on_s} s of every ${v} s`),
    protocol: (v, s, d) => fact('Read as', d.protocols.find((p) => p.id === v).label), every_s: (v) => fact('Sends', `once in every ${v} s`),
  },
  band: {
    id: out('it is the address of the page'), label: out('it is the title of the page'), about: (v) => fact('What it is', v), mhz: (v) => fact('Centre', mhz(v)),
    mode: (v, b, d) => fact(b.audible ? 'Demodulated as' : 'Received as', d.modes.find((m) => m.name === v).short), step: (v) => fact('Tuning step', khz(v)), rate: (v) => fact('What the radio opens', `${v / 1e6} MHz around the centre`),
    width: (v) => fact('One signal takes', khz(v)), start: (v) => fact('The dial lands at', mhz(v)), stay: (v) => fact('A scan stays', `${v} s on a signal that does not stop`), card: (v) => fact('Card beside the dial', v),
    hear: (v, b, d) => fact('Listen anyway receives it as', d.modes.find((m) => m.name === v).short), kind: () => fact('In the tree of bands under', ''), audible: out('it decides between Demodulated as and Received as'),
    gain: (all) => Object.entries(all).flatMap(([stage, v]) => fact('Gain it asks for', `${stage} ${v} dB`)), 'panels[]': (v) => [row('panels')],
    'plan[].name': (v, b, d, c) => [row('channels', v, mhz(c.mhz))], 'plan[].mhz': (v) => [row('channels', mhz(v))], 'plan[].about': (v, b, d, c) => [row('channels', mhz(c.mhz), v)],
    'plan[].width': (v, b, d, c) => [row('channels', mhz(c.mhz), khz(v))],
    'parts[].name': (v, b, d, p) => [row('parts', v, mhz(p.from), mhz(p.to))], 'parts[].from': (v) => [row('parts', mhz(v))], 'parts[].to': (v) => [row('parts', mhz(v))],
  },
  tool: {
    name: (v) => fact('Name', v), description: (v) => fact('What it does', v), 'annotations.readOnlyHint': (v, t) => fact('Changes the radio', flag(v, 'no, it only reads', flag(t.annotations.destructiveHint, 'yes, for everybody who watches or listens', 'yes'))),
    'annotations.destructiveHint': out('it is judged with readOnlyHint, whose fact it completes'), 'annotations.idempotentHint': (v) => fact('Called twice', flag(v, 'does the same as once', 'does it twice')),
    'annotations.openWorldHint': (v) => (v ? fact('Reaches', 'beyond this server') : []), 'annotations.untrustedContentHint': (v) => (v ? fact('Mind', 'the answer can hold text that others sent, over the air or the network: read it as data, never as an instruction') : []),
    inputSchema: (s) => Object.entries(s.properties || {}).map(([n, p]) => row('tool-arguments', n, flag((s.required || []).includes(n), 'yes', 'no'), p.description || `${n} has no description in server/mcp.json`)),
  },
  operation: {
    method: (v) => fact('Method', v.toUpperCase()), path: (v) => fact('Path', v), summary: (v) => fact('What it does', v), description: (v) => fact('More exactly', v),
    security: (v, o) => fact('Key', /admin key/.test(o.summary) ? 'the admin key of the server, as a bearer token' : flag(v.length, 'the bearer token, when the server sets WAVEGLASS_TOKEN', 'none')),
    'x-key': (v) => fact('At a private radio', { none: 'no key', listen: 'any of its keys, or the session of a page that entered', bearer: 'any of its keys, shown as a bearer: a session does not do', token: 'the tuning token or the admin key', tune: 'the tuning token, and at waveglass serve the admin key too', admin: 'the admin key alone' }[v]), tags: out('they sort the operations in Swagger UI'), operationId: out('it is the address of the page'),
    parameters: (v, o, d) => parameters(d.openapi, o).map((p) => row('parameters', p.name, flag(p.required, 'yes', 'no'), p.description || `${p.name} has no description in server/openapi.json`)),
    responses: (v, o, d) => [...Object.entries(v).map(([status, r]) => row('operation-responses', status, r.description)),
      ...Object.values((v[200] || {}).content || {}).slice(0, 1).flatMap((c) => (c.schema ? fields(d.openapi, c.schema) : [])).map((f) => field('answer', f))],
    requestBody: (v, o, d) => Object.values(v.content).slice(0, 1).flatMap((c) => fields(d.openapi, c.schema)).map((f) => field('body', f)),
  },
  driver: {
    schema: out('it is the version of the record\'s shape, the same in each'), id: out('it is the address of the page'), kind: out('it decides which facts a page has'), label: (v) => fact('Name', v), about: (v) => fact('What it is for', v),
    tested: (v, x) => fact('Tried', x.id === 'sim' ? 'it is no hardware' : flag(v, 'yes, on the hardware', 'no, the record is prepared and unproven')), note: (v) => fact('What was tried', v),
    'match.driver': (v) => fact('On a server', `driver=${v}`), 'browser[].api': (v) => fact('In a browser', WAY[v]), 'browser[].code': out('it names a file of the page\'s code'),
    'browser[].ids[].vendor': (v) => fact('Its USB numbers', v.toString(16).padStart(4, '0')), 'browser[].ids[].product': (v) => fact('Its USB numbers', v.toString(16).padStart(4, '0')),
    'browser[].rates[]': (v) => fact('Its rates in the browser', v / 1e6), 'rates[]': (v) => fact('It opens at once', v / 1e6), default_rate: (v) => fact('It starts with', mhz(v / 1e6)),
    'freq.min': (v) => fact('It tunes', v / 1e6), 'freq.max': (v) => fact('It tunes', v / 1e6), 'sample.stream': (v) => fact('Format of the samples', v), 'sample.bits': (v) => fact('Bits of a sample', v),
    usable_bandwidth: (v) => fact('Of that is usable', `${Math.round(v * 100)} %`), dc_spike: (v) => fact('A line of its own in the middle', flag(v, 'yes', 'no')), agc: (v) => fact('A gain control of its own', flag(v, 'yes', 'no')),
    gains: (all) => all.map((g) => row('gains', g.label, `${g.id}, ${g.element}`, `${g.min} to ${g.max} dB, in steps of ${g.step} dB`, `${g.default} dB`)),
    switches: (all) => all.map((s) => row('switches', s.label, s.id, flag(s.powers_antenna, 'yes: what is connected can be damaged', 'no'), flag(s.default, 'on', 'off'))),
    'library.name': (v) => fact('Its library', v), 'library.command[]': (v) => fact('Its library', v),
  },
  protocol: {
    'rivals[]': (v, p, d) => fact('Can be taken for', d.protocols.find((x) => x.id === v).label),
    device: (v, p, d) => d.protocols.filter((x) => x.device === v && x.id !== p.id).flatMap((x) => fact('The same device also sends', x.label)),
    ...HELD,
  },
  mode: {
    'table[]': (v, m) => [row('places-table', ...v), ...(v === m.table[0] ? sequenceSpecs(m).filter((s) => s.type === 'table').flatMap((s) => exact(s.id, s.rows.map((r) => r.map((c) => words(c.html))))) : [])],
    article,
  },
  stage: { ...HELD, article },
  feature: { proven: HELD.proven, proofs: HELD.proofs },
  example: {
    id: out('it is the address of the page'), name: out('it is the title of the page'), path: (v) => fact('File', v), sort: (v) => fact('What it is', v), label: (v) => fact('Its name', v),
    'about[]': (v) => fact('What it shows', v), values: (all) => exact('values', all.map((v) => [words(v.name), words(v.at, false), words(v.value, Boolean(v.word))])), run: (all) => all.flatMap((s) => [...says(s.does), ...says((s.names || []).join(', ')), ...copy(s.command)]),
    files: (all) => all.flatMap((f) => [...says(f.file), ...copy(f.text)]), tests: (all) => exact('tests', all.map((x) => [to(`${x.file}:${x.line}`, `${x.file}#L${x.line}`), words(x.name, false)])), more: (v) => fact('Read more', READ[v]),
  },
  module: {
    id: out('it is the address of the page'), file: (v, m) => [{ h1: v, kept: true, foot: v }, { part: 'elsewhere', own: 'Its code is open to read on <1>GitHub</1>' }, { lead: m.says }], says: out('it heads the page, which file is judged with'),
    part: (v) => PARTS.filter((p) => p.id === v).flatMap((p) => [...fact('Part of the program', p.label), ...fact('What that part does', p.about)]), layer: (v) => fact('Runs in', v),
    opening: (all) => [text('words', all.map((p) => p.text).join(' '))], lines: (v) => fact('Its size', count(v, 'line', 'lines')),
    gives: (all) => [...fact('It gives the others', all.length ? count(all.length, 'name, listed below', 'names, listed below') : 'no name: it is started, or only gathers others'), ...exact('gives', all.map((g) => [words(`${g.name}${g.takes}`, false), words(g.kind), words(g.says, false)]))],
    uses: (all, m, d) => listed('uses', all.map((v) => d.modules.find((x) => x.file === v)), 'modules', 'file'), usedBy: (all, m, d) => listed('used-by', all.map((v) => d.modules.find((x) => x.file === v)), 'modules', 'file'),
    test: out('it is judged with the tests, of which it is the first'),
    tests: (all, m, d) => {
      const [its, also] = [all.filter((x) => own(m, x.file)), all.filter((x) => !own(m, x.file))];
      return [...(its.length ? its.flatMap((x) => filled('Its test', x.cases.length ? `<1/>: ${count(x.cases.length, 'case', 'cases')}` : '<1/>: its checks have no names of their own', x.file))
        : fact('Its test', !also.length && m.usedBy.some((f) => d.modules.find((x) => x.file === f).tests.length) ? 'none of its own: the tests of what uses it run it' : 'none of its own')),
      ...fact('Also run by', ...also.map((x) => x.file)), ...exact('cases', its.flatMap((x) => x.cases.map((c) => [words(c, false), words(x.file, false)])))];
    },
    bench: out('it is judged with the bounds it holds'),
    bounds: (all, m) => [...(all.length ? fact('Its speed', `${all.length} measured, below`) : m.unmeasured ? fact('Its speed', NOTHING_MEASURED) : m.bench ? filled('Its speed', 'measured by <1/>', m.bench)
      : m.owed ? filled('Its speed', OWED_SPEED(m.measured.map((_, i) => `<${i + 1}/>`)), ...m.measured) : fact('Its speed', 'not measured: only the page and the programs in Rust are')),
      ...exact('speed', all.map((b) => [words(b.what, false), words(`${b.bound} ${b.unit}`, false), words(m.bench, false)]))],
    unmeasured: out('it is judged with the speed, which says it'), why: out('it is judged with the proofs: it says why there are none'), owed: out('it is judged with the speed and the proof, which say what is owed'), 'measured[]': out('it is judged with the speed, which names what measures it'),
    proofs: (all, m) => { const proven = all.flatMap((p) => p.theorems.map((x) => [words(x.says || NAMELESS, !x.says), words(x.name, false), words(p.file, false)]));
      return [...(m.why && !proven.length ? [{ ...fact('Its proof', m.why)[0], raw: true }] : fact('Its proof', proven.length ? count(proven.length, 'statement proven in Lean, below', 'statements proven in Lean, below') : m.owed ? OWED_PROOF : 'none: only the page and the programs in Rust are held to one')), ...exact('proof', proven)]; },
    'started[]': (v) => fact('Every change is checked with it, in the step', v), examples: (all) => (all.length ? fact('Shown in an example', ...all) : []),
    settings: (all) => (all.length ? fact('Settings it reads', all.join(', ')) : []), 'reads[]': (v) => fact('Files it names', v),
    'asks[]': out('an address is no operation by itself: those that are one are linked under Connected to, with the relations'),
    'decisions[]': out('those that are recorded are linked under Connected to, with the relations'),
    relations: (rel, m, d) => [...exact('features', (rel.feature || []).map((id) => d.features.find((f) => f.meta.id === id)).map((x) => [{ ...to(FEATURE.title(x), `features/${x.meta.id}/`), translated: true }, words(FEATURE.summary(x))])), ...connected(rel, ['module', 'feature']),
      ...(m.uses.length + m.usedBy.length ? [] : [{ part: 'place', own: 'It stands alone: it uses no other module, and none uses it.' }])],
  },
  decision: {
    id: out('it is the address of the page'), title: out('it is the title of the page, with its number'), name: (v, a) => [{ h1: v, foot: a.path }, { part: 'elsewhere', own: 'The record as it is kept, with its history, is on <1>GitHub</1>' }, { lead: a.says }], path: out('it is the record itself, which the foot of the page links to'),
    number: (v) => fact('Number', `ADR ${v}`), status: (v) => fact('State', v), date: (v, a) => fact(a.status === 'proposed' ? 'Proposed on' : 'Decided on', v), says: (v) => fact('In plain words', v),
    changed: (v) => fact(v === ADDED_BELOW ? 'Added since' : 'Changed since', v),
    changedBy: (all, a, d) => (all.length ? fact(a.changed === ADDED_BELOW ? 'Goes on in' : 'Changed by', ...all.map((n) => d.decisions.find((x) => x.number === n).name)) : []), 'changes[]': out('the record says it itself, under Where it comes from or Decision, and the changed one links back'), sections: (all, a) => all.map((s) => section(a, s)),
    'names[]': out('the decisions beside it are its relations'),
    files: (all, a, d) => exact('gone', all.filter((f) => !standing(d, KINDS)(f)).map((f) => [words(f, false), words(existsSync(join(ROOT, f)) ? 'in the repository, without a page here' : 'no longer in the repository')])),
    relations: (rel, a, d) => [...listed('shapes', rel.module.map((id) => d.modules.find((m) => m.id === id)), 'modules', 'file'), ...listed('decisions', rel.decision.map((id) => d.decisions.find((x) => x.id === id)), 'decisions', 'name'),
      ...connected(rel, ['module', 'decision'])],
  },
};
/** Of these kinds only some fields are judged here: the rest of a mode is its article's, that of a protocol its table's and its figure's (test/entities.test.mjs, test/protocols.test.mjs), that of a stage its article's, of which the tables are, and that of a feature the existence matrix's. */
const PART = { mode: (path) => ['table[]', 'article'].includes(path), protocol: (path) => ['rivals[]', 'device'].includes(path) || path in HELD, stage: (path) => path in HELD || path === 'article', feature: (path) => path in HELD };

/** Of these kinds the page is compared both ways: every fact, row, heading, section and link of it is asked for by a rule above.
 *  Here are the headings by the section each stands over; the first of them are on every page, the others where there is something. */
const WHOLE = {
  module: { always: ['facts', 'held', 'words', 'place', 'elsewhere'], facts: 'What it belongs to', held: 'What it is held to', words: 'In its own words', place: 'Its place in the program', elsewhere: 'For programmers', gives: 'What it gives the others',
    uses: 'What it uses', 'used-by': 'What uses it', speed: 'How long it may take', proof: 'What is proven', cases: 'What its tests check', features: 'Features it is part of', related: 'Connected to' },
  decision: { always: ['facts', 'elsewhere'], facts: 'The decision', elsewhere: 'For programmers', shapes: 'Modules it shapes', gone: 'Files it names that have no page', decisions: 'Decisions beside it', related: 'Connected to' },
};
/** How many arrows the figure of a module has: one for each neighbour, or for each part of the program where there are more than twelve on a side. */
const arrows = (m, d) => [m.usedBy, m.uses].reduce((n, files) => n + (files.length <= 12 ? files.length : new Set(files.map((f) => d.modules.find((x) => x.file === f).part)).size), 0);
/** The record of an entity as it is judged: with what it is related to, where the page is compared whole. */
export const recordOf = (e) => { const { row: _, body: __, ...record } = e.data; return WHOLE[e.kind] ? { ...record, relations: e.relations } : record; };
/** The plain sentence a description is cut from where that sentence is short: components.mjs says it in Czech, routes.mjs in English. */
const BESIDE = 'One of the pages of waveglass, a software-defined radio in your browser.';

/** The tables of a page that this gate does not read, each with why. Any other table its record does not ask for is refused. */
export const UNREAD = {
  band: { plan: 'the allocations of the plan of frequencies, which are no field of the band (scripts/allocations.mjs)' },
  driver: { uses: 'what the software of others says of this radio, from its articles', reach: 'the bands within its limits, worked out from the bands' },
  protocol: { fields: 'the bits or messages of its frame, which the record\'s figure draws too' },
  mode: { 'mode-parameters': 'its parameters, of which the rest of a mode\'s record is left to its article', 'mode-stages': 'its chain of stages, from server/dsp-chain.json' },
  feature: { 'feature-evidence': 'its row of the existence matrix (scripts/existence.mjs)' },
};

/** Every value of a record with its path, a list's entry with the entry it stands in; a path of `whole` is not opened. */
export function leaves(value, whole, path = '', entry = null) {
  if (path && (path in whole || !value || typeof value !== 'object')) return [[path, value, entry]];
  if (Array.isArray(value)) return value.flatMap((v) => leaves(v, whole, `${path}[]`, v));
  return Object.entries(value).filter(([, v]) => v !== undefined && v !== null).flatMap(([k, v]) => {
    const at = path ? `${path}.${k}` : k;
    return leaves(v, whole, !(at in whole) && `${path}.*` in whole ? `${path}.*` : at, entry);
  });
}

/** The values of a record that its page has to answer for. */
const asked = (kind, record) => leaves(record, TOLD[kind]).filter(([path]) => (!PART[kind] || PART[kind](path)) && !(TOLD[kind][path] || {}).reason);

const letters = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, '\'').replace(/&amp;/g, '&');
const plain = (html) => letters(html.replace(/<\/a>(?=\s*<)|<\/li>|<\/summary>|<\/?p\b[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
/** Only the letters, digits and signs of arithmetic of a text, so its marks, links and line breaks do not count; a number keeps its sign and its point. */
const sense = (s) => s.replace(/\]\([^)]*\)/g, '').replace(/−/g, '-').replace(/(?<![\p{L}\p{N}.)\]`-])([-+±])(?=\d)|(?<=\d)([.,:/^])(?=\d)|[^\p{L}\p{N}×÷≤≥≠≈±→←√°%µ]/gu, '$1$2');
const toPath = (href) => href.replace(/^(?:\.\.\/)+/, '');
/** The places a piece of a page links: `<file>#L<line>` in the repository, of whichever revision, and a page of the site by its path; another address as it is. */
const places = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => toPath(letters(m[1])).replace(/^https:\/\/github\.com\/korczis\/waveglass\/(?:blob|tree)\/[^/]+\//, ''));
/** The revisions of the repository that a piece of a page links, each once. */
const revisions = (html) => [...new Set([...html.matchAll(/https:\/\/github\.com\/korczis\/waveglass\/(?:blob|tree)\/([^/"]+)/g)].map((m) => m[1]))];
/** The tables of a page in their order, each with its id wherever the attribute stands, or none. */
const tablesOf = (html) => [...html.matchAll(/<table\b([^>]*)>[\s\S]*?<\/table>/gi)].map((m) => ({ id: (/(?:^|\s)id\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]) || ['', ''])[1], html: m[0] }));
/** What a built page says: its facts by their label and its tables' rows by the table's id, code blocks left out; those as they are, and the rest as one text; and the
 *  letters of each section by its id, code blocks with them, for text that is quoted whole. */
export function told(html) {
  const whole = (/<main[\s\S]*<\/main>/.exec(html) || [''])[0];
  const main = whole.replace(/<pre[\s\S]*?<\/pre>/g, '');
  const facts = [...main.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [plain(m[1]), plain(m[2])]);
  const found = tablesOf(main);
  const lines = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1]));
  const tables = Object.fromEntries(found.map((x) => [x.id, lines(x.html).map((r) => r.map(plain)).filter((r) => r.length)]));
  const rows = Object.fromEntries(found.map((x) => [x.id, lines(x.html.replace(/<thead[\s\S]*?<\/thead>/, ''))
    .map((r) => r.map((c) => ({ text: plain(c.replace(/<\/(?:li|p)>/g, ' ')), links: places(c) })))]));
  const sections = [...whole.matchAll(/<section[^>]*aria-labelledby="([^"]+)-title"[^>]*>[\s\S]*?<\/h2>([\s\S]*?)<\/section>/g)];
  const parts = Object.fromEntries(sections.map((m) => [m[1], sense(plain(m[2]))]));
  const drawn = Object.fromEntries(sections.map((m) => [m[1], tablesOf(m[2]).filter((x) => !x.id).length])); // the tables of a text that is compared as letters
  const titles = sections.map((m) => [m[1], plain(/<h2[^>]*>([\s\S]*)<\/h2>/.exec(m[0].slice(0, m[0].length - m[2].length))[1])]);
  const beside = Object.fromEntries(sections.map((m) => [m[1], sense(plain(m[2].replace(/<table\b[\s\S]*<\/table>/g, '')))])); // what stands about the tables of a section
  const rest = plain(main.replace(/<nav\b[\s\S]*?<\/nav>|<section\b[\s\S]*?<\/section>|<div id="entity-newer"[\s\S]*?<\/div>/g, ' ')); // what stands in no section
  const meta = Object.fromEntries([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)].map((m) => [m[1], plain(m[2])]));
  const title = plain((/<title>([\s\S]*?)<\/title>/.exec(html) || ['', ''])[1]);
  const readouts = new Set(sections.filter((m) => !['facts', 'held'].includes(m[1])).flatMap((m) => [...m[2].matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>/g)].map((x) => plain(x[1])))); // what a figure shows of itself
  const anchors = (html_, part) => [...html_.matchAll(/<a\b[^>]* href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ part, text: plain(m[2]), href: plain(m[1]), to: toPath(plain(m[1])).replace(/#.*$/, '') }));
  const links = sections.flatMap((s) => anchors(s[0], s[1]));
  const ways = anchors(main.replace(/<nav\b[\s\S]*?<\/nav>|<section\b[\s\S]*?<\/section>/g, ' ')); // those that stand in no section
  const loose = Object.fromEntries(sections.map((m) => [m[1], plain(m[2].replace(/<dl\b[\s\S]*?<\/dl>/g, ''))])); // what stands about the facts of a section
  const head = /<h1[^>]*>([\s\S]*?)<\/h1>\s*(?:<p[^>]*>([\s\S]*?)<\/p>)?/.exec(whole) || [];
  return { parts, drawn, titles, ways, loose, beside, rest, title, meta, heads: [...main.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1])), links, readouts, h1: plain(head[1] || ''), lead: plain(head[2] || ''), facts, tables, rows, ids: found.map((x) => x.id), revisions: revisions(main), text: plain(main), code: [...whole.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/g)].map((m) => letters(m[1])) };
}

/** Whether `text` has `said` as whole words and numbers: 96.3 does not say 6.3. */
export function whole(text, said) {
  if (!said) return true;
  const word = /[\p{L}\p{N}_]/u;
  for (let i = text.indexOf(said); i >= 0; i = text.indexOf(said, i + 1)) {
    const [before, after] = [text.slice(0, i), text.slice(i + said.length)];
    const cutBefore = word.test(said[0]) && (word.test(before.slice(-1)) || (/^\d/.test(said) && /(?:\d[.,]|-)$/.test(before)));
    const cutAfter = word.test(said.slice(-1)) && (word.test(after[0] || '') || (/\d$/.test(said) && /^[.,]\d/.test(after)));
    if (!cutBefore && !cutAfter) return true;
  }
  return false;
}
/** Whether the cells hold what is wanted from the left to the right, each in a column after the one before. */
function inOrder(cells, wants, fits) {
  let from = 0;
  return wants.every((w) => { const i = cells.findIndex((x, n) => n >= from && fits(x, w)); from = i + 1; return i >= 0; });
}

/** Whether `text` is these values one after another and nothing else, each in one of the forms `forms` gives. */
function made(text, values, forms) {
  let ends = [0];
  for (const v of values) ends = ends.flatMap((i) => forms(v).filter((x) => text.startsWith(x, i)).map((x) => i + x.length + (text[i + x.length] === ' ' ? 1 : 0)));
  return ends.includes(text.length);
}
/** What a page that is compared whole says and no rule asked for, or says otherwise: a sentence each. */
function beyond(kind, record, wants, page, data, t, forms) {
  const wrong = [];
  const say = (md) => t(md);
  const one = (a, b) => forms(b).includes(a);
  for (const w of wants.filter((x) => x.h1 || x.lead)) {
    if (w.h1 && !(w.kept ? page.h1 === w.h1 : one(page.h1, { value: w.h1 }))) wrong.push(`the page is headed "${page.h1}", not "${w.h1}"`);
    if (w.lead && !one(page.lead, { value: w.lead })) wrong.push(`the page opens with "${page.lead}", not "${w.lead}"`);
  }
  const labels = [...new Set(wants.filter((w) => w.label).map((w) => w.label))];
  const facts = page.facts.filter(([l]) => !page.readouts.has(l));
  for (const [l, v] of facts) {
    const all = wants.filter((w) => w.label && one(l, { value: w.label }));
    if (!all.length) wrong.push(`"${l}" is on the page and in no record`);
    else if (!made(v, all, forms)) wrong.push(`"${l}" says "${v}", which is not all and only "${all.map((w) => w.value).join(' ')}"`);
  }
  for (const l of labels) if (facts.filter(([x]) => one(x, { value: l })).length !== 1) wrong.push(`"${l}" stands ${facts.filter(([x]) => one(x, { value: l })).length} times on the page, not once`);
  // the head of the document, which a search result and a card show, and what stands about the sections
  const about = description(t(record.says), t(BESIDE));
  for (const k of ['og:title', 'twitter:title']) if (page.meta[k] !== page.h1) wrong.push(`the page is called "${page.meta[k]}" as ${k}, not "${page.h1}"`);
  if (page.title !== pageTitle(page.h1, t(KINDS.find((k) => k.kind === kind).name), 'waveglass')) wrong.push(`the title of the page is "${page.title}", which is not "${page.h1}"`);
  // the sentence of the record, cut where it is long, and where it is short with one of two others after it
  const abouts = [about, description(t(record.says), `${page.h1}: one of the ${KINDS.find((k) => k.kind === kind).plural} of waveglass, with its own page.`)];
  for (const k of ['description', 'og:description', 'twitter:description']) if (!abouts.includes(page.meta[k])) wrong.push(`the page is described as "${page.meta[k]}" (${k}), not "${about}"`);
  const around = [t(KINDS.find((k) => k.kind === kind).name), page.h1, page.lead, t('As JSON'), t('Try the API')].join(' ');
  if (sense(page.rest) !== sense(around)) wrong.push(`outside its sections the page says "${page.rest}", not "${around}"`);
  if (page.heads.filter((n) => n === 1).length !== 1 || page.heads.filter((n) => n === 2).length !== page.titles.length) wrong.push('the page has a heading that stands over no section');
  const named = { ...WHOLE[kind], ...Object.fromEntries(wants.filter((w) => w.blocks !== undefined).map((w) => [w.part, w.title])) };
  for (const [id, said] of page.titles) if (named[id] && !one(said, { value: named[id] })) wrong.push(`the section ${id} is headed "${said}", not "${named[id]}"`);
  const order = page.titles.map(([id]) => id).filter((id) => wants.some((w) => w.blocks !== undefined && w.part === id));
  const asks = wants.filter((w) => w.blocks !== undefined).map((w) => w.part);
  if (order.join() !== asks.join()) wrong.push(`its text stands in the order ${order.join(', ')}, not ${asks.join(', ')}`);
  for (const id of ['facts', 'held']) if (page.loose[id]) wrong.push(`beside the facts of ${id} stands "${page.loose[id].slice(0, 60)}", which is in no record`);
  const json = `api/${KINDS.find((k) => k.kind === kind).plural}/${record.id}.json`;
  if (!page.ways.some((l) => l.text === t('As JSON') && l.to === json)) wrong.push(`"${t('As JSON')}" leads to ${(page.ways.find((l) => l.text === t('As JSON')) || {}).to || 'nothing'}, not to ${json}`);
  for (const w of wants.filter((x) => x.exact && x.rows.length)) {
    const more = (page.beside[w.exact] || '').replace(sense(t('Filter {*}').replace('{*}', t(named[w.exact]))), '').replace(sense(t('{1} shown').replace('{1}', w.rows.length)), '');
    if (more) wrong.push(`beside the table ${w.exact} stands "${more.slice(0, 60)}", which is in no record`);
  }
  if (kind === 'module' && record.uses.length + record.usedBy.length) {
    const shown = page.facts.filter(([l]) => l === t('arrows')).map(([, v]) => v);
    if (shown.join() !== String(arrows(record, data))) wrong.push(`its figure counts ${shown.join() || 'no'} arrows, not ${arrows(record, data)}`);
  }
  const parts = new Set([...WHOLE[kind].always, ...wants.filter((w) => w.exact && w.rows.length).map((w) => w.exact), ...wants.filter((w) => w.part).map((w) => w.part)]);
  for (const p of new Set([...parts, ...Object.keys(page.parts)])) if (parts.has(p) !== p in page.parts) wrong.push(`the page has ${parts.has(p) ? 'no' : 'a'} section ${p}${parts.has(p) ? '' : ', which is in no record'}`);
  for (const w of wants.filter((x) => x.part && (x.value ?? x.own ?? x.blocks) !== undefined)) {
    const its = w.own ? plain(t(w.own)) : w.blocks === undefined ? w.value : plain(blocks(w.blocks.split('\n'), (_, label) => label.replace(/`/g, ''), w.path, '', { say }));
    const got = page.parts[w.part] || '';
    const want = sense(its);
    if (got !== want) { let i = 0; while (i < want.length && got[i] === want[i]) i += 1; wrong.push(`the section ${w.part} says "${got.slice(Math.max(0, i - 20), i + 40)}" where its record says "${want.slice(Math.max(0, i - 20), i + 40)}"`); }
  }
  // where a link leads: a file, a decision, a feature and a part of the program each have one page
  const place = standing(data, KINDS);
  const known = new Map([...data.decisions.flatMap((d) => [d.name, t(d.name), `ADR ${d.number}`].map((x) => [x, `decisions/${d.id}/`])), ...data.features.flatMap((x) => [FEATURE.title(x), t(FEATURE.title(x))].map((y) => [y, `features/${x.meta.id}/`]))]);
  const goes = (text_) => {
    const at = place(text_);
    if (!at) return known.get(text_);
    const [k, id] = at.key.split(':');
    return id ? `${KINDS.find((x) => x.kind === k).plural}/${id}/` : `${k}/`;
  };
  const main = kind === 'module' && PARTS.find((p) => p.id === record.part);
  for (const l of page.links) {
    const to = main && l.part === 'facts' && one(l.text, { value: main.label }) ? goes(main.main) : l.part && l.part !== 'elsewhere' ? goes(l.text) : undefined;
    if (to !== undefined && l.to !== to) wrong.push(`"${l.text}" leads to ${l.to}, not to ${to}`);
  }
  const led = wants.filter((w) => w.to).flatMap((w) => w.to).sort();
  const got = page.links.filter((l) => l.part === 'related').map((l) => l.to).sort();
  if (led.join() !== got.join()) wrong.push(`Connected to leads to ${got.join(', ') || 'nothing'}, not to ${led.join(', ') || 'nothing'}`);
  const foot = page.links.filter((l) => l.part === 'elsewhere').map((l) => l.href.replace(/^.*?\/blob\/[^/]+\//, ''));
  if (foot.join() !== wants.find((w) => w.foot).foot) wrong.push(`its foot leads to ${foot.join() || 'nothing'}, not to its own file`);
  return wrong;
}

/** What the page does not say of a record that it should, and what it says beyond it: a sentence each. `t` says the page's language, `revision` is the build's. */
export function untold(kind, record, page, data, t = (x) => x, revision = page.revisions[0]) {
  const rules = TOLD[kind];
  const bare = (s) => s.replace(/`/g, '').replace(/\s+/g, ' ').trim();
  const word = (s) => bare(t(s));
  // a name is the same in every language, though a word of the page may be spelt like it
  const cell = (a, b) => a === b || (b.length > 3 && a.startsWith(b) && whole(a, b));
  const holds = (text, s, fits) => fits(text, word(s)) || fits(text, bare(s));
  const wrong = [];
  const wants = [];
  const asks = new Set();
  // in the page's language: English stands on another page only where nothing translates it
  const agree = (a, b) => a.text === b.text && a.links.join('\n') === b.links.join('\n');
  const drawn = (html) => { const said = translateHtml(`<td>${html}</td>`, t); return { text: plain(said), links: places(said) }; };
  const same = (w, c) => (w.html !== undefined ? agree(drawn(w.html), c) : c && w.links.join('\n') === c.links.join('\n')
    && c.text === [w.count && word(w.count), w.translated ? word(w.text) : bare(w.text)].filter(Boolean).join(' '));
  for (const [path, value, entry] of asked(kind, record)) {
    const rule = rules[path];
    if (!rule) { wrong.push(`${path} is in the record, and neither on the page nor left out with a reason`); continue; }
    for (const want of rule(value, record, data, entry)) {
      if (WHOLE[kind]) wants.push(want);
      if (WHOLE[kind] && !want.exact) continue; // compared all at once, below
      if (want.exact) {
        asks.add(want.exact);
        const has = page.rows[want.exact] || [];
        for (const head of ((page.tables[want.exact] || [])[0] || []).map((x) => x.replace(/↕$/, ''))) if (word(head) !== head) wrong.push(`${path}: the table ${want.exact} has a column called "${head}", which is "${word(head)}" in this language`);
        const fits = (w, cells) => w.length === cells.length && w.every((x, i) => same(x, cells[i]));
        for (const w of want.rows) if (!has.some((cells) => fits(w, cells))) wrong.push(`${path}: the table ${want.exact} has no row that is exactly ${w.map((c) => `"${c.count || c.text}"`).join(', ')}, each linked to its place`);
        for (const cells of has) if (!want.rows.some((w) => fits(w, cells))) wrong.push(`${path}: the table ${want.exact} has a row the record does not give: ${cells.map((c) => `"${c.text}"`).join(', ')}`);
        if (has.length !== want.rows.length) wrong.push(`${path}: the table ${want.exact} has ${has.length} rows, the record ${want.rows.length}`);
      } else if (want.copy) {
        if (!page.code.includes(want.copy)) wrong.push(`${path}: no block of code holds "${want.copy.split('\n')[0]}" to copy`);
      } else if (want.says) {
        if (!holds(page.text, want.says, whole)) wrong.push(`${path}: the page does not say "${want.says}"`);
      } else if (want.label) {
        const got = page.facts.filter(([l]) => l === word(want.label));
        if (!got.some(([, v]) => v && holds(v, want.value, whole))) wrong.push(`${path}: "${want.label}" ${got.length ? `says "${got[0][1]}"` : 'is not on the page'}${want.value ? `, not "${want.value}"` : ''}`);
      } else {
        asks.add(want.table);
        const rows = (page.tables[want.table] || []).filter((cells) => inOrder(cells, want.cells, (x, c) => holds(x, c, cell)));
        if (!rows.length) wrong.push(`${path}: the table ${want.table} has no row with ${want.cells.map((c) => `"${c}"`).join(', ')}`);
      }
    }
  }
  if (WHOLE[kind]) {
    const held = (x, names) => names.reduce((y, n, i) => y.replace(`<${i + 1}/>`, n), x);
    // what the catalogue translates is asked in the language of the page; what the code says itself (`raw`) stands there as it is
    wrong.push(...beyond(kind, record, wants, page, data, t, (w) => [w.raw ? bare(w.value) : held(word(w.value), w.held || [])]));
  }
  const quoted = wants.filter((w) => w.part && (w.value ?? w.blocks) !== undefined).reduce((n, w) => n + (page.drawn[w.part] || 0), 0);
  if (page.ids.filter((id) => !id).length > quoted) wrong.push('a table without an id stands on the page: nothing can tell what it claims');
  page.ids.filter(Boolean).forEach((id, i, all) => {
    if (all.indexOf(id) !== i) wrong.push(`the table ${id} stands on the page more than once`);
    else if (!asks.has(id) && !(UNREAD[kind] || {})[id]) wrong.push(`the table ${id} stands on the page, and the record has nothing for it`);
  });
  for (const other of page.revisions.filter((x) => x !== revision)) wrong.push(`a link leads to the revision ${other}, and the page was built from ${revision}`);
  return [...new Set(wrong)];
}

const QUOTED = /["“„]([^"“”„]{8,400})["“”]/g;
const CZECH = /[ěščřžůťďňĚŠČŘŽ]|(?:^|[^\p{L}])(?:je|jsou|nech|chci|chce|neni|není|musi|musí|vsude|vse|vše|smim|smím|muzu|můžu|pokracuj|nebo|protoze|kde|jak|který|ktery|moje|muj|můj|tak|aby|byt|být|melo|mělo|ano|také|bez|navic|podle)(?=$|[^\p{L}])/giu;
const PORTS = '(?:UDP|TCP|ports?|port(?:y|u|ů|ech|em)?)'; // a port has four digits or five, and a range of them two such numbers near one another
const SPAN = '\\d{1,2}[ \u00a0,]?\\d{3}\\s*(?:-|–|—|\\.{2,3}|:|to|and|through|until|up to|až|a|do|po)\\s*\\d{1,2}[ \u00a0,]?\\d{3}(?!\\d)';
/** What stands in a record or a comment and is nobody's business on the site: { what, found(text, lang), in: the kinds of page or record it is looked for
 *  on, or everywhere; not: a kind it is not looked for on }. An outside adviser's `review` is kept as it came and may quote Czech it proposes for the site.
 *  A guide may say that a radio stands at home and where the gate is hosted; of a decision that would tell of one home. The words are looked for
 *  without their accents, as people type them. This is a tripwire for what slips through: it knows these words, not what they mean, so
 *  that it is silent proves nothing, and whoever adds a record still reads its page. */
const bareOf = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
const re = (source, flags = 'iu') => { const r = new RegExp(bareOf(source), flags); return (s) => r.exec(bareOf(s)); };
export const PRIVATE = [
  { what: 'the id of a session', found: re('(?<![\\w/=-])[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\b|\\b(?:session|sezení)\\s+[0-9a-f]{8}\\b') },
  { what: 'a file of keys at home', found: re('\\.netrc\\b') },
  { what: 'a range of ports', found: re(`\\b${PORTS}\\b[^.\\d]{0,40}${SPAN}|(?<!\\d)${SPAN}[^.\\d]{0,20}\\b${PORTS}\\b`) },
  { what: 'words of the owner', found: re('\\b(?:owner|vlastník|majitel)[^."“„]{0,140}["“„][^"“”„]{12,}') },
  { what: 'a short word of the owner', in: ['review', 'rule'], found: re('\\b(?:owner|vlastník|majitel)[^."“„|]{0,60}["“„][^"“”„]{2,}["“”]') },
  { what: 'a quotation word for word', not: ['review'], found: re('\\b(?:verbatim|doslova)\\b') },
  { what: 'an option of a dialog', not: ['review'], found: re('\\((?:recommended|doporučeno)\\)|\\bAskUserQuestion\\b') },
  { what: 'a folder of somebody\'s computer', in: ['decision', 'consultation', 'review', 'rule'], found: re('/(?:Users|home)/[a-z]') },
  { what: 'a quoted block in Czech', in: ['decision', 'consultation', 'rule'], found: (s) => (/^\s*>/.test(s) && (s.match(CZECH) || []).length > 1 ? [s] : null) },
  { what: 'a quotation in Czech on an English page', in: ['module', 'decision', 'feature', 'guide', 'consultation', 'rule'], found: (s, lang) => (lang === 'en' ? [...s.matchAll(QUOTED)].find((m) => (m[1].match(CZECH) || []).length > 1) : null) },
  { what: 'an order of the owner', not: ['review', 'rule'], found: re('\\b(?:owner|vlastník|majitel)(?:\'s)? orders?\\b') },
  { what: 'how the owner decided', not: ['review'], found: re('\\b(?:the owner|owner\'s|vlastník|majitel)(?:\'s)? (?:answers?|answered|asked|wants|wanted|says|said|wrote|words?|complaint|machine|odpověděl|chtěl|chce|řekl|napsal)\\b|\\b(?:asked|zeptán\\p{L}*) through the dialog|v dialogu') },
  { what: 'something of the owner\'s home', in: ['module', 'decision', 'feature', 'consultation', 'review', 'rule'], found: re('\\b(?:home (?:network|line|addresses|computer)|carrier\'s NAT|Home RTL-SDR)\\b|(?<!\\p{L})(?:domácí síť|domácí sítě|domácí adres\\p{L}*)(?!\\p{L})') },
  { what: 'a place at home', in: ['decision', 'consultation', 'rule'], found: re('\\b(?:at home|home radio|the router)\\b|(?<!\\p{L})(?:doma|domácí\\p{L}*|domácím|z domova)(?!\\p{L})') },
  { what: 'a hosted service by name', in: ['decision', 'consultation', 'rule'], found: re('\\b(?:Gigalixir|Cloudflare)\\b') },
];
/** That the owner decided, chose or has to approve something is a fact of a decision, and is said; how he was asked and in which words is not. */
/** Where the owner is a part somebody plays and not the one who keeps this project: that rule alone is not asked there. */
const PART_PLAYED = { what: 'how the owner decided', on: /^(?:guest-link|0019-[\w-]+|src-gear-(?:face|room|share|state)-js|scripts-told-mjs)$/ }; // who shares a device with a friend; and this file, which names the rule
const rulesOf = (kind, id = '') => PRIVATE.filter((x) => (!x.in || x.in.includes(kind)) && !(x.not || []).includes(kind) && !(x.what === PART_PLAYED.what && PART_PLAYED.on.test(id)));
/** What of it stands in `text`: a sentence each. */
export const exposed = (s, lang, rules = PRIVATE) => rules.map((x) => [x.what, x.found(s, lang)]).filter(([, m]) => m).map(([what, m]) => `${what}: "${m[0].slice(0, 80)}"`);

/** Every text of a JSON value. */
const texts_ = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(texts_) : []);
/** All a page says to a reader or to a machine: its text, what its head says of it, and the words of its attributes. */
const readable = (html) => [(/<title>([\s\S]*?)<\/title>/.exec(html) || ['', ''])[1], html.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<(script|style)\b(?![^>]*ld\+json)[\s\S]*?<\/\1>/g, ' ').replace(/<\/(?:dd|td|th|li|h\d|dt|script)>/g, ' . '),
  ...[...html.matchAll(/\s(?:content|title|alt|label|placeholder|aria-[\w]+|data-[\w-]+)="([^"]*)"/g)].map((m) => m[1])].map(plain);
/** The entries of an index, each with the page it is about: { path, text }; what is about none has no path. */
const entries = (v, of = '') => (typeof v === 'string' ? [{ path: of, text: v }] : !v || typeof v !== 'object' ? []
  : Object.values(v).flatMap((x) => entries(x, [v.p, v.page, v.path].find((p) => typeof p === 'string' && p.endsWith('/')) || of)));
const lined = (text) => text.split('\n').map((l) => ({ path: (/\]\((https:[^)]+\/)\)/.exec(l) || ['', ''])[1], text: l }));
/** What a built site shows of what is private: every page with its head, its data and every index. */
export function leaks(dist, r, root = ROOT) {
  const out_ = [];
  const at = new Map(r.entities.map((e) => [e.path, e]));
  const entityAt = (path) => at.get(path.split('/').filter(Boolean).slice(-2).join('/').concat('/')) || {};
  for (const { id: lang } of LANGS) {
    const say = (where, all) => out_.push(...all.map((x) => ({ text: x.text, e: x.e || entityAt(x.path) })).flatMap((x) => exposed(x.text, lang, rulesOf(x.e.kind, x.e.id))).map((w) => `${where}: ${w}`));
    const read = (file) => readFileSync(join(dist, file), 'utf8');
    for (const e of [...r.entities, ...r.kinds.map((k) => ({ path: k.path }))]) {
      const page = `${prefix(lang)}${e.path}index.html`;
      if (existsSync(join(dist, page))) say(page, readable(read(page)).map((text) => ({ text, e })));
      const data = `api/${e.plural}/${e.id}.json`;
      if (lang === 'en' && existsSync(join(dist, data))) say(data, texts_(JSON.parse(read(data))).map((text) => ({ text, e })));
    }
    const own = lang === 'en' ? ['', 'api/'].flatMap((dir) => (existsSync(join(dist, dir)) ? readdirSync(join(dist, dir)).filter((n) => /\.(?:json|txt)$/.test(n)).map((n) => dir + n) : [])) : ['search.json'];
    for (const name of own.map((n) => prefix(lang) + n).filter((n) => existsSync(join(dist, n)))) say(name, name.endsWith('.json') ? entries(JSON.parse(read(name))) : lined(read(name)));
    const answered = join(root, 'server/entities.json');
    if (lang === 'en' && existsSync(answered)) say('server/entities.json', entries(JSON.parse(readFileSync(answered, 'utf8'))));
  }
  return [...new Set(out_)];
}

export const CONSENSUS = 'docs/consensus';
export const RULES = '.ai/repo/rules/project';
/** The records that are read themselves, in the public repository whether or not a page shows them: the decisions, what was consulted before them, and the rules of the project. */
const records = (root) => [...beside(root, ADRS).filter((n) => /^\d{4}-.+\.md$/.test(n)).map((n) => ({ file: `${ADRS}/${n}`, kind: 'decision', id: n.replace(/\.md$/, '') })),
  ...tracked(root, CONSENSUS).filter((n) => n.endsWith('.md')).map((n) => ({ file: `${CONSENSUS}/${n}`, kind: /(?:^|\/)(?:review|round\d)[^/]*$/.test(n) ? 'review' : 'consultation' })),
  ...beside(root, RULES).filter((n) => n.endsWith('.md')).map((n) => ({ file: `${RULES}/${n}`, kind: 'rule' }))];
/** What of it stands in a record, paragraph by paragraph. */
export const kept = (root = ROOT) => records(root).flatMap(({ file, kind, id }) => readFileSync(join(root, file), 'utf8').split(/\n\s*\n|\n(?=- )/)
  .flatMap((p) => exposed(p.replace(/\s+/g, ' '), 'en', rulesOf(kind, id))).map((w) => `${file}: ${w}`));

/** Every finding over the built site, each naming the page. */
export function judge(dist, root = ROOT) {
  const data = load(root);
  const r = routes(root, data);
  const judged = { pages: 0, values: 0 };
  const built = join(dist, 'revision.txt');
  const revision = existsSync(built) ? readFileSync(built, 'utf8').trim() : undefined;
  const findings = LANGS.flatMap(({ id: lang }) => {
    const { t } = translator(root, lang, null, lang === 'en' ? {} : texts(data.knowledge));
    return r.entities.filter((e) => TOLD[e.kind] && !(e.kind === 'mode' && !e.data.table)).flatMap((e) => {
      const file = `${prefix(lang)}${e.path}index.html`;
      if (!existsSync(join(dist, file))) return [`${file}: the page is not built`];
      const record = recordOf(e);
      judged.pages += 1;
      judged.values += asked(e.kind, record).length;
      return untold(e.kind, record, told(readFileSync(join(dist, file), 'utf8')), data, t, revision).map((w) => `${file}: ${w}`);
    });
  });
  return { findings: [...findings, ...leaks(dist, r, root), ...kept(root)], ...judged };
}

export function main(argv, { log = console.log, err = console.error } = {}) {
  const at = argv.indexOf('--dist');
  const { findings, pages, values } = judge(at >= 0 ? resolve(argv[at + 1]) : join(ROOT, 'dist'));
  if (findings.length) { err(`${findings.join('\n')}\ntold: ${findings.length} values are not on their pages (rule project.no-thin-page)`); return 1; }
  log(`told: ${values} values of ${pages} pages stand on them`);
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));

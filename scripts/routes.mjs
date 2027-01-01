// Every entity waveglass's data holds, one route each (rule project.every-entity-has-a-page, fleet
// rule fleet.every-entity-has-a-page). This module is the one place that lists pages: it reads the
// data and yields, for each entity, its kind, id, path, title, summary, breadcrumbs, previous and
// next, catalogue row, search entry, relations and the radio state that opens it. A new kind of
// thing is one new entry of KINDS; nothing else names a page.
//
// The kinds, and where each comes from:
//   guides       docs/guides/*.md              the explainers, each for its readers, with a figure
//                                              (scripts/guides.mjs); every entity a guide links
//                                              says so ("Explained in"), the inverse derived here
//   papers       docs/papers/*.md              a paper for a family of modes or devices, a section for each
//                                              (scripts/families.mjs); each member names it back
//   stations     sim/stations.json             the invented stations the simulators put on the air
//   bands        bands/*.rhai                  the bands and their views (server/bands.json)
//   protocols    protocols/*.rhai              the devices a burst can be read as (server/protocols.json)
//   modulations, signals, laws, sources   server/knowledge.json   the knowledge base, made from
//                                              knowledge/**/*.rhai by native/knowledge
//   modes        profiles/**/manifest.rhai       what can be received (server/profiles.json)
//   stages       server/algoglyph-plates.json  the DSP stages (server/dsp-chain.json) and their plates
//   features     .ai/repo/features/*.md        the stable capabilities of the existence matrix
//   examples     examples, docs/examples        what to copy and run (scripts/examples.mjs); every entity an
//                                              example touches says so, the inverse derived here
//   tools        server/mcp.json tools         the MCP tools, stdio and WebMCP
//   operations   server/openapi.json paths     the HTTP API's operations
//   drivers      drivers/*.json                the radios and devices waveglass can drive
//   modules      native/, src/, scripts/       each file of the program: what it does, what it uses and what
//                                              holds it (scripts/modules.mjs)
//   decisions    .ai/repo/adrs/*.md            why it is built so, each with its text
// A stage, a protocol and a feature also say which modules hold them, from proofs/registry.json (scripts/held.mjs).
// Left out, each with its reason: algoglyph's plates are algoglyph's entities with their own pages
// on its site (a stage links to its plate); the API's schemas are the shapes of the operations'
// bodies (shown on the operation's page); the tests, rules and figures are evidence about the
// product, linked from the feature pages and the landing, not things the radio holds.
//
// The one link function is `link()` (and `href()` under it): every mention of an entity on the
// landing, the catalogues, the entity pages and the README goes through it.
//
//   node scripts/routes.mjs [--root <dir>]          write server/entities.json (the MCP server, the
//                                                   live API and WebMCP answer from it)
//   node scripts/routes.mjs [--root <dir>] --check  exit 1 when the committed file is stale
import { modes } from './rust.mjs';
import { esc } from './escape.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { KNOWLEDGE, loadKnowledge, meets } from './knowledge.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { features as registry, matrix } from './existence.mjs';
import { loadExamples, touches } from './examples.mjs';
import { heldBy, loadHeld, ofFeature, ofProtocol, ofStage } from './held.mjs';
import { loadGuides, loadWritten } from './guides.mjs';
import { PAPER_KIND, backlink, loadPapers } from './families.mjs';
import { beside, listed } from './listed.mjs';
import { PARTS, decisions, modules, places } from './modules.mjs';
import { prefix } from './i18n.mjs';
import '../src/bands.js';
import '../src/band-list.js';

export { esc };

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ENTITIES = 'server/entities.json';

export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mhzSlug = (mhz) => `${String(mhz).replace('.', '-')}-mhz`;
const firstSentence = (s) => String(s).split(/(?<=\.)\s/)[0];
const khz = (hz) => `${hz / 1000} kHz`;
// A kind's name inside a sentence: 'Stations' as 'stations', 'MCP tools' and 'DSP stages' as they are.
const inSentence = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const read = (root, p) => readFileSync(join(root, p), 'utf8');

/**
 * A page's meta description, 50 to 170 characters: its summary, followed by what it is when the
 * summary is short, and cut between words when it is long. Markdown code marks are dropped.
 */
export function description(summary, about) {
  const plain = String(summary).replace(/`/g, '').replace(/\s+/g, ' ').trim();
  const full = plain.length >= 50 ? plain : `${/[?!]$/.test(plain) ? plain : plain.replace(/[.:]?$/, '.')} ${about}`;
  if (full.length <= 170) return full;
  const cut = full.slice(0, 169);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,.;:]+$/, '')}…`;
}

// A station's kind in the receiver's terms: the mode that demodulates it (a carrier has none).
export const STATION_MODE = { fm: 'wfm', nfm: 'nfm', am: 'am' }; // a station of symbols names its own
const STATION_KIND = { fm: 'wideband FM broadcast', nfm: 'narrowband FM', am: 'AM', cw: 'unmodulated carrier', ook: 'on-off keyed', 'mode-s': 'Mode S' };

/** The data every kind reads, from the tree. */
export function load(root = ROOT) {
  const mcp = JSON.parse(read(root, 'server/mcp.json'));
  const openapi = JSON.parse(read(root, 'server/openapi.json'));
  const all = registry(root);
  const m = matrix(root);
  const held = loadHeld(root);
  /** An entity with what tests and proves its modules and its article's labs, where there are any. */
  const proven = (of) => (x) => heldBy(root, held, x, of(held, x));
  return {
    guides: loadGuides(root),
    papers: loadPapers(root),
    examples: loadExamples(root),
    knowledge: loadKnowledge(root),
    bandId: (b) => slug(b.label),
    query: appQuery,
    plan: JSON.parse(read(root, 'server/allocations/cz.json')), // whose uses a signal belongs to
    stations: JSON.parse(read(root, 'sim/stations.json')).stations,
    bands: JSON.parse(read(root, 'server/bands.json')).bands,
    protocols: withArticles(root, 'protocol', JSON.parse(read(root, 'server/protocols.json')).protocols).map(proven(ofProtocol)),
    meanings: JSON.parse(read(root, 'server/kinds.json')).kinds, // what a field of a protocol means
    modes: withArticles(root, 'mode', modes(root)),
    stages: withArticles(root, 'stage', JSON.parse(read(root, 'server/algoglyph-plates.json')).stages).map(proven(ofStage)),
    features: all.filter((f) => f.meta.status === 'stable')
      .map((f) => ({ ...f, body: read(root, f.path), row: m.rows.find((r) => r.id === f.meta.id) })).map(proven(ofFeature)),
    tools: mcp.tools,
    drivers: beside(root, 'drivers').filter((n) => n.endsWith('.json')).sort().map((n) => ({ id: n.slice(0, -5), ...JSON.parse(read(root, `drivers/${n}`)) })),
    openapi,
    answers: JSON.parse(read(root, 'server/answers.json')), // what the program answered (scripts/answers.mjs)
    operations: Object.entries(openapi.paths).flatMap(([path, ops]) => Object.entries(ops)
      .map(([method, op]) => ({ method, path, ...op }))),
    jobs: listed(root, 'examples/jobs').map((n) => `examples/jobs/${n}`),
    modules: modules(root),
    decisions: decisions(root),
  };
}

/** The entities of a kind, each with the article written of it. */
function withArticles(root, kind, items) {
  const written = loadWritten(root, kind);
  return items.map((s) => ({ ...s, ...(written.has(s.id) && { article: written.get(s.id) }) }));
}
/** The entities a text links, by kind, in the order it first links each. */
const byKind = (mentions) => mentions.reduce((acc, key) => {
  const [kind, id] = key.split(':');
  (acc[kind] = acc[kind] || []).push(id);
  return acc;
}, {});
// a profile runs the stages of its receiver; one that only looks has none, and runs those of the spectrum
const runs = (s, m) => !s.modes || s.modes.includes(m.path);
export const modeOf = (b, d) => d.modes.find((m) => m.name === b.mode) || { id: b.mode, short: b.mode };
/** What an entity's article links, by kind. The guides that explain it say so themselves (routes()). */
const linked = (x) => {
  const { guide, ...links } = byKind(x.article ? x.article.mentions : []);
  return links;
};
export const stationMode = (s) => STATION_MODE[s.kind] || (s.symbol_rate ? s.kind : null);
/** The bands whose parts or channels hold a protocol's frequency. */
const bandsOf = (p, d) => d.bands.filter((b) => {
  const at = [...b.parts.flatMap((x) => [x.from, x.to]), ...b.plan.map((c) => c.mhz)];
  return at.length && p.radio.mhz >= Math.min(...at) && p.radio.mhz <= Math.max(...at);
});
/** Whether a station is a band's: within its limits, or in the view the radio opens it with. */
export const inBand = (b, s) => {
  const { from, to } = globalThis.WaveglassBandList.edges(b);
  return (s.mhz * 1e6 >= from && s.mhz * 1e6 <= to) || Math.abs(b.mhz - s.mhz) * 1e6 < b.rate / 2;
};
// How each kind of station is modulated, as the knowledge base calls it; one of symbols carries its own name.
const STATION_MODULATION = { fm: 'fm', nfm: 'fm', am: 'am-dsb', cw: 'cw', ook: 'ook', 'mode-s': 'ppm' };
/** The modulation of the knowledge base a receiver of symbols is for: its own name, turned round (dqpsk-pi4), or its family's. */
export const modulationOf = (id, d) => [id, id.split('-').reverse().join('-'), id.split('-')[0]].find((x) => d.knowledge.records.some((r) => r.kind === 'modulation' && r.id === x));
/** Whether a feature's title or summary names a radio or a device. */
export const speaksOf = (f, x) => `${f.meta.title} ${f.meta.summary}`.toLowerCase().includes(x.label.split(' ')[0].toLowerCase());
/** Whether a radio tunes the middle of a band. */
export const reaches = (x, b) => b.mhz * 1e6 >= x.freq.min && b.mhz * 1e6 <= x.freq.max;
const some = (id) => (id ? [id] : []);
// The centre the radio opens a station with: half a megahertz below it, clear of the DC spike the
// radio moves a channel away from (src/app.js RECENTRE).
const centreFor = (s) => (s.mhz - 0.5).toFixed(3);

/** The radio state a link opens: the app's own query (src/app.js readUrl). */
export const appQuery = (q) => `app/?${Object.entries(q).map(([k, v]) => `${k}=${v}`).join('&')}`;

// One entry per kind: where it comes from, how its entities are named (`names`: a title is a name,
// the same in every language), and what each relates to.
export const KINDS = [
  {
    kind: 'guide', plural: 'guides', name: 'Guides', source: 'docs/guides',
    about: 'How waveglass works, explained for each kind of reader, each with a figure you drive: the principle, the topology, the architecture, the hardware, the bands and a radio\'s job.',
    items: (d) => d.guides,
    id: (g) => g.meta.id,
    title: (g) => g.meta.title,
    summary: (g) => g.meta.summary,
    row: (g) => ({ audience: g.meta.audience.join(', '), sections: g.sections.length, cites: g.mentions.length }),
    // exactly the entities its text links, by kind, in the order it first links each
    relations: (g) => byKind(g.mentions),
    // the radio state of the entity it names to open (`opens: <kind>:<id>`), if any
    app: (g, d) => {
      if (!g.meta.opens) return null;
      const [kind, id] = g.meta.opens.split(':');
      const k = KINDS.find((x) => x.kind === kind);
      const item = k && k.items(d).find((x) => k.id(x) === id);
      if (!item) throw new Error(`${g.path}: opens ${g.meta.opens}, which is no entity`);
      return k.app(item, d);
    },
  },
  { ...PAPER_KIND, relations: (p) => linked(p) },
  {
    kind: 'station', plural: 'stations', name: 'Stations', names: true, source: 'sim/stations.json',
    about: 'The invented stations the simulated radio and the public demo put on the air: none is a recording of a real place.',
    items: (d) => [...d.stations].sort((a, b) => a.mhz - b.mhz),
    id: (s) => mhzSlug(s.mhz),
    title: (s) => `${s.name}, ${s.mhz} MHz`,
    summary: (s) => `A simulated ${STATION_KIND[s.kind] || s.kind.toUpperCase()} ${s.protocol ? 'device' : 'station'} at ${s.mhz} MHz, ${s.dbfs} dBFS`
      + `${s.tone_hz ? `, carrying a ${s.tone_hz} Hz tone` : ''}${s.pilot ? ', stereo pilot' : ''}`
      + `${s.symbol_rate ? `, ${s.symbol_rate} symbols a second` : ''}`
      + `${s.rds ? `, RDS "${s.rds.ps.trim()}"` : ''}.`,
    row: (s) => ({ frequency_mhz: s.mhz, kind: s.kind, level_dbfs: s.dbfs, tone_hz: s.tone_hz || null }),
    relations: (s, d) => ({
      mode: stationMode(s) ? [stationMode(s)] : [],
      protocol: s.protocol ? [s.protocol] : [],
      band: d.bands.filter((b) => inBand(b, s)).map((b) => slug(b.label)),
      modulation: some(modulationOf(STATION_MODULATION[s.kind] || s.kind, d)),
    }),
    app: (s) => (stationMode(s)
      ? appQuery({ f: centreFor(s), m: stationMode(s), listen: s.mhz })
      : appQuery({ f: centreFor(s) })),
  },
  {
    kind: 'band', plural: 'bands', name: 'Bands', source: 'bands',
    about: 'The bands the radio\'s sidebar lists and the MCP tool presets answers: a centre, a mode, a tuning step, and a view of its own made of shared panels.',
    items: (d) => [...d.bands].sort((a, b) => a.mhz - b.mhz),
    id: (b) => slug(b.label),
    title: (b) => b.label,
    summary: (b, d) => `${b.label}: centred on ${b.mhz} MHz, ${b.audible ? `demodulated as ${modeOf(b, d).short}` : 'looked at, not listened to'}, tuned in steps of ${khz(b.step)}.`,
    row: (b) => ({ centre_mhz: b.mhz, mode: b.mode, step_hz: b.step, span_mhz: b.rate / 1e6, channels: b.plan.length, panels: b.panels.join(', ') }),
    relations: (b, d) => ({
      mode: [modeOf(b, d).id],
      station: d.stations.filter((s) => inBand(b, s)).map((s) => mhzSlug(s.mhz)),
      signal: d.knowledge.records.filter((r) => r.kind === 'signal' && r.depth > 0 && meets(r, b)).map((r) => r.id),
      protocol: d.protocols.filter((p) => bandsOf(p, d).includes(b)).map((p) => p.id),
    }),
    app: (b) => appQuery({ f: b.mhz.toFixed(3), sr: b.rate / 1e6, m: b.mode, step: b.step }),
  },
  {
    kind: 'protocol', plural: 'protocols', name: 'Device protocols', source: 'protocols',
    about: 'How sensors and remotes key their short bursts, each a record of its timing, its frame and what proves a reading. Read only: nothing is sent back.',
    items: (d) => d.protocols,
    id: (p) => p.id,
    title: (p) => p.label,
    summary: (p) => p.about,
    row: (p) => ({ category: p.category, frequency_mhz: p.radio.mhz, bits: p.frame ? p.frame.bits : null, rows: p.frame ? p.frame.repeats : null, fields: p.fields.filter((f) => f.name).length }),
    relations: (p, d) => ({ ...linked(p), band: bandsOf(p, d).map((b) => slug(b.label)) }),
    app: (p, d) => {
      const [b] = bandsOf(p, d);
      return b ? appQuery({ f: b.mhz.toFixed(3), sr: b.rate / 1e6, m: b.mode, step: b.step }) : null;
    },
  },
  ...KNOWLEDGE,
  {
    kind: 'mode', plural: 'modes', name: 'Modes', source: 'profiles/receive',
    about: 'What the radio can be asked to receive: each a profile, a package of data that names a receiver, its values and their ranges. A new one is put in while the radio runs.',
    items: (d) => d.modes,
    id: (m) => m.id,
    title: (m) => m.short,
    summary: (m) => `${m.label}: ${m.width ? `a channel filter of ${khz(m.width.min)} to ${khz(m.width.max)} in steps of ${khz(m.width.step)}, ${khz(m.width.default)} by default.` : m.about}`,
    row: (m) => ({ profile: m.id_full, version: m.version, gives: m.gives.join(', '), default_hz: m.width && m.width.default, min_hz: m.width && m.width.min, max_hz: m.width && m.width.max, step_hz: m.width && m.width.step }),
    // what its article links; its stages, stations and bands are those that use it, whatever the text names
    relations: (m, d) => ({ ...linked(m), ...(m.table && { modulation: some(modulationOf(m.id, d)) }),
      stage: d.stages.filter((s) => runs(s, m)).map((s) => s.id),
      station: d.stations.filter((s) => stationMode(s) === m.id).map((s) => mhzSlug(s.mhz)),
      band: d.bands.filter((b) => b.mode === m.name).map((b) => slug(b.label)),
    }),
    app: (m, d) => {
      const st = d.stations.find((s) => stationMode(s) === m.id);
      if (!st) { const b = d.bands.find((x) => x.mode === m.name); return b ? appQuery({ f: b.mhz.toFixed(3), sr: b.rate / 1e6, m: m.name, step: b.step }) : null; }
      return appQuery({ f: centreFor(st), m: m.id, listen: st.mhz, ...(m.width && { bw: m.width.default / 1000 }) });
    },
  },
  {
    kind: 'stage', plural: 'stages', name: 'DSP stages', source: 'server/dsp-chain.json',
    about: 'The receiver\'s DSP stages in the order a sample meets them, each with the algoglyph plate that explains it.',
    items: (d) => d.stages,
    id: (s) => s.id,
    title: (s) => s.name,
    summary: (s) => s.does,
    row: (s) => ({ part: s.part, modes: s.modes || 'every mode', plate: s.plate.status }),
    // what its article links; its modes are those it runs in, whatever the text names
    relations: (s, d) => ({ ...linked(s), mode: d.modes.filter((m) => runs(s, m)).map((m) => m.id) }),
    app: () => null,
  },
  {
    kind: 'driver', plural: 'drivers', name: 'Drivers', source: 'drivers',
    about: 'The hardware waveglass knows, each as a record: how it is connected, what it tunes, its gains and its switches. Another radio is another record.',
    items: (d) => d.drivers,
    id: (x) => x.id,
    title: (x) => x.label,
    summary: (x) => (x.freq ? `${x.label}: ${x.freq.min / 1e6} to ${x.freq.max / 1e6} MHz, up to ${Math.max(...x.rates) / 1e6} MHz of it at once.` : `${x.label}: ${x.about}.`),
    row: (x) => ({ kind: x.kind || 'radio', ...(x.freq && { from_mhz: x.freq.min / 1e6, to_mhz: x.freq.max / 1e6, span_mhz: Math.max(...x.rates) / 1e6 }), tested: x.tested }),
    relations: (x, d) => ({ band: x.freq ? d.bands.filter((b) => reaches(x, b)).map((b) => slug(b.label)) : [],
      feature: d.features.filter((f) => speaksOf(f, x)).map((f) => f.meta.id) }),
    app: (x) => appQuery({ pane: 'radios', type: x.id }),
  },
  {
    kind: 'feature', plural: 'features', name: 'Features', source: '.ai/repo/features',
    about: 'The capabilities of the feature registry, each with its evidence in the existence matrix.',
    items: (d) => d.features,
    id: (f) => f.meta.id,
    title: (f) => f.meta.short_title || f.meta.title,
    summary: (f) => f.meta.headline,
    row: (f) => ({ status: f.meta.status, holds: Object.values(f.row.cells).filter((c) => c.state === 'yes').length,
      not_applicable: Object.values(f.row.cells).filter((c) => c.state === 'na').length,
      ...(f.sections.Connection && { connection: Object.fromEntries(f.sections.Connection) }) }),
    relations: (f, d) => {
      const ev = (k) => (f.sections.Evidence || []).filter(([key]) => key === k).map(([, v]) => v);
      return {
        tool: ev('mcp').filter((n) => d.tools.some((t) => t.name === n)).map(slug),
        operation: d.operations.filter((o) => ev('api').includes(o.path)).map((o) => slug(`${o.method} ${o.path}`)),
      };
    },
    app: (f) => {
      const opens = (f.sections.Evidence || []).find(([k]) => k === 'opens');
      return opens && !opens[1].startsWith('#') ? `app/${opens[1]}` : null;
    },
  },
  {
    kind: 'example', plural: 'examples', name: 'Examples', names: true, kept: ['file'], source: 'examples',
    about: 'What you can copy and run: programs that ask the radio server, and a band, a panel, a card, a driver, a job, a receiver and a device protocol of your own. Each is a file of the repository that a test reads or runs.',
    items: (d) => d.examples,
    id: (x) => x.id,
    title: (x) => x.name,
    summary: (x) => firstSentence(x.about[0]),
    row: (x) => ({ sort: x.sort, file: x.path }),
    relations: touches,
    app: () => null,
  },
  {
    kind: 'tool', plural: 'tools', name: 'MCP tools', names: true, source: 'server/mcp.json',
    about: 'The tools an agent calls over the stdio MCP server or, in the page, WebMCP: the same names, descriptions and schemas.',
    items: (d) => d.tools,
    id: (t) => slug(t.name),
    title: (t) => t.name,
    summary: (t) => firstSentence(t.description),
    row: (t) => ({ arguments: Object.keys(t.inputSchema.properties || {}).length }),
    relations: (t, d) => ({ feature: d.features.filter((f) => (f.sections.Evidence || [])
      .some(([k, v]) => k === 'mcp' && v === t.name)).map((f) => f.meta.id) }),
    app: () => null,
  },
  {
    kind: 'operation', plural: 'operations', name: 'HTTP API operations', names: true, source: 'server/openapi.json',
    about: 'The operations of the radio server\'s HTTP API, as server/openapi.json describes them.',
    items: (d) => d.operations,
    id: (o) => slug(`${o.method} ${o.path}`),
    title: (o) => `${o.method.toUpperCase()} ${o.path}`,
    summary: (o) => o.summary,
    row: (o) => ({ method: o.method.toUpperCase(), path: o.path, responses: Object.keys(o.responses || {}).join(' ') }),
    relations: (o, d) => ({ feature: d.features.filter((f) => (f.sections.Evidence || [])
      .some(([k, v]) => k === 'api' && v === o.path)).map((f) => f.meta.id) }),
    app: () => null,
  },
  {
    kind: 'module', plural: 'modules', name: 'Modules', names: true, says: 'What it does', source: 'scripts/modules.mjs',
    about: 'The program, file by file: what each does, what it uses, what uses it, and what it is held to. For whoever wants to know how it is built.',
    items: (d) => d.modules,
    id: (m) => m.id,
    title: (m) => m.file,
    summary: (m) => m.says,
    row: (m) => ({ part: PARTS.find((p) => p.id === m.part).label, lines: m.lines, gives: m.gives.length, uses: m.uses.length, used_by: m.usedBy.length, proven: m.proofs.reduce((n, p) => n + p.theorems.length, 0) }),
    relations: (m, d) => ({
      module: [...new Set([...m.uses, ...m.usedBy])].map((f) => d.modules.find((x) => x.file === f).id),
      decision: d.decisions.filter((x) => m.decisions.includes(x.number) || x.files.includes(m.file)).map((x) => x.id),
      operation: d.operations.filter((o) => m.asks.includes(o.path.replace(/\{.*$/, ''))).map((o) => slug(`${o.method} ${o.path}`)),
      band: d.bands.filter((b) => m.file === `src/cards/${b.card}.js` || b.panels.some((p) => m.file === `src/panels/${p}.js`)).map((b) => slug(b.label)),
      driver: d.drivers.filter((x) => (x.browser || []).some((w) => w.code === m.file)).map((x) => x.id),
      protocol: d.protocols.filter((p) => (p.checks || []).some((c) => m.file === `native/rhai/protocol/check/${c.kind}.rs`)).map((p) => p.id),
      feature: d.features.filter((f) => (f.sections.Evidence || []).some(([k, v]) => k === 'module' && v === m.file) || Object.values(f.row.cells).some((c) => (c.evidence || []).some((v) => v.file === m.file))).map((f) => f.meta.id), // whose record names the module, or whose row of the matrix names the file itself: a test it shares with others says nothing of it
    }),
    app: () => null,
  },
  {
    kind: 'decision', plural: 'decisions', name: 'Decisions', says: 'In plain words', source: '.ai/repo/adrs',
    about: 'Why waveglass is built the way it is: each decision in a plain sentence, with what was decided, what was rejected and what follows.',
    items: (d) => d.decisions,
    id: (x) => x.id,
    title: (x) => x.name,
    summary: (x) => x.says,
    row: (x) => ({ decided: x.date, state: x.status }),
    relations: (x, d) => ({
      module: d.modules.filter((m) => m.decisions.includes(x.number) || x.files.includes(m.file)).map((m) => m.id),
      decision: d.decisions.filter((y) => x.names.includes(y.number) || y.names.includes(x.number)).map((y) => y.id),
    }),
    app: () => null,
  },
];

/** Every route: the catalogue of each kind and every entity, or an error naming a clash. */
export function routes(root = ROOT, data = load(root)) {
  const place = places(data, KINDS);
  const kinds = [];
  const entities = [];
  // a file an article links is the page about it: what is explained there names the article back
  for (const a of [data.guides, data.papers, data.stages, data.modes, data.protocols].flat().map((x) => (x.meta ? x : x.article)).filter(Boolean)) {
    a.mentions = [...new Set([...a.mentions, ...[...a.body.matchAll(a.meta ? /\]\(file:([^)]+)\)/g : /\]\(file:([^)]+)\)|`((?:native|src|scripts)\/[\w/.-]+)`/g)].map((m) => (place(m[1] || m[2]) || {}).key).filter((k) => k && k.includes(':') && k !== `guide:${(a.meta || {}).id}`)])];
  }
  const byKey = new Map();
  const byPath = new Map();
  const home = { title: 'waveglass', path: '' };
  for (const kind of KINDS) {
    const k = { ...kind, about: typeof kind.about === 'function' ? kind.about(data) : kind.about };
    const catalogue = { kind: k.kind, plural: k.plural, title: k.name, about: k.about, source: k.source, says: k.says, kept: k.kept || [], // the column that holds each summary, and those that hold names
      path: `${k.plural}/`, key: k.plural, entities: [], description: description(k.about, `Every one of the ${inSentence(k.name)} of waveglass.`) };
    const items = k.items(data);
    items.forEach((item) => {
      const id = k.id(item);
      const e = { kind: k.kind, plural: k.plural, id, key: `${k.kind}:${id}`, path: `${k.plural}/${id}/`,
        title: k.title(item), name: !!k.names, quoted: !!k.quoted, summary: k.summary(item, data), row: k.row(item), relations: k.relations(item, data),
        app: k.app(item, data), source: k.source, data: item };
      e.description = description(e.summary, `${e.title}: one of the ${inSentence(k.name)} of waveglass, with its own page.`);
      const up = k.above && byKey.get(`${k.kind}:${k.above(item, data)}`); // the tree is in order, so a family is there before its members
      e.breadcrumbs = [...(up ? up.breadcrumbs : [home, { title: k.name, path: catalogue.path }]), { title: e.title, path: e.path }];
      e.search = { t: e.title, k: k.kind, s: e.summary, p: e.path };
      if (byPath.has(e.path)) throw new Error(`routes: two entities have the path ${e.path}`);
      byPath.set(e.path, e);
      byKey.set(e.key, e);
      catalogue.entities.push(e);
      entities.push(e);
    });
    catalogue.entities.forEach((e, i, all) => {
      e.prev = i > 0 ? all[i - 1].key : null;
      e.next = i < all.length - 1 ? all[i + 1].key : null;
    });
    catalogue.breadcrumbs = [home, { title: k.name, path: catalogue.path }];
    catalogue.count = catalogue.entities.length;
    kinds.push(catalogue);
    byKey.set(catalogue.key, catalogue);
  }
  // every relation names an entity that exists
  for (const e of entities) {
    for (const [kind, ids] of Object.entries(e.relations)) {
      for (const id of ids) {
        if (!byKey.has(`${kind}:${id}`)) throw new Error(`routes: ${e.key} relates to ${kind}:${id}, which is no entity`);
      }
    }
  }
  // the inverse of what an example touches and of an article's links: every entity names the examples it is in and the guides that
  // explain it, a module or a decision every article that does. The examples first, so that what a guide adds to an example is not turned round
  for (const g of ['example', 'guide', 'paper', 'stage', 'mode', 'protocol'].flatMap((kind) => entities.filter((e) => e.kind === kind))) {
    for (const [kind, ids] of Object.entries(g.relations).filter(([k]) => ['example', 'guide'].includes(g.kind) || k === 'module' || k === 'decision')) {
      for (const id of ids) {
        const t = byKey.get(`${kind}:${id}`);
        t.relations[g.kind] = [...new Set([...(t.relations[g.kind] || []), g.id])];
      }
    }
  }
  backlink(entities, byKey);
  // and that of a module's: an operation, a device and a device protocol name the code that serves them
  for (const m of entities.filter((e) => e.kind === 'module')) {
    for (const kind of ['operation', 'driver', 'protocol']) for (const id of m.relations[kind]) { const t = byKey.get(`${kind}:${id}`); t.relations.module = [...(t.relations.module || []), m.id]; }
  }
  return { lang: 'en', kinds, entities, byKey, place, site: JSON.parse(read(root, 'package.json')).homepage };
}

/**
 * The address of `path` as seen from the page at `from` ('' the root; null: absolute, on the site;
 * a path starting with '/': root-relative under it, for the 404 page, which is served at any depth).
 */
export function href(r, path, from) {
  const page = isPage(r, path);
  if (from === null) return r.site + (page ? prefix(r.lang) : '') + path;
  if (from.startsWith('/')) return from + path;
  const up = '../'.repeat(from.split('/').filter(Boolean).length);
  return (page ? up : up + (r.lang === 'en' ? '' : '../')) + path || './';
}

/** Is `path` a page each language has (the landing, a catalogue, an entity, a figure with words in it), not a file they share? */
const isPage = (r, path) => /^(?:$|#|(?:app|api)\/(?:$|[?#])|figures\/)/.test(path) || (path.endsWith('/') && r.byKey.has(path.split('/')[0]));

/** The same routes as the pages of `lang` link them: page to page within it, and up to what every language shares. */
export const inLanguage = (r, lang) => ({ ...r, lang });

/** The one link function: an anchor to the entity or catalogue `key`, from the page at `from`. */
export function link(r, key, from, { label, cls = 'font-medium text-fg-brand underline hover:no-underline', hash = '' } = {}) {
  const target = r.byKey.get(key);
  if (!target) throw new Error(`link: no entity or catalogue ${key}`);
  const name = target.name && (!label || label === target.title) ? ' translate="no"' : '';
  return `<a class="${cls}"${name} href="${esc(href(r, target.path, from) + hash)}">${esc(label || target.title)}</a>`;
}

/** The README's region: every kind and every entity, linked on the site. */
export function markdownIndex(r) {
  return r.kinds.map((k) => `- **[${k.title}](${href(r, k.path, null)})** (${k.count}, from \`${k.source}\`): `
    // a long kind is read in its catalogue: a hundred links here would hide the rest
    + (k.count > 60 ? 'each on a page of its own, all in the catalogue' : k.entities.map((e) => `[${e.title}](${href(r, e.path, null)})`).join(', '))).join('\n');
}

/** The README's list of the guides: each with its readers, its summary and what it explains. */
export function markdownGuides(r) {
  return r.kinds.find((k) => k.kind === 'guide').entities.map((g) => `- **[${g.title}](${href(r, g.path, null)})**`
    + ` (for: ${g.row.audience}; ${g.row.sections} sections, ${g.row.cites} pages linked): ${g.summary}`).join('\n');
}

/** The index the MCP server, the live API and WebMCP answer from (server/entities.json). */
export function entitiesJson(r) {
  return {
    about: 'Every entity waveglass\'s data holds, each with its page and its file of the static API; derived by node scripts/routes.mjs, do not edit.',
    site: r.site,
    kinds: r.kinds.map((k) => ({ kind: k.kind, plural: k.plural, title: k.title, about: k.about, source: k.source,
      count: k.count, page: href(r, k.path, null), api: `${r.site}api/${k.plural}.json` })),
    entities: r.entities.map((e) => ({ kind: e.kind, id: e.id, title: e.title, summary: e.summary,
      page: href(r, e.path, null), api: `${r.site}api/${e.plural}/${e.id}.json`, app: e.app ? r.site + e.app : null,
      facts: e.row, relations: e.relations })),
  };
}

export const serialise = (r) => `${JSON.stringify(entitiesJson(r), null, 1)}\n`;

export function main(argv) {
  const at = argv.indexOf('--root');
  const root = at >= 0 ? argv[at + 1] : ROOT;
  const fresh = serialise(routes(root));
  const file = join(root, ENTITIES);
  if (argv.includes('--check')) {
    const was = existsSync(file) ? readFileSync(file, 'utf8') : '';
    if (was !== fresh) {
      console.error(`stale: ${ENTITIES} (run: node scripts/routes.mjs)`);
      return 1;
    }
    console.log(`routes: ${ENTITIES} is current`);
    return 0;
  }
  writeFileSync(file, fresh);
  console.log(`routes: wrote ${ENTITIES}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

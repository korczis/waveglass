// Whether a page of the reference says what its record holds (rule project.no-thin-page): every value of a station, a
// band, a tool, an operation and a receiver of symbols stands on its page, in both languages, under its own label or in
// its own row, or is left out here with a reason. Counting words would pass a page that is long and wrong; this reads
// the built page and compares it with the record, so a value that is missing, or another one, is refused by name.
//
//   node scripts/told.mjs [--dist dist]      after scripts/build.mjs; exit 0 all told, 1 a finding for each that is not
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGS, prefix, translator } from './i18n.mjs';
import { texts } from './knowledge.mjs';
import { fields, parameters } from './reference.mjs';
import { ROOT, load, routes } from './routes.mjs';

const fact = (label, ...values) => values.map((value) => ({ label, value: String(value) }));
const row = (table, ...cells) => ({ table, cells: cells.map(String) });
/** A field of a schema with what it is; `x.*` is any entry of x, which x's own row describes. */
const field = (table, f) => row(table, f.path, ...(f.path.endsWith('.*') && !f.about ? [] : [f.about || `${f.path} has no description in server/openapi.json`]));
const out = (reason) => ({ reason });
const mhz = (v) => `${v} MHz`;
const khz = (hz) => `${hz / 1000} kHz`;
const flag = (a, yes, no) => (a ? yes : no);

/**
 * For each kind, each field of its record by its path ([] an entry of a list, * any name): what the page must hold,
 * `(value, record, whole entry of the list) => [facts and rows]`, or `out(reason)`. A field that is not here is refused.
 */
export const TOLD = {
  station: {
    name: (v) => fact('Name', v), mhz: (v) => fact('Frequency', mhz(v)), dbfs: (v) => fact('Level', `${v} dBFS`), kind: () => fact('Sent as', ''),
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
    'gain.*': (v) => fact('Gain it asks for', `${v} dB`), 'panels[]': (v) => [row('panels')],
    'plan[].name': (v, b, d, c) => [row('channels', v, mhz(c.mhz))], 'plan[].mhz': (v) => [row('channels', mhz(v))], 'plan[].about': (v, b, d, c) => [row('channels', mhz(c.mhz), v)],
    'plan[].width': (v, b, d, c) => [row('channels', mhz(c.mhz), khz(v))],
    'parts[].name': (v, b, d, p) => [row('parts', v, mhz(p.from), mhz(p.to))], 'parts[].from': (v) => [row('parts', mhz(v))], 'parts[].to': (v) => [row('parts', mhz(v))],
  },
  tool: {
    name: (v) => fact('Name', v), description: () => fact('What it does', ''), 'annotations.readOnlyHint': (v, t) => fact('Changes the radio', flag(v, 'no, it only reads', flag(t.annotations.destructiveHint, 'yes, for everybody who watches or listens', 'yes'))),
    'annotations.destructiveHint': () => fact('Changes the radio', ''), 'annotations.idempotentHint': (v) => fact('Called twice', flag(v, 'does the same as once', 'does it twice')),
    'annotations.openWorldHint': (v) => (v ? fact('Reaches', 'beyond this server') : []), 'annotations.untrustedContentHint': (v) => (v ? fact('Mind', '') : []),
    inputSchema: (s) => Object.entries(s.properties || {}).map(([n, p]) => row('tool-arguments', n, flag((s.required || []).includes(n), 'yes', 'no'), p.description || `${n} has no description in server/mcp.json`)),
  },
  operation: {
    method: (v) => fact('Method', v.toUpperCase()), path: (v) => fact('Path', v), summary: () => fact('What it does', ''), description: () => fact('More exactly', ''),
    security: () => fact('Key', ''), tags: out('they sort the operations in Swagger UI'), operationId: out('it is the address of the page'),
    parameters: (v, o, d) => parameters(d.openapi, o).map((p) => row('parameters', p.name, flag(p.required, 'yes', 'no'), p.description || `${p.name} has no description in server/openapi.json`)),
    responses: (v, o, d) => [...Object.entries(v).map(([status, r]) => row('operation-responses', status, r.description)),
      ...Object.values((v[200] || {}).content || {}).slice(0, 1).flatMap((c) => (c.schema ? fields(d.openapi, c.schema) : [])).map((f) => field('answer', f))],
    requestBody: (v, o, d) => Object.values(v.content).slice(0, 1).flatMap((c) => fields(d.openapi, c.schema)).map((f) => field('body', f)),
  },
  protocol: {
    'rivals[]': (v, p, d) => fact('Can be taken for', d.protocols.find((x) => x.id === v).label),
    device: (v, p, d) => d.protocols.filter((x) => x.device === v && x.id !== p.id).flatMap((x) => fact('The same device also sends', x.label)),
  },
  mode: {
    'table[]': (v) => [row('places-table', ...v)],
  },
};
/** Of these kinds only some fields are judged here: the rest of a mode is its article's, that of a protocol its table's and its figure's (test/entities.test.mjs, test/protocols.test.mjs). */
const PART = { mode: (path) => path === 'table[]', protocol: (path) => path === 'rivals[]' || path === 'device' };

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

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** What a built page says: its facts by their label and its tables' rows by the table's id, code blocks left out. */
export function told(html) {
  const main = (/<main[\s\S]*<\/main>/.exec(html) || [''])[0].replace(/<pre[\s\S]*?<\/pre>/g, '');
  const facts = [...main.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [plain(m[1]), plain(m[2])]);
  const tables = Object.fromEntries([...main.matchAll(/<table id="([^"]+)"[\s\S]*?<\/table>/g)].map((m) => [m[1],
    [...m[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => plain(c[1]))).filter((r) => r.length)]));
  return { facts, tables };
}

/** What the page does not say of a record that it should: a sentence each. `t` says the page's language. */
export function untold(kind, record, page, data, t = (x) => x) {
  const rules = TOLD[kind];
  const bare = (s) => s.replace(/`/g, '').replace(/\s+/g, ' ').trim();
  const word = (s) => bare(t(s));
  // a name is the same in every language, though a word of the page may be spelt like it
  const holds = (text, s, fits) => fits(text, word(s)) || fits(text, bare(s));
  const wrong = [];
  for (const [path, value, entry] of asked(kind, record)) {
    const rule = rules[path];
    if (!rule) { wrong.push(`${path} is in the record, and neither on the page nor left out with a reason`); continue; }
    for (const want of rule(value, record, data, entry)) {
      if (want.label) {
        const got = page.facts.filter(([l]) => l === word(want.label));
        if (!got.some(([, v]) => v && holds(v, want.value, (a, b) => a.includes(b)))) wrong.push(`${path}: "${want.label}" ${got.length ? `says "${got[0][1]}"` : 'is not on the page'}${want.value ? `, not "${want.value}"` : ''}`);
      } else {
        const rows = (page.tables[want.table] || []).filter((cells) => want.cells.every((c) => cells.some((x) => holds(x, c, (a, b) => a === b || (c.length > 3 && a.startsWith(b))))));
        if (!rows.length) wrong.push(`${path}: the table ${want.table} has no row with ${want.cells.map((c) => `"${c}"`).join(', ')}`);
      }
    }
  }
  return [...new Set(wrong)];
}

/** Every finding over the built site, each naming the page. */
export function judge(dist, root = ROOT) {
  const data = load(root);
  const r = routes(root, data);
  const judged = { pages: 0, values: 0 };
  const findings = LANGS.flatMap(({ id: lang }) => {
    const { t } = translator(root, lang, null, lang === 'en' ? {} : texts(data.knowledge));
    return r.entities.filter((e) => TOLD[e.kind] && !(e.kind === 'mode' && !e.data.table)).flatMap((e) => {
      const file = `${prefix(lang)}${e.path}index.html`;
      if (!existsSync(join(dist, file))) return [`${file}: the page is not built`];
      const { row: _, body: __, ...record } = e.data;
      judged.pages += 1;
      judged.values += asked(e.kind, record).length;
      return untold(e.kind, record, told(readFileSync(join(dist, file), 'utf8')), data, t).map((w) => `${file}: ${w}`);
    });
  });
  return { findings, ...judged };
}

export function main(argv, { log = console.log, err = console.error } = {}) {
  const at = argv.indexOf('--dist');
  const { findings, pages, values } = judge(at >= 0 ? resolve(argv[at + 1]) : join(ROOT, 'dist'));
  if (findings.length) { err(`${findings.join('\n')}\ntold: ${findings.length} values are not on their pages (rule project.no-thin-page)`); return 1; }
  log(`told: ${values} values of ${pages} pages stand on them`);
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));

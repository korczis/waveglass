// Whether a page of the reference says what its record holds (rule project.no-thin-page): every value of a station, a
// band, a tool, an operation, a radio, a receiver of symbols and an example, and what tests and proves the code of a
// stage, a protocol and a feature, stands on its page, in both languages, under its own label or in its own row, or is
// left out here with a reason. What a page claims of tests and proofs is compared both ways, with where each link leads:
// a row the record does not give is refused too. Counting words would pass a page that is long and wrong; this reads
// the built page and compares it with the record, so a value that is missing, or another one, is refused by name.
//
//   node scripts/told.mjs [--dist dist]      after scripts/build.mjs; exit 0 all told, 1 a finding for each that is not
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveTarget } from './guides.mjs';
import { LANGS, prefix, translateHtml, translator } from './i18n.mjs';
import { tablesOf as written } from './guide-render.mjs';
import { texts } from './knowledge.mjs';
import { READ } from './pages.mjs';
import { KEYING, WAY, fields, parameters } from './reference.mjs';
import { ROOT, esc, href, link, load, routes } from './routes.mjs';
import { sequenceSpecs } from './sequence.mjs';

const fact = (label, ...values) => values.map((value) => ({ label, value: String(value) }));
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
const modules = (table) => (all) => exact(table, all.map((h) => [to(h.module), to(`${h.test} ${h.testAbout}`, h.test), to(h.bench), h.proof ? to(`${h.proof} ${h.proofAbout}`, h.proof) : words(h.none)]));
const proofs = (table) => (all) => exact(table, all.map((p) => [to(`${p.file} ${p.says.join(' ')}`, p.file),
  { count: p.theorems.length === p.all ? `Theorems, all of the file: ${p.all}` : `Theorems about these modules: ${p.theorems.length} of the ${p.all} of the file`, text: p.theorems.map((x) => x.name).join(' '), links: p.theorems.map((x) => `${p.file}#L${x.line}`) }]));
const HELD = { proven: modules('proven'), proofs: proofs('theorems'), labs: modules('labs-proven'), labProofs: proofs('labs-theorems') };
/** The tables of an article, row by row as its Markdown has them, each link where it leads from the page of an entity. */
const article = (a, x, d) => {
  const ctx = { r: pagesOf(d), link, href, esc, cls: '', root: ROOT, repoUrl: (f) => `https://github.com/korczis/waveglass/blob/main/${f}` };
  const res = (to, label) => (to.startsWith('#') ? `<a href="${to}">${esc(label)}</a>` : resolveTarget(to, label, ctx, 'kind/id/', a.path));
  return written(a.body, res).flatMap((rows, i) => exact(`article-table-${i + 1}`, rows.map((r) => r.map((html) => ({ text: plain(html), html })))));
};
const known = new WeakMap();
/** The pages there are, once for the same data. */
const pagesOf = (d) => known.get(d) || known.set(d, routes(ROOT, d)).get(d);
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
    security: (v, o) => fact('Key', /admin key/.test(o.summary) ? 'the admin key of the server, as a bearer token' : flag(v.length, 'the bearer token, when the server sets WAVEGLASS_TOKEN', 'none')), tags: out('they sort the operations in Swagger UI'), operationId: out('it is the address of the page'),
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
};
/** Of these kinds only some fields are judged here: the rest of a mode is its article's, that of a protocol its table's and its figure's (test/entities.test.mjs, test/protocols.test.mjs), that of a stage its article's, of which the tables are, and that of a feature the existence matrix's. */
const PART = { mode: (path) => ['table[]', 'article'].includes(path), protocol: (path) => ['rivals[]', 'device'].includes(path) || path in HELD, stage: (path) => path in HELD || path === 'article', feature: (path) => path in HELD };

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
const plain = (html) => letters(html.replace(/<\/a>(?=\s*<)|<\/summary>|<\/?p\b[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
/** The places of the repository a piece of a page links: `<file>#L<line>`, of whichever revision; another address as it is. */
const places = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => letters(m[1]).replace(/^https:\/\/github\.com\/korczis\/waveglass\/(?:blob|tree)\/[^/]+\//, ''));
/** The revisions of the repository that a piece of a page links, each once. */
const revisions = (html) => [...new Set([...html.matchAll(/https:\/\/github\.com\/korczis\/waveglass\/(?:blob|tree)\/([^/"]+)/g)].map((m) => m[1]))];
/** The tables of a page in their order, each with its id wherever the attribute stands, or none. */
const tablesOf = (html) => [...html.matchAll(/<table\b([^>]*)>[\s\S]*?<\/table>/gi)].map((m) => ({ id: (/(?:^|\s)id\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]) || ['', ''])[1], html: m[0] }));
/** What a built page says: its facts by their label and its tables' rows by the table's id, code blocks left out; those as they are, and the rest as one text. */
export function told(html) {
  const whole = (/<main[\s\S]*<\/main>/.exec(html) || [''])[0];
  const main = whole.replace(/<pre[\s\S]*?<\/pre>/g, '');
  const facts = [...main.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [plain(m[1]), plain(m[2])]);
  const found = tablesOf(main);
  const lines = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1]));
  const tables = Object.fromEntries(found.map((x) => [x.id, lines(x.html).map((r) => r.map(plain)).filter((r) => r.length)]));
  const rows = Object.fromEntries(found.map((x) => [x.id, lines(x.html.replace(/<thead[\s\S]*?<\/thead>/, ''))
    .map((r) => r.map((c) => ({ text: plain(c.replace(/<\/(?:li|p)>/g, ' ')), links: places(c) })))]));
  return { facts, tables, rows, ids: found.map((x) => x.id), revisions: revisions(main), text: plain(main), code: [...whole.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/g)].map((m) => letters(m[1])) };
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

/** What the page does not say of a record that it should, and what it says beyond it: a sentence each. `t` says the page's language, `revision` is the build's. */
export function untold(kind, record, page, data, t = (x) => x, revision = page.revisions[0]) {
  const rules = TOLD[kind];
  const bare = (s) => s.replace(/`/g, '').replace(/\s+/g, ' ').trim();
  const word = (s) => bare(t(s));
  // a name is the same in every language, though a word of the page may be spelt like it
  const cell = (a, b) => a === b || (b.length > 3 && a.startsWith(b) && whole(a, b));
  const holds = (text, s, fits) => fits(text, word(s)) || fits(text, bare(s));
  const wrong = [];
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
      if (want.exact) {
        asks.add(want.exact);
        const has = page.rows[want.exact] || [];
        for (const head of (page.tables[want.exact] || [[]])[0].map((x) => x.replace(/↕$/, ''))) if (word(head) !== head) wrong.push(`${path}: the table ${want.exact} has a column called "${head}", which is "${word(head)}" in this language`);
        const fits = (w, cells) => w.length === cells.length && w.every((x, i) => same(x, cells[i]));
        for (const w of want.rows) if (!has.some((cells) => fits(w, cells))) wrong.push(`${path}: the table ${want.exact} has no row that is exactly ${w.map((c) => `"${c.count || c.text}"`).join(', ')}, each linked to its place`);
        for (const cells of has) if (!want.rows.some((w) => fits(w, cells))) wrong.push(`${path}: the table ${want.exact} has a row the record does not give: ${cells.map((c) => `"${c.text}"`).join(', ')}`);
        if (has.length > want.rows.length) wrong.push(`${path}: the table ${want.exact} has ${has.length} rows, the record ${want.rows.length}`);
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
  page.ids.forEach((id, i) => {
    if (!id) wrong.push('a table without an id stands on the page: nothing can tell what it claims');
    else if (page.ids.indexOf(id) !== i) wrong.push(`the table ${id} stands on the page more than once`);
    else if (!asks.has(id) && !(UNREAD[kind] || {})[id]) wrong.push(`the table ${id} stands on the page, and the record has nothing for it`);
  });
  for (const other of page.revisions.filter((x) => x !== revision)) wrong.push(`a link leads to the revision ${other}, and the page was built from ${revision}`);
  return [...new Set(wrong)];
}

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
      const { row: _, body: __, ...record } = e.data;
      judged.pages += 1;
      judged.values += asked(e.kind, record).length;
      return untold(e.kind, record, told(readFileSync(join(dist, file), 'utf8')), data, t, revision).map((w) => `${file}: ${w}`);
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

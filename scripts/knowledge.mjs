// The pages of the knowledge base (server/knowledge.json, made by native/knowledge from knowledge/):
// its four kinds of entity for scripts/routes.mjs, what each page says for scripts/pages.mjs, and
// its texts in the other language for scripts/i18n.mjs. A page is laid out as a paper is: what the
// thing is, what is measured of it and by whom, how one is told from another, what is not settled, and
// the references with the words they are cited for.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/wave.js';

const { read: measures } = globalThis.WaveglassWave;

import { tex } from './formula.mjs';
import { equation, math as mathml } from './papers.mjs';

const FILE = 'server/knowledge.json';
const EMPTY = { sources: {}, vocabulary: {}, laws: {}, records: [] };
export const loadKnowledge = (root) => (existsSync(join(root, FILE)) ? JSON.parse(readFileSync(join(root, FILE), 'utf8')) : EMPTY);

/** Every text said in both languages, English to Czech: { "<en>": "<cs>" }. Two translations of one text are refused. */
export function pairs(value, out = {}) {
  if (Array.isArray(value)) value.forEach((v) => pairs(v, out));
  else if (value && typeof value === 'object') {
    if (typeof value.en === 'string' && typeof value.cs === 'string') {
      const en = value.en.replace(/\s+/g, ' ').trim();
      if (out[en] !== undefined && out[en] !== value.cs) throw new Error(`knowledge: "${en}" is said as "${out[en]}" and as "${value.cs}"`);
      out[en] = value.cs;
    }
    Object.values(value).forEach((v) => pairs(v, out));
  }
  return out;
}

const bibliographic = (s) => `${s.publisher}${s.year ? `, ${s.year}` : ''}: ${s.title}`;
/** The signals by where they are on the air, for the page of the radio: { places: [[from, to, id]], names: { id: { en, cs } } }. */
export function onTheAir(k) {
  const some = k.records.filter((r) => r.kind === 'signal' && r.frequencies);
  return { places: some.flatMap((r) => r.frequencies.map((f) => [f.from, f.to, r.id])), names: Object.fromEntries(some.map((r) => [r.id, r.name])),
    uses: Object.fromEntries(some.map((r) => [r.id, r.modulation || []])), // the modulations of each signal, and their short names
    modulations: Object.fromEntries(k.records.filter((r) => r.kind === 'modulation' && r.short && some.some((s) => (s.modulation || []).includes(r.id))).map((r) => [r.id, r.short])) };
}

/** What scripts/i18n.mjs is given: each text by its translation, and a source by itself, since a reference reads the same everywhere. */
export const texts = (k) => ({ ...pairs(k), ...Object.fromEntries(Object.values(k.sources).flatMap((s) => [s.title, s.publisher, bibliographic(s)]).map((x) => [x.replace(/\s+/g, ' ').trim(), x])) });

const cites = (r) => [...r.facts, ...(r.statements || []), ...(r.formulas || []), ...(r.frequencies || []), ...(r.frame || [])].filter((x) => x.cite).map((x) => x.cite);
/** The sources of a record in the order its page meets them, each once: [1], [2], … */
export const references = (r) => [...new Set([...cites(r).map((c) => c.source), ...(r.recognise && r.recognise.source ? [r.recognise.source] : [])])];

const PREFIX = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, '']];
const SCALED = /^(?:Hz|bit\/s|baud|chip\/s)$/;
const plain = (v) => String(Number(Number(v).toPrecision(9)));
/** A value with its unit, the same in every language: "270.833 kbit/s", "87.5–108 MHz", "56 / 112 bit". */
export function quantity(value, unit) {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'string') return value;
  const some = value.one_of;
  const ends = some || (Array.isArray(value) ? value : [value]);
  const [by, p] = SCALED.test(unit) ? PREFIX.find(([k]) => Math.max(...ends.map(Math.abs)) >= k) || PREFIX[3] : [1, ''];
  return `${ends.map((v) => plain(v / by)).join(some ? ' / ' : '–')}${unit ? ` ${p}${unit}` : ''}`;
}

const of = (d, kind) => d.knowledge.records.filter((r) => r.kind === kind && r.depth > 0);
const kin = (r, d) => [...(r.parent && of(d, r.kind).some((x) => x.id === r.parent) ? [r.parent] : []), ...of(d, r.kind).filter((x) => x.parent === r.id && x.depth > r.depth).map((x) => x.id)];
/** Whether a signal of the knowledge base is on the air within a band's limits. */
export const meets = (r, b) => {
  const at = [...b.parts.flatMap((p) => [p.from, p.to]), ...b.plan.map((c) => c.mhz)].map((m) => m * 1e6);
  return at.length > 0 && (r.frequencies || []).some((f) => f.from <= Math.max(...at) && f.to >= Math.min(...at));
};
/** Where the radio opens a signal: the first of its places it reaches, in the mode of the band there or in the signal's own. */
const opens = (r, d) => {
  const at = (r.frequencies || []).find((f) => f.from >= 1e6 && f.to <= 6e9);
  if (!at) return null;
  const band = d.bands.find((b) => meets({ frequencies: [at] }, b));
  const mhz = (at.from + at.to) / 2e6;
  return d.query({ f: mhz.toFixed(3), m: band ? band.mode : (r.modulation || [])[0] === 'am-dsb' ? 'am' : 'nfm' });
};
const about = (kind) => (d) => (d.knowledge.records.find((r) => r.kind === kind && r.depth === 0) || { summary: { en: '' } }).summary.en;
const entry = (kind, plural, name) => ({
  kind, plural, name, source: `knowledge/${plural}`, about: about(kind),
  items: (d) => of(d, kind),
  id: (r) => r.id,
  title: (r) => r.name.en,
  summary: (r) => r.summary.en,
  row: (r) => ({ family: r.parent && r.depth > 1 ? r.parent : null, facts: r.facts.length, sources: references(r).length }),
  kept: ['family'],
  // the family above a record, outermost first: its breadcrumbs say where it lies in the tree
  above: (r, d) => { const up = of(d, kind).find((x) => x.id === r.parent && x.depth === r.depth - 1); return up ? up.id : null; },
  app: () => null,
});

export const KNOWLEDGE = [
  { ...entry('modulation', 'modulations', 'Modulations'),
    relations: (r, d) => ({
      modulation: kin(r, d),
      signal: of(d, 'signal').filter((s) => (s.modulation || []).includes(r.id)).map((s) => s.id),
      protocol: d.protocols.filter((p) => p.radio.kind === r.id).map((p) => p.id),
      law: laws(r, d), source: references(r),
    }) },
  { ...entry('signal', 'signals', 'Signals'),
    relations: (r, d) => ({
      signal: kin(r, d), modulation: r.modulation || [], band: d.bands.filter((b) => meets(r, b)).map(d.bandId),
      protocol: d.protocols.filter((p) => p.id === r.id).map((p) => p.id),
      law: laws(r, d), source: references(r),
    }),
    app: opens },
  { kind: 'law', plural: 'laws', name: 'Laws', source: 'knowledge/laws',
    about: () => 'The formulas the knowledge base computes with: each gives a value nobody had to type, and refuses one that contradicts it.',
    items: (d) => Object.entries(d.knowledge.laws).map(([id, l]) => ({ id, ...l })),
    id: (l) => l.id, title: (l) => l.name.en, summary: (l) => l.why.en,
    row: (l) => ({ formula: l.formula, gives: l.gives }),
    kept: ['formula', 'gives'],
    relations: (l, d) => Object.fromEntries(['modulation', 'signal'].map((k) => [k, of(d, k).filter((r) => r.facts.some((f) => f.law === l.id)).map((r) => r.id)])),
    app: () => null },
  { kind: 'source', plural: 'sources', name: 'Sources', names: true, quoted: true, source: 'knowledge/sources',
    about: () => 'The standards, recommendations and papers the knowledge base cites, each with every fact that rests on it.',
    items: (d) => Object.entries(d.knowledge.sources).map(([id, s]) => ({ id, ...s })),
    id: (s) => s.id, title: (s) => s.title, summary: bibliographic,
    row: (s) => ({ publisher: s.publisher, year: s.year ?? null, kind: s.kind }),
    kept: ['publisher'],
    relations: (s, d) => Object.fromEntries(['modulation', 'signal'].map((k) => [k, of(d, k).filter((r) => references(r).includes(s.id)).map((r) => r.id)])),
    app: () => null },
];
function laws(r, d) { return Object.keys(d.knowledge.laws).filter((id) => r.facts.some((f) => f.law === id)); }

// Which numbers a kind of wave is made with, and the control of each. What an axis of the figure counts, where
// the record says no rate to count it in hertz by.
const USES = { keyed: ['states', 'index'], position: [], phase: ['states', 'roll'], turning: ['roll'], quadrature: ['states', 'roll'], frequency: ['states', 'index', 'bt'],
  am: ['index'], ssb: [], fm: ['index'], pm: ['index'], carriers: ['states'], chirp: ['states'], spread: [], hopping: ['states'],
  dsb: [], isb: [], vsb: [], offset: ['roll'], rings: ['states', 'roll'], pam: ['states'], pwm: [], precoded: ['states'], subcarrier: ['states'], afsk: [], sweep: [] };
const POINTS = { keyed: [2, 4, 8], phase: [2, 4, 8, 16], quadrature: [4, 16, 64, 256], frequency: [2, 4, 8], rings: [16, 32, 64, 128, 256], pam: [2, 4, 8], subcarrier: [2, 4, 12] };
const CONTROL = {
  states: (kind, v) => (kind === 'chirp' ? { type: 'select', label: 'Spreading factor', value: v.states, options: [6, 7, 8, 9, 10, 11, 12].map((n) => [2 ** n, String(n)]) }
    : { type: 'select', label: { carriers: 'Carriers', precoded: 'Carriers', hopping: 'Number of channels', subcarrier: 'Half periods of the subcarrier in a chip' }[kind] || 'States of a symbol', value: v.states, options: (POINTS[kind] || [v.states]).map((n) => [n, String(n)]) }),
  index: (kind, v) => (/^(?:keyed|am)$/.test(kind) ? { type: 'range', label: 'Depth', min: 0, max: 1, step: 0.05, value: v.index, unit: '' }
    : { type: 'range', label: 'Modulation index', min: 0.05, max: 10, step: 0.01, value: Number(v.index.toFixed(2)), unit: '' }),
  bt: (_, v) => ({ type: 'range', label: 'Gaussian filter, BT (0 is none)', min: 0, max: 1, step: 0.05, value: v.bt, unit: '' }),
  roll: (_, v) => ({ type: 'range', label: 'Roll-off of the filter', min: 0, max: 1, step: 0.05, value: v.roll, unit: '' }),
};
const AXES = { symbols: { time: 'symbols', frequency: 'symbol rates' }, audio: { time: 'periods of the highest tone', frequency: 'highest audio frequencies' }, carriers: { time: 'symbols without their guard', frequency: 'carrier spacings' },
  chirp: { time: 'chips', frequency: 'chirp bandwidths' }, chips: { time: 'chips', frequency: 'chip rates' }, channels: { time: 'time', frequency: 'channel spacings' } };
const WIDTH = { symbols: 'the width that holds 99 % of the power, in symbol rates', audio: 'the width that holds 99 % of the power, in highest audio frequencies', carriers: 'the width that holds 99 % of the power, in carrier spacings',
  chirp: 'the width that holds 99 % of the power, in chirp bandwidths', chips: 'the width that holds 99 % of the power, in chip rates', channels: 'the width that holds 99 % of the power, in channel spacings' };

/** The works a record rests on, for schema.org. */
export const cited = (r, k) => references(r).map((id) => { const s = k.sources[id]; return { '@type': 'CreativeWork', name: s.title, url: s.url, publisher: { '@type': 'Organization', name: s.publisher }, ...(s.year ? { datePublished: String(s.year) } : {}) }; });

/** The word the radio server's operation stands under. */
export const radioTag = (path) => path.replace(/^\/api\//, '/').split('/')[1] || 'server';
/** Where the Swagger page opens for an entity: at the operation that serves its kind, or at the operation it is (scripts/pages.mjs). */
export const operationAt = (e) => (e.kind === 'operation' ? `api/?api=radio#/${radioTag(e.data.path)}/${e.id}` : `api/#/${e.plural}/get-${e.kind}`);

/** What each page says, as component specs; `kit` is what scripts/pages.mjs builds its own with. */
export function knowledgeSpecs({ alone, cell, code, contents, esc, ext, href, related, repoUrl, LINK, CELL_LINK, PRE, TITLES }) {
  const mark = (refs, c, at, cls = LINK) => `<a class="${cls}" href="#ref-${refs.indexOf(c.source) + 1}">[${refs.indexOf(c.source) + 1}]</a>${at ? `, <span translate="no">${esc(c.at)}</span>` : ''}`;
  const list = (items) => `<ul class="space-y-2">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

  const measured = (v, unit) => (typeof v === 'boolean' ? quantity(v) : `<span class="tabular-nums" translate="no">${esc(quantity(v, unit))}</span>`);

  const joined = (ctx, parts) => `<span translate="no">${esc(parts.map(ctx.t || String).join(', '))}</span>`;

  /** Where a record stands among the others: its family, its modulation, what is sent with it, its place in the plan. */
  function glance(e, ctx) {
    const r = e.data;
    const row = (label, kind, ids) => (ids.length ? [[label, `<div class="flex flex-wrap gap-x-4">${ids.map((id) => alone(ctx, `${kind}:${id}`, e.path)).join('')}</div>`]] : []);
    const all = of(ctx.data, r.kind);
    const up = all.filter((x) => x.id === r.parent && r.depth > 1).map((x) => x.id);
    const { plan } = ctx.data;
    const licence = (use) => { const p = plan.places.find((x) => x[2] === use && x[3] && plan.licences[x[3]]); return p ? `, ${ext(plan.licences[p[3]].url, plan.licences[p[3]].name)}` : ''; };
    const items = [...row('It is a kind of', r.kind, up), ...row('Kinds of it', r.kind, all.filter((x) => x.parent === r.id && x.depth > 1).map((x) => x.id)),
      ...row('Its modulation', 'modulation', r.modulation || []), ...row('Sent this way', 'signal', r.kind === 'modulation' ? e.relations.signal : []),
      ...((r.uses || []).length ? [['In the Czech frequency plan', r.uses.map((u) => `<p translate="no">${esc(plan.uses[u].name[ctx.r.lang] || plan.uses[u].name.en)}${licence(u)}</p>`).join('')]] : []),
      ['Backed by', references(r).length === 1 ? '1 source' : `${references(r).length} sources`]];
    return [{ type: 'facts', id: 'glance', title: 'At a glance', wide: true, source: r.file, items }];
  }

  /** The figure of a record's wave: computed from the record, driven by the reader. */
  function wave(r, ctx) {
    if (!r.wave) return [];
    const { kind, code: number, states, index, bt, roll, stated, unit, hertz } = r.wave;
    const uses = USES[kind];
    const value = { states, index, bt, roll };
    const width = r.facts.find((f) => f.key === 'channel_spacing' || f.key === 'bandwidth');
    const names = (own) => uses.filter((u) => stated.includes(u) === own).map((u) => CONTROL[u](kind, value).label);
    const said = [['From the record:', names(true)], ['Chosen for the picture:', names(false)]].filter(([, n]) => n.length).map(([w, n]) => `<span class="block">${w} ${joined(ctx, n)}.</span>`);
    return [{ type: 'figure', id: 'wave', kind: 'wave', wide: true, height: 'h-[36rem]', title: 'What it looks like',
      label: 'The computed wave: its samples on the plane, what carries the message over time, and its spectrum with the width that holds 99 % of the power',
      controls: [...uses.filter((u) => !/^(?:carriers|precoded|hopping)$/.test(kind)).map((u) => ({ name: u, ...CONTROL[u](kind, value) })),
        { type: 'range', name: 'snr', label: 'Signal to noise', min: 0, max: 60, step: 1, value: 40, unit: ' dB' }],
      readouts: [{ name: 'occupied', value: measures(r.wave, hertz).occupied, label: hertz ? 'the width that holds 99 % of the power' : WIDTH[unit] },
        { name: 'crest', value: measures(r.wave, hertz).crest, label: 'how far its strongest moment stands over the mean; 0 is a steady envelope' }],
      props: { wave: { kind, code: number, states, index, bt, roll }, ...(hertz ? { hertz } : {}), ...(hertz && width && typeof width.value === 'number' ? { channel: width.value } : {}),
        labels: { ...AXES[unit], frequency_word: 'frequency', envelope: 'envelope', phase: 'phase, °', inphase: 'in-phase part', channel: width && width.key === 'bandwidth' ? 'bandwidth' : 'channel' } },
      source: 'native/waves/lib.rs',
      caption: `Computed in your browser from this record; the message is invented and nothing is transmitted.${said.join('')}` }];
  }

  /** What the page is, before its parts: only what the record itself says, and how much stands behind it. */
  function abstract(r) {
    const computed = r.facts.filter((f) => f.law).length;
    const counts = [`Sources cited: ${references(r).length}.`, `Facts: ${r.facts.length}, of them computed: ${computed}.`, `Questions left open: ${(r.gaps || []).length}.`];
    return { type: 'prose', id: 'abstract', anchor: true, wide: true, title: 'Abstract', html: `<p>${esc(r.summary.en)}</p><p>${counts.map((c) => `<span>${c}</span>`).join(' ')}</p>` };
  }

  /** The formulas, numbered and drawn as mathematics; each with what it says and where it is written. */
  const equations = (r, refs) => ({ type: 'prose', id: 'equations', anchor: true, wide: true, title: 'What it obeys', source: r.file,
    html: r.formulas.map((f, i) => `${equation(tex(f.text), String(i + 1), i + 1, r.file, 'rounded-base focus:ring-2 focus:ring-brand')}<p>${esc(f.meaning.en)} ${mark(refs, f.cite, true)}</p>`).join('') });

  /** Every value a law gave: the law, what it was given and what came out. */
  function derivations(e, ctx) {
    const r = e.data;
    const { laws: all, vocabulary } = ctx.data.knowledge;
    const value = (key) => { const f = r.facts.find((x) => x.key === key); return f && `<p>${esc(vocabulary[key].label.en)}: ${measured(f.value, vocabulary[key].unit)}</p>`; };
    const rows = r.facts.filter((f) => f.law).map((f) => [cell(esc(vocabulary[f.key].label.en)), cell(math(all[f.law].formula, f.law)), cell(all[f.law].needs.map(value).join('')),
      cell(measured(f.value, vocabulary[f.key].unit)), cell(alone(ctx, `law:${f.law}`, e.path))]);
    return rows.length ? [{ type: 'table', id: 'derivations', wide: true, title: 'How its computed values come out', source: 'knowledge/laws', columns: ['Property', 'Formula', 'From', 'Value', 'The law'], rows }] : [];
  }

  /** The same record for a program: its file, the operation to try, and the tool an agent calls. */
  function programs(e, ctx) {
    const file = `${ctx.r.site}api/${e.plural}/${e.id}.json`;
    const call = JSON.stringify({ name: 'entity', arguments: { kind: e.kind, id: e.id } });
    const block = (text, label) => `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="${label}"><code>${esc(text)}</code></pre>`;
    return { type: 'prose', id: 'program', anchor: true, wide: true, title: 'From a program', source: 'server/mcp.json',
      html: `<p>Everything on this page is also data, with every quotation and its source.</p><p><a class="${CELL_LINK}" href="${esc(href(ctx.r, operationAt(e), e.path))}">Try it in Swagger UI</a></p>`
        + `${block(`curl ${file}`, 'A request')}<p>An agent asks the MCP server for the same:</p>${block(call, 'A call of the MCP tool')}` };
  }
  const math = (text, where) => `<span translate="no">${mathml(tex(text), where)}</span>`;

  function paper(e, ctx) {
    const r = e.data;
    const { knowledge } = ctx.data;
    const refs = references(r);
    const by = (f) => (f.law ? `computed: ${alone(ctx, `law:${f.law}`, e.path)}` : f.from ? `from its family: ${alone(ctx, f.from, e.path)}` : mark(refs, f.cite, true));
    const row = (f) => {
      const term = knowledge.vocabulary[f.key];
      return [cell(esc(term.label.en)), cell(measured(f.value, term.unit), Array.isArray(f.value) ? f.value[0] : f.value), cell(f.note ? esc(f.note.en) : ''), cell(by(f))];
    };
    const facts = [...r.facts].sort((a, b) => Object.keys(knowledge.vocabulary).indexOf(a.key) - Object.keys(knowledge.vocabulary).indexOf(b.key));
    const specs = [...glance(e, ctx), abstract(r), ...wave(r, ctx)];
    if (r.frequencies) {
      specs.push({ type: 'table', id: 'frequencies', wide: true, title: 'Where it is on the air', source: r.file, columns: ['Frequency', 'What is there', 'Reference'],
        rows: r.frequencies.map((f) => [cell(measured(f.from === f.to ? f.from : [f.from, f.to], 'Hz'), f.from), cell(esc(f.what.en)), cell(mark(refs, f.cite, true))]) });
    }
    if (facts.length) specs.push({ type: 'table', id: 'facts', wide: true, title: 'What is known of it', source: r.file, columns: ['Property', 'Value', 'In words', 'Reference'], rows: facts.map(row) });
    if (r.statements) {
      specs.push({ type: 'table', id: 'statements', wide: true, title: 'What the sources say of it', source: r.file, columns: ['What it says', 'Reference'],
        rows: r.statements.map((s) => [cell(esc(s.text.en)), cell(mark(refs, s.cite, true))]) });
    }
    if (r.formulas) specs.push(equations(r, refs));
    specs.push(...derivations(e, ctx));
    if (r.frame) {
      let at = 0; // where a part starts, as long as every part before it has one length
      specs.push({ type: 'table', id: 'frame', wide: true, title: 'How a frame is laid out', source: r.file, columns: ['Bits', 'Width', 'Part', 'Reference'],
        rows: r.frame.map((f) => {
          const from = at;
          const varies = Array.isArray(f.bits);
          at = varies || at === null ? null : at + f.bits;
          return [cell(from === null ? '' : varies ? `${from}–` : f.bits === 1 ? `${from}` : `${from}–${at - 1}`, from ?? ''), cell(varies ? f.bits.join('–') : String(f.bits)), cell(esc(f.name.en)), cell(mark(refs, f.cite, true))];
        }) });
    }
    if (r.recognise) specs.push({ type: 'prose', id: 'recognise', title: 'How to tell it on the screen', html: `<p>${esc(r.recognise.en)}</p>${r.recognise.source ? `<p>${mark(refs, r.recognise, null, CELL_LINK)}</p>` : ''}` });
    if (r.gaps) specs.push({ type: 'prose', id: 'gaps', title: 'Limits: what is not settled here', html: list(r.gaps.map((g) => esc(g.en))) });
    if (refs.length) specs.push({ type: 'prose', id: 'references', wide: true, title: 'References', html: `<ol class="list-decimal space-y-3 ps-5">${refs.map((id, i) => {
      const s = knowledge.sources[id];
      const said = cites(r).filter((c) => c.source === id);
      return `<li id="ref-${i + 1}" class="scroll-mt-24">${alone(ctx, `source:${id}`, e.path)}<p class="m-0 text-sm" translate="no">${esc([s.publisher, s.edition, s.year].filter(Boolean).join(', '))}</p>
        <ul class="mt-1 space-y-1 text-sm" lang="en" translate="no">${[...new Map(said.map((c) => [c.at + c.quote, c])).values()].map((c) => `<li>${esc(c.at)}: <q>${esc(c.quote)}</q></li>`).join('')}</ul></li>`; }).join('')}</ol>` });
    specs.push(programs(e, ctx), script(ctx, r.file));
    return [{ ...specs[0], items: [...specs[0].items, ['In it', contents(specs.slice(1))]] }, ...specs.slice(1), ...related(ctx, e, TITLES)];
  }
  const script = (ctx, file) => ({ type: 'prose', id: 'record', wide: true, title: 'The record, whole', source: file,
    html: `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="${file}"><code>${esc(readFileSync(join(ctx.root, file), 'utf8').trim())}</code></pre>` });

  return {
    modulation: paper,
    signal: paper,
    law(e, ctx) {
      const l = e.data;
      const label = (k) => esc(ctx.data.knowledge.vocabulary[k].label.en);
      const uses = ctx.data.knowledge.records.flatMap((r) => r.facts.filter((f) => f.law === l.id).map((f) => [r, f]));
      return [{ type: 'facts', id: 'facts', title: 'The law', source: `knowledge/laws/${l.id}.rhai`, items: [
        ['Formula', math(l.formula, l.id)], ['From', l.needs.map((k) => `<p>${label(k)}</p>`).join('')], ['It gives', label(l.gives)],
        ['A stated value may differ by', `${l.within * 100} %`], ['Why it holds', esc(l.why.en)]] },
      ...(uses.length ? [{ type: 'table', id: 'computed', wide: true, title: 'What it computed', source: FILE, columns: ['Of', 'Value'],
        rows: uses.map(([r, f]) => [cell(r.depth ? alone(ctx, `${r.kind}:${r.id}`, e.path) : esc(r.name.en), r.name.en), cell(measured(f.value, ctx.data.knowledge.vocabulary[l.gives].unit), f.value)]) }] : []),
      programs(e, ctx), script(ctx, `knowledge/laws/${l.id}.rhai`), ...related(ctx, e, TITLES)];
    },
    source(e, ctx) {
      const s = e.data;
      const rests = ctx.data.knowledge.records.filter((r) => r.depth > 0).flatMap((r) => cites(r).filter((c) => c.source === s.id).map((c) => [r, c]));
      return [{ type: 'facts', id: 'facts', title: 'The source', source: FILE, items: [['Title', `<span translate="no">${ext(s.url, s.title, CELL_LINK)}</span>`],
        ['Publisher', `<span translate="no">${esc(s.publisher)}</span>`], ...(s.edition ? [['Edition', `<span translate="no">${esc(s.edition)}</span>`]] : []), ...(s.year ? [['Year', String(s.year)]] : []), ['Kind of source', esc(s.kind)]] },
      { type: 'table', id: 'rests', wide: true, title: 'What rests on it', source: FILE, columns: ['Of', 'Place', 'Its words'],
        rows: rests.map(([r, c]) => [cell(alone(ctx, `${r.kind}:${r.id}`, e.path), r.name.en), cell(`<span translate="no">${esc(c.at)}</span>`), cell(`<q translate="no" lang="en">${esc(c.quote)}</q>`)]) },
      programs(e, ctx), ...related(ctx, e, TITLES)];
    },
  };
}

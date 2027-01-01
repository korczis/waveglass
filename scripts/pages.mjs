// The entity pages and what is derived with them (rule project.every-entity-has-a-page): one static
// page per entity of scripts/routes.mjs and one catalogue per kind, each a list of component specs
// (scripts/components.mjs); then sitemap.xml, robots.txt, llms.txt, the search index, and the
// static JSON API with its OpenAPI document, all from the same routes. scripts/build.mjs calls
// writeSite(); brokenLinks() is the link check test/entities.test.mjs runs over dist/.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { CELL_LINK, LINK, badgeClass, pageModel, placeOf, repoUrl, prose } from './components.mjs';
import { moduleSpecs } from './module-pages.mjs';
import { manifest } from './modules.mjs';
import { files as labFiles, labSpec, used } from './labs.mjs';
import { citations, parts, works } from './papers.mjs';
import { PRE, articleSpecs, guideMarkdown, guideSpecs } from './guide-render.mjs';
import { audiences } from './guides.mjs';
import { paperSpecs } from './families.mjs';
import { sequenceSpecs } from './sequence.mjs';
import { cited, knowledgeSpecs, operationAt, radioTag } from './knowledge.mjs';
import { prefix } from './i18n.mjs';
import { beside } from './listed.mjs';
import { esc, href, inLanguage, link, modeOf, slug, stationMode } from './routes.mjs';
import { mhz, referenceSpecs } from './reference.mjs';
import { API_PATH, alternates, notFoundModel } from './shell.mjs';
import { burstSvg } from './waveform.mjs';
import { address, quick, shortcuts } from './ways.mjs';
import { keyed, proves } from './protocol-air.mjs';
import { span } from './protocol-contract.mjs';

const LABELS = { tested: 'Tested', documented: 'Documented', enforced: 'Enforced', landing: 'Landing',
  deployed: 'Deployed', explained: 'Explained', ui: 'UI', api_mcp: 'API + MCP' };
const khz = (hz) => `${hz / 1000} kHz`;
const code = (s) => `<code>${esc(s)}</code>`;
const ext = (url, text, cls = LINK) => `<a class="${cls}" href="${esc(url)}">${esc(text)}</a>`;
/** An entity's link that stands alone (a cell, a fact): a 44 px target. */
const alone = (ctx, key, from) => link(ctx.r, key, from, { cls: CELL_LINK });
const cell = (html, sort = html) => ({ html, sort: String(sort).replace(/<[^>]+>/g, '') });

/** A related group: the entities of `kind` named by `ids`, as linked badges. */
function group(ctx, from, title, kind, ids) {
  return { title, links: ids.map((id) => link(ctx.r, `${kind}:${id}`, from, { cls: badgeClass })) };
}
function related(ctx, e, titles) {
  const groups = Object.entries(e.relations).filter(([, ids]) => ids.length)
    .map(([kind, ids]) => group(ctx, e.path, titles[kind], kind, ids));
  return groups.length ? [{ type: 'related', id: 'related', title: 'Connected to', groups }] : [];
}
const TITLES = { guide: 'Explained in', paper: 'The paper of its family', station: 'Stations', band: 'Bands', protocol: 'Device protocols', mode: 'Modes', stage: 'DSP stages', feature: 'Features',
  modulation: 'Modulations', signal: 'Signals', law: 'Laws', source: 'Sources', tool: 'MCP tools', operation: 'HTTP API operations', driver: 'Drivers', example: 'Examples', module: 'Modules', decision: 'Decisions' };

/** What a document of the repository, or a section of it, tells a reader. */
export const READ = {
  'docs/reference.md#commands': 'The reference: every command', 'docs/reference.md#http': 'The reference: HTTP', 'docs/reference.md#tools-for-agents': 'The reference: tools for agents',
  'docs/reference.md#radios-and-devices': 'The reference: radios and devices', 'docs/reference.md#receivers': 'The reference: receivers', 'docs/reference.md#scripts': 'The reference: scripts',
  'bands/README.md': 'What a band can say', 'profiles/README.md': 'How a receiver is written', 'protocols/README.md': 'How a device protocol is written', '.ai/repo/features/README.md': 'How a feature is recorded',
};
/** Where a reader of each kind learns more than its pages say; an example names its own. */
export const MORE = { tool: ['docs/reference.md#tools-for-agents'], operation: ['docs/reference.md#http'], driver: ['docs/reference.md#radios-and-devices'],
  mode: ['docs/reference.md#receivers', 'profiles/README.md'], protocol: ['protocols/README.md'], band: ['bands/README.md'], feature: ['.ai/repo/features/README.md'], example: ['docs/reference.md#scripts'] };
const reads = (ctx, files) => files.map((f) => { const [file, at] = f.split('#'); return ext(`${repoUrl(ctx, file)}${at ? `#${at}` : ''}`, READ[f], CELL_LINK); }).join(' ');
/** A page's specs with where to read more, in the first of its lists of facts. */
function withMore(e, ctx, specs) {
  const files = e.data.more ? [e.data.more] : MORE[e.kind];
  const first = specs.findIndex((s) => s.type === 'facts');
  return files ? specs.map((s, i) => (i === first ? { ...s, items: [...s.items, ['Read more', `<span class="flex flex-wrap gap-x-6">${reads(ctx, files)}</span>`]] } : s)) : specs;
}

/** What a repository says of itself in its own words, which no translation touches: a path, a test's name. */
const own = (html) => `<span translate="no" lang="en">${html}</span>`;
const place = (ctx, file, line) => own(ext(repoUrl(ctx, file, line), `${file}${line ? `:${line}` : ''}`, CELL_LINK));
const block = (text, label) => `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="${esc(label)}"><code>${esc(text)}</code></pre>`;

/** A module by its page; a lab of an article has none, and is read in the repository. */
const codeAt = (ctx, file, from) => { const at = placeOf(ctx, file, from); return at ? `<a class="${CELL_LINK}" href="${esc(at.href)}">${esc(file)}</a>` : ext(repoUrl(ctx, file), file, CELL_LINK); };

/** What the code of an entity is tested with and what of it is proven (scripts/held.mjs), and apart from it the same of the labs its article
 *  holds. Each test and proof says what it is about in its own file's words. */
function provenBy(e, ctx) {
  const said = (file, about) => cell(`${place(ctx, file)}<p class="text-sm">${own(prose(about))}</p>`, file);
  const modules = (id, title, held) => (held ? [{ type: 'table', id, wide: true, title, source: 'proofs/registry.json', columns: ['Module', 'Test, and what it is about', 'Benchmark', 'Lean proof, and what it is about'],
    rows: held.map((h) => [cell(own(codeAt(ctx, h.module, e.path)), h.module), said(h.test, h.testAbout), cell(place(ctx, h.bench), h.bench), h.proof ? said(h.proof, h.proofAbout) : cell(prose(h.none))]) }] : []);
  const list = (p) => `<details><summary class="${CELL_LINK} cursor-pointer">${p.theorems.length === p.all ? `Theorems, all of the file: ${p.all}` : `Theorems about these modules: ${p.theorems.length} of the ${p.all} of the file`}</summary><ul>${p.theorems.map((x) => `<li>${own(ext(repoUrl(ctx, p.file, x.line), x.name, `${CELL_LINK} break-all`))}</li>`).join('')}</ul></details>`;
  const proofs = (id, title, all) => (all ? [{ type: 'table', id, wide: true, title, source: 'proofs', columns: ['Lean file, in its own words and with its limits', 'Theorems'],
    rows: all.map((p) => [cell(`${place(ctx, p.file)}<div class="space-y-2 font-normal text-body wrap-anywhere">${p.says.map((x) => `<p>${own(prose(x))}</p>`).join('')}</div>`, p.file), cell(list(p), String(p.theorems.length).padStart(4, '0'))]) }] : []);
  const x = e.data;
  return [...modules('proven', 'How its code is tested and proven', x.proven), ...proofs('theorems', 'What is proven, and what is not', x.proofs),
    ...modules('labs-proven', 'The labs of the article: models beside the receiver, not its code', x.labs), ...proofs('labs-theorems', 'What is proven of the labs', x.labProofs)];
}

/** Whether a protocol ever met a real device: how it read the recordings other people made of one, or that there was
 *  none (protocols/captures.json, counts alone). */
function tried(ctx, p) {
  const m = JSON.parse(readFileSync(join(ctx.root, 'protocols/captures.json'), 'utf8')).protocols[p.id];
  const recorded = !m ? [['Recordings of a real one', 'none was at hand']]
    : [['Recordings of a real one', `${m.recordings}, all made by other people`], ['Read right', `${m.right} of ${m.recordings}`],
      ...(m.open ? [['Left open, as another device sends the same', String(m.open)]] : []),
      ...(m.wrong ? [['Read, but not as published', String(m.wrong)]] : []),
      ...(m.recordings > m.right + m.open + m.wrong ? [['Not read', String(m.recordings - m.right - m.open - m.wrong)]] : []),
      ['What that shows', 'that the record fits them: its fields were found in the same recordings']];
  return { type: 'facts', id: 'tried', title: 'Tried on a real device', source: 'protocols/captures.json',
    items: [...recorded, ['Heard live by a radio of ours', 'never yet, as far as is noted here']] };
}

/** The chart of every station's level, the one in focus highlighted; every bar links to its page. */
function stationChart(ctx, from, focus) {
  const st = ctx.r.kinds.find((k) => k.kind === 'station').entities;
  return { type: 'chart', id: 'station-levels', wide: true, title: 'Every station\'s level',
    label: `Bar chart: the level in dBFS of each of the ${st.length} invented stations, by frequency`,
    caption: 'Level above full scale of each invented station, in frequency order; a bar opens its page.',
    source: 'sim/stations.json',
    props: { categories: st.map((e) => mhz(e.data.mhz)), yName: 'dBFS', hrefs: st.map((e) => href(ctx.r, e.path, from)),
      highlight: focus ? st.indexOf(focus) : null, series: [{ name: 'Level', values: st.map((e) => e.data.dbfs) }] } };
}
function bandChart(ctx, from, focus) {
  const bands = ctx.r.kinds.find((k) => k.kind === 'band').entities;
  return { type: 'chart', id: 'band-centres', wide: true, title: 'Where each band sits',
    label: `Bar chart on a logarithmic axis: the centre frequency of each of the ${bands.length} bands`,
    caption: 'Centre frequency of each band on a logarithmic axis; a bar opens its page.', source: 'server/bands.json',
    props: { categories: bands.map((e) => e.title), yName: 'MHz', log: true, hrefs: bands.map((e) => href(ctx.r, e.path, from)),
      highlight: focus ? bands.indexOf(focus) : null, series: [{ name: 'Centre', values: bands.map((e) => e.data.mhz) }] } };
}
function featureChart(ctx, from) {
  const fs = ctx.r.kinds.find((k) => k.kind === 'feature').entities;
  const cols = Object.keys(LABELS);
  const n = (c, state) => fs.filter((e) => e.data.row.cells[c].state === state).length;
  return { type: 'chart', id: 'feature-existence', wide: true, title: 'The existence matrix, by surface',
    label: `Stacked bar chart: for each of the ${cols.length} surfaces, how many of the ${fs.length} features hold, do not apply, or have a gap`,
    caption: 'How many features hold each surface, declare it not applicable, or leave a gap; a bar opens the matrix.',
    source: 'scripts/existence.mjs',
    props: { categories: cols.map((c) => LABELS[c]), yName: 'features', stack: true,
      hrefs: cols.map(() => `${href(ctx.r, '', from)}#matrix`),
      // status colours, each named in the legend: holds green, not applicable blue, a gap red
      series: [['yes', 'Holds', 2], ['na', 'Not applicable', 0], ['gap', 'Gap', 7]]
        .map(([s, name, slot]) => ({ name, slot, values: cols.map((c) => n(c, s)) })) } };
}

/** What an article holds, each part a link to it. */
function contents(specs) {
  const target = (s) => `#${s.type === 'figure' ? `${s.id}-frame` : s.anchor ? s.id : `${s.id}-title`}`;
  return `<ol class="list-decimal ps-5 lg:columns-2">${specs.map((s) => `<li><a class="${CELL_LINK}" href="${esc(target(s))}">${esc(s.title)}</a></li>`).join('')}</ol>`;
}

/** The specs of an entity's page, the facts first, with the article it may carry behind them. No two parts may share an id. */
function withArticle(e, ctx, [facts, ...rest]) {
  const { article } = e.data;
  if (!article) return [{ ...facts, items: [...facts.items, ...inFamily(e, ctx)] }, ...rest];
  const specs = articleSpecs(e, article, ctx);
  const all = [{ ...facts, items: [...facts.items, ['In it', contents(specs)]] }, ...specs, ...rest].map((s) => ({ ...s, wide: true }));
  const twice = all.map((s) => s.id).find((id, i, ids) => id && ids.indexOf(id) !== i);
  if (twice) throw new Error(`${article.path}: two parts of the page have the id ${twice}; name the section otherwise`);
  return all;
}

const { inFamily, ...PAPERS } = paperSpecs({ alone, articleSpecs, contents, esc, href, link, related, slug, CELL_LINK, TITLES });
const { symbols, ...REFERENCE } = referenceSpecs({ alone, cell, code, esc, href, related, link, prose, PRE, CELL_LINK, TITLES, stationChart, bandChart, stationMode, modeOf, khz });
/** Where a piece of evidence leads: to the page that is about its file, or to its line on GitHub where none is, or where several could be. */
const evidence = (ctx, v, from) => { const at = placeOf(ctx, v.file, from); return at && !at.shared ? at.href : repoUrl(ctx, v.file, v.line); };

// What each kind's page says, as component specs.
const SPECS = {
  ...PAPERS,
  ...REFERENCE,
  ...moduleSpecs({ alone, cell, code, repoUrl, prose, related, LINK, CELL_LINK, TITLES }),
  ...knowledgeSpecs({ alone, cell, code, contents, esc, ext, href, related, repoUrl, LINK, CELL_LINK, PRE, TITLES }),
  guide(e, ctx) {
    const g = e.data;
    const specs = guideSpecs(e, ctx);
    const who = audiences(ctx.root);
    const landing = href(ctx.r, '', e.path);
    return [{ type: 'facts', id: 'facts', title: 'This guide', wide: true, source: g.path, items: [
      ['Written for', `<span class="flex flex-wrap gap-x-6">${g.meta.audience.map((a) => `<a class="${CELL_LINK}" href="${esc(`${landing}#start-${a}`)}">${esc(who.find((x) => x.id === a).title)}</a>`).join(' ')}</span>`],
      ['In it', contents(specs)],
      ['It explains', `${Object.values(e.relations).flat().length} pages of this site, each linked where the text names it and listed below`]] },
    ...specs, ...related(ctx, e, { ...TITLES, guide: 'The other guides' }).map((s) => ({ ...s, wide: true }))];
  },
  protocol(e, ctx) {
    const p = e.data;
    const told = (f) => ctx.data.meanings[f.name];
    const whole = [tried(ctx, p), { type: 'prose', id: 'script', wide: true, title: 'The record, whole', source: `protocols/${p.id}.rhai`,
      html: `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="protocols/${p.id}.rhai"><code>${esc(readFileSync(join(ctx.root, `protocols/${p.id}.rhai`), 'utf8').trim())}</code></pre>` },
    { type: 'prose', id: 'sources', title: 'Where the facts come from', html: `<ul class="space-y-1">${p.sources.map((u) => `<li><a class="${CELL_LINK}" href="${esc(u)}" translate="no">${esc(new URL(u).hostname)}</a></li>`).join('')}</ul>` },
    ...provenBy(e, ctx), ...related(ctx, e, TITLES)];
    if (p.radio.kind === 'mode-s') {
      // the standard's own keying: algoglyph's receiver reads it, so the page tells what it reads
      const senders = [...new Set(p.example.frames.map((x) => x.slice(2, 8)))];
      return withArticle(e, ctx, [{ type: 'facts', id: 'facts', title: 'On the air', source: `protocols/${p.id}.rhai`, items: [
        ['Frequency', mhz(p.radio.mhz)], ['Keying', 'pulses of half a microsecond, a bit a microsecond (PPM)'],
        ['A frame', `${p.example.frames[0].length * 4} bits, the last 24 of them its parity`], ['What proves a reading', 'the parity of the frame'],
        ['Read by', 'the Mode S receiver of algoglyph, in this browser and on the server']] },
      { type: 'table', id: 'fields', title: 'What the messages say', source: 'server/kinds.json', columns: ['Field', 'Unit', 'In the example', 'Privacy'],
        rows: p.fields.map((f) => [cell(told(f).label), cell(told(f).unit || ''), cell(told(f).personal ? '' : String(p.example.values[f.name])), cell(told(f).personal ? 'personal: it tells one device from another' : '')]) },
      { type: 'stats', title: 'The example', items: [{ value: senders.length, label: 'invented aircraft' }, { value: p.example.frames.length, label: 'messages' }] },
      ...whole]);
    }
    const bitsOf = (f) => f.fixed.toString(2).padStart(f.bits, '0');
    let at = 0;
    const rows = p.fields.map((f) => {
      const from = at;
      at += f.bits;
      const k = f.name && told(f);
      const range = !k ? '' : 'max' in f ? `${f.min} to ${f.max} ${k.unit}` : k.type === 'boolean' ? 'yes or no' : f.only ? f.only.join(', ') : `${f.add || 0} to ${(f.digits || f.of ? span(f)[1] : 2 ** f.bits - 1) + (f.add || 0)}`;
      return [cell(f.bits === 1 ? `${from}` : `${from}–${at - 1}`, from), cell(String(f.bits)), cell(k ? k.label : f.check ? 'Check' : f.spare ? 'Not known' : 'Constant'),
        cell(k ? range : f.check ? 'made of the other bits' : f.spare ? '' : f.of ? f.of.map((v) => code(bitsOf({ ...f, fixed: v }))).join(', ') : code(bitsOf(f))), cell(k && k.personal ? 'personal: it tells one device from another' : '')];
    });
    const controls = p.fields.filter((f) => f.name).map((f) => {
      const k = told(f);
      const value = p.example.values[f.name];
      if (k.type === 'boolean') return { type: 'checkbox', name: f.name, label: k.label, value };
      if (f.only) return { type: 'radio', name: f.name, label: k.label, options: f.only.map((v) => [String(v), String(v)]), value: String(value) };
      const [low, high] = span(f);
      const real = (raw) => { const v = (raw + (f.add || 0)) * (f.scale || 1); return Math.round((f.fahrenheit ? (v - 32) / 1.8 : v) * 1e6) / 1e6; };
      return { type: 'range', name: f.name, label: k.label, min: Math.max(f.min ?? -Infinity, real(low)), max: Math.min(f.max ?? Infinity, real(high)),
        step: f.scale || 1, value, unit: k.unit ? ` ${k.unit}` : '' };
    });
    return withArticle(e, ctx, [{ type: 'facts', id: 'facts', title: 'On the air', source: `protocols/${p.id}.rhai`, items: [
      ['Frequency', mhz(p.radio.mhz)], ['Keying', 'the carrier is switched on and off (OOK)'],
      ...keyed(p),
      ['A frame', p.frame.repeats === 1 ? `${p.frame.bits} bits, sent once` : `${p.frame.bits} bits, sent ${p.frame.repeats} times in a row`],
      ['What proves a reading', proves(p.checks)],
      ...(p.rivals ? [['Can be taken for', `<div class="flex flex-wrap gap-x-4">${p.rivals.map((id) => alone(ctx, `protocol:${id}`, e.path)).join('')}</div>`],
        ['When both read it', 'the one whose checks hold over eight bits or more is taken; where nothing decides, the burst is counted as ambiguous and changes no device']] : []),
      ...(p.device ? [['The same device also sends', `<div class="flex flex-wrap gap-x-4">${ctx.data.protocols.filter((x) => x.device === p.device && x.id !== p.id).map((x) => alone(ctx, `protocol:${x.id}`, e.path)).join('')}</div>`]] : []),
      ...(p.models ? [['Sold as', p.models.map((m) => `<span translate="no">${esc(m)}</span>`).join(', ')]] : [])] },
    { type: 'table', id: 'fields', title: 'What the bits hold', source: 'server/kinds.json', columns: ['Bits', 'Width', 'Field', 'Range', 'Privacy'], rows },
    { type: 'figure', id: 'frame', kind: 'frame', wide: true, height: 'h-72', title: 'Send a frame and read it back',
      label: 'The first row of the burst: when the carrier is on and off, with the field each part belongs to',
      // the burst the record describes, drawn at build time from its own runs so a reader without
      // JavaScript (and a crawler) sees the waveform; src/entity.js replaces it with the live figure
      burst: burstSvg(p.example.runs, { width: 720, height: 160 }),
      controls: [...controls,
        { type: 'range', name: 'clock', label: 'Clock of the transmitter', min: -40, max: 40, step: 1, value: 0, unit: ' %' },
        { type: 'range', name: 'lost', label: 'Rows damaged on the way', min: 0, max: p.frame.repeats, step: 1, value: 0, unit: '' }],
      readouts: [{ name: 'raw', label: 'the frame, in hexadecimal', value: p.example.raw }, { name: 'rows', label: 'equal rows received', value: String(p.frame.repeats) },
        { name: 'reading', label: 'what the receiver reads', value: 'move a control to try it', wide: true }],
      props: { record: JSON.stringify({ id: p.id, line: p.line, frame: p.frame, checks: p.checks, fields: p.fields }), names: Object.fromEntries(p.fields.filter((f) => f.name)
        .map((f) => [f.name, { label: told(f).label, ...(told(f).unit ? { unit: told(f).unit } : {}) }])) },
      source: 'native/rhai/protocol/mod.rs',
      caption: 'Computed in your browser by the decoder every protocol shares. It draws the frame a receiver would hear; nothing is transmitted. The settings live in the address.' },
    ...whole]);
  },
  mode(e, ctx) {
    const m = e.data;
    const stages = ctx.r.kinds.find((k) => k.kind === 'stage').entities.filter((s) => e.relations.stage.includes(s.id));
    const unit = (v, p) => (typeof v === 'boolean' ? (v ? 'on' : 'off') : p.unit === 'Hz' ? khz(v) : `${v}${p.unit ? ` ${p.unit}` : ''}`);
    const takes = (p) => (p.values ? p.values.map((v) => unit(v, p)).join(', ') : typeof p.default === 'boolean' ? 'on, off' : `${unit(p.min, p)} to ${unit(p.max, p)}, in steps of ${unit(p.step, p)}`);
    const { stage, ...others } = e.relations; // its stages are the table
    return withArticle(e, ctx, [{ type: 'facts', id: 'facts', title: 'The profile', source: manifest(m), items: [
      ['Name', esc(m.label)], ['What it is for', esc(m.about)], ['Profile', code(m.id_full)], ['Version', esc(m.version)], ['Gives', esc(m.gives.join(', '))],
      ['Blocks', m.order.map((n) => code(m.compose[n].block)).join(', ')],
      ['In the address', `${code(`m=${m.name}`)}${m.width ? `, the width as ${code('bw=')} kHz` : ''}`]] },
    ...(Object.keys(m.parameters).length ? [{ type: 'table', id: 'mode-parameters', wide: true, title: 'What a listener can set',
      source: `native/profile/${Object.values(m.compose).some((n) => n.block.startsWith('waveglass.block.algoglyph.')) ? 'live' : 'blocks'}.json`, // algoglyph's own list, or the blocks declared here
      columns: ['Parameter', 'Takes', 'Starts at', 'What it does'],
      rows: Object.entries(m.parameters).map(([k, p]) => [cell(`${esc(p.label)} ${code(k)}`), cell(esc(takes(p))), cell(esc(unit(p.default, p))), cell(esc(p.help))]) }] : []),
    ...symbols(m), ...sequenceSpecs(m),
    { type: 'stats', title: 'In numbers', items: [{ value: stages.length, label: 'DSP stages' },
      { value: e.relations.station.length, label: 'invented stations' }, { value: e.relations.band.length, label: 'bands' }] },
    { type: 'table', id: 'mode-stages', wide: true, title: 'The stages a sample meets in this mode', source: 'server/dsp-chain.json',
      columns: ['Stage', 'Part', 'What it does'],
      rows: stages.map((s) => [cell(alone(ctx, s.key, e.path)), cell(esc(s.data.part)), cell(prose(s.data.does))]) },
    ...related(ctx, { ...e, relations: others }, TITLES)]);
  },
  stage(e, ctx) {
    const s = e.data;
    const all = ctx.r.kinds.find((k) => k.kind === 'stage').entities;
    const plate = s.plate.url ? ext(s.plate.url, s.plate.title, CELL_LINK)
      : s.plate.id ? `${esc(s.plate.title)} (${code(s.plate.id)}), ${esc(s.plate.status)} in algoglyph` : 'no algoglyph plate yet';
    return withArticle(e, ctx, [{ type: 'facts', id: 'facts', title: 'The stage', source: 'server/dsp-chain.json', items: [
      ['Order', `${all.indexOf(e) + 1} of ${all.length}`], ['Part', esc(s.part)],
      ['Modes', s.modes ? s.modes.map((m) => link(ctx.r, `mode:${m}`, e.path)).join(', ') : 'every mode'],
      ['What it does', prose(s.does)], ['algoglyph plate', plate]] },
    ...provenBy(e, ctx), ...related(ctx, e, TITLES)]);
  },
  feature(e, ctx) {
    const f = e.data;
    const sec = (name) => (new RegExp(`\\n## ${name}\\n\\n([\\s\\S]*?)(?=\\n## |$)`).exec(f.body) || [, ''])[1].trim();
    const cells = Object.entries(f.row.cells);
    return [{ type: 'facts', id: 'facts', title: 'The feature', source: f.path, items: [
      ['Title', esc(f.meta.title)], ['Headline', prose(f.meta.headline)], ['Summary', prose(f.meta.summary)],
      ['Status', esc(f.meta.status)], ['Governed by', (f.meta.rules || []).map(code).join(', ')]] },
    { type: 'prose', id: 'what', title: 'What it does, and what it does not',
      html: `<p>${prose(sec('What it does'))}</p><p>${prose(sec('What it does not do'))}</p>` },
    { type: 'table', id: 'feature-evidence', wide: true, title: 'Its row of the existence matrix', source: 'scripts/existence.mjs',
      columns: ['Surface', 'State', 'Evidence'],
      rows: cells.map(([c, x]) => [cell(LABELS[c]), cell(x.state),
        cell(x.state === 'na' ? esc(`not applicable: ${x.reason}`) : `<ul class="space-y-1">${x.evidence.map((v) => `<li>${v.file === 'index.html'
          ? ext(`${href(ctx.r, '', e.path)}${v.text}`, v.text, CELL_LINK)
          : `<span translate="no" lang="en">${ext(evidence(ctx, v, e.path), `${v.file}${v.line ? `:${v.line}` : ''}: ${v.text}`, CELL_LINK)}</span>`}</li>`).join('')}</ul>`)]) },
    ...provenBy(e, ctx), ...related(ctx, e, TITLES)];
  },
  example(e, ctx) {
    const x = e.data;
    return [{ type: 'facts', id: 'facts', title: 'The example', wide: true, source: x.path, items: [
      ['What it shows', x.about.map((p) => `<p>${prose(p)}</p>`).join('')], ['What it is', x.sort],
      ...(x.label ? [['Its name', `<span translate="no">${esc(x.label)}</span>`]] : []), ['File', place(ctx, x.path)]] },
    ...(x.values ? [{ type: 'table', id: 'values', wide: true, title: 'What it says', source: 'server/jobs.json', columns: ['Value', 'Name in the file', 'Here'],
      rows: x.values.map((v) => [cell(esc(v.name)), cell(code(v.at)), cell(v.word ? esc(v.value) : own(esc(v.value)))]) }] : []),
    { type: 'prose', id: 'run', wide: true, title: 'How to use it', html: `<ol>${x.run.map((s) => `<li><p>${prose(s.does)}</p>${s.names ? `<p>${own(s.names.map(code).join(', '))}</p>` : ''}${s.command ? block(s.command, 'A command') : ''}</li>`).join('')}</ol>` },
    { type: 'prose', id: 'source', wide: true, title: 'The source, whole', html: x.files.map((f) => `<p>${place(ctx, f.file)}</p>${block(f.text.trim(), f.file)}`).join('') },
    { type: 'table', id: 'tests', wide: true, title: 'What tests it', columns: ['Where', 'Name'], rows: x.tests.map((t) => [cell(place(ctx, t.file, t.line), t.file), cell(own(esc(t.name)))]) },
    ...related(ctx, e, TITLES)];
  },
};

// The actions of an entity page: into the radio with its own query, and the entity's API file.
function actions(e, ctx) {
  const out = [];
  if (e.app) out.push({ href: href(ctx.r, e.app, e.path), label: e.kind === 'station' && e.relations.mode.length ? 'Listen in the radio' : 'Open it in the radio' });
  if (e.kind === 'stage' && e.data.plate.url) out.push({ href: e.data.plate.url, label: 'The algoglyph plate' });
  if (e.kind === 'feature' && !e.app) out.push({ href: `${href(ctx.r, '', e.path)}#matrix`, label: 'See it in the matrix' });
  out.push({ href: href(ctx.r, `api/${e.plural}/${e.id}.json`, e.path), label: 'As JSON' }, { href: href(ctx.r, operationAt(e), e.path), label: 'Try the API' });
  return out;
}

// how far a record's name stands in, by how deep it lies in its tree
const INDENT = [, , 'ps-4', 'ps-8', 'ps-12', 'ps-16'];

/** A catalogue's table: the title linked, then the kind's row. */
function catalogueSpecs(k, ctx) {
  const cols = Object.keys(k.entities[0].row);
  const specs = [{ type: 'stats', title: 'In numbers', items: [{ value: k.count, label: k.title.toLowerCase() },
    ...(k.entities.some((e) => e.app) ? [{ value: k.entities.filter((e) => e.app).length, label: 'open in the radio' }] : [])] },
  { type: 'prose', id: 'about', title: 'Where they come from', html: `<p>${esc(k.about)}</p><p>Derived at build time from `
    + `<span translate="no">${code(k.source)}</span>; each has its own page, and the same data is served as `
    + `<a class="${LINK}" href="${esc(href(ctx.r, `api/${k.plural}.json`, k.path))}">api/${esc(k.plural)}.json</a>.</p>${MORE[k.kind] ? `<p>${reads(ctx, MORE[k.kind])}</p>` : ''}` },
  { type: 'table', id: `${k.plural}-table`, wide: true, title: `Every one of the ${k.title.toLowerCase()}`, source: k.source,
    columns: ['Name', ...(k.says ? [k.says] : []), ...cols.map((c) => c.replace(/_/g, ' '))],
    rows: k.entities.map((e) => [cell(INDENT[e.data.depth || 0] ? `<div class="${INDENT[e.data.depth]}">${alone(ctx, e.key, k.path)}</div>` : alone(ctx, e.key, k.path), e.title), ...(k.says ? [cell(prose(e.summary), e.summary)] : []),
      ...cols.map((c) => { if (c === 'family' && e.row.family) return cell(alone(ctx, `${k.kind}:${e.row.family}`, k.path)); const v = e.row[c] === null ? '' : e.row[c]; return cell(k.kept.includes(c) ? `<span translate="no">${esc(String(v))}</span>` : esc(String(v)), v); })]) }];
  const chart = { station: stationChart, band: bandChart, feature: featureChart }[k.kind];
  if (chart) specs.push(chart(ctx, k.path, null));
  return specs;
}

/** The article an entity's page carries: a guide is one, a DSP stage, a mode and a protocol may have one. */
const articleOf = (e) => (e.kind === 'guide' ? e.data : e.data.article);

/** The entity as the JSON API serves it: a feature's record and matrix row, an article's Markdown filled in. */
function record(e, r, ctx) {
  const a = articleOf(e);
  const read = a && { sections: a.sections, labs: parts(a.body).labs.map((id) => labSpec(id, a.path)), markdown: guideMarkdown(a, ctx) };
  const data = e.kind === 'feature'
    ? { meta: e.data.meta, existence: Object.fromEntries(Object.entries(e.data.row.cells).map(([c, x]) => [c, x.state])), proven: e.data.proven || [], proofs: e.data.proofs || [] }
    : e.kind === 'guide' ? { meta: e.data.meta, ...read } : { ...e.data, ...(a && { article: undefined, ...read }) };
  return { kind: e.kind, id: e.id, title: e.title, summary: e.summary, page: href(r, e.path, null),
    app: e.app ? r.site + e.app : null, source: e.source, facts: e.row, data,
    relations: Object.fromEntries(Object.entries(e.relations).map(([k, ids]) => [k, ids.map((id) => {
      const t = r.byKey.get(`${k}:${id}`);
      return { id, title: t.title, page: href(r, t.path, null), api: `${r.site}api/${t.plural}/${t.id}.json` };
    })])),
    prev: e.prev, next: e.next };
}

/** An entity's schema.org type: an article is a TechArticle, a guide with its readers; every other entity is a DefinedTerm. */
function ld(e, ctx) {
  const a = articleOf(e);
  if (e.kind === 'modulation' || e.kind === 'signal') return { ldType: 'TechArticle', ld: { headline: (ctx.t || String)(e.title), inLanguage: ctx.r.lang, citation: cited(e.data, ctx.data.knowledge) } };
  if (!a) return { ldType: 'DefinedTerm' };
  const who = audiences(ctx.root);
  const { t = (x) => x } = ctx;
  const { cites } = parts(a.body);
  return { ldType: 'TechArticle', ld: { ...(cites.length ? { citation: citations(cites, works(ctx.root)) } : {}), headline: t(e.title), inLanguage: ctx.r.lang, articleSection: a.sections.map(t),
    ...(e.kind === 'guide' && { audience: { '@type': 'Audience', audienceType: e.data.meta.audience.map((a) => t(who.find((x) => x.id === a).title)).join(', ') } }) } };
}

/** The static API, described. */
export function openapi(r) {
  const entity = { type: 'object', required: ['kind', 'id', 'title', 'summary', 'page', 'facts', 'relations'],
    properties: { kind: { type: 'string' }, id: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' },
      page: { type: 'string', format: 'uri' }, app: { type: ['string', 'null'], format: 'uri' }, source: { type: 'string' },
      facts: { type: 'object' }, data: { type: 'object' }, relations: { type: 'object' } } };
  const paths = { '/api/index.json': { get: { operationId: 'kinds', tags: ['kinds'], summary: 'Every kind of entity, with its count and its files',
    responses: { 200: { description: 'the kinds', content: { 'application/json': { schema: { type: 'object' } } } } } } } };
  for (const k of r.kinds) {
    paths[`/api/${k.plural}.json`] = { get: { operationId: `list-${k.plural}`, tags: [k.plural], summary: `Every one of the ${k.title.toLowerCase()} (from ${k.source})`,
      responses: { 200: { description: `the ${k.count} ${k.title.toLowerCase()}`, content: { 'application/json': { schema: { type: 'object' } } } } } } };
    paths[`/api/${k.plural}/{id}.json`] = { get: { operationId: `get-${k.kind}`, tags: [k.plural], summary: `One of the ${k.title.toLowerCase()}`,
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', enum: k.entities.map((e) => e.id) }, example: k.entities[0].id }],
      responses: { 200: { description: 'the entity', content: { 'application/json': { schema: { $ref: '#/components/schemas/Entity' } } } } } } };
  }
  return { openapi: '3.1.0', info: { title: 'waveglass entities', version: '1',
    summary: 'Every entity waveglass\'s data holds, as static JSON files on GitHub Pages: the same data as the entity pages and the MCP tool entity.' },
  servers: [{ url: r.site.replace(/\/$/, '') }], tags: r.kinds.map((k) => ({ name: k.plural, description: k.about })), paths, components: { schemas: { Entity: entity } } };
}

const write = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const jsonText = (v) => `${JSON.stringify(v, null, 1)}\n`;

/** The radio server's OpenAPI as the site shows it: each operation under its first word, with the name its own page has. */
export function radioApi(openapi) {
  return { ...openapi, paths: Object.fromEntries(Object.entries(openapi.paths).map(([path, ops]) => [path, Object.fromEntries(Object.entries(ops)
    .map(([method, o]) => [method, o.responses ? { ...o, tags: [radioTag(path)], operationId: slug(`${method} ${path}`) } : o]))])) };
}

/** The page of both APIs: Swagger UI over the entities, which answer here, and over the radio's own server. */
export const API = { path: API_PATH, title: 'The API, to try here', about: 'Every entity as JSON and the radio server\'s own HTTP API, in Swagger UI: read an operation, send it and see the answer.' };
function apiModel(ctx) {
  const { r } = ctx;
  const at = (p) => href(r, p, API.path);
  const specs = [['api/openapi.json', 'The entities of this site', 'entities'], ['openapi.json', 'The radio server', 'radio']];
  return pageModel({ ...API, id: 'api', kind: 'api', plural: 'api', ldType: 'WebAPI', ld: { documentation: `${r.site}api/` }, kindTitle: 'waveglass', badge: 'OpenAPI', summary: API.about, description: API.about,
    breadcrumbs: [{ title: 'waveglass', path: '' }, { title: API.title, path: API.path }], prev: null, next: null, actions: specs.map(([p, title]) => ({ href: at(p), label: `${title}: OpenAPI` })),
    specs: [{ type: 'prose', id: 'about', wide: true, title: 'Two APIs', html: '<p>The entities are files of this site, so a request sent from here is answered at once. The radio server runs beside your own radio: '
      + 'its operations can be read here and sent from the Swagger page of that server.</p>' },
    { type: 'explorer', id: 'explorer', wide: true, title: 'Read and try', source: 'server/openapi.json', items: specs.map(([p, title, id], i) => ({ id, href: at(p), title, on: i === 0 })) },
    { type: 'table', id: 'address', wide: true, title: 'What the address of the radio takes', source: 'server/address.json', columns: ['Part', 'For example', 'What it does'],
      rows: address(readFileSync(join(ctx.root, 'server/address.json'), 'utf8')).map((a) => [cell(code(a.key), a.key), cell(code(a.example.includes('=') ? a.example : `${a.key}=${a.example}`)), cell(esc(a.about))]) },
    { type: 'table', id: 'keys', title: 'What its keys do', source: 'src/app.js', columns: ['Key', 'What it does'],
      rows: shortcuts(readFileSync(join(ctx.root, 'src/app.js'), 'utf8'), quick(JSON.parse(readFileSync(join(ctx.root, 'server/profiles.json'), 'utf8')).profiles))
        .map((s) => [cell(`<span translate="no">${s.keys.map((k) => `<kbd>${esc(k)}</kbd>`).join(' ')}</span>`), cell(s.names ? `<span translate="no">${esc(s.what)}</span>` : esc(s.what))]) },
    { type: 'table', id: 'files', wide: true, title: 'Every list', source: 'scripts/pages.mjs', columns: ['What', 'How many', 'File'],
      rows: r.kinds.map((k) => [cell(`<a class="${CELL_LINK}" href="${esc(at(k.path))}">${esc(k.title)}</a>`, k.title), cell(String(k.count), k.count), cell(`<a class="${CELL_LINK}" translate="no" href="${esc(at(`api/${k.plural}.json`))}">api/${esc(k.plural)}.json</a>`)]) }] }, ctx);
}

/** The model of every page below the landing, and of the 404 page: what Zola renders (scripts/zola.mjs). */
export function siteModels(ctx) {
  const { r } = ctx;
  return [...r.kinds.flatMap((k) => [
    { path: k.path, section: true, model: pageModel({ ...k, id: k.plural, ldType: 'CollectionPage', kindTitle: 'waveglass',
      badge: `${k.count} ${k.title.toLowerCase()}`, summary: k.about, specs: catalogueSpecs(k, ctx),
      actions: [{ href: href(r, `api/${k.plural}.json`, k.path), label: 'As JSON' }] }, ctx) },
    ...k.entities.map((e) => ({ path: e.path, model: pageModel({ ...e, ...ld(e, ctx), kindTitle: k.title, badge: k.title,
      specs: withMore(e, ctx, SPECS[e.kind](e, ctx)), actions: actions(e, ctx) }, ctx) }))]),
  { path: API.path, model: apiModel(ctx) },
  // GitHub Pages serves one 404 page for every address: it speaks to both readers
  ...(r.lang === 'en' ? [{ path: '404.html', model: notFoundModel(ctx) }] : [])];
}

/** What the pages of `dist` load, and every derived file beside them: { urls, cards }, the addresses of
 * the sitemap and what each page's card says, which the build draws last (scripts/og.mjs). */
export function writeSite(ctx, { dist, css, explorerCss, nm }) {
  const { root, r } = ctx;
  write(join(dist, 'assets/site.css'), css);
  write(join(dist, 'assets/explorer.css'), explorerCss);
  write(join(dist, 'openapi.json'), jsonText(radioApi(JSON.parse(readFileSync(join(root, 'server/openapi.json'), 'utf8')))));
  copyFileSync(join(nm, 'echarts/dist/echarts.min.js'), join(dist, 'assets/echarts.min.js'));
  // the node graphs' libraries and their component, which src/graph-figure.js loads on use
  copyFileSync(join(nm, 'cytoscape/dist/cytoscape.min.js'), join(dist, 'assets/cytoscape.min.js'));
  for (const f of ['elk-api.js', 'elk-worker.min.js']) copyFileSync(join(nm, 'elkjs/lib', f), join(dist, 'assets', f));
  for (const f of ['graph.js', 'graph-figure.js']) copyFileSync(join(root, 'src', f), join(dist, 'assets', f));
  copyFileSync(join(root, 'src/wasm/waves.wasm'), join(dist, 'assets/waves.wasm')); // a knowledge page loads it with its figure
  // Swagger UI, which src/explorer.js loads on the page of the API
  for (const f of ['swagger-ui-bundle.js', 'swagger-ui.css']) copyFileSync(join(nm, 'swagger-ui-dist', f), join(dist, 'assets', f));
  copyFileSync(join(root, 'src/explorer.js'), join(dist, 'assets/explorer.js'));
  // the ADS-B map's library, which src/panels/map.js loads on use (OpenFreeMap tiles, no key)
  copyFileSync(join(nm, 'maplibre-gl/dist/maplibre-gl.js'), join(dist, 'assets/maplibre-gl.js'));
  copyFileSync(join(nm, 'maplibre-gl/dist/maplibre-gl.css'), join(dist, 'assets/maplibre-gl.css'));
  copyFileSync(join(nm, 'flowbite/dist/flowbite.min.js'), join(dist, 'assets/flowbite.min.js'));
  copyFileSync(join(nm, 'alpinejs/dist/cdn.min.js'), join(dist, 'assets/alpine.min.js'));
  copyFileSync(join(root, 'src/theme.js'), join(dist, 'assets/theme.js'));
  for (const f of ['i18n.js', 'entity.js', 'demo.js', 'landing.js', 'bands.js', 'wave.js']) copyFileSync(join(root, 'src', f), join(dist, 'assets', f));
  mkdirSync(join(dist, 'assets/labs'), { recursive: true });
  for (const f of [...labFiles.map((n) => `labs/${n}`), ...used]) copyFileSync(join(root, 'src', f), join(dist, 'assets', f));
  for (const k of r.kinds) {
    write(join(dist, `api/${k.plural}.json`), jsonText({ kind: k.kind, title: k.title, about: k.about, source: k.source,
      count: k.count, page: href(r, k.path, null),
      items: k.entities.map((e) => ({ id: e.id, title: e.title, summary: e.summary, page: href(r, e.path, null),
        api: `${r.site}api/${e.plural}/${e.id}.json`, ...e.row })) }));
    for (const e of k.entities) {
      write(join(dist, `api/${e.plural}/${e.id}.json`), jsonText(record(e, r, ctx)));
    }
  }
  write(join(dist, 'api/index.json'), jsonText({ site: r.site, openapi: `${r.site}api/openapi.json`,
    kinds: r.kinds.map((k) => ({ kind: k.kind, title: k.title, count: k.count, page: href(r, k.path, null), api: `${r.site}api/${k.plural}.json` })) }));
  copyFileSync(join(root, 'server/knowledge.json'), join(dist, 'api/knowledge.json')); // the knowledge base, whole
  copyFileSync(join(root, 'server/modulations.json'), join(dist, 'api/algoglyph-modulations.json')); // algoglyph's list, whole
  write(join(dist, 'api/openapi.json'), jsonText(openapi(r)));
  for (const f of beside(root, 'server/allocations')) write(join(dist, 'api/allocations', f), readFileSync(join(root, 'server/allocations', f), 'utf8'));
  // every page of every language, each naming its twins
  const own = ['', 'app/', API.path, ...r.kinds.flatMap((k) => [k.path, ...k.entities.map((e) => e.path)])];
  const twins = (p) => alternates(r, p).map((l) => `<xhtml:link rel="alternate" hreflang="${l.hreflang}" href="${esc(l.href)}"/>`).join('');
  const urls = [...ctx.langs.flatMap((l) => own.map((p) => [prefix(l.lang) + p, twins(p)]))];
  write(join(dist, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
    + urls.map(([p, alt]) => `  <url><loc>${esc(r.site + p)}</loc>${alt}</url>`).join('\n') + '\n</urlset>\n');
  write(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${r.site}sitemap.xml\n`);
  // What each page's card says, and the search index, in each language.
  const cards = [];
  for (const { lang, t } of ctx.langs) {
    const at = prefix(lang);
    const title = (e) => (e.name === true ? e.title : t(e.title));
    cards.push(...r.kinds.map((k) => ({ path: at + k.path, title: t(k.title), kind: t('Catalogue'), description: t(k.about) })),
      ...r.entities.map((e) => ({ path: at + e.path, title: title(e), kind: t(r.byKey.get(e.plural).title.replace(/s$/, '')), description: t(e.summary) })),
      { path: at + API.path, title: t(API.title), kind: 'API', description: t(API.about) },
      ...(at ? [] : [{ path: '404.html', title: 'This page is not here', kind: 'Not found', description: 'Every station, band, mode, DSP stage, feature, tool and API operation has its own page.' }]));
    write(join(dist, at, 'search.json'), `${JSON.stringify([...r.kinds.map((k) => ({ t: t(k.title), k: t('catalogue'), s: t(k.about), p: at + k.path })),
      ...r.entities.map((e) => ({ t: title(e), k: t(e.kind), s: t(e.summary), p: at + e.path }))])}\n`);
  }
  write(join(dist, 'llms.txt'), `# waveglass\n\n> A software-defined radio in the browser: spectrum, waterfall and a WFM, NFM, AM and SSB receiver `
    + `with stereo and RDS. Every entity its data holds has a page and a JSON file; the radio is at ${r.site}app/.\n\n`
    + `- [JSON API](${r.site}api/index.json): every kind and entity, described by [OpenAPI](${r.site}api/openapi.json), to try in [Swagger UI](${r.site}api/)\n`
    + `- [The radio's own HTTP API](${r.site}openapi.json), and the MCP tool \`entity\` over the same data\n`
    + `- [Česky](${href(inLanguage(r, 'cs'), '', null)}): every page is also in Czech, at the same path under cs/\n\n`
    + r.kinds.map((k) => `## ${k.title}\n\n${k.about}\n\n${k.entities.map((e) => `- [${e.title}](${href(r, e.path, null)}): ${e.summary}`).join('\n')}\n`).join('\n'));
  return { urls, cards };
}

/**
 * Every internal link and asset of every page under `dist` that leads nowhere: [page, href]. A
 * root-relative link (the 404 page's) resolves under `base`, the site's own path ('/waveglass/').
 * A link into the page of the API (api/?api=radio#/tune/post-api-tune) must name an operation of the document it opens.
 */
export function brokenLinks(dist, base = null) {
  const html = [];
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) walk(join(dir, d.name));
      else if (d.name.endsWith('.html')) html.push(join(dir, d.name));
    }
  };
  walk(dist);
  const ids = new Map();
  const idsOf = (file) => {
    if (!ids.has(file)) ids.set(file, new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
    return ids.get(file);
  };
  const operations = new Map();
  /** The operations of the document `file` opens for `query`, as their addresses; none where it opens no such document. */
  const operationsOf = (file, query) => {
    const of = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`).exec(tag) || [])[1];
    const buttons = [...readFileSync(file, 'utf8').matchAll(/<button\s[^>]*data-explore=[^>]*>/g)].map(([tag]) => [of(tag, 'data-explore'), of(tag, 'data-document')]);
    const asked = new URLSearchParams(query).get('api');
    const chosen = asked === null ? buttons[0] : buttons.find(([name]) => name === asked);
    if (!chosen) return new Set();
    const document = normalize(join(dirname(file), chosen[1]));
    if (!operations.has(document)) {
      const { paths } = JSON.parse(readFileSync(document, 'utf8'));
      operations.set(document, new Set(Object.values(paths).flatMap((p) => Object.values(p)).filter((o) => o.operationId).flatMap((o) => o.tags.map((tag) => `/${tag}/${o.operationId}`))));
    }
    return operations.get(document);
  };
  const out = [];
  let checked = 0;
  for (const file of html) {
    const text = readFileSync(file, 'utf8').replace(/<script>[\s\S]*?<\/script>/g, '');
    for (const m of text.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      const raw = m[1].replace(/&amp;/g, '&');
      if (/^(?:[a-z]+:|\/\/)/i.test(raw)) continue;
      checked += 1;
      const [pathPart, hash = ''] = raw.split('#');
      const [clean, query] = pathPart.split('?');
      const rooted = clean.startsWith('/');
      if (rooted && !(base && clean.startsWith(base))) { out.push([relative(dist, file), m[1]]); continue; }
      let target = rooted ? join(dist, clean.slice(base.length)) : clean ? normalize(join(dirname(file), clean)) : file;
      if (clean.endsWith('/') || (clean && existsSync(target) && !target.endsWith('.html') && !/\.[a-z0-9]+$/i.test(target))) target = join(target, 'index.html');
      const id = decodeURIComponent(hash.split('?')[0]);
      if (relative(dist, target).startsWith('..') || !existsSync(target)) out.push([relative(dist, file), m[1]]);
      else if (id && target.endsWith('.html') && !(id.startsWith('/') ? operationsOf(target, query) : idsOf(target)).has(id)) out.push([relative(dist, file), m[1]]);
    }
  }
  return { broken: out, pages: html.length, checked };
}

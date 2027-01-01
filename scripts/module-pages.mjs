// What the page of a module and of a decision says (scripts/modules.mjs reads them), and the two
// figures of the architecture guide made from the same: the parts of the program with what each uses,
// and the way of one sample from the antenna to the ear and to the screen (docs/guides/sample-path.json,
// every number a fact of scripts/guides.mjs). First a plain sentence, then the place in the program,
// then what holds it: a reader who writes no code finds the first two enough. Each page leads to
// GitHub once, at its foot. All figures are node graphs of the one component, src/graph.js.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { placeOf } from './components.mjs';
import { facts, fill } from './guides.mjs';
import { PRE, blocks } from './guide-render.mjs';
import { ADDED_BELOW, PARTS } from './modules.mjs';
import { esc, href, link, slug } from './routes.mjs';

const read = (root, p) => readFileSync(join(root, p), 'utf8');
const own = (ctx) => ctx.t || ((x) => x);
const count = (n, one, more) => `${n} ${n === 1 ? one : more}`;
/** Text that is in the page's language already, so the translation of the page leaves it alone. */
const said = (html) => `<div translate="no">${html}</div>`;
/** What a file says of itself, in the language it is written in. */
const quoted = (html, tag = 'div') => `<${tag} translate="no" lang="en">${html}</${tag}>`;
const short = (file) => file.replace(/^native\/(?=.*\/)/, '');
const plain = (path) => `<span translate="no"><code>${esc(path)}</code></span>`; // in a sentence: one form for every file

/** Every file and every decision that HTML names in <code> or as `ADR 0002`, a link to its page. */
export function named(html, ctx, from, cls) {
  const decision = new Map(ctx.data.decisions.map((d) => [d.number, d]));
  return html.split(/(<a\b[\s\S]*?<\/a>|<pre\b[\s\S]*?<\/pre>)/).map((part, i) => (i % 2 ? part : part
    .replace(/<code>([\w./-]+)<\/code>/g, (all, file) => {
      const at = placeOf(ctx, file, from);
      return at ? `<a class="${cls}" href="${esc(at.href)}">${all}</a>` : all;
    })
    .replace(/\bADR (\d{4})\b/g, (all, n) => (decision.has(n) && decision.get(n).id !== from.split('/')[1]
      ? link(ctx.r, `decision:${decision.get(n).id}`, from, { cls, label: all }) : all)))).join('');
}

/** The arrows that say something no longer way says already: from here to there over others is left as it is. */
export function spare(edges) {
  const kept = new Set(edges);
  const leads = (from, to, but) => {
    const seen = new Set([from]);
    for (const at of seen) for (const e of kept) if (e.from === at && e !== but) seen.add(e.to);
    return seen.has(to);
  };
  for (const e of edges) if (leads(e.from, e.to, e)) kept.delete(e);
  return edges.filter((e) => kept.has(e));
}

const MANY = 12; // more neighbours than this on one side stand as the parts they belong to
/** A module among its neighbours: what it uses to the right of it, what uses it to the left. */
function around(m, ctx, from) {
  const file = new Map(ctx.data.modules.map((x) => [x.file, x]));
  const page = (x) => ({ id: x.id, label: short(x.file), slot: x === m ? 1 : 0, href: href(ctx.r, `modules/${x.id}/`, from) });
  /** The cards of one side, and how many modules each stands for. */
  const side = (files, end) => (files.length <= MANY ? files.map((f) => [page(file.get(f)), f])
    : PARTS.map((p) => [p, files.filter((f) => file.get(f).part === p.id)]).filter(([, of]) => of.length).map(([p, of]) => (of.length === 1 ? [page(file.get(of[0])), of[0]]
      : [{ id: `${end}-${p.id}`, label: `${p.label}: ${of.length}`, slot: 2, href: `${href(ctx.r, 'guides/architecture/', from)}#parts-frame?part=${p.id}&max=parts-frame` }, of.join(', ')])));
  const [before, after] = [side(m.usedBy, 'by'), side(m.uses, 'of')];
  const folded = m.usedBy.length > MANY || m.uses.length > MANY;
  const modes = [{ id: 'both', label: 'Both', about: 'An arrow leads from a module to one it uses.' },
    { id: 'uses', label: 'What it uses', about: 'If one of these changes, this module may have to change too.' },
    { id: 'used', label: 'What uses it', about: 'If this module changes, these may have to change too.' }]
    .filter((x) => (x.id !== 'uses' || m.uses.length) && (x.id !== 'used' || m.usedBy.length));
  const edges = [...before.map(([n, says]) => ({ id: `${n.id}>${m.id}`, from: n.id, to: m.id, modes: ['both', 'used'], says: `${says} → ${m.file}` })),
    ...after.map(([n, says]) => ({ id: `${m.id}>${n.id}`, from: m.id, to: n.id, modes: ['both', 'uses'], says: `${m.file} → ${says}` }))];
  const nodes = [...new Map([...before.map(([n]) => n), page(m), ...after.map(([n]) => n)].map((n) => [n.id, n])).values()];
  return { type: 'figure', id: 'place', kind: 'parts', graph: true, wide: true, height: 'h-64', modeNames: Object.fromEntries(modes.map((x) => [x.id, x.label])),
    title: 'Its place in the program', label: 'A graph of this module, the modules it uses and the modules that use it',
    controls: [{ type: 'radio', name: 'near', label: 'Show', options: modes.map((x) => [x.id, x.label]), value: 'both' }],
    readouts: [{ name: 'about', label: 'how to read it', value: modes[0].about, wide: true }, { name: 'edges', label: 'arrows', value: String(edges.length) }],
    props: { modes, edges, nodes },
    source: null, caption: `Read from the code of the modules at build time. The orange card is this module; any other card opens its page.${folded ? ' It has so many neighbours that those of one part of the program stand together in one green card, which opens the drawing of that part; all are listed below.' : ''}` };
}

/** The parts of the program and what each uses of the others; or one part, and its modules among themselves. */
export function partsFigure(ctx, from) {
  const t = own(ctx);
  const all = ctx.data.modules;
  const of = new Map(all.map((m) => [m.file, m]));
  const pairs = all.flatMap((m) => m.uses.map((f) => [m, of.get(f)]));
  const counted = new Map();
  for (const [a, b] of pairs) if (a.part !== b.part) counted.set(`${a.part}>${b.part}`, (counted.get(`${a.part}>${b.part}`) || 0) + 1);
  const label = new Map(PARTS.map((p) => [p.id, t(p.label)]));
  const edges = [...[...counted].map(([k, n]) => {
    const [a, b] = k.split('>');
    return { id: k, from: `part-${a}`, to: `part-${b}`, label: String(n), modes: ['all'], says: `${label.get(a)} → ${label.get(b)}: ${n}` };
  }), ...PARTS.flatMap((p) => spare(pairs.filter(([a, b]) => a.part === p.id && b.part === p.id).map(([a, b]) => ({ id: `${a.id}>${b.id}`, from: a.id, to: b.id, modes: [a.part], says: `${a.file} → ${b.file}` }))))];
  const modes = [{ id: 'all', label: 'The parts', about: `${all.length} modules in ${PARTS.length} parts. The number on an arrow says how many times a module of one part uses a module of the other.` },
    ...PARTS.map((p) => ({ id: p.id, label: p.label, about: p.about }))];
  return { type: 'figure', id: 'parts', kind: 'parts', graph: true, wide: true, height: 'h-[32rem]', modeNames: Object.fromEntries(modes.map((m) => [m.id, m.label])),
    title: 'The parts of the program, and what each uses', label: 'A graph of the parts of the program and how often one uses another; or, for the chosen part, its modules',
    controls: [{ type: 'radio', name: 'part', label: 'Look into', options: modes.map((m) => [m.id, m.label]), value: 'all' }],
    readouts: [{ name: 'about', label: 'what it is', value: modes[0].about, wide: true }, { name: 'edges', label: 'arrows', value: String(counted.size) }],
    props: { modes, edges, nodes: [...PARTS.map((p) => ({ id: `part-${p.id}`, label: p.label, href: placeOf(ctx, p.main, from).href })),
      ...all.map((m) => ({ id: m.id, label: short(m.file), href: href(ctx.r, `modules/${m.id}/`, from) }))] },
    source: 'scripts/modules.mjs', caption: 'Read from the code at build time: an arrow leads from what uses to what is used. A card opens the page of its module, the card of a part the module that stands for it. Inside a part an arrow is left out where a longer way already leads there, and a module that has nothing to do with another of its part is only in the table.' };
}

/** The way of one sample, with the numbers of this build. */
export function pathFigure(ctx, from) {
  const t = own(ctx);
  const file = 'docs/guides/sample-path.json';
  const values = ctx.values || facts(ctx.root);
  const p = JSON.parse(fill(read(ctx.root, file), values, file));
  const to = (target) => {
    if (target.startsWith('file:')) return placeOf(ctx, target.slice(5), from).href;
    const e = ctx.r.byKey.get(target);
    if (!e) throw new Error(`${file}: a card leads to ${target}, which is no entity`);
    return href(ctx.r, e.path, from);
  };
  const ids = new Set(p.nodes.map((n) => n.id));
  for (const e of p.edges) for (const end of [e.from, e.to]) if (!ids.has(end)) throw new Error(`${file}: an arrow from or to ${end}, which is no step`);
  const edges = p.edges.map((e) => ({ ...e, id: `${e.from}>${e.to}`, says: `${t(e.label)}: ${t(e.says)}` }));
  return { type: 'figure', id: 'path', kind: 'parts', graph: true, wide: true, height: 'h-[32rem]', modeNames: Object.fromEntries(p.modes.map((m) => [m.id, m.label])),
    title: 'The way of one sample, from the antenna to you', label: 'A graph of the steps a sample takes from the antenna to the loudspeaker and to the screen, with the rate or the length of what passes on each arrow',
    controls: [{ type: 'radio', name: 'way', label: 'Follow it', options: p.modes.map((m) => [m.id, m.label]), value: p.modes[0].id }],
    readouts: [{ name: 'about', label: 'what happens', value: p.modes[0].about, wide: true }, { name: 'edges', label: 'arrows', value: String(edges.length) }],
    props: { modes: p.modes, edges, nodes: p.nodes.map((n) => ({ id: n.id, label: n.label, href: to(n.link) })) },
    source: file, caption: 'For a broadcast station at the default settings; the numbers are read from the code. Point at an arrow to read what passes there. A card opens the page of its step.' };
}

/** What a module older than the rule of the register owes (scripts/proven-baseline.json), and what measures it all the same. */
export const NOTHING_MEASURED = 'nothing to measure, as its benchmark says: it only names its modules';
export const OWED_SPEED = (by) => (by.length ? `measured by ${by.length > 1 ? `${by.slice(0, -1).join(', ')} and ${by.at(-1)}` : by[0]}, but not registered yet: the module is older than the rule that asks for it`
  : 'owed: the module is older than the rule that each one of the page and of the programs in Rust is measured');
export const OWED_PROOF = 'owed: the module is older than the rule that each one of the page and of the programs in Rust has one';

/** The specs of the two kinds; the argument is what scripts/pages.mjs builds its own with. */
export function moduleSpecs({ alone, cell, code, repoUrl, prose, related, LINK, CELL_LINK, TITLES }) {
  const foot = (ctx, path, what) => ({ type: 'prose', id: 'elsewhere', wide: true, title: 'For programmers', html: `<p>${what} <a class="${LINK}" href="${esc(repoUrl(ctx, path))}">GitHub</a></p>` });
  /** A file with its place on this site, if a page is about it. */
  const filed = (ctx, file, from) => { const at = placeOf(ctx, file, from); const name = `<span translate="no">${code(file)}</span>`; return at ? `<a class="${CELL_LINK}" href="${esc(at.href)}">${name}</a>` : name; };
  const english = (s) => quoted(s, 'span');
  /** Modules as a table: each with what it does. */
  const table = (ctx, from, id, title, mods) => (mods.length ? [{ type: 'table', id, wide: true, title, source: null, columns: ['Module', 'What it does'],
    rows: mods.map((m) => [cell(alone(ctx, `module:${m.id}`, from), m.file), cell(prose(m.says), m.says)]) }] : []);
  const list = (items) => `<ul class="space-y-1">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  /** The other kinds a page leads to, without those it shows in tables of its own. */
  const others = (ctx, e, shown) => related(ctx, { ...e, relations: Object.fromEntries(Object.entries(e.relations).filter(([k]) => !shown.includes(k))) },
    { ...TITLES, guide: 'Explained in', stage: 'DSP stages it is part of', mode: 'Modes whose article names it', decision: 'Decisions it follows', operation: 'Operations of the API it names', band: 'Bands that show it', driver: 'Devices it speaks with', protocol: 'Device protocols that need it' });
  return {
    module(e, ctx) {
      const m = e.data;
      const file = new Map(ctx.data.modules.map((x) => [x.file, x]));
      const part = PARTS.find((p) => p.id === m.part);
      const proven = m.proofs.flatMap((p) => p.theorems.map((x) => ({ ...x, file: p.file })));
      const own = m.tests.filter((x) => x.file === m.file || x.file === m.test);
      const cases = own.flatMap((x) => x.cases.map((says) => ({ says, file: x.file })));
      const also = m.tests.filter((x) => !own.includes(x));
      const belongs = [['Part of the program', part.main === m.file ? esc(part.label) : link(ctx.r, `module:${file.get(part.main).id}`, e.path, { cls: CELL_LINK, label: part.label })],
        ['What that part does', esc(part.about)], ['Runs in', esc(m.layer)], ['Its size', count(m.lines, 'line', 'lines')],
        ['It gives the others', m.gives.length ? count(m.gives.length, 'name, listed below', 'names, listed below') : 'no name: it is started, or only gathers others']];
      if (m.settings.length) belongs.push(['Settings it reads', m.settings.map(code).join(', ')]);
      if (m.reads.length) belongs.push(['Files it names', list(m.reads.map((f) => filed(ctx, f, e.path)))]);
      if (m.started.length) belongs.push(['Every change is checked with it, in the step', list(m.started.map((x) => english(esc(x))))]);
      if (m.examples.length) belongs.push(['Shown in an example', list(m.examples.map((f) => filed(ctx, f, e.path)))]);
      const held = [['Its test', own.length ? list(own.map((x) => `<span translate="no">${code(x.file)}</span>${x.cases.length ? `: ${count(x.cases.length, 'case', 'cases')}` : ': its checks have no names of their own'}`)) : !also.length && m.usedBy.some((f) => file.get(f).tests.length) ? 'none of its own: the tests of what uses it run it' : 'none of its own'],
        ...(also.length ? [['Also run by', list(also.map((x) => `<span translate="no">${code(x.file)}</span>`))]] : []),
        ['Its speed', m.bounds.length ? `${m.bounds.length} measured, below` : m.unmeasured ? NOTHING_MEASURED : m.bench ? `measured by ${plain(m.bench)}` : m.owed ? OWED_SPEED(m.measured.map(plain)) : 'not measured: only the page and the programs in Rust are'],
        ['Its proof', proven.length ? count(proven.length, 'statement proven in Lean, below', 'statements proven in Lean, below') : m.why ? english(prose(m.why)) : m.owed ? OWED_PROOF : 'none: only the page and the programs in Rust are held to one']];
      const words = (s) => s.replace(/\[(`[^`]+`)\]/g, '$1');
      return [{ type: 'facts', id: 'facts', title: 'What it belongs to', items: belongs },
        { type: 'facts', id: 'held', title: 'What it is held to', items: held },
        { type: 'prose', id: 'words', wide: true, title: 'In its own words', html: quoted(named(m.opening.map((p) => (p.drawn
          ? `<pre class="${PRE}" tabindex="0" aria-label="${esc(m.file)}"><code>${esc(p.text)}</code></pre>`
          : p.text.startsWith('|') ? blocks(words(p.text).split('\n'), null, m.file, e.path, ctx) : `<p>${prose(words(p.text))}</p>`)).join(''), ctx, e.path, LINK)) },
        ...(m.gives.length ? [{ type: 'table', id: 'gives', wide: true, title: 'What it gives the others', source: null, columns: ['Name', 'Kind', 'What its code says of it'],
          rows: m.gives.map((g) => [cell(`<span translate="no">${code(`${g.name}${g.takes}`)}</span>`, g.name), cell(g.kind), cell(english(prose(g.says)), g.says)]) }] : []),
        ...(m.uses.length + m.usedBy.length ? [around(m, ctx, e.path)] : [{ type: 'prose', id: 'place', wide: true, title: 'Its place in the program', html: '<p>It stands alone: it uses no other module, and none uses it.</p>' }]),
        ...table(ctx, e.path, 'uses', 'What it uses', m.uses.map((f) => file.get(f))),
        ...table(ctx, e.path, 'used-by', 'What uses it', m.usedBy.map((f) => file.get(f))),
        ...(m.bounds.length ? [{ type: 'table', id: 'speed', wide: true, title: 'How long it may take', source: null, columns: ['What is measured', 'At most', 'Measured by'],
          rows: m.bounds.map((b) => [cell(english(esc(b.what)), b.what), cell(`<span translate="no">${b.bound} ${esc(b.unit)}</span>`), cell(`<span translate="no">${code(m.bench)}</span>`)]) }] : []),
        ...(proven.length ? [{ type: 'table', id: 'proof', wide: true, title: 'What is proven', source: null, columns: ['In words', 'Theorem', 'File'],
          rows: proven.map((x) => [cell(x.says ? english(prose(x.says)) : 'no words stand over it', x.says), cell(`<span translate="no">${code(x.name)}</span>`), cell(`<span translate="no">${code(x.file)}</span>`)]) }] : []),
        ...(cases.length ? [{ type: 'table', id: 'cases', wide: true, title: 'What its tests check', source: null, columns: ['Case', 'Test'],
          rows: cases.map((c) => [cell(english(prose(c.says)), c.says), cell(`<span translate="no">${code(c.file)}</span>`)]) }] : []),
        ...(e.relations.feature.length ? [{ type: 'table', id: 'features', wide: true, title: 'Features it is part of', source: null, columns: ['Feature', 'What it gives you'],
          rows: e.relations.feature.map((id) => ctx.r.byKey.get(`feature:${id}`)).map((f) => [cell(alone(ctx, f.key, e.path), f.title), cell(prose(f.summary), f.summary)]) }] : []),
        ...others(ctx, e, ['module', 'feature']), foot(ctx, m.file, 'Its code is open to read on')];
    },
    decision(e, ctx) {
      const d = e.data;
      const t = own(ctx);
      const res = (target, label) => {
        const at = placeOf(ctx, target.replace(/^(?:\.\.\/)+/, ''), e.path);
        const inner = label.replace(/`([^`]+)`/g, '<code>$1</code>');
        return at ? `<a class="${LINK}" href="${esc(at.href)}">${inner}</a>` : inner;
      };
      const text = (body) => said(named(blocks(body.split('\n'), res, d.path, e.path, { ...ctx, say: t }), ctx, e.path, LINK));
      const all = (kind) => (e.relations[kind] || []).map((id) => ctx.r.byKey.get(`${kind}:${id}`).data);
      const gone = d.files.filter((f) => !placeOf(ctx, f, e.path));
      return [{ type: 'facts', id: 'facts', title: 'The decision', items: [['In plain words', prose(d.says)], ['Number', `ADR ${d.number}`], ['State', esc(d.status)], [d.status === 'proposed' ? 'Proposed on' : 'Decided on', d.date], ...(d.changed ? [[d.changed === ADDED_BELOW ? 'Added since' : 'Changed since', esc(d.changed)]] : []), ...(d.changedBy.length ? [[d.changed === ADDED_BELOW ? 'Goes on in' : 'Changed by', list(d.changedBy.map((n) => { const x = ctx.data.decisions.find((y) => y.number === n); return link(ctx.r, `decision:${x.id}`, e.path, { cls: LINK, label: x.name }); }))]] : [])] },
        ...d.sections.map((s) => ({ type: 'prose', id: slug(s.title), anchor: true, wide: true, title: s.title, html: text(s.body) })),
        ...table(ctx, e.path, 'shapes', 'Modules it shapes', all('module')),
        ...(gone.length ? [{ type: 'table', id: 'gone', title: 'Files it names that have no page', source: null, columns: ['File', 'Now'],
          rows: gone.map((f) => [cell(`<span translate="no">${code(f)}</span>`, f), cell(existsSync(join(ctx.root, f)) ? 'in the repository, without a page here' : 'no longer in the repository')]) }] : []),
        ...(all('decision').length ? [{ type: 'table', id: 'decisions', wide: true, title: 'Decisions beside it', source: null, columns: ['Decision', 'In plain words'],
          rows: all('decision').map((x) => [cell(alone(ctx, `decision:${x.id}`, e.path), x.name), cell(prose(x.says), x.says)]) }] : []),
        ...others(ctx, e, ['module', 'decision']), foot(ctx, d.path, 'The record as it is kept, with its history, is on')];
    },
  };
}

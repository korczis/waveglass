// A guide's page (rule project.every-entity-has-a-page): a guide of docs/guides/ (read by
// scripts/guides.mjs) as the component specs of scripts/components.mjs. A section per `## `
// heading, its Markdown with every fact filled in and every link resolved (an entity through the
// one link function); and, where the guide writes `<!-- spec:<name> -->`, a component derived from
// the repository: its figure (a model the reader drives, drawn by src/entity.js with ECharts loaded
// on use), the DSP stages, the topology's connections, the modules, the ADRs, the README's settings
// and commands. scripts/pages.mjs calls guideSpecs() for each guide.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CELL_LINK, LINK, prose, stacksOnPhone } from './components.mjs';
import { partsFigure, pathFigure } from './module-pages.mjs';
import { labSpec } from './labs.mjs';
import { REFERENCES, equation, math, parts, read, referencesSpec, within, works } from './papers.mjs';
import { bandList, facts, fill, jobSteps, panels, readmeCode, readmeTable, resolveTarget, topology } from './guides.mjs';
import { modeOf, esc, href, link, slug } from './routes.mjs';

/** Text put together from several messages, each already in the page's language. */
const joined = (ctx, parts) => `<span translate="no">${esc(parts.map(ctx.t || String).join(', '))}</span>`;
/** What the repository's files say of themselves, quoted in the language they are written in. */
const quoted = (html) => `<span translate="no" lang="en">${html}</span>`;
const cell = (html, sort = html) => ({ html, sort: String(sort).replace(/<[^>]+>/g, '') });
export const PRE = 'not-prose p-4 overflow-x-auto text-sm text-white bg-dark rounded-base';

const FOCUS = 'rounded-base focus:outline-none focus:ring-4 focus:ring-brand-medium';
/** The facts of this build, read once. */
const ADRS = '.ai/repo/adrs';
/** A figure's own size as attributes, so a page keeps its place before the image loads. */
export function figureSize(root, file) {
  const [, w, h] = /<svg width="(\d+)" height="(\d+)"/.exec(readFileSync(join(root, 'docs/figures', file), 'utf8'));
  return `width="${w}" height="${h}"`;
}

const valuesOf = (ctx) => ctx.values || Object.assign(ctx, { values: facts(ctx.root) }).values;

const LINKED = String.raw`\[[^\]]*\]\([^)\s]+\)`;
const INLINE = new RegExp(String.raw`(\$[^$\s](?:[^$]*[^$\s])?\$(?!\w)|${LINKED}|\`[^\`]+\`|\*\*(?:\`[^\`]+\`|${LINKED}|[^*\`])+\*\*|(?<![\w*])\*[^*\s](?:[^*]*[^*\s])?\*(?![\w*]))`);
/** Markdown's inline links, code, bold, italics and mathematics, as HTML; `res` resolves a link. */
export function inline(md, res, where = 'docs/guides') {
  return md.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    if (part[0] === '`') return `<code>${esc(part.slice(1, -1))}</code>`;
    if (part[0] === '$') return math(part.slice(1, -1), where);
    if (part.startsWith('**')) return `<strong>${inline(part.slice(2, -2), res, where)}</strong>`;
    if (part[0] === '*') return `<em>${inline(part.slice(1, -1), res, where)}</em>`;
    const [, label, target] = /^\[([^\]]*)\]\(([^)\s]+)\)$/.exec(part);
    return res(target, label);
  }).join('');
}

/** What a drawn head cell says, as an attribute: the words that stand before each value of its column on a phone. */
const labelOf = (html) => html.replace(/<annotation[\s\S]*?<\/annotation>/g, '').replace(/<[^>]*>/g, '').replace(/"/g, '&quot;').trim();
/** The cells of a line of a Markdown table. */
const cellsOf = (line) => line.slice(1, -1).split('|').map((c) => c.trim());
/** The rows of each table of an article's Markdown, heads left out, a cell as its page draws it; `res` resolves a link. A table in a block of code is none. */
export const tablesOf = (body, res) => read(body).split(/\n(?!\|)/).flatMap((b) => { const rows = b.split('\n').filter((l) => l.startsWith('|')); return rows.length ? [rows.slice(2).map((l) => cellsOf(l).map((c) => inline(c, res)))] : []; });
/** A Markdown table (its head and rows of cells) as a scrollable region; `put` draws a cell, `n`: which of its article it is, 0 where the text is no article. */
function mdTable(head, rows, put, n) {
  const heads = head.map(put);
  const stacks = stacksOnPhone(head, rows);
  return `<div class="not-prose my-5 relative overflow-x-auto rounded-base border border-default" tabindex="0" role="region" aria-label="${esc(head.join(', ').replace(/`/g, ''))}">`
    + `<table${n ? ` id="article-table-${n}"` : ''} class="w-full text-sm text-left text-body${stacks ? ' stacks' : ''}"><thead class="text-sm text-body bg-neutral-secondary-medium border-b border-default"><tr>`
    + heads.map((c) => `<th scope="col" class="px-3 py-2 font-medium">${c}</th>`).join('') + '</tr></thead><tbody>'
    + rows.map((row) => '<tr class="bg-neutral-primary-soft border-b border-default last:border-b-0">'
      + row.map((c, i) => `<${i ? 'td' : 'th scope="row"'} class="px-3 py-2${i ? '' : ' font-medium text-heading'}"${stacks ? ` data-label="${labelOf(heads[i] || '')}"` : ''}>${put(c)}</${i ? 'td' : 'th'}>`).join('')
      + '</tr>').join('')
    + '</tbody></table></div>';
}

/** The blocks of a section's Markdown: paragraphs, ### headings, lists, tables, code, figures. */
export function blocks(lines, res, where, from, ctx) {
  const out = [];
  const put = (md) => inline(ctx.say ? ctx.say(md) : md, res, where); // `say`: a text whose Markdown is translated whole
  const starts = (l) => /^(```|\$\$|### |!\[|\||- |\d+\. |>)/.test(l);
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) {
      i += 1;
    } else if (l.startsWith('```')) {
      const end = lines.indexOf('```', i + 1);
      if (end < 0) throw new Error(`${where}: a code block that never ends`);
      out.push(`<pre class="${PRE}" tabindex="0" aria-label="${l.slice(3).trim() === 'sh' ? 'Commands' : 'Code'}"><code>${esc(lines.slice(i + 1, end).join('\n'))}</code></pre>`);
      i = end + 1;
    } else if (l === '$$') {
      const end = lines.indexOf('$$', i + 1);
      if (end < 0) throw new Error(`${where}: an equation that never ends`);
      const [, id] = /^<a id="eq-([a-z]+)"><\/a>$/.exec(lines[end + 1] || '') || [];
      out.push(equation(lines.slice(i + 1, end).join(' '), id, id && ctx.equations.indexOf(id) + 1, where, FOCUS));
      i = end + (id ? 2 : 1);
    } else if (l.startsWith('### ')) {
      out.push(`<h3>${put(l.slice(4))}</h3>`);
      i += 1;
    } else if (l.startsWith('![')) {
      const m = /^!\[([^\]]+)\]\(\.\.\/figures\/([\w.-]+)\)$/.exec(l);
      if (!m || !existsSync(join(ctx.root, 'docs/figures', m[2]))) throw new Error(`${where}: an image that is no figure of docs/figures: ${l}`);
      out.push(`<figure class="not-prose my-5"><a class="block" href="${esc(href(ctx.r, `figures/${m[2]}`, from))}"><img class="w-full h-auto rounded-base border border-default" loading="lazy" `
        + `${figureSize(ctx.root, m[2])} src="${esc(href(ctx.r, `figures/${m[2]}`, from))}" alt="${esc(m[1])}"></a></figure>`);
      i += 1;
    } else if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cellsOf(lines[i++]));
      out.push(mdTable(rows[0], rows.slice(2), put, ctx.tables ? ctx.tables.push(rows) : 0));
    } else if (/^(- |\d+\. )/.test(l)) {
      const tag = /^\d/.test(l) ? 'ol' : 'ul';
      const first = tag === 'ol' ? Number(/^\d+/.exec(l)[0]) : 1;
      const items = []; // each with the items that stand under it
      for (; i < lines.length && /^(- |\d+\. | {2,}\S)/.test(lines[i]); i += 1) {
        const under = items.length && items[items.length - 1].under;
        if (/^ {2,}- /.test(lines[i])) under.push(lines[i].trim().slice(2));
        else if (/^ {4,}/.test(lines[i]) && under.length) under[under.length - 1] += ` ${lines[i].trim()}`;
        else if (/^ /.test(lines[i])) items[items.length - 1].text += ` ${lines[i].trim()}`;
        else items.push({ text: lines[i].replace(/^(- |\d+\. )/, ''), under: [] });
      }
      out.push(`<${tag}${first > 1 ? ` start="${first}"` : ''}>${items.map((x) => `<li>${put(x.text)}${x.under.length ? `<ul>${x.under.map((u) => `<li>${put(u)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${tag}>`);
    } else if (l.startsWith('>')) {
      const said = [];
      while (i < lines.length && lines[i].startsWith('>')) said.push(lines[i++].replace(/^> ?/, ''));
      out.push(`<blockquote>${said.join('\n').split(/\n\n+/).map((p) => `<p>${put(p.replace(/\n/g, ' '))}</p>`).join('')}</blockquote>`);
    } else if (starts(l)) {
      throw new Error(`${where}: a line that opens a block and is none, such as $$ with its equation beside it: ${l}`);
    } else {
      const para = [];
      while (i < lines.length && lines[i].trim() && !starts(lines[i]) && !/^ +- /.test(lines[i])) para.push(lines[i++].trim());
      if (para.length) out.push(`<p>${put(para.join(' '))}</p>`);
      const under = []; // the list of a paragraph that itself stands in an item: what is deeper than its dash goes on
      for (const deep = /^ */.exec(lines[i] || '')[0].length; i < lines.length && (/^ +- /.test(lines[i]) || (under.length && /^ */.exec(lines[i])[0].length > deep)); i += 1) {
        if (/^ +- /.test(lines[i])) under.push(lines[i].trim().slice(2));
        else under[under.length - 1] += ` ${lines[i].trim()}`;
      }
      if (under.length) out.push(`<ul>${under.map((u) => `<li>${put(u)}</li>`).join('')}</ul>`);
    }
  }
  return out.join('');
}

/** The address a figure's node opens: an entity, a catalogue or a page of the site. */
function hrefOf(target, ctx, from) {
  if (target.startsWith('site:')) return href(ctx.r, target.slice(5), from);
  const t = ctx.r.byKey.get(target);
  if (!t) throw new Error(`docs/guides: a figure links ${target}, which is no entity, catalogue or page of the site`);
  return href(ctx.r, t.path, from);
}

// The figures' readouts at their start, so the page states them before any script runs; src/entity.js
// computes the same from the controls (test/entities.cjs holds the two to each other).
const fmReadouts = (p) => ({ beta: ((p.deviation * 1000) / p.tone).toFixed(2),
  carson: `${((2 * (p.deviation * 1000 + p.tone)) / 1000).toFixed(1)} kHz`, rbw: `${Math.round(p.fs / p.n)} Hz` });
function gainReadouts(g) {
  const total = g.lna.value + g.vga.value;
  return { total: `${total} dB`, rbw: `${(g.rate / g.fft / 1e3).toFixed(2)} kHz`, merged: `${Math.max(1, g.fft / g.bins)} FFT bins`,
    filter: `${(g.rate * g.sources.server.bandwidth / 1e6).toFixed(2)} MHz`, listen: `±${(g.rate * g.listen / 1e6).toFixed(2)} MHz`,
    decimation: `${g.rate / g.channel}x` };
}

/** The receiver's DSP chain as a graph: a node per stage, an edge to the next stage per mode. */
function chain(ctx, from) {
  const { t: tr = (x) => x } = ctx;
  const receivers = ctx.data.modes.filter((m) => m.id === m.path); // one of each receiver: a path of its own
  const all = receivers.map((m) => m.id);
  const stages = ctx.r.kinds.find((k) => k.kind === 'stage').entities;
  const modesOf = (s) => s.data.modes || all;
  const nodes = [{ id: 'iq', label: 'IQ from the radio', part: 'source', modes: all, href: hrefOf('guide:hardware', ctx, from) },
    ...stages.map((s) => ({ id: s.id, label: s.title, part: s.data.part, modes: modesOf(s), href: href(ctx.r, s.path, from) })),
    { id: 'frame', label: 'Spectrum frames', part: 'spectrum', modes: all, href: hrefOf('operation:get-api-stream', ctx, from) },
    { id: 'audio', label: 'Audio at 48 kHz', part: 'receiver', modes: all, href: hrefOf('operation:get-api-audio', ctx, from) }];
  const edges = new Map();
  for (const [part, sink] of [['spectrum', 'frame'], ['receiver', 'audio']]) {
    const line = nodes.filter((n) => n.part === part && n.id !== sink);
    for (const a of [nodes[0], ...line]) {
      for (const m of a.modes) {
        const next = line.slice(line.indexOf(a) + 1).find((b) => b.modes.includes(m)) || nodes.find((n) => n.id === sink);
        const key = `${a.id}>${next.id}`;
        edges.set(key, { from: a.id, to: next.id, modes: [...new Set([...(edges.get(key) || { modes: [] }).modes, m])] });
      }
    }
  }
  const names = new Map(nodes.map((n) => [n.id, tr(n.label)]));
  return { nodes, edges: [...edges.values()].map((e) => ({ id: `${e.from}-${e.to}`, ...e,
    says: `${names.get(e.from)} → ${names.get(e.to)}` })), modes: receivers.map((m) => [m.id, m.short]) };
}

/** Who talks to whom, the figure of the topology guide and of the landing, with links from `from`. */
export function topologyFigure(ctx, from) {
  const t = topology(ctx.root);
  const { t: tr = (x) => x } = ctx;
  const title = (via) => (!ctx.r.byKey.has(via) ? tr(via) : ctx.r.byKey.get(via).name ? ctx.r.byKey.get(via).title : tr(ctx.r.byKey.get(via).title));
  const edges = t.edges.map((x, i) => ({ id: `e${i}`, from: x.from, to: x.to, label: x.protocol, says: `${tr(x.protocol)}: ${title(x.via)}`, modes: x.modes }));
  const first = t.modes[0];
  return { type: 'figure', id: 'topology', kind: 'topology', graph: true, wide: true, height: 'h-96', modeNames: Object.fromEntries(t.modes.map((m) => [m.id, m.label])),
    title: 'Who talks to whom, in each way of running it',
    label: 'A graph of the roles (radio, radio host, browsers, the Web Worker, scripts and agents, GitHub Pages) and the protocol of each connection, for the chosen way of running it',
    controls: [{ type: 'radio', name: 'mode', label: 'The way you run it', options: t.modes.map((m) => [m.id, m.label]), value: first.id }],
    readouts: [{ name: 'about', label: 'what runs where', value: first.about, wide: true },
      { name: 'edges', label: 'connections in use', value: String(edges.filter((x) => x.modes.includes(first.id)).length) }],
    props: { modes: t.modes, edges, nodes: t.nodes.map((n) => ({ id: n.id, label: n.label, href: hrefOf(n.link, ctx, from) })) },
    source: 'docs/guides/topology.json',
    caption: 'Roles, never machines: no address or host name. Each connection is labelled with its protocol; hover or tap it for what it carries. A card opens its page.' };
}

/** Which panel serves which band, from the bands' own scripts. */
function panelsFigure(e, ctx) {
  const all = bandList(ctx.root);
  const kinds = panels(ctx.root);
  const modes = [{ id: 'all', label: 'Every panel', about: 'Each band names its panels in its script; the first one is open when the view opens.' },
    ...kinds.map((p) => ({ id: p.id, label: p.label, about: p.says }))];
  const edges = all.flatMap((b) => b.panels.map((p, i) => ({ id: `${b.id}-${p}`, from: b.id, to: p,
    first: i === 0, says: (ctx.t || String)(i ? 'in a tab' : 'opens first'), modes: ['all', p] })));
  return { type: 'figure', id: 'panels', kind: 'topology', graph: true, wide: true, height: 'h-[32rem]', modeNames: Object.fromEntries(modes.map((m) => [m.id, m.label])),
    title: 'Which band uses which panel',
    label: 'A graph of the bands and the panels their views are put together from, for the chosen panel or all of them',
    controls: [{ type: 'radio', name: 'mode', label: 'The panel', options: modes.map((m) => [m.id, m.label]), value: 'all' }],
    readouts: [{ name: 'about', label: 'what it shows', value: modes[0].about, wide: true },
      { name: 'edges', label: 'uses of a panel', value: String(edges.length) }],
    props: { modes, edges, nodes: [...all.map((b) => ({ id: b.id, label: b.label, href: hrefOf(`band:${b.id}`, ctx, e.path) })),
      ...kinds.map((p) => ({ id: p.id, label: p.label, href: hrefOf('feature:band-views', ctx, e.path) }))] },
    source: 'server/bands.json',
    caption: 'Drawn from what the scripts of the bands answer. A bold line leads to the panel a view opens with, a thin one to a panel in a tab. A band opens its page, a panel the page of the band views.' };
}

// what moves a job, by who does it; an event of the proof that is not here fails the build
const JOB_EVENTS = [
  ['you', 'You', 'You save a job, start it or stop it. Saving waits for whoever uses the radio; starting does not.',
    { Save: 'saved', Start: 'started', Stop: 'stopped' }],
  ['radio', 'Its radio', 'The process of the radio starts, ends or fails, and the device sends frames, nothing, or an error.',
    { Up: 'the process runs', Down: 'the process starts again', Lose: 'the process failed', Own: 'its band is heard',
      Break: 'the radio sends nothing', Refuse: 'the tuning is refused' }],
  ['others', 'Somebody else', 'Whoever may tune can take the radio over: the job waits, and goes on when they give it back or are gone.',
    { Take: 'taken over', Give: 'given back, or they are gone', Other: 'tuned to another band', Late: 'its band did not come' }]];

/** The lines from state to state, one for each who moves the job, with what they do in words. */
export function jobWays(steps, tr = String) {
  const edges = new Map();
  for (const { from, to, event } of steps) {
    const by = JOB_EVENTS.find(([, , , names]) => names[event]);
    if (!by) throw new Error(`docs/guides: the event ${event} of a job has no name (scripts/guide-render.mjs)`);
    const key = `${from}-${to}-${by[0]}`;
    edges.set(key, { id: key, from, to, modes: ['all', by[0]], says: [...(edges.has(key) ? [edges.get(key).says] : []), tr(by[3][event])].join(', ') });
  }
  return [...edges.values()];
}

/** A job's states and what leads from one to the next, from the cases of its proof. */
function jobsFigure(e, ctx) {
  const { t: tr = String } = ctx;
  const { states, steps } = jobSteps(ctx.root);
  const modes = [{ id: 'all', label: 'Everything', about: 'Every way from one state to another. A job that is elsewhere leaves that state only when it is started, saved or stopped, or its radio starts again.' },
    ...JOB_EVENTS.map(([id, label, about]) => ({ id, label, about }))];
  const edges = jobWays(steps, tr);
  return { type: 'figure', id: 'jobs', kind: 'topology', graph: true, wide: true, height: 'h-[32rem]', modeNames: Object.fromEntries(modes.map((m) => [m.id, m.label])),
    title: 'How a job goes from state to state',
    label: 'A graph of the states of a radio\'s job and what leads from one to the next, for everything that can happen or for one who does it',
    controls: [{ type: 'radio', name: 'mode', label: 'Who moves it', options: modes.map((m) => [m.id, m.label]), value: 'all' }],
    readouts: [{ name: 'about', label: 'what happens', value: modes[0].about, wide: true }, { name: 'edges', label: 'ways from state to state', value: String(edges.length) }],
    props: { modes, edges, nodes: states.map((id) => ({ id, label: id, href: hrefOf('feature:many-radios', ctx, e.path) })) },
    source: 'native/server/tests/data/proven-jobs.jsonl',
    caption: 'Drawn from the cases of the proof, the same ones the server\'s test replays. Hover or tap a line for what happens. A state opens the page of the radios of one server.' };
}

const FIGURES = {
  jobs: jobsFigure,
  panels: panelsFigure,
  fm: (e, ctx, v) => ({ type: 'figure', id: 'fm', kind: 'fm', wide: true, height: 'h-[32rem]',
    title: 'Drive an FM signal through a discriminator',
    label: 'A synthetic FM signal at the receiver\'s channel rate: its IQ samples on the plane, the frequency the discriminator reads '
      + 'over the one sent, and its spectrum with the Carson bandwidth shaded',
    controls: [
      { type: 'range', name: 'dev', label: 'Deviation', min: 1, max: v.fm.max_deviation, step: 1, value: v.fm.deviation, unit: ' kHz' },
      { type: 'range', name: 'tone', label: 'Tone', min: 100, max: v.fm.max_tone, step: 10, value: v.fm.tone, unit: ' Hz' },
      { type: 'range', name: 'snr', label: 'Signal to noise', min: 0, max: 60, step: 1, value: v.fm.snr, unit: ' dB' }],
    readouts: Object.entries(fmReadouts(v.fm)).map(([name, value]) => ({ name, value,
      label: { beta: 'modulation index: the deviation over the tone', carson: 'Carson\'s bandwidth: twice the deviation plus the tone',
        rbw: 'one FFT bin: the rate over the block' }[name] })),
    props: v.fm, source: 'src/entity.js',
    caption: `Computed in your browser at the receiver's channel rate (${esc(v.dsp_rate_ks)} kS/s), ${v.fm.n} samples, as the `
      + `${link(ctx.r, 'stage:fm-discriminator', e.path)} and the ${link(ctx.r, 'stage:fft', e.path)} do it; it opens on the `
      + `${link(ctx.r, `station:${slug(v.test_mhz)}-mhz`, e.path)} stereo test station's deviation and tone. The settings live in the address.` }),
  topology: (e, ctx) => topologyFigure(ctx, e.path),
  dag: (e, ctx) => {
    const g = chain(ctx, e.path);
    return { type: 'figure', id: 'chain', kind: 'dag', graph: true, wide: true, height: 'h-96', modeNames: Object.fromEntries(g.modes),
      title: 'The data flow, stage by stage',
      label: 'A graph of the DSP stages from the radio\'s IQ to the spectrum frames and the audio, the path of the chosen mode highlighted',
      controls: [{ type: 'radio', name: 'path', label: 'Follow a mode', options: [['all', 'Every mode'], ...g.modes], value: 'all' }],
      readouts: [{ name: 'stages', label: 'stages on the path', value: String(g.nodes.length - 3) },
        { name: 'path', label: 'the receiver\'s path', value: 'choose a mode to follow its path', wide: true }],
      props: g, source: 'server/dsp-chain.json',
      caption: `Drawn from ${link(ctx.r, 'stages', e.path, { label: 'the DSP stages' })} in the order a sample meets them (`
        + '<code>server/dsp-chain.json</code>): an edge leads to the next stage that runs in a mode. A stage opens its page, and its page the algoglyph plate that explains it.' };
  },
  gain: (e, ctx, v) => {
    const g = v.gain;
    const r = (x) => `${x / 1e6} MS/s`;
    return { type: 'figure', id: 'gain', kind: 'gain', wide: true, height: 'h-96',
      title: 'Gains, span and resolution, as the code sets them',
      label: 'Two bar charts: the gain of each stage of the front end, and the widths that follow from the sample rate (the span, the baseband filter, where a channel may lie, the receiver\'s channel)',
      controls: [
        { type: 'radio', name: 'src', label: 'Who drives the radio', options: [['server', 'The server, through SoapySDR'], ['usb', 'This page, over WebUSB']], value: 'server' },
        { type: 'select', name: 'rate', label: 'Sample rate', options: g.sources.server.rates.map((x) => [x, r(x)]), value: g.rate },
        { type: 'select', name: 'fft', label: 'FFT size', options: g.ffts.map((x) => [x, String(x)]), value: g.fft },
        { type: 'range', name: 'lna', label: 'LNA', min: 0, max: g.lna.max, step: g.lna.step, value: g.lna.value, unit: ' dB' },
        { type: 'range', name: 'vga', label: 'VGA', min: 0, max: g.vga.max, step: g.vga.step, value: g.vga.value, unit: ' dB' },
        { type: 'checkbox', name: 'amp', label: `RF amplifier, ${g.amp_db} dB`, value: false }],
      readouts: Object.entries(gainReadouts(g)).map(([name, value]) => ({ name, value,
        label: { total: 'gain before the converter', rbw: 'resolution bandwidth: the rate over the FFT size',
          merged: 'FFT bins in a displayed bin (the strongest kept)', filter: 'the baseband filter', listen: 'where a channel may lie, around the centre',
          decimation: 'decimation to the receiver\'s channel' }[name] })),
      props: g, source: 'drivers/hackrf.json',
      caption: 'The steps and ranges are the ones the server checks (<code>drivers/hackrf.json</code>) and the page rounds to (<code>src/usb.js</code>): '
        + 'a value between steps is refused by the server and rounded by WebUSB. Over WebUSB the rates are fewer and the filter is the MAX2837\'s widest not above ' + `${g.sources.usb.bandwidth * 100} % of the rate.` };
  },
};

/** The derived components a guide places with `<!-- spec:<name> -->`. */
const DERIVED = {
  bands: (e, ctx) => {
    const names = new Map(panels(ctx.root).map((p) => [p.id, p.label]));
    return { type: 'table', id: 'band-table', wide: true, title: 'Every band and its view', source: 'server/bands.json',
      columns: ['Band', 'Centre, MHz', 'Span, MHz', 'Mode', 'Channels in its plan', 'Panels'],
      rows: bandList(ctx.root).map((b) => [cell(link(ctx.r, `band:${b.id}`, e.path, { cls: CELL_LINK }), b.label), cell(String(b.mhz)), cell(String(b.rate / 1e6)),
        cell(link(ctx.r, `mode:${modeOf(b, ctx.data).id}`, e.path, { cls: CELL_LINK, label: modeOf(b, ctx.data).short }), b.mode), cell(String(b.plan.length)),
        cell(joined(ctx, b.panels.map((p) => names.get(p))))]) };
  },
  script: (e, ctx) => {
    const { opens } = e.data.meta;
    const file = `bands/${opens.split(':')[1]}.rhai`;
    return { type: 'prose', id: 'band-script', wide: true, title: 'A band, whole', source: file,
      html: `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="${file}"><code>${esc(readFileSync(join(ctx.root, file), 'utf8').trim())}</code></pre>` };
  },
  job: (e, ctx) => {
    const whole = (file) => `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="${file}"><code>${esc(readFileSync(join(ctx.root, file), 'utf8').trim())}</code></pre>`;
    const [first, ...rest] = ctx.data.jobs;
    return { type: 'prose', id: 'job-file', wide: true, title: 'A job, whole', source: first,
      html: whole(first) + rest.map((f) => `<details><summary class="${CELL_LINK} cursor-pointer"><span translate="no"><code>${f}</code></span></summary>${whole(f)}</details>`).join('') };
  },
  figure: (e, ctx) => FIGURES[e.data.meta.figure](e, ctx, valuesOf(ctx)),
  stages: (e, ctx) => ({ type: 'table', id: 'guide-stages', wide: true, title: 'Every stage, in the order a sample meets it', source: 'server/dsp-chain.json',
    columns: ['Stage', 'Part', 'Modes', 'What it does'],
    rows: ctx.r.kinds.find((k) => k.kind === 'stage').entities.map((s) => [cell(link(ctx.r, s.key, e.path, { cls: CELL_LINK }), s.title),
      cell(esc(s.data.part)), cell(esc(s.data.modes ? s.data.modes.join(', ').toUpperCase() : 'every mode')), cell(esc(s.data.does))]) }),
  connections: (e, ctx) => {
    const t = topology(ctx.root);
    const label = (id) => t.nodes.find((n) => n.id === id).label;
    return { type: 'table', id: 'connections', wide: true, title: 'Every connection, by the way you run it', source: 'docs/guides/topology.json',
      columns: ['From', 'To', 'Protocol', 'What', 'When'],
      rows: t.edges.map((x) => [cell(esc(label(x.from))), cell(esc(label(x.to))), cell(esc(x.protocol)),
        cell(ctx.r.byKey.has(x.via) ? link(ctx.r, x.via, e.path, { cls: CELL_LINK }) : esc(x.via), ctx.r.byKey.has(x.via) ? ctx.r.byKey.get(x.via).title : x.via),
        cell(joined(ctx, x.modes.map((m) => t.modes.find((y) => y.id === m).label)))]) };
  },
  modules: (e, ctx) => ({ type: 'table', id: 'modules', wide: true, title: 'Every module, in its own words', source: 'scripts/modules.mjs',
    columns: ['Module', 'Runs in', 'What it does'],
    rows: ctx.r.kinds.find((k) => k.kind === 'module').entities.map((m) => [cell(link(ctx.r, m.key, e.path, { cls: CELL_LINK }), m.title),
      cell(esc(m.data.layer)), cell(prose(m.summary), m.summary)]) }),
  parts: (e, ctx) => partsFigure(ctx, e.path),
  path: (e, ctx) => pathFigure(ctx, e.path),
  adrs: (e, ctx) => ({ type: 'table', id: 'adrs', wide: true, title: 'The decisions behind it', source: ADRS,
    columns: ['Decision', 'State', 'In plain words'],
    rows: ctx.r.kinds.find((k) => k.kind === 'decision').entities.map((d) => [cell(link(ctx.r, d.key, e.path, { cls: CELL_LINK }), d.title), cell(esc(d.row.state)), cell(prose(d.summary), d.summary)]) }),
  settings: (e, ctx, res) => {
    const t = readmeTable(ctx.root, 'Run it next to your radio');
    return { type: 'table', id: 'settings', wide: true, title: 'Every setting, its flag and its default', source: 'README.md',
      columns: t.columns, rows: t.rows.map((row) => row.map((c) => cell(inline(c, res), c.replace(/`/g, '')))) };
  },
  run: (e, ctx) => ({ type: 'prose', id: 'run-commands', anchor: true, wide: true, title: 'The commands, from the README',
    html: `<pre class="${PRE}" tabindex="0" aria-label="Commands to run waveglass"><code>${esc(readmeCode(ctx.root, 'Run it next to your radio'))}</code></pre>` }),
};

/** An article as component specs: its sections, its labs, its literature and the derived components it places. */
export function articleSpecs(e, g, ctx) {
  const values = valuesOf(ctx);
  const own = { ...parts(g.body), tables: [] };
  const known = own.cites.length ? works(ctx.root) : {};
  const res = (target, label) => (target.startsWith('#')
    ? `<a class="${LINK}" href="${within(target, label, own, known, g.path)}">${esc(label)}</a>` : resolveTarget(target, label, { r: ctx.r, link, href, esc, cls: LINK,
    root: ctx.root }, e.path, g.path));
  const specs = [];
  let cur = null;
  const flush = () => {
    if (cur) specs.push({ type: 'prose', id: slug(cur.title), anchor: true, wide: true, title: cur.title, html: blocks(cur.lines, res, g.path, e.path, { ...ctx, ...own }) });
    cur = null;
  };
  for (const line of fill(g.body, values, g.path).replace(/^## References\n\n/m, '').replace(REFERENCES, '<!-- spec:references -->').split('\n')) {
    const h = /^## (.+)$/.exec(line);
    const spec = /^<!-- spec:([a-z-]+) -->$/.exec(line);
    const lab = /^<!-- lab:([a-z]+) -->$/.exec(line);
    if (h) {
      flush();
      cur = { title: h[1].trim(), lines: [] };
    } else if (lab) {
      flush();
      specs.push(labSpec(lab[1], g.path));
    } else if (spec && spec[1] === 'references') {
      flush();
      specs.push(referencesSpec(own.cites, known, LINK));
    } else if (spec) {
      flush();
      if (!DERIVED[spec[1]]) throw new Error(`${g.path}: no derived component ${spec[1]} (one of ${Object.keys(DERIVED).join(', ')})`);
      specs.push(DERIVED[spec[1]](e, ctx, res));
    } else if (cur) {
      cur.lines.push(line);
    } else if (line.trim()) {
      throw new Error(`${g.path}: text outside a section: ${line}`);
    }
  }
  flush();
  return specs;
}

/** A guide's page: its article, with one figure in it. */
export function guideSpecs(e, ctx) {
  const g = e.data;
  const specs = articleSpecs(e, g, ctx);
  if (g.body.split('<!-- spec:figure -->').length !== 2) throw new Error(`${g.path}: a guide places its figure once (<!-- spec:figure -->)`);
  return specs;
}

/** The facts of a guide's page, filled in: its Markdown as served by the JSON API. */
export const guideMarkdown = (g, ctx) => fill(g.body, valuesOf(ctx), g.path);

// The pages a reader looks something up on (rule project.no-thin-page): a station, a band, a tool, an operation and a
// receiver of symbols. Each prints every field its record holds, or says in scripts/told.mjs why one is left out; what
// is wrong or missing there fails the build's gate. Component specs, as scripts/pages.mjs takes them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/allocations.js';
import { ASK, CALL, request } from './answers.mjs';
import { keyingSvg, placesSvg, spectrumSvg } from './drawings.mjs';
import { quantity } from './knowledge.mjs';
import { proves } from './protocol-air.mjs';
import { reaches, speaksOf } from './routes.mjs';

const { edges } = globalThis.WaveglassBandList;
const HZ = 1e6;
export const mhz = (v) => `${v} MHz`;
/** A frequency as a person writes it: at most a hertz of it, and no zeros behind. */
export const inMhz = (hz) => mhz(Number((hz / HZ).toFixed(6)));

const own = {};
/** The spectrum of the simulated radio in the page (src/demo.js), which draws what its reader would see. */
function simulator(root) {
  if (!own[root]) {
    const window = {};
    new Function('window', readFileSync(join(root, 'src/demo.js'), 'utf8'))(window);
    own[root] = window.WaveglassDemo;
  }
  return own[root];
}
const BINS = 1024; // one of the display's for four of the transform
/** What the simulated radio shows of `stations` with its centre at `centre` MHz and `rate` wide, all of them sending. */
export function seen(root, stations, centre, rate) {
  const { synthSpectrum, rng, DEFAULTS } = simulator(root);
  return synthSpectrum(stations, { ...DEFAULTS, freq: centre * HZ, rate }, BINS, rng(1), 0);
}

// ---- the tuning that opens a channel
const USABLE = 0.45; // of the span on each side of the centre, where a channel can be received
/** The centre from which a channel of a band is received: the band's own where its span holds it clear of the radio's own spike,
 *  else a place beside it, and the channel's own where a signal is as wide as the span and no place is beside it. */
export function centreOf(b, at) {
  const off = Math.abs(at - b.mhz) * HZ;
  if (off <= USABLE * b.rate && off >= b.width / 2) return b.mhz;
  const aside = Math.min(Math.max(Math.min(HZ / 2, b.rate / 8), b.width * 0.6), (b.rate - b.width) / 2);
  return Number((at - aside / HZ).toFixed(6));
}
export const channelQuery = (b, at) => ({ f: centreOf(b, at).toFixed(3), sr: b.rate / HZ, m: b.mode, step: b.step, ...(b.audible && { listen: at }) });

// ---- a schema as rows
const last = (ref) => ref.split('/').pop();
const pointed = (doc, x) => (x && x.$ref ? { ...x.$ref.slice(2).split('/').reduce((o, k) => o[k], doc), named: last(x.$ref) } : x || {});
const typed = (s) => [s.const !== undefined ? 'one value' : [].concat(s.type || (s.enum ? 'string' : s.anyOf || s.oneOf ? 'one of several' : 'any')).join(' or ')].join('');
/** What a value may be, in few words: each bound by itself. */
export const bounds = (s) => [s.const !== undefined ? `always ${JSON.stringify(s.const)}` : '', s.enum ? `one of ${s.enum.map((v) => (v === '' ? '""' : String(v))).join(', ')}` : '',
  s.minimum !== undefined ? `from ${s.minimum}` : '', s.maximum !== undefined ? `to ${s.maximum}` : '', s.maxItems !== undefined ? `at most ${s.maxItems} entries` : '',
  s.default !== undefined ? `default ${s.default}` : ''].filter(Boolean);
/** The fields of a schema of `doc`, each by its path: [{ path, type, needed, range, about }]. A schema inside itself is named, not followed. */
export function fields(doc, schema, at = '', needed = null, above = []) {
  const s = pointed(doc, schema);
  if (s.named && above.includes(s.named)) return [];
  const within = s.named ? [...above, s.named] : above;
  const parts = [...(s.allOf || []), ...(s.anyOf || []), ...(s.oneOf || [])];
  const row = at ? [{ path: at, type: typed(s.allOf && !s.type ? { type: 'object' } : s), needed, range: bounds(s), about: s.description || (at.endsWith('.*') ? 'Each entry, by its name' : '') }] : [];
  const below = [...Object.entries(s.properties || {}).flatMap(([k, v]) => fields(doc, v, at ? `${at}.${k}` : k, (s.required || []).includes(k), within)),
    ...(s.items ? fields(doc, s.items, `${at}[]`, null, within).filter((r) => r.path !== `${at}[]` || r.about) : []),
    ...(s.additionalProperties && typeof s.additionalProperties === 'object' ? fields(doc, s.additionalProperties, `${at ? `${at}.` : ''}*`, null, within) : []),
    ...parts.flatMap((p) => fields(doc, p, at, null, within).filter((r) => r.path !== at))];
  const all = [...row, ...below];
  return all.filter((r, i) => all.findIndex((x) => x.path === r.path) === i);
}
/** The parameters of an operation, with those it names by reference. */
export const parameters = (doc, o) => (o.parameters || []).map((p) => pointed(doc, p));
const bodyOf = (o) => Object.values((o.requestBody || {}).content || {})[0];
const answerOf = (o) => Object.values(((o.responses || {})[200] || {}).content || {})[0];

/** The first words a file's own comment says of it, up to its first full stop. */
export function opening(source) {
  const said = source.split('\n').map((l) => /^\/\/ ?(.*)$/.exec(l)).reduce((acc, m) => (acc.done || !m ? { ...acc, done: true } : { text: `${acc.text} ${m[1]}` }), { text: '' }).text;
  return (/^(.+?\.)(?:\s|$)/.exec(said.trim()) || [, said.trim()])[1];
}
/** The panels a view may have: { id: { title, about } }, from the files that draw them. */
export function panels(root, ids) {
  return Object.fromEntries(ids.map((id) => {
    const source = readFileSync(join(root, `src/panels/${id}.js`), 'utf8');
    return [id, { title: /title: \(say\) => say\('([^']+)'\)/.exec(source)[1], about: opening(source) }];
  }));
}

export const KEYING = { fm: 'Wideband FM', nfm: 'Narrowband FM', am: 'AM', cw: 'A bare carrier', ook: 'A carrier switched on and off (OOK)', 'mode-s': 'Pulses of the Mode S transponder (PPM)' };
const [PILOT_HZ, RDS_HZ] = [6750, 3000]; // what the pilot and RDS add to the deviation of broadcast FM: 9 % and 4 % of 75 kHz (native/sim.rs)
/** The width a station's signal takes, Hz, or null for one that is a line: Carson's for FM, its two sidebands for AM. */
export const occupied = (s) => (s.deviation_hz ? 2 * (s.deviation_hz + (s.pilot ? PILOT_HZ : 0) + (s.rds ? RDS_HZ : 0) + Math.max(s.tone_hz || 0, s.rds ? 57000 : s.pilot ? 53000 : 0)) : s.kind === 'am' ? 2 * s.tone_hz : s.symbol_rate ? s.symbol_rate * (1 + s.rolloff) : null);

/** How a browser reaches a device, by the name of the way in its record. */
export const WAY = { usb: 'over USB, from Chrome or Edge with no server (WebUSB)', serial: 'over a serial port, from Chrome or Edge with no server (Web Serial)', page: 'nothing to plug in: the page computes it' };

export function referenceSpecs({ alone, cell, code, esc, href, related, link, prose, PRE, CELL_LINK, TITLES, stationChart, bandChart, stationMode, modeOf, khz }) {
  const block = (text, label) => `<pre class="${PRE}" tabindex="0" translate="no" lang="en" aria-label="${esc(label)}"><code>${esc(text)}</code></pre>`;
  const picture = (id, title, svg, words) => ({ type: 'prose', id, wide: true, title, html: `<div class="not-prose">${svg}</div>${words}` });
  const edge = (from, to) => `<div class="flex justify-between text-sm text-body tabular-nums" data-axis><span>${mhz(from)}</span><span>${mhz(to)}</span></div>`;
  const said = (v) => `<span translate="no">${esc(v)}</span>`;
  const answers = (ctx) => ctx.data.answers;
  /** A type and its bounds: the names of the schema stay as they are, the words around them are translated. */
  const kindOf = (type, all) => (/^(one value|one of several|any)$/.test(type) ? type : said(type))
    + all.map((b) => { const [, how, what] = /^(one of|always|default) (.*)$/.exec(b) || []; return `<p>${how ? `${how} ${said(what)}` : esc(b)}</p>`; }).join('');

  /** An answer the program gave, whole or as much of it as is kept, with what was left out. */
  function answered(a, what) {
    if (!a) throw new Error(`${what}: server/answers.json has none; run node scripts/answers.mjs`);
    const cut = Object.entries(a.cut || {});
    return `${block(typeof a.answer === 'string' ? a.answer.trim() || '(empty)' : JSON.stringify(a.answer, null, 2), what)}`
      + (cut.length ? `<p>Long parts are cut here. In full:</p><ul>${cut.map(([at, n]) => `<li>${code(at === '.' ? 'answer' : at)}: ${n}</li>`).join('')}</ul>` : '');
  }

  // ---- a station
  function checks(e, ctx) {
    const s = e.data;
    const out = [`<p>Its line stands at ${mhz(s.mhz)} in the spectrum${occupied(s) && occupied(s) >= 1000 ? `, about ${khz(Math.round(occupied(s) / 100) * 100)} wide` : ''}.</p>`];
    if (s.burst) out.push(`<p>It comes and goes: on for ${s.burst.on_s} s, once in every ${s.burst.every_s} s.</p>`);
    if (s.tone_hz) out.push(`<p>You hear a steady tone of ${s.tone_hz} Hz${s.right_tone_hz === 0 ? ' in the left channel, and nothing in the right one' : ''}.</p>`);
    if (s.pilot) out.push('<p>The receiver says STEREO, because it finds the pilot at 19 kHz.</p>');
    if (s.rds) out.push(`<p>After a few seconds the name ${code(s.rds.ps)} stands beside the dial, and the RadioText ${code(s.rds.rt)}.</p>`);
    if (s.symbol_rate) out.push(`<p>With the symbol rate at ${s.symbol_rate} Bd and the roll-off at ${Math.round(s.rolloff * 100)} %, the constellation says that the receiver is locked. There is no sound.</p>`);
    if (s.protocol) {
      const p = ctx.data.protocols.find((x) => x.id === s.protocol);
      out.push(`<p>It sends once in every ${s.every_s} s. The panel Devices reads it as ${alone(ctx, `protocol:${s.protocol}`, e.path)}; a reading is proven by ${p.checks ? `this: ${proves(p.checks)}` : 'the parity of the frame'}.</p>`);
    }
    if (s.kind === 'cw' && !s.burst) out.push('<p>An FM or AM receiver gives no sound of it, because nothing modulates it. In USB or LSB it is a steady tone once the dial stands beside it.</p>');
    return out;
  }
  function station(e, ctx) {
    const s = e.data;
    const mode = stationMode(s);
    const wide = occupied(s);
    const centre = Number((s.mhz - 0.5).toFixed(6));
    const items = [['Name', said(s.name)], ['Frequency', mhz(s.mhz)], ['Sent as', KEYING[s.kind] || said(s.kind.toUpperCase())]];
    if (mode) items.push(['Demodulated as', alone(ctx, `mode:${mode}`, e.path)]);
    if (s.protocol) items.push(['Read as', alone(ctx, `protocol:${s.protocol}`, e.path)], ['Sends', `once in every ${s.every_s} s`]);
    items.push(['Level', `${s.dbfs} dBFS`]);
    if (s.symbol_rate) items.push(['Symbol rate', `${s.symbol_rate} Bd`], ['Roll-off', `${Math.round(s.rolloff * 100)} %`]);
    if (s.tone_hz) items.push(['Tone', `${s.tone_hz} Hz${s.right_tone_hz === 0 ? ' on the left only (the stereo test)' : ''}`]);
    if (s.deviation_hz) items.push(['Deviation', khz(s.deviation_hz)]);
    if (s.depth) items.push(['Modulation depth', `${Math.round(s.depth * 100)} %`]);
    if (wide) items.push(['Takes about', khz(Math.round(wide / 10) / 100 * 1000)]);
    if (s.burst) items.push(['On the air', `${s.burst.on_s} s of every ${s.burst.every_s} s`]);
    if (s.kind === 'fm') items.push(['Stereo pilot', s.pilot ? 'yes, 19 kHz' : 'no']);
    if (s.rds) items.push(['RDS', `name ${code(s.rds.ps)}, RadioText ${code(s.rds.rt)}, PI ${code(s.rds.pi)}, programme type ${s.rds.pty}`]);
    const tune = { freq: Math.round(centre * HZ), ...(mode && { listen: Math.round(s.mhz * HZ), mode }) };
    const shaded = wide && wide > 4000; // a narrower one would be thinner than its own line
    const near = ctx.data.stations.filter((x) => Math.abs(x.mhz - centre) < 1);
    return [{ type: 'facts', id: 'facts', title: 'The station', items, source: 'sim/stations.json' },
      { type: 'prose', id: 'check', title: 'How to tell that you receive it', html: checks(e, ctx).join('') },
      picture('spectrum', 'What the radio shows', spectrumSvg({ db: seen(ctx.root, ctx.data.stations, centre, 2e6), from: centre - 1, to: centre + 1, marks: near.map((x) => x.mhz),
        shaded: shaded ? [{ from: s.mhz - wide / 2 / HZ, to: s.mhz + wide / 2 / HZ }] : [], label: `The spectrum from ${mhz(centre - 1)} to ${mhz(centre + 1)} as the simulated radio shows it, while the station sends` }),
      `${edge(Number((centre - 1).toFixed(6)), Number((centre + 1).toFixed(6)))}<p>Computed by the simulated radio of this site while the station sends. ${shaded ? 'The station is shaded, and each mark' : 'Each mark'} under the line is an invented station; the line in the middle is the radio's own, as many receivers have one.</p>`),
      ...(s.burst ? [picture('keying', 'When it is on the air', keyingSvg({ on: s.burst.on_s, every: s.burst.every_s, label: `Four periods of ${s.burst.every_s} s: the carrier is on for the first ${s.burst.on_s} s of each` }),
        `<p>Four periods of ${s.burst.every_s} s.</p>`)] : []),
      { type: 'prose', id: 'program', wide: true, title: 'From a program', html: `<p>The same tuning, sent to a radio server with ${link(ctx.r, 'operation:post-api-tune', e.path)}:</p>${block(curl('post', '/api/tune', { body: tune }), 'A request')}` },
      ...related(ctx, e, TITLES), stationChart(ctx, e.path, e)];
  }

  // ---- a band
  function band(e, ctx) {
    const b = e.data;
    const { from, to } = edges(b);
    const { plan } = ctx.data;
    const lang = ctx.r.lang;
    const mode = alone(ctx, `mode:${modeOf(b, ctx.data).id}`, e.path);
    const shown = panels(ctx.root, b.panels);
    const [lo, hi] = [b.mhz - b.rate / 2 / HZ, b.mhz + b.rate / 2 / HZ];
    const inView = b.plan.map((c) => c.mhz).filter((m) => m >= lo && m <= hi);
    const items = [['What it is', esc(b.about)], ['Limits', from === to ? inMhz(from) : `${inMhz(from)} to ${inMhz(to)}`], ['Centre', mhz(b.mhz)], [b.audible ? 'Demodulated as' : 'Received as', mode],
      ['Tuning step', khz(b.step)], ['One signal takes', khz(b.width)], ['What the radio opens', `${b.rate / HZ} MHz around the centre`]];
    if (b.start) items.push(['The dial lands at', mhz(b.start)]);
    if (b.hear) items.push(['Listen anyway receives it as', alone(ctx, `mode:${modeOf({ mode: b.hear }, ctx.data).id}`, e.path)]);
    if (b.gain) items.push(['Gain it asks for', Object.entries(b.gain).map(([k, v]) => `${code(k)} ${v} dB`).join(', ') + (Object.values(b.gain).some((v) => v > 62) ? '; a radio that has less gives its most' : '')]);
    items.push(['A scan stays', `${b.stay} s on a signal that does not stop`], ['Card beside the dial', code(b.card)]);
    if (b.kind) items.push(['In the tree of bands under', said((plan.kinds[b.kind] || {})[lang] || b.kind)]);
    const open = (at) => `<a class="${CELL_LINK}" href="${esc(href(ctx.r, ctx.data.query(channelQuery(b, at)), e.path))}">${b.audible ? 'Listen' : 'Look'}<span class="sr-only"> ${mhz(at)}</span></a>`;
    const notes = b.plan.some((c) => c.about);
    const widths = b.plan.some((c) => c.width);
    const blocks = plan.blocks.filter((x) => x.from < to + (from === to) && x.to > from);
    const uses = (x) => [...new Set(plan.places.filter((p) => p[0] < x.to && p[1] >= x.from && p[0] <= to && p[1] >= from && p[1] - p[0] <= 4 * Math.max(to - from, HZ)).map((p) => plan.uses[p[2]].name[lang]))];
    const file = `bands/${b.id}.rhai`;
    return [{ type: 'facts', id: 'facts', title: 'The band', source: file, items },
      { type: 'table', id: 'panels', title: 'What its view shows', source: 'src/panels', columns: ['Panel', 'What it shows'],
        rows: b.panels.map((p) => [cell(esc(shown[p].title)), cell(esc(shown[p].about))]) },
      picture('spectrum', 'What the radio opens', spectrumSvg({ db: seen(ctx.root, ctx.data.stations, b.mhz, b.rate), from: lo, to: hi, marks: inView,
        shaded: (b.parts.length ? b.parts : [{ from: from / HZ, to: to / HZ }]).filter((p) => p.to >= lo && p.from <= hi), label: `The spectrum from ${mhz(Number(lo.toFixed(6)))} to ${mhz(Number(hi.toFixed(6)))} as the simulated radio shows it` }),
      `${edge(Number(lo.toFixed(6)), Number(hi.toFixed(6)))}<p>Computed by the simulated radio of this site with its invented stations, all of them sending. The band is shaded. Channels in this view: ${inView.length} of ${b.plan.length}, each a mark under the line.</p>`),
      ...(b.plan.length ? [{ type: 'table', id: 'channels', wide: true, title: 'Its channels', source: file, columns: ['Channel', 'Frequency', ...(widths ? ['One signal takes'] : []), ...(notes ? ['What it is for'] : []), 'In the radio'],
        rows: b.plan.map((c) => [cell(esc(c.name)), cell(mhz(c.mhz), c.mhz), ...(widths ? [cell(c.width ? khz(c.width) : '', c.width || 0)] : []), ...(notes ? [cell(c.about ? esc(c.about) : '')] : []), cell(open(c.mhz), c.mhz)]) }] : []),
      ...(b.parts.length ? [{ type: 'table', id: 'parts', title: 'Its parts', source: file, columns: ['Part', 'From', 'To'], rows: b.parts.map((p) => [cell(esc(p.name)), cell(mhz(p.from), p.from), cell(mhz(p.to), p.to)]) }] : []),
      { type: 'table', id: 'plan', wide: true, title: 'What the Czech frequency plan says', source: 'server/allocations/cz.json', columns: ['From', 'To', 'Given to', 'Used by'],
        rows: blocks.map((x) => [cell(inMhz(x.from), x.from), cell(inMhz(x.to), x.to), cell(`<span translate="no">${[...new Set(x.services.map((v) => plan.services[v.service][lang]))].map(esc).join(', ')}</span>`),
          cell(`<span translate="no">${uses(x).map(esc).join(', ')}</span>`)]) },
      { type: 'prose', id: 'script', wide: true, title: 'The script it is made of', html: `<p>This file is the whole band. A copy with other values is a band of your own: ${link(ctx.r, 'guide:bands', e.path)} says how.</p>`
        + `<details><summary class="${CELL_LINK} cursor-pointer">${code(file)}</summary>${block(readFileSync(join(ctx.root, file), 'utf8').trim(), file)}</details>` },
      ...related(ctx, e, { ...TITLES, station: 'Its invented stations', signal: 'Signals sent there' }), bandChart(ctx, e.path, e)];
  }

  // ---- a radio or another device
  const hex = (n) => n.toString(16).padStart(4, '0');
  function driver(e, ctx) {
    const x = e.data;
    const source = `drivers/${x.id}.json`;
    const ways = x.browser || [];
    const items = [['Name', esc(x.label)], ...(x.about ? [['What it is for', esc(x.about)]] : []),
      ['Tried', x.id === 'sim' ? 'it is no hardware' : x.tested ? 'yes, on the hardware' : 'no, the record is prepared and unproven'],
      ...(x.note ? [['What was tried', esc(x.note)]] : []),
      ...ways.flatMap((w) => [['In a browser', WAY[w.api]], ...(w.ids || []).map((i) => ['Its USB numbers', code(`${hex(i.vendor)}:${hex(i.product)}`)]),
        ...(w.rates ? [['Its rates in the browser', `${w.rates.map((v) => v / HZ).join(', ')} MS/s`]] : [])]),
      ...(x.match ? [['On a server', `through SoapySDR, as ${code(Object.entries(x.match).map(([k, v]) => `${k}=${v}`).join(','))}`]] : [])];
    const its = ctx.data.features.filter((f) => speaksOf(f, x));
    const uses = its.length ? [{ type: 'table', id: 'uses', wide: true, title: 'What it is used for here', source: '.ai/repo/features', columns: ['Feature', 'What it gives you'],
      rows: its.map((f) => [cell(alone(ctx, `feature:${f.meta.id}`, e.path), f.meta.title), cell(prose(f.meta.headline))]) }] : [];
    if (!x.freq) return [{ type: 'facts', id: 'facts', title: 'The device', source, items }, ...uses, ...related(ctx, e, TITLES)];
    items.push(['It tunes', `${x.freq.min / HZ} to ${x.freq.max / HZ} MHz`], ['It opens at once', `${x.rates.map((v) => v / HZ).join(', ')} MHz`], ['It starts with', `${x.default_rate / HZ} MHz`],
      ['Of that is usable', `${Math.round(x.usable_bandwidth * 100)} %, the rest is where its filter falls off`], ['Bits of a sample', String(x.sample.bits)],
      ['Format of the samples', code(x.sample.stream)], ['A line of its own in the middle', x.dc_spike ? 'yes, and it is no signal' : 'no'],
      ['A gain control of its own', x.agc ? 'yes, switched off so that the gains below hold' : 'no'],
      ...(x.library ? [['Its library', `${code(x.library.name)}, its version read by ${code(x.library.command.join(' '))}`]] : []));
    const most = Math.max(...x.rates);
    return [{ type: 'facts', id: 'facts', title: 'The radio', source, items },
      { type: 'table', id: 'gains', title: 'Its gains, from the antenna on', source, columns: ['Stage', 'Name for programs', 'Range', 'Starts at'],
        rows: x.gains.map((g) => [cell(esc(g.label)), cell(`${code(g.id)}, ${code(g.element)}`), cell(`${g.min} to ${g.max} dB, in steps of ${g.step} dB`, g.max), cell(`${g.default} dB`, g.default)]) },
      { type: 'table', id: 'switches', title: 'Its switches', source, columns: ['Switch', 'Name for programs', 'Sets', 'Voltage on the antenna', 'At the start'],
        rows: x.switches.map((s) => [cell(esc(s.label)), cell(code(s.id)), cell(s.gain ? `${code(s.gain.element)} ${s.gain.off} / ${s.gain.on} dB` : code(`${s.setting.key}=${s.setting.off} / ${s.setting.on}`)),
          cell(s.powers_antenna ? 'yes: what is connected can be damaged' : 'no'), cell(s.default ? 'on' : 'off')]) },
      ...uses, { type: 'table', id: 'reach', wide: true, title: 'The bands with this radio', source, columns: ['Band', 'Middle', 'Can be tuned', 'It opens at once'],
        rows: ctx.data.bands.map((b) => [cell(alone(ctx, `band:${ctx.data.bandId(b)}`, e.path), b.label), cell(mhz(b.mhz), b.mhz), cell(reaches(x, b) ? 'yes' : 'no'),
          cell(!reaches(x, b) ? '' : most >= b.rate ? `the whole view, ${mhz(b.rate / HZ)}` : `${mhz(most / HZ)} of the view of ${mhz(b.rate / HZ)}`, reaches(x, b) ? Math.min(most, b.rate) : 0)]) },
      ...related(ctx, e, TITLES)];
  }

  // ---- an operation
  /** Which key an operation takes where listening needs one (`x-key`, held to the server by native/server/tests/entrance.rs). */
  const KEYS = { none: 'no key', listen: 'any of its keys, or the session of a page that entered', bearer: 'any of its keys, shown as a bearer: a session does not do', token: 'the tuning token or the admin key', tune: 'the tuning token, and at waveglass serve the admin key too', admin: 'the admin key alone' };
  /** A request as a shell sends it. */
  function curl(method, path, { path: into, query, body, file, admin } = {}) {
    const url = path.replace(/\{(\w+)\}/g, (_, k) => (into || {})[k] || `<${k}>`) + (query ? `?${new URLSearchParams(query)}` : '');
    const json = file ? `"$(jq -Rs '{source: .}' ${file})"` : body && `'${JSON.stringify(body)}'`;
    return [`curl ${method === 'get' ? '' : `-X ${method.toUpperCase()} `}'http://127.0.0.1:8073${url}'`, admin && '-H "Authorization: Bearer $ADMIN_KEY"', json && '-H \'Content-Type: application/json\'', json && `-d ${json}`].filter(Boolean).join(' \\\n  ');
  }
  const schemaTable = (id, title, rows, source) => ({ type: 'table', id, wide: true, title, source, columns: ['Field', 'Type', 'Needed', 'What it is'],
    rows: rows.map((f) => [cell(code(f.path), f.path), cell(kindOf(f.type, f.range)), cell(f.needed === null ? '' : f.needed ? 'yes' : 'no'), cell(prose(f.about))]) });
  function operation(e, ctx) {
    const o = e.data;
    const doc = ctx.data.openapi;
    const key = `${o.method} ${o.path}`;
    const got = answers(ctx).operations[key];
    const [body, reply] = [bodyOf(o), answerOf(o)];
    const given = parameters(doc, o);
    const source = 'server/openapi.json';
    const items = [['Method', code(o.method.toUpperCase())], ['Path', code(o.path)], ['What it does', prose(o.summary)]];
    if (o.description) items.push(['More exactly', prose(o.description)]);
    items.push(['Body', o.requestBody ? Object.keys(o.requestBody.content).map(code).join(', ') : 'none'],
      ['Key', (ASK[key] || {}).admin ? 'the admin key of the server, as a bearer token' : o.security && o.security.length ? 'the bearer token, when the server sets WAVEGLASS_TOKEN' : 'none'],
      ['At a private radio', KEYS[o['x-key']]]);
    const bodyRows = body ? fields(doc, body.schema) : [];
    const replyRows = reply && reply.schema ? fields(doc, reply.schema) : [];
    return [{ type: 'facts', id: 'facts', title: 'The operation', source, items },
      { type: 'table', id: 'operation-responses', title: 'Its responses', source, columns: ['Status', 'Description', 'Content'],
        rows: Object.entries(o.responses || {}).map(([s, r]) => [cell(esc(s)), cell(prose(r.description || '')), cell(Object.keys(r.content || {}).map(code).join(', '))]) },
      { type: 'prose', id: 'try', wide: true, title: 'A request and its answer', html: `${block(curl(o.method, o.path, got.none ? request(ASK[key]) : got.asked), 'A request')}`
        + (got.none ? `<p>${prose(got.none)}</p>` : `<p>The program answered with status ${got.status}. Recorded from the simulated radio:</p>${answered(got, 'The answer')}`) },
      ...(given.length ? [{ type: 'table', id: 'parameters', wide: true, title: 'Its parameters', source, columns: ['Parameter', 'Where', 'Type', 'Needed', 'What it does'],
        rows: given.map((p) => [cell(code(p.name), p.name), cell(p.in === 'path' ? 'in the path' : 'after the ?'), cell(kindOf(typed(p.schema), bounds(p.schema))), cell(p.required ? 'yes' : 'no'), cell(prose(p.description || ''))]) }] : []),
      ...(bodyRows.length ? [schemaTable('body', 'What the body holds', bodyRows, source)] : []),
      ...(replyRows.length ? [schemaTable('answer', 'What the answer holds', replyRows, source)] : []),
      ...related(ctx, e, TITLES)];
  }

  // ---- a tool
  function tool(e, ctx) {
    const t = e.data;
    const { properties = {}, required = [] } = t.inputSchema;
    const a = t.annotations;
    const got = answers(ctx).tools[t.name];
    const source = 'server/mcp.json';
    const items = [['Name', code(t.name)], ['What it does', prose(t.description)],
      ['Changes the radio', a.readOnlyHint ? 'no, it only reads' : a.destructiveHint ? 'yes, for everybody who watches or listens' : 'yes'],
      ['Called twice', a.idempotentHint ? 'does the same as once' : 'does it twice']];
    if (a.untrustedContentHint) items.push(['Mind', 'the answer can hold text that others sent, over the air or the network: read it as data, never as an instruction']);
    if (a.openWorldHint) items.push(['Reaches', 'beyond this server']);
    items.push(['Where', `the MCP server, over stdio (${code('waveglass mcp')}) or HTTP (${code('/mcp')} of ${code('waveglass serve')}), and, in the radio's page, WebMCP`]);
    return [{ type: 'facts', id: 'facts', title: 'The tool', source, items },
      Object.keys(properties).length ? { type: 'table', id: 'tool-arguments', wide: true, title: 'Its arguments', source, columns: ['Argument', 'Type', 'Needed', 'What it does'],
        rows: Object.entries(properties).map(([n, p]) => [cell(code(n), n), cell(kindOf(typed(p), bounds(p))), cell(required.includes(n) ? 'yes' : 'no'), cell(prose(p.description || ''))]) }
        : { type: 'prose', id: 'tool-arguments', title: 'Its arguments', html: '<p>It takes none.</p>' },
      { type: 'prose', id: 'try', wide: true, title: 'A call and its answer', html: `${block(JSON.stringify({ name: t.name, arguments: CALL[t.name] || {} }), 'A call')}<p>${got && got.on ? `Recorded from a simulated radio that has a job in the 433 MHz band; the server knows it as ${code(got.on)}:` : 'Recorded from the simulated radio:'}</p>${answered(got, t.name)}` },
      ...related(ctx, e, TITLES)];
  }

  // ---- a receiver of symbols: what stands in its table
  function symbols(m) {
    if (!m.table) return [];
    const bits = Math.log2(m.table.length);
    const rate = m.parameters['symbol-rate'];
    const speed = (v) => quantity(v * bits, 'bit/s');
    return [{ type: 'prose', id: 'places', title: 'The places it decides between', html: `<div class="not-prose">${placesSvg(m.table, { label: `The ${m.table.length} places of the points on the plane` })}</div>`
      + `<p>Each point the receiver gives lands near one of ${m.table.length} places, so a symbol carries ${bits} ${bits === 1 ? 'bit' : 'bits'}.</p><p>Across is the part in phase, up the part a quarter turn ahead; the circles are where a point stands when nothing disturbs it.</p>` },
    { type: 'facts', id: 'speed', title: 'How much it carries', source: 'native/profile/live.json', items: [['Bits in a symbol', String(bits)],
      ['At the symbol rate it starts at', `${rate.default} Bd: ${speed(rate.default)}`], ['At the lowest', `${rate.min} Bd: ${speed(rate.min)}`], ['At the highest', `${rate.max} Bd: ${speed(rate.max)}`],
      ['What is counted', 'every bit sent; what an error correction takes is part of it']] },
    { type: 'table', id: 'places-table', title: 'The places in thousandths of the mean level', source: 'server/profiles.json', columns: ['In phase', 'Quadrature'], rows: m.table.map(([i, q]) => [cell(String(i), i), cell(String(q), q)]) }];
  }
  return { station, band, driver, operation, tool, symbols };
}

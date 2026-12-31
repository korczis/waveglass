// The pages of the reference say what their records hold (rule project.no-thin-page): the gate over the built site, and
// what it must refuse: a value that is missing, another one, a field nobody decided about. Then what the pages are made
// of: the pictures, a schema as rows, the tuning of a channel, and an answer cut, compared and kept free of this computer.
// Run after scripts/build.mjs; it starts nothing (scripts/answers.mjs --check asks the program).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASK, CALL, differences, private_, stale, trimmed } from '../scripts/answers.mjs';
import { across, keyingSvg, placesSvg, spectrumSvg } from '../scripts/drawings.mjs';
import { bounds, centreOf, channelQuery, fields, inMhz, occupied, opening, panels, parameters, seen } from '../scripts/reference.mjs';
import { inBand, load, modulationOf, routes } from '../scripts/routes.mjs';
import { TOLD, judge, leaves, main, told, untold } from '../scripts/told.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const data = load(ROOT);
const r = routes(ROOT, data);
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
};
const page = (path) => told(readFileSync(join(DIST, path, 'index.html'), 'utf8'));
const station = data.stations.find((s) => s.rds);
const at = `stations/${String(station.mhz).replace('.', '-')}-mhz`;

check('every value of every station, band, tool, operation and receiver of symbols stands on its page, in each language', () => {
  const { findings, pages, values } = judge(DIST, ROOT);
  assert.deepEqual(findings, []);
  const kinds = ['station', 'band', 'protocol', 'tool', 'operation'];
  assert.equal(pages, 2 * r.entities.filter((e) => kinds.includes(e.kind) || (e.kind === 'mode' && e.data.table)).length);
  assert.ok(values > pages, `${values} values`);
  const [log, err] = [[], []];
  assert.equal(main(['--dist', DIST], { log: (x) => log.push(x), err: (x) => err.push(x) }), 0);
  assert.match(log[0], /stand on them/);
  assert.equal(main(['--dist', join(ROOT, 'docs')], { err: (x) => err.push(x) }), 1);
  assert.match(err[0], /the page is not built/);
});

check('a value that is gone, another value and a field nobody decided about are refused by name', () => {
  const good = page(at);
  assert.deepEqual(untold('station', station, good, data), []);
  assert.deepEqual(untold('station', { ...station, dbfs: -99 }, good, data), [`dbfs: "Level" says "${station.dbfs} dBFS", not "-99 dBFS"`]);
  assert.deepEqual(untold('station', { ...station, colour: 'red' }, good, data), ['colour is in the record, and neither on the page nor left out with a reason']);
  assert.match(untold('station', station, { ...good, facts: good.facts.filter(([l]) => l !== 'Tone') }, data).join(), /"Tone" is not on the page/);
  const band = data.bands.find((b) => b.plan.some((c) => c.about));
  const its = page(`bands/${band.id}`);
  assert.deepEqual(untold('band', band, its, data), []);
  assert.match(untold('band', { ...band, plan: [{ name: 'X', mhz: 1 }] }, its, data)[0], /the table channels has no row with "X", "1 MHz"/);
  // the two that stood on the site until 2026-12-31: every band said the span of the radio's first start
  assert.match(untold('band', { ...band, rate: 3e6 }, its, data)[0], /What the radio opens/);
});

check('every reason for leaving a value out is written, and no rule stands for a field that no record has', () => {
  const items = { protocol: data.protocols, station: data.stations, band: data.bands, tool: data.tools, operation: data.operations, mode: data.modes };
  for (const [kind, rules] of Object.entries(TOLD)) {
    const has = new Set(items[kind].flatMap((x) => leaves(x, rules).map(([p]) => p)));
    for (const [path, rule] of Object.entries(rules)) {
      if (rule.reason !== undefined) assert.ok(rule.reason.length > 15, `${kind} ${path}`);
      // `plan[].width`, `tags` and `description` are the schema's: no record has to use them today
      else assert.ok(has.has(path) || ['plan[].width', 'kind'].includes(path), `${kind}: no record has ${path}`);
    }
  }
});

check('a station that is no carrier is not called one, and what takes no place in the spectrum has no width', () => {
  for (const s of data.stations.filter((x) => x.protocol)) {
    const text = readFileSync(join(DIST, `stations/${String(s.mhz).replace('.', '-')}-mhz/index.html`), 'utf8');
    assert.doesNotMatch(text, /unmodulated|bare carrier/, s.name);
  }
  assert.equal(occupied({ kind: 'cw' }), null);
  assert.equal(occupied({ kind: 'am', tone_hz: 700 }), 1400);
  assert.equal(occupied({ kind: 'nfm', deviation_hz: 2500, tone_hz: 1000 }), 7000);
  assert.equal(occupied({ kind: 'fm', deviation_hz: 40000, tone_hz: 880, pilot: true }), 186000);
  assert.equal(occupied({ kind: 'fm', deviation_hz: 40000, tone_hz: 880, pilot: true, rds: {} }), 194000);
  assert.equal(occupied({ kind: 'qpsk', symbol_rate: 4800, rolloff: 0.35 }), 6480);
});

check('a station belongs to a band by its limits or by the view the band opens', () => {
  const band = (id) => data.bands.find((b) => b.id === id);
  const by = (mhz) => data.stations.find((s) => s.mhz === mhz);
  assert.ok(inBand(band('gsm-900'), by(942.4)));
  assert.ok(inBand(band('fm-broadcast'), by(103.9)), 'in its limits, beyond the first view');
  assert.ok(!inBand(band('pmr446'), by(433.92)));
  assert.equal(modulationOf('dqpsk-pi4', data), 'pi4-dqpsk');
  assert.equal(modulationOf('qam-64', data), 'qam');
  assert.equal(modulationOf('none-such', data), undefined);
});

check('the link of every channel tunes a radio that receives it', () => {
  const { rates } = JSON.parse(readFileSync(join(ROOT, 'drivers/sim.json'), 'utf8'));
  let judged = 0;
  for (const b of data.bands) {
    const html = readFileSync(join(DIST, `bands/${b.id}/index.html`), 'utf8');
    for (const c of b.plan) {
      const q = channelQuery(b, c.mhz);
      const [f, sr] = [Number(q.f), q.sr];
      assert.ok(html.includes(`app/?${Object.entries(q).map(([k, v]) => `${k}=${v}`).join('&amp;')}`), `${b.id} ${c.name}`);
      assert.ok(rates.includes(sr * 1e6), `${b.id}: ${sr}`);
      assert.ok(Math.abs(c.mhz - f) <= 0.45 * sr, `${b.id} ${c.name}: outside the span`);
      if (b.width < b.rate / 2) assert.ok(Math.abs(c.mhz - f) * 1e6 >= b.width / 2 - 1, `${b.id} ${c.name}: on the radio's own spike`);
      else assert.ok(Math.abs(c.mhz - f) * 1e6 <= (b.rate - b.width) / 2 + 1, `${b.id} ${c.name}: cut by the edge`);
      assert.equal(q.listen, b.audible ? c.mhz : undefined);
      judged += 1;
    }
  }
  assert.ok(judged > 300, `${judged} channels`);
  assert.equal(centreOf({ mhz: 100, rate: 8e6, width: 12500 }, 102), 100);
  assert.equal(centreOf({ mhz: 100, rate: 8e6, width: 12500 }, 100), 99.5);
  assert.equal(centreOf({ mhz: 2437, rate: 20e6, width: 20e6 }, 2412), 2412, 'a signal as wide as the span');
  assert.equal(inMhz(446006250), '446.00625 MHz');
});

check('a schema as rows: what is needed, what a value may be, a schema inside itself', () => {
  const doc = { components: { schemas: { A: { type: 'object', required: ['n'], properties: { n: { type: 'integer', minimum: 1, maximum: 9, default: 2, description: 'How many' },
    c: { const: 'x' }, e: { enum: ['a', 'b'] }, more: { type: 'array', maxItems: 3, items: { $ref: '#/components/schemas/A' } }, by: { type: 'object', additionalProperties: { type: ['string', 'null'] } },
    one: { oneOf: [{ type: 'string' }] }, all: { allOf: [{ properties: { deep: { type: 'boolean' } } }] }, free: {} } } }, parameters: { p: { name: 'p', in: 'query' } } } };
  const rows = fields(doc, { $ref: '#/components/schemas/A' });
  assert.deepEqual(rows.map((f) => [f.path, f.type, f.needed]), [['n', 'integer', true], ['c', 'one value', false], ['e', 'string', false], ['more', 'array', false],
    ['by', 'object', false], ['by.*', 'string or null', null], ['one', 'one of several', false], ['all', 'object', false], ['all.deep', 'boolean', false], ['free', 'any', false]]);
  assert.deepEqual(rows[0].range, ['from 1', 'to 9', 'default 2']);
  assert.deepEqual(bounds({ enum: ['a', '', null] }), ['one of a, "", null']);
  assert.deepEqual(bounds({ const: 'x' }), ['always "x"']);
  assert.deepEqual(bounds({ maxItems: 3 }), ['at most 3 entries']);
  assert.deepEqual(parameters(doc, { parameters: [{ $ref: '#/components/parameters/p' }, { name: 'q' }] }).map((p) => p.name), ['p', 'q']);
  assert.deepEqual(parameters(doc, {}), []);
});

check('what a panel shows is what its own file says of it', () => {
  assert.equal(opening('// One thing. Another.\n(function'), 'One thing.');
  assert.equal(opening('// A line that goes\n// on here: so.\n// More.\ncode'), 'A line that goes on here: so.');
  assert.equal(opening('// No stop\ncode'), 'No stop');
  const all = [...new Set(data.bands.flatMap((b) => b.panels))];
  for (const [id, p] of Object.entries(panels(ROOT, all))) assert.ok(p.title && p.about.length > 30 && p.about.length < 260, `${id}: ${p.about}`);
});

check('the pictures: inside their frame, the station where the axis says, words beside them', () => {
  assert.deepEqual([across(5, 0, 10, 100), across(-5, 0, 10, 100), across(15, 0, 10, 100)], [50, 0, 100]);
  const db = seen(ROOT, data.stations, station.mhz - 0.5, 2e6);
  const top = db.indexOf(Math.max(...db.filter((_, i) => Math.abs(i - 512) > 4)));
  assert.ok(Math.abs((top + 0.5) / db.length - 0.75) < 0.05, `the station stands at three quarters, seen at ${top}`);
  const svg = spectrumSvg({ db, from: 98, to: 100, shaded: [{ from: 97, to: 99 }], marks: [99], label: 'a spectrum' });
  assert.match(svg, /role="img" aria-label="a spectrum"/);
  assert.match(svg, /<rect x="0" y="0" width="360"/);
  assert.match(svg, /M360 187V198/);
  const ys = [...svg.matchAll(/[ML][\d.]+ ([\d.-]+)/g)].map((m) => Number(m[1]));
  assert.ok(ys.every((y) => y >= 0 && y <= 200));
  assert.doesNotMatch(spectrumSvg({ db, from: 98, to: 100, label: '' }), /<rect|M360 187/);
  assert.equal((placesSvg([[1000, 0], [-1000, 0]], { label: 'two' }).match(/<circle/g) || []).length, 2);
  assert.match(placesSvg(Array(32).fill([0, 0]), { label: 'many' }), /cx="120" cy="120" r="4"/);
  assert.match(keyingSvg({ on: 3, every: 8, label: 'on and off' }), /V8H67.5V52H180/);
});

check('an answer is cut and says how much, compared by what it is made of, and names no computer', () => {
  const { value, cut } = trimmed({ db: [1, 2, 3, 4, 5], few: [1, 2, 3], text: 'x'.repeat(500), by: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, {}])) });
  assert.deepEqual([value.db, value.few, value.text.length, Object.keys(value.by).length], [[1, 2], [1, 2, 3], 401, 2]);
  assert.deepEqual(cut, { db: 5, text: 500, by: 13 });
  assert.deepEqual(trimmed([1, 2, 3, 4, 5]).cut, { '.': 5 });
  assert.deepEqual(trimmed('y'.repeat(401)).cut, { '.': 401 });
  assert.deepEqual(trimmed(Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, {}]))).cut, { '.': 13 });
  assert.deepEqual(differences({ a: 1, b: null, c: [{ d: 1 }], e: 1, s: 's' }, { a: 2, b: 5, c: [{ d: 'x' }], f: 1, s: 1 }),
    ['the answer.e is gone', 'the answer.f is new', 'the answer.c[].d was number and is string', 'the answer.s was string and is number']);
  assert.deepEqual(differences([], [1]), []);
  const one = { operations: { 'get /a': { asked: {}, status: 200, type: 'application/json', answer: { a: 1 } }, 'get /b': { none: 'why' } }, tools: { t: { asked: {}, answer: 1 } } };
  assert.deepEqual(stale(one, one), []);
  assert.deepEqual(stale(one, { operations: { 'get /a': { asked: { x: 1 }, status: 400, type: 'text/plain', answer: {} }, 'get /b': { none: 'other' } }, tools: { u: {} } }),
    ['get /a: answered 200, now 400', 'get /a: was application/json, now text/plain', 'get /a: is asked something else', 'get /a: the answer.a is gone', 'get /b: whether it is shown changed', 't is gone', 'u is new']);
  assert.deepEqual(private_('at Attic-Host here', ['attic-host', 'elsewhere']), ['attic-host']);
});

check('every operation and tool has its answer or says why none is shown, and what is asked of it is what it takes', () => {
  const { operations, tools } = data.answers;
  assert.deepEqual(Object.keys(operations).sort(), data.operations.map((o) => `${o.method} ${o.path}`).sort());
  assert.deepEqual(Object.keys(tools).sort(), data.tools.map((t) => t.name).sort());
  assert.deepEqual(Object.keys(ASK).filter((k) => !operations[k]), []);
  for (const o of data.operations) {
    const key = `${o.method} ${o.path}`;
    const { query = {}, path = {}, none } = ASK[key] || {};
    if (none) continue;
    const all = parameters(data.openapi, o);
    for (const k of [...Object.keys(query), ...Object.keys(path)]) assert.ok(all.some((p) => p.name === k), `${key} takes no ${k}`);
    assert.ok(operations[key].status < 300, `${key}: ${operations[key].status}`);
    assert.ok(o.responses[operations[key].status], `${key}: ${operations[key].status} is no answer the document knows`);
  }
  for (const [name, given] of Object.entries(CALL)) {
    const { properties, required = [] } = data.tools.find((t) => t.name === name).inputSchema;
    for (const k of [...Object.keys(given), ...required]) assert.ok(properties[k] && (k in given), `${name}: ${k}`);
  }
});

process.exitCode = failures ? 1 : 0;

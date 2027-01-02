// What the program really answers: one request to each operation of server/openapi.json and one call of each tool of
// server/mcp.json, sent to the simulated radio of the program built from this tree, never typed (rule
// project.no-thin-page). The pages of the operations and tools print them (scripts/reference.mjs).
//
//   node scripts/answers.mjs           write server/answers.json
//   node scripts/answers.mjs --check   ask again: exit 1 where an answer has another status, another type of content, a
//                                      field that is gone, a new one or one of another type, 0 when all still hold
//   [--program server/native/waveglass]      needs scripts/native.sh
//
// Values change from one moment to the next (a level, a time), so a check compares what an answer is made of. A long
// list is kept as its first entries and `cut` says how many there were. Nothing of this computer is kept: the radio is
// the simulated one with a state of its own, and an answer that names the machine or its folders is refused.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, hostname, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'server/answers.json';
const { alone } = createRequire(import.meta.url)('../test/no-radio.cjs');
const KEY = 'the-admin-key'; // of the server started here alone, and what a page prints in its place

const STATION = 99.1; // the invented stereo station of sim/stations.json
/** What each operation is asked. One without an entry is asked with nothing. `none`: why no answer is shown. */
export const ASK = {
  'post /api/tune': { body: { freq: 98600000, rate: 8000000, listen: 99100000, mode: 'wfm' } },
  'post /api/plan': { body: { mode: 'nfm', width: 12500 } },
  'get /api/survey': { query: { bridge: 'mast', from_mhz: 95, to_mhz: 102, points: 8 } },
  'get /api/emissions': { query: { bridge: 'mast', from_mhz: 95, to_mhz: 102, limit: 2 } },
  'get /api/changes': { query: { bridge: 'mast', minutes: 10, limit: 3 } },
  'get /api/explain': { query: { bridge: 'mast', mhz: STATION } },
  'get /api/module': { query: { mhz: 446.1 } },
  'get /api/readings': { query: { limit: 3, bridge: 'sensors' } },
  'post /api/enter': { body: { key: 'the listening key' }, none: 'Only a private radio has an entrance. Its page gets the session in a cookie, and as the answer the seconds until it ends.' },
  'post /api/leave': { none: 'Only a private radio has an entrance, and there the answer says that this browser has left.' },
  'get /api/connected': { admin: true, none: 'It names who is connected to a private radio, and the radio these answers come from is open.' },
  'post /api/radios': { admin: true, body: { id: 'garden', name: 'Garden', driver: 'sim', enabled: false } },
  'get /api/radios': { admin: true },
  'get /api/radios/found': { admin: true, none: 'It looks for the devices plugged into the computer it runs on, and the simulated radio is none.' },
  'patch /api/radios/{id}': { admin: true, path: { id: 'garden' }, revised: true, body: { name: 'Garden shed' } },
  'put /api/radios': { admin: true, body: { revision: 1, radios: [{ id: 'garden', name: 'Garden', driver: 'sim', enabled: false }] }, none: 'It replaces every radio of a server, so it is not run for a page: what it takes is what `GET /api/radios` gives.' },
  'delete /api/radios/{id}': { admin: true, path: { id: 'garden' }, revised: true },
  'post /api/profiles': { admin: true, file: 'docs/examples/profiles/voice-narrow.rhai' },
  'delete /api/profiles/{id}': { admin: true, path: { id: 'local.profile.analog.fm.voice-narrow' } },
  'get /api/stream': { none: 'It does not end: each event is a frame, as `GET /api/spectrum` answers one.' },
  'get /api/iq': { none: 'It goes on for as long as the radio delivers, and holds samples, not text: signed 16-bit numbers, little-endian, I and Q in turn.' },
  'get /api/recording': { none: 'It is an archive of samples, not text: a SigMF recording.' },
  'get /api/audio': { none: 'It does not end and holds sound, not text: 48 kHz, 16 bits, two channels.' },
  'get /api/audio/again': { query: { run: 1, first: 0, count: 4800 }, none: 'It holds sound, not text: blocks of numbered samples. Take `run` and `first` from the head of a block that `GET /api/audio` sends with `numbered=1`: of another run the radio has nothing.' },
  'get /api/ws': { none: 'It becomes a WebSocket, which `curl` does not show.' },
  'post /mcp': { body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'peaks', arguments: {} } } },
};
/** What each tool is given; one without an entry is given nothing. */
export const CALL = {
  tune: { freq_mhz: 98.6, listen_mhz: STATION, mode: 'wfm' }, spectrum: { points: 16 }, devices: { seconds: 2 }, readings: { limit: 3 }, watch: { seconds: 2 },
  module: { mhz: 446.1 }, receiver_profile: { profile: 'nfm' }, receiver_plan: { profile: 'nfm', parameters: { width: 12500 } }, receiver_apply: { profile: 'wfm' },
  listen: { listen_mhz: STATION, seconds: 2 }, entity: { kind: 'band', id: 'pmr446' }, survey: { from_mhz: 95, to_mhz: 102, points: 8 },
  emissions: { from_mhz: 95, to_mhz: 102, limit: 2 }, changes: { minutes: 10, limit: 3 }, explain: { mhz: STATION },
};
/** The tools asked of the server's other radio, the one with a job in the 433 MHz band; their pages say so. */
export const ON = { devices: 'sensors', readings: 'sensors' };

const MOST = 2; // entries kept of a long list
const LONG = 400; // letters kept of a long text
/** An answer as a page can show it: long lists and texts cut, each with its length in `cut`. */
export function trimmed(value, at = '', cut = {}) {
  if (Array.isArray(value)) {
    if (value.length > MOST * 2) cut[at || '.'] = value.length;
    return { value: (value.length > MOST * 2 ? value.slice(0, MOST) : value).map((v) => trimmed(v, `${at}[]`, cut).value), cut };
  }
  if (value && typeof value === 'object') {
    const all = Object.entries(value);
    // a map of many alike (a record by its id) is a list by another name
    const alike = all.length > 12 && all.every(([, v]) => v && typeof v === 'object' && !Array.isArray(v));
    if (alike) cut[at || '.'] = all.length;
    return { value: Object.fromEntries((alike ? all.slice(0, MOST) : all).map(([k, v]) => [k, trimmed(v, at ? `${at}.${k}` : k, cut).value])), cut };
  }
  if (typeof value === 'string' && value.length > LONG) { cut[at || '.'] = value.length; return { value: `${value.slice(0, LONG)}…`, cut }; }
  return { value, cut };
}

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
/** What `now` is made of that `was` is not: a sentence for each difference. A null fits whatever comes later, and the
 *  names in the `values` of a reading are those of whichever device sent last. */
export function differences(was, now, at = 'the answer') {
  const [a, b] = [typeOf(was), typeOf(now)];
  if (a === 'null' || b === 'null') return [];
  if (a !== b) return [`${at} was ${a} and is ${b}`];
  if (a === 'array') return was.length && now.length ? differences(was[0], now[0], `${at}[]`) : [];
  if (a !== 'object' || at.endsWith('.values')) return [];
  return [...Object.keys(was).filter((k) => !(k in now)).map((k) => `${at}.${k} is gone`),
    ...Object.keys(now).filter((k) => !(k in was)).map((k) => `${at}.${k} is new`),
    ...Object.keys(was).filter((k) => k in now).flatMap((k) => differences(was[k], now[k], `${at}.${k}`))];
}

/** The words that would tell whose computer this was. */
const own = () => [hostname(), hostname().split('.')[0], homedir(), tmpdir()].filter((w) => w.length > 3);
export function private_(text, words = own()) { return words.filter((w) => text.toLowerCase().includes(w.toLowerCase())); }

/** The program with three simulated radios, a state of its own and a port of its own: its address, and how to stop it. */
async function started(program, within) {
  const state = mkdtempSync(join(tmpdir(), 'waveglass-answers-'));
  const sim = (id, name, job) => ({ id, name, driver: 'sim', enabled: true, ...(job && { job }) });
  writeFileSync(join(state, 'radios.json'), JSON.stringify({ schema: 'waveglass-radios/1', revision: 1, radios: [sim('attic', 'Attic'),
    sim('sensors', 'Sensors', { kind: 'decode', tuning: { freq: 434500000, rate: 2000000 }, keep: { age_s: 3600 } }),
    sim('mast', 'Mast', { kind: 'scan', tuning: { rate: 8000000 }, from: 87500000, to: 108000000, look_ms: 300 })] }));
  writeFileSync(join(state, 'admin.sha256'), `${createHash('sha256').update(KEY).digest('hex')}\n`);
  const server = spawn(program, ['serve'], { stdio: ['ignore', 'pipe', 'inherit'],
    env: alone({ WAVEGLASS_ROOT: ROOT, WAVEGLASS_STATE: state, WAVEGLASS_ADDR: '127.0.0.1', WAVEGLASS_PORT: '0', WAVEGLASS_STATION: 'Attic' }) });
  const gone = new Promise((done) => { server.once('exit', done); server.once('error', done); });
  const stop = async () => { server.kill(); await gone; rmSync(state, { recursive: true, force: true }); };
  let late;
  const at = await new Promise((done, failed) => {
    late = setTimeout(() => failed(new Error(`the program gave no address in ${within / 1000} s`)), within);
    server.on('error', failed);
    server.on('exit', (code) => failed(new Error(`the program ended (${code})`)));
    server.stdout.on('data', (d) => { const m = /http:\/\/[\d.]+:\d+/.exec(String(d)); if (m) done(m[0]); });
  }).catch(async (e) => { await stop(); throw e; }).finally(() => clearTimeout(late));
  return { at, stop };
}

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
export const request = (ask) => ({ ...(ask.path && { path: ask.path }), ...(ask.query && { query: ask.query }), ...(ask.body && { body: ask.body }), ...(ask.file && { file: ask.file }), ...(ask.admin && { admin: true }) });

/** Every operation and tool asked once of the program: { operations, tools }. */
export async function ask(program, { root = ROOT, within = 30000, tries = 300 } = {}) {
  const { paths } = JSON.parse(readFileSync(join(root, 'server/openapi.json'), 'utf8'));
  const { tools } = JSON.parse(readFileSync(join(root, 'server/mcp.json'), 'utf8'));
  const { at, stop } = await started(program, within);
  const headers = (admin) => ({ 'Content-Type': 'application/json', ...(admin && { Authorization: `Bearer ${KEY}` }) });
  const json = async (path, options) => (await fetch(at + path, options)).json();
  const mcp = (name, args) => json(`/mcp${ON[name] ? `?bridge=${ON[name]}` : ''}`, { method: 'POST', headers: headers(), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  try {
    const ready = async () => (await fetch(`${at}/api/params`).catch(() => ({}))).ok;
    for (let i = 0; i < 100; i += 1) { if (await ready()) break; await wait(100); }
    await json('/api/tune', { method: 'POST', headers: headers(), body: JSON.stringify(ASK['post /api/tune'].body) });
    const reader = new AbortController(); // somebody listens and watches, as the page does: the station gets its name
    for (const p of ['/api/stream', '/api/audio']) fetch(at + p, { signal: reader.signal }).then(async (r) => { for await (const _ of r.body); }).catch(() => {});
    let heard = false;
    for (let i = 0; i < tries && !heard; i += 1) { // until the radio has read its RDS, another one a device, and the third its range
      const [frame, kept, scan] = [await json('/api/spectrum'), await json('/api/readings?bridge=sensors'), await json('/api/emissions?bridge=mast&from_mhz=95&to_mhz=102')];
      heard = Boolean(frame.stations && frame.stations.some((s) => s.name) && frame.interference && kept.readings && kept.readings.length
        && (scan.emissions || []).length > 3);
      if (!heard) await wait(200);
    }
    if (!heard) throw new Error('the simulated radios gave no name of a station, no device or no scan in time, so the answers would be poorer');
    const operations = {};
    const order = Object.entries(paths).flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m} ${path}`));
    // what is added is changed and then taken away
    const last = ['patch /api/radios/{id}', 'delete /api/radios/{id}', 'delete /api/profiles/{id}'];
    for (const key of [...order.filter((k) => !last.includes(k)), ...last.filter((k) => order.includes(k))]) {
      const [method, path] = key.split(' ');
      const a = ASK[key] || {};
      if (a.none) { operations[key] = { none: a.none }; continue; }
      const revision = a.revised ? (await json('/api/radios', { headers: headers(true) })).revision : null;
      const to = { ...a, ...(revision !== null && (method === 'delete' ? { query: { revision } } : { body: { revision, ...a.body } })),
        ...(a.file && { body: { source: readFileSync(join(root, a.file), 'utf8') } }) };
      const url = path.replace(/\{(\w+)\}/g, (_, n) => encodeURIComponent(a.path[n])) + (to.query ? `?${new URLSearchParams(to.query)}` : '');
      const res = await fetch(at + url, { method: method.toUpperCase(), headers: headers(a.admin), ...(to.body && { body: JSON.stringify(to.body) }) });
      const text = await res.text();
      const type = (res.headers.get('content-type') || '').split(';')[0];
      operations[key] = { asked: request({ ...to, ...(a.file && { body: undefined }) }), url, status: res.status, type, ...shown(type === 'application/json' ? JSON.parse(text) : text) };
    }
    const calls = {};
    for (const t of tools) {
      const given = CALL[t.name] || {};
      const { result, error } = await mcp(t.name, given);
      if (error || result.isError) throw new Error(`${t.name}: ${error ? error.message : result.content[0].text}`);
      const { text } = result.content[0];
      calls[t.name] = { ...(ON[t.name] && { on: ON[t.name] }), asked: given, ...shown(/^[[{]/.test(text) ? JSON.parse(text) : text) };
    }
    reader.abort();
    return { operations: Object.fromEntries(order.map((k) => [k, operations[k]])), tools: calls };
  } finally { await stop(); }
}
function shown(answer) {
  const { value, cut } = trimmed(answer);
  return { answer: value, ...(Object.keys(cut).length && { cut }) };
}

/** What stands in `was` and is not so in `now`: a sentence for each. */
export function stale(was, now) {
  return ['operations', 'tools'].flatMap((kind) => [...new Set([...Object.keys(was[kind]), ...Object.keys(now[kind])])].flatMap((k) => {
    const [a, b] = [was[kind][k], now[kind][k]];
    if (!a || !b) return [`${k} is ${a ? 'gone' : 'new'}`];
    if (a.none || b.none) return a.none === b.none ? [] : [`${k}: whether it is shown changed`];
    return [...(a.status === b.status ? [] : [`${k}: answered ${a.status}, now ${b.status}`]), ...(a.type === b.type ? [] : [`${k}: was ${a.type}, now ${b.type}`]),
      ...(JSON.stringify(a.asked) === JSON.stringify(b.asked) ? [] : [`${k}: is asked something else`]), ...differences(a.answer, b.answer).map((d) => `${k}: ${d}`)];
  }));
}

export async function main(argv, { log = console.log, err = console.error, file = join(ROOT, FILE), asks = ask, words } = {}) {
  const at = argv.indexOf('--program');
  const now = await asks(at >= 0 ? resolve(argv[at + 1]) : join(ROOT, 'server/native/waveglass'));
  const text = `${JSON.stringify({ about: 'What the program answers with the simulated radio, by node scripts/answers.mjs; do not edit.', ...now }, null, 1)}\n`;
  const told = private_(text, words);
  if (told.length) { err(`answers: ${told.length} words of this computer stand in the answers; nothing is written`); return 1; }
  if (argv.includes('--check')) {
    const wrong = stale(JSON.parse(readFileSync(file, 'utf8')), now);
    if (wrong.length) { err(`${wrong.join('\n')}\n${FILE} is not what the program answers now: run node scripts/answers.mjs`); return 1; }
  } else writeFileSync(file, text);
  log(`${FILE}: ${Object.keys(now.operations).length} operations and ${Object.keys(now.tools).length} tools, as the program answers them`);
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(await main(process.argv.slice(2)));

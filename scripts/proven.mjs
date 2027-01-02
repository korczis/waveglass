// Every module of the page and of native/ is tested whole, measured and proven, or it does not land
// (rule project.proven-and-measured). proofs/registry.json names, for each module, its test, its
// benchmark and its Lean proof ({ "none": "<why>" } where there is nothing to prove);
// scripts/proven-baseline.json lists the modules older than the rule, and only shrinks.
//
//   node scripts/proven.mjs          exit 0 all hold, 1 refused
//     each registered test runs once, with every line, branch and function of its modules covered;
//     each benchmark holds its bounds; Lean accepts each proof, with no sorry and no axiom of its
//     own; and the page's code answers what the proven definitions answer (proofs/Cases.lean)
//     the tests run side by side, on the cores that others leave free and a quarter of them at least
//     (PROVEN_JOBS=<n> says how many); the benchmarks run alone after them, or they would measure each other
//   --list   the registry and the baseline alone, for a hook
//
// The hook before a commit asks only for what the commit touches (scripts/touched.mjs) and for Lean only when a
// proof changed. It says how many it left; PROVEN_NAMES=1 names them. No argument asks for that short form, and
// before a push and in CI everything runs.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { imports, short, touched } from './touched.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Where the tests of Rust read their cases, and which those are. */
const RUST_CASES = { 'native/tests/data/proven.jsonl': ['rds', 'turn', 'width', 'reads'], 'native/core/tests/proven.jsonl': ['centre', 'use', 'join', 'ring', 'server-even', 'follows', 'passed', 'since'],
  'native/radio/tests/data/proven.jsonl': ['fan', 'step', 'crystal'], 'native/server/tests/data/proven.jsonl': ['module'],
  'native/server/tests/data/proven-gates.jsonl': ['described', 'switched'],
  'native/server/tests/data/proven-jobs.jsonl': ['job', 'returns', 'moves', 'power', 'begins', 'strongest', 'row', 'keep', 'held', 'steps', 'leaves', 'setting'] };
// what the page and the server both decide: held to in both
const BOTH = ['module', 'crystal', 'follows', 'passed'];
const MODULE = /^(src\/.+\.js|native\/.+\.rs)$/;
const HELPER = /(^|\/)(tests?\/|bench(_\w+)?\.rs$|build\.rs$)/;

/** What the lists get wrong. `files`: those of the repository; `read(file)`: its text; `was`: the
 *  baseline on the trunk, or null where there is none yet. */
export function judge({ files, registry, baseline, was, read }) {
  const wrong = [];
  const modules = files.filter((f) => MODULE.test(f) && !HELPER.test(f));
  for (const f of modules) {
    if (!registry[f] && !baseline.includes(f)) wrong.push(`${f}: no test, benchmark and proof in proofs/registry.json`);
    if (registry[f] && baseline.includes(f)) wrong.push(`${f}: registered, so it leaves scripts/proven-baseline.json`);
  }
  for (const f of baseline) {
    if (!modules.includes(f)) wrong.push(`${f}: gone, so it leaves scripts/proven-baseline.json`);
    if (was && !was.includes(f)) wrong.push(`${f}: added to scripts/proven-baseline.json, which only shrinks`);
  }
  for (const [f, { test, bench, proof }] of Object.entries(registry)) {
    if (!modules.includes(f)) wrong.push(`${f}: registered, and no module of the repository`);
    for (const [what, file] of Object.entries({ test, bench })) if (!files.includes(file)) wrong.push(`${f}: its ${what} ${file} is not there`);
    if (files.includes(bench) && !read(bench).includes(f)) wrong.push(`${f}: ${bench} has no figure of it`);
    if (proof && proof.none) continue;
    if (!files.includes(proof)) { wrong.push(`${f}: its proof ${proof} is not there`); continue; }
    const lean = read(proof).replace(/\/-[\s\S]*?-\//g, '').replace(/--.*/g, '');
    if (!/\btheorem\b/.test(lean)) wrong.push(`${f}: ${proof} proves nothing`);
    const hole = lean.match(/\b(sorry|admit|axiom|native_decide|unsafe)\b/);
    if (hole) wrong.push(`${f}: ${proof} says ${hole[0]}`);
  }
  return wrong;
}

/** The modules a registry names twice: two branches joined may leave both entries, and JSON keeps only the last. */
export function twice(text) {
  const all = [...text.matchAll(/"((?:src|native)\/[^"]+)"\s*:/g)].map((m) => m[1]);
  return [...new Set(all.filter((f, i) => all.indexOf(f) !== i))];
}

/** The first case the page's code answers otherwise than the proven definitions, or ''. */
export async function differs(lines, {
  remoteKeys, pan, cushion, rows, gain, setup, wire, air, link, view, patience, keepUp, order, steady, list, plan, modules, selector, carrier, bandGain, stations, auto, again, delays, whole,
  gear, params, room, evenRow, jobs, labs, crystal,
}) {
  const wall = rows();
  const hand = cushion(48000, { least: 0.6, most: 1.5, room: 0.5 }); // the depth its lines are of
  const hands = {}; // one of each delay a listener may choose
  for (const line of lines) {
    const [kind, ...c] = JSON.parse(line);
    let said; let proven;
    if (kind === 'pan') {
      const [centre, rate, listen, lo, hi, step, guard, dir, ...answer] = c;
      const a = pan.along({ centre, rate, listen, lo, hi, step, guard, dir });
      said = [a.freq, a.listen]; proven = answer;
    } else if (kind === 'raster') {
      const [from, step, hz, ...answer] = c;
      said = [stations.next(hz, step, from, 1), stations.next(hz, step, from, -1), stations.snap(hz, step, from)]; proven = answer;
    } else if (kind === 'remoteKey') {
      const [previous, latest, ticket, candidate, verified, forget, answer] = c;
      said = remoteKeys.after(previous, { latest, ticket, candidate, verified, forget });
      proven = answer;
    } else if (kind === 'echo') {
      said = pan.accepted(c[0], c[1], c[2], c[3]);
      proven = c[4];
    } else if (kind === 'crystal') {
      said = crystal.hardware(c[0], c[1]); proven = c[2];
    } else if (kind === 'rows') {
      said = wall.of(c[0] / 1000); proven = c[1];
    } else if (kind === 'gain') {
      const [min, step, max, at] = c;
      said = gain.levels([{ id: 'g', min, max, step }]).map((l) => l.g);
      proven = at.filter((g, i) => g !== at[i - 1]); // a level that changes nothing is not tried twice
    } else if (kind === 'pause') {
      const [n, u, ms] = c;
      said = patience.pause(n, u); proven = ms;
    } else if (kind === 'rest') {
      const owed = keepUp.owes(c[0], c[1], c[2]);
      said = [owed, keepUp.rest(owed)]; proven = c.slice(3);
    } else if (kind === 'waits') {
      said = c[0].map((n) => ({ n, between: n % 2 === 1 })).reduce(keepUp.held, []).map((x) => x.n); proven = c[1];
    } else if (kind === 'climb') {
      const [seen, k, why] = c;
      const at = (g) => { const [floor, top] = seen[g.g] || [0, 0]; return { floor, top }; };
      const taken = await gain.search([{ id: 'g', min: 0, max: seen.length - 1, step: 1 }], { set: async () => true, settle: async () => {}, read: async (g) => at(g) });
      said = [taken.gains.g, taken.why]; proven = [k, why];
    } else if (kind === 'id') {
      const [taken, i] = c;
      const id = (n) => (n ? `attic-${n + 1}` : 'attic');
      said = setup.idOf('Attic', taken.map(id)); proven = id(i);
    } else if (kind === 'selector') {
      said = selector.destination(c[0], c[1], c[2]); proven = c[3];
    } else if (kind === 'varint') {
      const [n, bytes] = c;
      const back = wire.readVarint(wire.varint(n), 0);
      said = [...wire.varint(n), back.n, back.next]; proven = [...bytes, n, bytes.length];
    } else if (kind === 'snap') {
      const [min, max, step, v, held] = c;
      said = params.snap({ min, max, step }, v); proven = held;
    } else if (kind === 'needs') {
      const [needs, works] = c;
      const list = needs.map((n, i) => ({ key: `k${i}`, ...(n && { needs: { key: `k${n[0]}`, is: [n[1]] } }) }));
      const on = params.allowed(list, () => true);
      said = list.map((d) => on.has(d.key)); proven = works;
    } else if (kind === 'gear') {
      // what is found is told one device at a time there, a whole list at a time here
      const found = new Set();
      let s = gear.START;
      for (const [type, id] of c[0]) {
        if (type === 'seen') found.add(id); else if (type === 'unseen') found.delete(id);
        s = gear.next(s, /seen$/.test(type) ? { type: 'seen', way: 'w', devices: [...found].map((n) => ({ id: n, name: 'n', can: n < 2 ? [gear.SPECTRUM] : [] })) } : { type, id });
      }
      const at = (d) => (d ? d.phase + (d.phase === 'opening' ? d.left : '') : '-');
      said = [...[0, 1, 2].map((n) => at(gear.find(s, n))), s.current ?? '-'].join(' '); proven = c[1];
    } else if (kind === 'share') {
      const desk = room.desk();
      const pressed = [];
      const does = { wish: (guest, d, key, until, over) => desk.add({ guest, d, key, until, over }), picture: (d, p) => desk.show(d, p), shown: (id) => desk.stand(id), looked: (id) => desk.look(id),
        confirm(id, at) { const w = desk.take(id, at); if (w) pressed.push([w.guest, w.d, w.key, w.id]); }, drop: (id) => desk.out((w) => w.id === id), revoke: () => desk.out(() => true) };
      for (const d of [0, 1]) desk.show(d, 0);
      for (const [type, ...what] of c[0]) does[type](...what);
      said = pressed; proven = c[1];
    } else if (kind === 'presses') {
      const desk = room.desk('press');
      const out = [];
      const does = { sent: (guest, d, key, at, miss, turn, era, until, over, now) => desk.sent({ guest, d, key, at: at * 1000, miss, turn, era, until, over }, now * 1000), still: (at, era, now) => out.push([desk.not({ at: at * 1000, era }, now * 1000) ? 0 : 1]), failed: (g) => desk.cut((w) => w.guest === g, g), choose: (m) => desk.choose(m),
        next(now) { const x = desk.next(now * 1000); if (x && !x.how) out.push([x.w.guest, x.w.d, x.w.key]); }, picture: (d, p) => desk.show(d, p), shown: (id) => desk.stand(id), looked: (id) => desk.look(id),
        confirm(id, at) { const w = desk.take(id, at); if (w) out.push([w.guest, w.d, w.key, w.id]); } };
      for (const d of [0, 1]) desk.show(d, 0);
      for (const [type, ...what] of c[0]) does[type](...what);
      said = out; proven = c[1];
    } else if (kind === 'stay') {
      said = steady.stay(c[0]); proven = c[1];
    } else if (kind === 'even') {
      const [d, tol, raster, xs, among, row] = c;
      said = evenRow.isRow(d, tol, [raster], xs, among); proven = row;
    } else if (kind === 'still') {
      const [d, was, now, counts] = c;
      said = order.hold(d, was, now); proven = counts;
    } else if (kind === 'alias') {
      const [f, rate, at] = c;
      said = labs.alias(f, rate); proven = at;
    } else if (kind === 'band') {
      const [lo, hi, a, b, centre, ...answer] = c;
      const band = { mhz: centre / 1e6, plan: [], parts: [{ from: a / 1e6, to: b / 1e6 }] };
      const opened = list.opens(band, [lo, hi]);
      said = [list.reach(band, [lo, hi]), opened && opened.freq]; proven = answer;
    } else if (kind === 'module') {
      // a band that holds 100 MHz by a channel, by a part or between its parts
      const made = (planned, grade, silent) => ({ mhz: 100, width: 1e4, step: 1e4, audible: !silent, ...(planned ? { use: 'x' } : {}), plan: grade === 0 ? [{ name: '1', mhz: 100 }] : [],
        parts: grade === 1 ? [{ from: 99, to: 101, name: 'P' }] : [{ from: 98, to: 99, name: 'P' }, { from: 101, to: 102, name: 'Q' }] });
      const two = [made(...c.slice(0, 3)), made(...c.slice(3, 6))];
      said = [two.indexOf(modules.resolve(two, { freq: 1e8, listen: 0, rate: 8e6 }).band)]; proven = [c[6]];
    } else if (kind === 'stage') {
      const [min, max, step, db, set, back, moved] = c;
      const stages = [{ id: 'g', min, max, step }];
      const { kept } = bandGain.change({ band: { gain: { g: db } }, stages, now: { g: min + step }, kept: null });
      const left = (now) => ({ g: now, ...bandGain.change({ band: {}, stages, now: { g: now }, kept }).gains }).g;
      said = [kept.set.g, left(set), left(set + step)]; proven = [set, back, moved];
    } else if (kind === 'opened') {
      const [hz, need, rate, centre, answer] = c;
      const [mhz, within] = [hz / 1e6, need / 1e6];
      const opened = carrier.place({ freq: centre }, { mhz, plan: [], parts: [] }, [{ mhz, within }], { rate, rates: [rate], freq: [0, 6e9] });
      said = [opened.freq, carrier.reads({ mhz, within }, rate, opened.freq)]; proven = [answer, true];
    } else if (kind === 'receiver') {
      const [hand, now, mode, audible, ...answer] = c;
      const kinds = { has: (r) => r < 3, get: (r) => ({ id: r }), name: (r) => r, hears: (r) => r < 2 };
      const at = { hand, now, band: { mode, audible } };
      said = [auto.next(at, kinds) ?? now, auto.silent(at, kinds), auto.theirs({ ...at, radio: { viewers: Number(at.hand) } }, kinds)]; proven = answer;
    } else if (kind === 'delay') {
      const [id, room, event, ...answer] = c;
      const its = hands[[id, room]] ||= cushion(48000, { ...delays[id], room: room / 48000 });
      if (event) event === 'd' ? its.dry() : its.played(48000 * 60);
      const t = its.target();
      said = [t, its.excess(t + room), its.excess(t + room + 1)]; proven = answer;
    } else if (kind === 'again') {
      const [waits, plays, own, moved, was, now, hears, ...answer] = c;
      const a = again.next({ waits, plays, own, moved, was, now, hears });
      said = [a.waits, a.act, a.told]; proven = answer;
    } else if (kind === 'follows') {
      const head = (i) => ({ run: c[i], count: c[i + 1], first: c[i + 2], at: c[i + 3] });
      const s = whole.step(head(0), head(4), 48000);
      said = [s.gap, s.about, s.had]; proven = c.slice(8);
    } else if (kind === 'passed') {
      const numbers = whole.numbers(c[0]);
      for (const n of c[2]) numbers.pass(n, c[1]);
      said = numbers.head(0).first; proven = c[3];
    } else if (kind === 'audited') {
      const [blocks, run, first, ...answer] = c;
      const a = { known: true, parts: 0, gaps: 0, torn: false, run: 0, next: undefined, end: run === null ? null : { run, first } };
      for (const [of, from, count] of blocks) {
        if (a.parts) a.torn ||= of !== a.run || from !== a.next; else a.parts = 1;
        a.run = of; a.next = from + count;
      }
      said = [whole.audit(a)]; proven = answer;
    } else if (kind === 'block') {
      const [ends, x, i] = c;
      const blocks = ends.map(([from, to]) => ({ from, to }));
      const found = plan.ask({ blocks, places: [], channels: [] }, x);
      said = [found && blocks.indexOf(found.block)]; proven = [i];
    } else if (kind === 'drawn') {
      const [powers, isSwitch, answer] = c;
      const { params: [d] } = params.of({ params: [{ key: 'feed', name: 'Feed', kind: isSwitch ? 'switch' : 'text', ...(powers !== null && { powers }) }] });
      said = [d ? d.powers : null]; proven = [answer];
    } else if (kind === 'offered') {
      said = [jobs.offered(c[0].map((powers) => ({ powers_antenna: powers }))).map((s) => s.powers_antenna)]; proven = [c[1]];
    } else if (kind === 'setting') {
      const [named, job, saved, own, answer] = c;
      const width = (v) => (v === null ? {} : { parameters: { width: v } });
      said = [jobs.values([{ key: 'w', at: 'tuning.parameters.width', default: own }], { job: { tuning: { ...(named && { profile: 'nfm' }), ...width(job) } }, start: { profile: 'nfm', ...width(saved) } }).w]; proven = [answer];
    } else if (kind === 'form') {
      const [scale, held, places] = c;
      const text = params.written({ scale }, held);
      said = [Math.round(Number(text) * 1e9), params.typed({ scale }, text)]; proven = [places, held];
    } else if (kind === 'hold') {
      said = air.hold(c[0]); proven = c[1];
    } else if (kind === 'retry') {
      said = view.retry(...c.slice(0, 4)); proven = c[4];
    } else if (kind === 'route') {
      said = link.route(...c.slice(0, 3)); proven = c[3];
    } else {
      const [event, ...answer] = c;
      if (event === 'd') hand.dry(); else hand.played(48000 * 60);
      const t = hand.target();
      said = [t, hand.excess(t + 24000), hand.excess(t + 24001)]; proven = answer;
    }
    if (String(said) !== String(proven)) return `${line}: the page says ${said}`;
  }
  return '';
}

/** Whether Node's coverage report has a row for the module: one no test loads is left out, and the rest reads 100 %. */
export const reported = (report, file) => report.split('start of coverage report').slice(1).join('')
  .split('\n').some((l) => l.split('|')[0].replace(/^\S+\s+/, '').trim() === file.split('/').pop());

/** The modules of the page each test covers: a test runs once, whatever the number of its modules. */
export function byTest(registry) {
  const tests = {};
  for (const [f, { test }] of Object.entries(registry)) if (f.endsWith('.js')) (tests[test] ||= []).push(f);
  return tests;
}
/** Those of `modules` with no row in Node's coverage report: the test never loaded them, and Node calls that covered. */
export const unseen = (modules, report) => modules.filter((f) => !reported(report, f));

/** How many tests run at once: what is asked for, else the cores nobody uses and a quarter at least; never more than there are. */
export const jobs = (asked, cores = availableParallelism(), load = loadavg()[0]) => Math.max(1, Math.min(cores, Number(asked) || Math.max(Math.floor(cores - load), Math.ceil(cores / 4))));

/** What Node says of each test with its modules, in the order given, `atOnce` of them side by side: [{ status, out, error }]. */
export async function covered(tests, atOnce, cwd = ROOT) {
  const said = [];
  let next = 0;
  const one = (i) => new Promise((done) => {
    const [test, modules] = tests[i];
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', '--experimental-test-coverage', ...modules.map((f) => `--test-coverage-include=${f}`),
      '--test-coverage-lines=100', '--test-coverage-branches=100', '--test-coverage-functions=100', test], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let [out, error] = ['', ''];
    child.stdout.setEncoding('utf8').on('data', (s) => { out += s; });
    child.stderr.setEncoding('utf8').on('data', (s) => { error += s; });
    child.on('close', (status) => { said[i] = { status, out, error }; done(); });
  });
  const worker = async () => { while (next < tests.length) await one(next++); };
  await Promise.all(Array.from({ length: Math.min(atOnce, tests.length) }, worker));
  return said;
}

/**
 * What the tests and benchmarks read and this checkout has not built, in words: a new worktree has no
 * src/wasm, and each of them would tell it as a fault of its own. native: scripts/native.sh, which names all it builds.
 */
export function unbuilt(asked, files, read, native, there) {
  const readers = asked.filter((f) => imports(f, files, read).all.some((i) => read(i).includes('src/wasm/')));
  const lacks = [...new Set(native.match(/src\/wasm\/[\w-]+\.wasm/g))].filter((f) => !there(f));
  if (!readers.length || !lacks.length) return '';
  return `${lacks.join(', ')}: not built in this checkout, and ${readers.length} of the tests and benchmarks asked for read what is built. Build it with: scripts/native.sh --no-tests`;
}

/** What a program says, and what is wrong with it, if anything. Output past what is kept is cut, and the program may end well. */
export function output(cmd, args, how) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 2 ** 28, ...how }); // the cases alone are over the megabyte Node keeps
  const wrong = r.error ? r.error.message : (r.stdout + r.stderr).trim().split('\n').slice(-30).join('\n') || `ended with ${r.status}`;
  return { said: r.stdout || '', wrong: r.error || r.status !== 0 ? wrong : null };
}
/** What a short run left to the push and CI, in words; its names too when they are asked for. */
export function left({ modules, benches, lean }, pages, named) {
  const [m, b] = [pages.map(([f]) => f).filter((f) => !modules.includes(f)), [...new Set(pages.map(([, r]) => r.bench))].filter((f) => !benches.includes(f))];
  return [`left to the push and CI: ${m.length} module(s), ${b.length} benchmark(s)${lean ? '' : ', Lean and the cases it proves'}${named ? '' : ' (PROVEN_NAMES=1 names them)'}`,
    ...(named ? [...m, ...b].map((f) => `  left: ${f}`) : [])];
}

async function main() {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const json = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
  const files = git('ls-files', '-co', '--exclude-standard').split('\n').filter((f) => f && existsSync(join(ROOT, f)));
  const registry = json('proofs/registry.json');
  let was = null;
  try { was = JSON.parse(git('show', 'origin/main:scripts/proven-baseline.json')); } catch { /* the trunk has none yet */ }
  const wrong = judge({ files, registry, baseline: json('scripts/proven-baseline.json'), was, read: (f) => readFileSync(join(ROOT, f), 'utf8') });
  wrong.push(...twice(readFileSync(join(ROOT, 'proofs/registry.json'), 'utf8')).map((f) => `${f}: twice in proofs/registry.json, and only the last entry counts`));
  let part = process.argv.includes('--list');
  if (!part && !wrong.length) {
    const run = (what, cmd, args, cwd = ROOT, env = process.env) => {
      const its = output(cmd, args, { cwd, env });
      if (its.wrong !== null) wrong.push(`${what}:\n${its.wrong}`);
      return its.said;
    };
    const all = Object.entries(registry).filter(([f]) => f.endsWith('.js'));
    let pages = all;
    let benches = [...new Set(all.map(([, r]) => r.bench))];
    let lean = true;
    if (short(process.env)) {
      const from = process.env.SURFACE_FROM;
      const before = (what) => { try { return what(); } catch { return null; } };
      const chosen = touched({ registry, files, read: (f) => readFileSync(join(ROOT, f), 'utf8'), old: json('scripts/proven-baseline.json'),
        changed: before(() => git('diff', '-z', '--name-only', '--no-renames', from, 'HEAD').split('\0').filter(Boolean)), was: before(() => JSON.parse(git('show', `${from}:proofs/registry.json`))) });
      pages = all.filter(([f]) => chosen.modules.includes(f));
      ({ benches, lean } = chosen);
      console.log(`proven: before a commit, ${chosen.why ? `everything: ${chosen.why}` : `${pages.length} module(s) that it touches`}`);
      part = !chosen.why;
      if (part) for (const l of left(chosen, all, process.env.PROVEN_NAMES)) console.log(`proven: ${l}`);
    }
    const text = (f) => readFileSync(join(ROOT, f), 'utf8');
    const lacks = unbuilt([...new Set([...pages.map(([, r]) => r.test), ...benches])], files, text, text('scripts/native.sh'), (f) => existsSync(join(ROOT, f)));
    if (lacks) { wrong.push(lacks); pages = []; benches = []; lean = false; }
    const tests = Object.entries(byTest(Object.fromEntries(pages)));
    for (const [i, { status, out, error }] of (await covered(tests, jobs(process.env.PROVEN_JOBS))).entries()) {
      const [test, modules] = tests[i];
      if (status !== 0) wrong.push(`${test} does not cover all of ${modules.join(', ')}:\n${(out + error).trim().split('\n').slice(-30).join('\n')}`);
      for (const f of unseen(modules, out)) wrong.push(`${f}: ${test} never loads it`);
    }
    // V8 that counts what ran is several times slower: a figure is taken without it. Empty, not
    // left out: Node hands the variable on to a child whose environment lacks it.
    const plain = { ...process.env, NODE_V8_COVERAGE: '' };
    for (const bench of benches) process.stdout.write(run(`${bench} refused: a figure past its bound, or an error of its own`, process.execPath, [bench, '--check'], ROOT, plain));
    if (lean) {
      run('Lean refuses the proofs', 'lake', ['build', '--wfail'], join(ROOT, 'proofs'));
      const said = run('proofs/Cases.lean', 'lake', ['env', 'lean', '--run', 'Cases.lean'], join(ROOT, 'proofs')).split('\n').filter(Boolean);
      // the cases of Rust are read by its own tests: here only that they are the ones just proven
      const kind = (line) => line.slice(2, line.indexOf('"', 2));
      for (const [file, kinds] of Object.entries(RUST_CASES)) {
        const rust = said.filter((l) => kinds.includes(kind(l))).join('\n') + '\n';
        if (process.argv.includes('--write')) writeFileSync(join(ROOT, file), rust);
        if (!existsSync(join(ROOT, file)) || readFileSync(join(ROOT, file), 'utf8') !== rust) wrong.push(`${file} is not what proofs/Cases.lean says: node scripts/proven.mjs --write`);
      }
      const cases = said.filter((l) => BOTH.includes(kind(l)) || !Object.values(RUST_CASES).flat().includes(kind(l)));
      await import('../src/remote-keys.js');
      await import('../src/pan.js');
      await import('../src/cushion.js');
      await import('../src/rows.js');
      await import('../src/radios.js');
      await import('../src/auto-gain.js');
      await import('../src/patience.js');
      await import('../src/keep-up.js');
      await import('../src/flipper/wire.js');
      await import('../src/flipper/air.js');
      await import('../src/flipper/link.js');
      await import('../src/gear/local.js');
      await import('../src/flipper/view.js');
      await import('../src/gear/state.js');
      await import('../src/gear/params.js');
      await import('../src/gear/room.js');
      await import('../src/job-model.js');
      await import('../src/order.js');
      await import('../src/steady.js');
      await import('../src/even-row.js');
      await import('../src/setup-model.js');
      await import('../src/labs/kit.js');
      await import('../src/bands.js');
      await import('../src/band-list.js');
      await import('../src/allocations.js');
      await import('../src/modules.js');
      await import('../src/carrier.js');
      await import('../src/band-gain.js');
      await import('../src/auto-receiver.js');
      await import('../src/listening-again.js');
      await import('../src/whole.js');
      await import('../src/sound-delay.js');
      await import('../src/stations.js');
      await import('../src/crystal.js');
      const off = cases.length ? await differs(cases, { remoteKeys: globalThis.WaveglassRemoteKeys, pan: globalThis.WaveglassPan, cushion: globalThis.WaveglassCushion, rows: globalThis.WaveglassRows, gain: globalThis.WaveglassAutoGain,
        wire: globalThis.WaveglassFlipperWire, air: globalThis.WaveglassFlipperAir, setup: globalThis.WaveglassSetupModel, patience: globalThis.WaveglassPatience, keepUp: globalThis.WaveglassKeepUp,
        link: globalThis.WaveglassFlipperLink, view: globalThis.WaveglassFlipperView,
        selector: globalThis.WaveglassRadios,
        order: globalThis.WaveglassOrder, steady: globalThis.WaveglassSteady, evenRow: globalThis.WaveglassEvenRow, list: globalThis.WaveglassBandList, plan: globalThis.WaveglassAllocations,
        gear: globalThis.WaveglassGear, params: globalThis.WaveglassParams, room: globalThis.WaveglassRoom, jobs: globalThis.WaveglassJobModel, modules: globalThis.WaveglassModules,
        carrier: globalThis.WaveglassCarrier, bandGain: globalThis.WaveglassBandGain, auto: globalThis.WaveglassAutoReceiver, again: globalThis.WaveglassListeningAgain, delays: globalThis.WaveglassDelays, whole: globalThis.WaveglassWhole,
        stations: globalThis.WaveglassStations, labs: globalThis.WaveglassLabKit, crystal: globalThis.WaveglassCrystal }) : 'proofs/Cases.lean gave no case';
      if (off) wrong.push(off);
      else console.log(`proven: ${cases.length} cases of the proven definitions, answered alike by the page's code; ${said.length - cases.length} for the Rust tests`);
    }
  }
  for (const w of wrong) console.error(`proven: ${w}`);
  if (!wrong.length) console.log(part ? `proven: ${Object.keys(registry).length} module(s) registered; this run did not ask everything of them` : `proven: ${Object.keys(registry).length} module(s) tested, measured and proven, the page's covered whole (Rust lines: scripts/coverage.mjs), ${json('scripts/proven-baseline.json').length} older than the rule`);
  if (wrong.length) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

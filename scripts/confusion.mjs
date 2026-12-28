// Whether any protocol is taken for another: the recordings of each family held against every record.
//
//   node scripts/confusion.mjs --from <a checkout of rtl_433_tests> [--part 3/40] [--records file] [--out file]
//   node scripts/confusion.mjs [--captures protocols/captures.json] --sum part-1.json part-2.json ...
//     the parts of one run put together, judged, and counted as scripts/captures.mjs counts them. A part holds what the
//     receiver said of each recording: it stays on this machine.
//
// Prints for each family how many recordings were read right, left open, not read, or read wrong, and exits 1 when
// one was wrong. A recording is wrong as soon as one device is named that nobody published for it, whatever else was
// read. What it truly holds is what the owner of the recording filed beside it, never what a decoder makes of it today.
//
// The recordings carry no licence and are not in this repository: without them it says so and holds nothing back
// (exit 0), so a green gate alone is no proof. Counts only are printed and kept.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { agrees, counted, heard, kept, measure as captured, reads, recordings, shares } from './captures.mjs';

const VERDICTS = ['right', 'open', 'unread', 'wrong'];

/** What a report makes of a recording: `verdict`, and the protocols named that nobody published for it. */
export function judge(report, published, models, neighbours = []) {
  const says = (w) => [...reads(models, w.model), models.same_frame[w.model]];
  const known = [...published.flatMap(says).filter(Boolean), ...neighbours];
  const named = report.devices.filter((d) => !known.includes(d.protocol)).map((d) => d.protocol);
  const mine = report.devices.filter((d) => published.some((w) => says(w).includes(d.protocol)));
  // a reading that says something else than its own recording is as wrong as another device's name; where only the
  // chip is the same, its maker numbers the channels his own way
  const beside = (d) => published.filter((w) => reads(models, w.model).includes(d.protocol) && shares(d.values, w));
  const off = mine.filter((d) => !neighbours.includes(d.protocol) && beside(d).length && !beside(d).some((w) => agrees(d.values, w))).map((d) => d.protocol);
  const wrong = [...new Set([...named, ...off])];
  return { verdict: wrong.length ? 'wrong' : mine.length ? 'right' : report.ambiguous ? 'open' : 'unread', wrong };
}

/** The table of these recordings, each { f, published, report }: `families` by protocol, `others` the devices no record is for. */
export function measure(heardOnes, { records, models }) {
  const out = { unpublished: 0, families: {}, others: {} };
  for (const { f, published: all, report } of heardOnes) {
    const published = all.filter((w) => w.model);
    if (!published.length) { out.unpublished += 1; continue; } // nobody says what it is, so nothing can be wrong
    const { verdict, wrong } = judge(report, published, models, models.neighbours[f]);
    const { model } = published[0];
    const mine = counted(reads(models, model), published, records);
    count(mine ? out.families : out.others, mine || model, { recordings: 1, [verdict]: 1, taken_for: Object.fromEntries(wrong.map((id) => [id, 1])) });
  }
  return out;
}

function count(table, name, more) {
  const row = (table[name] ||= { recordings: 0, right: 0, open: 0, unread: 0, wrong: 0, taken_for: {} });
  for (const k of ['recordings', ...VERDICTS]) row[k] += more[k] || 0;
  for (const [id, n] of Object.entries(more.taken_for)) row.taken_for[id] = (row.taken_for[id] || 0) + n;
}

/** The lines to print, and how many recordings were read wrong. */
export function told(all) {
  const line = (name, r) => `${name}: ${VERDICTS.map((v) => `${v} ${r[v]}`).join(', ')} of ${r.recordings}${Object.keys(r.taken_for).length ? ` <- taken for ${Object.entries(r.taken_for).map(([id, n]) => `${id} (${n})`).join(', ')}` : ''}`;
  const named = (table) => Object.entries(table).sort(([a], [b]) => (a < b ? -1 : 1));
  const total = (table) => Object.values(table).reduce((s, r) => { for (const k of ['recordings', ...VERDICTS]) s[k] += r[k]; return s; }, { recordings: 0, right: 0, open: 0, unread: 0, wrong: 0, taken_for: {} });
  const [ours, others] = [total(all.families), total(all.others)];
  return { wrong: ours.wrong + others.wrong, lines: [
    ...named(all.families).map(([id, r]) => line(id, r)),
    ...named(all.others).filter(([, r]) => r.wrong).map(([model, r]) => line(`no record is for ${model}`, r)),
    line('all families', { ...ours, taken_for: {} }), line(`${Object.keys(all.others).length} devices without a record`, { ...others, taken_for: {} }),
    `${all.unpublished} recordings nobody described are not judged`] };
}

/** The command: what it prints and its exit code. */
export async function run(args, root) {
  const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const given = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const set = { records: json(given('--records') || join(root, 'server/protocols.json')).protocols.filter((p) => p.radio.kind === 'ook'), models: json(join(root, 'protocols/sources/models.json')) };
  let ones;
  if (args.includes('--sum')) ones = args.slice(args.indexOf('--sum') + 1).flatMap(json);
  else {
    const from = given('--from') || process.env.RTL_433_TESTS;
    if (!from || !existsSync(join(from, 'tests'))) {
      return { code: 0, lines: ['confusion: SKIPPED, NOTHING WAS CHECKED. The recordings are not on this machine (they have no licence, so they are not in the repository).', 'Name a checkout of rtl_433_tests with --from or RTL_433_TESTS.'] };
    }
    const [part, of] = (given('--part') || '1/1').split('/').map(Number);
    const { exports: wasm } = await WebAssembly.instantiate(await WebAssembly.compile(readFileSync(join(root, 'src/wasm/agdsp.wasm'))), {});
    ones = recordings(from).filter((_, i) => i % of === part - 1).map((f) => ({ f, ...heard(from, f, { ...set, wasm }) }));
    if (given('--out')) writeFileSync(given('--out'), JSON.stringify(ones));
  }
  // by name, as captures.mjs measures them, so that parts put together give what one run gives
  ones.sort((a, b) => (a.f < b.f ? -1 : 1));
  if (given('--captures')) writeFileSync(given('--captures'), kept(captured(ones, set), json(join(root, 'protocols/sources/upstreams.json')).upstreams.rtl_433_tests.commit));
  const all = measure(ones, set);
  const { wrong, lines } = told(all);
  return { code: wrong ? 1 : 0, lines };
}

/* the command, not the functions above */
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const { code, lines } = await run(process.argv.slice(2), resolve(fileURLToPath(import.meta.url), '../..'));
  console.log(lines.join('\n'));
  process.exit(code);
}

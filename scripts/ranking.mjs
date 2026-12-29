// How often the record a burst really came from is among the first that native/rhai/protocol/rank.rs names,
// written down. The file is protocols/ranking.json.
//
//   node scripts/ranking.mjs --from <a checkout of rtl_433_tests> [--out file]
//
// The recordings carry no licence, so only counts are kept (as scripts/captures.mjs does). The longest burst of each
// is found by a plain envelope, not by the page's receiver, and ranked among every record. The formula was chosen on
// one half of the recordings, `tuned`; `held_out` is the other half, told apart by a digest of the file's name.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reads } from './captures.mjs';
import '../src/bands.js';

const US = 4; // one sample at 250 kS/s
const QUIET = 12000; // µs without the carrier end a burst
const MOST = 4095;

/** The bursts of a cu8 recording: pulses and gaps in turn, in microseconds, a pulse first and last. */
export function bursts(bytes) {
  const n = bytes.length >> 1;
  const level = new Float32Array(n);
  let sum = 0;
  const at = (i) => Math.hypot(bytes[2 * i] - 127.5, bytes[2 * i + 1] - 127.5);
  for (let i = 0; i < n; i += 1) { sum += at(i) - (i >= 5 ? at(i - 5) : 0); level[i] = sum / 5; }
  const sorted = Float32Array.from(level).sort();
  const [low, high] = [sorted[n >> 3], sorted[Math.floor(n * 0.995)]];
  if (!(high > low * 2)) return [];
  const [up, down] = [low + (high - low) * 0.5, low + (high - low) * 0.35];
  const out = [];
  let [on, from, one] = [false, 0, []];
  const end = () => { if (one.length % 2 === 0) one.pop(); if (one.length >= 16) out.push(one); one = []; };
  for (let i = 0; i <= n; i += 1) {
    if (i < n && (on ? level[i] >= down : level[i] <= up)) continue;
    const us = (i - from) * US;
    if (on) one.push(us);
    else if (one.length && us < QUIET) one.push(us);
    else if (one.length) end();
    [on, from] = [!on, i];
  }
  if (one.length) end();
  return out;
}

const alike = (a, b) => JSON.stringify([a.line, a.frame.bits, a.frame.lead]) === JSON.stringify([b.line, b.frame.bits, b.frame.lead]);
/** How many records stand before the right one or beside it, less those of the same timing and length. */
export function before(ranked, mine, records) {
  const fit = (ranked.find((r) => r.protocol === mine.id) || { fit: 0 }).fit;
  return ranked.filter((r) => r.protocol !== mine.id && r.fit >= fit && !alike(records.find((x) => x.id === r.protocol), mine)).length;
}

export function measure(from, { records, models, host }) {
  const half = () => ({ recordings: 0, first: 0, within_3: 0, within_5: 0, not_first: {} });
  const out = { without_a_burst: 0, tuned: half(), held_out: half() };
  const files = readdirSync(join(from, 'tests'), { recursive: true }).filter((f) => f.endsWith('.cu8') && !/_(\d{4,}|\d+\.\d+)k|_(315|34\d|868|9\d\d)(\.\d+)?M/.test(f)).sort();
  for (const f of files) {
    const beside = join(from, 'tests', f.replace(/cu8$/, 'json'));
    const line = existsSync(beside) && readFileSync(beside, 'utf8').split('\n').find((l) => l.startsWith('{'));
    const mine = line && records.find((r) => reads(models, JSON.parse(line).model).includes(r.id));
    if (!mine) continue;
    const [runs] = bursts(readFileSync(join(from, 'tests', f))).sort((a, b) => b.length - a.length);
    if (!runs) { out.without_a_burst += 1; continue; }
    const part = createHash('sha256').update(f).digest()[0] & 1 ? out.held_out : out.tuned;
    const n = before(host.call({ op: 'rank', records, burst: { runs: runs.slice(0, MOST) }, most: records.length }).ok, mine, records);
    part.recordings += 1;
    part.first += Number(n === 0);
    part.within_3 += Number(n < 3);
    part.within_5 += Number(n < 5);
    if (n) part.not_first[mine.id] = (part.not_first[mine.id] || 0) + 1;
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const root = resolve(fileURLToPath(import.meta.url), '../..');
  const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
  const said = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : '');
  if (!existsSync(join(said('--from') || '-', 'tests'))) { console.error('ranking: --from <a checkout of rtl_433_tests>'); process.exit(2); }
  const host = await globalThis.WaveglassBands.interpreter(readFileSync(join(root, 'src/wasm/rhai.wasm')));
  const got = measure(resolve(said('--from')), { records: json('server/protocols.json').protocols.filter((p) => p.radio.kind === 'ook'), models: json('protocols/sources/models.json'), host });
  const { commit } = json('protocols/sources/upstreams.json').upstreams.rtl_433_tests;
  const about = 'Counts only: the recordings have no licence and are not here. A record of the same timing and length as the right one is not counted as before it. The bursts are found by a plain envelope, not by the receiver.';
  writeFileSync(said('--out') || join(root, 'protocols/ranking.json'), `${JSON.stringify({ schema: 'waveglass-ranking/1', about, recordings_of: `rtl_433_tests at ${commit}`, ...got }, null, 1)}\n`);
  for (const k of ['tuned', 'held_out']) console.log(`${k}: first ${got[k].first}, within three ${got[k].within_3}, within five ${got[k].within_5} of ${got[k].recordings}`);
}

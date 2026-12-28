// How the protocols read recordings of real devices: protocols/captures.json.
//
//   node scripts/captures.mjs --from <a checkout of rtl_433_tests>
//
// The recordings carry no licence, so they stay on the machine that has them and only the counts are
// kept here. Each goes through the page's own receiver (agdsp.wasm), from its samples to the table of
// devices, and what is read is held against the reading published beside it.
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/devices.js';

const RATE = 250000;
/** The self-learning sockets: a unit counted from 0, or a channel and a unit of two bits each, both turned over. */
const FAMILY = /^(KlikAanKlikUit|Proove|Nexa)-/;
const socket = (w) => ('channel' in w ? 4 * (3 - w.channel) + 3 - w.unit : w.unit) + 1;
/** The bits of a button of X10: what dims, and of the units the first, the only one recorded. */
const x10 = (w) => ({ DIM: 19, BRIGHT: 17, ON: w.id === 1 ? 0 : undefined, OFF: w.id === 1 ? 4 : undefined })[w.state];
/** Our fields, and how the recordings' readings name them. */
const SAID = {
  temperature: (w) => ('temperature_C' in w ? w.temperature_C : 'temperature_F' in w ? (w.temperature_F - 32) / 1.8 : undefined),
  humidity: (w) => w.humidity, moisture: (w) => w.moisture, rain: (w) => w.rain_mm, wind: (w) => ('wind_avg_m_s' in w ? w.wind_avg_m_s * 3.6 : w.wind_avg_km_h), gust: (w) => ('wind_max_m_s' in w ? w.wind_max_m_s * 3.6 : w.wind_max_km_h), wind_from: (w) => w.wind_dir_deg,
  id: (w) => (typeof w.id === 'string' ? parseInt(w.id, 16) : w.id), channel: (w) => (FAMILY.test(w.model) ? socket(w) : w.channel), button: (w) => (w.model === 'X10-RF' ? x10(w) : w.button), battery_ok: (w) => w.battery_ok, alarm: (w) => w.alarm, tamper: (w) => w.tamper,
  on: (w) => ({ ON: true, OFF: false })[String(FAMILY.test(w.model) ? w.state || w.command : '').toUpperCase()],
  group: (w) => (FAMILY.test(w.model) ? (w.group_call ? w.group_call === 'Yes' : w.group) : undefined),
  message: (w) => (w.model === 'X10-Security' ? parseInt(w.code, 16) : undefined),
};

/** The samples of a recording, after a tenth of a second of noise as quiet as its own quietest part. */
export function samples(bytes, random) {
  const iq = Float32Array.from(bytes, (b) => (b - 127.5) / 127.5);
  const blocks = [];
  for (let i = 0; i + 512 <= iq.length; i += 512) blocks.push(Math.sqrt(iq.subarray(i, i + 512).reduce((n, x) => n + x * x, 0) / 512));
  const quiet = Math.max(0.003, blocks.sort((a, b) => a - b)[Math.floor(blocks.length / 10)] || 0);
  const noise = () => Float32Array.from({ length: RATE / 5 }, () => quiet * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
  const [before, after] = [noise(), noise()];
  const all = new Float32Array(before.length + iq.length + after.length);
  all.set(before);
  all.set(iq, before.length);
  all.set(after, before.length + iq.length);
  return all;
}

/** Whether a reading says what was published: every field both name, a measured one to half of the last
 *  digit shown. A reading that shares no field with it is not held against it, and says nothing. */
export function agrees(values, published) {
  const both = Object.entries(SAID).map(([k, f]) => [values[k], f(published)]).filter(([a, b]) => a !== undefined && b !== undefined);
  return both.length > 0 && both.every(([a, b]) => (typeof a === 'boolean' ? a === Boolean(b) : Math.abs(a - b) <= (Number.isInteger(b) && Number.isInteger(a) ? 0 : 0.051 + 0.005 * Math.abs(b))));
}

/** Whether a reading and what was published name one thing alike, so that the one can be held against the other. */
export const shares = (values, published) => Object.entries(SAID).some(([k, f]) => values[k] !== undefined && f(published) !== undefined);

/** Whether what was published is something our record says: a mast's radio clock, for one, is not. */
const speaks = (published) => published.some((w) => Object.entries(SAID).some(([k, f]) => !['id', 'channel', 'battery_ok'].includes(k) && f(w) !== undefined));

/** What became of one recording of a device that `mine` reads, or that nothing here reads. */
export function outcome(report, published, mine, sameFrame) {
  const read = report.devices.filter((d) => [mine].flat().includes(d.protocol));
  if (read.some((d) => published.some((w) => agrees(d.values, w)))) return 'right';
  if (read.length) return 'wrong';
  if (report.devices.some((d) => d.protocol !== sameFrame)) return 'foreign';
  return report.ambiguous ? 'open' : speaks(published) ? 'unread' : 'other_frame';
}

/** The records that read what is filed under this name: none, one, or one for each message of the device. */
export const reads = (models, model) => [models.models[model] ?? []].flat();

/** Of several records of one device, the one that has a field of what was published; what a recording is counted under. */
export const counted = (ids, published, records) => ids.find((id, i) => i === ids.length - 1 || published.some((w) => records.find((p) => p.id === id).fields.some((f) => f.name !== 'id' && SAID[f.name]?.(w) !== undefined)));

/** The recordings of a checkout that this receiver can be given, in order. */
export const recordings = (from) => readdirSync(join(from, 'tests'), { recursive: true }).filter((f) => f.endsWith('.cu8') && !/_(\d{4,}|\d+\.\d+)k|_(315|34\d|868|9\d\d)(\.\d+)?M/.test(f)).sort();

/** One recording: what was published with it, and what the receiver makes of it. Its noise is seeded by its own
 *  name, so a recording gives the same whether it is measured alone or with the others. */
export function heard(from, f, { records, wasm }) {
  const beside = join(from, 'tests', f.replace(/cu8$/, 'json'));
  const published = existsSync(beside) ? readFileSync(beside, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)) : [];
  let seed = [...f].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483647, 11);
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const rx = globalThis.WaveglassDevices.receiver(wasm, RATE, records);
  const iq = samples(readFileSync(join(from, 'tests', f)), random);
  for (let i = 0; i < iq.length; i += 32768) rx.feed(iq.subarray(i, Math.min(iq.length, i + 32768)), 433.92e6, (i / 2 + 16384) / RATE);
  const report = rx.report();
  rx.free();
  return { published, report };
}

/** The table of these recordings, each { published, report }. */
export function measure(heardOnes, { records, models }) {
  const out = { protocols: {}, others: { recordings: 0, devices: 0, read_as_ours: {} } };
  const others = new Set();
  for (const { published, report } of heardOnes) {
    const model = published.length ? published[0].model : 'nothing published';
    const ids = reads(models, model);
    const mine = counted(ids, published, records);
    const what = outcome(report, published, ids, models.same_frame[model]);
    if (mine) {
      const p = (out.protocols[mine] ||= { recordings: 0, right: 0, wrong: 0, open: 0, unread: 0, other_frame: 0, foreign: 0, filed_as: [] });
      p.recordings += 1;
      p[what] += 1;
      if (!p.filed_as.includes(model)) p.filed_as.push(model);
    } else {
      others.add(model);
      out.others.recordings += 1;
      if (what === 'foreign') for (const d of report.devices) if (d.protocol !== models.same_frame[model]) (out.others.read_as_ours[d.protocol] ||= []).push(model);
    }
  }
  out.others.devices = others.size;
  out.protocols = Object.fromEntries(Object.entries(out.protocols).sort(([a], [b]) => (a < b ? -1 : 1)));
  return out;
}

/** The kept file of a table. */
export function kept(got, commit) {
  const about = 'Counts only: the recordings have no licence and are not here. The places of the fields were found in the same recordings, so this says that a record fits them, not how it does on others. `right` is a reading that says what was published with the recording; `open` a burst two protocols read alike, which is shown as no device; `foreign` another protocol\'s reading, a false one or a neighbour in the recording; `other_frame` one whose published reading has no field of ours.';
  return `${JSON.stringify({ schema: 'waveglass-captures/1', about, recordings_of: `rtl_433_tests at ${commit}`, ...got }, null, 1)}\n`;
}

/* the command, not the functions above */
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const root = resolve(fileURLToPath(import.meta.url), '../..');
  const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
  const from = process.argv[process.argv.indexOf('--from') + 1];
  if (!process.argv.includes('--from') || !existsSync(join(from || '', 'tests'))) { console.error('captures: --from <a checkout of rtl_433_tests>'); process.exit(2); }
  const { exports: wasm } = await WebAssembly.instantiate(await WebAssembly.compile(readFileSync(join(root, 'src/wasm/agdsp.wasm'))), {});
  const set = { records: json('server/protocols.json').protocols.filter((p) => p.radio.kind === 'ook'), models: json('protocols/sources/models.json'), wasm };
  const got = measure(recordings(from).map((f) => heard(from, f, set)), set);
  const { commit } = json('protocols/sources/upstreams.json').upstreams.rtl_433_tests;
  writeFileSync(process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : join(root, 'protocols/captures.json'), kept(got, commit));
  for (const [id, p] of Object.entries(got.protocols)) console.log(`${id}: ${p.right} of ${p.recordings} right, ${p.wrong} wrong, ${p.open} open, ${p.unread} unread, ${p.other_frame} of another frame, ${p.foreign} foreign`);
  console.log(`others: ${JSON.stringify(got.others)}`);
}

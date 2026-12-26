// No product in the page's generic code (rule project.devices-are-data): a device's name stands in its
// record (drivers/*.json) or its code (what adds itself to WaveglassDrivers), and the page draws it from
// there. The names refused are derived from those, so a new device is judged without a line here. A record
// that names code no file registers is refused too: nothing could connect it.
//
//   node scripts/devices.mjs [--root <dir>]     exit 0 none, 1 refused
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTERS = /WaveglassDrivers\.push\(\{ code: '([\w-]+)', api: '(\w+)'/g;
// what any radio may be called: no product
const PLAIN = new Set(['simulated', 'sim', 'radio']);

/** The page's own files; a driver's folder, or its file, is no generic code. */
export function sources(root) {
  const files = ['src/index.html', ...readdirSync(join(root, 'src'), { recursive: true }).map((f) => `src/${f}`).filter((f) => f.endsWith('.js'))].sort();
  const text = Object.fromEntries(files.map((f) => [f, readFileSync(join(root, f), 'utf8')]));
  const drivers = files.filter((f) => text[f].match(REGISTERS));
  const own = drivers.map((f) => (dirname(f) === 'src' ? f : `${dirname(f)}/`));
  return { text, drivers, generic: files.filter((f) => !own.some((o) => f.startsWith(o))) };
}
const records = (root) => readdirSync(join(root, 'drivers')).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(root, 'drivers', f), 'utf8'))]);
const registered = ({ text, drivers }) => drivers.flatMap((f) => [...text[f].matchAll(REGISTERS)].map((m) => ({ code: m[1], api: m[2] })));
/** Every product's name: its record's or code's id, and the first word of what it is called. */
export function names(root, all) {
  const known = [...records(root).flatMap(([id, r]) => [id, r.label.split(' ')[0]]), ...registered(all).map((c) => c.code)];
  return [...new Set(known.map((n) => n.toLowerCase()))].filter((n) => !PLAIN.has(n)).sort();
}
/** The ways of the records that no code of the page can speak. */
export function mute(root, all) {
  const codes = registered(all);
  return records(root).flatMap(([id, r]) => (r.browser || []).filter((b) => b.code && !codes.some((c) => c.code === b.code && c.api === b.api)).map((b) => `drivers/${id}.json: ${b.api} by ${b.code}`));
}
export function findings(root) {
  const all = sources(root);
  const products = names(root, all);
  const re = new RegExp(products.map((n) => n.replace(/[^\w]/g, '\\$&')).join('|'), 'i');
  return { products, files: all.generic.length, mute: mute(root, all), found: all.generic.flatMap((f) => all.text[f].split('\n').flatMap((line, i) => {
    const m = re.exec(line.replace(/<script data-inline-src="[^"]*"><\/script>/, '')); // a driver's file is named where it is loaded
    return m ? [`${f}:${i + 1}: ${m[0]}`] : [];
  })) };
}
export function main(argv) {
  const i = argv.indexOf('--root');
  const { products, files, found, mute: silent } = findings(i >= 0 ? argv[i + 1] : join(dirname(fileURLToPath(import.meta.url)), '..'));
  for (const f of found) console.error(`devices: ${f}: the page names a product; draw it from its record or driver`);
  for (const f of silent) console.error(`devices: ${f}, which no file of the page registers`);
  console.log(`devices: ${files} generic file(s) name none of ${products.join(', ')}${found.length ? `, but for ${found.length} line(s)` : ''}`);
  return found.length || silent.length ? 1 : 0;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

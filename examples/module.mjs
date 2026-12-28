// Which module a frequency leads to, asked of a running server as a program asks it (ADR 0029).
//
//   node examples/module.mjs [http://127.0.0.1:8073] 121.5 1090 433.92
//
// One line a frequency: the module, why it is that one, its receiver and what is decoded there. Exit: 0 every
// frequency was answered, 1 the server refused one or did not answer, 2 no frequency was given.
const args = process.argv.slice(2);
const base = /^https?:/.test(args[0] || '') ? args.shift().replace(/\/$/, '') : 'http://127.0.0.1:8073';
if (!args.length) { console.error('usage: node examples/module.mjs [server] <MHz> …'); process.exit(2); }
for (const mhz of args) {
  try {
    const res = await fetch(`${base}/api/module?mhz=${encodeURIComponent(mhz)}`);
    const told = await res.json();
    if (!res.ok) throw new Error(told.error);
    const { module: m, by, name, decoders } = told;
    console.log(m ? `${mhz} MHz: ${m.label} (${by}${name ? ` ${name}` : ''}), ${m.mode}, decoded: ${decoders.map((d) => d.label).join(', ') || 'nothing'}` : `${mhz} MHz: no module`);
  } catch (e) {
    console.error(`${mhz}: ${e.message}`);
    process.exitCode = 1;
  }
}

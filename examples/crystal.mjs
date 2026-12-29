// The correction of a radio's crystal, from one carrier whose frequency is known: a beacon, or the carrier of an
// aircraft transponder. It only says the number; with --set it asks the server for it, which takes the right to tune.
//
//   node examples/crystal.mjs <server> <known MHz> <shown MHz> [--set]
//   node examples/crystal.mjs http://127.0.0.1:8073 144.800 144.8072
const [server, known, shown, set] = process.argv.slice(2);
if (!(Number(known) > 0) || !(Number(shown) > 0)) throw new Error('say the server, the known frequency and the one shown, in MHz');
const read = async (path, init) => {
  const answer = await fetch(new URL(path, server), init);
  const said = await answer.json();
  if (!answer.ok) throw new Error(said.error);
  return said;
};
const { limits, params } = await read('/api/status');
if (!limits.ppm) throw new Error('this radio\'s program knows no correction');
// what is in force already is part of what was seen: the new number stands in its place and is not added to it
const off = (Number(shown) / Number(known)) * (1 + params.ppm / 1e6) - 1;
const ppm = Math.round(off * 1e9) / 1e3;
const now = set === '--set' ? await read('/api/tune', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ppm }) }) : params;
console.log(JSON.stringify({ was: params.ppm, proposed: ppm, now: now.ppm, corrected_by: limits.ppm.by }));

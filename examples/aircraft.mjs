// Lists the aircraft a waveglass server hears. The server says itself what a tuning lacks for them
// (`devices_need` of a frame), so this works on every radio that has a sample rate they are read at.
//
//   node examples/aircraft.mjs [http://127.0.0.1:8073] [seconds]
//
// It retunes the radio for everybody who uses it. Exit 0 aircraft were listed, 1 none or not possible.
const [url = 'http://127.0.0.1:8073', seconds = '60'] = process.argv.slice(2);
const ask = async (path, body) => {
  const r = await fetch(`${url}${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
};

/** One frame of the stream after another, for as long as they are read: the radio works only while somebody does. */
async function* frames() {
  const { body } = await fetch(`${url}/api/stream`);
  let text = '';
  for await (const part of body.pipeThrough(new TextDecoderStream())) {
    const events = (text + part).split('\n\n');
    text = events.pop();
    for (const e of events) if (e.startsWith('data: ')) yield JSON.parse(e.slice(6));
  }
}

await ask('/api/tune', { freq: 1090e6, listen: 0 }); // read from here at every rate that suits
const end = Date.now() + Number(seconds) * 1000;
let listed = [];
for await (const f of frames()) {
  if (Date.now() > end || listed.length > 2) break;
  const need = f.devices_need;
  if (need) {
    const { limits } = await ask('/api/status');
    const rate = limits.rates.find((r) => r >= need.rates[0] && r <= need.rates[1]);
    if (!rate) throw new Error('this radio has no sample rate aircraft are read at');
    await ask('/api/tune', { rate });
  }
  listed = (f.devices ? f.devices.devices : []).filter((d) => d.protocol === 'mode-s' && d.values.callsign);
}
for (const { values: v } of listed) console.log([v.callsign, `${v.altitude ?? '–'} ft`, `${v.speed ?? '–'} kt`, `${v.latitude ?? '–'}, ${v.longitude ?? '–'}`].join('  '));
process.exit(listed.length ? 0 : 1);

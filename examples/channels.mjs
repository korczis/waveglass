// Which channels of a band are in use, read from a waveglass server's stream by the page's own module.
// It only listens: the radio stays where it is tuned, so tune the band first.
//
//   node examples/channels.mjs [server] [band] [seconds]
//   node examples/channels.mjs http://127.0.0.1:8073 gsm-900 10
import { readFileSync } from 'node:fs';
import '../src/floor.js';
import '../src/activity.js';

const [server = 'http://127.0.0.1:8073', id = 'pmr446', seconds = '10'] = process.argv.slice(2);
const { bands } = JSON.parse(readFileSync(new URL('../server/bands.json', import.meta.url), 'utf8'));
const band = bands.find((b) => b.id === id);
if (!band) throw new Error(`no band ${id}: ${bands.map((b) => b.id).join(', ')}`);

const act = globalThis.WaveglassActivity.create();
const until = AbortSignal.timeout(Number(seconds) * 1000);
const answer = await fetch(new URL('/api/stream', server), { signal: until });
if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
let [text, frames] = ['', 0];
try {
  for await (const piece of answer.body.pipeThrough(new TextDecoderStream())) {
    text += piece;
    const events = text.split('\n\n');
    text = events.pop();
    for (const event of events) {
      const data = event.split('\n').find((line) => line.startsWith('data:'));
      if (data) { act.read(JSON.parse(data.slice(5)), band, []); frames += 1; }
    }
  }
} catch (e) { if (!until.aborted) throw e; }
if (!frames) throw new Error('no frame came');
console.log(JSON.stringify({ band: id, since: act.since(), channels: act.known().filter((c) => c.looked), log: act.log(), pulse: act.pulse() }, null, 2));

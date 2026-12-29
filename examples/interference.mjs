// Which lines on the tuned band look like interference, and why: the same answer over HTTP and from the MCP
// tool `watch`. It only reads: the radio stays where it is tuned.
//
//   node examples/interference.mjs [http://127.0.0.1:8073] [seconds, 6 at least]
//
// Příklad v češtině: vypíše čáry, které na naladěném pásmu vypadají jako rušení, a proč. Rádio nepřeladí.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const server = process.argv[2] || 'http://127.0.0.1:8073';
const seconds = Math.max(6, Number(process.argv[3]) || 8);
const mhz = (hz) => (hz / 1e6).toFixed(4);
const print = (from, rows) => {
  console.log(`${from}: ${rows === null ? 'watched too shortly to say' : rows.length ? '' : 'no line looks like interference'}`);
  for (const r of rows || []) console.log(`  ${r.why}\n  ${r.at.map(mhz).join(', ')} MHz`);
};

// over HTTP: every frame of the stream carries the judgement once the band was watched for five seconds
const stream = await fetch(new URL('/api/stream', server));
if (!stream.ok) throw new Error(`HTTP ${stream.status}`);
const end = Date.now() + seconds * 1000;
let text = '';
let last = null;
for await (const part of stream.body.pipeThrough(new TextDecoderStream())) {
  text += part;
  const events = text.split('\n\n');
  text = events.pop();
  for (const e of events) if (e.startsWith('data: ')) last = JSON.parse(e.slice(6));
  if (Date.now() > end) break; // leaving the loop closes the stream
}
if (!last || last.error) throw new Error(last ? last.error : 'the radio sent no spectrum');
print('HTTP', last.interference);

// the same from the MCP server over stdio
const binary = fileURLToPath(new URL('../server/native/waveglass', import.meta.url));
const requests = [
  { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'interference', version: '1' } } },
  { method: 'notifications/initialized' },
  { id: 2, method: 'tools/call', params: { name: 'watch', arguments: { seconds } } },
];
const said = execFileSync(binary, ['mcp'], { input: requests.map((r) => `${JSON.stringify({ jsonrpc: '2.0', ...r })}\n`).join(''),
  encoding: 'utf8', timeout: (seconds + 20) * 1000, env: { ...process.env, WAVEGLASS_URL: server } });
const { result } = said.trim().split('\n').map((l) => JSON.parse(l)).find((r) => r.id === 2);
if (result.isError) throw new Error(result.content[0].text);
print('MCP', JSON.parse(result.content[0].text).interference);

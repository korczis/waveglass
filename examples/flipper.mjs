// The same two records from the HTTP catalogue and from the MCP server over stdio: the selector of radios and the
// Flipper Zero, compared field by field. Neither way opens a serial port. The server and the binary have to be of one
// build, which scripts/native.sh makes.
//
//   node examples/flipper.mjs [http://127.0.0.1:8073]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const server = process.argv[2] || 'http://127.0.0.1:8073';
const binary = fileURLToPath(new URL('../server/native/waveglass', import.meta.url));
const response = await fetch(new URL('/api/entities', server), { signal: AbortSignal.timeout(10000) });
assert.ok(response.ok, `HTTP ${response.status}`);
const { entities } = await response.json();
const ids = ['radio-selector', 'flipper-zero'];
const requests = [
  { id: 1, method: 'initialize', params: {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'catalogue', version: '1' },
  } },
  { method: 'notifications/initialized' },
  ...ids.map((id, i) => ({
    id: i + 2, method: 'tools/call', params: { name: 'entity', arguments: { kind: 'feature', id } },
  })),
];
const input = requests.map((r) => JSON.stringify({ jsonrpc: '2.0', ...r }) + '\n').join('');
const replies = execFileSync(binary, ['mcp'], { input, encoding: 'utf8', timeout: 10000 })
  .trim().split('\n').map((line) => JSON.parse(line));
for (const [i, id] of ids.entries()) {
  const { result } = replies.find((r) => r.id === i + 2);
  assert.equal(result.isError, false);
  const record = JSON.parse(result.content[0].text);
  assert.deepEqual(record, entities.find((e) => e.kind === 'feature' && e.id === id));
  assert.equal(record.facts.connection.role, i === 0 ? 'selector' : 'companion');
  console.log(record.title, record.app, record.facts.connection);
}

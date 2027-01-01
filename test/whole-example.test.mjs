// The example that records a whole WAV from a server, against a stand-in for one that loses a block on the way.
// Run: node --test test/whole-example.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const MEDIA = 'application/vnd.waveglass.numbered-2';
const COUNT = 960;
const HEAD = 28;
/** Block `n` of run 7 as native/core/sound.rs sends it, each of its samples with a value of its own. */
function block(n, count = COUNT, at = Date.now()) {
  const b = Buffer.alloc(HEAD + 4 * count);
  b.writeBigUInt64LE(7n, 0);
  b.writeUInt32LE(count, 8);
  b.writeBigUInt64LE(BigInt(n * COUNT), 12);
  b.writeBigUInt64LE(BigInt(at * 1000), 20);
  for (let i = 0; i < 2 * count; i++) b.writeInt16LE((n * 31 + i) % 30000, HEAD + 2 * i);
  return b;
}
/** What the example says of a server that loses block 10 on the way, and gives it again or has let go of it. */
async function recorded(keeps) {
  const asked = [];
  let n; let began;
  const server = createServer((q, r) => {
    asked.push(q.url);
    if (!keeps && keeps !== false) { r.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"no radio"}'); return; }
    r.writeHead(200, { 'Content-Type': MEDIA });
    if (q.url.startsWith('/api/audio/again')) { r.end(Buffer.concat([...(keeps && q.url.includes('first=9600&') ? [block(10, COUNT, began + 220)] : []), block(n, 0, began + 20 * n)])); return; }
    n = 0; began = Date.now();
    const clock = setInterval(() => { if (n !== 10) r.write(block(n, COUNT, began + 20 * (n + 1))); n += 1; }, 20);
    r.on('close', () => clearInterval(clock));
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const folder = mkdtempSync(join(tmpdir(), 'whole-'));
  const file = join(folder, 'a.wav');
  try {
    const [code, out, err] = await new Promise((done) => {
      execFile(process.execPath, [fileURLToPath(new URL('../examples/whole.mjs', import.meta.url)), `http://127.0.0.1:${server.address().port}`, '2', file],
        (e, ...said) => done([e ? e.code : 0, ...said]));
    });
    return { code, out: out.replace(file, 'a.wav'), err, asked, wav: existsSync(file) && readFileSync(file) };
  } finally { server.closeAllConnections(); server.close(); rmSync(folder, { recursive: true }); }
}

test('a block that was lost is asked for again and stands in the file, bit for bit', async () => {
  const { code, out, asked, wav } = await recorded(true);
  assert.match(out, /^a\.wav: 2\.\d s\. Whole: nothing was lost between the radio and this file\.\n$/);
  assert.equal(code, 0);
  assert.deepEqual(asked.slice(0, 2), ['/api/audio?numbered=1', `/api/audio/again?run=7&first=${10 * COUNT}&count=${COUNT}`]);
  assert.match(asked[2], /^\/api\/audio\/again\?run=7&first=\d+&count=4800$/, 'and where the recording ends');
  for (let n = 0; n < 100; n++) assert.ok(wav.subarray(44 + n * 4 * COUNT, 44 + (n + 1) * 4 * COUNT).equals(block(n).subarray(HEAD)), `block ${n}`);
});
test('what the radio let go of is silence of its length, and the exit code says so', async () => {
  const { code, out, wav } = await recorded(false);
  assert.match(out, /^a\.wav: 2\.\d s\. 1 gap, 0\.020 s in all, silence in their place: at 0\.200 s for 0\.020 s\.\n$/);
  assert.equal(code, 1);
  assert.ok(wav.subarray(44 + 40 * COUNT, 44 + 44 * COUNT).every((b) => !b));
});
test('where no sound came there is no file, and nothing is called whole', async () => {
  const { code, out, err, wav } = await recorded(null);
  assert.deepEqual([code, out, wav], [1, '', false]);
  assert.match(err, /HTTP 503\nno sound came: .*listen/);
});

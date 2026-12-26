// The browser suites judge this tree's own build (test/request.cjs). Run: node --test test/request.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import request from './request.cjs';

test('a server of this computer with another build is refused; its own, and a published site, are not', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'waveglass-dist-'));
  writeFileSync(join(dist, 'revision.txt'), 'abc123\n');
  let served = 'abc123\n';
  const server = createServer((_, res) => res.end(served));
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const url = `http://127.0.0.1:${server.address().port}/app/`;
  try {
    await request.ours(url, dist);
    served = 'def456';
    await assert.rejects(request.ours(url, dist), /serves def456, and dist\/ is abc123/);
    await request.ours('https://site.example/', dist);
  } finally {
    server.close();
    rmSync(dist, { recursive: true });
  }
});

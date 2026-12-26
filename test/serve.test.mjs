// node test/serve.test.mjs: the static server of the browser tests (scripts/serve.mjs).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'waveglass-serve-'));
mkdirSync(join(dir, 'site/app'), { recursive: true });
writeFileSync(join(dir, 'secret.txt'), 'secret');
writeFileSync(join(dir, 'site/app/index.html'), 'the radio');
writeFileSync(join(dir, 'site/a.bin'), 'bytes');
const child = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), '../scripts/serve.mjs'), join(dir, 'site'), '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise((done) => child.stdout.once('data', (d) => done(/:(\d+)\//.exec(d)[1])));
// http.request sends the path as it is; fetch would tidy the dots away
const get = (path) => new Promise((done, fail) => http.get({ port, path, host: '127.0.0.1' }, (res) => {
  let body = '';
  res.on('data', (d) => { body += d; }).on('end', () => done([res.statusCode, res.headers['content-type'], body]));
}).on('error', fail));
assert.deepEqual(await get('/app/?x=1'), [200, 'text/html; charset=utf-8', 'the radio']);
assert.deepEqual(await get('/a.bin'), [200, 'application/octet-stream', 'bytes']);
for (const path of ['/', '/none', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/%zz']) assert.equal((await get(path))[0], 404, path);
child.kill();
assert.equal(await new Promise((done) => child.on('exit', done)), 0);
rmSync(dir, { recursive: true });
console.log('serve: all passed');

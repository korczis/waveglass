// The browser suites judge this tree's own build (test/request.cjs). Run: node --test test/request.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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

const page = (revision, more = '') => `<!doctype html><meta name="waveglass-revision" content="${revision}">${more}`;
/** A dist/ of this build, and a server that answers what `says` holds for a path, 404 for any other. */
async function against(run) {
  const dist = mkdtempSync(join(tmpdir(), 'waveglass-dist-'));
  const [MINE, OTHER] = ['a'.repeat(40), 'b'.repeat(40)];
  mkdirSync(join(dist, 'app'));
  writeFileSync(join(dist, 'revision.txt'), `${MINE}\n`);
  writeFileSync(join(dist, 'index.html'), page(MINE, 'landing'));
  writeFileSync(join(dist, 'app', 'index.html'), page(MINE, 'radio'));
  const says = {};
  const server = createServer((req, res) => { const body = says[req.url]; res.writeHead(body === undefined ? 404 : 200).end(body ?? 'not found'); });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  try { await run({ dist, says, MINE, OTHER, url: `http://127.0.0.1:${server.address().port}/` }); } finally {
    await new Promise((r) => { server.close(r); server.closeAllConnections(); });
    rmSync(dist, { recursive: true });
  }
}

test('a radio\'s server has no revision.txt: its page says the build, and its program where it knows one', () => against(async ({ dist, says, MINE, OTHER, url }) => {
  says['/'] = page(MINE, 'radio');
  await request.ours(url, dist);
  says['/api/status'] = '{"profiles":{"revision":"0d10bbbac55f3ab1"},"name":"waveglass","revision":"dev"}';
  await request.ours(url, dist);
  says['/api/status'] = `{"revision": "${MINE.slice(0, 12)}"}`;
  await request.ours(url, dist);
  says['/api/status'] = `{"revision":"${OTHER}"}`;
  await assert.rejects(request.ours(url, dist), new RegExp(`^Error: ${url} serves ${OTHER}, and dist/ is ${MINE}: .*the server program says so`));
  delete says['/api/status'];
  says['/'] = page(OTHER, 'radio');
  await assert.rejects(request.ours(url, dist), new RegExp(`^Error: ${url} serves ${OTHER}, and dist/ is ${MINE}: .*the page says so`));
}));

test('a page of the same revision with another text is refused', () => against(async ({ dist, says, MINE, url }) => {
  says['/revision.txt'] = MINE;
  Object.assign(says, { '/': page(MINE, 'landing'), '/app/': page(MINE, 'radio') });
  await request.ours(url, dist);
  await request.ours(`${url}app/`, dist);
  says['/app/'] = page(MINE, 'radio, changed');
  await assert.rejects(request.ours(`${url}app/`, dist), /another page than dist\/, though both are a{40}: .*another build with the same revision/);
}));

test('a server that names no build, one that is not there, and a tree without a build are refused', async () => {
  await against(async ({ dist, says, url }) => {
    says['/'] = '<title>something else</title>';
    await assert.rejects(request.ours(url, dist), /names no build, and dist\/ is a{40}/);
    await assert.rejects(request.ours(url, join(dist, 'app')), /holds no build: node scripts\/build.mjs/);
  });
  // an address nobody was asked at yet: over a connection kept from before, a server that left says ECONNRESET at times
  const server = createServer();
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const gone = `http://127.0.0.1:${server.address().port}/`;
  await new Promise((r) => { server.close(r); });
  await against(({ dist }) => assert.rejects(request.ours(gone, dist), /does not answer \(ECONNREFUSED\)/));
});

const here = new URL('.', import.meta.url).pathname;
// an address from the command line is somebody's server: every suite that takes one asks it first
const suites = readdirSync(here).filter((f) => f.endsWith('.cjs')).filter((f) => /flag\('--url'|process\.argv\[2\]/.test(readFileSync(join(here, f), 'utf8')));

test('every suite that takes an address asks whose build answers there', () => {
  for (const f of ['e2e.cjs', 'entities.cjs', 'flipper-ui.cjs', 'landing.cjs', 'observe.cjs', 'radios.cjs']) assert.ok(suites.includes(f), `${f} takes one`);
  assert.deepEqual(suites.filter((f) => !/await ours\(/.test(readFileSync(join(here, f), 'utf8'))), [], 'these judge whatever answers');
});

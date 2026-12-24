// scripts/links.mjs on recorded answers: every verdict, each from the answers that cause it.
// usage: node test/links.test.mjs   (CI runs it under NODE_V8_COVERAGE for the coverage gate)
import assert from 'node:assert/strict';
import { rawUrl, resolveLink } from '../scripts/links.mjs';

const BLOB = 'https://github.com/korczis/waveglass/blob/aee45c0/server/openapi.json';
const RAW = 'https://raw.githubusercontent.com/korczis/waveglass/aee45c0/server/openapi.json';

/** A site that answers from a script: url -> list of answers, consumed in order. */
function site(script) {
  const asked = [];
  const get = async (url) => {
    asked.push(url);
    const queue = script[url];
    assert.ok(queue && queue.length, `unexpected request: ${url}`);
    return queue.shift();
  };
  const waits = [];
  const sleep = async (ms) => { waits.push(ms); };
  return { get, sleep, asked, waits };
}

let n = 0;
const check = async (name, fn) => { await fn(); n += 1; };

await check('a link that answers is ok, asked once', async () => {
  const s = site({ 'https://a.example/': [{ status: 200 }] });
  assert.deepEqual(await resolveLink(s.get, 'https://a.example/', s), { verdict: 'ok', status: 200, via: null });
  assert.deepEqual(s.waits, []);
});

await check('a 404 is broken at once: no retry, no fallback', async () => {
  const s = site({ [BLOB]: [{ status: 404 }] });
  assert.equal((await resolveLink(s.get, BLOB, s)).verdict, 'broken');
  assert.equal(s.asked.length, 1);
});

await check('a 429 is waited out as Retry-After asks, then the answer counts', async () => {
  const s = site({ [BLOB]: [{ status: 429, retryAfter: '7' }, { status: 200 }] });
  assert.equal((await resolveLink(s.get, BLOB, s)).verdict, 'ok');
  assert.deepEqual(s.waits, [7000]);
});

await check('without Retry-After the wait grows, and a long one is capped', async () => {
  const s = site({ 'https://a.example/x': [{ status: 503 }, { status: 429, retryAfter: '600' }, { status: 200 }] });
  assert.equal((await resolveLink(s.get, 'https://a.example/x', s)).verdict, 'ok');
  assert.deepEqual(s.waits, [2000, 30000]);
});

await check('GitHub refusing a blob link throughout: the raw file at the same commit proves it', async () => {
  const s = site({ [BLOB]: [{ status: 429 }, { status: 429 }, { status: 429 }], [RAW]: [{ status: 200 }] });
  assert.deepEqual(await resolveLink(s.get, BLOB, s), { verdict: 'ok', status: 200, via: RAW });
});

await check('the raw file missing makes the blob link broken', async () => {
  const s = site({ [BLOB]: [{ status: 429 }, { status: 429 }, { status: 429 }], [RAW]: [{ status: 404 }] });
  assert.equal((await resolveLink(s.get, BLOB, s)).verdict, 'broken');
});

await check('both refusing is unknown, never ok', async () => {
  const s = site({ [BLOB]: [{ status: 429 }, { status: 429 }, { status: 429 }], [RAW]: [{ status: 429 }] });
  assert.deepEqual(await resolveLink(s.get, BLOB, s), { verdict: 'unknown', status: 429, via: RAW });
});

await check('a limited link with no raw form is unknown', async () => {
  const s = site({ 'https://a.example/y': [{ status: 429 }, { status: 429 }, { status: 429 }] });
  assert.deepEqual(await resolveLink(s.get, 'https://a.example/y', s), { verdict: 'unknown', status: 429, via: null });
});

await check('GitHub refusing a folder link throughout: the API at the same commit proves it', async () => {
  const [tree, api] = ['https://github.com/korczis/waveglass/tree/aee45c0/tests', 'https://api.github.com/repos/korczis/waveglass/contents/tests?ref=aee45c0'];
  const s = site({ [tree]: [{ status: 429 }, { status: 429 }, { status: 429 }], [api]: [{ status: 200 }] });
  assert.deepEqual(await resolveLink(s.get, tree, s), { verdict: 'ok', status: 200, via: api });
});

await check('only a file or a folder of a repository has another address', async () => {
  assert.equal(rawUrl(BLOB), RAW);
  assert.equal(rawUrl('https://github.com/korczis/waveglass'), null);
  assert.equal(rawUrl('https://example.com/blob/x'), null);
});

console.log(`links: ${n} cases held`);

// What a browser suite's own server answers (test/served-page.cjs), read without a browser: the data it puts into the page parses, and the parts the page asks for are there.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

const { served } = createRequire(import.meta.url)('./served-page.cjs');
const folder = mkdtempSync(join(tmpdir(), 'waveglass-served-'));
after(() => rmSync(folder, { recursive: true }));
const put = (file, what) => { mkdirSync(dirname(join(folder, file)), { recursive: true }); writeFileSync(join(folder, file), what); };
// the page's own markup, filled as the build does
const source = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const page = source.replace('<!--REMOTE-->', () => '{"rendezvous":"https://public.example"}').replace('<!--DRIVERS-->', () => '{"flipper":{"label":"a \\u003c b"}}');
put('app/index.html', page);
put('app/parts/one.js', 'let one;');
put('app/one.wasm', 'wasm');
put('app/other', 'other');
put('index.html', '<p>the landing</p>');

test('what a suite puts into the page can be read there, beside what was there', async () => {
  const at = await served(folder, { remote: { rendezvous: 'http://127.0.0.1:1' }, drivers: { panel: { label: 'Pocket </script> Panel' } } });
  const ask = async (where) => { const r = await fetch(at.url + where); return [r.status, r.headers.get('content-type'), await r.text()]; };
  try {
    const [status, type, html] = await ask('app/?x=1');
    assert.deepEqual([status, type], [200, 'text/html; charset=utf-8']);
    const read = (id) => JSON.parse(new RegExp(`<script id="${id}"[^>]*>([^<]*)</script>`).exec(html)[1]);
    assert.deepEqual(read('remote-spec'), { rendezvous: 'http://127.0.0.1:1' });
    assert.deepEqual(read('drivers'), { panel: { label: 'Pocket </script> Panel' }, flipper: { label: 'a < b' } });
    const bare = (text) => text.replace(/(<script id="(?:remote-spec|drivers)"[^>]*>)[^<]*/g, '$1');
    assert.equal(bare(html), bare(page), 'and nothing else of the page is changed');
    assert.deepEqual(await ask('app/parts/one.js'), [200, 'text/javascript', 'let one;']);
    assert.deepEqual(await ask('app/one.wasm'), [200, 'application/wasm', 'wasm']);
    assert.deepEqual(await ask('app/other'), [200, 'application/octet-stream', 'other']);
    assert.deepEqual(await ask(''), [200, 'text/html; charset=utf-8', '<p>the landing</p>'], 'a page without those parts goes as it is');
    assert.equal((await ask('app/none.js'))[0], 404);
  } finally { at.close(); }
});
test('a page that has no such part, or data nobody can read, is refused before the first step', async () => {
  put('app/index.html', '<p>not built</p>');
  await assert.rejects(served(folder, { remote: {}, drivers: {} }), /app\/index\.html has no part remote-spec: is the page built\?/);
  put('app/index.html', page.replace('{"flipper"', '"flipper"'));
  await assert.rejects(served(folder, { remote: {}, drivers: {} }), SyntaxError);
});

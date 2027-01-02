// The entrance of a private radio in the page (src/entrance.js), over the page's own elements: what is asked of the
// server is played here, and the server itself is native/server/tests/entrance.rs. In a real browser: test/bridges.cjs.
// Run: node --test test/entrance.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

await import('../src/entrance.js');
const { WaveglassEntrance } = globalThis;
const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const turn = () => new Promise((r) => { setTimeout(r, 0); });
const CROWD = { sees: 1, hears: 1, raw: 0, connected: [{ takes: 'sees', from: '192.0.2.7', since: 1.8e9, by: 'session' }, { takes: 'hears', from: '192.0.2.8', since: 1.8e9, by: 'key' }] };

/** The page at this address; `answers(path, how)` is the server: [status, body], or null where nobody answers. */
function page({ marked = false, place = 'http://127.0.0.1:8073/', answers = () => [200, {}], token = '' } = {}) {
  const { window } = new JSDOM(marked ? html.replace('<meta charset="utf-8">', '$&<meta name="waveglass-listen" content="key">') : html);
  const p = { asked: [], reloads: 0, token, $: (id) => window.document.getElementById(id), window };
  globalThis.document = window.document;
  globalThis.fetch = async (path, how) => {
    p.asked.push([path, how]);
    const said = answers(path, how);
    if (!said) throw new TypeError('no way there');
    return { ok: said[0] === 200, status: said[0], statusText: `status ${said[0]}`, json: async () => { if (said[1] === undefined) throw new SyntaxError('no JSON'); return said[1]; } };
  };
  p.entrance = WaveglassEntrance({ $: p.$, say, heard: (t) => `heard: ${t}`, token: () => p.token, reload: () => { p.reloads += 1; }, place: new URL(place) });
  p.shown = (id) => !p.$(id).classList.contains('hidden');
  p.enter = async (key) => {
    p.$('in-entrance').value = key;
    p.$('entrance').dispatchEvent(new window.Event('submit', { cancelable: true }));
    await turn();
  };
  return p;
}

test('only the server\'s own refusal is one, and only a page over plain HTTP from another machine warns', () => {
  const { refuses, bare } = WaveglassEntrance;
  assert.deepEqual([[401, { listen: 'key' }], [401, { error: 'x' }], [401, null], [403, { listen: 'key' }], [200, { listen: 'key' }]].map((a) => refuses(...a)), [true, false, false, false, false]);
  for (const [at, is] of [['http://127.0.0.1:8073', false], ['http://127.9.9.9', false], ['http://localhost:1', false], ['http://a.localhost', false], ['http://[::1]:8073', false],
    ['https://radio.example', false], ['http://radio.example', true], ['http://192.0.2.4', true], ['http://127.0.0.1.example', true], ['http://notlocalhost', true]]) {
    assert.equal(bare(new URL(at)), is, at);
    assert.equal(page({ place: at }).shown('entrance-plain'), is, at);
  }
});

test('an open radio shows none of it and asks nothing', async () => {
  const p = page({ token: 'kept' });
  assert.equal(p.entrance.paint(), null);
  assert.equal(p.entrance.refused(200, {}) || p.entrance.refused(503, { error: 'x' }), false);
  assert.deepEqual([p.entrance.closed(), p.shown('entrance'), p.shown('entrance-inside'), p.asked.length], [false, false, false, 0]);
});

test('the reader enters: a wrong key is told, the right one opens, and neither stays in the page', async () => {
  let right = false;
  const p = page({ answers: () => (right ? [200, { ends_s: 9 }] : [401, { error: 'this key does not open this radio' }]) });
  assert.ok(p.entrance.refused(401, { listen: 'key' }));
  let entered = 0;
  const waits = p.entrance.asks();
  waits.then(() => { entered += 1; });
  assert.equal(p.entrance.asks(), waits, 'asked once');
  p.entrance.paint();
  assert.deepEqual([p.shown('entrance'), p.shown('entrance-inside'), p.entrance.closed()], [true, false, true]);
  await p.enter(' wrong ');
  assert.deepEqual([p.$('entrance-state').textContent, p.$('in-entrance').value, p.shown('entrance'), entered, p.$('btn-enter').disabled], ['heard: this key does not open this radio', '', true, 0, false]);
  right = true;
  await p.enter('opensesame');
  assert.deepEqual([p.$('entrance-state').textContent, p.$('in-entrance').value, p.shown('entrance'), p.shown('entrance-inside'), entered], ['', '', false, true, 1]);
  assert.deepEqual(p.asked.map(([path, how]) => [path, how.method, how.body]), [['api/enter', 'POST', '{"key":"wrong"}'], ['api/enter', 'POST', '{"key":"opensesame"}']]);
  assert.ok(!p.window.document.documentElement.outerHTML.includes('opensesame'));
});

test('what goes wrong on the way is said', async () => {
  let said = null;
  const p = page({ marked: true, answers: () => said });
  p.entrance.asks();
  await p.enter('x');
  assert.equal(p.$('entrance-state').textContent, 'the server does not answer');
  said = [502, undefined];
  await p.enter('x');
  assert.equal(p.$('entrance-state').textContent, 'heard: status 502');
});

test('leaving loads the page anew, and one that failed says so', async () => {
  let said = null;
  const p = page({ marked: true, answers: () => said });
  p.entrance.paint();
  assert.ok(p.shown('entrance-inside'));
  p.$('btn-entrance-leave').click();
  await turn();
  assert.deepEqual([p.$('entrance-left').textContent, p.reloads], ['the server does not answer', 0]);
  said = [200, { ok: true }];
  p.$('btn-entrance-leave').click();
  await turn();
  assert.deepEqual([p.$('entrance-left').textContent, p.reloads, p.asked.at(-1)[0]], ['', 1, 'api/leave']);
});

test('a session that is over asks for the key, and entering again begins the page anew', async () => {
  const p = page({ marked: true });
  p.entrance.over();
  p.entrance.over();
  assert.ok(p.shown('entrance'));
  await p.enter('right');
  assert.equal(p.reloads, 1);
});

test('who chooses another radio is asked no more', async () => {
  const p = page({ marked: true });
  let entered = false;
  p.entrance.asks().then(() => { entered = true; });
  p.entrance.hide();
  await turn();
  assert.deepEqual([p.shown('entrance'), entered], [false, false]);
});

test('an answer that comes after another radio was chosen changes nothing, and lets in who came back', async () => {
  const waiting = []; // the server answers when the test says so
  const p = page({ marked: true });
  globalThis.fetch = (path) => (path === 'api/enter' ? new Promise((done) => { waiting.push((status, said) => done({ ok: status === 200, status, statusText: '', json: async () => said })); }) : Promise.reject(new Error(path)));
  const wrong = { error: 'this key does not open this radio' };
  const waits = () => { const at = { in: false }; p.entrance.asks().then(() => { at.in = true; }); return at; };
  const seen = (at) => [p.shown('entrance'), at.in, p.$('btn-enter').disabled, p.$('entrance-state').textContent];
  const answer = async (...said) => { waiting.shift()(...said); await turn(); };

  const first = waits();
  for (const said of [[200, {}], [401, wrong]]) {
    await p.enter('a key');
    p.entrance.hide();
    await answer(...said);
    assert.deepEqual(seen(first), [false, false, false, '']);
    waits();
  }
  p.entrance.hide();

  // back at this radio before the answers: a refusal is not about what is entered now, a session is
  await (waits(), p.enter('the first'));
  p.entrance.hide();
  const again = waits();
  await p.enter('the second');
  await p.enter('the third');
  await answer(401, wrong);
  assert.deepEqual(seen(again), [true, false, true, '']);
  await answer(200, {});
  assert.deepEqual(seen(again), [false, true, false, '']);
  await answer(401, wrong);
  assert.deepEqual(seen(again), [false, true, false, '']);
});

test('who is connected is shown to who keeps the token, and asked for only while it is looked at', async () => {
  let said = [200, CROWD];
  const p = page({ marked: true, answers: () => said });
  await p.entrance.paint();
  assert.deepEqual([p.shown('connected'), p.asked.length], [false, 0], 'no token, no question');
  p.token = 'kept';
  await p.entrance.paint();
  assert.equal(p.asked[0][1].headers.Authorization, 'Bearer kept');
  assert.equal(p.$('connected-sum').textContent, 'See: 1, hear: 1, take the raw signal: 0');
  assert.match([...p.$('connected-list').children].map((li) => li.textContent).join('; '), /^192\.0\.2\.7 sees, since .*\d.*; 192\.0\.2\.8 hears, since .*\d/);
  assert.equal(p.entrance.again(), null, 'the list of radios is closed');
  Object.defineProperty(p.$('entrance-inside'), 'offsetParent', { value: p.window.document.body });
  Object.defineProperty(p.window.document, 'hidden', { value: false });
  said = [401, { error: 'not you' }];
  await p.entrance.again();
  assert.equal(p.shown('connected'), false);
  said = null;
  await p.entrance.again();
  assert.deepEqual([p.shown('connected'), p.asked.length], [false, 3]);
});

test('examples/private.mjs tells a private radio from an open one, and shows its key as a bearer', async () => {
  const fetches = [];
  const server = createServer((q, r) => {
    const shown = q.headers.authorization;
    fetches.push([q.url, shown]);
    const open = q.headers.host.startsWith('localhost') || ['Bearer listening', 'Bearer tuning'].includes(shown);
    r.writeHead(open ? 200 : 401, { 'content-type': 'application/json' });
    r.end(JSON.stringify(!open ? { error: 'listening to this radio needs a key', listen: 'key' } : q.url === '/api/connected' ? CROWD : { station: 'Attic', params: { freq: 98e6 } }));
  });
  await new Promise((ready) => { server.listen(0, ready); });
  const run = (host, env) => new Promise((done) => {
    execFile(process.execPath, [fileURLToPath(new URL('../examples/private.mjs', import.meta.url)), `http://${host}:${server.address().port}`],
      { env: { PATH: process.env.PATH, ...env } }, (e, out, err) => done([e ? e.code : 0, out ? JSON.parse(out) : null, err.trim()]));
  });
  const told = { station: 'Attic', mhz: 98, connected: null };
  assert.deepEqual(await run('localhost', { WAVEGLASS_LISTEN_KEY: 'listening' }), [0, { private: false, ...told }, '']);
  assert.deepEqual(fetches, [['/api/status', undefined]], 'an open radio is shown no key');
  assert.deepEqual(await run('127.0.0.1', {}), [1, null, 'this radio is private: set WAVEGLASS_LISTEN_KEY']);
  assert.deepEqual(await run('127.0.0.1', { WAVEGLASS_LISTEN_KEY: 'wrong' }), [1, null, 'listening to this radio needs a key']);
  assert.deepEqual(await run('127.0.0.1', { WAVEGLASS_LISTEN_KEY: 'listening' }), [0, { private: true, ...told }, '']);
  assert.deepEqual(await run('127.0.0.1', { WAVEGLASS_TOKEN: 'tuning' }), [0, { private: true, ...told, connected: CROWD }, '']);
  server.close();
});

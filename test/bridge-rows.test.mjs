// The radios behind a server (src/bridges.js) over jsdom: their rows, the choice in the address, and when the
// page asks a radio anew. The bridges themselves in a real browser: test/bridges.cjs.
// Run: node --test test/bridge-rows.test.mjs
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('', { url: 'http://radio.example/#x' });
Object.assign(globalThis, { window, document: window.document, location: window.location, history: window.history });
await import('../src/radios.js');
window.WaveglassRadioRows = globalThis.WaveglassRadioRows;
await import('../src/bridges.js');
mock.timers.enable({ apis: ['setInterval'] });
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const bridge = (id, more = {}) => ({ id, name: id, device: id, source: 'mdns', online: true, chosen: false, simulated: false, ...more });

function made(bridges, search = '') {
  window.history.replaceState(null, '', `/${search}#x`);
  mock.timers.reset();
  mock.timers.enable({ apis: ['setInterval'] });
  document.body.innerHTML = '<div id="box" class="hidden"><ul id="list"></ul></div>';
  const w = { bridges, asked: [], changes: [], answers: true, shown: true, hold: null };
  globalThis.fetch = async (url) => {
    w.asked.push(url);
    const body = structuredClone(w.bridges);
    if (w.hold) await w.hold;
    return { ok: !!body, statusText: 'Not Found', json: async () => ({ bridges: body }) };
  };
  w.b = window.WaveglassBridges({ box: document.getElementById('box'), list: document.getElementById('list'), say: String, word: (t) => t.toUpperCase(), shown: () => w.shown, onChange: async (picked) => { w.changes.push(!!picked); return w.answers; } });
  w.next = async (now) => { if (now !== undefined) w.bridges = now; mock.timers.tick(5000); await settle(); };
  w.rows = () => [...document.querySelectorAll('li')].map((li) => [li.querySelector('[data-name]').textContent, li.querySelector('[data-about]').textContent, li.firstChild.getAttribute('aria-pressed')]);
  return w;
}

test('a radio is asked anew when it is back or another one stands there, and only then: the proven cases', async () => {
  for (const [[was, seen], asks, line] of guards('Bridges', 'readings')) {
    assert.equal(was, null);
    const list = (r) => (r ? [bridge(`r${r}`, { chosen: true })] : [bridge('r1', { chosen: true, online: false })]);
    const w = made(list(seen[0]));
    const asked = [];
    for (const [i, r] of seen.entries()) {
      const { length } = w.changes;
      if (i) await w.next(list(r)); else await w.b.start(true);
      asked.push(w.changes.length > length);
    }
    assert.deepEqual(asked, asks, line);
  }
});
test('one that did not answer is asked again at the next reading, until it does', async () => {
  const w = made([bridge('attic', { chosen: true })]);
  await w.b.start(false);
  w.answers = false;
  await w.next();
  await w.next();
  w.answers = true;
  await w.next();
  await w.next();
  assert.deepEqual(w.changes, [false, false, false]);
});
test('the rows say what each radio is, and there are none where there is no choice', async () => {
  const w = made([bridge('attic', { chosen: true, source: 'self', device: 'HackRF' }), bridge('cellar', { online: false, simulated: true })]);
  assert.equal(w.b.repaint(), null, 'nothing read yet');
  await w.b.start(true);
  assert.deepEqual(w.rows(), [['ATTIC', 'HACKRF', 'true'], ['CELLAR', 'does not answer · simulated', 'false']]);
  assert.deepEqual([w.b.several(), w.b.far()], [true, false]);
  w.shown = false;
  assert.equal(w.b.repaint(), 'attic');
  assert.equal(w.rows()[0][2], 'false', 'the page shows a radio of another way');
  await w.next([bridge('attic', { chosen: true })]);
  assert.deepEqual([w.b.several(), w.b.far()], [false, true]);
  await w.next([]);
  assert.equal(w.b.several(), false);
});
test('the request names the radio of the address, else the one behind a bridge, and a token is kept for it', async () => {
  const w = made([bridge('attic', { chosen: true, source: 'self' }), bridge('b&c')]);
  await w.b.start(true);
  assert.deepEqual([w.b.path('api/status'), w.b.key('token')], ['api/status', 'token']);
  await w.next([bridge('far', { chosen: true })]);
  assert.deepEqual([w.b.path('api/status'), w.b.path('api/a?x=1'), w.b.key('token')], ['api/status?bridge=far', 'api/a?x=1&bridge=far', 'token.far']);
  await w.next([bridge('attic', { chosen: true, source: 'self' }), bridge('b&c')]);
  w.bridges = [bridge('attic', { source: 'self' }), bridge('b&c', { chosen: true })];
  document.querySelector('[data-bridge="b&c"]').click();
  assert.equal(w.rows()[1][2], 'true', 'marked at the click');
  await settle();
  assert.deepEqual([w.b.path('api/status'), location.search, location.hash, w.changes.at(-1), w.asked.at(-1)], ['api/status?bridge=b%26c', '?bridge=b%26c', '#x', true, 'api/bridges?bridge=b%26c']);
});
test('the chosen one keeps its row while it is gone', async () => {
  const w = made([bridge('attic', { chosen: true })], '?bridge=attic');
  await w.b.start(true);
  await w.next([bridge('cellar')]);
  assert.deepEqual([w.rows(), w.b.several()], [[['ATTIC', 'no longer heard', 'true'], ['CELLAR', '', 'false']], true]);
});
test('a choice made before the first reading, and one that does not answer', async () => {
  const w = made([bridge('attic', { chosen: true })]);
  w.answers = false;
  await w.b.choose('attic');
  assert.deepEqual(w.changes, [true, false], 'asked again as soon as the list says it is there');
});
test('an answer to an older choice, a server that is away and one without bridges change nothing', async () => {
  const w = made([bridge('attic', { chosen: true }), bridge('cellar')]);
  await w.b.start(true);
  let go;
  w.hold = new Promise((r) => { go = r; });
  await w.next();
  window.history.replaceState(null, '', '/?bridge=cellar');
  go();
  await settle();
  assert.equal(w.rows()[0][2], 'true');
  w.hold = null;
  await w.next(null);
  assert.equal(w.rows().length, 2);
  await assert.rejects(w.b.known(), /Not Found/);
});

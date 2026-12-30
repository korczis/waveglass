// A radio that scans, on the page (src/scan-view.js), in jsdom: over the panel Found and the engine it ships with.
// The same on a simulated radio in a real browser: test/many.cjs. Run: node --test test/scan-view.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/bands.js';
import '../src/survey.js';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/panels/found.js');
await import('../src/scan-view.js');
await import('../src/recording.js');

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url));
const { bands } = JSON.parse(read('server/bands.json'));
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const $ = (id) => document.getElementById(id);
const settle = () => new Promise((done) => { setTimeout(done, 0); });
const memory = await globalThis.WaveglassSurvey({ wasm: read('src/wasm/survey.wasm'), bands, here: () => 5 });
for (let t = 1; t < 5; t += 1) memory.see({ t, freq: 98e6, rate: 8e6, floor: -90, db: Array(1024).fill(-90), peaks: [{ hz: 99.2e6, db: -40, name: '<b>VLTAVA' }] });

const job = (more = {}, last = {}) => ({ kind: 'scan', state: 'running', tuning: { rate: 8e6 }, last: { hz: [87.5e6, 108e6], window: 3, windows: 7, on_mhz: 98, passes: 2, pass_s: 4, ...last }, ...more });

function page(has = () => false) {
  const markup = /<section [^>]*id="band-view"[\s\S]*?<\/section>/.exec(read('src/index.html'))[0]; // the page's own
  document.body.innerHTML = markup;
  const [heard, asked, jobs] = [[], [], []];
  const scan = window.WaveglassScan({ $, say, word: (w) => w.toUpperCase(), heard: (w) => `(${w})`,
    jobs: { has, show: (now, open) => jobs.push([now && now.kind, open]) },
    tools: { listen: (hz) => heard.push(hz), bandPage: (label) => (label === 'FM broadcast' ? '/bands/fm/' : '') },
    ask: async (q) => { asked.push(q); const [, question, args] = /^api\/(\w+)\?(.*)$/.exec(q); return memory.ask(question, Object.fromEntries(new URLSearchParams(args))); } });
  return { scan, heard, asked, jobs, seen: (id) => !$(id).classList.contains('hidden'), press: (view) => $('scan-switch').querySelector(`[data-view="${view}"]`).click() };
}

test('only a scan that has looked at something opens the view, and its end closes it', () => {
  const { scan, seen } = page();
  for (const other of [null, { kind: 'watch', state: 'running', last: { hz: [1, 2] } }, job({ last: undefined })]) {
    scan.show(other);
    assert.deepEqual([seen('scan-view'), seen('scan-switch'), $('band-view').hasAttribute('data-scan')], [false, false, false]);
  }
  scan.paint(0);
  scan.show(job());
  assert.deepEqual([seen('scan-view'), seen('scan-switch'), $('band-view').hasAttribute('data-scan')], [true, true, true]);
  assert.equal($('scan-title').textContent, 'This radio scans 87.5 to 108 MHz');
  assert.equal($('scan-way').textContent, 'window 3 of 7, at 98 MHz · passes done: 2 · one pass takes about 4 s');
  assert.match($('scan-why').textContent, /^It moves the radio, and the spectrum with it/);
  scan.show(job({ why: 'somebody listens' }));
  assert.equal($('scan-why').textContent, '(somebody listens)');
  scan.show(job({ state: 'elsewhere' }));
  assert.equal($('scan-title').textContent, 'The scan of 87.5 to 108 MHz stands');
  assert.equal($('scan-why').textContent, 'What it found stays here until the server starts again.');
  scan.show(null);
  assert.equal(seen('scan-view'), false);
});

test('a find leads to its sound and to the page of its band, and a name off the air stays text', async () => {
  const { scan, heard, asked } = page();
  scan.show(job());
  scan.paint(0, 1e6);
  assert.equal($('scan-found').querySelectorAll('li').length, 0, 'the server was only asked');
  await settle();
  scan.paint(0, 1e6 + 1);
  const row = $('scan-found').querySelector('li');
  assert.match(row.textContent, /<b>VLTAVA · 99\.200/);
  assert.equal(row.querySelector('b'), null);
  row.firstChild.click();
  assert.deepEqual(heard, [99.2e6]);
  const a = row.querySelector('[data-band]');
  assert.deepEqual([a.getAttribute('href'), a.textContent], ['/bands/fm/', 'FM BROADCAST']);
  assert.match($('scan-found').textContent, /% of the range looked at; the hatched rest is unknown/);
  assert.match($('scan-found').querySelector('[data-strip]').getAttribute('aria-label'), /% of the range looked at$/);
  assert.deepEqual(asked.map((q) => q.split('&')[0]), ['api/survey?from_mhz=87.5', 'api/emissions?from_mhz=87.5'], 'each was asked once');
  // the same range keeps its rows; another one starts with none
  scan.show(job({}, { window: 4 }));
  assert.equal($('scan-found').querySelectorAll('li').length, 1);
  scan.show(job({}, { hz: [430e6, 440e6] }));
  assert.equal($('scan-found').querySelectorAll('li').length, 0);
});

test('the reader chooses between the range and the band, and keeps the choice', () => {
  const { scan, seen, press } = page();
  scan.show(job());
  $('scan-switch').click(); // beside the buttons
  assert.equal(seen('scan-view'), true);
  press('band');
  assert.deepEqual([seen('scan-view'), seen('scan-switch'), $('band-view').hasAttribute('data-scan')], [false, true, false]);
  scan.paint(0, 1e6);
  scan.show(job());
  assert.equal(seen('scan-view'), false);
  assert.deepEqual([...$('scan-switch').children].map((b) => b.getAttribute('aria-pressed')), ['false', 'false', 'true']);
  press('scan');
  assert.equal(seen('scan-view'), true);
});

test('the job is one of the views: first for a decoder, and open only when it is chosen', () => {
  let any = true;
  const { scan, seen, press, jobs } = page(() => any);
  const views = () => [...$('scan-switch').children].filter((b) => !b.classList.contains('hidden')).map((b) => `${b.dataset.view}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`).join(' ');
  scan.show({ kind: 'watch', state: 'running' });
  assert.deepEqual([views(), seen('job-view'), $('band-view').hasAttribute('data-scan'), jobs.at(-1)], ['job band*', false, false, ['watch', false]]);
  scan.show({ kind: 'decode', state: 'running' });
  assert.deepEqual([views(), seen('job-view'), $('band-view').hasAttribute('data-scan'), jobs.at(-1)], ['job* band', true, true, ['decode', true]]);
  scan.show(job());
  assert.equal(views(), 'scan* job band');
  press('job');
  scan.show(null);
  assert.deepEqual([views(), jobs.at(-1)], ['job* band', [null, true]], 'whoever holds the key may give it one');
  any = false;
  scan.show(null);
  assert.deepEqual([seen('scan-switch'), seen('job-view'), $('band-view').hasAttribute('data-scan')], [false, false, false]);
  scan.show({ kind: 'decode', state: 'running' });
  assert.equal(seen('job-view'), false, 'a radio of no server of this page');
});

test('a server that is away leaves what is known, and another question is another answer', async () => {
  let [now, away] = [0, false];
  const asked = [];
  const memory = window.WaveglassScan.far(async (q) => { asked.push(q); if (away) throw new Error('away'); return { q }; }, () => now);
  assert.equal(memory.ask('survey', { a: 1 }), null);
  await settle();
  assert.deepEqual(memory.ask('survey', { a: 1 }), { q: 'api/survey?a=1' });
  [now, away] = [2000, true];
  memory.ask('survey', { a: 1 });
  await settle();
  assert.deepEqual(memory.ask('survey', { a: 1 }), { q: 'api/survey?a=1' });
  assert.equal(asked.length, 2, 'not again within two seconds');
  assert.equal(memory.ask('survey', { a: 2 }), null);
});

test('only a scan that runs moves the radio by itself', () => {
  const { scan } = page();
  const moves = (now) => { scan.show(now); return scan.moves(); };
  assert.equal(scan.moves(), false, 'before anything is known');
  assert.deepEqual([null, job(), job({ state: 'paused' }), { kind: 'decode', state: 'running' }, job({ last: undefined })].map(moves), [false, true, false, false, true]);
});

test('a file that is read is seen and stopped in the place of the scan, and its answer waits for the reader there', async () => {
  const { scan, seen, press } = page();
  const root = $('recording-notice');
  const runs = [];
  const reading = window.WaveglassReading({ recorded: (file, said, how) => new Promise((done) => { runs.push({ how, done }); }) });
  // the reader had the Devices tab open, and the form in it
  const { paint } = window.WaveglassRecordingNotice({ root, say, reading, where: () => ({ open: true, can: true, band: 'ISM', id: 'ism', moves: scan.moves() }), go: () => scan.leave() });
  reading.open(true);
  // what the class of its place hides while a scan stands there
  const shown = () => { paint(); return seen('recording-notice') && (!$('band-view').hasAttribute('data-scan') || root.matches('.scan-part')); };
  reading.read({ name: 'a.cu8' }, {});
  assert.equal(shown(), false, 'the panel shows it');
  scan.show(job());
  assert.equal(shown(), true);
  $('recording-stop').click();
  assert.deepEqual([runs[0].how.signal.aborted, shown()], [true, false]);
  reading.read({ name: 'b.cu8' }, {});
  runs[1].done({ status: 'no_match' });
  await settle();
  assert.equal(shown(), true, 'an answer that came meanwhile was not seen');
  press('band');
  assert.equal(shown(), false, 'now it is');
  press('scan');
  assert.equal(shown(), false, 'and it is not told again');
  reading.read({ name: 'c.cu8' }, {});
  runs[2].done({ status: 'no_match' });
  await settle();
  assert.equal(shown(), true);
  $('recording-show').click();
  assert.deepEqual([$('band-view').hasAttribute('data-scan'), seen('scan-view'), shown()], [false, false, false], 'it leads to the band, where the answer stands');
});

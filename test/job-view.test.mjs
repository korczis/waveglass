// The job of the radio the page shows (src/job-view.js) in jsdom, over the page's own markup: who sees what, the form
// with the admin key, and what a job that decodes has read. In a real browser: test/many.cjs.
// Run: node --test test/job-view.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/gear/params.js');
await import('../src/job-model.js');
Object.assign(window, { WaveglassParams: globalThis.WaveglassParams, WaveglassJobModel: globalThis.WaveglassJobModel });
for (const f of ['front-end', 'job-form', 'setup-demo', 'panels/kit', 'job-view']) await import(`../src/${f}.js`);

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const json = (f) => JSON.parse(read(f));
const drivers = Object.fromEntries(readdirSync(new URL('../drivers', import.meta.url)).map((f) => [f.slice(0, -5), json(`drivers/${f}`)]));
const { kinds } = json('server/kinds.json');
const { decode } = json('test/job-states.json');
const markup = /<section [^>]*id="band-view"[\s\S]*?<\/section>/.exec(read('src/index.html'))[0];
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const $ = (id) => document.getElementById(id);
const tick = async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => { setImmediate(r); }); };
const seen = (id) => !$(id).classList.contains('hidden');
const now = Date.now() / 1000;

let server; let asked; let told; let key; let fails; let id; let keys; let jobs;
beforeEach(() => {
  document.body.innerHTML = markup;
  document.documentElement.lang = 'en';
  server = window.WaveglassSetupDemo.create(drivers);
  [asked, told, key, fails, id, keys] = [[], decode.readings, false, null, 'garden', 0];
  jobs = window.WaveglassJobView({ $, say, word: String, heard: (s) => `(${s})`, esc: String, spec: json('server/jobs.json'),
    sources: () => ({ profiles: json('server/profiles.json').registry.profiles, protocols: [{ id: 'nexus-th', title: 'Nexus' }] }),
    kinds, protocol: (p) => ({ title: p, href: `/protocols/${p}/` }), keyed: () => key, id: () => id, onKey: () => { keys += 1; },
    async ask(path) { asked.push(path); if (!told) throw new Error('away'); return told; },
    server: () => ({ ask: async (...a) => { asked.push(a[0]); if (fails) throw Object.assign(new Error(fails.error), fails); return server.ask(...a); } }) });
});

test('there is something to see for a radio at work, or for whoever holds the key, on this server alone', () => {
  assert.equal(jobs.has(null), false);
  assert.equal(jobs.has({}), true);
  key = true;
  assert.equal(jobs.has(null), true);
  id = '';
  assert.equal(jobs.has({}), false);
});

test('while it is closed nothing is asked', async () => {
  key = true;
  await jobs.show(decode.running, false);
  assert.deepEqual(asked, []);
});

test('what a decoder read stands newest first, with its time and the page of its device', async () => {
  told = { ...told, more: 2, readings: [{ ...told.readings[0], at: now }, ...told.readings.slice(1), { at: 5, device: 9, values: {} }] };
  await jobs.show({ ...decode.running, why: 'somebody listens' }, true);
  assert.deepEqual(asked, ['api/readings?limit=100']);
  const rows = [...$('job-readings').children];
  assert.equal(rows.length, 3, 'one whose device is not told is left out');
  assert.deepEqual(rows.map((li) => li.querySelector('a').getAttribute('href')), ['/protocols/nexus-th/', '/protocols/ev1527/', '/protocols/nexus-th/']);
  assert.equal(rows[0].querySelector('a').textContent, 'nexus-th · device 1');
  const at = rows.map((li) => li.querySelector('time'));
  assert.equal(at[0].textContent, new Date(now * 1000).toLocaleTimeString('en'), 'today the time is enough');
  assert.equal(at[1].textContent, new Date(told.readings[1].at * 1000).toLocaleString('en'));
  assert.equal(at[1].dateTime, new Date(told.readings[1].at * 1000).toISOString());
  assert.match(rows[0].querySelector('dl').textContent, /21\.5 °C/);
  assert.equal($('job-readings-about').textContent, 'The newest 4; older ones that are kept: 2.');
  assert.deepEqual([$('job-why').textContent, seen('job-key'), seen('job-set')], ['(somebody listens)', true, false]);
  assert.match($('job-line').textContent, /^Decode devices · /);
  $('job-key').click();
  assert.equal(keys, 1);
  // the server is away: what is known stays
  told = null;
  await jobs.show(decode.running, true);
  assert.equal($('job-readings').children.length, 3);
});

test('a decoder that read nothing says so, and one that kept all says how many', async () => {
  told = { ...told, devices: [], readings: [] };
  await jobs.show(decode.running, true);
  assert.match($('job-readings-about').textContent, /^Nothing was read yet/);
  told = decode.readings;
  await jobs.show(decode.running, true);
  assert.equal($('job-readings-about').textContent, 'All that is kept: 3.');
});

test('an answer about a radio that was left is dropped', async () => {
  key = true;
  const both = jobs.show(decode.running, true);
  id = 'attic';
  await both;
  assert.deepEqual([$('job-readings').children.length, $('job-set').children.length], [0, 0]);
});

test('with the key the job is set here, for the radio that is shown', async () => {
  key = true;
  await jobs.show(null, true);
  assert.deepEqual([seen('job-set'), seen('job-key'), $('job-line').textContent, document.querySelector('[data-readings]').classList.contains('hidden')], [true, false, 'It has no job: it waits for a listener.', true]);
  const form = document.querySelector('#job-set form');
  const kind = $('job-here-kind');
  kind.value = 'watch';
  kind.dispatchEvent(new window.Event('change'));
  await jobs.show(null, true);
  assert.equal(document.querySelector('#job-set form'), form, 'the same form, with its draft');
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.deepEqual([$('job-said').textContent, asked.at(-1)], ['The job of Garden is saved and starts.', 'PATCH']);
  fails = { status: 409, error: 'changed' };
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.deepEqual(asked.slice(-2), ['PATCH', 'GET'], 'how it stands now is read again');
  fails = { status: 500, error: 'the disk is full' };
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.match($('job-set').textContent, /the disk is full/);
  assert.equal(asked.at(-1), 'PATCH');
  // the other radio has a form of its own
  [fails, id] = [null, 'attic'];
  await jobs.show(null, true);
  assert.notEqual(document.querySelector('#job-set form'), form);
  assert.equal($('job-here-kind').value, 'listen');
});

test('a key that is void gives the form back, and a radio of another server has none here', async () => {
  key = true;
  await jobs.show(null, true);
  fails = { status: 500, error: 'away' };
  await jobs.show(null, true);
  assert.equal(seen('job-set'), true);
  for (const status of [401, 403]) {
    fails = { status, error: 'no' };
    await jobs.show(null, true);
    assert.deepEqual([seen('job-set'), seen('job-key')], [false, true]);
  }
  [fails, id] = [null, 'far'];
  await jobs.show(null, true);
  assert.deepEqual([seen('job-set'), seen('job-key')], [false, false]);
});

// The form of a radio's job (src/job-form.js) in jsdom, over the example server of the set-up view: what it draws,
// what it sends, and where a refusal stands. In a real browser and against the real server: test/many.cjs.
// Run: node --test test/job-form.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/gear/params.js');
await import('../src/job-model.js');
Object.assign(window, { WaveglassParams: globalThis.WaveglassParams, WaveglassJobModel: globalThis.WaveglassJobModel });
await import('../src/front-end.js');
await import('../src/job-form.js');
await import('../src/setup-demo.js');

const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const drivers = Object.fromEntries(readdirSync(new URL('../drivers', import.meta.url)).map((f) => [f.slice(0, -5), json(`drivers/${f}`)]));
const spec = json('server/jobs.json');
const { profiles } = json('server/profiles.json').registry;
const protocols = json('server/protocols.json').protocols.map(({ id }) => ({ id, title: id }));
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const tick = () => new Promise((r) => { setImmediate(r); });

let server; let sent; let notes; let refuses; let form; let all;
const $ = (id) => document.getElementById(`j-${id}`);
const q = (sel) => document.querySelector(`main ${sel}`);
const radio = (id = 'garden') => all.radios.find((r) => r.id === id);
const paint = (id = 'garden', record = drivers[radio(id).driver]) => form.paint(radio(id), record);
const pick = (v) => { q('select').value = v; q('select').dispatchEvent(new window.Event('change')); };
const put = (id, v) => { const el = $(id); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new window.Event('change')); };
const submit = async () => { q('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); };
const second = async () => { q('[data-job-second]').click(); await tick(); };
const buttons = () => [q('[type="submit"]').textContent, q('[data-job-second]').classList.contains('hidden') ? '' : q('[data-job-second]').textContent];
const shown = () => [...document.querySelectorAll('main fieldset')].filter((f) => !f.classList.contains('hidden')).map((f) => f.dataset.param);
const error = () => (q('[data-job-error]').classList.contains('hidden') ? '' : q('[data-job-error]').textContent);

beforeEach(async () => {
  document.body.innerHTML = '<main></main>';
  server = window.WaveglassSetupDemo.create(drivers);
  [sent, notes, refuses, all] = [[], [], null, await server.ask('GET', '')];
  form = window.WaveglassJobForm({ root: q(''), prefix: 'j', say, word: String, heard: (s) => `(${s})`, esc, spec, sources: () => ({ profiles, protocols }), note: (t) => notes.push(t),
    async send(body) {
      sent.push(body);
      if (refuses) throw Object.assign(new Error(refuses.error), refuses);
      all = await server.ask('PATCH', '/garden', body);
      paint();
    } });
});

test('a radio with nothing to do is given a job with the settings of its kind and of its radio alone', async () => {
  paint();
  assert.equal(q('[data-job-line]').textContent, 'It has no job: it waits for a listener.');
  assert.deepEqual([...q('select').options].map((o) => o.value), ['', 'listen', 'watch', 'decode', 'scan']);
  assert.deepEqual([shown(), buttons(), q('[type="submit"]').disabled, form.draft()], [[], ['Take the job away', ''], true, false]);
  pick('watch');
  assert.deepEqual([shown(), $('about').textContent, form.draft()], [['tuning-freq', 'tuning-rate', 'tuning-gains-tuner', 'tuning-fft'], spec.kinds.find((k) => k.id === 'watch').about, true]);
  assert.equal($('tuning-freq').value, '433.92', 'what the radio starts with');
  assert.match($('tuning-freq-help').textContent, /^From \d+ to \d+(\.\d+)?\.$/);
  assert.doesNotMatch(q('').textContent, /voltage/);
  assert.deepEqual(buttons(), ['Save and start', 'Save, and do not start']);
  put('tuning-freq', '434,1');
  await submit();
  assert.equal(sent[0].work, 'start');
  assert.deepEqual([sent[0].job.kind, sent[0].job.tuning.freq, sent[0].job.on, 'switches' in sent[0].job.tuning], ['watch', 434100000, undefined, false]);
  assert.deepEqual([notes, form.draft(), buttons()], [['The job of Garden is saved and starts.'], false, ['Save and start', 'Stop']]);
  assert.match(q('[data-job-line]').textContent, /^Watch a band · 434\.1 MHz · stopped$/);
  assert.equal(q('[data-job-why]').textContent, 'The radio is switched off: the job begins when it is switched on.');
});

test('it is stopped, saved while it is stopped, and taken away', async () => {
  paint();
  pick('scan');
  put('from', '87.5');
  put('to', '108');
  await second();
  assert.deepEqual([sent[0].work, sent[0].job.from, sent[0].job.to, sent[0].job.look_ms], ['stop', 87500000, 108000000, 500]);
  assert.deepEqual([notes.pop(), radio().job.on, buttons()[1]], ['The job of Garden is saved, and does not run.', false, 'Save, and do not start']);
  assert.match(q('[data-job-line]').textContent, /^Scan a range · 87\.5–108 MHz/);
  await submit();
  assert.equal(radio().job.on, undefined);
  await second();
  assert.deepEqual([sent.at(-1).work, sent.at(-1).job, notes.at(-1)], ['stop', undefined, 'The job of Garden is stopped.']);
  pick('');
  assert.deepEqual([buttons(), $('about').textContent], [['Take the job away', ''], 'It waits for a listener, and nothing of it is kept.']);
  await submit();
  assert.deepEqual([sent.at(-1).job, radio().job, notes.at(-1)], [null, undefined, 'Garden has no job any more.']);
});

test('a refusal stands under the setting it names, and goes with the next change', async () => {
  paint();
  pick('listen');
  put('tuning-listen', 'far away');
  refuses = { status: 400, field: 'tuning.listen', error: 'radio garden: listen must be a number' };
  await submit();
  assert.equal(sent[0].job.tuning.listen, 'far away', 'the server says what is wrong with it');
  assert.deepEqual([$('tuning-listen-wrong').textContent, $('tuning-listen').getAttribute('aria-invalid'), document.activeElement.id, error()], ['(listen must be a number)', '', 'j-tuning-listen', '']);
  assert.match($('tuning-listen').getAttribute('aria-describedby'), /wrong/);
  put('tuning-listen', '99.1');
  assert.deepEqual([$('tuning-listen-wrong').textContent, $('tuning-listen').hasAttribute('aria-invalid')], ['', false]);
  // one in a folded part opens it
  refuses = { status: 400, field: 'tuning.fft', error: 'radio garden: fft must be one of 1024' };
  await submit();
  assert.deepEqual([$('advanced').open, document.activeElement.id], [true, 'j-tuning-fft']);
  // about no setting that is drawn
  refuses = { status: 400, field: 'kind', error: 'radio garden: there is no such kind' };
  await submit();
  assert.deepEqual([error(), document.activeElement], ['(there is no such kind)', q('[data-job-error]')]);
  refuses = { status: 500, error: 'the disk is full' };
  await submit();
  assert.equal(error(), '(the disk is full)');
  assert.equal(form.draft(), true);
  assert.deepEqual(notes, []);
});

test('a decoder takes any of the devices, and the first of them says what is wrong with them', async () => {
  paint();
  pick('decode');
  const boxes = [...$('protocols').querySelectorAll('input')];
  assert.equal(boxes.length, protocols.length);
  boxes[1].click();
  refuses = { status: 400, field: 'protocols', error: 'no protocol' };
  await submit();
  assert.deepEqual([sent[0].job.protocols, document.activeElement], [[protocols[1].id], boxes[0]]);
  assert.deepEqual([$('keep-age-s').value, sent[0].job.keep], ['24', { readings: 1000, age_s: 86400 }]);
  put('keep-readings', '');
  refuses = null;
  await submit();
  assert.deepEqual(sent[1].job.keep, { age_s: 86400 }, 'what is empty is not said');
});

test('another receiver brings its own settings', () => {
  paint();
  pick('listen');
  const settings = () => shown().filter((k) => k.startsWith('receiver-'));
  /** The settings of a receiver by its record, under the keys of the form. */
  const of = (mode) => { const i = profiles.findIndex((p) => p.aliases.includes(mode)); return Object.keys(profiles[i].parameters).sort().map((k) => `receiver-${i}-${k.replace(/_/g, '-')}`); };
  assert.deepEqual(settings().sort(), of('nfm'));
  put('tuning-profile', profiles.find((p) => p.aliases.includes('am')).id);
  assert.deepEqual(settings().sort(), of('am'));
  document.getElementById('j-defaults').click();
  assert.deepEqual(settings().sort(), of('wfm'));
});

test('a draft stays while the radio is read again, and somebody else\'s job is not written over unseen', async () => {
  paint();
  pick('watch');
  all.radios[1].revision = 5; // its name was changed: the job is the same
  paint();
  await submit();
  assert.equal(sent[0].revision, 5);
  put('tuning-freq', '435');
  all = structuredClone(all);
  Object.assign(radio(), { revision: 9, job: { kind: 'listen', tuning: { listen: 99.1e6 } } });
  paint();
  assert.deepEqual([q('select').value, $('tuning-freq').value], ['watch', '435']);
  assert.match(q('[data-job-line]').textContent, /^Listen to a station · 99\.1 MHz/);
  refuses = { status: 409, error: 'this changed since' };
  await submit();
  assert.notEqual(sent.at(-1).revision, 9);
  assert.match(error(), /^Somebody changed this radio meanwhile/);
  await submit();
  assert.equal(sent.at(-1).revision, 9);
});

test('without a draft the form follows the job', () => {
  paint();
  all = structuredClone(all);
  Object.assign(radio(), { revision: 9, job: { kind: 'watch', tuning: { freq: 1e8 } } });
  paint();
  assert.deepEqual([q('select').value, $('tuning-freq').value], ['watch', '100']);
});

test('a job this page or this server does not know, a kind the radio cannot do and a driver nobody reads', () => {
  const g = radio();
  g.state.job = { state: 'failed', why: 'this server cannot take its job' };
  form.paint(g, undefined);
  assert.deepEqual([q('[data-job-line]').textContent, q('[data-job-why]').textContent, q('form').classList.contains('hidden')], ['It has a job that this server does not understand.', '(this server cannot take its job)', true]);
  delete g.start; // the server leaves out what is empty
  g.job = { kind: 'dance', tuning: { freq: 1e8 } };
  form.paint(g, drivers.rtlsdr);
  assert.deepEqual([q('[data-job-line]').textContent, q('select').value], ['dance · 100 MHz · does not run', '']);
  g.job = { kind: 'decode', tuning: { freq: 434e6 } };
  form.paint(g, { ...drivers.rtlsdr, rates: [240000], default_rate: 240000 });
  assert.equal([...q('select').options].some((o) => o.value === 'decode'), true, 'it stays named though it cannot be');
  assert.ok(!shown().includes('tuning-rate'));
  assert.equal(window.WaveglassJobForm.line(g.job, { state: 'dreams' }, { say, word: String, spec }), 'Decode devices · 434 MHz · dreams');
  assert.equal(window.WaveglassJobForm.line(g.job, null, { say, word: String, spec }), 'Decode devices · 434 MHz');
});

test('while a job is on its way nothing sends it again, though the radio is painted anew before the answer is told', async () => {
  let answer;
  let seen;
  const held = () => [q('[type="submit"]').disabled, q('[data-job-second]').disabled];
  form = window.WaveglassJobForm({ root: q(''), prefix: 'j', say, word: String, heard: (s) => `(${s})`, esc, spec, sources: () => ({ profiles, protocols }), note: (t) => notes.push(t),
    async send() {
      await new Promise((r) => { answer = r; });
      paint(); // how it stands now, as the page asks for it after such a refusal
      seen = [held(), error()];
      throw Object.assign(new Error('this changed since'), { status: 409 });
    } });
  paint();
  pick('watch');
  assert.deepEqual(held(), [false, false]);
  await submit();
  assert.deepEqual(held(), [true, true]);
  paint();
  assert.deepEqual(held(), [true, true], 'news of the radio does not open them');
  answer();
  await tick();
  assert.deepEqual(seen, [[true, true], '']);
  assert.deepEqual(held(), [false, false]);
  assert.match(error(), /^Somebody changed this radio meanwhile/);
});

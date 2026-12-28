// The set-up view (src/setup.js) over the page's own HTML in jsdom, and its example server
// (src/setup-demo.js), every line and branch. The same view in a real browser: test/many.cjs.
// Run: node --test test/setup.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';

const at = (f) => new URL(`../${f}`, import.meta.url);
const drivers = Object.fromEntries(readdirSync(at('drivers')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(at(`drivers/${f}`), 'utf8'))]));
const { window } = new JSDOM(readFileSync(at('src/index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' });
for (const k of ['window', 'document', 'sessionStorage']) globalThis[k] = k === 'window' ? window : window[k];
await import('../src/setup-model.js');
window.WaveglassSetupModel = globalThis.WaveglassSetupModel;
await import('../src/setup-demo.js');
await import('../src/gear/params.js');
await import('../src/job-model.js');
Object.assign(window, { WaveglassParams: globalThis.WaveglassParams, WaveglassJobModel: globalThis.WaveglassJobModel });
await import('../src/front-end.js');
await import('../src/job-form.js');
await import('../src/setup.js');

const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const tick = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); await new Promise((r) => { setImmediate(r); }); };
const click = async (el) => { assert.ok(el, 'there is something to click'); el.click(); await tick(); };
const send = async (form) => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); };
const said = () => ($('setup-state').classList.contains('hidden') ? '' : $('setup-state').textContent);
const card = (id) => document.querySelector(`#setup-list [data-radio="${id}"]`);
const of = (id, sel) => card(id).querySelector(sel);
const hand = (id, what) => click(of(id, `[data-do="${what}"]`));
const later = async () => { mock.timers.tick(2000); await tick(); };
const fill = (el, v) => { el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); };
const file = async (name, text) => {
  Object.defineProperty($('setup-file'), 'files', { configurable: true, value: text === null ? [] : [{ name, text: async () => text }] });
  Object.defineProperty($('setup-file'), 'value', { configurable: true, writable: true, value: '' });
  $('setup-file').dispatchEvent(new window.Event('change'));
  await tick();
};

mock.timers.enable({ apis: ['setInterval'] });
window.HTMLElement.prototype.scrollIntoView = () => {};
let radio; // the server's radios, behind fetch
let fails; // { status, error, body } for the next requests, or null
let asked;
let opened;
let toggled;
globalThis.fetch = async (url, { method = 'GET', body, headers = {} } = {}) => {
  asked.push([method, url, headers.Authorization]);
  const answer = (status, value) => ({ ok: status === 200, status, statusText: 'its status', json: async () => { if (value === undefined) throw new Error('no JSON'); return value; } });
  if (fails && (!fails.of || fails.of.test(`${method} ${url}`))) return answer(fails.status, fails.error && { error: fails.error, field: fails.field });
  if (url.startsWith('api/params')) return answer(200, await radio.params(url.split('=')[1]));
  return answer(200, await radio.ask(method, url.slice('api/radios'.length), body && JSON.parse(body)));
};
let example = false;
const setup = window.WaveglassSetup({ $, say, word: String, heard: String, covered: () => [$('main-content')], server: () => (example ? window.WaveglassSetupDemo.create(drivers) : null),
  onToggle: () => { toggled += 1; }, openRadio: (id, sound) => opened.push(sound ? `${id}, with its sound` : id),
  jobs: { spec: JSON.parse(readFileSync(at('server/jobs.json'), 'utf8')), sources: () => ({ profiles: JSON.parse(readFileSync(at('server/profiles.json'), 'utf8')).registry.profiles, protocols: [] }) } });

beforeEach(async () => {
  for (let i = 0; i < 2 && setup.isOpen(); i += 1) setup.close(); // the second time it drops a draft
  sessionStorage.setItem('waveglass.admin', 'key');
  [radio, fails, asked, opened, toggled, example] = [window.WaveglassSetupDemo.create(drivers), null, [], [], 0, false];
  document.activeElement.blur();
  await setup.open();
  await tick();
});

test('it opens over the page, reads the radios again and again, and gives the page back', async () => {
  await setup.open(); // it is open
  assert.deepEqual([toggled, $('main-content').inert, asked[0]], [1, true, ['GET', 'api/radios', 'Bearer key']]);
  assert.match(of('attic', '[data-about]').textContent, /^runs · waits for a listener · HackRF · 0001$/);
  assert.match(of('garden', '[data-about]').textContent, /^switched off · RTL-SDR/);
  assert.deepEqual([of('attic', '[data-do="open"]').hidden, of('garden', '[data-do="open"]').hidden], [false, true]);
  await later();
  assert.equal(asked.length, 2);
  await hand('attic', 'open');
  assert.deepEqual(opened, ['attic, with its sound'], 'its job is to listen');
  await hand('garden', 'open');
  assert.equal(opened[1], 'garden');
  await click($('setup-close'));
  setup.close(); // it is closed
  assert.deepEqual([setup.isOpen(), $('main-content').inert, document.activeElement.id], [false, false, 'btn-radio']);
  await later();
  assert.equal(asked.length, 2, 'a closed view asks nothing');
  // the focus goes back to where it was, when that is still seen
  $('btn-setup').focus();
  Object.defineProperty($('btn-setup'), 'offsetParent', { configurable: true, value: document.body });
  await setup.open();
  setup.close();
  assert.equal(document.activeElement.id, 'btn-setup');
});

test('the key is asked for, kept in the tab only when it holds, and forgotten when it does not', async () => {
  setup.close();
  sessionStorage.clear();
  fails = { status: 401, error: 'needs the key' };
  await setup.open();
  assert.deepEqual([$('setup-key').classList.contains('hidden'), said()], [false, ''], 'nothing is wrong yet');
  await later();
  assert.equal(asked.length, 2, 'without a key it does not go on asking');
  $('in-admin-key').value = ' bad ';
  await send($('setup-key'));
  assert.deepEqual([said(), sessionStorage.getItem('waveglass.admin')], ['needs the key', null]);
  fails = { status: 403, error: 'no key was made' };
  await send($('setup-key'));
  assert.equal(said(), 'no key was made');
  fails = null;
  $('in-admin-key').value = 'good';
  await send($('setup-key'));
  assert.deepEqual([$('in-admin-key').value, asked.at(-1)[2], $('setup-main').classList.contains('hidden')], ['', 'Bearer good', false]);
});

test('what a server says is told: a refusal without words, and one that is gone', async () => {
  fails = { status: 500 };
  await later();
  assert.equal(said(), 'its status');
  fails = { status: 404, error: 'not found' };
  await later();
  assert.equal(said(), 'not found', 'it knew the radios before');
});

test('a radio is changed by a form its driver describes, as a draft until it is saved', async () => {
  await hand('garden', 'edit');
  assert.equal(document.activeElement, of('garden', '[data-name]'));
  assert.match(of('garden', 'form').textContent, /voltage on the antenna/);
  fill(of('garden', '[data-name]'), ' ');
  await send(of('garden', 'form'));
  assert.equal(of('garden', '[data-error]').textContent, 'Give the radio a name.');
  fill(of('garden', '[data-name]'), 'Shed');
  for (const f of ['5', '9000', 'abc']) {
    fill(of('garden', '[data-freq]'), f);
    await send(of('garden', 'form'));
    assert.match(of('garden', '[data-error]').textContent, /from 24 to 1766 MHz/);
  }
  fill(of('garden', '[data-freq]'), '');
  of('garden', '[data-rate]').value = '2000000';
  fill(of('garden', '[data-gain="tuner"]'), '12');
  assert.match(of('garden', 'output').textContent, /^12 dB$/);
  of('garden', '[data-switch="biastee"]').checked = true;
  fill(of('garden', '[data-serial]'), '');
  await later(); // how it fares is read beside the draft
  assert.equal(of('garden', '[data-name]').value, 'Shed');
  await send(of('garden', 'form'));
  assert.equal(said(), 'Shed is saved.');
  let r = (await radio.ask('GET', '')).radios[1];
  assert.deepEqual([r.name, r.device, r.start], ['Shed', {}, { mode: 'nfm', rate: 2000000, gains: { tuner: 12 }, switches: { biastee: true } }]);
  await hand('garden', 'edit');
  assert.deepEqual([of('garden', '[data-gain="tuner"]').value, of('garden', '[data-switch="biastee"]').checked], ['12', true]);
  of('garden', '[data-switch="biastee"]').dispatchEvent(new window.Event('change', { bubbles: true })); // no switch of the radio's own
  await hand('garden', 'undo');
  // the older form of a gain gives way to the new one; a form opened and folded changes nothing
  await radio.ask('PATCH', '/garden', { start: { tuner: 20 } });
  await later();
  await hand('garden', 'edit');
  assert.equal(of('garden', '[data-gain="tuner"]').value, '20');
  await hand('garden', 'edit');
  assert.equal(of('garden', 'form'), null);
  await hand('garden', 'edit');
  fill(of('garden', '[data-gain="tuner"]'), '21');
  fill(of('garden', '[data-serial]'), '7');
  fails = { status: 400, error: 'refused', of: /PATCH/ };
  await send(of('garden', 'form'));
  assert.equal(said(), 'refused');
  fails = null;
  await send(of('garden', 'form'));
  r = (await radio.ask('GET', '')).radios[1];
  assert.deepEqual([r.device, r.start], [{ serial: '7' }, { gains: { tuner: 21 } }]);
});

test('a radio that runs keeps its tuning, which its form can take over', async () => {
  await hand('attic', 'edit');
  fill(of('attic', '[data-name]'), 'Loft');
  mock.method(radio, 'params', async () => ({ freq: 101500000, mode: 'am', lna: 16, rate: 8000000 }));
  await hand('attic', 'take');
  assert.deepEqual([of('attic', '[data-name]').value, of('attic', '[data-freq]').value, of('attic', '[data-gain="lna"]').value], ['Loft', '101.5', '16']);
  await send(of('attic', 'form'));
  assert.match(said(), /keeps its tuning; this one is for its next start/);
  assert.deepEqual((await radio.ask('GET', '')).radios[0].start, { freq: 101500000, mode: 'am', lna: 16, rate: 8000000 });
  await hand('attic', 'edit');
  for (const error of ['it is off', undefined]) {
    fails = { status: 503, error, of: /params/ };
    await hand('attic', 'take');
  }
  assert.match(said(), /no JSON/);
  fails = { status: 503, error: '', of: /params/ };
  globalThis.fetch = ((was) => async (...a) => { const r = await was(...a); return String(a[0]).includes('params') ? { ...r, json: async () => ({}) } : r; })(globalThis.fetch);
  await hand('attic', 'take');
  assert.equal(said(), 'its status');
});

test('switched on and off, and back where it stood when that is refused', async () => {
  const on = of('garden', '[data-on]');
  await click(on);
  assert.match(of('garden', '[data-about]').textContent, /^runs/);
  fails = { status: 409, error: 'changed since', of: /PATCH/ };
  await click(on);
  assert.deepEqual([on.checked, said()], [true, 'changed since']);
});

test('how a radio fares is told, with the reason it does not', async () => {
  const ask = radio.ask;
  const states = [['failed', 'failing', 'it ended'], ['starting', 'unknown', null], ['stopping', 'taken', null], ['up', 'streaming', null]];
  for (const [process, device, error] of states) {
    radio.ask = async (...a) => { const all = await ask(...a); all.radios[0].state = { process, device, error }; delete all.radios[1].state; return all; };
    await later();
    assert.deepEqual([of('attic', '[data-why]').textContent, of('attic', '[data-why]').classList.contains('hidden')], [error || '', !error]);
  }
  assert.match(of('attic', '[data-about]').textContent, /is received now/);
  assert.match(of('garden', '[data-about]').textContent, /^switched off/);
  // a driver this server does not know, as after a downgrade
  radio.ask = async (...a) => { const all = await ask(...a); all.radios[0].driver = 'other'; all.radios[0].revision = 9; return all; };
  await later();
  assert.match(of('attic', '[data-about]').textContent, /other/);
});

test('two operators: both versions are shown once, and one is chosen', async () => {
  const theirs = (change) => radio.ask('PATCH', '/garden', change);
  await hand('garden', 'edit');
  fill(of('garden', '[data-name]'), 'Mine');
  await theirs({ name: 'Theirs', driver: 'hackrf', device: {}, enabled: true, start: {} });
  await later();
  const box = of('garden', '[data-theirs]');
  assert.match(box.textContent, /Name: Theirs.*Kind: HackRF.*Device: nothing of its own.*It starts with: nothing of its own.*On: yes/s);
  const shown = box.firstChild;
  await later();
  assert.equal(box.firstChild, shown, 'not drawn again');
  await hand('garden', 'theirs');
  assert.equal(of('garden', '[data-name]').value, 'Theirs');
  fill(of('garden', '[data-name]'), 'Mine');
  await theirs({ enabled: false });
  fails = { status: 409, error: 'changed since', of: /PATCH/ };
  await send(of('garden', 'form')); // before the view heard of it
  assert.match(of('garden', '[data-theirs]').textContent, /On: no/);
  fails = null;
  await hand('garden', 'mine');
  assert.equal(said(), 'Mine is saved.');
  await hand('garden', 'edit');
  fill(of('garden', '[data-name]'), 'Lost');
  await theirs({ name: 'Kept' });
  await later();
  await hand('garden', 'undo');
  assert.deepEqual([of('garden', '[data-title]').textContent, of('garden', 'form')], ['Kept', null]);
  // no draft: the form follows, and so does a folded card
  await hand('garden', 'edit');
  await theirs({ name: 'New' });
  await later();
  assert.equal(of('garden', '[data-name]').value, 'New');
  await hand('garden', 'undo');
});

test('a draft holds the view, and the tab, once', async () => {
  const leave = () => { const e = new window.Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
  assert.equal(leave(), false);
  await hand('garden', 'edit');
  assert.equal(leave(), false, 'nothing was typed');
  fill(of('garden', '[data-name]'), 'Lost');
  assert.equal(leave(), true);
  setup.close();
  assert.deepEqual([setup.isOpen(), /not saved/.test(said())], [true, true]);
  setup.close();
  assert.deepEqual([setup.isOpen(), leave()], [false, false]);
});

test('found devices are added, and one that has a radio says which', async () => {
  await click($('setup-find'));
  assert.match($('setup-side').textContent, /set up as Attic/);
  await click($('setup-side').querySelector('[data-found="2"]'));
  assert.match(said(), /RTL-SDR is added and switched off/);
  assert.equal(of('rtl-sdr', '[data-serial]').value, '00000002');
  const ask = radio.ask;
  radio.ask = async (m, p, b) => (p === '/found' ? { devices: [{ driver: 'hackrf' }, { driver: 'hackrf', serial: '9', radio: 'gone' }] } : ask(m, p, b));
  await click($('setup-find'));
  assert.match($('setup-side').textContent, /set up as gone/);
  fails = { status: 400, error: 'too many radios', of: /POST/ };
  await click($('setup-side').querySelector('[data-found="0"]'));
  assert.equal(said(), 'too many radios');
  fails = null;
  await click($('setup-side').querySelector('[data-found="0"]'));
  assert.equal(of('hackrf', '[data-serial]').value, '');
  radio.ask = async (m, p, b) => (p === '/found' ? { devices: [] } : ask(m, p, b));
  await click($('setup-find'));
  assert.match($('setup-side').textContent, /None was found/);
  await click($('setup-side').querySelector('[data-do="aside-close"]'));
  assert.ok($('setup-side').classList.contains('hidden'));
  fails = { status: 503, error: 'no SoapySDR' };
  await click($('setup-find'));
  assert.deepEqual([said(), $('setup-find').disabled], ['no SoapySDR', false]);
});

test('a radio says where programs and agents read it', async () => {
  assert.deepEqual([...card('garden').querySelectorAll('[data-ways] code')].map((c) => c.textContent), ['http://radio.example/api/stream?bridge=garden', 'http://radio.example/api/audio?bridge=garden',
    'ws://radio.example/api/ws', '{"subscribe":{"id":1,"stream":"frames","bridge":"garden"}}', "claude mcp add --transport http waveglass-garden 'http://radio.example/mcp?bridge=garden'"]);
});

test('a driver of one\'s own that makes no record is named where a radio is added', async () => {
  const ask = radio.ask;
  radio.ask = async (method, ...more) => { const said = await ask(method, ...more); return method === 'GET' ? { ...said, broken: { typo: 'typo.rhai:1:4: <b>' } } : said; };
  await later();
  await click($('setup-close'));
  await setup.open();
  await later();
  await click($('setup-add'));
  assert.match($('setup-side').textContent, /Drivers of your own that make no record\s*typo typo\.rhai:1:4: <b>/);
});

test('added by hand, removed when asked twice, and an empty server says how to begin', async () => {
  drivers.kit = { ...drivers.sim, label: 'Kit', tested: false };
  await later();
  await click($('setup-add'));
  assert.match($('setup-new-driver').textContent, /Kit \(not tested on hardware\)/);
  await send($('setup-new'));
  assert.equal(said(), 'Give the radio a name.');
  $('setup-new-name').value = 'Attic';
  await send($('setup-new'));
  assert.ok(card('attic-2'));
  await hand('attic', 'edit');
  await hand('attic', 'remove');
  const ask = of('attic', '[data-do="remove"]');
  assert.equal(ask.textContent, 'Really remove Attic?');
  ask.dispatchEvent(new window.Event('blur'));
  assert.equal(ask.textContent, 'Remove');
  for (const id of ['attic', 'garden', 'attic-2']) {
    if (!of(id, 'form')) await hand(id, 'edit');
    await hand(id, 'remove');
    await hand(id, 'remove');
    assert.equal(card(id), null);
  }
  assert.match($('setup-side').textContent, /No radio yet/);
  await later();
  await click($('setup-add'));
  await later(); // a panel in use is not written over
  $('setup-new-name').value = 'First';
  await send($('setup-new'));
  assert.ok(card('first'));
  await hand('first', 'edit');
  await hand('first', 'edit');
  await hand('first', 'remove');
  await hand('first', 'remove');
  await radio.ask('POST', '', { id: 'x', name: 'X', driver: 'sim' });
  await later();
  assert.ok($('setup-side').classList.contains('hidden'), 'the word on beginning goes with the first radio');
});

test('an export is what an import takes back, told before it is done', async () => {
  let blob;
  URL.createObjectURL = (b) => { blob = b; return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  const names = [];
  mock.method(window.HTMLAnchorElement.prototype, 'click', function click_() { names.push(this.download); });
  await click($('setup-export'));
  mock.restoreAll();
  const out = JSON.parse(await blob.text());
  assert.deepEqual([names, out.radios.map(Object.keys)[0]], [['waveglass-radios.json'], ['id', 'name', 'driver', 'device', 'enabled', 'start', 'job']]);
  let picked = 0;
  $('setup-file').click = () => { picked += 1; };
  await click($('setup-import'));
  assert.equal(picked, 1);
  await file('', null);
  for (const text of ['{', '{"schema": "other"}', '{"schema": "waveglass-radios/1"}']) {
    await file('notes', text);
    assert.equal(said(), 'notes is not an export of radios.');
  }
  await file('r', JSON.stringify({ ...out, radios: [{ ...out.radios[0], start: { freq: 1e8, gains: { lna: 8 } } }, { id: 'n', name: 'New', driver: 'sim', enabled: true }] }));
  assert.deepEqual([...$('setup-side').querySelectorAll('li')].map((l) => l.textContent), ['Attic changes: It starts with: freq 100 MHz, lna 8', 'New is added, switched off', 'Garden is removed']);
  fails = { status: 409, error: 'changed since', of: /PUT/ };
  await click($('setup-side').querySelector('[data-do="import"]'));
  assert.equal(said(), 'changed since');
  fails = null;
  await click($('setup-side').querySelector('[data-do="import"]'));
  assert.deepEqual((await radio.ask('GET', '')).radios.map((r) => [r.id, r.enabled]), [['attic', true], ['n', false]]);
  await file('r', JSON.stringify({ ...out, radios: [(await radio.ask('GET', '')).radios[0]] }));
  assert.match($('setup-side').textContent, /Attic stays as it is/);
  await file('r', JSON.stringify({ ...out, radios: [{ ...(await radio.ask('GET', '')).radios[0], job: { kind: 'watch', tuning: { freq: 1e8 } } }] }));
  assert.match($('setup-side').textContent, /Attic changes: Job: Watch a band · 100 MHz/);
});

test('a radio is given its job in its card, started, stopped and asked again, and the settings know nothing of it', async () => {
  const line = (id) => of(id, '[data-job-now]').textContent;
  assert.deepEqual([line('attic'), line('garden'), of('garden', '[data-job-now]').classList.contains('hidden')], ['Its job: Listen to a station · 98.1 MHz · runs', '', true]);
  await hand('garden', 'job');
  assert.deepEqual([document.activeElement.id, of('garden', '[data-do="job"]').getAttribute('aria-expanded')], ['job-garden-kind', 'true']);
  const form = () => of('garden', '[data-job] form');
  const pick = (el, v) => { el.value = v; el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  pick(document.activeElement, 'watch');
  assert.equal(setup.isOpen(), true);
  await later();
  assert.equal($('job-garden-kind').value, 'watch', 'a draft stays while the radios are read again');
  $('setup-close').click();
  assert.match(said(), /not saved/);
  await hand('garden', 'edit');
  fill(of('garden', '[data-name]'), 'Cellar');
  await send(form());
  assert.equal(said(), 'The job of Garden is saved and starts.');
  assert.match(line('garden'), /^Its job: Watch a band · 433\.92 MHz · stopped$/);
  assert.equal(of('garden', '[data-name]').value, 'Cellar', 'another job takes no draft of the settings away');
  await send(of('garden', '[data-settings]'));
  assert.equal(said(), 'Cellar is saved.');
  assert.match(line('garden'), /Watch a band/, 'and the settings leave the job as it is');
  fails = { of: /PATCH/, status: 400, error: 'radio garden: it has no job' };
  await send(form());
  assert.equal(of('garden', '[data-job-error]').textContent, 'it has no job');
  fails = { of: /PATCH/, status: 409, error: 'changed since' };
  asked = [];
  await send(form());
  assert.deepEqual(asked.map(([m]) => m), ['PATCH', 'GET']);
  fails = { of: /PATCH/, status: 403, error: 'the key' };
  await send(form());
  assert.equal($('setup-key').classList.contains('hidden'), false, 'without the key nothing is set');
  fails = null;
  sessionStorage.setItem('waveglass.admin', 'key');
  await send($('setup-key'));
  await hand('garden', 'job');
  assert.deepEqual([form(), of('garden', '[data-do="job"]').getAttribute('aria-expanded')], [null, 'false']);
  await hand('garden', 'job');
  pick($('job-garden-kind'), '');
  await send(form());
  assert.deepEqual([said(), line('garden')], ['Cellar has no job any more.', '']);
  setup.close();
  await setup.open();
  await tick();
  assert.equal(form(), null, 'closed with the view');
});

test('in the example a stopped job stays stopped through another change', async () => {
  await radio.ask('PATCH', '/attic', { work: 'stop' });
  const [attic] = (await radio.ask('PATCH', '/attic', { name: 'Loft' })).radios;
  assert.deepEqual([attic.job.on, attic.state.job.state], [false, 'off']);
});

test('a job this server cannot take is said on its card', async () => {
  const ask = radio.ask;
  radio.ask = async (...a) => { const all = await ask(...a); all.radios[1].state.job = { state: 'failed', why: 'made by a newer one' }; return all; };
  await later();
  assert.equal(of('garden', '[data-job-now]').textContent, 'Its job: It has a job that this server does not understand.');
});

test('the server\'s own words on a job reach whoever asks, with the field', async () => {
  fails = { status: 400, error: 'no', field: 'tuning.freq' };
  await assert.rejects(setup.server.ask('GET', ''), { status: 400, message: 'no', field: 'tuning.freq' });
});

test('without a server the example answers, and says that it is one', async () => {
  setup.close();
  asked = [];
  example = true;
  await setup.open();
  assert.deepEqual([$('setup-demo').classList.contains('hidden'), of('attic', '[data-do="open"]').hidden, asked], [false, true, []]);
  assert.equal(of('attic', '[data-ways] code').textContent, 'http://127.0.0.1:8073/api/stream?bridge=attic', 'an example names the server one would start');
  await hand('garden', 'edit');
  await hand('garden', 'take');
  assert.equal(of('garden', '[data-freq]').value, '433.92');
});

test('a server of one radio says that it is not set up here', async () => {
  // a view of its own: the other knows radios already
  setup.close();
  $('setup-list').replaceChildren();
  fails = { status: 404, error: 'not found' };
  const first = window.WaveglassSetup({ $, say, word: String, heard: String, covered: () => [], server: () => null, onToggle() {}, openRadio() {} });
  await first.open();
  assert.match(said(), /runs the one radio it was started with/);
  await later();
  first.close();
});

test('a radio that is added elsewhere in the page is switched on, and a key that is not taken is not kept', async () => {
  setup.close();
  sessionStorage.clear();
  assert.equal(setup.keyed(), false);
  const start = { rate: 2400000, gains: { tuner: 20 }, switches: { bias_tee: false } };
  assert.equal(await setup.install('rtlsdr', { name: 'Attic', serial: '7', key: 'k' }, start), 'attic-2');
  assert.equal(setup.keyed(), true);
  assert.deepEqual(asked.slice(-3).map(([m, u, k]) => [m, u, k]), [['GET', 'api/radios', 'Bearer k'], ['POST', 'api/radios', 'Bearer k'], ['PATCH', 'api/radios/attic-2', 'Bearer k']]);
  const now = (await radio.ask('GET', '')).radios.at(-1);
  assert.deepEqual([now.driver, now.device, now.enabled, now.start], ['rtlsdr', { serial: '7' }, true, start]);
  assert.equal(await setup.install('sim', { name: 'Air', serial: '' }, {}), 'air');
  fails = { status: 503, error: 'busy' };
  await assert.rejects(setup.install('sim', { name: 'B' }, {}), /busy/);
  assert.equal(setup.keyed(), true);
  fails = { status: 401, error: 'managing the radios needs the admin key' };
  await assert.rejects(setup.install('sim', { name: 'B', key: 'wrong' }, {}), /admin key/);
  assert.equal(setup.keyed(), false);
});

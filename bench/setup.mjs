// What the set-up view costs with as many radios as a server takes, and the packages' own, one line a figure. --check refuses a
// figure past its bound (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { figure, judged } from './measure.mjs';

const at = (f) => new URL(`../${f}`, import.meta.url);
const { window } = new JSDOM(readFileSync(at('src/index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://radio.example/' });
Object.assign(globalThis, { window, document: window.document, sessionStorage: window.sessionStorage });
await import('../src/setup-model.js');
window.WaveglassSetupModel = globalThis.WaveglassSetupModel;
await import('../src/setup-demo.js');
await import('../src/gear/params.js');
await import('../src/job-model.js');
Object.assign(window, { WaveglassParams: globalThis.WaveglassParams, WaveglassJobModel: globalThis.WaveglassJobModel });
await import('../src/front-end.js');
await import('../src/job-form.js');
await import('../src/setup.js');
await import('../src/radios.js');

const read = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const jobs = { spec: read('server/jobs.json'), sources: () => ({ profiles: read('server/profiles.json').registry.profiles, protocols: [] }) };
const drivers = Object.fromEntries(['hackrf', 'rtlsdr', 'sim'].map((id) => [id, JSON.parse(readFileSync(at(`drivers/${id}.json`), 'utf8'))]));
const server = window.WaveglassSetupDemo.create(drivers);
for (let n = 0; n < 30; n += 1) await server.ask('POST', '', { id: `r-${n}`, name: `Radio ${n}`, driver: 'rtlsdr', device: { serial: String(n) } });
const setup = window.WaveglassSetup({ $: (id) => window.document.getElementById(id), say: String, word: String, heard: String, covered: () => [],
  server: () => server, onToggle() {}, openRadio() {}, jobs });

await import('../src/profile-editor.js');
const own = Array.from({ length: 64 }, (_, n) => ({ id: `local.profile.own-${n}`, source: '#{}', broken: n % 8 ? '' : 'the build is newer' }));
window.WaveglassProfileEditor({ $: (id) => window.document.getElementById(id), say: String, word: String, heard: String, esc: String, start: '', target: () => ({ where: '', own: () => own }) });
const dialog = window.document.getElementById('profile-dialog');
window.HTMLElement.prototype.scrollIntoView = () => {}; // nor does it scroll
Object.assign(dialog, { showModal() {}, close() {} }); // jsdom has no dialog
await import('../src/gear/types.js');
Object.assign(window, { WaveglassTypes: globalThis.WaveglassTypes });
await import('../src/gear/add.js');
const every = Object.fromEntries(readdirSync(at('drivers')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(at(`drivers/${f}`), 'utf8'))]));
const add = window.WaveglassAddRadio({ $: (id) => window.document.getElementById(id), esc: String, word: String, say: String, heard: String, danger() {}, any: { label: 'Any', about: '' },
  sources: () => ({ shipped: every }), here: () => ({ codes: [], browser: {}, served: Object.keys(every), keyed: true }), connect: {}, own: { read: async () => {}, list: () => [] }, changed() {} });
add.paint();
const kinds = [...window.document.querySelectorAll('#add-types [data-type] > label input')];
for (const f of ['state', 'page']) await import(`../src/gear/${f}.js`);
const paintRows = globalThis.WaveglassRadioRows({ attr: 'home', title: 'Built in', onChoose() {} });
const items = Array.from({ length: 32 }, (_, i) => ({ id: String(i), name: `Radio ${i}`, about: 'WebRTC', tone: 'on' }));
const select = globalThis.WaveglassRadioChoice();
await import('../src/taken.js');
const taken = window.WaveglassTaken({ $: (id) => window.document.getElementById(id), say: String, word: String, tune() {}, give() {}, ask() {}, harmless: (u) => u });
await import('../src/offer.js');
const offer = window.WaveglassOffer({ $: (id) => window.document.getElementById(id), say: String, go: () => true, shown: String, ended() {} });
await import('../src/entrance.js');
const crowd = { sees: 400, hears: 300, raw: 60, connected: Array.from({ length: 760 }, (_, i) => ({ takes: ['sees', 'hears', 'raw'][i % 3], from: '192.0.2.1', since: 1.8e9 + i, by: 'key' })) };
const entrance = globalThis.WaveglassEntrance({ $: (id) => window.document.getElementById(id), say: String, heard: String, token: () => 'x', reload() {}, place: window.location });
entrance.refused(401, { listen: 'key' });
globalThis.fetch = async () => ({ ok: true, json: async () => crowd });
const { paused } = JSON.parse(readFileSync(at('test/job-states.json'), 'utf8')).states;
for (const f of ['bands', 'panels/kit', 'panels/log', 'cards/traffic', 'band-view']) await import(`../src/${f}.js`);
await import('../src/activity.js');
await import('../src/job-view.js');
const { kinds: words } = read('server/kinds.json');
const { decode } = read('test/job-states.json');
const jobForm = window.WaveglassJobForm({ ...jobs, root: window.document.body.appendChild(window.document.createElement('div')), prefix: 'b', say: String, word: String, heard: String, esc: String, send() {}, note() {} });

const full = Array.from({ length: 100 }, (_, n) => ({ ...decode.readings.readings[0], at: n }));
let turn = 0;
const jobView = window.WaveglassJobView({ ...jobs, $: (id) => window.document.getElementById(id), say: String, word: String, heard: String, esc: String, kinds: words, protocol: (id) => ({ title: id, href: id }),
  server() {}, keyed: () => false, id: () => 'attic', onKey() {}, ask: async () => ({ ...decode.readings, readings: full.map((r) => ({ ...r, at: r.at + 1000 * (turn += 1) })) }) });
Object.assign(window, { WaveglassActivity: globalThis.WaveglassActivity, WaveglassPanels: globalThis.WaveglassPanels || window.WaveglassPanels });
document.documentElement.lang = 'en'; // the build says it
let kept = {};
const view = window.WaveglassBandView({ $: (id) => window.document.getElementById(id), say: String, word: String, tools: { esc: String }, board: { get: () => kept, set: (_, v) => { kept = v; } } });
const bandOf = (id) => ({ id, label: id, card: 'traffic', panels: ['log'], plan: [], parts: [], step: 25000, width: 8000 });
await import('../src/crystal.js');
let corrected = 0;
const crystal = globalThis.WaveglassCrystal.field({ $: (id) => window.document.getElementById(id), say: String, tune: async () => true });
const FIGURES = [
  ['src/job-form.js: a job of each kind drawn', 500, 10, () => { for (const [n, kind] of jobs.spec.kinds.entries()) jobForm.paint({ id: 'b', name: 'B', enabled: true, revision: n, job: { kind: kind.id, tuning: { freq: 1e8 } } }, drivers.hackrf); }],
  ['src/job-view.js: 100 readings, all new', 500, 10, () => jobView.show(decode.running, true)],
  ['src/gear/add.js: every type chosen, one after another', 500, 10, () => { for (const k of kinds) k.click(); }],
  ['src/band-view.js: another band, its tabs and its first panel', 50, 50, () => { view.show(bandOf('one')); view.show(bandOf('two')); }],
  ['src/profile-editor.js: opened over 64 packages', 500, 10, () => { window.document.getElementById('btn-profiles').click(); }],
  ['src/radios.js: refresh 32 rows and supersede a selection', 100, 20, () => {
    select();
    return paintRows(items);
  }],
  ['src/setup-demo.js: 32 radios answered', 20, 50, () => server.ask('GET', '')],
  ['src/setup.js: opened and closed over 32 radios', 500, 10, async () => { await setup.open(); setup.close(); }],
  ['src/crystal.js: a million centres corrected, and the field filled 1000 times', 500, 5, () => {
    for (let n = 0; n < 1e6; n += 1) corrected += globalThis.WaveglassCrystal.hardware(1090e6 + n, -37250);
    for (let n = 0; n < 1000; n += 1) crystal.fill({ ppm: n / 10 });
  }],
  ['src/taken.js: asked, taken over and given back 100 times', 200, 10, () => {
    for (let n = 0; n < 100; n += 1) { taken.refused('this radio works for its job watch: take it over', {}); taken.leave(); taken.show(paused); taken.show(null); }
  }],
  ['src/entrance.js: 760 connections listed', 500, 10, () => entrance.paint()],
  ['src/offer.js: asked, shown and pressed 100 times', 200, 10, () => {
    for (let n = 0; n < 100; n += 1) { offer.asks({ id: 'attic' }); offer.show('Airband', { freq: 98e6 }, null); window.document.getElementById('offer-yes').click(); }
  }],
];
for (const [name, bound, runs, run] of FIGURES) await figure(name, bound, run, { unit: 'ms', runs });
if (window.document.querySelectorAll('#setup-list > li').length !== 32) throw new Error('the radios were not drawn');
if (window.document.querySelectorAll('#profile-list > li').length !== 64) throw new Error('the packages were not drawn');
if (kinds.length <= Object.keys(every).length || !window.document.querySelector('#add-types #add-form')) throw new Error('the types were not drawn');
if (globalThis.WaveglassDevicesPage.gear.get().devices.length !== 32) throw new Error('missing rows');
if (window.document.querySelectorAll('#connected-list > li').length !== 760) throw new Error('who is connected was not drawn');
if (!window.document.getElementById('taken-text').textContent) throw new Error('the card said nothing');
if (!window.document.getElementById('offer-text').textContent) throw new Error('the link asked for nothing');
taken.leave(); // no timer is left behind
judged();

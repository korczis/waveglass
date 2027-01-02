// What the page's proven modules cost, one line a figure. --check refuses a figure past its bound
// (exit 1). A bound is about five times what a hosted CI runner needs, which is itself about five
// times what a workstation does: a loaded runner passes, and a loss of an order does not.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import '../src/auto-gain.js';
import '../src/bands.js';
import '../src/band-list.js';
import '../src/carrier.js';
import '../src/band-gain.js';
import '../src/aircraft.js';
import '../src/allocations.js';
import '../src/modules.js';
import '../src/auto-receiver.js';
import '../src/listening-again.js';
import '../src/whole.js';
import '../src/modulations.js';
import '../src/band-editor.js';
import '../src/band-path.js';
import '../src/activity.js';
import '../src/tree.js';
import '../src/typed.js';
import '../src/band-tree.js';
import '../src/cushion.js';
import '../src/sound-delay.js';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/flipper/air.js';
import '../src/gear/params.js';
import '../src/gear/types.js';
import '../src/gear/own.js';
import '../src/gear/local.js';
import '../src/gear/room.js';
import '../src/gear/share.js';
import '../src/gear/face.js';
import '../src/flipper/view.js';
import '../src/ramp.js';
import '../src/gear/state.js';
import '../src/gear/params.js';
import '../src/gear/page.js';
import '../src/remote-keys.js';
import '../src/bands.js';
import '../src/pan.js';
import '../src/patience.js';
import '../src/keep-up.js';
import '../src/rows.js';
import '../src/survey.js';
import '../src/profiles.js';
import '../test/fake-flipper.js';
import { page as flipperPage } from '../test/fake-dom.mjs';
import '../src/order.js';
import '../src/steady.js';
import '../src/even-row.js';
import '../src/interference.js';
import '../src/hush.js';
import '../src/flac.js';
import '../src/recorder.js';
import '../src/clip.js';
import '../src/setup-model.js';
import '../src/floor.js';
import '../src/job-model.js';
import '../src/watch.js';
import { labs, settings } from '../scripts/labs.mjs';
import '../src/wave.js';
import { figure, judged } from './measure.mjs';

const { WaveglassCushion: cushion, WaveglassPan: pan, WaveglassAutoGain: gain, WaveglassRows: rows, WaveglassPatience: patience } = globalThis;
const paced = globalThis.WaveglassKeepUp(() => { sink += 1; });
const wave = globalThis.WaveglassWave;
const waves = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(fileURLToPath(new URL('../src/wasm/waves.wasm', import.meta.url))))).exports;
const GMSK = { code: 5, states: 2, index: 0.5, bt: 0.4, roll: 0 };
const DRAWN = { kind: 'frequency', hertz: 9600, channel: 25000, labels: {} };
const ROUNDS = 200000;

let sink = 0;
let recording = null;
const BLOCK_OF_SOUND = new Float32Array(1920);
const order = globalThis.WaveglassOrder.create();
const steady = globalThis.WaveglassSteady();
// a row of sixteen lines and eight more beside it, as they stand after a minute: every fifth look searches
const LINES = globalThis.WaveglassInterference.create();
const EVEN = { freq: 151e6, rate: 2.4e6, fft: 16384, bins: 1024, floor: -60, simulated: false, db: new Array(1024).fill(-60) };
const TEETH = [...Array.from({ length: 16 }, (_, k) => 20 + k * 41), 31, 77, 183, 290, 411, 777, 852, 940];
for (const i of TEETH) EVEN.db[i] = -45;
const SORTED = TEETH.map((i) => Math.round(149.8e6 + ((i + 0.5) * 2.4e6) / 1024)).sort((a, b) => a - b);
let dice = 7;
const RANDOM = Array.from({ length: 42 }, () => { dice = (Math.imul(dice, 1664525) + 1013904223) >>> 0; return Math.round(26e6 + (dice / 2 ** 32) * 2e6); }).sort((a, b) => a - b);
const LOOKED = { bands: [], step: 12500, occupied: 12000, named: () => false };
for (let i = 0; i < 100; i++) LINES.read(EVEN, LOOKED);
const hush = globalThis.WaveglassHush({ rate: 48000 });
const SOUND = new Float32Array(1920).fill(0.5);
const AIR = Array.from({ length: 40 }, (_, i) => ({ hz: 87500000 + ((i * 17) % 40) * 200000, name: i % 5 ? `Radio ${i % 9}` : '', level: i % 13 }));
const hand = cushion(48000, globalThis.WaveglassDelays.auto);
let chosen = 'auto'; let toldOfDelay;
const delay = globalThis.WaveglassSoundDelay({ rows: ['auto', 'short', 'steady'].map((value) => ({ value, addEventListener() {} })), player: () => ({ keep: (d) => { sink += d.most; } }),
  board: { get: () => chosen, on: (_, fn) => { toldOfDelay = fn; } } });
const wall = rows();
const STAGES = [{ id: 'lna', min: 0, max: 40, step: 8 }, { id: 'vga', min: 0, max: 62, step: 2 }];
const shown = { classList: { remove() { sink += 1; } } };
const arrived = new Function('document', readFileSync(fileURLToPath(new URL('../src/arrived.js', import.meta.url)), 'utf8'));
const { WaveglassFlipperWire: wire, WaveglassFlipperAir: air, WaveglassFlipperLink: open, WaveglassFlipperView: view, WaveglassDrivers: [handheld], WaveglassGear: gear, WaveglassParams: params, WaveglassDevicesPage: devices, WaveglassLocal: local } = globalThis;
globalThis.window = globalThis;
await import('../src/panels/kit.js');
const memory = await globalThis.WaveglassSurvey({ wasm: readFileSync(fileURLToPath(new URL('../src/wasm/survey.wasm', import.meta.url))), bands: [] });
const LOOK = { t: 1, freq: 98e6, rate: 8e6, floor: -90, db: Array(1024).fill(-90.5), peaks: Array.from({ length: 32 }, (_, k) => ({ hz: 98.1e6 + k * 1e5, db: -40 })) };
const model = globalThis.WaveglassSetupModel;
const jobModel = globalThis.WaveglassJobModel;
const fromServer = (f) => JSON.parse(readFileSync(fileURLToPath(new URL(`../server/${f}.json`, import.meta.url)), 'utf8'));
const JOBS = { spec: fromServer('jobs'), record: JSON.parse(readFileSync(fileURLToPath(new URL('../drivers/hackrf.json', import.meta.url)), 'utf8')), profiles: fromServer('profiles').registry.profiles, protocols: fromServer('protocols').protocols.map(({ id }) => ({ id, title: id })) };
const watch = globalThis.WaveglassWatch.create();
const BAND = { freq: 1e8, rate: 8e6, rbw: 1000, floor: -90, simulated: true, peaks: Array.from({ length: 40 }, (_, i) => ({ hz: 97e6 + i * 1e5, db: -20 - i })) };
const TONE = Float64Array.from({ length: 1024 }, (_, i) => Math.cos(i / 3));
const RADIOS = Array.from({ length: 32 }, (_, n) => ({ id: n ? `attic-${n + 1}` : 'attic', name: 'Attic', driver: 'sim', revision: n, start: { freq: 98e6 + n, gains: { lna: 24 } } }));
const TAKEN = RADIOS.map((r) => r.id);
const SCREEN = wire.main(1, wire.KIND.frame, wire.block(1, new Uint8Array(1024)));
const RECORDING = new TextEncoder().encode(`Frequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: RAW\n${'RAW_Data: 97 -2250 65\n'.repeat(2000)}`);
const flipper = globalThis.fakeFlipper();
await flipper.port.open({ baudRate: 230400 });
const link = await open(flipper.port);
const pane = flipperPage();
globalThis.document = pane.document;
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null };
const VOICE = await globalThis.WaveglassRoom.voice();
const sealed = await globalThis.WaveglassRoom.room(VOICE.id);
const FRAME = { do: 'is', screen: 'A'.repeat(1366) };
const wishes = globalThis.WaveglassRoom.desk('ask');
const presses = globalThis.WaveglassRoom.desk('press');
let made = 0;
wishes.show('a', 1);
const pageFace = globalThis.WaveglassFace({ $: pane.$, say: (t) => t, open: () => 'a', failed() {} });
const shownFace = pageFace.put('a', { width: 128, height: 64, keys: [{ key: 'ok', label: 'OK', on: 'Enter', at: 5 }], press() {} });
const BITS = Uint8Array.from({ length: 1024 }, (_, i) => i % 251);
const SHARING = { $: pane.$, say: (t) => t, danger() {}, gear: { get: () => ({ devices: [] }), on() {} }, face: pageFace, identity: () => null, put() {}, post: null, every() {} };
const PANE = { $: pane.$, say: (t) => t, heard: (t) => t, danger() {}, face: pageFace, fault() {} };
const DEVICES = Array.from({ length: 20 }, (_, i) => ({ id: `a:${i}`, name: `Radio ${i}`, can: [gear.SPECTRUM] }));
const KNOWN = gear.next(gear.next(gear.START, { type: 'seen', way: 'a', devices: DEVICES }), { type: 'open', id: 'a:7' });
const list = devices.make();
list.way('a', { choose() {} });
list.gear.send({ type: 'seen', way: 'a', devices: DEVICES });
const GAIN = { key: 'gain', kind: 'range', min: 0, max: 62, step: 0.5 };
const { WaveglassTypes: types, WaveglassOwnDrivers: ownDrivers } = globalThis;
const SHIPPED = Object.fromEntries(['hackrf', 'rtlsdr', 'sim', 'flipper'].map((id) => [id, JSON.parse(readFileSync(fileURLToPath(new URL(`../drivers/${id}.json`, import.meta.url)), 'utf8'))]));
const TYPES = types.all({ shipped: SHIPPED });
const WHERE = { codes: [handheld], browser: { serial: true }, served: ['hackrf'] };
const HERE = { gear: list.gear, put() {}, kinds: { get: () => ({}), set() {} }, drivers: () => types.drivers(TYPES, [handheld]), browser: { serial: { getPorts: async () => [flipper.port], addEventListener() {} } }, context: PANE, say: (t) => t, word: (t) => t, heard: (t) => t, tell() {} };
const here = local(HERE);
const recorder = globalThis.WaveglassRecorder;
const SPEECH = Int16Array.from({ length: 8192 }, (_, i) => 6000 * Math.sin((i >> 1) / 40) + ((i * 7919) % 97));
const control = () => Object.assign(new EventTarget(), { setAttribute() {}, classList: { toggle() {} } });
const CLIP = { $: control, say: (t) => t, rate: 48000, channels: 2, player: () => null, board: { get: () => 'wav' } };
const part = (f) => async () => readFileSync(fileURLToPath(new URL(`../src/wasm/${f}.wasm`, import.meta.url)));
const interpreter = await globalThis.WaveglassBands.interpreter(readFileSync(fileURLToPath(new URL('../src/wasm/rhai.wasm', import.meta.url))));
const MINE = Array.from({ length: 20 }, (_, i) => ({ file: `mine-${i}.rhai`, source: 'compose([base("rtlsdr"), #{ label: "Attic" }])' }));
const mine = ownDrivers({ board: { get: () => MINE, set: () => true }, shipped: SHIPPED, rhai: async () => interpreter });
await mine.read();
if (mine.list().some((d) => d.wrong)) throw new Error('a driver of one\'s own was refused');
const receivers = await globalThis.WaveglassProfiles.local({ wasm: part('profile'), rhai: part('rhai'), storage: { getItem: () => null, setItem() {} } });
const kinds = globalThis.WaveglassProfiles.of(receivers.registry.profiles);
const PACKAGE = readFileSync(fileURLToPath(new URL('../docs/examples/profiles/voice-narrow.rhai', import.meta.url)), 'utf8');
await receivers.install(PACKAGE);
const BAND_ROWS = JSON.parse(readFileSync(fileURLToPath(new URL('../server/bands.json', import.meta.url)), 'utf8')).bands;
const BAND_WORDS = { say: (t) => t, word: (t) => t, esc: (t) => t, modes: { wfm: { label: 'WFM' }, nfm: { label: 'NFM' }, am: { label: 'AM' }, 'waveglass.profile.analog.fm.citizens-band': { label: 'CB FM' } }, limits: [24e6, 1766e6] };
const BAND_SCHEMA = JSON.parse(readFileSync(fileURLToPath(new URL('../server/band.schema.json', import.meta.url)), 'utf8'));
const SAID = { label: 'Own', mhz: 446.1, mode: 'nfm', parts: [{ from: 446, to: 446.2, name: 'PMR' }], plan: Array.from({ length: 16 }, (_, i) => ({ name: `PMR ${i}`, mhz: 446.00625 + i / 80 })), panels: ['channels', 'log'] };
const { protocols: PROTOCOLS } = JSON.parse(readFileSync(fileURLToPath(new URL('../server/protocols.json', import.meta.url)), 'utf8'));
const PLAN = JSON.parse(readFileSync(fileURLToPath(new URL('../server/allocations/cz.json', import.meta.url)), 'utf8'));
const EVERY_MODULATION = JSON.parse(readFileSync(new URL('../server/modulations.json', import.meta.url), 'utf8')).modulations;
// every channel of GSM in use at once, and a Wi-Fi sender as wide as its channel
const crowd = globalThis.WaveglassActivity.create();
const gsm = BAND_ROWS.find((b) => b.id === 'gsm-900');
const FULL = { freq: 947e6, rate: 20e6, fft: 4096, bins: 1024, floor: -90, simulated: true, peaks: [], db: Array.from({ length: 1024 }, (_, i) => -90 + (i % 10 < 7 ? 40 : 12)) };
const overlap = globalThis.WaveglassActivity.create();
const wifi = BAND_ROWS.find((b) => b.id === 'wi-fi-2-4-ghz');
const SENDER = { ...FULL, freq: 2437e6, db: Array.from({ length: 1024 }, (_, i) => -90 + (Math.abs(i - 512) < 450 ? 25 + (i % 5) : 0)) };
const EVERY_BAND = [...BAND_ROWS, ...globalThis.WaveglassAllocations.views(PLAN, 'cs', BAND_ROWS, kinds, PROTOCOLS)];
const TREE = globalThis.WaveglassTree.create(globalThis.WaveglassBandTree.source(PLAN, { lang: 'cs' }), { lang: 'cs' });
const BRANCHES = TREE.branches(EVERY_BAND);
const TREE_WORDS = { esc: (t) => t, row: (leaf) => globalThis.WaveglassBandList.rows([leaf.item], BAND_WORDS) };
const BAND_SIGNALS = Array.from({ length: 40 }, (_, i) => ({ hz: 94e6 + i * 2e5 }));

// The "map" panel placed on a real map, measured with a faked MapLibre, so the figure is the panel's
// own decide-what-changed cost, not the library's. Covered whole in test/map.test.mjs.
const mapEl = () => { const p = { style: {}, setAttribute() {}, classList: { toggle() {} } };
  return { classList: { add() {}, remove() {}, toggle: () => false, contains: () => false }, closest: () => null, style: {},
    setAttribute() {}, getAttribute() {}, addEventListener() {}, removeEventListener() {}, append() {},
    querySelector: () => p, set innerHTML(v) { void v; }, textContent: '' }; };
let mapMarkers = 0;
const mapMl = (() => {
  function MapBox() { const m = { on: () => m, addControl: () => m, addSource() {}, addLayer() {},
    getSource: () => undefined, setPaintProperty() {}, fitBounds() {}, resize() {} }; return m; }
  function Marker() { mapMarkers += 1; const k = { setLngLat: () => k, setPopup: () => k, addTo: () => k, remove() {} }; return k; }
  function Popup() { const p = { setHTML: () => p, on: () => p, remove() {} }; return p; }
  return { Map: MapBox, Marker, Popup, NavigationControl: class {}, LngLatBounds: class { extend() {} } };
})();
const mapKit = { node: () => mapEl(), reader: () => ({ value: (k, v) => `${v}`, order: (names) => names }), because: () => ({ root: mapEl(), set() {} }), ago: () => '' };
const mapWin = { WaveglassPanelKit: mapKit, WaveglassPanels: {}, matchMedia: () => ({ matches: false }), maplibregl: mapMl };
const mapDoc = { createElement: () => mapEl(), head: { append() {} }, documentElement: { lang: 'en' }, addEventListener() {}, removeEventListener() {} };
const EXPLORED = { WaveglassI18n: { say: String } };
new Function('window', readFileSync(fileURLToPath(new URL('../src/explorer.js', import.meta.url)), 'utf8'))(EXPLORED);
const EXPLORER = EXPLORED.WaveglassExplorer;
const DOCUMENTS = ['entities', 'radio'].map((explore) => ({ dataset: { explore } }));
new Function('window', 'document', 'location', 'requestAnimationFrame',
  readFileSync(fileURLToPath(new URL('../src/panels/map.js', import.meta.url)), 'utf8'))(
  mapWin, mapDoc, { pathname: '/app/', hash: '' }, (f) => f());
const mapPanel = mapWin.WaveglassPanels.map.make({ root: mapEl(), say: (s) => s, word: (s) => s, esc: (s) => s, tokens: () => ({ series: '#ef4444', muted: '#64748b' }),
  kinds: {}, protocol: () => ({ says: [] }), aircraft: { why: () => null, mend() {} } });
await new Promise((r) => setTimeout(r, 0)); // the (faked) library resolves: the map is made
const plane = (device, longitude) => ({ device,
  trend: [{ values: { latitude: 49, longitude } }, { values: { latitude: 50, longitude } }],
  values: { latitude: 50, longitude, altitude: 36000, speed: 450, track: 90, callsign: `SIM${device}`, id: device } });
const MAPFRAMES = [0, 1].map((n) => ({ devices: { devices: [plane(1, 13 + n), plane(2, 14 + n), plane(3, 15 + n)] } }));
mapPanel.paint({ frame: MAPFRAMES[0] });
if (mapMarkers !== 3) throw new Error('the benchmark must draw all three markers');

// The panel of devices in jsdom, a full table of them (native/devices.rs keeps 64), each saying something new.
const at = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const { protocols: RECORDS } = JSON.parse(readFileSync(at('server/protocols.json'), 'utf8'));
const { kinds: KINDS } = JSON.parse(readFileSync(at('server/kinds.json'), 'utf8'));
const dom = new JSDOM('<html lang="en"><main></main></html>').window;
for (const file of ['src/panels/kit.js', 'src/device-panel.js', 'src/recording.js', 'src/panels/devices.js']) new Function('window', 'document', readFileSync(at(file), 'utf8'))(dom, dom.document);
const devicesPanel = dom.WaveglassPanels.devices.make({ root: dom.document.querySelector('main'), say: (s, ...v) => s + v, word: (s) => s, listen() {}, kinds: KINDS, aircraft: { sent: () => true, why: () => null, mend() {} },
  reading: dom.WaveglassReading({}), protocol: (id) => ({ title: id, href: '#', panel: [], range: () => [0, 1], says: RECORDS.find((p) => p.id === id).fields.map((f) => f.name).filter((n) => n && !KINDS[n].personal) }) });
const TABLES = [0, 1].map((n) => ({ now: 1e12 + n * 1000, frame: { devices: { bursts: 64 + n, read: 64, devices: Array.from({ length: 64 }, (_, i) => ({ device: i, protocol: 'mode-s', hz: 1090e6,
  level_db: -40 - n, snr_db: null, last: 1e9, readings: 5 + n, values: { callsign: `SIM${i}`, altitude: 30000 + n * 25, speed: 400, track: 90 } })) } } }));
devicesPanel.paint(TABLES[0]);
if (dom.document.querySelectorAll('li').length !== 64) throw new Error('the benchmark must list all the devices');
const carrier = globalThis.WaveglassCarrier;
const aircraft = globalThis.WaveglassAircraft;
const AIRCRAFT = RECORDS.find((p) => p.id === 'mode-s');
const DEVICE_RADIOS = RECORDS.map((p) => p.radio);
const ADSB = BAND_ROWS.find((b) => b.id === 'ads-b');
const NARROW = { rates: [1.2e6, 1.6e6, 2e6, 2.4e6], rate: 2.4e6, freq: [24e6, 1766e6] };

export const FIGURES = [
  // each click on a band and each move of the dial into another
  { module: 'src/band-gain.js', name: 'the gain of a band', bound: 50000, run: (i) => { sink += globalThis.WaveglassBandGain.change({ band: ADSB, stages: STAGES, now: { lna: 24, vga: i % 62 }, kept: null }).gains.vga; }, rounds: 20000 },
  // each frame, ten a second, with a full table
  { module: 'src/aircraft.js', name: 'who is still there', bound: 500000, run: (i) => { sink += aircraft.present({ t: 1e9 + 59 + (i % 3), devices: TABLES[0].frame.devices }, RECORDS).devices.length; }, rounds: 2000 },
  { module: 'src/aircraft.js', name: 'why there is none', bound: 100000, run: (i) => { sink += aircraft.why({ devices: null, rate: 2.4e6, freq: 1091e6 + i }, AIRCRAFT, NARROW).text.length; }, rounds: 20000 },
  // each click on a band, and each frame of a radio of this page
  { module: 'src/carrier.js', name: 'a band placed', bound: 15000, run: (i) => { sink += carrier.place({ freq: 1092e6 + i, listen: 1090e6 }, ADSB, DEVICE_RADIOS, NARROW).freq; }, rounds: 20000 },
  { module: 'src/carrier.js', name: 'what a band lacks', bound: 2000, run: (i) => { sink += carrier.needs(DEVICE_RADIOS, 2.4e6, 1091e6 + (i % 1000)).hz; }, rounds: 20000 },
  // about three times a second while the panel is open
  { module: 'src/panels/devices.js', name: 'sixty-four devices painted', bound: 500e6, run: (i) => { devicesPanel.paint(TABLES[i & 1]); sink += 1; }, rounds: 20 },
  // each drag of the width, 60 a second
  { module: 'src/profiles.js', name: 'a request resolved', bound: 5e6, run: () => { sink += receivers.choose(null, { mode: 'nfm', width: 9000 }, { rate: 8e6, offset: 1e5, target: 'wasm' }).plan.nodes.length; }, rounds: 200 },
  // each paint of a station
  { module: 'src/profiles.js', name: 'a receiver looked up', bound: 5000, run: (i) => { sink += kinds.get(i % 2 ? 'wfm' : 'am').label.length; } },
  // once a package
  { module: 'src/profiles.js', name: 'a package put in', bound: 100e6, run: () => receivers.install(PACKAGE), rounds: 10 },
  // each change of the frequency
  { module: 'src/allocations.js', name: 'what one frequency is for', bound: 200000, run: (i) => { sink += globalThis.WaveglassAllocations.ask(PLAN, 1e6 + (i * 7919e3) % 5.9e9, 6250).uses.length; }, rounds: 5000 },
  // each frame, a few times
  { module: 'src/modules.js', name: 'the module of a frequency', bound: 500000, run: (i) => { sink += globalThis.WaveglassModules.resolve(EVERY_BAND, { freq: 1e6 + (i * 7919e3) % 5.9e9, listen: 0, rate: 8e6 }).by.length; }, rounds: 5000 },
  { module: 'src/auto-receiver.js', name: 'whether the receiver changes with the band', bound: 20000, run: (i) => { const at = { hand: false, now: 'nfm', band: EVERY_BAND[i % EVERY_BAND.length] }; sink += (globalThis.WaveglassAutoReceiver.next(at, kinds) || '').length + globalThis.WaveglassAutoReceiver.silent(at, kinds); }, rounds: 50000 },
  // each tuning of the radio
  // fifty times a second while somebody records
  { module: 'src/whole.js', name: 'a block of a recording', bound: 100000, run: (i) => { if (!(i % 3000)) recording = globalThis.WaveglassWhole({ rate: 48000, channels: 2, write: (f) => { sink += f.length; } }); recording.take(BLOCK_OF_SOUND, { run: 1, count: 960, first: (i % 3000) * 960, at: 0 }); } },
  { module: 'src/listening-again.js', name: 'what a tuning is to the sound', bound: 5000, run: (i) => { sink += globalThis.WaveglassListeningAgain.next({ waits: 99.1e6, plays: false, own: false, moved: true, was: 0, now: i % 2 ? 99.1e6 : 0, hears: i % 2 > 0 }).waits; } },
  { module: 'src/modulations.js', name: 'the menu of every modulation', bound: 5000000, run: () => { sink += globalThis.WaveglassModulations.menu(EVERY_MODULATION, kinds, { esc: String, word: String, say: String }).length; }, rounds: 200 },
  // twice a second
  { module: 'src/band-path.js', name: 'the steps to the view', bound: 100000, run: (i) => { sink += globalThis.WaveglassBandPath.steps({ hz: 121.5e6 + i, by: 'channel', name: 'Emergency', band: BAND_ROWS[2], receiver: 'AM', own: '', hears: true, decoders: ['Mode S'], panels: ['Activity', 'Log'], open: 'Log' }, { say: (t) => t, word: (t) => t }).length; }, rounds: 5000 },
  // each time a script is applied
  { module: 'src/bands.js', name: 'a script\'s answer held against the contract and filled in', bound: 200000, run: () => { sink += globalThis.WaveglassBands.check(SAID, BAND_SCHEMA).length + globalThis.WaveglassBands.complete('own', SAID, kinds).panels.length; }, rounds: 5000 },
  // each press of New module
  { module: 'src/band-editor.js', name: 'a script to start from, and its id', bound: 100000, run: (i) => { sink += globalThis.WaveglassBandEditor.template({ hz: 1e8 + i, mode: 'nfm', label: 'My module' }).length + globalThis.WaveglassBandEditor.idOf(`Stanice ${i}`).length; }, rounds: 20000 },
  // once, as the page starts
  { module: 'src/allocations.js', name: 'a view for every band of the plan', bound: 60e6, run: () => { sink += globalThis.WaveglassAllocations.views(PLAN, 'en', BAND_ROWS, kinds, PROTOCOLS).length; }, rounds: 20 },
  // each frame, thirty a second at most: every band asked what is heard in it
  { module: 'src/band-list.js', name: 'the signals of every band', bound: 100000, run: (i) => { for (const b of BAND_ROWS) sink += globalThis.WaveglassBandList.heard(b, BAND_SIGNALS, { freq: 98e6 + i, rate: 8e6 }) || 0; }, rounds: 5000 },
  // once a radio is chosen
  { module: 'src/activity.js', name: 'a frame of a full GSM band', bound: 12e6, rounds: 100, run: () => crowd.read(FULL, gsm, []) },
  { module: 'src/activity.js', name: 'its channels told, with their share of the time', bound: 6e6, rounds: 100, run: () => { sink += crowd.channels().length; } },
  { module: 'src/activity.js', name: 'a frame with a Wi-Fi sender', bound: 6e6, rounds: 100, run: () => overlap.read(SENDER, wifi, []) },
  // each tuning: the form filled and the address written
  { module: 'src/typed.js', name: 'a frequency shown and read', bound: 25000, run: (i) => { sink += globalThis.WaveglassTyped.frequency(globalThis.WaveglassTyped.shown(446006250 + i)); } },
  { module: 'src/tree.js', name: 'the tree of every band', bound: 20e6, run: () => { sink += TREE.branches(EVERY_BAND).length; }, rounds: 50 },
  { module: 'src/tree.js', name: 'the tree drawn', bound: 20e6, run: () => { sink += globalThis.WaveglassTree.html(BRANCHES, TREE_WORDS).length; }, rounds: 100 },
  { module: 'src/tree.js', name: 'a search as it is typed', bound: 20e6, run: () => { sink += TREE.search(EVERY_BAND, 'letectvi 124').length; }, rounds: 50 },
  { module: 'src/band-tree.js', name: 'the signals under every branch', bound: 2e6, run: (i) => { for (const n of BRANCHES) sink += globalThis.WaveglassBandTree.heard(n.items, BAND_SIGNALS, { freq: 98e6 + i, rate: 8e6 }) || 0; }, rounds: 500 },
  { module: 'src/band-list.js', name: 'the list of bands drawn', bound: 500000, run: () => { sink += globalThis.WaveglassBandList.rows(BAND_ROWS, BAND_WORDS).length; }, rounds: 2000 },
  // each move of the pointer, 120 a second
  { module: 'src/remote-keys.js', name: 'one radio credential decision', bound: 500,
    run: (i) => {
      sink += globalThis.WaveglassRemoteKeys.after('A', {
        latest: 2, ticket: i % 3, candidate: 'B', verified: !!(i & 1), forget: !!(i & 2),
      }).length;
    } },
  { module: 'src/pan.js', name: 'the latest tuning echo', bound: 500,
    run: (i) => { sink += pan.accepted(i, i - (i & 1), 90200000, 89600000); } },
  { module: 'src/pan.js', name: 'a move along the band', bound: 500, run: (i) => { sink += pan.along({ centre: 99e6 + i * 10, rate: 2400000, listen: 99200000, lo: 24e6, hi: 1766e6, step: 100000, guard: 150000, dir: 1 }).freq; } },
  { module: 'src/pan.js', name: 'a move inside a zoom', bound: 500, run: (i) => { sink += pan.inZoom([20, 60], (i % 100) / 100).rest; } },
  // each frame, 30 a second
  { module: 'src/keep-up.js', name: 'a frame heard', bound: 2000, run: (i) => { paced.hear({ between: i % 3 !== 0 }); } },
  { module: 'src/rows.js', name: 'the rows of a frame', bound: 500, run: (i) => { sink += wall.of(1.7667e9 + i * 0.0334); } },
  // each level of each frame, 1024 of them; and a change of theme
  { module: 'src/ramp.js', name: 'the colours of a row', bound: 200e3, run: (i) => { for (let k = 0; k < 1024; k++) sink += WaveglassRamp.step(-90 + (k % 60), -80 - (i % 3)); }, rounds: 2000 },
  { module: 'src/ramp.js', name: 'the table of a theme', bound: 500e3, run: () => { sink += WaveglassRamp.table(WaveglassRamp.RAMPS.dark)[700]; }, rounds: 500 },
  // each 128 samples of sound, 375 a second, on the audio thread
  { module: 'src/cushion.js', name: 'a block of audio', bound: 500, run: (i) => { sink += hand.excess(i % 60000); if (hand.ready(i % 60000)) hand.played(128); if (i % 997 === 0) hand.dry(); } },
  // each choice of the listener
  { module: 'src/sound-delay.js', name: 'another delay chosen', bound: 20000, run: (i) => { chosen = i % 2 ? 'short' : 'steady'; toldOfDelay(); sink += delay.depth().least; } },
  // once a search
  { module: 'src/auto-gain.js', name: 'the levels of two stages', bound: 60000, run: () => { sink += gain.levels(STAGES).length; }, rounds: 2000 },
  // once an attempt to reach a radio, twelve seconds apart
  { module: 'src/patience.js', name: 'the pause before the next call', bound: 500, run: (i) => { sink += patience.pause(i % 9, i % 1000); } },
  // each look, 10 a second, and what the open panel asks once a second
  { module: 'src/survey.js', name: 'a look remembered', bound: 10e6, run: () => memory.see(LOOK), rounds: 100 },
  { module: 'src/survey.js', name: 'the signals of a band', bound: 20e6, run: () => { sink += memory.ask('emissions', { limit: 100 }).emissions.length; }, rounds: 50 },
  // each change of the Flipper's screen, some 20 a second
  { module: 'src/flipper/wire.js', name: 'a frame of the screen read', bound: 100000, run: () => { sink += wire.framer()(SCREEN).length; }, rounds: 2000 },
  // once a file
  { module: 'src/flipper/air.js', name: 'what a recording says of itself', bound: 100000, run: () => { sink += air(null).facts(RECORDING).mhz; }, rounds: 2000 },
  // each request, the model's own answer included
  { module: 'src/flipper/link.js', name: 'route a reply among screen frames', bound: 500,
    run: (i) => { sink += open.route(i % 3 ? 22 : 4, i % 4, 1).length; } },
  { module: 'src/flipper/view.js', name: 'decide whether to reopen a port', bound: 500,
    run: (i) => { sink += Number(view.retry(i % 4 + 1, i % 2 === 0, true, 'NetworkError')); } },
  { module: 'src/flipper/link.js', name: 'open, ping, inspect and release a simulated USB port',
    bound: 5e6, rounds: 50, run: async () => {
      const { port } = globalThis.fakeFlipper();
      await port.open({ baudRate: 230400 });
      const session = await open(port);
      sink += (await session.info()).firmware_version.length;
      await session.close();
      await port.close();
    } },
  { module: 'src/flipper/link.js', name: 'a request and its answer', bound: 2000000, run: async () => { sink += (await link.power()).charge_level.length; }, rounds: 200 },
  // each row of the list, ten times a second
  { module: 'src/even-row.js', name: 'a row of 16 among 24 lines', rounds: 500, bound: 2e7, run: () => { sink += globalThis.WaveglassEvenRow.find(SORTED, 2930, [12500, 25000, 100000]).at.length; } },
  { module: 'src/even-row.js', name: 'no row among 42 lines at random', rounds: 200, bound: 2e7, run: () => { sink += globalThis.WaveglassEvenRow.find(RANDOM, 2441, [10000, 12500, 25000, 100000]) ? 1 : 0; } },
  { module: 'src/interference.js', name: 'a look at 24 lines, 16 of them a row', rounds: 2000, bound: 4e6, run: () => { LINES.read(EVEN, LOOKED); sink += LINES.rows().length; } },
  { module: 'src/steady.js', name: 'may a row go', bound: 2000, run: (i) => { sink += steady.gone(i % 40, 100) ? 1 : 0; } },
  // each 20 ms of sound
  { module: 'src/hush.js', name: 'a block let through', bound: 20000, run: () => { sink += hush.pass(SOUND)[0]; } },
  // 85 ms of stereo sound while it is recorded as FLAC
  { module: 'src/flac.js', name: 'a block of 4096 frames packed', bound: 20000000, run: () => { sink += globalThis.WaveglassFlac({ rate: 48000, channels: 2 }).write(SPEECH)[0].length; }, rounds: 40 },
  // once a recording
  { module: 'src/recorder.js', name: 'the head of a WAV', bound: 50000, run: (i) => { sink += recorder.wavHead({ n: i * 4, rate: 48000, channels: 2, bits: 16 }).byteLength; }, rounds: 20000 },
  // once a page
  { module: 'src/clip.js', name: 'the recorder made ready', bound: 200000, run: () => { sink += globalThis.WaveglassClip(CLIP) ? 1 : 0; }, rounds: 200 },
  // three times a second while the board of stations is open
  { module: 'src/order.js', name: 'forty stations put in order', bound: 1000000, run: () => { sink += order.arrange(AIR, 'name').length; }, rounds: 500 },
  // once a page
  // each step of a slider: the wave asked for, computed and made into a drawing
  { module: 'src/wave.js', name: 'the wave of AIS, computed and laid out', bound: 60e6, run: () => { sink += wave.option(wave.ask(waves, GMSK, 40), DRAWN, { colours: ['a', 'b', 'c'] }, { width: 900, height: 576 }).series.length; }, rounds: 40 },
  // once an attempt to reach a radio, twelve seconds apart
  { module: 'src/patience.js', name: 'the pause before the next call', bound: 500, run: (i) => { sink += patience.pause(i % 9, i % 1000); } },
  // each frame of a device's screen, ten a second at most
  { module: 'src/gear/face.js', name: 'a frame drawn', bound: 5000000, run: () => { shownFace.draw(BITS); sink += 1; }, rounds: 200 },
  // each frame that leaves for a guest, four a second
  { module: 'src/gear/room.js', name: 'a frame signed, sealed and opened', bound: 10000000, run: async () => { sink += (await sealed.open('host', await sealed.close('host', FRAME, VOICE))).what.screen.length; }, rounds: 200 },
  // each wish of a guest, from the word that brings it to the owner's
  { module: 'src/gear/room.js', name: 'a wish shown, looked at and confirmed', bound: 20000, run: (i) => { const w = wishes.add({ guest: 'g', d: 'a', key: 'ok', until: i + 1, over: 1 }); wishes.stand(w.id); sink += wishes.take(w.id, i).id; }, rounds: 5000 },
  // each press of a guest that is made at once
  { module: 'src/gear/room.js', name: 'a press taken into the line and out of it', bound: 20000, run: () => { made += 1; presses.sent({ guest: 'g', d: 'a', key: 'ok', n: made, at: 0, miss: 0, turn: made, era: presses.era() }, 0); sink += presses.next(0).w.n; }, rounds: 5000 },
  // once a page
  { module: 'src/gear/share.js', name: 'the sharing made ready', bound: 500000, run: () => { sink += globalThis.WaveglassShare(SHARING).acts({ phase: 'idle' }).length; }, rounds: 500 },
  { module: 'src/flipper/view.js', name: 'the driver made ready', bound: 200000, run: () => { handheld.make(PANE); sink += 1; }, rounds: 2000 },
  // each frame of the spectrum, ten a second, and each second of the clock
  { module: 'src/gear/state.js', name: 'a second of twenty devices', bound: 100000, run: () => { sink += gear.next(KNOWN, { type: 'tick' }).devices.length; }, rounds: 5000 },
  // each move of a slider
  { module: 'src/gear/params.js', name: 'a value put on its step', bound: 5000, run: (i) => { sink += params.snap(GAIN, (i % 700) / 10); } },
  // each change of a device
  { module: 'src/gear/page.js', name: 'the picture of twenty devices', bound: 500000, run: () => { sink += list.picture().groups.length; }, rounds: 2000 },
  // each time something is plugged in
  { module: 'src/gear/local.js', name: 'the devices of this computer read', bound: 500000, run: () => here.refresh(), rounds: 2000 },
  // each choice of a type
  { module: 'src/gear/types.js', name: 'the types, their ways and their settings', bound: 500000, run: () => { for (const t of types.all({ shipped: SHIPPED })) sink += types.settings(t, types.first(types.ways(t, WHERE))).length; }, rounds: 2000 },
  // once a page
  { module: 'src/gear/own.js', name: 'twenty drivers of one\'s own read and checked', bound: 500e6, run: () => mine.read(), rounds: 3 },
  // once a page
  { module: 'src/setup-model.js', name: 'an id beside 32 radios', bound: 60000, run: () => { sink += model.idOf('Attic', TAKEN).length; }, rounds: 2000 },
  { module: 'src/setup-model.js', name: 'an import of 32 radios told', bound: 6e6, run: () => { sink += model.plan(RADIOS, RADIOS).length; }, rounds: 50 },
  // each choice of a kind of job, and each change in its form
  { module: 'src/job-model.js', name: 'the settings of every kind of job, and one written', bound: 2e6, run: () => { for (const k of JOBS.spec.kinds) sink += jobModel.write(k, jobModel.fields(k, JOBS), (d) => d.default, null).kind.length; }, rounds: 300 },
  { module: 'src/watch.js', name: 'a frame of 40 peaks taken', bound: 200000, run: () => watch.take(BAND), rounds: 2000 },
  // each move of a control in an article; a page redraws within a frame or two
  { module: 'src/labs/kit.js', name: 'a spectrum of 1024 samples', bound: 5e6, run: () => { sink += globalThis.WaveglassLabKit.spectrum(TONE, TONE)[1]; }, rounds: 50 },
  ...[['src/labs/sides.js', 20e6], ['src/labs/held.js', 20e6], ['src/labs/watts.js', 20e6], ['src/labs/offset.js', 20e6], ['src/labs/mirror.js', 20e6], ['src/labs/skip.js', 20e6], ['src/labs/tenth.js', 20e6], ['src/labs/whip.js', 20e6], ['src/labs/rounds.js', 20e6], ['src/labs/shelf.js', 20e6],
    ['src/labs/instant.js', 20e6], ['src/labs/turning.js', 60e6], ['src/labs/sector.js', 200e6], ['src/labs/naming.js', 5e6], ['src/labs/sequence.js', 20e6],
    ['src/labs/lattice.js', 60e6], ['src/labs/weakbit.js', 20e6], ['src/labs/rings.js', 20e6], ['src/labs/resting.js', 60e6], ['src/labs/squeeze.js', 20e6],
    ['src/labs/steps.js', 40e6], ['src/labs/stumble.js', 5e6], ['src/labs/passage.js', 60e6], ['src/labs/untwist.js', 5e6],
    ['src/labs/modesplace.js', 20e6], ['src/labs/modesparity.js', 20e6], ['src/labs/modeswave.js', 400e6], ['src/labs/nexusrange.js', 10e6], ['src/labs/nexusair.js', 10e6], ['src/labs/nexusword.js', 5e6], ['src/labs/htpcounter.js', 5e6], ['src/labs/htpguard.js', 20e6], ['src/labs/htpcut.js', 100e6], ['src/labs/htneighbours.js', 10e6], ['src/labs/htpilot.js', 5e6], ['src/labs/htword.js', 5e6], ['src/labs/evtwins.js', 60e6], ['src/labs/evrepeat.js', 20e6], ['src/labs/evword.js', 400e6], ['src/labs/deemphasis.js', 10e6], ['src/labs/folding.js', 20e6], ['src/labs/budget.js', 20e6], ['src/labs/ways.js', 5e6], ['src/labs/voice.js', 100e6], ['src/labs/carrier.js', 100e6], ['src/labs/treble.js', 10e6], ['src/labs/bargain.js', 20e6], ['src/labs/lock.js', 60e6], ['src/labs/share.js', 10e6], ['src/labs/block.js', 60e6], ['src/labs/letters.js', 20e6], ['src/labs/hush.js', 60e6], ['src/labs/breath.js', 60e6], ['src/labs/images.js', 20e6], ['src/labs/ratio.js', 10e6], ['src/labs/turn.js', 5e6], ['src/labs/echo.js', 20e6], ['src/labs/cut.js', 20e6], ['src/labs/width.js', 400e6], ['src/labs/stages.js', 5e6], ['src/labs/mixer.js', 60e6], ['src/labs/drift.js', 200e6], ['src/labs/butterfly.js', 5e6], ['src/labs/patience.js', 200e6], ['src/labs/shades.js', 5e6], ['src/labs/dwell.js', 200e6], ['src/labs/taper.js', 10e6], ['src/labs/between.js', 10e6], ['src/labs/glimpse.js', 20e6], ['src/labs/alarm.js', 60e6], ['src/labs/calls.js', 10e6], ['src/labs/headroom.js', 400e6], ['src/labs/cascade.js', 10e6], ['src/labs/recall.js', 60e6], ['src/labs/uplink.js', 10e6], ['src/labs/readers.js', 50e6], ['src/labs/cushion.js', 60e6], ['src/labs/leakage.js', 30e6], ['src/labs/sampling.js', 10e6], ['src/labs/stereo.js', 5e6], ['src/labs/threshold.js', 100e6], ['src/labs/horizon.js', 100e6], ['src/labs/parcel.js', 100e6], ['src/labs/fit.js', 100e6], ['src/labs/rival.js', 100e6], ['src/labs/pair.js', 100e6], ['src/labs/hollow.js', 100e6], ['src/labs/guise.js', 100e6], ['src/labs/rhythm.js', 100e6]]
    .map(([module, bound]) => { const lab = labs[module.slice(9, -3)]; return { module, name: 'the lab run once', bound, run: () => { sink += Object.keys(lab.run(settings(lab)).out).length; }, rounds: 10 }; }),
  { module: 'src/explorer.js', name: 'the document an address names', bound: 50000, run: () => { sink += EXPLORER.chosen(DOCUMENTS, '?api=radio').dataset.explore.length; }, rounds: 20000 },
  { module: 'src/arrived.js', name: 'the parts shown', bound: 500, run: () => arrived({ getElementById: () => shown }) },
  // each new frame placed on the map, some three a second
  { module: 'src/panels/map.js', name: 'a paint placed on the map', bound: 200000, run: (i) => { mapPanel.paint({ frame: MAPFRAMES[i & 1] }); sink += 1; }, rounds: 2000 },
];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const { module, name, bound, run, rounds = ROUNDS } of FIGURES) await figure(`${module}: ${name}`, bound, run, { rounds });
  if (!Number.isFinite(sink)) throw new Error('nothing was computed');
  judged();
}

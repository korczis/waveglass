// The panel of devices heard (src/panels/devices.js) in jsdom: its rows, their order, and what it says
// where there are none. The same panel in a real browser: test/e2e.cjs and test/aircraft.cjs.
// Run: node --test test/devices-panel.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/band-list.js';
import '../src/carrier.js';
import '../src/aircraft.js';

const { window } = new JSDOM('<html lang="en"><main></main></html>');
Object.assign(globalThis, { window, document: window.document });
window.WaveglassCarrier = globalThis.WaveglassCarrier;
await import('../src/panels/kit.js');
await import('../src/device-panel.js');
await import('../src/recording.js');
await import('../src/panels/devices.js');
await import('../src/band-view.js');

const json = (file) => JSON.parse(readFileSync(new URL(`../server/${file}`, import.meta.url), 'utf8'));
const { protocols } = json('protocols.json');
const { kinds } = json('kinds.json');
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const says = (id) => protocols.find((p) => p.id === id).fields.map((f) => f.name).filter((n) => n && !kinds[n].personal);
const NOW = 1e12;
const one = (more) => ({ device: 1, protocol: 'nexus-th', values: { temperature: 21.5, humidity: 40, battery_ok: true, channel: 2 }, hz: 433.92e6, level_db: -40.4, snr_db: 18.6, last: NOW / 1000 - 12, readings: 3, ...more });

function panel(recorded = async () => ({})) {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const heard = [];
  let mended = 0;
  const record = protocols.find((r) => r.id === 'mode-s');
  const aircraft = { sent: (band) => band.id === 'ads-b', why: (frame) => globalThis.WaveglassAircraft.why(frame, record, { rates: [2.4e6], freq: [24e6, 1766e6] }), mend: () => { mended += 1; } };
  const p = window.WaveglassPanels.devices.make({ root, say, word: (w) => w, heard: (t) => t, listen: (hz) => heard.push(hz), kinds, reading: window.WaveglassReading({ recorded }),
    protocol: (id) => (id === 'mine' ? { title: 'my own', says: ['temperature'], panel: [], range: () => [0, 1] }
      : { title: `the ${id}`, href: `https://example.org/${id}`, says: says(id), panel: [], range: () => [0, 1] }), aircraft });
  const paint = (devices, more = {}, band = { id: '' }) => p.paint({ now: NOW, band, frame: { devices, ...more } });
  const [list, empty, open, missed, sum] = root.children;
  return { heard, open, missed, paint, list, empty, sum, mended: () => mended, said: (el, kind) => el.querySelector(`dd[data-kind="${kind}"]`).textContent };
}
const report = (devices, more = {}) => ({ bursts: 9, read: 4, devices, ...more });

test('a device is a row: what it said with its units, its level, its age and its place on the dial', () => {
  const { heard, paint, list, empty, sum, said } = panel();
  assert.equal(window.WaveglassPanels.devices.title(say), 'Devices');
  paint(report([one()]));
  const [row] = list.children;
  assert.equal(row.querySelector('a').textContent, 'the nexus-th · device 1');
  assert.equal(row.querySelector('a').href, 'https://example.org/nexus-th');
  assert.deepEqual([said(row, 'temperature'), said(row, 'battery_ok')], [`21.5 ${kinds.temperature.unit}`, 'good']);
  assert.match(row.textContent, /\+19 dB · readings: 3/);
  assert.match(row.textContent, /12 s ago/);
  row.querySelector('button').click();
  assert.deepEqual(heard, [433.92e6]);
  assert.ok(empty.classList.contains('hidden'));
  assert.equal(sum.textContent, 'Bursts heard: 9, read: 4');
  paint(report([one({ values: { battery_ok: false } })], { gaps: 2 }));
  assert.deepEqual([said(row, 'temperature'), said(row, 'battery_ok')], ['–', 'low'], 'the row stays, and what is not said is a dash');
  assert.match(sum.textContent, /samples lost 2 times/);
});

test('an aircraft is named by its flight, and what it can say stands in the order of the kinds', () => {
  const { paint, list, said } = panel();
  paint(report([one({ protocol: 'mode-s', values: { callsign: 'SIM101', altitude: 36000 }, hz: 1090e6, snr_db: null })]));
  const [row] = list.children;
  assert.equal(row.querySelector('a').textContent, 'SIM101 · device 1');
  assert.deepEqual([said(row, 'callsign'), said(row, 'altitude')], ['SIM101', `36,000 ${kinds.altitude.unit}`]);
  assert.match(row.textContent, /-40 dBFS · readings: 3/);
  const order = [...row.querySelectorAll('dd')].map((d) => kinds[d.dataset.kind].order);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('after a retune the first aircraft takes no row of the first sensor, which has the same number', () => {
  const { list, paint } = panel();
  paint(report([one()]));
  paint(report([one({ protocol: 'mode-s', values: { callsign: 'SIM101', altitude: 36000 }, hz: 1090e6 })]));
  assert.deepEqual([...list.querySelectorAll('dd')].map((x) => x.dataset.kind).sort(), says('mode-s').sort());
  assert.equal(list.querySelector('a').href, 'https://example.org/mode-s');
  assert.match(list.textContent, /36,000 ft/);
});

test('an empty list says why: nothing yet, a centre or a rate that does not suit, no such band, or a silent radio', () => {
  const { paint, empty, sum } = panel();
  const why = (devices, more) => { paint(devices, more); assert.ok(!empty.classList.contains('hidden')); assert.ok(empty.querySelector('button').classList.contains('hidden'), 'nothing to press'); return empty.firstChild.textContent; };
  assert.match(why(report([])), /^No device was heard yet/);
  const need = (rate, freq) => ({ devices_need: globalThis.WaveglassCarrier.needs(protocols.map((p) => p.radio), rate, freq) });
  assert.match(why(null, need(2.4e6, 1091.01e6)), /1090 MHz .* between 1089\.8 and 1090\.2 MHz/);
  assert.match(why(null, need(1.2e6, 1090e6)), /sample rate: choose one from 2 to 10 MS\/s/);
  assert.match(why(null, need(2.4e6, 98e6)), /^No device of a known protocol sends in this span/);
  assert.match(why(undefined), /does not say what devices it hears/);
  assert.equal(sum.textContent, '');
});

test('in a band of aircraft the list gives their reason, and a button where a tune puts it right', () => {
  const { paint, empty, mended } = panel();
  const adsb = { id: 'ads-b' };
  const button = empty.querySelector('button');
  paint(report([]), { freq: 1091e6, rate: 2.4e6 }, adsb); // an older program: it reads nothing there and does not say so
  assert.equal(empty.dataset.why, 'centre');
  assert.match(empty.firstChild.textContent, /tune between 1089\.8 and 1090\.2 MHz/);
  assert.ok(!button.classList.contains('hidden'));
  button.click();
  assert.equal(mended(), 1);
  paint(undefined, { freq: 1090e6, rate: 2.4e6 }, adsb);
  assert.deepEqual([empty.dataset.why, button.classList.contains('hidden')], ['old', true]);
  paint(report([]), { freq: 1090e6, rate: 2.4e6 }, adsb);
  assert.equal(empty.dataset.why, 'quiet');
  paint(report([one({ protocol: 'mode-s', values: {} })]), { freq: 1090e6, rate: 2.4e6 }, adsb);
  assert.ok(empty.classList.contains('hidden'), 'one is heard: the list speaks');
});

test('what nobody read is told by its shape and a guess, apart from the devices, and what fits two is named as open', () => {
  const { paint, list, open, missed, sum, heard } = panel();
  const burst = (more) => ({ burst: 1, at: NOW / 1000 - 3, hz: 433.9e6, snr_db: 12.4, count: 2, pulses: 36, on_us: [500], off_us: [1000, 2000], keying: 'distance', looks_like: [{ protocol: 'nexus-th' }, { protocol: 'mine' }], ...more });
  paint(report([], { ambiguous: 1, lost: 4, unsure: [{ at: 1, hz: 433.92e6, protocols: ['nexus-th', 'rubicson'] }],
    unread: [burst(), burst({ burst: 2, on_us: [], keying: null, looks_like: [] })] }));
  assert.equal(list.children.length, 0, 'a guess is no device');
  assert.match(open.textContent, /the nexus-th \/ the rubicson\. All of them match/);
  const [guessed, unlike] = missed.querySelectorAll('[role="listitem"]');
  assert.match(guessed.textContent, /36 pulses of 500 µs, gaps of 1000, 2000 µs · a bit is told by the gap/);
  assert.match(guessed.textContent, /A guess, looks like: the nexus-th, my own/);
  assert.deepEqual([...guessed.querySelectorAll('a')].map((a) => a.href), ['https://example.org/nexus-th'], "one's own has no page");
  assert.match(unlike.textContent, /pulses of – µs.*It looks like no protocol known here/);
  guessed.querySelector('button').click();
  assert.deepEqual(heard, [433.9e6]);
  assert.match(sum.textContent, /open: 1.*blocks lost: 4/);
  paint(report([])); // an older server says nothing of them
  assert.deepEqual([missed.classList.contains('hidden'), open.children.length], [true, 0]);
  // a protocol of one's own has no page to lead to
  paint(report([one({ protocol: 'mine', integrity: 'passed' })]));
  assert.equal(list.querySelector('a').hasAttribute('href'), false);
  assert.match(list.textContent, /check holds/);
});

test('a recording from a file is read under the list, with its values named as the devices are', async () => {
  const { missed } = panel(async () => ({ status: 'valid', layers: ['iq'], report: { unsure: [], devices: [{ protocol: 'mine', values: { humidity: 40, temperature: 21.5, blip: 3 } }] } }));
  const file = missed.parentElement.querySelector('[name="file"]');
  Object.defineProperty(file, 'files', { value: [{ size: 3, name: 'x.cu8', arrayBuffer: async () => new ArrayBuffer(3) }] });
  file.dispatchEvent(new window.Event('change', { bubbles: true }));
  for (let i = 0; i < 4; i += 1) await new Promise((ok) => { setImmediate(ok); });
  const reading = missed.parentElement.querySelector('[data-reading]');
  assert.equal(reading.querySelector('a').hasAttribute('href'), false, "one's own protocol has no page");
  assert.deepEqual([...reading.querySelectorAll('dt')].map((e) => e.textContent), [kinds.temperature.label, kinds.humidity.label, 'blip']);
});

test('a panel made after a file was read shows its values, as the one before it did', async () => {
  const reading = window.WaveglassReading({ recorded: async () => ({ status: 'valid', layers: ['iq'], report: { unsure: [], devices: [{ protocol: 'mine', values: { humidity: 40, temperature: 21.5 } }] } }) });
  await reading.read({ size: 3, name: 'x.cu8' }, {});
  const root = document.createElement('div');
  window.WaveglassPanels.devices.make({ root, say, word: (w) => w, heard: (t) => t, listen() {}, kinds, reading, protocol: (id) => ({ title: id }), aircraft: { mend() {} } });
  assert.deepEqual([...root.querySelectorAll('[data-reading] dt')].map((e) => e.textContent), [kinds.temperature.label, kinds.humidity.label]);
});

test('the dial moves into another band while a file is read: the reading goes on, and every new panel shows and stops it', async () => {
  document.body.innerHTML = '<h2 id="band-title"></h2><button id="btn-band-edit"></button><div id="band-tabs"></div><div id="band-panels"></div><div id="now-playing"></div>';
  Object.assign(window, { WaveglassActivity: { create: () => ({}) }, WaveglassCards: { c: { make: () => ({}) } } });
  window.WaveglassPanels.other = { title: () => 'Other', make: () => ({}) };
  const runs = [];
  const reading = window.WaveglassReading({ recorded: (file, said, how) => new Promise((done) => { runs.push({ how, done }); }) });
  const view = window.WaveglassBandView({ $: (id) => document.getElementById(id), board: { get: () => ({}), set() {} }, say, word: (w) => w, tools: { heard: (t) => t, listen() {}, kinds, reading, protocol: () => ({}), aircraft: { mend() {} } } });
  const show = (id, panels) => view.show({ id, label: id, card: 'c', panels });
  const bars = () => [...document.querySelectorAll('[data-reads]')].filter((e) => !e.classList.contains('hidden')).map((e) => e.querySelector('[data-share]').textContent);
  show('ism', ['devices', 'other']);
  const field = document.querySelector('[name="file"]');
  Object.defineProperty(field, 'files', { value: [{ name: 'hours.cu8', size: 1e10 }] });
  field.dispatchEvent(new window.Event('change', { bubbles: true }));
  runs[0].how.shares(0.2);
  show('air', ['devices']);
  assert.deepEqual([runs.length, runs[0].how.signal.aborted, bars()], [1, false, ['20 % read']], 'another band, the same reading');
  show('fm', ['other']);
  runs[0].how.shares(0.6);
  assert.deepEqual([runs[0].how.signal.aborted, bars()], [false, []], 'a band without devices has no bar');
  show('ism', ['devices', 'other']);
  assert.deepEqual(bars(), ['60 % read'], 'and it is found again');
  show('ism', ['other', 'devices']);
  assert.deepEqual(bars(), ['60 % read'], 'the same band with other panels');
  document.querySelector('[data-stop]').click();
  assert.deepEqual([runs[0].how.signal.aborted, bars(), document.querySelector('[data-out]').textContent], [true, [], 'Reading was stopped.']);
});

test('a click listens where the device was heard last, not where it began', () => {
  const { heard, paint, list } = panel();
  const two = (hz) => report([one({ hz }), one({ device: 2, hz: 433.82e6 })]);
  paint(two(433.92e6));
  paint(two(433.935e6));
  assert.deepEqual([...list.children].map((li) => li.querySelector('[data-mhz]').textContent), ['433.935 MHz', '433.820 MHz']);
  for (const li of list.children) li.querySelector('[data-mhz]').click();
  assert.deepEqual(heard, [433.935e6, 433.82e6]);
});
test('a receiver that fails is said in the place of its counts, and what it heard before stays', () => {
  const { paint, list, empty, sum } = panel();
  const line = () => [list.children.length, empty.classList.contains('hidden'), sum.textContent];
  paint(report([], { error: 'no room' }));
  assert.deepEqual(line(), [0, true, 'The receiver of devices failed: no room']);
  paint(report([one()], { error: 'no room' }));
  assert.deepEqual(line(), [1, true, 'The receiver of devices failed: no room']);
  paint(report([one()]));
  assert.deepEqual(line(), [1, true, 'Bursts heard: 9, read: 4']);
});

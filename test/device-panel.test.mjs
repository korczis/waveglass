// The panel of a device (src/device-panel.js) in jsdom: every part, with a value, without one, and with a new one.
// The same in a real browser, from a real reading: test/e2e.cjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/device-panel.js');

const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const panel = (parts) => window.WaveglassDevicePanel({ parts, say, name: (k) => `N-${k}`, shown: (k, v) => `${v} of ${k}`, range: () => [-10, 40] });
const said = (p, show) => p.root.querySelector(`[data-show="${show}"] [data-said]`).textContent;

test('each part says its value in words, and shows it', () => {
  const p = panel([['value', 'rain'], ['gauge', 'temperature'], ['lamp', 'alarm'], ['compass', 'wind_from']].map(([show, of]) => ({ show, of })));
  const at = (name) => p.root.querySelector(`[data-${name}]`);
  assert.deepEqual([...p.shows], ['rain', 'temperature', 'alarm', 'wind_from']);
  assert.equal(p.root.querySelector('dt').textContent, 'N-rain');
  p.paint({ values: {} });
  assert.deepEqual(['value', 'gauge', 'lamp', 'compass'].map((s) => said(p, s)), ['–', '–', '–', '–'], 'nothing is invented before it is said');
  assert.ok(at('at').classList.contains('hidden') && at('needle').classList.contains('invisible') && !at('lamp').classList.contains('bg-brand'));
  p.paint({ values: { rain: 3, temperature: 15, alarm: true, wind_from: 270 } });
  assert.deepEqual(['value', 'gauge', 'lamp', 'compass'].map((s) => said(p, s)), ['3 of rain', '15 of temperature', 'true of alarm', '270 of wind_from']);
  assert.equal(at('at').style.left, '50%');
  assert.equal(at('needle').style.transform, 'rotate(270deg)');
  assert.ok(at('lamp').classList.contains('bg-brand') && !at('at').classList.contains('hidden') && !at('needle').classList.contains('invisible'));
  p.paint({ values: { temperature: 99, alarm: false } });
  assert.equal(at('at').style.left, '100%', 'a value past the range stays inside its bar');
  assert.ok(!at('lamp').classList.contains('bg-brand'));
});

test('a trend is drawn from two readings on, and its field is listed elsewhere too', () => {
  const p = panel([{ show: 'trend', of: 'temperature' }]);
  const line = () => p.root.querySelector('[data-line]').getAttribute('points');
  const reading = (at, temperature) => ({ at, values: temperature === undefined ? {} : { temperature } });
  assert.equal(p.shows.size, 0);
  assert.equal(p.root.querySelector('dt').textContent, 'N-temperature, the last readings');
  p.paint({ values: {} });
  assert.deepEqual([line(), said(p, 'trend')], ['', 'one more reading is needed']);
  p.paint({ values: {}, trend: [reading(100, 10), reading(130), reading(150, 20), reading(200, 15)] });
  assert.deepEqual([line(), said(p, 'trend')], ['0.0,26.0 60.0,2.0 120.0,14.0', '10 of temperature to 20 of temperature']);
  p.paint({ values: {}, trend: [reading(100, 10), reading(200, 10)] });
  assert.equal(line(), '0.0,14.0 120.0,14.0', 'equal readings lie in the middle');
  p.paint({ values: {}, trend: [reading(100, 10), reading(100, 20)] });
  assert.equal(line(), '0.0,26.0 0.0,2.0', 'two readings of one instant stand above each other');
});

test('a part this page does not know is left to the list', () => {
  const p = panel([{ show: 'hologram', of: 'rain' }, { show: 'constructor', of: 'rain' }]);
  p.paint({ values: { rain: 1 } });
  assert.equal(p.root.children.length + p.shows.size, 0);
});

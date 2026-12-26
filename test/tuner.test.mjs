// The tuning bar (src/tuner.js) over jsdom: the presets, the scan's button and words, and what each asks of
// the page. In a real browser: test/e2e.cjs. Run: node --test test/tuner.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/pan.js';
import '../src/scanner.js';
import { guards } from './guards.mjs';

const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document });
window.WaveglassScanner = globalThis.WaveglassScanner;
await import('../src/panels/kit.js');
await import('../src/tuner.js');
const $ = (id) => document.getElementById(id);
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const PMR = { id: 'pmr446', width: 6250, step: 6250, stay: 30, parts: [], plan: [{ name: '1', mhz: 446.00625, about: 'calling' }, { name: '2', mhz: 446.01875 }, { name: '<8>', mhz: 446.09375, about: 'hikers' }] };

function made(kept = []) {
  document.body.innerHTML = '<button id="btn-scan"></button><span id="scan-label"></span><button id="btn-skip"></button><span id="scan-state"></span><button id="seek-down"></button><button id="seek-up"></button><ul id="presets"></ul>';
  const w = { asked: [], kept, view: { band: PMR, dial: 446.05e6, freq: 446.05e6, rate: 2e6, settled: true, channels: [], signals: [] } };
  const tell = (what) => (...v) => { w.asked.push([what, ...v]); };
  w.bar = window.WaveglassTuner({ $, say, word: (t) => t.toUpperCase(), esc, kept: () => w.kept, seek: tell('seek'), recall: tell('recall'), hear: (b) => tell('hear')(b.id), onScan: (s) => { w.scan = s; },
    tune: (hz) => { w.view.dial = hz; tell('tune')(hz); }, retune: (m) => { [w.view.dial, w.view.freq] = [m.listen, m.freq]; tell('retune')(m.freq); } });
  w.frame = (more = {}) => { Object.assign(w.view, more); w.bar.frame(w.view); };
  w.buttons = () => [...$('presets').querySelectorAll('button')].map((b) => [b.firstElementChild.textContent, Number(b.dataset.hz), b.title, b.getAttribute('aria-pressed')]);
  return w;
}

test('the presets are the kept stations and then the channels with a job, one button a frequency: the proven cases', () => {
  for (const [[all], once, line] of guards('Presets', 'once')) {
    const w = made(all.filter(([, who]) => !who).map(([hz]) => ({ hz, name: 'mine' })));
    w.frame({ band: { ...PMR, plan: all.filter(([, who]) => who).map(([hz]) => ({ mhz: hz / 1e6, name: 'plan', about: 'a job' })) } });
    assert.deepEqual(w.buttons().map(([name, hz]) => [hz, name === 'mine' ? 0 : 1]), once, line);
  }
});
test('a preset says what it is, is marked on the dial, and is chosen by a click or its number', () => {
  const own = { hz: 446.05e6, name: '' };
  const w = made([own]);
  w.frame();
  assert.deepEqual(w.buttons(), [['446.050', 446050000, 'Kept by you (Shift+1)', 'true'], ['1', 446006250, 'CALLING (Shift+2)', 'false'], ['<8>', 446093750, 'HIKERS (Shift+3)', 'false']]);
  $('presets').click(); // beside them
  $('presets').querySelectorAll('span')[2].click();
  w.bar.go(0);
  w.bar.go(7);
  assert.deepEqual(w.asked, [['tune', 446006250], ['recall', own]]);
  const [first] = $('presets').children;
  w.frame();
  assert.equal($('presets').firstElementChild, first, 'drawn once');
  assert.deepEqual(w.buttons().map((b) => b[3]), ['false', 'true', 'false']);
});
test('the tenth has no number, and a band with none says how to get one', () => {
  const w = made(Array.from({ length: 10 }, (_, i) => ({ hz: 446.1e6 + i * 1e4, name: `n${i}` })));
  w.frame();
  assert.deepEqual([w.buttons()[8][2], w.buttons()[9][2]], ['Kept by you (Shift+9)', 'Kept by you']);
  const none = made();
  none.frame({ band: { ...PMR, plan: [] } });
  assert.match($('presets').textContent, /^Keep a station/);
});
test('the arrows seek', () => {
  const w = made();
  $('seek-down').click();
  $('seek-up').click();
  assert.deepEqual(w.asked, [['seek', -1], ['seek', 1]]);
});
test('a scan says where it is, plays its first station once, and stops', () => {
  const w = made();
  w.bar.toggle(); // no band yet
  assert.equal(w.bar.state().on, false);
  w.frame();
  $('btn-scan').click();
  assert.deepEqual([$('scan-label').textContent, $('scan-state').textContent, $('btn-scan').getAttribute('aria-pressed'), $('btn-skip').classList.contains('invisible')], ['Stop scan', 'looking…', 'true', true]);
  w.frame({ channels: [{ hz: 446006250, planned: true, open: true }] });
  assert.deepEqual([w.asked, $('scan-state').textContent, $('btn-skip').classList.contains('invisible'), w.scan.hz], [[['tune', 446006250], ['hear', 'pmr446']], 'on 446.006', false, 446006250]);
  $('btn-skip').click();
  w.frame({ channels: [{ hz: 446006250, planned: true, open: true }, { hz: 446093750, planned: true, open: true }] });
  assert.deepEqual(w.asked.slice(2), [['tune', 446093750]], 'heard once');
  $('btn-scan').click();
  assert.deepEqual([$('scan-label').textContent, $('scan-state').textContent, w.scan.on], ['Scan', '', false]);
});
test('a band wider than the window is walked by its centre, and another band ends the scan', () => {
  const w = made();
  w.frame({ band: { ...PMR, id: 'wide', parts: [{ from: 440, to: 450 }], plan: [] } });
  w.bar.toggle();
  w.frame();
  assert.deepEqual(w.asked.map((a) => a[0]), ['retune']);
  w.frame({ band: PMR });
  assert.equal(w.bar.state().on, false);
});

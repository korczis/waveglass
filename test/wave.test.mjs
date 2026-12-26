// The drawing of a wave (src/wave.js), over every record of the knowledge base and the page's own wasm.
// Run after scripts/native.sh: node --test test/wave.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import '../src/wave.js';

const { ask, short, read, option, set } = globalThis.WaveglassWave;
const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
const wasm = new WebAssembly.Instance(new WebAssembly.Module(file('src/wasm/waves.wasm'))).exports;
const RECORDS = JSON.parse(file('server/knowledge.json')).records.filter((r) => r.wave);
const look = { colours: ['one', 'two', 'three'], ink: 'ink', muted: 'muted', grid: 'grid' };
const labels = { time: 'T', frequency: 'F', frequency_word: 'W', envelope: 'E', phase: 'P', inphase: 'I', channel: 'C' };

test('the page computes for every record what the record says', () => {
  assert.ok(RECORDS.length > 50);
  assert.equal(new Set(RECORDS.map((r) => r.wave.kind)).size, 25, 'every kind of wave has a record');
  for (const r of RECORDS) {
    const d = ask(wasm, r.wave, Infinity);
    assert.deepEqual(read(d, r.wave.hertz), read(r.wave, r.wave.hertz), r.id);
    assert.equal(d.spectrum.length, 1024);
    assert.ok(d.iq.length > 500 && d.iq.length <= 2048 && d.points.length >= 1 && d.trace.length > 100, r.id);
    assert.ok([...d.iq, ...d.points].flat().every(Number.isFinite), r.id);
  }
});

test('a signal is as wide as it is known to be', () => {
  const width = (id) => { const { wave } = RECORDS.find((r) => r.id === id); return wave.occupied * wave.hertz; };
  for (const [id, low, high] of [['gsm', 235e3, 255e3], ['wifi-24', 16.2e6, 16.7e6], ['tetra', 18e3, 21e3], ['fm-broadcast', 120e3, 180e3], ['dmr', 6e3, 12.5e3], ['vdl-mode-2', 10.5e3, 16.8e3]]) {
    assert.ok(width(id) > low && width(id) < high, `${id}: ${width(id)} Hz`);
  }
});

test('a quantity takes the prefix it reads best in', () => {
  assert.deepEqual([[245375, 'Hz'], [999.9, 'Hz'], [2.4e9, 'Hz'], [7.38e-5, 's'], [3e-9, 's'], [0, 'Hz'], [0.02, 's']].map((x) => short(...x)),
    ['245 kHz', '1 kHz', '2.4 GHz', '73.8 µs', '3 ns', '0 Hz', '20 ms']);
  assert.deepEqual(read({ occupied: 1.1875, crest: -0.01 }), { occupied: '1.19', crest: '0.0 dB' });
});

test('the numbers of the controls go over the record\'s', () => {
  assert.deepEqual(set({ code: 5, states: 2, index: 0.5, bt: 0.3, roll: 0 }, { index: '1.2', snr: '30' }), { code: 5, states: 2, index: 1.2, bt: 0.3, roll: 0 });
});

test('three parts, side by side on a wide screen and one under another on a phone', () => {
  const { wave } = RECORDS.find((r) => r.id === 'gsm');
  const d = ask(wasm, wave, 40);
  const p = { kind: wave.kind, hertz: wave.hertz, channel: 200000, labels };
  const wide = option(d, p, look, { width: 900, height: 576 });
  assert.equal(wide.grid[1].top, wide.grid[0].top);
  assert.deepEqual(wide.xAxis.map((a) => a.name), ['I', 'µs', 'kHz']);
  assert.deepEqual(wide.yAxis.map((a) => a.name), ['Q', 'W, kHz', 'dB']);
  assert.deepEqual(wide.series[3].markLine.data.map((x) => x.xAxis), [-100, 100]);
  assert.equal(wide.series[1].data.length, 0, 'a frequency is not read off the plane');
  assert.equal(wide.tooltip.valueFormatter(0.123456), '0.123');
  const phone = option(d, p, look, { width: 320, height: 576 });
  assert.ok(phone.grid[1].top > phone.grid[0].top + phone.grid[0].height && phone.grid[2].top > phone.grid[1].top + phone.grid[1].height);
  assert.equal(option(d, { ...p, channel: 5e6 }, look, { width: 900, height: 576 }).series[3].markLine, undefined, 'a channel wider than the drawing is not drawn');
});

test('without a rate the axes count in the wave\'s own units, and what carries the message is named', () => {
  const at = (id) => { const { wave } = RECORDS.find((r) => r.id === id); return option(ask(wasm, wave, 40), { kind: wave.kind, labels }, look, { width: 900, height: 576 }); };
  const psk = at('qpsk');
  assert.deepEqual(psk.xAxis.map((a) => a.name), ['I', 'T', 'F']);
  assert.deepEqual([psk.yAxis[1].name, psk.yAxis[1].min, psk.yAxis[1].max], ['P', -180, 180]);
  assert.ok(psk.series[1].data.length > 100, 'its symbols are read off the plane');
  assert.deepEqual([at('ook').yAxis[1].name, at('qam').yAxis[1].name, at('css').yAxis[1].name], ['E', 'I', 'W, F']);
  const slow = option(ask(wasm, RECORDS.find((r) => r.id === 'fsk').wave, 40), { kind: 'frequency', labels, hertz: 0.01 }, look, { width: 900, height: 576 });
  assert.equal(slow.xAxis[2].name, 'Hz', 'less than one hertz is said in hertz');
  const [[{ xAxis: low }]] = at('ssb').series[3].markArea.data;
  assert.ok(low > 0, 'one sideband lies on one side');
});

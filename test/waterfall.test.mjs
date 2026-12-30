// The waterfall's pixels (src/waterfall.js) on a canvas that keeps what it was asked to draw. In a real
// browser: test/e2e.cjs. Run: node --test test/waterfall.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guards } from './guards.mjs';

const GREY = ['#000000', '#ffffff']; // colour i of 256 is i itself
globalThis.window = globalThis;
await import('../src/ramp.js');
await import('../src/floor.js');
await import('../src/signals.js');
await import('../src/waterfall.js');

function made({ rows = 10, stops = GREY, view = [94, 102] } = {}) {
  const w = { done: [], ink: '', view, options: [] };
  const ctx = { set fillStyle(c) { w.ink = c; }, drawImage: (from, ...a) => w.done.push(['move', ...a]), fillRect: (...a) => w.done.push(['fill', w.ink, ...a]),
    createImageData: (n, high) => ({ data: new Uint8ClampedArray(n * high * 4) }), putImageData: (img, x, y) => { w.row = Array.from(img.data); w.done.push(['row', y]); } };
  const [canvas, density] = [0, 1].map(() => ({ width: 300, height: 150, getContext: () => ctx }));
  const both = [canvas, density];
  globalThis.document = { createElement: () => both.shift() };
  // both charts 100 pixels between a margin of 10: the spectrum over the view, the waterfall over its rows
  const mhz = (px) => w.view[0] + ((px - 10) / 100) * (w.view[1] - w.view[0]);
  const spectrum = { getWidth: () => 120, convertFromPixel: (at, [x]) => [mhz(x), 0] };
  const chart = { setOption: (o) => w.options.push(o), convertToPixel: (at, [x, y]) => [10 + ((x - w.view[0]) / (w.view[1] - w.view[0])) * 100, y * 2] };
  w.fall = window.WaveglassWaterfall({ rows, grid: { left: 10, right: 10 }, ramp: () => stops, chart: () => chart, spectrum: () => spectrum });
  w.fall.retheme();
  w.take = () => w.done.splice(0);
  w.image = () => w.options.at(-1).graphic[0];
  return Object.assign(w, { canvas, density });
}
const frame = (more = {}) => ({ freq: 98e6, rate: 8e6, bins: 4, floor: -90, db: [-93, -93, -93, -93], ...more });

test('a new canvas is filled with the ramp\'s first colour, and a frame is its newest rows', () => {
  const w = made({ stops: ['#102030', '#ffffff'] });
  assert.equal(w.fall.push(frame(), 0), 0);
  assert.deepEqual([w.canvas.width, w.canvas.height, w.take()], [4, 10, [['fill', 'rgb(16,32,48)', 0, 0, 4, 10]]]);
  assert.equal(w.fall.push(frame({ db: [-93, -45, -200, 0] }), 2), 2);
  assert.deepEqual(w.take(), [['fill', 'rgb(16,32,48)', 0, 0, 4, 10], ['move', 0, 0, 4, 8, 0, 2, 4, 8], ['row', 0], ['row', 1]]);
  assert.deepEqual(w.row, [16, 32, 48, 255, 255, 255, 255, 255, 16, 32, 48, 255, 255, 255, 255, 255]);
});
test('colours, levels and rows: the proven cases', () => {
  const w = made();
  for (const [[t], is, why] of guards('Waterfall', 'level')) {
    w.fall.push(frame({ bins: 1, db: [-93 + t / 10] }), 1);
    assert.deepEqual(w.row, [is, is, is, 255], why);
  }
  const grey = (i) => `#${i.toString(16).padStart(2, '0').repeat(3)}`;
  for (const [[n, i], [from, to], why] of guards('Waterfall', 'stops')) {
    const own = made({ stops: Array.from({ length: n }, (_, k) => grey(k * 50)) });
    own.fall.push(frame({ bins: 1, db: [-93 + (i * 48) / 255] }), 1);
    assert.ok(own.row[0] >= from * 50 && own.row[0] <= to * 50, `${why}: ${own.row[0]}`);
    assert.ok(from === to || own.row[0] < to * 50, why);
  }
  for (const [[rows, was, by], is, why] of guards('Waterfall', 'filled')) {
    const own = made({ rows });
    for (let k = 0; k < was; k += 1) own.fall.push(frame(), 1);
    assert.equal(own.fall.push(frame(), by), is, why);
  }
});
test('a retune slides the rows under it, and its rounding does not add up: the proven cases', () => {
  for (const [[parts, moves], columns, why] of guards('Waterfall', 'columns')) {
    const w = made();
    const bins = 1024;
    // a column is the rate over the bins: parts of it are so many Hz
    const [rate, part] = [8192000, 8000 / parts];
    let freq = 98e6;
    w.fall.push(frame({ freq, rate, bins, db: Array(bins).fill(-90) }), 1);
    const went = moves.map((m) => {
      freq += m * part;
      w.take();
      w.fall.push(frame({ freq, rate, bins, db: Array(bins).fill(-90) }), 0);
      const [move, fill] = w.take();
      const by = 0 - move[1];
      assert.deepEqual(fill, ['fill', 'rgb(0,0,0)', by > 0 ? bins - by : 0, 0, Math.abs(by), 10], 'what came into view was not heard');
      return by;
    });
    assert.deepEqual(went.map((x) => x + 0), columns, why);
  }
});
test('another rate, a jump past the span or a cleared canvas begins again', () => {
  const w = made();
  const again = (f) => { const n = w.fall.push(f, 1); return [n, w.take()[0][0]]; };
  again(frame());
  assert.deepEqual(again(frame()), [2, 'move']);
  assert.deepEqual(again(frame({ rate: 4e6 })), [1, 'fill']);
  assert.deepEqual(again(frame({ rate: 4e6, freq: 102e6 })), [1, 'fill']);
  assert.deepEqual(again(frame({ rate: 4e6, freq: 103e6 })), [2, 'move']);
  w.fall.clear();
  assert.deepEqual(again(frame({ rate: 4e6, freq: 103e6 })), [1, 'fill']);
});
test('the rows stand under the frequencies the spectrum shows: the proven cases', () => {
  for (const [[low, all, a, b], [from, wide], why] of guards('Waterfall', 'part')) {
    const w = made({ view: [a, b] });
    const f = frame({ freq: (low + all / 2) * 1e6, rate: all * 1e6, bins: all * 128, db: Array(all * 128).fill(-90) });
    assert.deepEqual(w.fall.push(f, 1) && w.fall.draw(f, 0, []), [a, b]);
    const { style, x, y } = w.image();
    assert.deepEqual([style.sx, style.sWidth, style.sy, style.sHeight, y, style.height], [from * 128, wide * 128, 0, 10, 0, 20], why);
    assert.deepEqual([x, style.width], [10 + ((low + from - a) / (b - a)) * 100, (wide / (b - a)) * 100], why);
  }
});
test('the dial is marked where it is in view, also before the first row', () => {
  const w = made();
  const marks = (dial, reference = []) => { w.fall.draw(frame(), dial, reference); return w.options.at(-2).series[0].markLine.data; };
  assert.deepEqual([marks(98.4e6), marks(94e6), marks(110e6), w.options[0].xAxis], [[{ xAxis: 98.4 }], [], [], { min: 94, max: 102 }]);
  assert.deepEqual(marks(98.4e6, [{ xAxis: 97 }]), [{ xAxis: 98.4 }, { xAxis: 97 }], 'and what it is compared with');
});
const one = (t, more) => frame({ t, ...more });
test('the frames kept are the last ones of one view: the proven cases', () => {
  for (const [[quarters], is, why] of guards('Waterfall', 'remember')) {
    const w = made();
    for (const q of quarters) w.fall.remember(one(q / 4));
    assert.deepEqual(w.fall.history.map((f) => f.t * 4), is, why);
  }
  for (const change of [{ freq: 99e6 }, { bins: 2 }, { rate: 4e6 }]) {
    const w = made();
    w.fall.remember(one(1));
    w.fall.remember(one(1.1, change));
    assert.deepEqual(w.fall.history.map((f) => f.t), [1.1], JSON.stringify(change));
  }
  const w = made();
  for (let i = 0; i < 400; i += 1) w.fall.remember({ ...one(i / 64), iq: 'never kept' });
  assert.deepEqual([w.fall.history.length, w.fall.history.at(-1).t, Object.keys(w.fall.history[0])], [300, 399 / 64, ['bins', 'freq', 'rate', 'floor', 'floors', 'db', 't']]);
  w.fall.clear();
  assert.deepEqual([w.fall.history, w.fall.levels(97e6, 99e6)], [[], []]);
});
test('what stood out between two frequencies, by its age; nothing where the radio did not listen', () => {
  const w = made();
  w.fall.remember(one(5, { db: [-80, -60, -20, -70] }));
  w.fall.remember(one(6.5, { floor: -92, db: [-80, -62, -20, -70] }));
  assert.deepEqual(w.fall.levels(100e6, 102e6), [[-1.5, 20], [0, 22]]);
  assert.deepEqual(w.fall.levels(95e6, 97e6), [[-1.5, 70], [0, 72]]);
  assert.deepEqual(w.fall.levels(95e6, 97e6, true), [[-1.5, 10], [0, 12]], 'the middle is the converter\'s own');
  assert.deepEqual(w.fall.levels(110e6, 111e6), [[-1.5, null], [0, null]]);
  w.fall.remember(one(7, { floors: [-90, -90, -50], db: [-80, -62, -20, -70] }));
  assert.equal(w.fall.levels(100e6, 102e6).at(-1)[1], -70 + 60, 'over the floor of its own place');
});
test('the most and the mean of the power kept, each bin at its middle', () => {
  const w = made();
  w.fall.remember(one(0, { db: [-90, -90, -90, -30] }));
  w.fall.remember(one(1, { db: [-90, -80, -90, -Infinity] }));
  const [max, mean] = w.fall.envelope();
  assert.deepEqual(max, [[95, -90], [97, -80], [99, -90], [101, -30]]);
  assert.deepEqual(mean.map(([x, y]) => [x, +y.toFixed(3)]), [[95, -90], [97, -82.596], [99, -90], [101, -33.01]], 'a mean of powers, not of decibels');
});
test('how often a bin stood at a power, and what is out of view in no cell: the proven cases', () => {
  for (const [[min, max, db], is, why] of guards('Waterfall', 'cell')) {
    const w = made();
    for (const t of [0, 1]) w.fall.remember(one(t, { bins: 1, db: [db] }));
    assert.equal(w.fall.persistence(min, max), w.density);
    assert.deepEqual([w.density.width, w.density.height, w.row.length], [1, 96, 384]);
    const lit = Array.from({ length: 96 }, (_, y) => y).filter((y) => w.row[y * 4] > 0);
    assert.deepEqual(lit, is >= 0 && is < 96 ? [is] : [], why);
    for (const y of lit) assert.deepEqual(w.row.slice(y * 4, y * 4 + 4), [255, 255, 255, 255], 'each frame there: the ramp\'s last colour');
  }
  const w = made();
  for (const [t, db] of [[0, -50], [1, -50], [2, -20]]) w.fall.remember(one(t, { bins: 1, db: [db] }));
  w.fall.persistence(-100, 0);
  const at = (db) => w.row[Math.floor(-db * 96 / 100) * 4];
  assert.ok(at(-50) > at(-20) && at(-20) > 0, 'more often is brighter');
});

// The waterfall's pixels (src/waterfall.js) on a canvas that keeps what it was asked to draw. In a real
// browser: test/e2e.cjs. Run: node --test test/waterfall.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guards } from './guards.mjs';

const GREY = ['#000000', '#ffffff']; // colour i of 256 is i itself
globalThis.window = {};
await import('../src/waterfall.js');

function made({ rows = 10, stops = GREY, view = [94, 102] } = {}) {
  const w = { done: [], ink: '', view, options: [] };
  const ctx = { set fillStyle(c) { w.ink = c; }, drawImage: (from, ...a) => w.done.push(['move', ...a]), fillRect: (...a) => w.done.push(['fill', w.ink, ...a]),
    createImageData: (n) => ({ data: new Uint8ClampedArray(n * 4) }), putImageData: (img, x, y) => { w.row = [...img.data]; w.done.push(['row', y]); } };
  const canvas = { width: 300, height: 150, getContext: () => ctx };
  globalThis.document = { createElement: () => canvas };
  // both charts 100 pixels between a margin of 10: the spectrum over the view, the waterfall over its rows
  const mhz = (px) => w.view[0] + ((px - 10) / 100) * (w.view[1] - w.view[0]);
  const spectrum = { getWidth: () => 120, convertFromPixel: (at, [x]) => [mhz(x), 0] };
  const chart = { setOption: (o) => w.options.push(o), convertToPixel: (at, [x, y]) => [10 + ((x - w.view[0]) / (w.view[1] - w.view[0])) * 100, y * 2] };
  w.fall = window.WaveglassWaterfall({ rows, grid: { left: 10, right: 10 }, ramp: () => stops, chart: () => chart, spectrum: () => spectrum });
  w.fall.retheme();
  w.take = () => w.done.splice(0);
  w.image = () => w.options.at(-1).graphic[0];
  return Object.assign(w, { canvas });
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
    assert.deepEqual(w.fall.push(f, 1) && w.fall.draw(f, 0), [a, b]);
    const { style, x, y } = w.image();
    assert.deepEqual([style.sx, style.sWidth, style.sy, style.sHeight, y, style.height], [from * 128, wide * 128, 0, 10, 0, 20], why);
    assert.deepEqual([x, style.width], [10 + ((low + from - a) / (b - a)) * 100, (wide / (b - a)) * 100], why);
  }
});
test('the dial is marked where it is in view, also before the first row', () => {
  const w = made();
  const marks = (dial) => { w.fall.draw(frame(), dial); return w.options.at(-2).series[0].markLine.data; };
  assert.deepEqual([marks(98.4e6), marks(94e6), marks(110e6), w.options[0].xAxis], [[{ xAxis: 98.4 }], [], [], { min: 94, max: 102 }]);
});

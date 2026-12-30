// What src/device-panel.js costs to draw and repaint the panels of a street full of devices. --check refuses a
// figure past its bound (exit 1); the bound leaves a loaded CI runner room.
import { JSDOM } from 'jsdom';
import { figure, judged } from './measure.mjs';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/device-panel.js');

const parts = ['value', 'gauge', 'lamp', 'compass', 'trend'].map((show) => ({ show, of: show }));
const device = { values: { value: 1, gauge: 2, lamp: true, compass: 90 }, trend: Array.from({ length: 60 }, (_, k) => ({ at: k, values: { trend: k % 7 } })) };
let drawn = 0;
await figure('src/device-panel.js: 64 panels of 5 parts drawn', 400, () => {
  for (let k = 0; k < 64; k += 1) {
    const p = window.WaveglassDevicePanel({ parts, name: String, shown: (_, v) => String(v), range: () => [0, 10], say: String });
    p.paint(device);
    drawn = p.root.children.length;
  }
}, { unit: 'ms', runs: 20 });
if (drawn !== parts.length) throw new Error('the parts were not drawn');
judged();

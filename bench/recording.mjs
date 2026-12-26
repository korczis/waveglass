// What src/panels/recording.js costs to show the answer of a file full of devices. --check refuses a
// figure past its bound (exit 1); the bound leaves a loaded CI runner room.
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/panels/recording.js');

const root = document.querySelector('main');
const devices = Array.from({ length: 64 }, (_, k) => ({ protocol: `p${k}`, values: { a: k, b: k, c: k, d: k } }));
const { read } = window.WaveglassRecording({ root, say: String, heard: String, protocol: (id) => ({ title: id, href: `/${id}/` }), order: Object.entries, recorded: async () => ({ status: 'valid', layers: ['iq'], report: { devices } }) });
Object.defineProperty(root.querySelector('form').elements.file, 'files', { value: [{ name: 'a', size: 1, arrayBuffer: async () => new ArrayBuffer(1) }] });
let best = Infinity;
for (let i = 0; i < 20; i += 1) {
  const t = performance.now();
  await read();
  best = Math.min(best, performance.now() - t);
}
const BOUND = 200;
if (root.querySelectorAll('[data-reading]').length !== 64) throw new Error('the devices were not drawn');
console.log(`src/panels/recording.js: 64 devices of a file shown: ${best.toFixed(2)} ms of ${BOUND}${best <= BOUND ? '' : '  <- past its bound'}`);
if (process.argv.includes('--check') && best > BOUND) process.exit(1);

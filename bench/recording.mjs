// What src/recording.js costs to show the answer of a file full of devices. --check refuses a
// figure past its bound (exit 1); the bound leaves a loaded CI runner room.
import { JSDOM } from 'jsdom';
import { figure, judged } from './measure.mjs';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/recording.js');

const root = document.querySelector('main');
const devices = Array.from({ length: 64 }, (_, k) => ({ protocol: `p${k}`, values: { a: k, b: k, c: k, d: k } }));
const reading = window.WaveglassReading({ recorded: async () => ({ status: 'valid', layers: ['iq'], report: { devices, unsure: [] } }) });
const { read } = window.WaveglassRecording({ root, say: String, heard: String, protocol: (id) => ({ title: id, href: `/${id}/` }), order: Object.entries, reading });
Object.defineProperty(root.querySelector('fieldset').elements.file, 'files', { value: [{ name: 'a', size: 1 }] });
await figure('src/recording.js: 64 devices of a file shown', 200, read, { unit: 'ms', runs: 20 });
if (root.querySelectorAll('[data-reading]').length !== 64) throw new Error('the devices were not drawn');
judged();

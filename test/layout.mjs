// The real Cytoscape and the real ELK for src/graph.js under Node: Cytoscape without a canvas, in the box's
// size, and ELK's own worker in this thread, which `workers` lets a test break.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cytoscape = require('cytoscape');
const ELK = require('elkjs/lib/elk-api.js').default;
const { Worker } = require('elkjs/lib/elk-worker.min.js');
export const workers = [];
const drawings = [];

export function libraries(window) {
  window.ELK = ELK;
  window.cytoscape = ({ container, ...more }) => {
    const cy = cytoscape({ ...more, headless: true, styleEnabled: true });
    cy.size = () => ({ width: container.clientWidth, height: parseFloat(container.style.height) || container.clientHeight });
    drawings.push(cy);
    return cy;
  };
  globalThis.Worker = class extends Worker {
    constructor(url) { super(url); Object.assign(this, { url, terminated: false }); workers.push(this); }
    addEventListener(type, fn) { this.fail = fn; }
    terminate() { this.terminated = true; }
  };
}
/** Cytoscape's clock keeps a process up. */
export const close = () => { for (const cy of drawings) cy.destroy(); };

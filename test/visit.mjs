// A page of the site opened under Node: its HTML in jsdom, an address the test reads and writes, and the
// observers, which see what the test shows them. jsdom lays nothing out: `width` gives an element its size.
import { JSDOM } from 'jsdom';

export function visit(html, { hash = '', reduce = false } = {}) {
  const { window } = new JSDOM(`<!DOCTYPE html>${html}`);
  const observers = [];
  const observer = (kind) => class {
    constructor(fn) { Object.assign(this, { kind, fn, seen: new Set() }); observers.push(this); }
    observe(el) { this.seen.add(el); }
    unobserve(el) { this.seen.delete(el); }
    disconnect() { this.seen.clear(); }
  };
  const location = { pathname: '/page/', search: '', hash, href: '' };
  const history = { replaceState: (state, title, url) => { location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } };
  window.matchMedia = () => ({ matches: reduce });
  window.HTMLCanvasElement.prototype.getContext = () => ({ measureText: (t) => ({ width: t.length * 6 }), drawImage() {}, putImageData() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) });
  Object.assign(globalThis, { window, document: window.document, location, history, getComputedStyle: window.getComputedStyle.bind(window),
    IntersectionObserver: observer('near'), ResizeObserver: observer('size') });
  return { window, location, asked: () => new URLSearchParams(location.hash.split('?')[1]),
    /** What the observers of `kind` that watch `el` are told. */
    tell: (kind, el, entry = {}) => { for (const o of observers) if (o.kind === kind && o.seen.has(el)) o.fn([{ target: el, ...entry }]); },
    fire: (el, type, more = {}) => { const e = Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), more); el.dispatchEvent(e); return e; } };
}
export const width = (el, w, h = 400) => { for (const [k, v] of [['clientWidth', w], ['clientHeight', h]]) Object.defineProperty(el, k, { configurable: true, value: v }); };
/** Until `ready()`: work of this process, which a loaded machine may take long over. */
export async function until(ready) {
  for (const end = performance.now() + 60000; performance.now() < end;) { if (ready()) return; await new Promise((r) => { setImmediate(r); }); }
  throw new Error(`never: ${ready}`);
}

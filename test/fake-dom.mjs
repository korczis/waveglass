// As much of a document as a pane needs under Node: elements by id with classes, text and listeners.
export function element(tag = 'div') {
  const classes = new Set();
  const heard = {};
  const attrs = {};
  const el = { tag, dataset: {}, kids: [], textContent: '', value: '', disabled: false, className: '',
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null),
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
    addEventListener: (type, fn) => { heard[type] = fn; },
    /** The listener's own promise, so that a test waits for all it started. */
    fire: (type, e = {}) => heard[type]({ preventDefault() {}, stopPropagation() {}, timeStamp: 0, ...e }),
    append: (...k) => { el.kids.push(...k); }, replaceChildren: (...k) => { el.kids = k; }, focus: () => { el.focused = true; },
    requestFullscreen: () => { el.full = true; }, painted: null,
    getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: (i) => { el.painted = i.data; } }) };
  Object.defineProperty(el, 'children', { get: () => el.kids });
  return el;
}
export function page(keys) {
  const all = new Map();
  const $ = (id) => { if (!all.has(id)) all.set(id, element()); return all.get(id); };
  const buttons = keys.map((k) => { const b = element('button'); b.dataset.flipperKey = k; return b; });
  return { $, buttons, document: { querySelectorAll: () => buttons, createElement: element } };
}

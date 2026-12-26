// As much of a document as a view that writes its own markup needs under Node: innerHTML read into
// elements, found again by tag, attribute and :not(:disabled), with events that bubble. A browser's own
// reading of the same markup is tested in Chrome.
const VOID = new Set(['input', 'path', 'circle']);
const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const plain = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export class Element {
  constructor(tag, page, up = null) { Object.assign(this, { tag, page, up, kids: [], attrs: {}, heard: {}, value: '', style: {}, hidden: false }); }
  get disabled() { return 'disabled' in this.attrs; }
  set disabled(on) { if (on) this.attrs.disabled = ''; else delete this.attrs.disabled; }
  get dataset() {
    const name = (k) => `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    return new Proxy(this.attrs, { get: (a, k) => a[name(k)], set: (a, k, v) => { a[name(k)] = String(v); return true; } });
  }
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  get textContent() { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(s) { this.kids = s ? [String(s)] : []; }
  set innerHTML(html) {
    this.kids = [];
    let at = this;
    for (const [, close, tag, attrs, words] of html.matchAll(/<(\/?)(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
      if (words) { if (words.trim()) at.kids.push(plain(words)); continue; }
      if (close) { at = at.up; continue; }
      const el = new Element(tag, this.page, at);
      for (const [, k, v = ''] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.attrs[k] = plain(v);
      at.kids.push(el);
      if (!VOID.has(tag)) at = el;
    }
    if (at !== this) throw new Error(`<${at.tag}> is left open`);
  }
  matches(selector) {
    const [, tag, rest] = selector.match(/^(\w*)(.*)$/);
    if (tag && tag !== this.tag) return false;
    if (rest.includes(':not(:disabled)') && this.disabled) return false;
    return [...rest.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, k, v]) => k in this.attrs && (v === undefined || this.attrs[k] === v));
  }
  querySelectorAll(selector) { return this.kids.flatMap((k) => (typeof k === 'string' ? [] : [...(k.matches(selector) ? [k] : []), ...k.querySelectorAll(selector)])); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector) { return this.matches(selector) ? this : this.up && this.up.closest(selector); }
  contains(el) { return !!el && (el === this || this.contains(el.up)); }
  addEventListener(type, fn) { this.heard[type] = fn; }
  /** True when a listener called preventDefault. */
  fire(type, more = {}) {
    let stopped = false; let prevented = false;
    const ev = { target: this, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; }, ...more };
    for (let el = this; el && !stopped; el = el.up) if (el.heard[type]) el.heard[type](ev);
    return prevented;
  }
  click() { this.focus(); this.fire('click'); }
  focus() { this.page.activeElement = this; }
}
/** A document of the ids given, nested as the object is. */
export function page(tree) {
  const all = {};
  const document = { activeElement: null, getElementById: (id) => all[id] || null };
  const grow = (branch, up) => { for (const [id, kids] of Object.entries(branch)) { const el = new Element('div', document, up); all[id] = el; if (up) up.kids.push(el); grow(kids, el); } };
  grow(tree, null);
  return { document, $: (id) => all[id] };
}

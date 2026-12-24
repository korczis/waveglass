// What the panels of a band's view share. A panel is one function in one file:
//
//   WaveglassPanels.<kind> = { title, make({ root, ...tools }) → { paint(view) } }
//
// `root` is the panel's own empty element; paint gets the view about three times a second while the
// panel is open: { frame, band, signals, channels, log, dial, now }. The tools are the page's:
//   say, word, esc      its words, in the reader's language
//   name(hz)            the station's name, or ''
//   genre(pty)          the RDS programme type
//   listen(hz)          puts the dial there
//   tokens()            the theme's colours; chart(el, base) an ECharts instance in that theme
(function () {
  const mhz = (hz) => (hz / 1e6).toFixed(3);
  /** The rows of a list, kept by key and changed in place: nothing under a pointer moves. */
  function keyed(root, make) {
    const rows = new Map();
    return (items, key, paint) => {
      const want = new Set(items.map(key));
      for (const [k, el] of rows) if (!want.has(k)) { el.remove(); rows.delete(k); }
      let before = null;
      for (const item of items) {
        const k = key(item);
        let el = rows.get(k);
        if (!el) { el = make(item); rows.set(k, el); }
        const next = before ? before.nextSibling : root.firstChild;
        if (next !== el) root.insertBefore(el, next);
        paint(el, item);
        before = el;
      }
    };
  }
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const part = (el, name) => el.querySelector(`[data-${name}]`);
  /** An element from markup. */
  function node(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }
  /** "12 s", "3 min": how long. */
  function lasted(ms, say) {
    const s = ms / 1000;
    return s < 10 ? say('{1} s', s.toFixed(1)) : s < 60 ? say('{1} s', Math.round(s)) : say('{1} min', Math.round(s / 60));
  }
  const BUTTON = 'text-left rounded-base hover:bg-neutral-tertiary-medium aria-pressed:bg-brand-softer aria-pressed:ring-1 aria-pressed:ring-brand';
  window.WaveglassPanels = {};
  window.WaveglassPanelKit = { mhz, keyed, set, part, node, lasted, BUTTON };
})();

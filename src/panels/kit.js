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
//   board               what the page keeps for the reader (src/board.js)
//   aircraft            why(frame): why none has a place (src/aircraft.js), mend(): opens their band
//   tokens()            the theme's colours; chart(el, base) an ECharts instance in that theme
(function () {
  const mhz = (hz) => (hz / 1e6).toFixed(3);
  /** A list somebody is reaching into holds still: true from a move of the pointer or a key inside it
   *  until HOLD_MS after the last. Its rows still change their text; none comes or goes. */
  const HOLD_MS = 2000;
  function hold(root) {
    let until = 0;
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) root.addEventListener(e, () => { until = Date.now() + HOLD_MS; }, { passive: true });
    root.addEventListener('pointerleave', () => { until = 0; });
    return () => Date.now() < until;
  }
  /** The rows of a list, kept by key and changed in place: nothing under a pointer moves. */
  function keyed(root, make) {
    const rows = new Map();
    const held = hold(root);
    return (items, key, paint) => {
      if (held()) { // the rows there are say what is new, where they stand
        for (const x of items) if (rows.has(key(x))) paint(rows.get(key(x)), x);
        return;
      }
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
  /** "12 s ago": since when. */
  const ago = (ms, say) => say('{1} ago', lasted(Math.max(0, Math.round(ms / 1000) * 1000), say));
  /** Named readings in two columns: { root, set(values) }; `id` names each value for a test or a link.
   *  With `long` names a phone gives each reading a line of its own, so neither half is cut. */
  function facts(names, { id, long } = {}) {
    const root = node(`<dl class="grid ${long ? 'grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_auto_1fr]' : 'grid-cols-[auto_1fr_auto_1fr]'} gap-x-2 gap-y-0.5 mt-1 text-xs lg:mt-0.5 lg:gap-y-0"></dl>`);
    if (id) root.id = `${id}-row`;
    const cells = {};
    for (const [key, name] of Object.entries(names)) {
      const cell = node('<div class="contents"><dt class="whitespace-nowrap text-body"></dt><dd class="min-w-0 truncate font-medium tabular-nums text-heading">–</dd></div>');
      cell.firstChild.textContent = name;
      cells[key] = cell.lastChild;
      if (id) cells[key].id = `${id}-${key}`;
      root.append(cell);
    }
    return { root, set: (values) => { for (const [key, dd] of Object.entries(cells)) set(dd, values[key]); } };
  }
  /** What a device said, as text: value(k, v) with its unit, order(names) as server/kinds.json orders them, and
   *  kind(k) itself; a quantity this page was not told of yet is a plain number, or whatever it is. */
  function reader(kinds, say, word) {
    const kind = (k) => kinds[k] || { type: 'number', order: 1000 };
    return {
      kind,
      value(k, v) {
        const { words, digits, unit } = kind(k);
        if (typeof v === 'string') return word(words && words[v] || v);
        if (typeof v === 'boolean') return k === 'battery_ok' ? (v ? say('good') : say('low')) : v ? say('yes') : say('no');
        return `${Number(v).toLocaleString(document.documentElement.lang, { minimumFractionDigits: digits || 0 })}${unit ? ` ${unit}` : ''}`;
      },
      order: (names) => [...names].sort((a, b) => kind(a).order - kind(b).order),
    };
  }
  /** Why a panel has nothing to show, and the button that puts it right: { root, set(reason) }, a reason
   *  being { text, fix } of src/aircraft.js, or null to say nothing. */
  function because(say, mend) {
    const root = node('<div class="p-2 hidden" data-why><div class="text-sm text-body"></div><button type="button" data-mend class="mt-2 min-h-11 px-4 text-sm font-medium text-white bg-brand rounded-base hover:bg-brand-strong focus:outline-none focus:ring-4 focus:ring-brand-medium"></button></div>');
    const [text, button] = root.children;
    button.textContent = say('Tune to where they are read');
    button.addEventListener('click', mend);
    return { root, set(reason) {
      root.classList.toggle('hidden', !reason);
      root.dataset.why = reason && reason.kind ? reason.kind : '';
      button.classList.toggle('hidden', !(reason && reason.fix));
      if (reason) set(text, reason.text);
    } };
  }
  const BUTTON = 'text-left rounded-base hover:bg-neutral-tertiary-medium aria-pressed:bg-brand-softer aria-pressed:inset-ring aria-pressed:inset-ring-brand';
  window.WaveglassPanels = {};
  window.WaveglassCards = {}; // the card on the dial (src/cards/): the same contract, one to a band
  window.WaveglassPanelKit = { mhz, keyed, hold, set, part, node, lasted, ago, facts, reader, because, BUTTON };
})();

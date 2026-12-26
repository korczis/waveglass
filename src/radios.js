// The radio selector in the top bar: which radio this page shows, how it fares, and every way to
// another one in a single panel. It knows no radio itself: each way (this page's server, its
// bridges, an address, the internet, USB, the simulator) is a section of the panel with rows made by
// WaveglassRadioRows, and src/app.js moves the page from one to the other.
//
//   rows = WaveglassRadioRows({ list, attr, onChoose })     rows(items, { keep }) paints them
//     item: { id, name, about, tone: 'on' | 'off' | 'idle', current }; onChoose(id, button)
//   radios = WaveglassRadios({ $, say, wide })
//     radios.paint({ name, state, tone })   what the button says
//     radios.open(), radios.close(), radios.isOpen()
(function () {
  const ROW = `<button type="button" class="flex w-full min-h-12 items-center gap-3 px-2 py-1 text-left rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand aria-pressed:bg-brand-softer aria-pressed:ring-1 aria-pressed:ring-brand">
      <span data-dot aria-hidden="true"></span>
      <span class="flex-1 min-w-0"><span data-name class="block truncate text-sm font-semibold text-heading"></span><span data-about class="block truncate text-xs text-body"></span></span></button>`;
  // told apart by shape as well as by colour: a disc, a ring, a square
  const DOT = { on: 'rounded-full bg-success', idle: 'rounded-full border-2 border-warning', off: 'rounded-xs bg-danger' };
  const dot = (tone) => `inline-block w-2.5 h-2.5 shrink-0 ${DOT[tone]}`;
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  // Every route to a spectrum source shares this cancellation signal. Choosing
  // another source cancels pending work, leaving the playing radio alone until
  // its replacement answers. A companion (Flipper) never enters this queue.
  globalThis.WaveglassRadioChoice = () => {
    let pending;
    return () => {
      pending?.abort();
      pending = new AbortController();
      return pending.signal;
    };
  };

  function paintRow(button, { name, about, tone }) {
    set(button.querySelector('[data-name]'), name);
    set(button.querySelector('[data-about]'), about);
    button.querySelector('[data-dot]').className = dot(tone);
  }

  // Local radios have a stable button and a connect/disconnect action. A companion
  // can be connected without being the source of the spectrum.
  globalThis.WaveglassRadioAction = (button, name, transport) => {
    const template = document.createElement('template');
    template.innerHTML = ROW;
    const row = template.content.firstChild;
    button.className = row.className + ' disabled:opacity-50 disabled:cursor-not-allowed';
    button.replaceChildren(...row.childNodes);
    const label = document.createElement('span');
    label.className = 'shrink-0 text-sm font-medium text-fg-brand';
    label.dataset.action = '';
    button.append(label);
    return (action, tone) => {
      paintRow(button, { name, about: transport, tone });
      set(label, action);
    };
  };

  /** Rows kept by id and changed in place: a refresh neither moves one nor takes the focus from it.
   *  A new one goes to the end; one that `keep` names stays although it is no longer among them. */
  globalThis.WaveglassRadioRows = ({ list, attr, onChoose }) => {
    const rows = new Map();
    list.addEventListener('click', (ev) => {
      const b = ev.target.closest(`button[data-${attr}]`);
      if (b && b.getAttribute('aria-pressed') !== 'true') onChoose(b.getAttribute(`data-${attr}`), b);
    });
    return (items, { keep } = {}) => {
      for (const [id, li] of rows) if (id !== keep && !items.some((x) => x.id === id)) { li.remove(); rows.delete(id); }
      for (const x of items) {
        if (!rows.has(x.id)) {
          const li = document.createElement('li');
          li.className = 'flex items-center gap-1';
          li.innerHTML = ROW;
          li.firstChild.setAttribute(`data-${attr}`, x.id);
          list.append(li);
          rows.set(x.id, li);
        }
        const li = rows.get(x.id);
        paintRow(li.firstChild, x);
        li.firstChild.setAttribute('aria-pressed', String(!!x.current));
      }
      return rows;
    };
  };

  // Indices refer only to visible, enabled controls. -1 means no row has focus.
  function destination(key, at, size) {
    if (!size) return -1;
    switch (key) {
      case 'Home': return 0;
      case 'End': return size - 1;
      case 'ArrowDown': return at + 1 === size ? 0 : at + 1;
      case 'ArrowUp': return at <= 0 ? size - 1 : at - 1;
      default: return -1;
    }
  }

  globalThis.WaveglassRadios = ({ $, wide }) => {
    const button = $('btn-radio');
    const panel = $('radio-panel');
    const isOpen = () => !panel.classList.contains('hidden');
    function show(on) {
      panel.classList.toggle('hidden', !on);
      $('radio-backdrop').classList.toggle('hidden', !on || wide.matches);
      button.setAttribute('aria-expanded', String(on));
    }
    const buttons = () => [...panel.querySelectorAll('li > button:first-child, [data-way]')].filter((b) => b.offsetParent && !b.disabled);
    function open() {
      if (isOpen()) return;
      show(true);
      panel.scrollTop = 0;
      const active = panel.querySelector('[aria-pressed="true"]');
      (active || panel).focus({ preventScroll: true });
      if (active) active.scrollIntoView({ block: 'nearest' });
    }
    function close(focus = true) {
      if (!isOpen()) return;
      show(false);
      if (focus) button.focus();
    }
    button.addEventListener('click', () => (isOpen() ? close() : open()));
    $('radio-usb-shortcut').addEventListener('click', () => {
      const usb = $('usb');
      usb.scrollIntoView({ block: 'start' });
      (usb.querySelector('li > button:first-child:enabled') || usb).focus({ preventScroll: true });
    });
    $('radio-panel-close').addEventListener('click', () => close());
    $('radio-backdrop').addEventListener('click', () => close());
    wide.addEventListener('change', () => { if (isOpen()) show(true); });
    document.addEventListener('pointerdown', (ev) => { if (isOpen() && !panel.contains(ev.target) && !button.contains(ev.target)) close(false); });
    // the page's own keys move the dial: in here they move between the radios
    panel.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
      if (ev.target.closest('input')) return;
      const all = buttons();
      const at = all.indexOf(document.activeElement);
      const to = destination(ev.key, at, all.length);
      if (to < 0) return;
      ev.preventDefault();
      all[to].focus();
    });
    return { open, close, isOpen,
      paint({ name, state, tone }) {
        set($('radio-name'), name);
        set($('conn-badge'), state);
        $('radio-dot').className = dot(tone);
        button.title = `${name}: ${state}`;
      } };
  };
  globalThis.WaveglassRadios.destination = destination;
})();

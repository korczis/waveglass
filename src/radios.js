// The list of devices in the top bar: a dialog that opens, closes and is worked by keys. What stands in
// it is drawn by Alpine from $store.gear (src/gear/page.js); this file knows no device.
//
//   rows = WaveglassRadioRows({ attr, title, onChoose, acts })   a way to radios; rows(items) says which there are
//     item: { id, name, about, tone: 'on' | 'off' }              'off': it does not answer now
//     `id` is the list's own, <attr>-list when it is not said
//   radios = WaveglassRadios({ $, wide })   radios.open(), radios.close(), radios.isOpen(), radios.add(on)
(function () {
  const TRANSPORT = { home: 'page', remote: 'webrtc' }; // the other ways are a server's address
  // Every way to a spectrum shares this signal: choosing another one ends what is still pending, and the
  // radio that plays is left alone until its replacement answers. A device beside it never takes part.
  globalThis.WaveglassRadioChoice = () => {
    let pending;
    return () => {
      pending?.abort();
      pending = new AbortController();
      return pending.signal;
    };
  };

  globalThis.WaveglassRadioRows = ({ attr, title, id, onChoose, acts }) => {
    const { WaveglassDevicesPage: devices, WaveglassGear: { find } } = globalThis;
    const { gear } = devices;
    const put = devices.way(attr, { title, list: id, acts, choose(key) {
      const s = gear.get();
      const at = find(s, `${attr}:${key}`);
      // the one in use: tried again when it stopped, and kept for good while another is being called
      if (s.current !== at.id || at.phase === 'failed' || s.devices.some((d) => d.phase === 'opening')) onChoose(key);
    } });
    return (items) => put(items.map((x) => ({ id: x.id, name: x.name, kind: 'radio', transport: TRANSPORT[attr] || 'http', here: x.tone !== 'off', about: x.about })));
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

  globalThis.WaveglassRadios = ({ $, wide, onClose }) => {
    const button = $('btn-radio');
    const panel = $('radio-panel');
    const isOpen = () => !panel.classList.contains('hidden');
    function show(on) {
      panel.classList.toggle('hidden', !on);
      $('radio-backdrop').classList.toggle('hidden', !on || wide.matches);
      button.setAttribute('aria-expanded', String(on));
    }
    /** The ways to one more device, folded away until they are asked for. */
    function add(on) {
      $('add-device').classList.toggle('hidden', !on);
      $('btn-add').setAttribute('aria-expanded', String(on));
    }
    const buttons = () => [...panel.querySelectorAll('li button:first-child, [data-way]')].filter((b) => b.offsetParent && !b.disabled);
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
      onClose();
      if (focus) button.focus();
    }
    button.addEventListener('click', () => (isOpen() ? close() : open()));
    $('btn-add').addEventListener('click', () => add($('btn-add').getAttribute('aria-expanded') !== 'true'));
    $('btn-devices').addEventListener('click', open);
    $('radio-panel-close').addEventListener('click', () => close());
    $('radio-backdrop').addEventListener('click', () => close());
    wide.addEventListener('change', () => { if (isOpen()) show(true); });
    document.addEventListener('pointerdown', (ev) => { if (isOpen() && !panel.contains(ev.target) && !button.contains(ev.target)) close(false); });
    // a row's button that went with its device leaves the focus nowhere: Escape closes the list from there too
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && isOpen() && ev.target === document.body) close(); });
    // the page's own keys move the dial: in here they move between the devices
    panel.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
      if (ev.target.closest('input, select, textarea')) return;
      const all = buttons();
      const at = all.indexOf(document.activeElement);
      const to = destination(ev.key, at, all.length);
      if (to < 0) return;
      ev.preventDefault();
      all[to].focus();
    });
    return { open, close, isOpen, add };
  };
  globalThis.WaveglassRadios.destination = destination;
})();

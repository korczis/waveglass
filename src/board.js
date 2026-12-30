// The blackboard: the one place that keeps what this page remembers. Every component reads a key,
// writes a key or watches it; none keeps a copy, and none goes to localStorage for page state
// itself (test/board.test.mjs refuses it). No DOM.
//
//   const board = WaveglassBoard.create({ storage })
//   board.get('pane')                  the value: what was kept, else the default
//   board.set('pane', 'radio')         false, and nothing changes, when the key's own check refuses it
//   board.on('pane', (value) => …)     called after each change; returns how to stop
//   board.all()                        [{ key, about, value, kept }] for the page's own list of it
//   board.forget()                     every key back to its default
//
// KEYS below is the contract. The tuning of a radio is not here: it is the radio's, and shared.
// Sound, a scan and a USB radio are not either: none of them starts by itself.
(function (g) {
  const RECORD = 'waveglass.state';
  const VERSION = 1;
  const text = (v) => typeof v === 'string' && v.length <= 300;
  const numbers = (v) => !!v && typeof v === 'object' && Object.values(v).every(Number.isFinite);
  const KEYS = {
    pane: { about: 'The pane beside the rail', start: 'tune', ok: text },
    fmDesk: { about: 'FM listening view', start: true, ok: (v) => typeof v === 'boolean' },
    folded: { about: 'Whether that pane is folded away', start: false, ok: (v) => typeof v === 'boolean' },
    panels: { about: 'The panel open in each band', start: {}, ok: (v) => !!v && typeof v === 'object' && Object.values(v).every(text) },
    order: { about: 'The order of the stations', start: 'name', ok: text },
    format: { about: 'The format of a recording', start: 'wav', ok: text },
    branches: { about: 'The branches of the bands opened or closed by hand', start: {},
      ok: (v) => !!v && typeof v === 'object' && Object.entries(v).every(([k, open]) => text(k) && typeof open === 'boolean') },
    volume: { about: 'The volume', start: 0.8, ok: (v) => typeof v === 'number' && v >= 0 && v <= 1.5 },
    squelch: { about: 'The squelch', start: 0, ok: (v) => Number.isInteger(v) && v >= 0 && v <= 40 },
    delay: { about: 'How far the sound runs behind', start: 'auto', ok: (v) => typeof v === 'string' && Object.hasOwn(g.WaveglassDelays, v) },
    receiver: { about: 'Where the receiver runs', start: 'server', ok: (v) => v === 'server' || v === 'browser' },
    radio: { about: 'The radio chosen last', start: '', ok: text },
    radios: { about: 'Radios kept by their address', start: [],
      ok: (v) => Array.isArray(v) && v.length <= 20 && v.every((r) => r && text(r.url) && /^https?:\/\//.test(r.url) && text(r.name)) },
    drivers: { about: 'Drivers of your own', start: [],
      ok: (v) => Array.isArray(v) && v.length <= 20 && v.every((d) => d && text(d.file) && typeof d.source === 'string' && d.source.length <= 65536) },
    kinds: { about: 'The type you chose for a device', start: {},
      ok: (v) => !!v && typeof v === 'object' && Object.keys(v).length <= 50 && Object.entries(v).every(([k, id]) => text(k) && text(id)) },
    tuning: { about: 'The tuning of the simulated radio', start: null,
      ok: (v) => v === null || (typeof v === 'object' && ['freq', 'rate', 'listen'].every((k) => Number.isFinite(v[k])) && text(v.mode)) },
    crystals: { about: 'The correction of the crystal of each radio on USB, by its serial number', start: {},
      ok: (v) => !!v && typeof v === 'object' && Object.keys(v).length <= 50 && Object.keys(v).every(text) && numbers(v) },
    gained: { about: 'The gain a band set on each radio, and what stood before it', start: {},
      ok: (v) => !!v && typeof v === 'object' && Object.entries(v).every(([k, x]) => text(k) && !!x && numbers(x.set) && numbers(x.was)) },
  };
  // what the page kept before it had a board
  const BEFORE = { 'waveglass.pane': (v) => ({ pane: v }), 'waveglass.pane.folded': (v) => ({ folded: v === '1' }) };

  function create({ storage } = {}) {
    let kept = {};
    let mine = true; // a record of a later version of the page is read by nobody and written by nobody
    const watchers = new Map();
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    function read() {
      const raw = storage.getItem(RECORD);
      if (raw === null) {
        for (const [key, take] of Object.entries(BEFORE)) {
          const v = storage.getItem(key);
          if (v !== null) { Object.assign(kept, take(v)); storage.removeItem(key); }
        }
        return;
      }
      let said;
      try { said = JSON.parse(raw); } catch (_) { said = null; }
      if (said && said.v > VERSION) { mine = false; return; }
      if (said && said.v === VERSION && said.data && typeof said.data === 'object') kept = said.data;
      else storage.setItem(`${RECORD}.broken`, raw); // unreadable: kept aside, never overwritten in silence
    }
    function write() {
      if (!mine || !storage) return;
      try { storage.setItem(RECORD, JSON.stringify({ v: VERSION, data: kept })); } catch (_) { /* full or blocked: this visit only */ }
    }
    try { read(); } catch (_) { storage = null; } // storage is blocked: the board lives as long as the page
    for (const k of Object.keys(kept)) if (!KEYS[k] || !KEYS[k].ok(kept[k])) delete kept[k];

    const known = (key) => { if (!KEYS[key]) throw new Error(`the board has no ${key}: ${Object.keys(KEYS).join(', ')}`); return KEYS[key]; };
    const get = (key) => (known(key) && key in kept ? kept[key] : KEYS[key].start);
    const tell = (key) => { for (const fn of watchers.get(key) || []) fn(get(key)); };
    return {
      get,
      set(key, value) {
        if (!known(key).ok(value)) return false;
        if (same(get(key), value)) return true;
        kept[key] = value;
        write();
        tell(key);
        return true;
      },
      on(key, fn) {
        known(key);
        watchers.set(key, [...(watchers.get(key) || []), fn]);
        return () => watchers.set(key, watchers.get(key).filter((f) => f !== fn));
      },
      all: () => Object.entries(KEYS).map(([key, k]) => ({ key, about: k.about, value: get(key), kept: key in kept })),
      forget() {
        const had = Object.keys(kept);
        kept = {};
        write();
        for (const key of had) tell(key);
      },
    };
  }
  g.WaveglassBoard = { create, KEYS, RECORD, VERSION };
})(globalThis);

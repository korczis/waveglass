// What this page knows of its devices, and the one way to change it. A device is a record: how it is
// reached, what it can do, and how it fares. Nothing here names a product, touches the page or waits;
// proofs/Waveglass/Gear.lean proves the rules below of the same steps.
//
//   next(state, event)        the state after an event; the very same state when the event is not allowed
//   const store = create()    store.send({ type, … }), store.get(), store.on(fn) → stop
//   look(state, device)       how it fares, once, for every place that shows it
//
// A device: { id, way, name, about, can: [ability], params: [descriptor], phase, left, why, note, title,
//             reach, listed }
//   phase   idle      known, not connected
//           opening   being connected; `left` ticks remain before it counts as failed
//           on        connected
//           lost      was connected; it is being called again
//           failed    not connected; `why` says it
// Events, each about the device `id` but the first and the last two:
//   seen    { way, devices }   what is found one way now; one no longer found leaves, unless it is in use
//   open, trying, opened { note }, lost { why }, failed { why }, closed { why }
//   met     { way, name }      one the page was told of before it was found
//   named   { title }          what the device calls itself
//   described { params, can }  what it can do and be set to, once it has said
//   show    the page's spectrum comes from it from now on
//   inspect its settings and controls are what the reader looks at
//   tick    a second went by
//   pause   { on }             the reader stopped the picture
(function (g) {
  const LIMIT = 75; // ticks an attempt may take without a sign of life: an address may wait 60 s for its owner's yes
  const SPECTRUM = 'spectrum'; // the ability to give the page a band to show
  const FRESH = { can: [], params: [], phase: 'idle', left: 0, why: '', note: '', title: '', reach: true, listed: true };
  const START = { devices: [], current: null, inspected: null, paused: false };
  // from which phases an event leads where
  const MOVES = {
    open: { from: ['idle', 'failed'], to: 'opening' },
    trying: { from: ['opening'], to: 'opening' },
    opened: { from: ['opening', 'lost', 'failed', 'on'], to: 'on' },
    lost: { from: ['on', 'opening', 'lost'], to: 'lost' },
    failed: { from: ['opening', 'on', 'lost', 'failed'], to: 'failed' },
    closed: { from: ['opening', 'on', 'lost', 'failed'], to: 'idle' },
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const find = (s, id) => s.devices.find((d) => d.id === id);
  function change(s, id, more) {
    const d = find(s, id);
    const now = { ...d, ...more };
    if (s.current === id && !now.can.includes(SPECTRUM)) now.can = d.can; // the page's spectrum comes from it
    return same(d, now) ? s : { ...s, devices: s.devices.map((x) => (x === d ? now : x)) };
  }
  /** One that is neither found any more nor in use is known no longer. */
  const swept = (s) => (s.devices.every((d) => d.listed || d.phase !== 'idle') ? s : { ...s, devices: s.devices.filter((d) => d.listed || d.phase !== 'idle') });

  function seen(s, { way, devices }) {
    let out = s;
    for (const d of s.devices) if (d.way === way && !devices.some((x) => x.id === d.id)) out = change(out, d.id, { listed: false });
    for (const { id, name, about = '', reach = true, ...more } of devices) {
      const said = { name, about, reach, listed: true, ...('can' in more && { can: more.can }) };
      out = find(out, id) ? change(out, id, said) : { ...out, devices: [...out.devices, { id, way, ...FRESH, ...said }] };
    }
    return swept(out);
  }
  function tick(s) {
    let out = s;
    for (const d of s.devices) if (d.phase === 'opening') out = change(out, d.id, d.left > 1 ? { left: d.left - 1 } : { phase: 'failed', left: 0, why: 'no answer', note: '' });
    return out;
  }
  function next(s, e) {
    if (e.type === 'seen') return seen(s, e);
    if (e.type === 'tick') return tick(s);
    if (e.type === 'pause') return s.paused === e.on ? s : { ...s, paused: e.on };
    const d = find(s, e.id);
    if (e.type === 'met') return d ? s : { ...s, devices: [...s.devices, { id: e.id, way: e.way, name: e.name, about: '', ...FRESH, can: e.can || [] }] };
    if (e.type === 'named') return d ? change(s, d.id, { title: e.title }) : s;
    if (e.type === 'described') return d ? change(s, d.id, { params: e.params, can: e.can || d.can }) : s;
    if (e.type === 'show') return d && d.phase !== 'idle' && d.can.includes(SPECTRUM) && s.current !== d.id ? { ...s, current: d.id } : s;
    if (e.type === 'inspect') return d && d.phase !== 'idle' && s.inspected !== d.id ? { ...s, inspected: d.id } : s;
    const move = MOVES[e.type];
    if (!move) throw new Error(`no such event: ${e.type}`);
    if (!d || !move.from.includes(d.phase)) return s;
    const out = change(s, d.id, { phase: move.to, left: move.to === 'opening' ? LIMIT : 0, why: e.why || '', note: e.note || '' });
    const free = (key) => (out[key] === d.id ? null : out[key]);
    return move.to === 'idle' ? swept({ ...out, current: free('current'), inspected: free('inspected') }) : out;
  }

  /** The device whose controls are open: the one the reader picked, else the one on the page. */
  const opened = (s) => find(s, s.inspected) || find(s, s.current);

  /** The word, the shape and what the device is to the page: the only place that decides them. */
  function look(s, d) {
    const inUse = s.current === d.id;
    const held = d.phase !== 'idle';
    const word = held ? { opening: 'connecting', on: inUse ? 'in use' : 'connected', lost: 'reconnecting', failed: 'stopped' }[d.phase]
      : d.reach ? 'available' : 'away';
    const shape = { opening: 'wait', on: 'on', lost: 'wait', failed: 'off' }[d.phase] || (d.reach ? 'free' : 'off');
    return { inUse, held, word: inUse && s.paused && d.phase === 'on' ? 'paused' : word, shape, name: d.title || d.name, why: d.why };
  }

  function create() {
    let state = START;
    const watchers = new Set();
    return {
      get: () => state,
      /** False when the event changed nothing. */
      send(event) {
        const now = next(state, event);
        if (now === state) return false;
        state = now;
        for (const fn of [...watchers]) fn(state, event);
        return true;
      },
      on(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    };
  }
  g.WaveglassGear = { create, next, look, find, opened, START, LIMIT, SPECTRUM, PHASES: ['idle', 'opening', 'on', 'lost', 'failed'], MOVES };
})(globalThis);

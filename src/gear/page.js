// The devices as the page draws them: one store (src/gear/state.js) and one picture of it, which Alpine
// puts on the page as $store.gear. The top bar, the list, the pane and the switcher read this picture
// and nothing else, so no two of them can say different things about a device.
//
//   const devices = WaveglassDevicesPage     the page's one
//   devices.gear                             the store: send(), get(), on()
//   put = devices.way(name, { title, list, choose(id), acts(device) })   a source of devices, near or far
//       acts   [{ act, label, run(id) }]   what else a row offers; `list` is the id of its rows
//   put([{ id, name, kind, transport, here, about, may }])   which it has now; every source says it alike
//       kind       'radio'  it gives the page a band; 'device'  it is worked in its own pane, beside the band
//       transport  one of TRANSPORTS: how it is reached. It orders the list and decides nothing else
//       here       false: known, but it does not answer now        may   what this page may do with it: [ability]
//   A source reports how a device fares by the store's events, about the device `name:id`.
//   devices.said(words, titles)              the words of the states, in the reader's language, and the titles
//                                            of the ways that bring none
// This file is loaded before Alpine, which fires alpine:init as it starts.
(function (g) {
  const { create, look, find, opened, SPECTRUM } = g.WaveglassGear;
  // told apart by shape as well as by colour: a disc, a ring that waits, an empty ring, a square
  const DOT = { on: 'rounded-full bg-success', wait: 'rounded-full border-2 border-warning motion-safe:animate-pulse', free: 'rounded-full border-2 border-default-strong', off: 'rounded-xs bg-danger' };
  const dot = (shape) => `inline-block w-2.5 h-2.5 shrink-0 ${DOT[shape]}`;
  // the owner's own radios far away stand first, what is built in last; within one, as the sources came
  const TRANSPORTS = ['webrtc', 'room', 'usb', 'serial', 'http', 'page'];
  const KINDS = { radio: [SPECTRUM], device: [] };
  const NONE = { id: '', name: '', about: '', word: '', why: '', dot: dot('free'), held: false, live: false, inUse: false, note: '', can: [] };

  function make() {
    const gear = create();
    const ways = new Map(); // in the order of the list
    let words = (w) => w;
    let titles = {};
    let store = null;
    const key = (d) => d.id.slice(d.way.length + 1);
    /** One device, as every place shows it. */
    function row(s, d) {
      const l = look(s, d);
      const spectrum = d.can.includes(SPECTRUM);
      return { id: d.id, name: l.name, about: d.about, word: words(l.word), why: l.held && d.phase !== 'on' ? words(l.why) || l.why : '', note: d.note, dot: dot(l.shape), held: l.held, live: d.phase === 'on', inUse: l.inUse,
        can: [...d.can, ...(d.params.length ? ['params'] : [])], attrs: { [`data-${d.way}`]: key(d) }, pressed: spectrum ? String(l.inUse) : null,
        acts: ways.get(d.way).acts(d).map(({ act, label }) => ({ act, label })) };
    }
    function picture(s) {
      const at = find(s, s.current);
      const shown = at ? row(s, at) : { ...NONE, word: words('no device') };
      const seen = opened(s);
      return {
        groups: [...ways].map(([way, w]) => ({ way, title: w.title || titles[way] || '', list: w.list, rank: w.rank, devices: s.devices.filter((d) => d.way === way).map((d) => row(s, d)) }))
          .filter((x) => x.devices.length).sort((a, b) => a.rank - b.rank),
        // why it stopped, or what it says of itself while it runs, says more than the state's word alone
        now: { ...shown, state: (at && !(s.paused && at.phase === 'on') && (shown.why || (at.phase === 'on' && at.note))) || shown.word },
        open: seen ? row(s, seen) : NONE,
        held: s.devices.filter((d) => d.phase !== 'idle').map((d) => row(s, d)),
      };
    }
    function paint() { if (store) Object.assign(store, picture(gear.get())); }
    gear.on(paint);
    /** Alpine's own store: the picture, and the three things a reader can do to it. */
    function attach(alpine) {
      alpine.store('gear', { ...picture(gear.get()),
        can(what) { return this.open.live && this.open.can.includes(what); },
        choose(id) { const d = find(gear.get(), id); ways.get(d.way).choose(key(d)); },
        act(id, name) { const d = find(gear.get(), id); ways.get(d.way).acts(d).find((a) => a.act === name).run(key(d)); },
        inspect(id) { gear.send({ type: 'inspect', id }); } });
      store = alpine.store('gear');
    }
    return { gear, attach, picture: () => picture(gear.get()),
      way(id, { title = '', list = `${id}-list`, choose, acts = () => [] }) {
        const w = { title, list, choose, acts, rank: TRANSPORTS.length };
        ways.set(id, w);
        return (entries) => {
          for (const e of entries) {
            if (!KINDS[e.kind]) throw new Error(`${id}:${e.id}: no such kind: ${e.kind}`);
            if (!TRANSPORTS.includes(e.transport)) throw new Error(`${id}:${e.id}: no such transport: ${e.transport}`);
          }
          w.rank = Math.min(w.rank, ...entries.map((e) => TRANSPORTS.indexOf(e.transport)));
          gear.send({ type: 'seen', way: id, devices: entries.map((e) => ({ id: `${id}:${e.id}`, name: e.name, about: e.about, reach: e.here !== false, can: [...KINDS[e.kind], ...(e.may || [])] })) });
          paint();
        };
      },
      said(fn, more = {}) { words = fn; titles = more; paint(); } };
  }
  g.WaveglassDevicesPage = make();
  g.WaveglassDevicesPage.make = make;
  g.WaveglassDevicesPage.TRANSPORTS = TRANSPORTS;
  g.document?.addEventListener('alpine:init', () => g.WaveglassDevicesPage.attach(g.Alpine));
})(globalThis);

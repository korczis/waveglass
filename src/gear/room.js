// A device on one computer, shown on another: the host's page has it, a guest's page opened the link.
// They meet in a room at the gate (native/server/rooms.rs), which keeps what they say for a moment and cannot
// read it: every item is sealed with a key that is in the link alone, behind its #.
//
//   key()                              a new link's key
//   host({ key, post, press, … })      shows the screen, and presses a button only for the guest its owner allowed
//     .frame(bytes) .facts({ name, about, width, height })   what the device shows and says of itself
//     .allow(guest, ms) .stop()        the owner's word: good for one guest and that long
//     .guests()                        who is here: [{ id, name, asks }]
//   guest({ key, post, name, … })      .ask() .press(key, long)
//     onState({ here, facts, asks, until })  is the device there, is this page's question open, and until when may it press
//
// `post(room, side, body)` is one request to the gate. A guest's page is not trusted: whether a button is
// pressed is decided by the host alone (may; proofs/Waveglass/Share.lean).
(function (g) {
  'use strict';
  const FRAME_MS = 250; // a frame at most this often: the newest, never a queue
  const HERE_MS = 15000; // a guest says that it is here
  const GONE_MS = 40000;
  const PRESS_MS = 60; // a button at most this often
  const GUESTS = 8;
  const NAME = 40;
  const KEYS = ['up', 'down', 'left', 'right', 'ok', 'back'];
  const enc = new TextEncoder();
  const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const to64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const from64 = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const chance = (n) => crypto.getRandomValues(new Uint8Array(n));
  const key = () => to64(chance(32));
  const good = (k) => /^[\w-]{43}$/.test(k);

  /** What the two ends make of the link's key: the room's name, and a seal the gate has no part in. */
  async function room(k) {
    const base = await crypto.subtle.importKey('raw', enc.encode(k), 'HKDF', false, ['deriveBits', 'deriveKey']);
    const how = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(`waveglass ${info}`) });
    const id = hex(new Uint8Array(await crypto.subtle.deriveBits(how('room'), base, 128)));
    const seal = await crypto.subtle.deriveKey(how('seal'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const box = (side, iv) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(side) }); // an item is good from its own side only
    return { id,
      async close(side, what) {
        const iv = chance(12);
        const shut = new Uint8Array(await crypto.subtle.encrypt(box(side, iv), seal, enc.encode(JSON.stringify(what))));
        return to64(Uint8Array.of(...iv, ...shut));
      },
      /** What was sealed by `side`, or null: anybody can put a text in a room whose name they know. */
      async open(side, item) {
        try {
          const all = from64(item);
          return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(box(side, all.slice(0, 12)), seal, all.slice(12))));
        } catch (_) { return null; }
      } };
  }

  /** The owner's word: for one guest, until a moment, and not faster than a hand presses. */
  const may = (word, guest, at, last) => word !== null && word.guest === guest && at < word.until && at - last >= PRESS_MS;

  /** What a host says of its device, held to what a page can show. */
  const factsOf = (m) => {
    const of = Object(m);
    const side = (n, most, d) => (Number.isInteger(n) && n > 0 && n <= most ? n : d);
    return { name: String(of.name || '').slice(0, NAME), about: String(of.about || '').slice(0, 200), width: side(of.width, 512, 128), height: side(of.height, 512, 64) };
  };

  /** One side's talk with the gate: it listens until it is closed, and says what it is given in order. */
  function talk({ side, post, k, onItem, onUp, nap, pause }) {
    const other = side === 'host' ? 'guest' : 'host';
    let open = true;
    let after = null;
    let last = Promise.resolve();
    const there = room(k);
    async function listen() {
      const r = await there;
      for (let lost = 0; open;) {
        try {
          const said = await post(r.id, side, { after, say: [], hold: after !== null });
          if (!open) return;
          if (after !== null) for (const item of said.heard) { const what = await r.open(other, item); if (what && open) await onItem(what); }
          if (after === null || lost) onUp(true);
          after = said.at;
          lost = 0;
        } catch (e) {
          if (!open) return;
          onUp(false, e);
          await nap(pause(lost));
          lost += 1;
        }
      }
    }
    listen();
    return {
      say(what) {
        last = last.then(async () => { const r = await there; if (open) await post(r.id, side, { after: null, say: [await r.close(side, what)], hold: false }); }).catch(() => {}); // the listener says that the gate is away
        return last;
      },
      close() { open = false; },
    };
  }

  function host({ key: k, post, press, onChange = () => {}, nap, pause, now = Date.now, every = setInterval, timer = setTimeout }) {
    const me = hex(chance(8)); // this run: what was said to an earlier one is not taken again
    const here = new Map(); // guest -> { name, seen, n, asks }
    let word = null;
    let last = 0;
    let about = {};
    let shown = null;
    let due = null;
    const line = talk({ side: 'host', post, k, nap, pause, onUp: (up) => { if (up) tell(true); }, onItem: async (m) => {
      if (m.do === 'here' && typeof m.id === 'string' && here.size < GUESTS && !here.has(m.id)) {
        here.set(m.id, { name: String(m.name).slice(0, NAME), seen: now(), n: 0, asks: false });
        onChange();
        tell();
      }
      const who = here.get(m.id);
      if (!who) return;
      who.seen = now();
      who.name = String(m.name || '').slice(0, NAME);
      if (m.do === 'here') soon(); // a screen that stands still would look like a device that is gone
      if (m.to !== me || !(m.n > who.n)) return; // said to an earlier run, or said again
      who.n = m.n;
      if (m.do === 'ask' && !who.asks) { who.asks = true; onChange(); soon(); }
      if (m.do === 'press' && KEYS.includes(m.key) && may(word, m.id, now(), last)) { last = now(); await press(m.key, m.long === true).catch(() => {}); }
    } });
    /** The device as it is now, to everybody here; nobody here, nothing said, but for a call at the start:
     *  who waited for this device says then that it is here. */
    function tell(call = false) {
      due = null;
      if (call || here.size) line.say({ do: 'is', me, about, asks: [...here].filter(([, w]) => w.asks).map(([id]) => id), word: word && { guest: word.guest, left: word.until - now() }, ...(shown && { screen: to64(shown) }) });
    }
    const soon = () => { if (due === null) due = timer(() => tell(), FRAME_MS); };
    function stop() { word = null; onChange(); tell(); }
    const sweep = every(() => {
      const before = here.size;
      for (const [id, who] of here) if (now() - who.seen > GONE_MS) here.delete(id);
      if (word && (now() >= word.until || !here.has(word.guest))) stop(); else if (here.size !== before) onChange();
    }, 1000);
    return {
      frame(bytes) { shown = bytes.slice(); soon(); },
      facts(said) { about = said; soon(); },
      guests: () => [...here].map(([id, { name, asks }]) => ({ id, name, asks })),
      word: () => word,
      allow(guest, ms) {
        if (!here.has(guest)) return;
        here.get(guest).asks = false;
        word = { guest, until: now() + ms };
        onChange();
        tell();
      },
      refuse(guest) { if (here.has(guest)) here.get(guest).asks = false; onChange(); soon(); },
      stop,
      async close() { clearInterval(sweep); word = null; here.clear(); await line.say({ do: 'over', me }); line.close(); },
    };
  }

  function guest({ key: k, post, name = '', onFrame, onState, nap, pause, now = Date.now, every = setInterval }) {
    const me = hex(chance(8));
    let to = '';
    let n = 0;
    let heard = 0;
    let state = { here: false, facts: factsOf(), asks: false, until: 0 };
    const set = (more) => { state = { ...state, ...more }; onState(state); };
    const say = (what) => { n += 1; return line.say({ id: me, name: typeof name === 'function' ? name() : name, to, n, ...what }); };
    const line = talk({ side: 'guest', post, k, nap, pause, onUp: (up) => { if (up) say({ do: 'here' }); else set({ here: false, until: 0 }); }, onItem: (m) => {
      if (m.do === 'over') { to = ''; set({ here: false, until: 0 }); return; }
      heard = now();
      const other = to !== m.me;
      to = m.me;
      if (other) say({ do: 'here' });
      set({ here: true, facts: factsOf(m.about), asks: Array.isArray(m.asks) && m.asks.includes(me), until: m.word && m.word.guest === me ? now() + m.word.left : 0 });
      if (m.screen) onFrame(from64(m.screen));
    } });
    const beat = every(() => { if ((state.here || !heard) && now() - heard > GONE_MS) set({ here: false, until: 0 }); say({ do: 'here' }); }, HERE_MS);
    return { id: me, ask: () => say({ do: 'ask' }), press: (which, long = false) => say({ do: 'press', key: which, long }), close() { clearInterval(beat); line.close(); } };
  }

  /** One request to the gate at `base`; its refusal as an error with its status. */
  const gate = (base, fetcher = fetch) => async (id, side, body) => {
    const res = await fetcher(`${base}/rooms/${id}/${side}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(35000) }); // past the 25 s it holds
    const said = await res.json();
    if (!res.ok) throw Object.assign(new Error(said.error), { status: res.status });
    return said;
  };
  g.WaveglassRoom = { key, good, room, may, host, guest, gate, FRAME_MS, HERE_MS, GONE_MS, PRESS_MS };
})(globalThis);

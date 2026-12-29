// Devices on one computer, shown on another: the host's page has them, a guest's page opened the link. One link
// is good for all its owner shares. They meet in a room at the gate (native/server/rooms.rs), which keeps what
// they say for a moment and cannot read it: every item is sealed with a key that is in the link alone, behind its #.
//
//   await create()                     a new link: { key, secret }. The link has the key; the secret stays with its owner
//   host({ key, secret, post, press, how, … })   shows screens, and carries out what the guests press, as its owner chose
//     .choose(how)                     'press': a guest's button is pressed at once; 'ask': its owner confirms each one;
//                                      'none': nothing is pressed for a guest. What waited is let go
//     .last()                          the last press made at once, { id, name, d, key, long, how: 'pressed' | 'failed' }, or null
//     .unit(d, facts) → { frame(bytes), facts({ name, about, width, height, keys, rest }), end() }   one device, by a short name
//     .wishes()                        the presses wished for, the oldest first: [{ id, guest, d, key, long, until, moved }]; `moved`: the
//                                      picture is one the owner has not looked at since the wish was made
//     .confirm(id) .drop(id)           the owner's word about one wish: it is pressed once, or it is not
//     .show(id)                        this wish stands before the owner, beside the live picture, from now on
//     .looked(id)                      the owner has looked at what it showed since
//     .guests()                        who says that they are here: [{ id, name, twin }]
//     .gate()                          'asking' | 'up' | 'full' | 'away' | 'none': how the meeting place answers; 'none': it has no rooms at all
//   guest({ key, post, name, … })      .wish(d, key, long)      a button was pressed here
//     onState({ here, why, units: Map(d → { facts }), may, sent, wish, ended })   what is shared now; `may`: 'press' | 'ask' | 'none', as its
//                                      owner chose; `sent`: a press on its way, { d, key }, or null; the button this page wishes for and has
//                                      no answer about, { d, key }, or null; how the last one ended, { d, key, how: one of ENDS, direct }, or null;
//                                      `why` it is not here: 'nobody' | 'away' | 'full'
//   sign(id)                           a guest's name in the room as two people can compare it
//
// The gate keeps items and may give them again, so each end takes only what is new. A guest sends a challenge made by chance,
// and believes a run of the host only after a signed answer that carries it. The host numbers what it took of
// each guest.
//
// Whether a guest's press goes to the device at once is the owner's choice, made in their page; nothing a guest or the
// gate says changes it. Presses made at once wait in one line. Each guest counts theirs, so one that is late, too many
// or lost on the way is not pressed, and nothing that guest sent after it either: in a menu the button after a missing one
// does something else. A press is whole, down and up, made here, so a guest who is lost holds no button down.
//
// Where the owner confirms each one, a press of a guest is a wish: the owner confirms or drops it, and one word presses
// one button once. A wish is old a minute after the host said what its guest answers, by the host's own clock,
// so one the gate kept back is not younger than it is. It names the picture it was made over; while the device shows another,
// one its owner has not looked at since, it is not confirmed. A guest has one wish open, and a new one never takes its
// place, so the button under the owner's finger stays the one they read (proofs/Waveglass/Share.lean).
//
// Everybody signs what they say. The link's key is the digest of the host's public key, so nobody who has the link can
// pass for the host; a guest's name in the room is the digest of its own, so no guest can wish in another's name.
// `post(room, side, body)` is one request to the gate.
(function (g) {
  'use strict';
  const FRAME_MS = 250; // a frame at most this often: the newest, never a queue
  const HERE_MS = 15000; // a guest says that it is here
  const GONE_MS = 40000;
  const WISH_MS = 60000; // from then on a wish is old
  const PICTURES = 64; // a device's last ones, told apart by what they show
  const LATE_MS = 5000; // a press made at once is no use later: the screen it was made for is gone
  const WAITING = 4; // presses of one guest in the line
  const MADE = 256; // presses a guest's page remembers by their number
  const GAP_MS = 100; // from one press to the next
  const HOW = ['press', 'ask', 'none'];
  const ENDS = ['pressed', 'dropped', 'old', 'failed', 'stopped', 'late', 'many', 'lost'];
  const GUESTS = 8;
  const UNITS = 8;
  const NAME = 40;
  const ABOUT = 100;
  const PLACES = 9; // of a button: three in a row, three rows
  const PAIR = { name: 'ECDSA', namedCurve: 'P-256' };
  const SIGNED = { name: 'ECDSA', hash: 'SHA-256' };
  const { subtle } = crypto;
  const enc = new TextEncoder();
  const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const to64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const from64 = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const chance = (n) => crypto.getRandomValues(new Uint8Array(n));
  /** Eight signs of a guest's name in the room: a friend reads them out, and no other guest can choose theirs. */
  function sign(id) {
    const bits = from64(id).slice(0, 5).reduce((n, b) => n * 256 + b, 0);
    const all = Array.from({ length: 8 }, (_, i) => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Math.floor(bits / 32 ** (7 - i)) % 32]).join('');
    return `${all.slice(0, 4)}-${all.slice(4)}`;
  }
  const same = (name) => name.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const digest = async (bytes) => to64(new Uint8Array(await subtle.digest('SHA-256', bytes)));
  const good = (k) => /^[\w-]{43}$/.test(k);
  const unitName = (d) => typeof d === 'string' && /^[\w-]{1,40}$/.test(d);
  /** A text somebody else wrote, short and without what is not seen (a turned line, a hidden sign). */
  const plain = (text, most) => (typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').slice(0, most) : '');

  /** Who speaks: `secret` is one made before, or null for one that lives as long as the page. */
  async function voice(secret = null) {
    const keys = secret ? null : await subtle.generateKey(PAIR, true, ['sign']);
    const jwk = secret ? JSON.parse(secret) : await subtle.exportKey('jwk', keys.privateKey);
    const sign = secret ? await subtle.importKey('jwk', jwk, PAIR, false, ['sign']) : keys.privateKey;
    const open = Uint8Array.of(4, ...from64(jwk.x), ...from64(jwk.y)); // the public key as a point
    return { id: await digest(open), open: to64(open), secret: () => JSON.stringify(jwk),
      sign: async (text) => to64(new Uint8Array(await subtle.sign(SIGNED, sign, enc.encode(text)))) };
  }
  async function create() { const v = await voice(); return { key: v.id, secret: v.secret() }; }

  /** What the two ends make of the link's key: the room's name, and a seal the gate has no part in. */
  async function room(k) {
    const base = await subtle.importKey('raw', enc.encode(k), 'HKDF', false, ['deriveBits', 'deriveKey']);
    const how = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(`waveglass ${info}`) });
    const id = hex(new Uint8Array(await subtle.deriveBits(how('room'), base, 128)));
    const seal = await subtle.deriveKey(how('seal'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const box = (side, iv) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(side) }); // an item is good from its own side only
    const signed = (side, text) => `waveglass ${id} ${side}\n${text}`;
    return { id,
      async close(side, what, who) {
        const iv = chance(12);
        const text = JSON.stringify(what);
        const all = JSON.stringify([who.open, await who.sign(signed(side, text)), text]);
        const shut = new Uint8Array(await subtle.encrypt(box(side, iv), seal, enc.encode(all)));
        return to64(Uint8Array.of(...iv, ...shut));
      },
      /** What was said by `side` and by whom, { from, what }; null for what nobody sealed and signed so. The host is
       *  the one whose public key the link names. */
      async open(side, item) {
        try {
          const all = from64(item);
          const [open, sig, text] = JSON.parse(new TextDecoder().decode(await subtle.decrypt(box(side, all.slice(0, 12)), seal, all.slice(12))));
          const from = await digest(from64(open));
          const key = await subtle.importKey('raw', from64(open), PAIR, false, ['verify']);
          const is = (side === 'guest' || from === k) && await subtle.verify(SIGNED, key, from64(sig), enc.encode(signed(side, text)));
          return is ? { from, what: Object(JSON.parse(text)) } : null;
        } catch (_) { return null; }
      } };
  }

  /** Whether a wish may be confirmed now: it stands before its owner, is not old, and the device shows the picture it was
   *  made over or one the owner has looked at with it. */
  const may = (wish, at, picture) => !!wish && wish.met !== null && at < wish.until && wish.seen.includes(picture);
  /** The wishes nobody has answered, one of a guest, and what the owner has seen with each; and the line of presses made at
   *  once. `how` is the owner's choice, one of HOW. It waits for nothing and knows no page and no gate:
   *  proofs/Waveglass/Share.lean proves these steps, and its runs are played here too (scripts/proven.mjs). */
  function desk(how = 'ask') {
    let line = []; // { guest, d, key, …, at: when it was made, miss, turn }
    const past = new Map(); // guest → { miss: how many of theirs were refused, turn: which one came last since }
    const of = (guest) => { if (!past.has(guest)) past.set(guest, { miss: 0, turn: 0 }); return past.get(guest); };
    const refuse = (guest) => { const p = of(guest); p.miss += 1; p.turn = 0; };
    let open = []; // { id, guest, d, key, …, until, seen: the pictures looked at, met: those shown with it, null before it stood before the owner }
    let ids = 0;
    const now = new Map(); // device → the number of its picture
    const find = (id) => open.find((w) => w.id === id);
    return {
      all: () => open,
      picture: (d) => now.get(d),
      moved: (w) => !w.seen.includes(now.get(w.d)),
      /** The wish, or null where this guest has one that stands: none takes the place of another. */
      add({ over, ...wish }) {
        if (open.some((w) => w.guest === wish.guest)) return null;
        ids += 1;
        const w = { id: ids, ...wish, seen: [over], met: null };
        open.push(w);
        return w;
      },
      show(d, p) { now.set(d, p); for (const w of open) if (w.d === d && w.met) w.met.push(p); },
      stand(id) { const w = find(id); if (w && !w.met) w.met = [now.get(w.d)]; },
      look(id) { const w = find(id); if (w && w.met) w.seen.push(...w.met); },
      /** The wish the owner's word is about, taken out: a second word finds none. Null where it may not be confirmed. */
      take(id, at) {
        const w = find(id);
        if (how !== 'ask' || !w || !may(w, at, now.get(w.d))) return null;
        open = open.filter((x) => x !== w);
        return w;
      },
      /** Those that `which` names are taken out, and given. */
      out(which) { const gone = open.filter(which); open = open.filter((w) => !gone.includes(w)); return gone; },

      how: () => how,
      misses: (guest) => of(guest).miss,
      /** The owner's choice. What waited is let go, and given: of the line the first of each guest. */
      choose(next) {
        const gone = [...open, ...this.cut(() => true)];
        for (const w of open) refuse(w.guest);
        open = [];
        how = next;
        return gone;
      },
      /** A press that came: 'waits' in the line, 'asks' the owner, or why it is not made. Null for one that is not looked
       *  at: its guest had not heard yet that one before it was refused. */
      sent(w, now) {
        const p = of(w.guest);
        if (w.miss !== p.miss) return null;
        if (how === 'ask' && this.add(w)) { p.turn = Math.max(p.turn, w.turn); return 'asks'; }
        const no = how === 'none' ? 'stopped' : how === 'ask' ? 'many' : w.turn !== p.turn + 1 ? 'lost' : line.filter((x) => x.guest === w.guest).length >= WAITING ? 'many' : now - w.at > LATE_MS ? 'late' : null;
        if (no) { refuse(w.guest); return no; }
        p.turn = w.turn;
        line.push(w);
        return 'waits';
      },
      /** The press whose turn it is, { w }, taken out; { w, how: 'late' } for one that waited too long; null for none. */
      next(now) {
        const [w] = line;
        if (!w) return null;
        if (now - w.at > LATE_MS) { this.cut((x) => x === w); return { w, how: 'late' }; }
        line.shift();
        return { w };
      },
      /** A press that `which` names is not made, nor any its guest sent after it: the first of each guest is given. The
       *  presses of `guest` go in any case: one of theirs that had its turn failed. */
      cut(which, guest = null) {
        const first = new Map();
        for (const w of line) if (which(w) && !first.has(w.guest)) first.set(w.guest, w);
        const all = new Set([...first.keys(), ...(guest === null ? [] : [guest])]);
        all.forEach(refuse);
        line = line.filter((w) => !all.has(w.guest));
        return [...first.values()];
      },
    };
  }
  const short = (id) => id.slice(0, 16); // a guest in the lists that go with every picture

  /** Why the gate does not help: it has nobody of that name, it is `busy`, or it is not reached. */
  const why = (e, busy) => ({ 404: 'nobody', 429: busy }[e.status] || 'away');
  const fresh = () => to64(chance(9));

  /** A device's buttons as they are sent, 'key|label|on|at' each: short, for they go with every frame, and an item
   *  has to fit the gate. A key has 12 letters at most and a label 16; a button that is not so is not shared. */
  const BUTTON = /^([\w-]{1,12})\|(?! )([ -+\--{}~]{1,16})\|(Arrow(?:Up|Down|Left|Right)|Enter|Backspace|[0-9a-z]|)\|([1-9])$/;
  const line = ({ key, label, on, at }) => [[key, label, on, at].join('|'), [key, label, '', at].join('|')].find((l) => BUTTON.test(l)); // a key that leaves the screen, as Tab does, works no button
  /** The buttons told in `said`: one for each place and each name, and no other thing. The host tells itself so too. */
  function keysOf(said) {
    const all = [];
    for (const one of typeof said === 'string' ? said.split(',').slice(0, PLACES) : []) {
      const is = BUTTON.exec(one);
      if (is && !all.some((k) => k.key === is[1] || k.at === Number(is[4]))) all.push({ key: is[1], label: is[2], on: is[3], at: Number(is[4]) });
    }
    return all;
  }
  /** What is sent of a device. */
  const sent = ({ name, about, keys = [], ...more }) => ({ name: plain(name, NAME), about: plain(about, ABOUT), keys: keys.map(line).filter(Boolean).join(','), ...more });
  /** What a host says of its device, held to what a page can show. */
  const factsOf = (m) => {
    const of = Object(m);
    const side = (n, most, d) => (Number.isInteger(n) && n > 0 && n <= most ? n : d);
    return { name: plain(of.name, NAME), about: plain(of.about, ABOUT), width: side(of.width, 512, 128), height: side(of.height, 512, 64), keys: keysOf(of.keys), rest: of.rest === true };
  };

  /** One side's talk with the gate: it listens until it is closed, and says what it is given in order. */
  function talk({ side, post, k, who, onItem, onUp, nap, pause }) {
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
          if (after !== null) for (const item of said.heard) { const heard = await r.open(other, item); if (heard && open) await onItem(heard.what, heard.from); }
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
        last = last.then(async () => { const [r, me] = await Promise.all([there, who]); if (open) await post(r.id, side, { after: null, say: [await r.close(side, what, me)], hold: false }); }).catch(() => {}); // the listener says that the gate is away
        return last;
      },
      close() { open = false; },
    };
  }

  function host({ key: k, secret, post, press, how = 'ask', onChange = () => {}, nap, pause, now = Date.now, every = setInterval, timer = setTimeout }) {
    const me = hex(chance(8)); // this run: what was said to an earlier one is not taken again
    const here = new Map(); // guest → { name, seen, c: its challenge, until it knows this run, ended: how its last wish ended }
    const turned = new Map(); // guest → its challenge: who came when all places were taken, until they are told
    let door = 'asking';
    const count = new Map(); // guest → the newest item taken, kept when the guest is gone: the gate could give an old press again
    const units = new Map(); // device → { about, keys: the names of its buttons, rest, shown, pictures: what it showed → its number, due }
    let turning = null;
    const wishes = desk(how);
    let last = null;
    let busy = false; // a press is being made
    let pictures = 0;
    let n = 0;
    const line = talk({ side: 'host', post, k, who: voice(secret), nap, pause, onUp: (up, e) => { const is = up ? 'up' : e.status === 404 ? 'none' : why(e, 'full'); if (door !== is) { door = is; onChange(); } if (up) all(true); }, onItem: async (m, from) => {
      const c = m.to !== me && typeof m.c === 'string' && /^[\w-]{1,16}$/.test(m.c) ? m.c : null;
      if (m.do === 'here' && !here.has(from)) {
        if (here.size >= GUESTS) { turn(from, c); return; }
        // one who was away longer reads anew how many of their presses were refused
        const miss = wishes.misses(from);
        here.set(from, { name: plain(m.name, NAME), seen: now(), c, ended: miss ? [short(from), 0, 'lost', miss] : null });
        onChange();
        all();
      }
      const guest = here.get(from);
      if (!guest) return;
      guest.seen = now();
      if (!wishes.all().some((w) => w.guest === from)) guest.name = plain(m.name, NAME); // the one the owner is asked about stays
      if (m.do === 'here') { guest.c = c; for (const d of units.keys()) soon(d); } // a screen that stands still would look like a device that is gone
      if (m.to !== me || !Number.isSafeInteger(m.n) || m.n <= (count.get(from) || 0)) return; // said to an earlier run, or said again
      count.set(from, m.n);
      const u = units.get(m.d);
      if (m.do !== 'wish' || ![m.t, m.s, m.miss, m.turn].every((x) => Number.isSafeInteger(x) && x >= 0) || m.t > now()) return;
      const there = u && u.keys.has(m.key) && !u.rest && u.shown;
      if (!there && wishes.how() === 'ask') return;
      const w = { guest: from, n: m.n, d: m.d, key: m.key, long: m.long === true, until: m.t + WISH_MS, over: m.over, at: Math.min(now(), m.t + m.s), miss: m.miss, turn: there ? m.turn : 0 }; // no press is number 0
      const is = wishes.sent(w, now());
      if (!is) return;
      if (is !== 'asks' && is !== 'waits') { end(w, is); return; }
      guest.ended = null;
      if (is === 'waits') { pump(); return; }
      onChange();
      soon(m.d);
      age();
    } });
    /** A press or a wish is over, one way or another, and its guest is told which, and how many were refused so far. */
    function end(wish, is) {
      if (here.has(wish.guest)) here.get(wish.guest).ended = [short(wish.guest), wish.n, is, wishes.misses(wish.guest)];
      onChange();
      for (const d of units.keys()) soon(d); // on any of them: the one it was for may be gone
    }
    const drop = (which, is) => { for (const w of [...wishes.out(which), ...wishes.cut(which)]) end(w, is); };
    /** The line is worked off, one press after another. */
    async function pump() {
      if (busy) return;
      busy = true;
      for (let x = wishes.next(now()); x; x = wishes.next(now())) {
        const { w } = x;
        if (x.how) { end(w, x.how); continue; }
        const { name } = here.get(w.guest); // what a guest who is gone sent is not in the line
        let is = 'pressed';
        try { await press(w.d, w.key, w.long); } catch (_) { is = 'failed'; wishes.cut(() => false, w.guest); }
        last = { id: w.guest, name, d: w.d, key: w.key, long: w.long, how: is };
        end(w, is);
        await new Promise((r) => { timer(r, GAP_MS); });
      }
      busy = false;
    }
    const age = () => drop((w) => now() >= w.until || !here.has(w.guest), 'old');
    const say = (what) => { n += 1; const ans = [...here.values()].map((w) => w.c).filter(Boolean); return line.say({ do: 'is', me, n, may: wishes.how(), has: [...units.keys()], ...(ans.length && { ans }), ...what }); };
    /** Nine are too many: the ninth is told so, all of them in one item a moment. */
    function turn(guest, c) {
      if (c && turned.size < GUESTS) turned.set(guest, c);
      if (turning === null) turning = timer(() => { turning = null; say({ full: [...turned.keys()], ans: [...turned.values()] }); turned.clear(); }, FRAME_MS);
    }
    /** One device as it is now, to everybody here; nobody here, nothing said, but for a call at the start:
     *  who waited for its host says then that it is here. */
    function tell(d, call = false) {
      const u = units.get(d);
      if (!u) return;
      u.due = null;
      if (call || here.size) say({ d, about: u.about, t: now(), wishes: wishes.all().filter((w) => w.d === d).map((w) => [short(w.guest), w.n, w.key]), ended: [...here.values()].map((w) => w.ended).filter(Boolean), ...(u.shown && { p: wishes.picture(d), screen: u.shown }) });
    }
    const all = (call) => { for (const d of units.keys()) tell(d, call); };
    function soon(d) { const u = units.get(d); if (u.due === null) u.due = timer(() => tell(d), FRAME_MS); }
    const sweep = every(() => {
      const before = here.size;
      for (const [id, who] of here) if (now() - who.seen > GONE_MS) here.delete(id);
      age();
      if (here.size !== before) onChange();
    }, 1000);
    return {
      unit(d, about = {}) {
        const said = (facts) => { const about_ = sent(facts); return { about: about_, rest: facts.rest === true, keys: new Set(keysOf(about_.keys).map((k) => k.key)) }; };
        units.set(d, { ...said(about), shown: null, pictures: new Map(), due: null });
        tell(d, true);
        return {
          /** A picture shown before keeps its number: a screen that moves in a circle comes to an end of new ones. */
          frame(bytes) {
            const u = units.get(d);
            u.shown = to64(bytes);
            const known = u.pictures.get(u.shown);
            if (!known) pictures += 1;
            const p = known || pictures;
            u.pictures.set(u.shown, p);
            if (u.pictures.size > PICTURES) u.pictures.delete(u.pictures.keys().next().value);
            if (p === wishes.picture(d)) return;
            wishes.show(d, p);
            soon(d);
            onChange();
          },
          facts(more) {
            const u = units.get(d);
            Object.assign(u, said(more));
            drop((w) => w.d === d && (u.rest || !u.keys.has(w.key)), 'dropped');
            soon(d);
          },
          end() {
            units.delete(d);
            wishes.out((w) => w.d === d);
            const gone = wishes.cut((w) => w.d === d);
            say({});
            for (const w of gone) end(w, 'dropped');
          },
        };
      },
      guests: () => [...here].map(([id, { name }]) => ({ id, name, twin: [...here].some(([x, w]) => x !== id && same(w.name) === same(name)) })),
      gate: () => door,
      wishes: () => wishes.all().map((w) => ({ id: w.id, guest: w.guest, d: w.d, key: w.key, long: w.long, until: w.until, moved: wishes.moved(w) })),
      last: () => last,
      choose(next) {
        if (next === wishes.how()) return;
        for (const w of wishes.choose(next)) end(w, next === 'none' ? 'stopped' : 'dropped');
        all();
        onChange();
      },
      show: (id) => wishes.stand(id),
      looked(id) { wishes.look(id); onChange(); },
      /** The one place a guest's button is pressed. */
      async confirm(id) {
        const w = wishes.take(id, now());
        if (!w) return false;
        let how = 'pressed';
        try { await press(w.d, w.key, w.long); } catch (_) { how = 'failed'; }
        end(w, how);
        return how === 'pressed';
      },
      drop(id) { drop((w) => w.id === id, 'dropped'); },
      async close() { clearInterval(sweep); wishes.choose('none'); here.clear(); units.clear(); await say({}); line.close(); },
    };
  }

  const mineOf = (list, id) => (Array.isArray(list) ? list : []).find((w) => Array.isArray(w) && w[0] === short(id));
  function guest({ key: k, post, name = '', onFrame, onState, nap, pause, now = Date.now, every = setInterval }) {
    const mine = voice();
    let to = ''; // the run of the host that answered this page
    let c = fresh();
    let called = ''; // the run that was asked to
    let n = 0;
    let taken = 0; // the newest item of this run of the host
    let heard = 0;
    let asked = null; // the wish nobody has answered, { d, key, n, until }
    let sent = null; // the newest press made at once that nothing is known of, { d, key, n }
    let ended = null;
    let may = 'ask'; // as the host says
    let run = ''; // whose the counts below are: they go on when the same run is found again
    let miss = 0; // presses refused, as far as this page was told
    let turn = 0; // presses since
    let made = new Map(); // the number of an item → the press in it, the last ones
    let state = { here: false, units: new Map(), may, sent, wish: null, ended: null };
    const set = (here, units, reason = '') => { state = { here, why: reason, units, may, sent, wish: asked, ended }; onState(state); };
    const finish = (how) => { ended = { d: asked.d, key: asked.key, how, direct: false }; asked = null; };
    /** How a press ended, as the host says. */
    function heardOf([, of, how, refused]) {
      if (!ENDS.includes(how)) return;
      const more = Number.isSafeInteger(refused) && refused > miss;
      if (more) { miss = refused; turn = 0; }
      if (asked && of === asked.n) finish(how);
      else if (more || (sent && of === sent.n)) { ended = made.has(of) ? { ...made.get(of), how, direct: true } : null; sent = null; }
    }
    /** Nothing is shown as true now. The host has to prove itself anew: what the gate kept back is no proof. */
    const away = (reason) => { to = ''; called = ''; asked = null; sent = null; ended = null; set(false, state.units, reason); };
    const greet = () => say({ do: 'here', c });
    const say = (what) => { n += 1; return line.say({ name: typeof name === 'function' ? name() : name, to, n, ...what }); };
    const line = talk({ side: 'guest', post, k, who: mine, nap, pause, onUp: (up, e) => { if (up) greet(); else away(why(e, 'full')); }, onItem: async (m) => {
      if (typeof m.me !== 'string' || !m.me || !Number.isSafeInteger(m.n) || (m.me === to && m.n <= taken)) return; // said again
      const { id } = await mine;
      if (m.me !== to) {
        if (!Array.isArray(m.ans) || !m.ans.includes(c)) { if (called !== m.me) { called = m.me; greet(); } return; } // an earlier run, or one that has not heard this page yet
        c = fresh();
        heard = now();
        if (Array.isArray(m.full) && m.full.includes(id)) { away('full'); return; }
        to = m.me;
        if (run !== to) { run = to; miss = 0; turn = 0; made = new Map(); }
        greet();
      }
      may = HOW.includes(m.may) ? m.may : 'ask';
      taken = m.n;
      heard = now();
      const has = Array.isArray(m.has) ? m.has.filter(unitName).slice(0, UNITS) : [];
      const units = new Map([...state.units].filter(([d]) => has.includes(d)));
      if (has.includes(m.d)) {
        units.set(m.d, { facts: factsOf(m.about), p: m.p, t: m.t, got: now() });
        const stands = mineOf(m.wishes, id);
        if (!asked && stands) asked = { d: m.d, key: plain(stands[2], 12), n: stands[1], until: now() + WISH_MS }; // this page lost its way meanwhile, and its wish still stands
        if (sent && stands && stands[1] === sent.n) sent = null; // its owner is asked by now
        const over = mineOf(m.ended, id);
        if (over) heardOf(over);
      }
      if (asked && !units.has(asked.d)) finish('dropped');
      if (sent && !units.has(sent.d)) sent = null;
      set(has.length > 0, units, has.length ? '' : 'nobody');
      if (units.has(m.d) && typeof m.screen === 'string') onFrame(m.d, from64(m.screen));
    } });
    const beat = every(() => { if (asked && now() >= asked.until) { finish('old'); set(state.here, state.units, state.why); } if ((state.here || !heard) && now() - heard > GONE_MS) away('nobody'); greet(); }, HERE_MS);
    return { id: mine.then((v) => v.id),
      /** What this page saw goes with it: the picture, the host's own time of it, and how long ago that came. A wish is one at a
       *  time; presses made at once follow each other. */
      wish(d, which, long = false) {
        const u = state.units.get(d);
        if (!state.here || !u || asked || may === 'none') return null;
        ended = null;
        turn += 1;
        const press = { d, key: which };
        if (may === 'ask') asked = { ...press, n: n + 1, until: now() + WISH_MS };
        else { sent = { ...press, n: n + 1 }; made.set(n + 1, press); if (made.size > MADE) made.delete(made.keys().next().value); }
        const said = say({ do: 'wish', ...press, long, over: u.p, t: u.t, s: Math.max(0, now() - u.got), miss, turn });
        set(true, state.units);
        return said;
      },
      close() { clearInterval(beat); line.close(); } };
  }

  /** One request to the gate at `base`; its refusal as an error with its status. */
  const gate = (base, fetcher = fetch) => async (id, side, body) => {
    const res = await fetcher(`${base}/rooms/${id}/${side}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(35000) }); // past the 25 s it holds
    const said = await res.json();
    if (!res.ok) throw Object.assign(new Error(said.error), { status: res.status });
    return said;
  };
  g.WaveglassRoom = { create, good, sign, voice, room, may, desk, host, guest, gate, ENDS, HOW, LATE_MS, WAITING, FRAME_MS, HERE_MS, GONE_MS, WISH_MS };
})(globalThis);

// Devices on one computer, shown on another: the host's page has them, a guest's page opened the link. One link
// is good for all its owner shares. They meet in a room at the gate (native/server/rooms.rs), which keeps what
// they say for a moment and cannot read it: every item is sealed with a key that is in the link alone, behind its #.
//
//   await create()                     a new link: { key, secret }. The link has the key; the secret stays with its owner
//   host({ key, secret, post, press, how, … })   shows screens, and carries out what the guests press, as its owner chose
//     .choose(how)                     'press': a guest's button is pressed at once; 'ask': its owner confirms each one;
//                                      'none': nothing is pressed for a guest. What waited is let go
//     press(d, key, long, still)       carries one out. `still()` is asked once more right before the button goes down: false, and it is
//                                      not made, and press() gives false
//     onPress({ id, name, d, key, long, how: 'pressed' | 'failed', why })   each press that went to the device, as it is over
//     .unit(d, facts) → { frame(bytes), facts({ name, about, width, height, keys, rest }), end() }   one device, by a short name
//     .wishes()                        the presses wished for, the oldest first: [{ id, guest, d, key, long, until, moved }]; `moved`: the
//                                      picture is one the owner has not looked at since the wish was made
//     .confirm(id) .drop(id)           the owner's word about one wish: it is pressed once, or it is not
//     .show(id)                        this wish stands before the owner, beside the live picture, from now on
//     .looked(id)                      the owner has looked at what it showed since
//     .guests()                        who says that they are here: [{ id, name, twin }]
//     .gate()                          'asking' | 'up' | 'full' | 'away' | 'none': how the meeting place answers; 'none': it has no rooms at all
//   guest({ key, post, name, … })      .wish(d, key, long)      a button was pressed here
//     onState({ here, why, units: Map(d → { facts }), may, sent, wish, ended, refused })   what is shared now; `may`: 'press' | 'ask' | 'none',
//                                      as its owner chose; `sent`: a press on its way, { d, key }, or null; the button this page wishes for and
//                                      has no answer about, { d, key }, or null; how the last one ended, { d, key, how: one of ENDS, or 'unsent',
//                                      direct }, or null; `refused`: the first press that was not made, { d, key, how, at }: what is pressed after
//                                      it does not take its place;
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
// does something else. A press is whole, down and up, made here, so a guest who is lost holds no button down. The guest's
// page sends them one after another, and has no more on the way to the gate than may wait here: the rest would get old there.
//
// How old a press is, the host judges by what it knows itself. With all it says goes a word made by chance; a guest's press
// carries the last one it heard, and is as old as that word, whatever the guest says and however wrong its clock is. A guest
// whose word is old asks for a new one first. The word also tells under which choice of the owner it was given: what was sent
// before the owner changed anything, stopped the presses or let them go on again, is not made. All of it is judged once more
// right before the button goes down, for the device may have been busy.
//
// Where the owner confirms each one, a press of a guest is a wish: the owner confirms or drops it, and one word presses
// one button once. A wish is old a minute after the host said what its guest answers. It names the picture it was made over; while the device shows another,
// one its owner has not looked at since, it is not confirmed, and it can name none that its guest was not shown. A guest has one wish open, and a new one never takes its
// place, so the button under the owner's finger stays the one they read (proofs/Waveglass/Share.lean).
//
// Everybody signs what they say. The link's key is the digest of the host's public key, so nobody who has the link can
// pass for the host; a guest's name in the room is the digest of its own, so no guest can wish in another's name.
// `post(room, side, body)` is one request to the gate.
(function (g) {
  'use strict';
  const QUIET_MS = 10000; // a press nothing is heard of for so long is said to be one that may not have been made
  const FRAME_MS = 250; // a frame at most this often: the newest, never a queue
  const HERE_MS = 15000; // a guest says that it is here
  const GONE_MS = 40000;
  const WISH_MS = 60000; // from then on a wish is old
  const PICTURES = 64; // a device's last ones, told apart by what they show
  const LATE_MS = 5000; // a press made at once is no use later: the screen it was made for is gone
  const FRESH_MS = 2000; // a guest's page asks for a new word of the host when its last one is older
  const WAITING = 4; // presses of one guest in the line
  const MADE = 256; // presses a guest's page remembers by their number
  const GAP_MS = 100; // from one press to the next
  const HOW = ['press', 'ask', 'none'];
  const ENDS = ['pressed', 'dropped', 'old', 'failed', 'stopped', 'late', 'many', 'lost', 'changed'];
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
  /** The time in ms by which a press gets old. It never goes back, whatever the computer's clock is set to; and when the
   *  computer slept, or its clock was set forward, that time is counted too: a press may look older for it, and never younger. */
  function steady(date = Date.now, run = () => performance.now()) {
    let off = date() - run();
    let more = off;
    return () => {
      const is = date() - run();
      if (Math.abs(is - off) > 1000) { more += Math.max(0, is - off); off = is; }
      return Math.round(run() + more);
    };
  }
  const same = (name) => name.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const digest = async (bytes) => to64(new Uint8Array(await subtle.digest('SHA-256', bytes)));
  const good = (k) => /^[\w-]{43}$/.test(k);
  const unitName = (d) => typeof d === 'string' && /^[\w-]{1,40}$/.test(d);
  /** A text somebody else wrote, short and without what is not seen (a turned line, a hidden sign). */
  const plain = (text, most) => (typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').slice(0, most) : '');

  /** A guest's name, which stands beside their sign: the sign is what is in brackets, so no name has any, and four signs, a
   *  dash and four more are no name either. */
  const called = (text) => plain(plain(text, 1000).replace(/[\p{Ps}\p{Pe}]/gu, '').replace(/(?<![\p{L}\p{N}])([\p{L}\p{N}]{4})\s*[\p{Pd}\u2212]\s*(?=[\p{L}\p{N}]{4}(?![\p{L}\p{N}]))/gu, '$1 '), NAME);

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
    let line = []; // { guest, d, key, …, at: when it was made, era, miss, turn }
    let era = 1; // another one with each choice: what was sent under an earlier one is not made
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
      era: () => era,
      /** Why this press, which has its turn, is not to be made now after all, or null. */
      not: (w, now) => (how === 'none' ? 'stopped' : w.era !== era || how !== 'press' ? 'changed' : now - w.at > LATE_MS ? 'late' : null),
      /** The same of a wish that its owner has confirmed. */
      notWished: (w, at) => (how === 'none' ? 'stopped' : w.era !== era ? 'changed' : at >= w.until ? 'old' : w.seen.includes(now.get(w.d)) ? null : 'dropped'),
      misses: (guest) => of(guest).miss,
      /** The owner's choice. What waited is let go, and given: of the line the first of each guest. */
      choose(next) {
        const gone = [...open, ...this.cut(() => true)];
        for (const w of open) refuse(w.guest);
        open = [];
        how = next;
        era += 1;
        return gone;
      },
      /** A press that came: 'waits' in the line, 'asks' the owner, or { w, how }: which is the first not made, and why. It
       *  takes along what its guest has waiting. Null for one that is not looked at: its guest had not heard yet that one
       *  before it was refused. */
      sent(w, now) {
        const p = of(w.guest);
        if (w.miss !== p.miss) return null;
        if (how === 'ask' && w.era === era && this.add(w)) { p.turn = Math.max(p.turn, w.turn); return 'asks'; }
        const no = how === 'ask' && w.era === era ? 'many' : this.not(w, now) || (w.turn !== p.turn + 1 ? 'lost' : line.filter((x) => x.guest === w.guest).length >= WAITING ? 'many' : null);
        if (no) { const [first] = this.cut((x) => x.guest === w.guest, w.guest); return { w: first || w, how: no }; }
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
      /** Whether the gate took it. */
      say(what) {
        last = last.then(async () => { const [r, me] = await Promise.all([there, who]); if (open) await post(r.id, side, { after: null, say: [await r.close(side, what, me)], hold: false }); return true; }).catch(() => false); // why, the listener says
        return last;
      },
      close() { open = false; },
    };
  }

  function host({ key: k, secret, post, press, how = 'ask', onChange = () => {}, onPress = () => {}, nap, pause, now = steady(), every = setInterval, timer = setTimeout }) {
    const me = hex(chance(8)); // this run: what was said to an earlier one is not taken again
    const here = new Map(); // guest → { name, seen, c: its challenge, until it knows this run, ended: how its last wish ended }
    const turned = new Map(); // guest → its challenge: who came when all places were taken, until they are told
    let door = 'asking';
    const count = new Map(); // guest → the newest item taken, kept when the guest is gone: the gate could give an old press again
    const units = new Map(); // device → { about, keys: the names of its buttons, rest, shown, pictures: what it showed → its number, told: that number → the guests who were shown it, due }
    let turning = null;
    const wishes = desk(how);
    const words = new Map(); // a word made by chance → { at: when it was given, era: under which choice }: the ones a wish can still answer
    let timing = false; // a new word is on its way to a guest who asked for one
    let more = false; // and another one asked meanwhile, who may have heard that one already
    async function time() {
      more = timing;
      if (timing) return;
      timing = true;
      do { more = false; await say({}); } while (more);
      timing = false;
    }
    let busy = false; // a press is being made
    let pictures = 0;
    let n = 0;
    const line = talk({ side: 'host', post, k, who: voice(secret), nap, pause, onUp: (up, e) => { const is = up ? 'up' : e.status === 404 ? 'none' : why(e, 'full'); if (door !== is) { door = is; onChange(); } if (up) all(true); }, onItem: async (m, from) => {
      const c = m.to !== me && typeof m.c === 'string' && /^[\w-]{1,16}$/.test(m.c) ? m.c : null;
      if (m.do === 'here' && !here.has(from)) {
        if (here.size >= GUESTS) { turn(from, c); return; }
        // one who was away longer reads anew how many of their presses were refused
        const miss = wishes.misses(from);
        here.set(from, { name: called(m.name), seen: now(), c, ended: miss ? [short(from), 0, 'lost', miss] : null });
        onChange();
        all();
      }
      const guest = here.get(from);
      if (!guest) return;
      guest.seen = now();
      if (!wishes.all().some((w) => w.guest === from)) guest.name = called(m.name); // the one the owner is asked about stays
      if (m.do === 'here') { guest.c = c; for (const d of units.keys()) soon(d); } // a screen that stands still would look like a device that is gone
      if (m.to !== me || !Number.isSafeInteger(m.n) || m.n <= (count.get(from) || 0)) return; // said to an earlier run, or said again
      count.set(from, m.n);
      if (m.do === 'time') { time(); return; }
      const u = units.get(m.d);
      if (m.do !== 'wish' || ![m.s, m.miss, m.turn].every((x) => Number.isSafeInteger(x) && x >= 0)) return;
      // a word that is not known is an old one, or none: such a press is late; what the guest says of the time makes it older only
      const given = words.get(m.k) || { at: -Infinity, era: wishes.era() };
      const at = given.at - m.s;
      const w = { guest: from, n: m.n, d: m.d, key: m.key, long: m.long === true, until: at + WISH_MS, over: m.over, at, era: given.era, miss: m.miss, turn: m.turn };
      const saw = u && u.keys.has(m.key) && !u.rest && u.told.get(m.over);
      if (!saw || !saw.has(guest)) {
        if (w.miss !== wishes.misses(from)) return;
        const [first] = wishes.cut((x) => x.guest === from, from);
        end(first || w, 'dropped');
        return;
      }
      const is = wishes.sent(w, now());
      if (!is) return;
      if (is.how) { end(is.w, is.how); return; }
      guest.ended = null;
      if (is === 'waits') { pump(); return; }
      onChange();
      soon(m.d);
      age();
    } });
    /** A press or a wish is over, one way or another, and its guest is told which, and how many were refused so far. The first
     *  one that was not made stays said until its guest has heard of it: a press made since is no news against that. */
    function end(wish, is) {
      const who = here.get(wish.guest);
      const misses = wishes.misses(wish.guest);
      const [, n, how, then] = (who && who.ended) || [];
      const stays = how && how !== 'pressed' && wish.miss < then && (is === 'pressed' || n <= wish.n);
      if (who) who.ended = stays ? [short(wish.guest), n, how, misses] : [short(wish.guest), wish.n, is, misses];
      for (const d of units.keys()) soon(d); // on any of them: the one it was for may be gone
      onChange();
    }
    const drop = (which, is) => { for (const w of [...wishes.out(which), ...wishes.cut(which)]) end(w, is); };
    /** One press, and how it ended. `not()` says why it is not to be made: it is asked again when the device is free for it. */
    async function make(w, not) {
      const { name } = here.get(w.guest); // what a guest who is gone sent is let go
      let why = null;
      const still = () => { const u = units.get(w.d); why = !u || u.rest || !u.keys.has(w.key) ? 'dropped' : not(); return !why; };
      let [is, what] = ['pressed', ''];
      try { if (await press(w.d, w.key, w.long, still) === false) return why || 'dropped'; } catch (e) { is = 'failed'; what = e.message; }
      onPress({ id: w.guest, name, d: w.d, key: w.key, long: w.long, how: is, ...(what && { why: what }) });
      return is;
    }
    async function one({ w, how: old }) {
      const is = old || await make(w, () => wishes.not(w, now()));
      if (!old && is !== 'pressed') wishes.cut(() => false, w.guest);
      end(w, is);
    }
    /** The line is worked off, one press after another. Whatever breaks at one of them, the others have their turn. */
    async function pump() {
      if (busy) return;
      busy = true;
      for (let x = wishes.next(now()); x; x = wishes.next(now())) {
        try { await one(x); } catch (e) { console.error(e); }
        await new Promise((r) => { timer(r, GAP_MS); });
      }
      busy = false;
    }
    const age = () => drop((w) => now() >= w.until || !here.has(w.guest), 'old');
    /** A new word for what is said now; those no wish can answer any more are forgotten. */
    function given() {
      const word = to64(chance(6));
      for (const [old, { at }] of words) { if (now() - at < WISH_MS) break; words.delete(old); }
      words.set(word, { at: now(), era: wishes.era() });
      return word;
    }
    const say = (what) => { n += 1; const ans = [...here.values()].map((w) => w.c).filter(Boolean); return line.say({ do: 'is', me, n, k: given(), may: wishes.how(), has: [...units.keys()], ...(ans.length && { ans }), ...what }); };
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
      if (!call && !here.size) return;
      const p = wishes.picture(d);
      if (u.shown) {
        const told = u.told.get(p) || new WeakSet();
        for (const who of here.values()) told.add(who);
        u.told.delete(p); // the newest stands last
        u.told.set(p, told);
        if (u.told.size > PICTURES) u.told.delete(u.told.keys().next().value);
      }
      say({ d, about: u.about, wishes: wishes.all().filter((w) => w.d === d).map((w) => [short(w.guest), w.n, w.key]), ended: [...here.values()].map((w) => w.ended).filter(Boolean), ...(u.shown && { p, screen: u.shown }) });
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
        units.set(d, { ...said(about), shown: null, pictures: new Map(), told: new Map(), due: null });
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
      choose(next) {
        if (next === wishes.how()) return;
        for (const w of wishes.choose(next)) end(w, next === 'none' ? 'stopped' : 'dropped');
        all();
        onChange();
      },
      show: (id) => wishes.stand(id),
      looked(id) { wishes.look(id); onChange(); },
      async confirm(id) {
        const w = wishes.take(id, now());
        if (!w) return false;
        const is = await make(w, () => wishes.notWished(w, now()));
        end(w, is);
        return is === 'pressed';
      },
      drop(id) { drop((w) => w.id === id, 'dropped'); },
      async close() { clearInterval(sweep); wishes.choose('none'); here.clear(); units.clear(); await say({}); line.close(); },
    };
  }

  const mineOf = (list, id) => (Array.isArray(list) ? list : []).find((w) => Array.isArray(w) && w[0] === short(id));
  function guest({ key: k, post, name = '', onFrame, onState, nap, pause, now = steady(), every = setInterval }) {
    const mine = voice();
    let to = ''; // the run of the host that answered this page
    let c = fresh();
    let called = ''; // the run that was asked to
    let n = 0;
    let taken = 0; // the newest item of this run of the host
    let heard = 0;
    let asked = null; // the wish nobody has answered, { d, key, n, until, miss: refused presses this page knew of as it was made }
    let left = null; // the wish that had no answer when this page lost its way
    let past = 0; // the newest wish that got old here: what its host said before it knew does not raise it again
    let sent = null; // the newest press made at once that nothing is known of, { d, key, n, at, quiet: for long }
    let held = []; // presses that wait for a new word of the host, { d, key, long, over, since }
    let going = 0; // presses on their way to the gate
    let flooded = false; // one was too many for that way: none is made until those before it are there
    let word = null; // the host's last one, { k, got: when it came }
    let ended = null;
    let refused = null; // the first press that was not made, { d, key, how, at }
    let unsent = { n: 0 }; // the last one that did not reach the gate, as far as this page knows
    let may = 'ask'; // as the host says
    let run = ''; // whose the counts below are: they go on when the same run is found again
    let miss = 0; // presses refused, as far as this page was told
    let turn = 0; // presses since
    let made = new Map(); // the number of an item → the press in it, the last ones
    let state = { here: false, units: new Map(), may, sent, wish: null, ended: null };
    const set = (here, units, reason = '') => { state = { here, why: reason, units, may, sent, wish: asked, ended, refused }; onState(state); };
    const finish = (how) => { ended = { d: asked.d, key: asked.key, how, direct: false }; asked = null; };
    /** A press made at once is over, `its` what is known of it; `later`: another one was on its way after it, and went with it. */
    const over = (its, how, later = false) => { ended = its ? { d: its.d, key: its.key, how, direct: true, ...(later && { later }) } : null; if (ended && how !== 'pressed' && !(how === 'lost' && refused && refused.how === 'unsent')) refused = { d: its.d, key: its.key, how, ...(later && { later }), at: now() }; sent = null; };
    /** How a press ended, as the host says. */
    function heardOf([, of, how, misses]) {
      if (!ENDS.includes(how)) return;
      const more = Number.isSafeInteger(misses) && misses > miss;
      if (more) { miss = misses; turn = 0; }
      if (left && !asked && of === left.n) asked = left;
      if (asked && of === asked.n) finish(how);
      else if (more || (sent && sent.n && of === sent.n)) {
        const its = made.get(of);
        if (its || !sent || !sent.n) over(its, how, !!sent && sent.n > of); else over(sent, 'lost'); // one this page no longer knows was refused, so the host does not look at the one on its way
      }
      else if (of === unsent.n && made.has(of)) { // it did, and only the gate's word of it was lost
        if (miss === unsent.miss && turn === unsent.turn - 1) ({ turn } = unsent);
        unsent = { n: 0 };
        refused = null;
        over(made.get(of), how);
      }
    }
    /** One press goes out, after the word it answers. */
    async function send({ since, ...press }) {
      turn += 1;
      going += 1;
      const its = { d: press.d, key: press.key, n: n + 1, turn, miss, run };
      left = null;
      if (sent && sent.quiet) sent = null;
      if (may === 'ask') asked = { d: its.d, key: its.key, n: its.n, until: now() + WISH_MS, miss };
      else { sent = { d: its.d, key: its.key, n: its.n, at: now() }; made.set(its.n, { d: its.d, key: its.key }); if (made.size > MADE) made.delete(made.keys().next().value); }
      const went = await say({ do: 'wish', ...press, k: word.k, s: Math.max(0, word.got - since), miss, turn });
      going -= 1;
      if (went) return;
      const wished = asked && asked.n === its.n;
      if (!wished && !(sent && sent.n >= its.n)) return; // the host has answered it by now
      // where it was the last one the next press takes its number, and is not taken for one after a lost one
      if (run === its.run && miss === its.miss && turn === its.turn) turn -= 1;
      if (wished) finish('unsent'); else over(its, 'unsent');
      unsent = its;
      set(state.here, state.units, state.why);
    }
    /** What waited for a new word goes out, unless its owner has chosen another way meanwhile. */
    function release() {
      const all = held;
      held = [];
      if (all.length && may !== 'press') over(all[0], 'changed'); else all.forEach(send);
    }
    /** Nothing is shown as true now. The host has to prove itself anew: what the gate kept back is no proof. Of what was on
     *  its way nothing is known until it says so; one that never left this page stays told. */
    const away = (reason) => { to = ''; called = ''; left = asked || left; asked = null; sent = sent && { ...sent, quiet: true }; held = []; ended = ended && ended.how === 'unsent' ? ended : null; set(false, state.units, reason); };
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
      word = { k: plain(m.k, 16), got: now() };
      const has = Array.isArray(m.has) ? m.has.filter(unitName).slice(0, UNITS) : [];
      const units = new Map([...state.units].filter(([d]) => has.includes(d)));
      if (has.includes(m.d)) {
        units.set(m.d, { facts: factsOf(m.about), p: m.p });
        const over = mineOf(m.ended, id);
        if (over) heardOf(over); // first: what stands there counts from the refusals told with it
        const stands = mineOf(m.wishes, id);
        if (!asked && stands && stands[1] > past) asked = { d: m.d, key: plain(stands[2], 12), n: stands[1], until: now() + WISH_MS, miss }; // this page lost its way meanwhile, and its wish still stands
        // one that stood there is looked at, and its end will be told; made before this page heard of a refusal, one that never did is not
        if (asked && asked.d === m.d && stands && stands[1] === asked.n) asked.miss = miss;
        else if (asked && asked.d === m.d && miss > asked.miss) asked = null;
        if (left && left.d === m.d) { if (!asked && !ended) sent = { d: left.d, key: left.key, n: 0, at: now(), quiet: true }; left = null; }
      }
      if (asked && !units.has(asked.d)) finish('dropped');
      if (sent && !units.has(sent.d)) sent = null;
      release();
      set(has.length > 0, units, has.length ? '' : 'nobody');
      if (units.has(m.d) && typeof m.screen === 'string') onFrame(m.d, from64(m.screen));
    } });
    const beat = every(() => { if (asked && now() >= asked.until) { past = asked.n; finish('old'); set(state.here, state.units, state.why); } if (sent && !sent.quiet && now() - sent.at > QUIET_MS) { sent = { ...sent, quiet: true }; set(state.here, state.units, state.why); } if ((state.here || !heard) && now() - heard > GONE_MS) away('nobody'); greet(); }, HERE_MS);
    return { id: mine.then((v) => v.id),
      /** What this page saw goes with it: the picture, and the host's last word; a press made at once waits for a new one where
       *  that is old. A wish is one at a time; presses made at once follow each other. */
      wish(d, which, long = false) {
        const u = state.units.get(d);
        if (!state.here || !u || asked || may === 'none') return null;
        // each waits for the one before it to reach the gate: more of them than the host lets wait would get old on the way
        const waits = held.length + going;
        const was = flooded;
        flooded = waits >= WAITING || (was && waits > 0);
        if (flooded) {
          refused = { ...(was && refused && refused.d === d ? { ...refused, later: true } : { d, key: which, how: 'many' }), at: now() }; // it says the first, for as long as they press
          set(true, state.units);
          return null;
        }
        ended = null;
        const press = { d, key: which, long, over: u.p, since: now() };
        let said;
        if (may === 'press' && (held.length || now() - word.got > FRESH_MS)) {
          sent = { d, key: which, n: 0, at: now() };
          held.push(press);
          said = held.length > 1 ? Promise.resolve() : say({ do: 'time' }).then((went) => { if (!went && held.length) { over(held[0], 'unsent'); held = []; set(state.here, state.units, state.why); } });
        } else said = send(press);
        set(true, state.units);
        return said;
      },
      close() { clearInterval(beat); line.close(); } };
  }

  /** One request to the gate at `base`; its refusal as an error with its status. */
  const gate = (base, fetcher = fetch) => async (id, side, body) => {
    const res = await fetcher(`${base}/rooms/${id}/${side}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(body.hold ? 35000 : 8000) }); // past the 25 s it holds one that waits
    const said = await res.json();
    if (!res.ok) throw Object.assign(new Error(said.error), { status: res.status });
    return said;
  };
  g.WaveglassRoom = { create, good, sign, steady, voice, room, may, desk, host, guest, gate, ENDS, HOW, LATE_MS, FRESH_MS, WAITING, FRAME_MS, HERE_MS, GONE_MS, WISH_MS };
})(globalThis);

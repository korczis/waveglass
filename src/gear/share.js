// Devices shared between two people, as the page shows it. The owner makes one link and says what it opens: any of
// their devices that has a screen and buttons, and a radio of theirs that waits on the internet. Who opens the link
// has all of it in their own list and sees each screen. A button they press is a wish: it comes to the bar that stands over
// every pane of the owner, beside the live picture, and the owner presses it once or drops it (ADR 0019).
// What is said between the two, and what presses a button, is decided in src/gear/room.js.
//
//   const share = WaveglassShare({ $, say, danger, gear, face, identity, locks, put, post, link, whose, opened })
//       identity (id) → which device that is, by its own word, or null: it stays in this browser
//       locks    the browser's locks (navigator.locks), or null: every tab answers for the link
//       put      the source 'room' of src/gear/page.js        post   one request to the gate, or null: there is none
//       link     (key, { remote, key } | null) → the address to send
//       whose    (remote, key) → 'main' | 'guest' | …: whose key it is, by the radio's own word
//       opened(id)   its pane is to be seen
//   share.join(key)     a link was opened        share.acts(device)   what its row offers
//   share.choose(id)    its row was pressed
(function (g) {
  'use strict';
  const QUIET_MS = 1000; // a wish is before the owner's eyes this long before it can be confirmed, and the next one comes this long after
  const OWN = 'waveglass.share'; // the owner's: for as long as the link is good, { key, secret, on: [{ is: which device, d: its name in
  // the room, made by chance, name }], radio: { remote, key } | null, ever: [every radio it had: their keys outlive it] }
  const HELD = 'waveglass.shared'; // the key this tab was opened with
  const NAME = 'waveglass.name';
  const SCREEN = ['screen', 'buttons'];
  const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  /** What a radio's link names, { remote, key }; null for no such link. */
  function radioOf(text) {
    try {
      const at = new URL(text.trim());
      const [remote, key] = [at.searchParams.get('remote'), new URLSearchParams(at.hash.slice(1)).get('key')];
      return remote && /^[a-z0-9][a-z0-9-]{0,31}$/.test(remote) && key ? { remote, key } : null;
    } catch (_) { return null; }
  }

  g.WaveglassShare = ({ $, say, danger, gear, face, identity, locks = null, put, post, link, whose, opened, now = Date.now, every = setInterval }) => {
    const { host, guest, room, create, good, sign } = g.WaveglassRoom;
    const { nap, pause, chance } = g.WaveglassPatience;
    const { picture } = g.WaveglassFace;
    const calm = { nap, pause: (n) => pause(n, chance()) };
    const show = (id, on) => $(id).classList.toggle('hidden', !on);
    const text = (id, said) => { if ($(id).textContent !== said) $(id).textContent = said; }; // a reader hears a change only
    const find = (id) => gear.get().devices.find((d) => d.id === id);
    const nameOf = (g_) => g_.name || say('A guest');

    // ---- the owner's side -----------------------------------------------------------------------------
    function stored() {
      try {
        const kept = JSON.parse(localStorage.getItem(OWN));
        return good(kept.key) ? kept : null;
      } catch (_) { return null; } // no link this page can read: the next one takes its place
    }
    let own = stored();
    let live = null; // the room, open while one of the devices is here
    const units = new Map(); // a device's name in the room → { id, unit, about, rests, last: its picture, stop }
    const once = new Map(); // a device that does not say which one it is → a name for as long as it stays connected
    const openId = () => (g.WaveglassGear.opened(gear.get()) || {}).id;
    /** Which device this is, whatever row or port it has now: another one of its kind is never shared in its place. */
    const which = (id) => identity(id) || once.get(id) || null;
    const entry = () => (own && own.on.find((e) => e.is === which(openId()))) || null;
    function keep(more) {
      own = more && { ...own, ...more };
      if (own) localStorage.setItem(OWN, JSON.stringify(own)); else localStorage.removeItem(OWN);
      follow();
      paint();
    }

    // Two tabs of the owner would both answer for one link: the lock is the turn of one, the other waits for it.
    let turn = locks ? 'free' : 'mine'; // 'free' | 'asking' | 'other' | 'mine' | 'closing'
    let over = null;
    const hold = () => { turn = 'mine'; const held = new Promise((done) => { over = done; }); follow(); paint(); return held; };
    async function seek() {
      turn = 'asking';
      if (await locks.request(OWN, { ifAvailable: true }, (lock) => (lock ? hold() : 'taken')) !== 'taken') return;
      turn = 'other';
      paint();
      await locks.request(OWN, hold);
    }
    async function close() {
      const was = live;
      live = null;
      if (locks) turn = 'closing';
      if (was) await was.close();
      if (!locks) return;
      turn = 'free';
      over();
      follow();
    }
    const facts = (d) => ({ name: d.title || d.name, about: d.about, rest: face.rests(d.id), keys: face.keys(d.id), ...face.size(d.id) });
    function begin(e, d) {
      live = live || host({ key: own.key, secret: own.secret, post, ...calm, now, every, press: (name, button, long) => face.press(units.get(name).id, button, long), onChange: paint });
      const unit = live.unit(e.d, facts(d));
      const u = { id: d.id, unit, about: d.about, rests: face.rests(d.id), last: null };
      units.set(e.d, u);
      u.stop = face.watch(d.id, (frame) => { u.last = frame; unit.frame(frame); }, () => describe(u, find(d.id)));
    }
    /** What the guests are told of it, when that changed. */
    function describe(u, d) {
      if (u.about === d.about && u.rests === face.rests(d.id)) return;
      Object.assign(u, { about: d.about, rests: face.rests(d.id) });
      u.unit.facts(facts(d));
    }
    function end(name) {
      const u = units.get(name);
      units.delete(name);
      u.stop();
      u.unit.end();
    }
    /** A device that came, or came back, is shared again by the link; one that left, or was taken out of it, is not. */
    function follow() {
      const here = gear.get().devices.filter((d) => d.phase === 'on' && SCREEN.every((x) => d.can.includes(x)) && face.has(d.id));
      for (const id of [...once.keys()]) if (!here.some((d) => d.id === id)) once.delete(id);
      const on = new Map(((post && own && own.on) || []).map((e) => [e, here.find((d) => which(d.id) === e.is)]).filter(([, d]) => d));
      const shared = [...on].map(([e, d]) => `${e.d} ${d.id}`);
      for (const [name, u] of [...units]) if (!shared.includes(`${name} ${u.id}`)) end(name);
      if (on.size && turn === 'free') seek();
      if (turn === 'mine') for (const [e, d] of on) if (units.has(e.d)) describe(units.get(e.d), d); else begin(e, d);
      if (turn === 'mine' && !units.size && (live || locks)) close();
    }
    let shown = null; // the wish the bar shows, { live, id, since }: a click answers this one and no other
    let quiet = 0; // until then no new wish is shown: a hand on its way to the last one would answer it
    const stood = (wish) => now() - wish.since >= QUIET_MS;
    /** The wish the bar is about, until it is answered or over. */
    function matter() {
      const all = live ? live.wishes() : [];
      if (shown && !(shown.live === live && all.some((w) => w.id === shown.id))) { shown = null; quiet = now() + QUIET_MS; }
      if (!shown && all.length && now() >= quiet) { shown = { live, id: all[0].id, since: now() }; live.show(shown.id); }
      return shown && { ...all.find((w) => w.id === shown.id), more: all.length - 1 };
    }
    /** What is known of who sees it: a guest who only listens tells nobody. */
    function watched() {
      if (turn === 'other') return say('Another tab of this browser answers for this link now. This one takes over when that tab is closed.');
      if (turn === 'asking') return say('Opening the meeting place…');
      if (!live) return say('None of its devices is connected in this page, so it shows none now.');
      const door = live.gate();
      if (door === 'asking') return say('Opening the meeting place…');
      if (door === 'full') return say('The meeting place is full, so nobody can open the link now. This page tries again.');
      if (door === 'none') return say('Sharing is not available now: the meeting place this page uses has no rooms for it. Nobody can open the link.');
      if (door !== 'up') return say('This page does not reach the meeting place, so nobody can open the link now. It tries again.');
      const guests = live.guests();
      return guests.length ? say('At least these watch now: {1}', guests.map((x) => (x.twin ? `${nameOf(x)} (${sign(x.id)})` : nameOf(x))).join(', ')) : say('Nobody says that they watch now.');
    }
    function paint() {
      const on = entry();
      show('share-off', !on);
      show('share-on', !!on);
      show('share-standing', !!own);
      text('btn-share', own ? say('Add it to your link') : say('Make a link'));
      if (own) {
        const opens = [...own.on.map((e) => ([...units.keys()].includes(e.d) ? e.name : say('{1} (not here now)', e.name))), ...(own.radio ? [own.radio.remote] : [])];
        const all = opens.length ? say('It opens: {1}', opens.join(', ')) : say('It opens nothing now, and stays good until you revoke it.');
        for (const id of ['share-opens', 'share-standing-opens']) text(id, all);
        for (const id of ['share-who', 'share-standing-who']) text(id, watched());
      }
      if (on) {
        const link_ = link(own.key, own.radio);
        if ($('share-link').value !== link_) $('share-link').value = link_;
        show('share-radio-form', !own.radio);
        show('btn-share-radio-out', !!own.radio);
      }
      $('btn-share').disabled = !post;
      const m = matter();
      show('share-bar', !!m);
      if (!m) return;
      const u = units.get(m.d);
      const of = find(u.id);
      const who = live.guests().find((x) => x.id === m.guest);
      const button = say(face.keys(u.id).find((k) => k.key === m.key).label);
      const words = [`${nameOf(who)} (${sign(m.guest)})`, button, of.title || of.name];
      text('share-said', m.long ? say('{1} wishes the button {2}, held, on {3}', ...words) : say('{1} wishes the button {2} on {3}', ...words));
      text('share-left', clock(m.until - now()));
      text('share-twin', who.twin ? say('Somebody else here has the same name. Ask your friend which sign stands above their name.') : '');
      text('share-moved', m.moved ? say('The screen has changed since the wish was made. This is what it shows now.') : '');
      text('share-more', m.more ? say('Wishes that wait behind this one: {1}', m.more) : '');
      picture($('share-screen'), { last: u.last, ...face.size(u.id) });
      show('btn-share-looked', m.moved);
      $('btn-share-press').disabled = m.moved || !stood(shown);
    }
    $('btn-share').addEventListener('click', async () => {
      const d = find(openId());
      if (!identity(d.id)) once.set(d.id, `once:${crypto.randomUUID()}`);
      const made = own || { ...await create(), radio: null, on: [], ever: [] };
      text('share-revoked', '');
      text('share-standing-ended', '');
      keep({ ...made, on: [...made.on.filter((e) => !e.is.startsWith('once:') || [...once.values()].includes(e.is)), { is: which(d.id), d: crypto.randomUUID().slice(0, 8), name: d.name }] });
      $('share-link').focus();
      $('share-link').select();
    });
    $('btn-share-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('share-link').value); text('share-copied', say('link copied')); } catch (_) { $('share-link').select(); text('share-copied', say('copy the selected link yourself: the browser did not')); }
    });
    $('btn-share-end').addEventListener('click', () => { text('share-copied', ''); const out = entry(); keep({ on: own.on.filter((e) => e !== out) }); $('btn-share').focus(); });
    function revoke() {
      const { ever } = own;
      keep(null);
      text('share-copied', '');
      // the radio's key lives at the radio: only there can it be taken back, also when the radio was taken out of the link
      const said = ever.length ? say('The link shows no device any more. The key of the radio {1} is good until you revoke it there: waveglass guest revoke <name>', ever.join(', ')) : say('The link opens nothing any more.');
      for (const id of ['share-revoked', 'share-standing-ended']) text(id, said);
    }
    $('btn-share-revoke').addEventListener('click', () => { revoke(); $('btn-share').focus(); });
    $('btn-share-standing-revoke').addEventListener('click', () => { revoke(); $('radio-panel').focus(); });
    $('share-radio-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const tell = (said, bad = false) => { text('share-radio-state', said); danger($('share-radio-state'), bad); };
      const radio = radioOf($('in-share-radio').value);
      if (!radio) { tell(say('that is no link to a radio with a key: waveglass guest add <name> prints one'), true); return; }
      tell(say('asking the radio whose key that is…'));
      $('btn-share-radio').disabled = true;
      try {
        const is = await whose(radio.remote, radio.key);
        if (is === 'main') tell(say('that is the radio\'s main key: it never goes into a link for a guest. waveglass guest add <name> makes one of their own'), true);
        else if (is !== 'guest') tell(say('the radio does not say that this is a guest\'s key: is the key right, and its program up to date?'), true);
        else { $('in-share-radio').value = ''; if (own) keep({ radio, ever: [...new Set([...own.ever, radio.remote])] }); tell(say('the link opens the radio {1} too: send it again', radio.remote)); }
      } catch (err) { tell(say('the radio could not be asked: {1}', err.message), true); }
      $('btn-share-radio').disabled = false;
    });
    $('btn-share-radio-out').addEventListener('click', () => { keep({ radio: null }); text('share-radio-state', say('The link you copy now opens no radio. One sent before still does, until you revoke its key at the radio.')); });
    $('btn-share-press').addEventListener('click', () => (stood(shown) ? shown.live.confirm(shown.id) : null));
    $('btn-share-looked').addEventListener('click', () => shown.live.looked(shown.id));
    $('btn-share-drop').addEventListener('click', () => shown.live.drop(shown.id));

    // ---- the guest's side -----------------------------------------------------------------------------
    // One link, some devices: the first to come takes the row that stood there while the owner was called.
    let held = null; // { id, key, talk, rows: [{ id, d, name, about, keys, here, up: it was said to be, own, rest }], wish, ended: what src/gear/room.js says of this page's own }
    const row = (id) => ({ id, d: null, name: say('A shared device'), about: say('on its owner\'s computer'), keys: '', here: true, up: false, own: null, rest: false });
    const whole = (r) => `room:${r.id}`;
    const seen = () => { const at = held && openId(); return (at && held.rows.find((r) => whole(r) === at)) || null; };
    function list() {
      put(held ? held.rows.map((r) => ({ id: r.id, name: r.name, about: r.about, kind: 'device', transport: 'room', here: r.here, may: ['screen', 'asks'] })) : []);
    }
    const ENDED = { pressed: (b) => say('The owner pressed {1}.', b), dropped: (b) => say('The owner did not press {1}.', b), old: (b) => say('Nobody answered in a minute, so {1} was not pressed.', b),
      failed: (b) => say('The owner said yes, and the device did not take {1}.', b) };
    function word() {
      const r = seen();
      if (!r || !r.own) return;
      const { wish, ended } = held;
      const button = (key) => { const k = face.keys(whole(r)).find((x) => x.key === key); return k ? say(k.label) : key; };
      text('unit-word', !r.here ? '' : r.rest ? say('Its owner uses it for something else now: its screen and its buttons wait.')
        : wish ? wish.d === r.d ? say('You wish {1}. Its owner sees it, and decides.', button(wish.key)) : say('One wish at a time: its owner has not answered the last one yet.')
          : ended && ended.d === r.d ? ENDED[ended.how](button(ended.key)) : say('Press a button, and its owner is asked.'));
    }
    const WHY = { nobody: say('its owner does not share it now: waiting'), away: say('this page does not reach the meeting place: is it online? It tries again'), full: say('as many guests have it open as the link takes: it opens when one leaves') };
    const lost = (r, why) => { Object.assign(r, { here: false, up: false }); if (r.own) r.own.lets(false); gear.send({ type: 'lost', id: whole(r), why: WHY[why] }); };
    /** One of the devices as its owner says it is now. */
    function told(r, unit) {
      const { talk } = held;
      if (!r.own || r.name !== (unit.facts.name || r.name) || r.about !== unit.facts.about || r.keys !== JSON.stringify(unit.facts.keys)) {
        if (r.own) r.own.end();
        r.name = unit.facts.name || r.name;
        r.about = unit.facts.about;
        r.keys = JSON.stringify(unit.facts.keys);
        r.own = face.put(whole(r), { ...unit.facts, lets: false, press: async (key, long) => { await talk.wish(r.d, key, long); } });
      }
      const was = r.up;
      Object.assign(r, { here: true, up: true, rest: unit.facts.rest });
      r.own.lets(!held.wish && !r.rest);
      return !was;
    }
    function heard(state) {
      const back = [];
      Object.assign(held, { wish: state.wish, ended: state.ended });
      for (const [d, unit] of state.here ? state.units : []) {
        let r = held.rows.find((x) => x.d === d) || held.rows.find((x) => x.d === null);
        if (!r) { r = row(`${held.id}-${d}`); held.rows.push(r); }
        r.d = d;
        if (told(r, unit)) back.push(r);
      }
      for (const r of held.rows) if (!state.here || !state.units.has(r.d)) lost(r, state.why || 'nobody');
      list();
      for (const r of back) { gear.send({ type: 'open', id: whole(r) }); gear.send({ type: 'opened', id: whole(r), note: say('shared by its owner') }); }
      word();
    }
    function choose(id = held.rows[0].id) {
      const at = `room:${id}`;
      if (held.talk) { gear.send({ type: 'inspect', id: at }); opened(at); return; }
      for (const r of held.rows) gear.send({ type: 'open', id: whole(r) });
      gear.send({ type: 'inspect', id: at });
      opened(at); // there or not: the pane says how it fares
      const h = held;
      const mine = (fn) => (...what) => { if (held === h && h.talk === talk) fn(...what); }; // one that was left may still speak once
      const talk = guest({ key: h.key, post, ...calm, now, every, name: () => $('in-unit-name').value.trim(), onState: mine(heard),
        onFrame: mine((d, f) => h.rows.find((r) => r.d === d).own.draw(f)) });
      h.talk = talk;
      talk.id.then(mine((id) => text('unit-sign', sign(id))));
    }
    /** All that came by the link is left at once: it is one conversation. */
    function leave() {
      held.talk.close();
      held.talk = null;
      for (const r of held.rows) {
        if (r.own) r.own.end();
        Object.assign(r, { own: null, up: false });
        gear.send({ type: 'closed', id: whole(r) });
      }
      list();
    }
    async function join(given) {
      const key = given || sessionStorage.getItem(HELD);
      if (!key || !post) return;
      if (!good(key)) { text('local-state', say('that link is not whole: ask for it again, and copy all of it')); danger($('local-state'), true); return; }
      sessionStorage.setItem(HELD, key);
      if (held && held.talk) leave();
      held = { id: (await room(key)).id.slice(0, 12), key, talk: null, rows: [], wish: null, ended: null };
      held.rows.push(row(held.id));
      list();
      choose();
    }
    // revoked, or changed, in another tab of this browser: this one keeps nothing going that was ended there
    g.addEventListener('storage', (e) => { if (e.key === OWN || e.key === null) { own = stored(); follow(); paint(); } });
    $('in-unit-name').value = localStorage.getItem(NAME) || '';
    $('in-unit-name').addEventListener('change', () => localStorage.setItem(NAME, $('in-unit-name').value.trim()));

    gear.on(() => { follow(); paint(); word(); });
    every(() => { paint(); word(); }, 1000);
    danger($('share-none'), false);
    show('share-none', !post);
    paint();
    return { join, choose,
      acts: (d) => (d.phase === 'idle' ? [{ act: 'forget', label: say('Forget'), run() { sessionStorage.removeItem(HELD); held = null; list(); } }]
        : [{ act: 'disconnect', label: say('Disconnect'), run: leave }]) };
  };
  g.WaveglassShare.radioOf = radioOf;
})(globalThis);

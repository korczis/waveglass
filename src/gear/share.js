// Devices shared between two people, as the page shows it. The owner makes one link and says what it opens: any of
// their devices that has a screen and buttons, and a radio of theirs that waits on the internet. Who opens the link
// has all of it in their own list, sees each screen and presses its buttons. Over every pane of the owner stands who
// pressed which button, and one control that stops it. An owner who confirms each press has a bar there instead: a press
// is a wish, shown beside the live picture, and the owner presses it once or drops it (ADR 0019).
// What is said between the two, and what presses a button, is decided in src/gear/room.js.
//
//   const share = WaveglassShare({ $, say, heard, danger, gear, face, identity, locks, put, post, link, whose, opened })
//       identity (id) → which device that is, by its own word, or null: it stays in this browser
//       heard(text)    what a device answered, in the reader's words
//       locks    the browser's locks (navigator.locks), or null: every tab answers for the link
//       tabs     a BroadcastChannel between the tabs of this browser, or null: a tab hears of the others when it is stored
//       put      the source 'room' of src/gear/page.js        post   one request to the gate, or null: there is none
//       link     (key, { remote, key } | null) → the address to send
//       whose    (remote, key) → 'main' | 'guest' | …: whose key it is, by the radio's own word
//       opened(id)   its pane is to be seen
//       preset   'at-once' | 'confirm': what the program that serves this page says of a guest's press, or undefined.
//                What the owner chose in this browser goes over it, and nothing a guest or the gate says does
//   share.join(key)     a link was opened        share.acts(device)   what its row offers
//   share.choose(id)    its row was pressed
(function (g) {
  'use strict';
  const QUIET_MS = 1000; // a wish is before the owner's eyes this long before it can be confirmed, and the next one comes this long after
  const OWN = 'waveglass.share'; // the owner's: for as long as the link is good, { key, secret, on: [{ is: which device, d: its name in
  // the room, made by chance, name }], radio: { remote, key } | null, ever: [every radio it had: their keys outlive it], stopped: no guest presses anything now,
  // stops: the marks of the Stops that stand, lifted: of those that were lifted, the last ones of each }
  const WRITES = 'waveglass.share.write'; // the lock under which the link is read, changed and written
  const ENDING = ['stop', 'revoke'];
  const MARKS = 32; // of each that are kept
  const LOG = 100; // presses that are listed
  const TOLD_MS = 10000; // a friend reads for so long which press was not made, whatever is pressed after it
  const PRESSES = 'waveglass.presses'; // the owner's choice, for every link of this browser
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

  g.WaveglassShare = ({ $, say, heard: inWords, danger, gear, face, identity, locks = null, tabs = null, put, post, link, whose, opened, preset, now = g.WaveglassRoom.steady(), every = setInterval }) => {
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
    let opens = ''; // the key of that room's link
    const called = new Map(); // a device's name in the room → the words for the button pressed last, and for the device
    const log = []; // the presses of guests, the newest first, { at, said }
    let hidden = false; // the owner has put the list away: the next press brings it back
    let stoppedAt = -Infinity;
    let halts = []; // each Stop and revoke that is not stored, the newest last, { id: its mark, key: the link whose guests press nothing here, revoked, lost: it could not be stored }
    let strict = false; // each press waits here, though the browser could not store that
    const out = new Map(); // a device's name in the room → whether it could not be stored that it is out of the link: this page shows it to nobody
    const units = new Map(); // a device's name in the room → { id, unit, about, rests, last: its picture, stop }
    const once = new Map(); // a device that does not say which one it is → a name for as long as it stays connected
    const openId = () => (g.WaveglassGear.opened(gear.get()) || {}).id;
    /** Which device this is, whatever row or port it has now: another one of its kind is never shared in its place. */
    const which = (id) => identity(id) || once.get(id) || null;
    const entry = () => (own && own.on.find((e) => e.is === which(openId()))) || null;
    const chosen = () => localStorage.getItem(PRESSES);
    /** What becomes of a guest's press now. A word that this page does not know may have meant to hold it, whoever said it. */
    const waits = () => { const is = chosen() || preset; return !!is && is !== 'at-once'; };
    const asks = () => strict || waits();
    const mark = () => crypto.randomUUID().slice(0, 8);
    const held_ = () => halts.filter((h) => !!own && h.key === own.key);
    /** The one the page speaks of: a revoke that is being stored, or else the last. */
    const halt = () => held_().find((h) => h.revoked && !h.lost) || held_().at(-1) || {};
    const revokes = () => !!halt().revoked && !halt().lost; // it is being stored
    const stops = () => !!own && (!!own.stopped || held_().length > 0);
    const how = () => (!own || stops() ? 'none' : asks() ? 'ask' : 'press');
    function settle() { if (live) live.choose(how()); paint(); }
    /** Whether a Resume that is stored knew this Stop: it stops nobody any more, however late this page hears of either. */
    const lifted = (id, by = own) => ((by && by.lifted) || []).includes(id);
    /** The link is this one from now on, or there is none. */
    function be(next) {
      own = next;
      halts = halts.filter((h) => !lifted(h.id)); // another tab may have let the guests press again
      if (live) live.choose(how()); // at once, before anything else
      follow();
      paint();
    }
    /** What is stored is changed in one step: `change` is given what stands there now, which another tab may have written. */
    async function write(change) {
      const at = () => { const next = change(stored()); if (next) localStorage.setItem(OWN, JSON.stringify(next)); else localStorage.removeItem(OWN); be(next); };
      if (locks) await locks.request(WRITES, at); else at();
    }
    /** This link is changed where it is stored, and in this page: at once when that takes something from the guests, and once
     *  it is stored when it gives them something. One that another tab has revoked meanwhile, or put another in its place,
     *  stays so: a key that was thrown away never comes back. */
    function keep(change, atOnce = true) {
      const { key } = own;
      if (atOnce) be(change(own));
      return write((was) => (was && was.key === key ? change(was) : was));
    }
    /** Whether it was stored. Where it was not, this page goes by what stands there: a page opened later will. */
    const through = (work) => work.then(() => true, () => { be(stored()); return false; });
    const revoking = () => say('The link is being revoked. Keep this page open until it says that this is done.');
    const stillGood = () => say('The link is still good: this browser did not store that it is revoked. Revoke it again.');
    const unrevoked = () => say('Nobody can press anything here for as long as this page is open. The link itself is still good: this browser did not store that it is revoked. Revoke it again.');
    const unsaved = () => say('This browser did not store the change, so nothing has changed.');
    /** The same where the tab that answers was asked, and may hold to it: this one does not know. */
    const unheld = () => (tabs && turn === 'other' ? say('This browser did not store the change. The tab that answers your guests may hold to it for as long as it is open.') : unsaved());
    /** What this page holds against the guests though it is not stored, in words. It holds only while this page answers them:
     *  another tab that takes over goes by what is stored. */
    function holds() {
      if (!own) return '';
      const { lost, revoked } = halt();
      if (lost && revoked) return live ? unrevoked() : stillGood();
      const e = own.on.find((x) => out.get(x.d));
      if (!live) return lost || e || strict ? unheld() : '';
      if (e) return say('Guests do not see {1} for as long as this page is open. The link still opens it: this browser did not store that it is out. Take it out again.', e.name);
      return strict ? say('Each press waits for you for as long as this page is open. This browser did not store it, so after that it is as it was before.') : '';
    }
    /** This page begins or ends to answer the guests: what it said of that is true no more. */
    const turned = () => { const said = holds(); if (said) news(said); };
    /** What became of the link, wherever the owner looks at it. */
    const news = (said) => { for (const id of ['share-revoked', 'share-copied', 'share-standing-ended']) text(id, said); };
    /** Something is said to be done when it is stored, and no moment before: who reads it may close the page. */
    async function stores(work, { during = '', done = '', failed = unsaved() } = {}) {
      news(during);
      const is = await through(work);
      news(is ? done : failed);
      return is;
    }

    // Two tabs of the owner would both answer for one link: the lock is the turn of one, the other waits for it.
    let turn = locks ? 'free' : 'mine'; // 'free' | 'asking' | 'other' | 'mine' | 'closing'
    let over = null;
    const hold = () => { turn = 'mine'; const held = new Promise((done) => { over = done; }); be(stored()); return held; }; // the tab that had the turn may have changed the link, and this one not have heard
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
      if (was) turned();
      if (locks) turn = 'closing';
      if (was) await was.close();
      if (locks) { turn = 'free'; over(); }
      follow();
    }
    const facts = (d) => ({ name: d.title || d.name, about: d.about, rest: face.rests(d.id), keys: face.keys(d.id), ...face.size(d.id) });
    function meet() {
      opens = own.key;
      live = host({ key: own.key, secret: own.secret, post, ...calm, now, every, how: how(), onChange: paint, onPress: pressed,
        press(name, button, long, still) { const { id } = units.get(name); called.set(name, words(id, button)); return face.press(id, button, long, still); } });
      turned();
    }
    function begin(e, d) {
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
      if (live && !(own && own.key === opens)) { for (const name of [...units.keys()]) end(name); close(); return; } // another link has its own room
      const here = gear.get().devices.filter((d) => d.phase === 'on' && SCREEN.every((x) => d.can.includes(x)) && face.has(d.id));
      for (const id of [...once.keys()]) if (!here.some((d) => d.id === id)) once.delete(id);
      const on = new Map(((post && own && own.on) || []).map((e) => [e, here.find((d) => which(d.id) === e.is)]).filter(([, d]) => d));
      const shared = [...on].filter(([e]) => !out.has(e.d)).map(([e, d]) => `${e.d} ${d.id}`);
      for (const [name, u] of [...units]) if (!shared.includes(`${name} ${u.id}`)) end(name);
      if (on.size && turn === 'free') seek();
      if (turn === 'mine' && on.size && !live) meet();
      if (turn === 'mine') for (const [e, d] of on) if (units.has(e.d)) describe(units.get(e.d), d); else if (!out.has(e.d)) begin(e, d);
      if (turn === 'mine' && !on.size && (live || locks)) close(); // one that is only out here keeps the turn: another tab would show it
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
    /** The words for a button and its device, as they are now. */
    function words(id, key) {
      const k = face.keys(id).find((x) => x.key === key);
      const of = find(id);
      return [k ? say(k.label) : key, of.title || of.name];
    }
    /** A guest's press went to the device: one line of the list, the newest first. It stays when the guest, the device or the link is gone. */
    function pressed({ id, name, d, long, how: is, why }) {
      if (asks() && is !== 'failed') return; // the owner has pressed that one themselves
      const said = [`${nameOf({ name })} (${sign(id)})`, ...called.get(d)];
      log.unshift({ at: new Date().toLocaleTimeString(), said: is === 'failed' ? say('{1} pressed {2} on {3}, and that went wrong: {4}', ...said, inWords(why))
        : long ? say('{1} pressed {2}, held, on {3}', ...said) : say('{1} pressed {2} on {3}', ...said) });
      log.splice(LOG);
      hidden = false;
      const rows = log.map((one) => { const li = document.createElement('li'); li.textContent = `${one.at} · ${one.said}`; return li; });
      $('share-live-list').replaceChildren(...rows);
    }
    /** What stands over all panes: the last press, and those before it, until the owner puts it away. */
    function overAll() {
      const stopped = stops() && (!!own.stopped || !!live); // a page that does not answer the guests stops nobody by itself
      const mine = stopped && !own.stopped ? halt() : {};
      const loose = !!mine.lost;
      show('share-live', !hidden && (log.length > 0 || (stopped && !!live && live.guests().length > 0)));
      text('share-live-said', mine.revoked ? (loose ? unrevoked() : revoking()) : loose ? say('Guests cannot press anything for as long as this page is open. This browser did not store it, so after that they can again: stop them once more, or revoke the link.')
        : stopped ? say('Guests cannot press anything now. You let them press again where you share the device.') : log.length ? log[0].said : '');
      show('share-live-list', log.length > 1 || (stopped && log.length > 0));
      show('btn-share-live-stop', !!own);
      for (const id of ['btn-share-stop', 'btn-share-live-stop']) $(id).disabled = stopped && !loose;
      show('btn-share-resume', stopped);
      $('btn-share-resume').disabled = revokes() || now() - stoppedAt < QUIET_MS; // the hand that stopped them may click twice
    }
    /** What is known of who sees it: a guest who only listens tells nobody. */
    function watched() {
      if (turn === 'other') return say('Another tab of this browser answers for this link now. This one takes over when that tab is closed.');
      if (turn === 'asking') return say('Opening the meeting place…');
      if (!live) return say('None of its devices is connected in this page, so it shows none now.');
      if (!units.size) return say('This page shows your guests no device now. Other tabs of this browser wait for as long as it is open, or until the change is stored.');
      const door = live.gate();
      if (door === 'asking') return say('Opening the meeting place…');
      if (door === 'full') return say('There is no free place at the meeting place now, so it may be that nobody can open the link. This page tries again.');
      if (door === 'none') return say('Sharing is not available now: the meeting place this page uses has no rooms for it. Nobody can open the link.');
      if (door !== 'up') return say('This page does not reach the meeting place, so nobody can open the link now. It tries again.');
      const guests = live.guests();
      return guests.length ? say('At least these watch now: {1}', guests.map((x) => `${nameOf(x)} (${sign(x.id)})`).join(', ')) : say('Nobody says that they watch now.');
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
      text('share-reach', face.reach(openId()) || say('Whoever has this link can press everything on this device.'));
      const holding = strict && !!live;
      $('share-confirm').checked = holding || waits();
      text('share-from', `${holding || waits() ? say('Each press waits for you.') : say('A press goes to the device at once.')} ${holding ? say('It is so for as long as this page is open.') : chosen() ? say('You chose that in this browser.') : preset ? say('The program that serves this page is set so.') : say('It is so until you choose.')}`);
      overAll();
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
      const one = { is: which(d.id), d: crypto.randomUUID().slice(0, 8), name: d.name };
      const { key } = own || {};
      const made = key ? null : { ...await create(), radio: null, on: [], ever: [] };
      await stores(write((was) => { // a new link only where no other tab has made one meanwhile
        const to = was || made;
        if (!to || (key && to.key !== key)) return was;
        return { ...to, on: [...to.on.filter((e) => e.is !== one.is && (!e.is.startsWith('once:') || [...once.values()].includes(e.is))), one] };
      }));
      $('share-link').focus();
      $('share-link').select();
    });
    $('btn-share-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('share-link').value); text('share-copied', say('link copied')); } catch (_) { $('share-link').select(); text('share-copied', say('copy the selected link yourself: the browser did not')); }
    });
    /** The tab that answers the guests does the same as this one does, before it hears that anything was stored. What stops the
     *  guests is told by the one that answers too: another may take over before it is stored. */
    const ask = (what, d, id) => { if (tabs && own && (!live || ENDING.includes(what))) tabs.postMessage({ what, d, id, key: own.key }); };
    async function takeOut({ d, name }, gone) {
      ask('out', d);
      out.set(d, false);
      follow();
      news('');
      const done = await through(keep((o) => ({ ...o, on: o.on.filter((e) => !gone(e)) }), false));
      out.set(d, !done);
      news(done ? say('The link does not open {1} any more.', name) : holds());
      return done;
    }
    const outHere = () => { const it = entry(); return takeOut(it, (e) => e.is === it.is); }; // the owner means the device, also where it was shared again and this tab has not heard
    $('btn-share-end').addEventListener('click', async () => $(await outHere() ? 'btn-share' : 'btn-share-end').focus());
    /** Nobody presses anything from the click on. The room and the turn of this tab stay until it is stored: another tab
     *  that took over sooner would open the link again. */
    async function revoke() {
      const { key, ever } = own;
      const mine = { id: mark(), key, revoked: true, lost: false };
      halts.push(mine);
      stoppedAt = now();
      settle();
      // the radio's key lives at the radio: only there can it be taken back, also when the radio was taken out of the link
      const said = ever.length ? say('The link shows no device any more. The key of the radio {1} is good until you revoke it there: waveglass guest revoke <name>', ever.join(', ')) : say('The link opens nothing any more.');
      news(revoking());
      const is = await through(keep(() => null, false));
      if (is) halts = halts.filter((h) => h.key !== key); else { mine.lost = true; hidden = false; }
      news(is ? said : holds());
      settle();
      return is;
    }
    const revokeAll = () => { ask('revoke'); return revoke(); }; // each tab holds it by a mark of its own: a Resume in one lifts it in no other
    // the buttons go when the link does, and not before
    $('btn-share-revoke').addEventListener('click', async () => $(await revokeAll() ? 'btn-share' : 'btn-share-revoke').focus());
    $('btn-share-standing-revoke').addEventListener('click', async () => $(await revokeAll() ? 'radio-panel' : 'btn-share-standing-revoke').focus());
    const tell = (said, bad = false) => { text('share-radio-state', said); danger($('share-radio-state'), bad); };
    $('share-radio-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const radio = radioOf($('in-share-radio').value);
      if (!radio) { tell(say('that is no link to a radio with a key: waveglass guest add <name> prints one'), true); return; }
      tell(say('asking the radio whose key that is…'));
      $('btn-share-radio').disabled = true;
      try {
        const is = await whose(radio.remote, radio.key);
        if (is === 'main') tell(say('that is the radio\'s main key: it never goes into a link for a guest. waveglass guest add <name> makes one of their own'), true);
        else if (is !== 'guest') tell(say('the radio does not say that this is a guest\'s key: is the key right, and its program up to date?'), true);
        else if (own && !await through(keep((o) => ({ ...o, radio, ever: [...new Set([...o.ever, radio.remote])] }), false))) tell(unsaved(), true);
        else if (!(own && own.radio && own.radio.remote === radio.remote)) tell(say('the link was revoked meanwhile, so it does not open the radio {1}', radio.remote), true);
        else { $('in-share-radio').value = ''; tell(say('the link opens the radio {1} too: send it again', radio.remote)); }
      } catch (err) { tell(say('the radio could not be asked: {1}', err.message), true); }
      $('btn-share-radio').disabled = false;
    });
    $('btn-share-radio-out').addEventListener('click', async () => {
      tell('');
      if (await through(keep((o) => ({ ...o, radio: null })))) tell(say('The link you copy now opens no radio. One sent before still does, until you revoke its key at the radio.'));
      else tell(unsaved(), true);
    });
    function choosePresses(wait) {
      if (wait) ask('confirm');
      try { localStorage.setItem(PRESSES, wait ? 'confirm' : 'at-once'); strict = false; news(''); } catch (_) {
        strict = strict || wait;
        news(wait ? holds() || unheld() : unsaved());
      }
      settle(); // the box shows what holds
    }
    $('share-confirm').addEventListener('change', () => choosePresses($('share-confirm').checked));
    /** Each Stop holds in this page from the click until it is stored, whether or not the page answers the guests yet. */
    async function stop(id = mark()) {
      if (lifted(id) || lifted(id, stored())) return;
      const mine = { id, key: own.key, lost: false };
      const here = !!live;
      halts.push(mine);
      stoppedAt = now();
      hidden = false;
      settle();
      const is = await through(keep((o) => (lifted(id, o) ? o : { ...o, stopped: true, stops: [...(o.stops || []).filter((x) => x !== id), id].slice(-MARKS) }), false));
      const at = halts.indexOf(mine);
      if (is) halts = halts.filter((h, i) => i > at || h.revoked); // what is stored holds in the place of the Stops before it, and of no revoke
      else if (here || live) mine.lost = true;
      else halts = halts.filter((h) => h !== mine); // this page answers nobody, so it holds nobody
      news(is || live ? '' : unheld());
      settle();
    }
    if (tabs) {
      const does = { stop: (d, id) => stop(id), revoke, confirm: () => choosePresses(true), out: (d) => { const e = own.on.find((x) => x.d === d); return e && takeOut(e, (x) => x.d === d); } }; // a late word means that entry: shared again, the device has another one
      tabs.onmessage = ({ data }) => (own && (live || ENDING.includes(data?.what)) && Object.hasOwn(does, data?.what) && own.key === data.key ? does[data.what](data.d, data.id) : null); // a tab of another version may say more, or no mark
    }
    for (const id of ['btn-share-stop', 'btn-share-live-stop']) {
      $(id).addEventListener('click', () => { const its = mark(); ask('stop', undefined, its); return stop(its); });
    }
    $('btn-share-resume').addEventListener('click', async () => {
      if (revokes() || now() - stoppedAt < QUIET_MS) return;
      const known = [...(own.stops || []), ...held_().map((h) => h.id)]; // it lifts these: a Stop its owner did not see here holds
      await stores(keep((o) => {
        const stops_ = (o.stops || []).filter((id) => !known.includes(id));
        return { ...o, stopped: stops_.length > 0, stops: stops_, lifted: [...(o.lifted || []), ...known].slice(-MARKS) };
      }, false));
    });
    $('btn-share-live-hide').addEventListener('click', () => { hidden = true; paint(); });
    $('btn-share-press').addEventListener('click', () => (stood(shown) ? shown.live.confirm(shown.id) : null));
    $('btn-share-looked').addEventListener('click', () => shown.live.looked(shown.id));
    $('btn-share-drop').addEventListener('click', () => shown.live.drop(shown.id));

    // ---- the guest's side -----------------------------------------------------------------------------
    // One link, some devices: the first to come takes the row that stood there while the owner was called.
    let held = null; // { id, key, talk, rows: [{ id, d, name, about, keys, here, up: it was said to be, own, rest }], may, sent, wish, ended, refused: what src/gear/room.js says of this page's own }
    const row = (id) => ({ id, d: null, name: say('A shared device'), about: say('on its owner\'s computer'), keys: '', here: true, up: false, own: null, rest: false });
    const whole = (r) => `room:${r.id}`;
    const seen = () => { const at = held && openId(); return (at && held.rows.find((r) => whole(r) === at)) || null; };
    function list() {
      put(held ? held.rows.map((r) => ({ id: r.id, name: r.name, about: r.about, kind: 'device', transport: 'room', here: r.here, may: ['screen', 'asks'] })) : []);
    }
    const DIRECT = { dropped: (b) => say('{1} was not pressed: the device does not take it now.', b),
      changed: (b) => say('{1} was not pressed: the owner had just changed what a press does. What you pressed after it was not pressed either.', b),
      unsent: (b) => say('{1} did not reach the meeting place, so it was not pressed.', b),
       pressed: (b) => say('{1} was pressed.', b), failed: (b) => say('The device did not take {1}. What you pressed after it was not pressed either.', b),
      late: (b) => say('{1} came too late and was not pressed, nor was what you pressed after it.', b), many: (b) => say('That was too fast: {1} was not pressed, nor was what you pressed after it.', b),
      lost: (b) => say('A press before {1} got lost on the way. So {1} was not pressed, nor was what you pressed after it.', b) };
    const ENDED = { stopped: (b) => say('{1} was not pressed: the owner has stopped it.', b), pressed: (b) => say('The owner pressed {1}.', b), dropped: (b) => say('The owner did not press {1}.', b), old: (b) => say('Nobody answered in a minute, so {1} was not pressed.', b),
      failed: (b) => say('The owner said yes, and the device did not take {1}.', b) };
    function word() {
      const r = seen();
      if (!r || !r.own) return;
      const { may, sent, wish, ended, refused } = held;
      text('unit-may', may === 'ask' ? say('A button you press here is a wish. The owner sees it beside the live picture and presses it, or does not.')
        : may === 'none' ? say('The owner lets nobody press anything now.') : say('A button you press here is pressed on the device at once.'));
      const button = (key) => { const k = face.keys(whole(r)).find((x) => x.key === key); return k ? say(k.label) : key; };
      const over = (e) => { const is = ((e.direct && DIRECT[e.how]) || ENDED[e.how] || DIRECT[e.how])(button(e.key)); return e.later && ['stopped', 'dropped', 'unsent'].includes(e.how) ? `${is} ${say('What you pressed after it was not pressed either.')}` : is; };
      const is = !r.here ? '' : r.rest ? say('Its owner uses it for something else now: its screen and its buttons wait.')
        : wish ? wish.d === r.d ? say('You wish {1}. Its owner sees it, and decides.', button(wish.key)) : say('One wish at a time: its owner has not answered the last one yet.')
          : sent && sent.d === r.d ? sent.quiet ? say('No word came back about {1}: it may not have been pressed.', button(sent.key)) : say('On its way: {1}', button(sent.key))
            : ended && ended.d === r.d ? over(ended)
              : may === 'press' ? say('Press a button.') : may === 'none' ? say('The owner lets nobody press anything now.') : say('Press a button, and its owner is asked.');
      // the first one not made stays told while others are made after it
      const first = refused && r.here && refused.d === r.d && now() - refused.at < TOLD_MS ? over({ ...refused, direct: true }) : '';
      text('unit-word', first && first !== is ? `${first} ${is}` : is);
    }
    const WHY = { nobody: say('its owner does not share it now: waiting'), away: say('this page does not reach the meeting place: is it online? It tries again'), full: say('there is no free place now. This page tries again') };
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
      r.own.lets(!held.wish && !r.rest && held.may !== 'none');
      return !was;
    }
    function heard(state) {
      const back = [];
      Object.assign(held, { may: state.may, sent: state.sent, wish: state.wish, ended: state.ended, refused: state.refused });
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
    let coming = null; // the key opened last
    async function join(given) {
      const key = given || sessionStorage.getItem(HELD);
      if (!key || !post) return;
      if (!good(key)) { text('local-state', say('that link is not whole: ask for it again, and copy all of it')); danger($('local-state'), true); return; }
      sessionStorage.setItem(HELD, key);
      coming = key;
      const { id } = await room(key);
      if (coming !== key) return; // another link came meanwhile
      if (held && held.talk) leave();
      held = { id: id.slice(0, 12), key, talk: null, rows: [], may: 'ask', sent: null, wish: null, ended: null, refused: null };
      held.rows.push(row(held.id));
      list();
      choose();
    }
    // revoked, or changed, in another tab of this browser: this one keeps nothing going that was ended there
    g.addEventListener('storage', (e) => { if (e.key === OWN || e.key === PRESSES || e.key === null) be(stored()); });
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

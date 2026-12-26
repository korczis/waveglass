// A device shared between two people, as the page shows it. The owner of one that has a screen and buttons makes a
// link; who opens it has the device in their own list, sees its screen, and may ask to press its buttons.
// The owner says yes for ten minutes in the bar that stands over every pane, and takes it back there.
// What is said between the two, and who may press, is decided in src/gear/room.js.
//
//   const share = WaveglassShare({ $, say, danger, gear, face, put, post, link, opened })
//       put      the source 'room' of src/gear/page.js        post   one request to the gate, or null: there is none
//       link     (key) → the address to send                 opened(id)   its pane is to be seen
//   share.join(key)     a link was opened        share.acts(device)   what its row offers
//   share.choose(id)    its row was pressed
(function (g) {
  'use strict';
  const MINUTES = 10;
  const OWN = 'waveglass.share.'; // + the device: the key of its link, for as long as the link is good
  const HELD = 'waveglass.shared'; // the key this tab was opened with
  const NAME = 'waveglass.name';
  const SCREEN = ['screen', 'buttons'];
  const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  g.WaveglassShare = ({ $, say, danger, gear, face, put, post, link, opened, now = Date.now }) => {
    const { host, guest, room, key: fresh, good } = g.WaveglassRoom;
    const { nap, pause, chance } = g.WaveglassPatience;
    const calm = { nap, pause: (n) => pause(n, chance()) };
    const show = (id, on) => $(id).classList.toggle('hidden', !on);
    const text = (id, said) => { if ($(id).textContent !== said) $(id).textContent = said; }; // a reader hears a change only
    const find = (id) => gear.get().devices.find((d) => d.id === id);
    const nameOf = (g_) => g_.name || say('A guest');

    // ---- the owner's side -----------------------------------------------------------------------------
    const hosts = new Map(); // device → { key, host, stop }
    const openId = () => (g.WaveglassGear.opened(gear.get()) || {}).id;
    function begin(id, key) {
      const d = find(id);
      const h = host({ key, post, ...calm, now, press: (which, long) => face.press(id, which, long), onChange: paint });
      hosts.set(id, { key, host: h, about: null, stop: face.watch(id, h.frame) });
      describe(d);
      paint();
    }
    /** What the guests are told of it, when that changed. */
    function describe(d) {
      const h = hosts.get(d.id);
      if (h.about === d.about) return;
      h.about = d.about;
      h.host.facts({ name: d.title || d.name, about: d.about, ...face.size(d.id) });
    }
    function end(id) {
      const h = hosts.get(id);
      hosts.delete(id);
      h.stop();
      h.host.close();
      paint();
    }
    /** A device that came, or came back, is shared again by the link it had; one that left is not. */
    function follow() {
      if (post) for (const d of gear.get().devices) {
        const here = d.phase === 'on' && SCREEN.every((x) => d.can.includes(x)) && face.has(d.id);
        const key = localStorage.getItem(OWN + d.id);
        if (hosts.has(d.id)) describe(d); else if (here && key) begin(d.id, key);
      }
      for (const id of [...hosts.keys()]) if ((find(id) || {}).phase !== 'on') end(id);
    }
    /** What the bar is about: a guest who may press now, else the first who asks. */
    function matter() {
      for (const [id, { host: h }] of hosts) { const w = h.word(); if (w) return { id, h, who: h.guests().find((x) => x.id === w.guest), until: w.until }; }
      for (const [id, { host: h }] of hosts) { const who = h.guests().find((x) => x.asks); if (who) return { id, h, who }; }
      return null;
    }
    function paint() {
      const own = hosts.get(openId());
      show('share-off', !own);
      show('share-on', !!own);
      if (own) {
        const to = link(own.key);
        if ($('share-link').value !== to) $('share-link').value = to;
        const here = own.host.guests();
        text('share-who', here.length ? say('Watching now: {1}', here.map(nameOf).join(', ')) : say('Nobody has opened it now.'));
      }
      $('btn-share').disabled = !post;
      const m = matter();
      show('share-bar', !!m);
      if (!m) return;
      const of = find(m.id);
      const name = nameOf(m.who);
      text('share-said', m.until ? say('{1} may press the buttons of {2}', name, of.name) : say('{1} asks to press the buttons of {2}', name, of.name));
      text('share-left', m.until ? clock(m.until - now()) : '');
      show('share-risk', !m.until);
      show('btn-share-yes', !m.until);
      show('btn-share-no', !m.until);
      show('btn-share-stop', !!m.until);
    }
    $('btn-share').addEventListener('click', () => {
      const id = openId();
      const key = fresh();
      localStorage.setItem(OWN + id, key);
      begin(id, key);
      $('share-link').focus();
      $('share-link').select();
    });
    $('btn-share-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('share-link').value); text('share-copied', say('link copied')); } catch (_) { $('share-link').select(); text('share-copied', say('copy the selected link yourself: the browser did not')); }
    });
    $('btn-share-end').addEventListener('click', () => { const id = openId(); localStorage.removeItem(OWN + id); text('share-copied', ''); end(id); $('btn-share').focus(); });
    $('btn-share-yes').addEventListener('click', () => { const m = matter(); m.h.allow(m.who.id, MINUTES * 60000); $('btn-share-stop').focus(); });
    $('btn-share-no').addEventListener('click', () => { const m = matter(); m.h.refuse(m.who.id); });
    $('btn-share-stop').addEventListener('click', () => matter().h.stop());

    // ---- the guest's side -----------------------------------------------------------------------------
    let held = null; // { id, key, name, about, talk, own, state }
    function list() {
      put(held ? [{ id: held.id, name: held.name, about: held.about, kind: 'device', transport: 'room', here: held.here, may: ['screen', 'asks'] }] : []);
    }
    const whole = () => `room:${held.id}`;
    function word() {
      if (!held || !held.state) return;
      const { here, asks, until } = held.state;
      const may = here && until > now();
      held.own.lets(may);
      show('unit-ask-form', !may);
      $('btn-unit-ask').disabled = !here || asks;
      text('unit-word', !here ? '' : may ? say('You may press the buttons.') : asks ? say('Asked. The owner has to say yes at their computer.') : say('You see its screen. Ask before you press.'));
      text('unit-left', may ? clock(until - now()) : '');
    }
    function told(state) {
      const h = held;
      const first = !h.state;
      const was = h.state && h.state.here;
      if (state.here && (first || h.name !== state.facts.name || h.about !== state.facts.about)) {
        if (h.own) h.own.end();
        h.name = state.facts.name || h.name;
        h.about = state.facts.about;
        h.own = face.put(whole(), { ...state.facts, lets: false, press: (key, long) => h.talk.press(key, long) });
      }
      if (!h.own) { h.here = false; gear.send({ type: 'lost', id: whole(), why: say('its owner does not share it now: waiting') }); list(); return; }
      h.state = state;
      h.here = state.here;
      list();
      if (state.here && !was) {
        gear.send({ type: 'opened', id: whole(), note: say('shared by its owner') });
      } else if (!state.here) gear.send({ type: 'lost', id: whole(), why: say('its owner does not share it now: waiting') });
      word();
    }
    function choose() {
      const id = whole();
      if (held.talk) { gear.send({ type: 'inspect', id }); opened(id); return; }
      gear.send({ type: 'open', id });
      gear.send({ type: 'inspect', id });
      opened(id); // there or not: the pane says how it fares
      held.state = null;
      const h = held;
      const mine = (fn) => (what) => { if (held === h && h.talk === talk) fn(what); }; // one that was left may still speak once
      const talk = guest({ key: h.key, post, ...calm, now, name: () => $('in-unit-name').value.trim(), onFrame: mine((f) => h.own.draw(f)), onState: mine(told) });
      h.talk = talk;
    }
    function leave() {
      held.talk.close();
      if (held.own) held.own.end();
      Object.assign(held, { talk: null, own: null, state: null });
      gear.send({ type: 'closed', id: whole() });
      list();
    }
    async function join(given) {
      const key = given || sessionStorage.getItem(HELD);
      if (!key || !good(key) || !post) return;
      sessionStorage.setItem(HELD, key);
      if (held && held.talk) leave();
      held = { id: (await room(key)).id.slice(0, 12), key, name: say('A shared device'), about: say('on its owner\'s computer'), here: true };
      list();
      choose();
    }
    $('in-unit-name').value = localStorage.getItem(NAME) || '';
    $('in-unit-name').addEventListener('change', () => localStorage.setItem(NAME, $('in-unit-name').value.trim()));
    $('unit-ask-form').addEventListener('submit', (e) => { e.preventDefault(); held.talk.ask(); });

    gear.on(() => { follow(); face.paint(); paint(); });
    setInterval(() => { paint(); word(); }, 1000);
    danger($('share-none'), false);
    show('share-none', !post);
    paint();
    return { join, choose,
      acts: (d) => (d.phase === 'idle' ? [{ act: 'forget', label: say('Forget'), run() { sessionStorage.removeItem(HELD); held = null; list(); } }]
        : [{ act: 'disconnect', label: say('Disconnect'), run: leave }]) };
  };
})(globalThis);

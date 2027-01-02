// A radio behind NAT as the page's source: found at the rendezvous (native/server/rendezvous.rs), reached
// directly over WebRTC, spoken to over data channels by the names native/server/remote.rs answers. The same
// client the page has for the server, the demo and USB: status, tune, connect and audioSource.
(function () {
  const { pause: pauseAfter, final, nap, chance, NOT_IT, LONG } = window.WaveglassPatience;
  const GATHER_MS = 3000; // a STUN server that does not answer is not waited for longer
  const NAMELESS_MS = 8000; // unless nothing in the offer leads here from outside yet
  const OPEN_MS = 12000;
  const LIST_MS = 12000;
  const CALL_MS = 30000; // past the 24 s the gate holds a call
  const LOST_MS = 5000;
  const ASK_MS = 15000;
  const ANSWER = 2 * 4 * 48000; // bytes of an answer, twice the longest piece of sound there is to ask for
  const MANY = 4; // questions about lost pieces on the channel at a time, whoever asked them: one that was given up is still answered

  /** What identifies one end of a connection: the hashes of its certificate. */
  const fingerprints = (sdp) => sdp.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('a=fingerprint:')).sort().join('\n');
  /** The proof that `side` (page or radio) knows the key, good for this connection alone; the key stays here. */
  async function proof(key, side, sdp) {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = await crypto.subtle.sign('HMAC', k, enc.encode(`waveglass ${side}\n${fingerprints(sdp)}`));
    return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const silent = () => new Error('the radio did not answer');
  /** `promise`, or after `ms` the error `why()` gives then. */
  function within(promise, ms, why) {
    let timer;
    return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(why()), ms); })]).finally(() => clearTimeout(timer));
  }
  const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

  /** The rendezvous' answer; its refusal as an error. */
  async function desk(config, path, body) {
    // a provider that turns a request away before the gate answers in its own words, or in none the page may read
    const busy = (status) => Object.assign(new Error('the meeting place does not answer now'), { status });
    // a question lost with the network it left on would be waited for without end. The body goes as text:
    // for JSON the browser would first ask the gate whether it may, one more way there and back
    const res = await fetch(config.rendezvous + path, { signal: AbortSignal.timeout(body ? CALL_MS : LIST_MS),
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : { cache: 'no-store' }) }).catch(() => { throw busy(0); });
    const said = await res.json().catch(() => { throw busy(0); }); // not the gate's words: no refusal of its own
    if (!res.ok) throw Object.assign(new Error(said.error), { status: res.status });
    return said;
  }
  /** The radios waiting now, those that can do what `wants` asks (covers in MHz, mode), and those that do not say what they can. */
  const radios = async (config, wants = {}) => (await desk(config, `/radios?${new URLSearchParams({ ...wants, private: '1' })}`)).radios;

  /** One connection: `ask(what, more)`, `open(kind, onItem)`, `over` (resolves when it ends). */
  async function link(config, id, key) {
    const pc = new RTCPeerConnection({ iceServers: config.stun.length ? [{ urls: config.stun }] : [] });
    const api = pc.createDataChannel('api');
    // Both are listened for from the start. The browser can open the channel, or have found every way, while the
    // page still waits to be told that its own step is done; an event nobody listened for does not come again.
    const opened = new Promise((r) => { api.onopen = r; });
    const gathered = new Promise((r) => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
    let stood = false; // a way between the two was found: what fails after that is not the networks' doing
    pc.oniceconnectionstatechange = () => { stood ||= /^(connected|completed)$/.test(pc.iceConnectionState); };
    const unmet = () => (stood ? silent() : new Error('no direct way to that radio: both networks keep it closed'));
    const waiting = new Map();
    let n = 0;
    let end;
    const over = new Promise((resolve) => { end = resolve; });
    const close = () => { window.removeEventListener('pagehide', close); pc.close(); for (const w of waiting.values()) w.no(new Error('the connection ended')); waiting.clear(); unasked(); end(); };
    const asked = new Map(); // the pieces of sound asked for again, by the number of the question
    const unasked = () => { for (const w of asked.values()) w.no(new Error('the connection ended')); asked.clear(); };
    api.onclose = close;
    // a page that is left says so: otherwise the radio keeps its place for half a minute more
    window.addEventListener('pagehide', close);
    // a connection the browser calls lost can return within seconds; its own verdict takes half a minute
    let lost = 0;
    pc.onconnectionstatechange = () => {
      clearTimeout(lost);
      if (pc.connectionState === 'failed') close();
      if (pc.connectionState === 'disconnected') lost = setTimeout(close, LOST_MS);
    };
    api.onmessage = (ev) => {
      const said = JSON.parse(ev.data);
      const w = waiting.get(said.n);
      if (!w) return;
      waiting.delete(said.n);
      if ('error' in said) w.no(new Error(said.error)); else w.yes(said.ok);
    };
    const ask = (what, more) => {
      n += 1;
      const mine = n;
      return within(new Promise((yes, no) => {
        if (api.readyState !== 'open') { no(new Error('the connection ended')); return; }
        waiting.set(mine, { yes, no });
        api.send(JSON.stringify({ n: mine, do: what, ...more }));
      }), ASK_MS, silent).finally(() => waiting.delete(mine)); // one that nobody answered leaves nothing behind
    };
    /** A stream of the radio, item by item; what is late is dropped, not queued. */
    const open = (kind, onItem, onClose, late = 1000) => {
      const ch = pc.createDataChannel(kind, { ordered: true, ...(late && { maxPacketLifeTime: late }) });
      ch.binaryType = 'arraybuffer';
      ch.onmessage = (ev) => onItem(ev.data);
      ch.onclose = onClose;
      return Object.assign(() => { ch.onmessage = null; ch.onclose = null; ch.close(); }, { ch });
    };
    let pieces = null; // the channel on which a lost piece of the sound comes again: nothing on it is dropped
    /** What the radio still has of a piece of its sound, and after it a head of no samples: where its numbers stand.
     *  The recorder and a tool of the page may ask at once: a question has a number, the channel keeps the order, and
     *  the end of each answer names the question, so what came before it is that one's. */
    const again = async (piece, { signal } = {}) => {
      if (pieces && pieces.owed() >= MANY) throw new Error('four questions are under way');
      n += 1;
      const mine = n;
      if (!pieces) {
        let got = [];
        let room = ANSWER; // whoever says more than was asked for is not listened to
        const sent = new Set(); // the questions that were sent and not answered yet
        const early = new Map(); // what is asked before the channel opens, by the number of the question
        const stop = open('again', (data) => {
          if (typeof data !== 'string') { room -= data.byteLength; if (room >= 0) for (const b of window.WaveglassWhole.parser()(new Uint8Array(data))) got.push(b); return; }
          const { n: of, now } = JSON.parse(data);
          const all = got;
          got = [];
          room = ANSWER;
          if (!sent.delete(of)) return; // an answer has one end: another one, or one nobody asked for, makes no room for a question
          const w = asked.get(of);
          if (w) w.yes([...all, { head: { count: 0, ...now }, samples: new Uint8Array(0) }]); // else it was given up
        }, () => { pieces = null; unasked(); }, 0);
        const send = (of, q) => { sent.add(of); stop.ch.send(q); };
        stop.ch.onopen = () => { for (const [of, q] of early) send(of, q); early.clear(); };
        pieces = { ask(of, q) { if (stop.ch.readyState === 'open') send(of, q); else early.set(of, q); }, forget: (of) => early.delete(of), owed: () => sent.size + early.size, stop };
      }
      const { stop, forget, ask: put } = pieces;
      let given = false;
      try {
        const said = await within(new Promise((yes, no) => {
          asked.set(mine, { yes, no });
          if (signal) signal.addEventListener('abort', () => no(new Error('nobody waits for it')), { once: true });
          put(mine, JSON.stringify({ n: mine, ...piece }));
        }), ASK_MS, silent);
        given = true;
        return said;
      } finally {
        asked.delete(mine);
        forget(mine);
        // what was given up would still be answered, one after the other: with the last of them the channel ends
        if (!given && !asked.size && pieces && pieces.stop === stop) { pieces = null; stop(); }
      }
    };
    /** The way between the two ends: its round trip, and what the far end is (`relay`: no direct way was found). */
    async function way() {
      const stats = [...(await pc.getStats()).values()];
      const pair = stats.find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
      const far = pair && stats.find((s) => s.id === pair.remoteCandidateId);
      return pair && { rtt: pair.currentRoundTripTime * 1000, received: pair.bytesReceived, type: far ? far.candidateType : '' };
    }
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await Promise.race([pause(GATHER_MS), gathered]);
      if (!/ typ srflx/.test(pc.localDescription.sdp)) await Promise.race([pause(NAMELESS_MS - GATHER_MS), gathered]);
      const { sdp } = pc.localDescription;
      const said = await desk(config, `/radios/${id}/call`, { sdp, ...(key && { proof: await proof(key, 'page', sdp) }) });
      // the radio proves the key too: whoever stands between the two could not
      if (said.proof && said.proof !== await proof(key, 'radio', said.sdp)) throw new Error(NOT_IT);
      await pc.setRemoteDescription({ type: 'answer', sdp: said.sdp });
      await within(Promise.race([opened, over.then(() => { throw unmet(); })]), OPEN_MS, unmet);
      return { ask, open, again, way, close, over, verified: !!said.proof };
    } catch (e) {
      close();
      throw e;
    }
  }

  /** A connection to `id` and what the radio says of itself; one that does not answer is closed, and so is
   *  one whose radio does not: its status is asked for too, which the program beside it cannot make up. */
  async function greeted(config, id, key) {
    const l = await link(config, id, key);
    try { return [l, (await Promise.all([l.ask('hello'), l.ask('status')]))[0]]; } catch (e) { l.close(); throw e; }
  }

  /** Whose key it is, by the radio's own word: 'main', 'guest', or undefined for one that opens nothing or a radio
   *  whose program is too old to say. */
  async function whose(config, id, key) {
    const [l, hello] = await greeted(config, id, key);
    l.close();
    return hello.key;
  }

  /** The radio `id` as a source. `onState(text)` says how the connection fares; `onEnd(error)` that it
   *  refuses this page now. A connection that is lost is asked for again until it is back. */
  async function createRemote(config, id, { key, onState, onEnd }) {
    let closed = false;
    let [now, { radio, tune: mayTune, sound: numbered }] = await greeted(config, id, key);
    const subs = new Set(); // each takes the stream anew from every connection
    let began = null; // the first head of sound this connection brought: the radio gives nothing from before it again
    let up = true; // the connection stands: a stream can be opened on it
    /** Opens the stream; one the radio ends while the connection stands (its program started again) is
     *  asked for anew. */
    function attach(s) {
      s.stop = () => {};
      if (!up) return;
      const on = now;
      s.stop = on.open(typeof s.kind === 'function' ? s.kind() : s.kind, (item) => { s.tries = 0; s.onItem(item); }, async () => {
        if (!up || on !== now) return;
        if (s.onState) s.onState('reconnecting');
        s.tries += 1;
        await nap(pauseAfter(s.tries - 1, chance()));
        if (up && on === now && subs.has(s)) attach(s);
      });
    }
    async function keep() {
      await now.over;
      up = false;
      began = null;
      if (closed) return;
      for (const s of subs) if (s.onState) s.onState('reconnecting');
      for (let n = 0; ; n++) {
        onState(n < LONG ? 'reconnecting' : 'away');
        await nap(pauseAfter(n, chance()));
        if (closed) break;
        try {
          const [next, hello] = await greeted(config, id, key);
          if (closed) { next.close(); return; }
          now = next;
          up = true;
          ({ radio, tune: mayTune, sound: numbered } = hello);
          for (const s of subs) attach(s);
          onState('');
          keep();
          return;
        } catch (e) {
          if (final(e)) { closed = true; onEnd(e); return; }
        }
      }
    }
    keep();
    // the sound has one channel, as the radio gives no second one: whoever listens beside the first hears the same
    const ears = new Set();
    let deaf = null; // closes it
    function hear(push) {
      const { int16ToFloat } = window.WaveglassAudio;
      let read; // of one stream: a radio without numbers counts from 0 on the next one
      ears.add(push);
      deaf = deaf || listen({ kind() { read = numbered && window.WaveglassWhole.parser(); return numbered ? 'sound' : 'audio'; }, onItem(buf) {
        const [b] = read ? read(new Uint8Array(buf)) : [{ samples: new Uint8Array(buf) }];
        began = began || b.head;
        for (const ear of ears) ear(int16ToFloat(b.samples, null, 2).samples, b.head); // each its own: a player mutes and gives it away
      } });
      return () => { ears.delete(push); if (!ears.size) { deaf(); deaf = null; } };
    }
    const listen = (s) => { s.tries = 0; subs.add(s); attach(s); return () => { subs.delete(s); s.stop(); }; };
    return {
      simulated: false,
      remote: id,
      get radio() { return radio; },
      get verified() { return now.verified; },
      get mayTune() { return mayTune; },
      way: () => now.way(),
      // the key is asked for beside the radio in the list, not as a server's token
      status: async () => ({ ...await now.ask('status'), tune_needs_token: false }),
      tune: (update) => now.ask('tune', { update }),
      plan: (update) => now.ask('plan', update ? { update } : {}),
      readings: () => now.ask('readings'),
      connect: (onFrame, onLost) => listen({ kind: 'frames', onItem: (text) => onFrame(JSON.parse(text)), onState: onLost }),
      // a radio that says `sound` numbers its samples, and gives a lost piece again; an older one does neither
      audioSource: () => Object.assign((push, signal) => new Promise((done) => {
        const stop = hear(push);
        signal.addEventListener('abort', () => { stop(); done(); });
      }), { again: Object.assign((piece, how) => now.again(piece, how), { from: () => began || null }) }),
      close() { closed = true; now.close(); },
    };
  }

  // ---- the list of them, in the radio pane -------------------------------------------------------
  const EVERY_MS = 15000;
  const READ_MS = 8000; // why something failed, or what was done, stays this long before the connection's figures return
  const KEY = 'waveglass.remote-key.';

  /** `join(source)` makes a radio the page's source, `leave()` gives the page back what it had, and
   *  `wants()` says what is tuned now: the list can be asked for the radios that receive it. */
  window.WaveglassRemotes = ({ $, config, say, word, heard, danger, select, join, leave, wants, changed, closed = () => false }) => {
    let known = [];
    const rows = window.WaveglassRadioRows({ attr: 'remote', onChoose: (id) => choose(id, undefined, true) });
    const repaint = () => rows(known.map((r) => ({ id: r.id, name: word(r.name), about: about(r), tone: 'on', current: r.id === chosen() })));
    let source = null;
    let wanted = ''; // the radio being called now
    let turn = 0; // which choice a key belongs to: one judged for an older choice is not kept
    let asked = 0;
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    let told = 0; // how often something was said: a figure read meanwhile is late
    let until = 0;
    const tell = (text, error = false, keep = error) => {
      told += 1;
      until = keep ? performance.now() + READ_MS : 0;
      set($('remote-state'), text);
      danger($('remote-state'), error);
    };
    // A one-time candidate stays in this call until the radio proves it knows the key.
    // Never put it in the settings board, a form value or session storage.
    let target = '';
    let activeKey = '';
    function stored(id) {
      try { return localStorage.getItem(KEY + id) || ''; } catch (_) { return ''; }
    }
    function commit(id, ticket, candidate, verified, forget = false) {
      const previous = stored(id);
      const next = window.WaveglassRemoteKeys.after(previous,
        { latest: turn, ticket, candidate, verified, forget });
      try {
        if (previous !== next) {
          if (next) localStorage.setItem(KEY + id, next);
          else localStorage.removeItem(KEY + id);
        }
        return true;
      } catch (_) { return false; }
    }
    const chosen = () => (source ? source.remote : '');
    const forKey = () => target || chosen() || (known.length === 1 ? known[0].id : '');
    function paintKey() {
      const id = forKey();
      const saved = id && stored(id);
      const temporary = id && id === chosen() && activeKey && activeKey !== saved;
      $('remote-key-form').classList.toggle('hidden', !known.length && !id);
      $('btn-remote-forget').classList.toggle('hidden', !saved && !temporary);
      set($('remote-key-status'), !id ? '' : temporary ? say('Key for {1} works in this tab only', id)
        : saved ? say('Key saved for {1}', id) : say('No key saved for {1}', id));
    }
    function about(r) {
      const [low, high] = r.covers || []; // a private radio tells it to who is let in
      return [r.simulated && say('simulated'), r.device && r.device !== r.name && word(r.device), r.covers && `${low}–${high} MHz`,
        r.listen === 'all' ? say('everyone listens') : say('only with its key')].filter(Boolean).join(' · ');
    }
    function paint(found) {
      const left = known.find((r) => r.id === chosen() && !found.some((x) => x.id === r.id));
      known = left ? [...found, left] : found; // the one in use stays: it waits for no other caller
      repaint();
      $('remote-none').classList.toggle('hidden', known.length > 0);
      paintKey();
    }
    async function refresh() {
      asked = performance.now();
      try {
        const w = wants();
        paint(await radios(config, $('remote-fit').checked && w ? w : {}));
        if (!source && !wanted && $('remote-state').dataset.away) { delete $('remote-state').dataset.away; tell(''); }
      } catch (e) {
        if (source || wanted) return;
        $('remote-state').dataset.away = '1';
        tell(say('the list of radios cannot be read now'), true);
      }
    }
    async function letGo(why, error) {
      const s = source;
      source = null;
      wanted = target = activeKey = '';
      $('in-remote-key').value = '';
      turn += 1;
      if (s) s.close();
      await leave();
      tell(why, error);
      paintSource();
      refresh();
    }
    // while a radio is called, the one shown meanwhile can be chosen for good
    const paintLeave = () => {
      $('btn-remote-leave').classList.toggle('hidden', !source && !wanted);
      $('remote-share').classList.toggle('hidden', !source?.mayTune || !activeKey || forKey() !== chosen());
      paintKey();
      changed();
    };
    async function paintSource() {
      paintLeave();
      repaint();
      if (!source) return;
      const s = source;
      const before = told;
      let w = await s.way();
      // the browser names the pair a moment after the connection stands
      while (!w && s === source && told === before) { await pause(100); w = await s.way(); }
      if (s !== source || told !== before || !w) return;
      tell([w.type === 'relay' ? say('connected through a relay') : say('connected directly'), `${w.rtt.toFixed(0)} ms`, s.mayTune ? say('you may tune it') : say('listening only: tuning needs its key')].join(' · '));
    }
    /** Connects to the radio `id`; false, with the reason shown, when it cannot. A page with no radio yet
     *  calls it again until it answers, something else is chosen or Disconnect is pressed. `key` came in a link. */
    async function choose(id, supplied, manual = false) {
      if (supplied === undefined && wanted === id) return false;
      // Preserve moving between two radios with one owner's key after an explicit row click.
      // An incoming URL never borrows a different radio's key.
      const saved = stored(id);
      const fallback = manual && source?.mayTune ? activeKey : '';
      const key = supplied === undefined ? saved || fallback : supplied;
      $('in-remote-key').value = '';
      const choice = select();
      turn += 1;
      const mine = turn;
      target = wanted = id;
      choice.addEventListener('abort', () => {
        turn += 1; // a key judged after this is not kept
        if (!wanted) return;
        wanted = target = '';
        tell('');
        paintLeave();
      }, { once: true });
      tell(say('connecting…'));
      paintLeave();
      for (let n = 0; !choice.aborted; n++) {
        const over = await attempt(id, { choice, mine, key, explicit: !!(supplied || saved) });
        if (over !== null) { if (!choice.aborted) { wanted = ''; paintLeave(); } return over; }
        await nap(pauseAfter(n, chance()));
      }
      return false;
    }
    /** One call: true when the radio is the page's source, false when it will not be, null to call again. */
    async function attempt(id, { choice, mine, key, explicit }) {
      let next;
      try {
        next = await createRemote(config, id, { key,
          onState: (how) => {
            if (!how) paintSource();
            else tell(how === 'away' ? say('the radio does not answer now: it is called until it does') : say('reconnecting'));
          },
          onEnd: (e) => letGo(heard(e.message), true) });
        commit(id, mine, key, next.verified);
        if (choice.aborted) { next.close(); return false; }
        source = next;
        activeKey = next.verified ? key : '';
        await join(next);
        if (choice.aborted) return false;
        if (explicit && !next.verified) tell(say('the radio does not know this key: listening only'), true); else await paintSource();
        refresh();
        return true;
      } catch (e) {
        if (choice.aborted) return false;
        // the radio on the page stays instead of another one; its own key is tried until the radio judges it
        const last = final(e) || (source && (source === next || source.remote !== id));
        tell(last ? say('could not connect: {1}', heard(e.message)) : say('could not connect yet: {1}. It is called again until it answers.', heard(e.message)), true);
        return last ? false : null;
      }
    }
    $('btn-remote-leave').addEventListener('click', () => letGo(say('disconnected')));
    $('remote-fit').addEventListener('change', refresh);
    $('remote-key-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const id = forKey();
      if (!id) { tell(say('choose the radio first: the key is kept for it'), true); return; }
      const field = $('in-remote-key');
      let key = field.value.trim();
      field.value = '';
      if (/^https?:\/\//i.test(key)) {
        const url = URL.parse(key);
        const fragment = new URLSearchParams(url?.hash.slice(1));
        key = url?.searchParams.get('remote') === id &&
          (fragment.get('key') || url.searchParams.get('key'));
        if (!key) { tell(say('Paste a private link for this radio.'), true); return; }
      }
      if (key) choose(id, key);
    });
    $('btn-remote-forget').addEventListener('click', async () => {
      const id = forKey();
      select(); // a call with the key that is forgotten ends
      turn += 1;
      if (!commit(id, turn, '', false, true)) {
        tell(say('The browser could not forget this key. Check site storage.'), true);
        return;
      }
      $('in-remote-key').value = '';
      if (id === chosen()) await letGo(say('disconnected'));
      target = id;
      paintKey();
      if (known.some((r) => r.id === id && r.listen === 'all')) choose(id, '');
    });
    // the key stands after the #: a browser sends that part to no server, so it is in nobody's log
    $('btn-remote-share').addEventListener('click', async () => {
      const id = chosen();
      const link = `${location.origin}${location.pathname}?${new URLSearchParams({ remote: id })}#${new URLSearchParams({ key: activeKey })}`;
      try {
        await navigator.clipboard.writeText(link);
        tell(say('link copied: whoever has it can tune this radio'), false, true);
      } catch (_) { tell(say('the browser did not let the link be copied'), true); }
    });
    // a key is proved with the browser's own cryptography, which a plain http page does not get
    if (!window.isSecureContext) { $('in-remote-key').disabled = true; set($('remote-key-help'), say('A key works on a secure page (https) only.')); }
    // no public rendezvous (server/remote.json): nobody is asked, and the pane says what is missing
    if (!config.rendezvous) {
      set($('remote-none'), say('This page has no public meeting place yet, so no radio can wait for it here. With a rendezvous of your own it works today: the README says how.'));
      $('remote-fit').disabled = true;
      return { waiting: async () => [], choose: async () => { tell(say('this page has no rendezvous to call that radio at'), true); return false; }, chosen, wanted: () => '', letGo, focusCurrent() {}, dropped() {} };
    }
    // the rendezvous is asked while its list is looked at, and not before
    setInterval(() => {
      if (document.hidden || !$('remote').offsetParent) return;
      // a private radio's page asks nobody of its own accord; a click asks
      if (closed() && !source && !wanted) { if (!known.length) set($('remote-none'), say('The radio of this page is private, so the page does not ask the meeting place for others by itself.')); return; }
      if (performance.now() - asked > EVERY_MS || !asked) refresh();
      if (source && !wanted && performance.now() > until) paintSource();
    }, 1000);
    return { choose, chosen, letGo, whose: (id, key) => whose(config, id, key).catch((e) => { throw new Error(heard(e.message)); }),
      /** The real radios this reader can hear, asked for once and by nobody's click: no answer is no news. */
      async waiting() {
        try {
          const all = await radios(config);
          if (!known.length) paint(all);
          return all.filter((r) => !r.simulated && (r.listen === 'all' || stored(r.id)));
        } catch (_) { return []; }
      },
      focusCurrent() { target = chosen(); paintKey(); },
      /** The radio the page has or is calling: a link keeps it, so a reload calls it again. */
      wanted: () => wanted || chosen(),
      /** The page shows another radio now: this one was let go of. */
      dropped() {
        if (!source && !wanted) return;
        source = null;
        wanted = target = activeKey = '';
        $('in-remote-key').value = '';
        turn += 1;
        tell('');
        paintSource();
      } };
  };
})();

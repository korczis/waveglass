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

  /** What identifies one end of a connection: the hashes of its certificate. */
  const fingerprints = (sdp) => sdp.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('a=fingerprint:')).sort().join('\n');
  /** The proof that `side` (page or radio) knows the key, good for this connection alone; the key stays here. */
  async function proof(key, side, sdp) {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = await crypto.subtle.sign('HMAC', k, enc.encode(`waveglass ${side}\n${fingerprints(sdp)}`));
    return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  /** `promise`, or an error saying `why` after `ms`. */
  function within(promise, ms, why) {
    let timer;
    return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(timer));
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
  /** The radios waiting now, those that can do what `wants` asks (covers in MHz, mode). */
  const radios = async (config, wants = {}) => (await desk(config, `/radios?${new URLSearchParams(wants)}`)).radios;

  /** One connection: `ask(what, more)`, `open(kind, onItem)`, `over` (resolves when it ends). */
  async function link(config, id, key) {
    const pc = new RTCPeerConnection({ iceServers: config.stun.length ? [{ urls: config.stun }] : [] });
    const api = pc.createDataChannel('api');
    const waiting = new Map();
    let n = 0;
    let end;
    const over = new Promise((resolve) => { end = resolve; });
    const close = () => { window.removeEventListener('pagehide', close); pc.close(); for (const w of waiting.values()) w.no(new Error('the connection ended')); waiting.clear(); end(); };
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
    const ask = (what, more) => within(new Promise((yes, no) => {
      if (api.readyState !== 'open') { no(new Error('the connection ended')); return; }
      n += 1;
      waiting.set(n, { yes, no });
      api.send(JSON.stringify({ n, do: what, ...more }));
    }), ASK_MS, 'the radio did not answer');
    /** A stream of the radio, item by item; what is late is dropped, not queued. */
    const open = (kind, onItem, onClose) => {
      const ch = pc.createDataChannel(kind, { ordered: true, maxPacketLifeTime: 1000 });
      ch.binaryType = 'arraybuffer';
      ch.onmessage = (ev) => onItem(ev.data);
      ch.onclose = onClose;
      return () => { ch.onmessage = null; ch.onclose = null; ch.close(); };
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
      const gathered = new Promise((r) => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
      await Promise.race([pause(GATHER_MS), gathered]);
      if (!/ typ srflx/.test(pc.localDescription.sdp)) await Promise.race([pause(NAMELESS_MS - GATHER_MS), gathered]);
      const { sdp } = pc.localDescription;
      const said = await desk(config, `/radios/${id}/call`, { sdp, ...(key && { proof: await proof(key, 'page', sdp) }) });
      // the radio proves the key too: whoever stands between the two could not
      if (said.proof && said.proof !== await proof(key, 'radio', said.sdp)) throw new Error(NOT_IT);
      await pc.setRemoteDescription({ type: 'answer', sdp: said.sdp });
      await within(Promise.race([new Promise((r) => { api.onopen = r; }), over.then(() => { throw new Error('no direct way to that radio: both networks keep it closed'); })]),
        OPEN_MS, 'no direct way to that radio: both networks keep it closed');
      return { ask, open, way, close, over };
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

  /** The radio `id` as a source. `onState(text)` says how the connection fares; `onEnd(error)` that it
   *  refuses this page now. A connection that is lost is asked for again until it is back. */
  async function createRemote(config, id, { key, onState, onEnd }) {
    let closed = false;
    let [now, { radio, tune: mayTune }] = await greeted(config, id, key);
    const subs = new Set(); // each takes the stream anew from every connection
    let up = true; // the connection stands: a stream can be opened on it
    /** Opens the stream; one the radio ends while the connection stands (its program started again) is
     *  asked for anew. */
    function attach(s) {
      s.stop = () => {};
      if (!up) return;
      const on = now;
      s.stop = on.open(s.kind, (item) => { s.tries = 0; s.onItem(item); }, async () => {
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
      if (closed) return;
      for (const s of subs) if (s.onState) s.onState('reconnecting');
      for (let n = 0; ; n++) {
        onState(n < LONG ? 'reconnecting' : 'away');
        await nap(pauseAfter(n, chance()));
        if (closed) return;
        try {
          const [next, hello] = await greeted(config, id, key);
          if (closed) { next.close(); return; }
          now = next;
          up = true;
          ({ radio, tune: mayTune } = hello);
          for (const s of subs) attach(s);
          onState('');
          keep();
          return;
        } catch (e) {
          if (!final(e)) continue;
          closed = true;
          onEnd(e);
          return;
        }
      }
    }
    keep();
    const listen = (s) => { s.tries = 0; subs.add(s); attach(s); return () => { subs.delete(s); s.stop(); }; };
    return {
      simulated: false,
      remote: id,
      get radio() { return radio; },
      get mayTune() { return mayTune; },
      way: () => now.way(),
      // the key is asked for beside the radio in the list, not as a server's token
      status: async () => ({ ...await now.ask('status'), tune_needs_token: false }),
      tune: (update) => now.ask('tune', { update }),
      connect: (onFrame, onLost) => listen({ kind: 'frames', onItem: (text) => onFrame(JSON.parse(text)), onState: onLost }),
      audioSource: () => (push, signal) => new Promise((done) => {
        const stop = listen({ kind: 'audio', onItem: (buf) => push(window.WaveglassAudio.int16ToFloat(new Uint8Array(buf), null, 2).samples) });
        signal.addEventListener('abort', () => { stop(); done(); });
      }),
      close() { closed = true; now.close(); },
    };
  }

  // ---- the list of them, in the radio pane -------------------------------------------------------
  const EVERY_MS = 15000;
  const READ_MS = 8000; // why something failed, or what was done, stays this long before the connection's figures return
  const KEY = 'waveglass.remote-key.';

  /** `join(source)` makes a radio the page's source, `leave()` gives the page back what it had, and
   *  `wants()` says what is tuned now: the list can be asked for the radios that receive it. */
  window.WaveglassRemotes = ({ $, config, say, word, heard, danger, select, join, leave, wants, changed }) => {
    let known = [];
    const rows = window.WaveglassRadioRows({ list: $('remote-list'), attr: 'remote', onChoose: (id) => choose(id) });
    const repaint = () => rows(known.map((r) => ({ id: r.id, name: word(r.name), about: about(r), tone: 'on', current: r.id === chosen() })));
    let source = null;
    let wanted = ''; // the radio being called now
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
    // a key that came in a link is this tab's until the radio takes it; then the browser keeps it (kept)
    const keyOf = (id) => sessionStorage.getItem(KEY + id) || localStorage.getItem(KEY + id) || '';
    // radios of one owner may share a key: one that another radio took is tried where there is none
    const lent = () => Object.keys(localStorage).filter((k) => k.startsWith(KEY)).map((k) => localStorage.getItem(k))[0] || '';
    const chosen = () => (source ? source.remote : '');
    function about(r) {
      const [low, high] = r.covers;
      return [r.simulated && say('simulated'), r.device !== r.name && word(r.device), `${low}–${high} MHz`,
        r.listen === 'all' ? say('everyone listens') : say('only with its key')].filter(Boolean).join(' · ');
    }
    function paint(found) {
      const left = known.find((r) => r.id === chosen() && !found.some((x) => x.id === r.id));
      known = left ? [...found, left] : found; // the one in use stays: it waits for no other caller
      repaint();
      $('remote-none').classList.toggle('hidden', known.length > 0);
      $('remote-key-form').classList.toggle('hidden', known.length === 0);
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
      wanted = '';
      if (s) s.close();
      await leave();
      tell(why, error);
      paintSource();
      refresh();
    }
    // while a radio is called, the one shown meanwhile can be chosen for good
    const paintLeave = () => {
      $('btn-remote-leave').classList.toggle('hidden', !source && !wanted);
      $('remote-share').classList.toggle('hidden', !source || !source.mayTune);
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
    async function choose(id, key) {
      if (key) sessionStorage.setItem(KEY + id, key);
      else if (wanted === id) return false;
      const choice = select();
      wanted = id;
      choice.addEventListener('abort', () => {
        if (!wanted) return;
        wanted = '';
        tell('');
        paintLeave();
      }, { once: true });
      tell(say('connecting…'));
      paintLeave();
      for (let n = 0; !choice.aborted; n++) {
        const over = await attempt(id, choice);
        if (over !== null) { if (!choice.aborted) { wanted = ''; paintLeave(); } return over; }
        await nap(pauseAfter(n, chance()));
      }
      return false;
    }
    /** The key of a link, once the radio has judged it: a good one is kept for the next visit, a wrong one is
     *  dropped, and the one this browser had stays. */
    function kept(id, key, taken) {
      if (key && taken) localStorage.setItem(KEY + id, key);
      sessionStorage.removeItem(KEY + id);
    }
    /** One call: true when the radio is the page's source, false when it will not be, null to call again. */
    async function attempt(id, choice) {
      try {
        const key = keyOf(id) || lent();
        const next = await createRemote(config, id, { key,
          onState: (how) => {
            if (!how) paintSource();
            else tell(how === 'away' ? say('the radio does not answer now: it is called until it does') : say('reconnecting'));
          },
          onEnd: (e) => letGo(heard(e.message), true) });
        if (choice.aborted) { next.close(); return false; }
        source = next;
        const [asked, unknown] = [keyOf(id), keyOf(id) && !next.mayTune];
        kept(id, key, next.mayTune); // before the page says that it may tune: who leaves then has the key
        await join(next);
        if (choice.aborted) return false;
        $('in-remote-key').value = next.mayTune ? key : asked;
        if (unknown) tell(say('the radio does not know this key: listening only'), true); else await paintSource();
        refresh();
        return true;
      } catch (e) {
        if (choice.aborted) return false;
        const last = source || final(e);
        tell(last ? say('could not connect: {1}', heard(e.message)) : say('could not connect yet: {1}. It is called again until it answers.', heard(e.message)), true);
        return last ? false : null;
      }
    }
    $('btn-remote-leave').addEventListener('click', () => letGo(say('disconnected')));
    $('remote-fit').addEventListener('change', refresh);
    $('remote-key-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const id = chosen() || (known.length === 1 ? known[0].id : '');
      if (!id) { tell(say('choose the radio first: the key is kept for it'), true); return; }
      const v = $('in-remote-key').value.trim();
      sessionStorage.removeItem(KEY + id);
      if (v) localStorage.setItem(KEY + id, v); else localStorage.removeItem(KEY + id);
      choose(id);
    });
    // the key stands after the #: a browser sends that part to no server, so it is in nobody's log
    $('btn-remote-share').addEventListener('click', async () => {
      const id = chosen();
      const link = `${location.origin}${location.pathname}?${new URLSearchParams({ remote: id })}#${new URLSearchParams({ key: keyOf(id) })}`;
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
      return { choose: async () => { tell(say('this page has no rendezvous to call that radio at'), true); return false; }, chosen, wanted: () => '', letGo, dropped() {} };
    }
    // the rendezvous is asked while its list is looked at, and not before
    setInterval(() => {
      if (document.hidden || !$('remote').offsetParent) return;
      if (performance.now() - asked > EVERY_MS || !asked) refresh();
      if (source && !wanted && performance.now() > until) paintSource();
    }, 1000);
    return { choose, chosen, letGo,
      /** The radio the page has or is calling: a link keeps it, so a reload calls it again. */
      wanted: () => wanted || chosen(),
      /** The page shows another radio now: this one was let go of. */
      dropped() {
        if (!source && !wanted) return;
        source = null;
        wanted = '';
        tell('');
        paintSource();
      } };
  };
})();

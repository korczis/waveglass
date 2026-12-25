// A radio behind NAT as the page's source: found at the rendezvous (server/rendezvous.py), reached
// directly over WebRTC, spoken to over data channels by the names server/remote.py answers. The same
// client the page has for the server, the demo and USB: status, tune, connect and audioSource.
(function () {
  const RETRY_MS = [1000, 2000, 4000, 8000, 15000]; // then it is said to be gone
  const GATHER_MS = 3000; // a STUN server that does not answer is not waited for longer
  const OPEN_MS = 20000;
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
    const res = await fetch(config.rendezvous + path, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const said = await res.json();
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
    const close = () => { pc.close(); for (const w of waiting.values()) w.no(new Error('the connection ended')); waiting.clear(); end(); };
    api.onclose = close;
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
    /** The way between the two ends: its round trip, and whether it left this network. */
    async function way() {
      const stats = [...(await pc.getStats()).values()];
      const pair = stats.find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
      const far = pair && stats.find((s) => s.id === pair.remoteCandidateId);
      return pair && { rtt: pair.currentRoundTripTime * 1000, received: pair.bytesReceived, type: far ? far.candidateType : '' };
    }
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await Promise.race([pause(GATHER_MS), new Promise((r) => {
        pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); };
      })]);
      const { sdp } = pc.localDescription;
      const said = await desk(config, `/radios/${id}/call`, { sdp, ...(key && { proof: await proof(key, 'page', sdp) }) });
      // the radio proves the key too: whoever stands between the two could not
      if (said.proof && said.proof !== await proof(key, 'radio', said.sdp)) throw new Error('that is not the radio this key belongs to');
      await pc.setRemoteDescription({ type: 'answer', sdp: said.sdp });
      await within(Promise.race([new Promise((r) => { api.onopen = r; }), over.then(() => { throw new Error('no direct way to that radio: both networks keep it closed'); })]),
        OPEN_MS, 'no direct way to that radio: both networks keep it closed');
      return { ask, open, way, close, over };
    } catch (e) {
      close();
      throw e;
    }
  }

  /** The radio `id` as a source. `onState(text)` says how the connection fares; `onEnd(error)` that it is gone. */
  async function createRemote(config, id, { key, onState, onEnd }) {
    let closed = false;
    let now = await link(config, id, key);
    let { radio, tune: mayTune } = await now.ask('hello');
    const subs = new Set(); // each takes the stream anew from every connection
    const attach = (s) => { s.stop = now.open(s.kind, s.onItem, () => {}); };
    async function keep() {
      await now.over;
      if (closed) return;
      for (const s of subs) if (s.onState) s.onState('reconnecting');
      for (const ms of RETRY_MS) {
        onState('reconnecting');
        await pause(ms);
        if (closed) return;
        try {
          const next = await link(config, id, key);
          if (closed) { next.close(); return; }
          now = next;
          ({ radio, tune: mayTune } = await now.ask('hello'));
          for (const s of subs) attach(s);
          onState('');
          keep();
          return;
        } catch (_) { /* asked again, until the last pause */ }
      }
      closed = true;
      onEnd(new Error('the radio is gone'));
    }
    keep();
    const listen = (s) => { subs.add(s); attach(s); return () => { subs.delete(s); s.stop(); }; };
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
  const ROW = `<button type="button" class="flex w-full min-h-12 items-center gap-3 px-2 py-1 text-left rounded-base hover:bg-neutral-tertiary-medium aria-pressed:bg-neutral-tertiary-medium focus:ring-4 focus:outline-none focus:ring-neutral-tertiary disabled:opacity-60">
      <span data-dot aria-hidden="true" class="inline-block w-2 h-2 shrink-0 rounded-full bg-success"></span>
      <span class="flex-1 min-w-0"><span data-name class="block truncate text-sm font-semibold text-heading"></span><span data-about class="block truncate text-xs text-body"></span></span></button>`;
  const EVERY_MS = 15000;
  const KEY = 'waveglass.remote-key.';

  /** `join(source)` makes a radio the page's source, `leave()` gives the page back what it had, and
   *  `wants()` says what is tuned now: the list can be asked for the radios that receive it. */
  window.WaveglassRemotes = ({ $, config, say, word, heard, danger, join, leave, wants }) => {
    const list = $('remote-list');
    const rows = new Map();
    let source = null;
    let busy = false;
    let asked = 0;
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    const tell = (text, error = false) => { set($('remote-state'), text); danger($('remote-state'), error); };
    const keyOf = (id) => localStorage.getItem(KEY + id) || '';
    const chosen = () => (source ? source.remote : '');
    function about(r) {
      const [low, high] = r.covers;
      return [r.simulated && say('simulated'), r.device !== r.name && word(r.device), `${low}–${high} MHz`,
        r.listen === 'all' ? say('everyone listens') : say('only with its key')].filter(Boolean).join(' · ');
    }
    function paint(found) {
      const gone = [...rows.keys()].filter((id) => id !== chosen() && !found.some((r) => r.id === id));
      for (const id of gone) { rows.get(id).li.remove(); rows.delete(id); }
      for (const r of found) {
        if (!rows.has(r.id)) {
          const li = document.createElement('li');
          li.innerHTML = ROW;
          li.firstChild.dataset.remote = r.id;
          list.append(li);
          rows.set(r.id, { li, button: li.firstChild });
        }
        const { li, button } = rows.get(r.id);
        set(li.querySelector('[data-name]'), word(r.name));
        set(li.querySelector('[data-about]'), about(r));
        button.setAttribute('aria-pressed', String(r.id === chosen()));
      }
      $('remote-none').classList.toggle('hidden', rows.size > 0);
      $('remote-key-form').classList.toggle('hidden', rows.size === 0);
    }
    async function refresh() {
      asked = performance.now();
      try {
        const w = wants();
        paint(await radios(config, $('remote-fit').checked && w ? w : {}));
        if (!source && !busy && $('remote-state').dataset.away) { delete $('remote-state').dataset.away; tell(''); }
      } catch (e) {
        if (source || busy) return;
        $('remote-state').dataset.away = '1';
        tell(say('the list of radios cannot be read now'), true);
      }
    }
    async function letGo(why, error) {
      const s = source;
      source = null;
      if (s) s.close();
      await leave();
      tell(why, error);
      paintSource();
      refresh();
    }
    async function paintSource() {
      $('btn-remote-leave').classList.toggle('hidden', !source);
      for (const [id, r] of rows) r.button.setAttribute('aria-pressed', String(id === chosen()));
      if (!source) return;
      const s = source;
      const w = await s.way();
      if (s !== source || !w) return;
      tell([say('connected directly'), `${w.rtt.toFixed(0)} ms`, s.mayTune ? say('you may tune it') : say('listening only: tuning needs its key')].join(' · '));
    }
    /** Connects to the radio `id`; false, with the reason shown, when it cannot. */
    async function choose(id) {
      if (busy) return false;
      busy = true;
      tell(say('connecting…'));
      try {
        const before = source;
        const next = await createRemote(config, id, { key: keyOf(id),
          onState: (text) => { if (text) tell(say('reconnecting')); else paintSource(); },
          onEnd: (e) => letGo(heard(e.message), true) });
        source = next;
        if (before) before.close();
        await join(next);
        $('in-remote-key').value = keyOf(id);
        if (keyOf(id) && !next.mayTune) tell(say('the radio does not know this key: listening only'), true); else await paintSource();
        refresh();
        return true;
      } catch (e) {
        tell(say('could not connect: {1}', heard(e.message)), true);
        return false;
      } finally { busy = false; }
    }
    list.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (b && b.dataset.remote !== chosen()) choose(b.dataset.remote);
    });
    $('btn-remote-leave').addEventListener('click', () => letGo(say('disconnected')));
    $('remote-fit').addEventListener('change', refresh);
    $('remote-key-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const id = chosen() || (rows.size === 1 ? [...rows.keys()][0] : '');
      if (!id) { tell(say('choose the radio first: the key is kept for it'), true); return; }
      const v = $('in-remote-key').value.trim();
      if (v) localStorage.setItem(KEY + id, v); else localStorage.removeItem(KEY + id);
      choose(id);
    });
    // a key is proved with the browser's own cryptography, which a plain http page does not get
    if (!window.isSecureContext) { $('in-remote-key').disabled = true; set($('remote-key-help'), say('A key works on a secure page (https) only.')); }
    // no public rendezvous (server/remote.json): nobody is asked, and the pane says what is missing
    if (!config.rendezvous) {
      set($('remote-none'), say('This page has no public meeting place yet, so no radio can wait for it here. With a rendezvous of your own it works today: the README says how.'));
      $('remote-fit').disabled = true;
      return { choose: async () => { tell(say('this page has no rendezvous to call that radio at'), true); return false; }, chosen, letGo };
    }
    // the rendezvous is asked while its list is looked at, and not before
    setInterval(() => {
      if (document.hidden || !$('remote').offsetParent) return;
      if (performance.now() - asked > EVERY_MS || !asked) refresh();
      if (source && !busy) paintSource();
    }, 1000);
    return { choose, chosen, letGo };
  };
})();

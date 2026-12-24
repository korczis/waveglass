// The radios behind this server (GET /api/bridges), one row each, shown when there is a choice: more
// than one, or the one in the address no longer heard. The choice lives in the address (bridge=), so
// a link opens the same radio, and path() puts it on every request. Rows are kept by id and changed
// in place, as the signals' are, so a refresh neither moves a row nor takes the focus from it.
(function () {
  const ROW = `<button type="button" class="flex w-full min-h-12 items-center gap-3 px-2 py-1 text-left rounded-base hover:bg-neutral-tertiary-medium aria-pressed:bg-brand-softer aria-pressed:ring-1 aria-pressed:ring-brand">
      <span data-dot aria-hidden="true" class="inline-block w-2 h-2 shrink-0 rounded-full"></span>
      <span class="flex-1 min-w-0"><span data-name class="block truncate text-sm font-semibold text-heading"></span><span data-about class="block truncate text-xs text-body"></span></span></button>`;
  const EVERY_MS = 5000;

  window.WaveglassBridges = ({ box, list, say, word, onChange }) => {
    const rows = new Map();
    // The default radio's id when the address names none and it stands behind a bridge, not in the
    // server's own process: requests name it too, so a token never follows a changing default.
    let far = '';
    let current = null; // the radio the page shows; '' when it does not answer
    const asked = () => new URLSearchParams(location.search).get('bridge') || '';
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    const target = () => asked() || far;
    const query = (p, id) => (id ? `${p}?bridge=${encodeURIComponent(id)}` : p);
    /** The request's path, to the radio the page shows. */
    const path = (p) => query(p, target());
    /** What this browser keeps for one radio: a token goes to the radio it was given for. */
    const key = (k) => (target() ? `${k}.${target()}` : k);
    async function known() {
      const res = await fetch(query('api/bridges', asked()), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.statusText); // a server older than its bridges
      return res.json();
    }
    function row(id) {
      const li = document.createElement('li');
      li.innerHTML = ROW;
      li.firstChild.dataset.bridge = id;
      list.append(li);
      const part = (k) => li.querySelector(`[data-${k}]`);
      return { li, button: li.firstChild, dot: part('dot'), name: part('name'), about: part('about') };
    }
    function paint(bridges) {
      const chosen = bridges.find((b) => b.chosen);
      far = chosen && chosen.source !== 'self' ? chosen.id : '';
      // the chosen one stays in its place while it is gone, so it is seen to be
      const gone = !chosen && rows.has(asked()) ? asked() : null;
      for (const [id, r] of rows) if (id !== gone && !bridges.some((b) => b.id === id)) { r.li.remove(); rows.delete(id); }
      for (const b of bridges) {
        if (!rows.has(b.id)) rows.set(b.id, row(b.id));
        const r = rows.get(b.id);
        set(r.name, word(b.name));
        set(r.about, [!b.online && say('does not answer'), b.simulated && say('simulated'), b.device !== b.name && word(b.device)].filter(Boolean).join(' · '));
        r.dot.className = `inline-block w-2 h-2 shrink-0 rounded-full ${b.online ? 'bg-success' : 'bg-danger'}`;
        r.button.setAttribute('aria-pressed', String(b.chosen));
      }
      if (gone) {
        set(rows.get(gone).about, say('no longer heard'));
        rows.get(gone).dot.className = 'inline-block w-2 h-2 shrink-0 rounded-full bg-danger';
      }
      box.classList.toggle('hidden', bridges.length < 2 && !(bridges.length && !chosen));
      return chosen && chosen.online ? chosen.id : '';
    }
    // `onChange` says whether the radio answered; one that did not is asked again when it is back
    async function change() { if (!(await onChange())) current = ''; }
    async function refresh() {
      let now;
      try { now = paint((await known()).bridges); } catch (_) { return; } // the page says itself that the server is away
      const was = current;
      current = now;
      // it answers again, or the server's default is another radio now
      if (now && was !== null && now !== was) await change();
    }
    /** From now on; `answered` says whether the radio of the address did when the page asked it. */
    async function start(answered) {
      await refresh();
      if (!answered) current = '';
      setInterval(refresh, EVERY_MS);
    }
    list.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b || b.getAttribute('aria-pressed') === 'true') return;
      const q = new URLSearchParams(location.search);
      q.set('bridge', b.dataset.bridge);
      history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
      for (const r of rows.values()) r.button.setAttribute('aria-pressed', String(r.button === b));
      current = b.dataset.bridge;
      change().then(refresh);
    });
    return { path, key, known, start, far: () => !!far };
  };
})();

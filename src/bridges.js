// The radios behind this server (GET /api/bridges), one row each, shown when there is a choice: more
// than one, or the one in the address no longer heard. The choice lives in the address (bridge=), so
// a link opens the same radio, and path() puts it on every request. Its rows are those of every
// radio (src/radios.js); `shown()` says whether the page shows this server's radio at all.
(function () {
  const EVERY_MS = 5000;

  window.WaveglassBridges = ({ help, say, word, shown, showing, onChange, onJob = () => {} }) => {
    const names = new Map(); // as each was last heard
    let last = null;
    const rows = window.WaveglassRadioRows({ attr: 'bridge', id: 'bridges-list', title: say('Radios on this network'), onChoose: pick });
    let several = false;
    // The default radio's id when the address names none and it stands behind a bridge, not in the
    // server's own process: requests name it too, so a token never follows a changing default.
    let far = '';
    let current = null; // the radio the page shows; '' when it does not answer
    const asked = () => new URLSearchParams(location.search).get('bridge') || '';
    const target = () => asked() || far;
    const query = (p, id) => (id ? `${p}${p.includes('?') ? '&' : '?'}bridge=${encodeURIComponent(id)}` : p);
    /** The request's path, to the radio the page shows. */
    const path = (p) => query(p, target());
    /** What this browser keeps for one radio: a token goes to the radio it was given for. */
    const key = (k) => (target() ? `${k}.${target()}` : k);
    async function known() {
      const res = await fetch(query('api/bridges', asked()), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.statusText); // a server older than its bridges
      return res.json();
    }
    function paint(bridges) {
      const chosen = bridges.find((b) => b.chosen);
      far = chosen && chosen.source !== 'self' ? chosen.id : '';
      // the chosen one stays in its place while it is gone, so it is seen to be
      const gone = !chosen && names.has(asked()) ? asked() : null;
      last = bridges;
      const all = bridges.map((b) => ({ id: b.id, name: word(b.name), tone: b.online ? 'on' : 'off',
        about: [!b.online && say('does not answer'), b.simulated && say('simulated'), b.device !== b.name && word(b.device)].filter(Boolean).join(' · ') }));
      if (gone) all.push({ id: gone, name: names.get(gone), about: say('no longer heard'), tone: 'off' });
      for (const b of all) names.set(b.id, b.name);
      several = bridges.length > 1 || (bridges.length > 0 && !chosen);
      rows(several ? all : []);
      help.classList.toggle('hidden', !several);
      if (shown()) showing();
      onJob(chosen && chosen.online ? chosen.job : null);
      return chosen && chosen.online ? chosen.id : '';
    }
    // `onChange` says whether the radio answered; one that did not is asked again when it is back
    async function change() { if (!(await onChange())) current = ''; }
    async function refresh() {
      const about = asked();
      let heard;
      try { heard = (await known()).bridges; } catch (_) { return; } // the page says itself that the server is away
      if (about !== asked()) return; // another radio was chosen meanwhile: this answer marks the old one
      const now = paint(heard);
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
    async function pick(id) {
      const q = new URLSearchParams(location.search);
      q.set('bridge', id);
      history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
      current = id;
      if (last) paint(last.map((b) => ({ ...b, chosen: b.id === id }))); // marked at the click, not at the next answer
      if (!(await onChange(true))) current = '';
      await refresh();
    }
    return { path, key, known, start, choose: pick, far: () => !!far,
      several: () => several, repaint: () => last && paint(last),
      /** The radio's id in the list: the one asked for, or the server's default. */
      chosen: () => asked() || (last && (last.find((b) => b.chosen) || {}).id) || '' };
  };
})();

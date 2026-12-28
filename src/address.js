// Radios by their address: a waveglass radio on this computer's network or VPN, opened from any page,
// the public one included. Nothing stands between the two: the browser asks its owner once whether
// this page may reach the local network, and the radio says which sites it lets in (--origins). The
// addresses are kept on the board, in this browser alone, and are never put in the page's address.
(function () {
  const PORT = '8073';
  const sentence = (t) => t[0].toUpperCase() + t.slice(1);
  const HERE = `http://127.0.0.1:${PORT}`;
  /** "192.0.2.20", "attic.local:9000", "https://radio.example/" as the radio's base; '' for no address.
   *  A URL leaves http's own port 80 unsaid, and read again that would mean 8073, so here it is said. */
  function base(text) {
    const t = String(text).trim();
    if (!t) return '';
    let u;
    try { u = new URL(/^https?:\/\//i.test(t) ? t : `http://${t}`); } catch (_) { return ''; }
    if (!/^[\w.-]+$|^\[[0-9a-f:]+\]$/i.test(u.hostname)) return '';
    if (u.port || u.protocol !== 'http:') return u.origin;
    return `${u.origin}:${/^(https?:\/\/)?[^/?#\\]*:0*80($|[/?#\\])/i.test(t) ? '80' : PORT}`;
  }
  /** The origin of a radio's page leaves http's port 80 unsaid: with it said, `base` keeps it. */
  const origin = (text) => (/^http:\/\/([^/:]+|\[[^\]]+\])\/?$/i.test(text) ? `${text.replace(/\/$/, '')}:80` : text);
  // An https page may ask for a plain http address only where the browser can tell from the address
  // itself that it is a local one.
  const plain = (url) => /^http:/.test(url) && !/^http:\/\/(\d+\.\d+\.\d+\.\d+|\[|localhost\b|[\w.-]+\.local\b)/.test(url);
  // this computer itself has a permission of its own in a newer Chrome, and the network's in an older one
  const SELF = /^http:\/\/(127\.|localhost\b|\[::1\])/;
  async function permission(url = '') {
    for (const name of SELF.test(url) ? ['loopback-network', 'local-network-access'] : ['local-network-access']) {
      try { return (await navigator.permissions.query({ name })).state; } catch (_) { /* a name this browser does not know */ }
    }
    return '';
  }
  const remote = (url) => location.protocol === 'https:' && /^http:/.test(url);

  /** `at(url)` makes the source of a radio, whose first answer goes to `join(source, status, asked)` (true when the page shows it then; `asked` when its
   *  reader chose it, and not the page that comes back to the last one), so one question is enough; `select()` is the choice this is (src/radios.js), `tell(text, bad)` says how it goes, and
   *  `calling(url)` and `failed(url, why)` say how a kept one fares. */
  window.WaveglassAddresses = ({ board, say, heard, tell, at, select, join, calling, failed }) => {
    const host = (url) => url.replace(/^https?:\/\//, '');
    const rows = window.WaveglassRadioRows({ attr: 'address', title: say('At an address'), onChoose: (url) => choose(url),
      // one that is forgotten while the page shows it stays in the list until it is left
      acts: (d) => (board.get('radios').some((r) => d.id === `address:${r.url}`) ? [{ act: 'forget', label: say('Forget'), run: forget }] : []) });
    let here = null; // what answered on this computer
    const paint = () => rows([...board.get('radios'), ...(here && !board.get('radios').some((r) => r.url === here.url) ? [here] : [])].map((r) => ({ id: r.url, name: r.name || host(r.url), about: host(r.url) })));
    function forget(url) { board.set('radios', board.get('radios').filter((r) => r.url !== url)); }
    /** Why nothing came from there, in the words of what to do about it. */
    async function why(url, silent = say('nothing answers there: is the radio on, and is this computer on its network or VPN?')) {
      if (remote(url)) {
        const may = await permission(url);
        if (!may) return say('this browser lets no secure page reach a radio on your network: Chrome and Edge do');
        if (may === 'denied') return say('the browser keeps this page off your network: allow it in the site\'s settings, beside the address');
        if (plain(url)) return say('from a secure page a plain http radio is reached by its number, not by its name');
      }
      try {
        await fetch(`${url}/healthz`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(6000) });
      } catch (_) { return silent; }
      return say('a server answers, but lets no page of this site in: start the radio with --origins {1}', location.origin);
    }
    /** Shows the radio at `url`; false, with the reason said, when it cannot, and the page keeps what it had.
     *  True says that the page shows this radio now, so what is set next reaches it and no other. */
    async function choose(url, asked = true) {
      const choice = select();
      calling(url);
      choice.addEventListener('abort', () => { tell(''); failed(url, ''); }, { once: true });
      const prompt = remote(url) && await permission(url) === 'prompt';
      if (choice.aborted) return false;
      tell(prompt ? say('The browser asks whether this page may reach your network: allow it.') : say('connecting…'));
      const source = at(url);
      let status;
      try {
        status = await source.status(AbortSignal.any([choice, AbortSignal.timeout(60000)]));
      } catch (e) {
        if (choice.aborted) return false;
        const said = e instanceof TypeError || e.name === 'TimeoutError' ? await why(url) : heard(e.message);
        if (choice.aborted) return false;
        failed(url, said);
        tell(said, true);
        return false;
      }
      if (choice.aborted) return false;
      const name = String(status.station || '').slice(0, 80);
      board.set('radios', [...board.get('radios').filter((r) => r.url !== url), { url, name }].slice(-20));
      const shown = await join(source, status, asked);
      if (choice.aborted) return false; // another was chosen meanwhile: the page is that one's
      tell('');
      return shown;
    }
    // one kept before the port was said is the same radio, not a second one
    board.set('radios', board.get('radios').map((r) => ({ ...r, url: origin(r.url) })));
    board.on('radios', paint);
    paint();
    return { choose, paint, base, permission, remote, HERE,
      /** The radio whose page has this origin: a link brings it, and it is shown for a yes. */
      page: (link) => base(origin(link)),
      /** What answers on this computer, put in the list. By a click only: the browser may ask its reader. `said` words it. */
      async find(said) {
        said(remote(HERE) && await permission(HERE) === 'prompt' ? say('The browser asks whether this page may reach your network: allow it.') : say('looking on this computer…'));
        try {
          const { station } = await at(HERE).status(AbortSignal.timeout(60000));
          here = { url: HERE, name: String(station || '').slice(0, 80) };
          paint();
          said(say('{1} answers on this computer: it is in the list above. Choose it to open it.', here.name || host(HERE)));
        } catch (e) {
          here = null;
          paint();
          said(sentence(e instanceof TypeError || e.name === 'TimeoutError'
            ? await why(HERE, say('No waveglass server answers on this computer, at {1}. Start one with the command waveglass serve, or add a radio by its address.', host(HERE))) : heard(e.message)), true);
        }
      },
      /** The radio at an address somebody wrote. */
      async open(text) {
        const url = base(text);
        if (url) return choose(url);
        tell(say('that is no address: a number such as 192.0.2.20, a name, or https://…'), true);
        return false;
      } };
  };
  window.WaveglassAddresses.base = base;
})();

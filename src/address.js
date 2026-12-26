// Radios by their address: a waveglass radio on this computer's network or VPN, opened from any page,
// the public one included. Nothing stands between the two: the browser asks its owner once whether
// this page may reach the local network, and the radio says which sites it lets in (--origins). The
// addresses are kept on the board, in this browser alone, and are never put in the page's address.
(function () {
  const PORT = '8073';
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
  async function permission() {
    try { return (await navigator.permissions.query({ name: 'local-network-access' })).state; } catch (_) { return ''; }
  }
  const remote = (url) => location.protocol === 'https:' && /^http:/.test(url);

  /** `at(url)` makes a source. Hand its first answer to `join` so switching needs one probe. */
  window.WaveglassAddresses = ({ $, board, say, heard, danger, at, select, join, shown }) => {
    const input = $('in-address');
    const tell = (text, error = false) => { $('address-state').textContent = text; danger($('address-state'), error); };
    const host = (url) => url.replace(/^https?:\/\//, '');
    const rows = window.WaveglassRadioRows({ list: $('address-list'), attr: 'address', onChoose: (url) => choose(url) });
    function paint() {
      const all = board.get('radios');
      const made = rows(all.map((r) => ({ id: r.url, name: r.name || host(r.url), about: host(r.url), tone: r.url === shown() ? 'on' : 'idle', current: r.url === shown() })));
      for (const [url, li] of made) {
        if (li.children.length > 1) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'inline-flex h-11 w-11 shrink-0 items-center justify-center text-body rounded-base hover:text-fg-danger hover:bg-neutral-tertiary-medium';
        b.setAttribute('aria-label', say('Forget {1}', host(url)));
        b.innerHTML = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        b.addEventListener('click', () => { board.set('radios', board.get('radios').filter((r) => r.url !== url)); input.focus(); });
        li.append(b);
      }
    }
    /** Why nothing came from there, in the words of what to do about it. */
    async function why(url) {
      if (remote(url)) {
        const may = await permission();
        if (!may) return say('this browser lets no secure page reach a radio on your network: Chrome and Edge do');
        if (may === 'denied') return say('the browser keeps this page off your network: allow it in the site\'s settings, beside the address');
        if (plain(url)) return say('from a secure page a plain http radio is reached by its number, not by its name');
      }
      try {
        await fetch(`${url}/healthz`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(6000) });
      } catch (_) { return say('nothing answers there: is the radio on, and is this computer on its network or VPN?'); }
      return say('a server answers, but lets no page of this site in: start the radio with --origins {1}', location.origin);
    }
    /** Shows the radio at `url`; false, with the reason said, when it cannot, and the page keeps what it had. */
    async function choose(url) {
      const choice = select();
      const prompt = remote(url) && await permission() === 'prompt';
      if (choice.aborted) return false;
      choice.addEventListener('abort', () => tell(''), { once: true });
      tell(prompt ? say('The browser asks whether this page may reach your network: allow it.') : say('connecting…'));
      const source = at(url);
      let status;
      try {
        status = await source.status(AbortSignal.any([choice, AbortSignal.timeout(60000)]));
      } catch (e) {
        if (choice.aborted) return false;
        const said = e instanceof TypeError || e.name === 'TimeoutError' ? await why(url) : heard(e.message);
        if (!choice.aborted) tell(said, true);
        return false;
      }
      if (choice.aborted) return false;
      const name = String(status.station || '').slice(0, 80);
      board.set('radios', [...board.get('radios').filter((r) => r.url !== url), { url, name }].slice(-20));
      await join(source, status);
      if (!choice.aborted) tell('');
      paint();
      return true;
    }
    $('address-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const url = base(input.value);
      if (!url) { tell(say('that is no address: a number such as 192.0.2.20, a name, or https://…'), true); return; }
      input.value = '';
      choose(url);
    });
    // one kept before the port was said is the same radio, not a second one
    board.set('radios', board.get('radios').map((r) => ({ ...r, url: origin(r.url) })));
    board.on('radios', paint);
    paint();
    return { choose, paint, base, permission, remote,
      /** An address that came with the page's own (#radio=…): shown for a yes, never opened by itself. It is
       *  the origin of a radio's page. */
      offer(text) { input.value = base(origin(text)); input.focus(); if (input.value) tell(say('A link brought this address. Connect opens it.')); } };
  };
  window.WaveglassAddresses.base = base;
})();

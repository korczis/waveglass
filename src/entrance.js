// The entrance of a radio that is heard only with a key (native/server/entrance.rs, ADR 0034). The key is sent once and
// kept nowhere: what stays is a session in a cookie no script reads, which listens and does nothing else. With such a
// radio the page also loads nothing from anybody else and asks nobody of its own accord (`closed()`).
(function (g) {
  /** The server's own refusal for want of a key, and not one of somebody between. */
  const refuses = (status, said) => status === 401 && !!said && said.listen === 'key';
  /** What is sent to this host does not leave the computer. */
  const here = (host) => host === '[::1]' || /^127(\.\d+){3}$/.test(host) || /(^|\.)localhost$/.test(host);
  /** Whether a key and the sound can be read on their way to a page at this address. */
  const bare = ({ protocol, hostname }) => protocol === 'http:' && !here(hostname);

  /** `token()` is the tuning token this browser keeps, "" for none. */
  g.WaveglassEntrance = ({ $, say, heard, token, reload, place = g.location }) => {
    let closed = !!g.document.querySelector('meta[name="waveglass-listen"]'); // the server's mark, there before any request
    let entered = null; // who waits for the reader to enter: a promise and its end
    const post = (path, body) => g.fetch(path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    /** What a request came to: '' when it went well, else the reason. */
    async function reason(asked) {
      const res = await asked.catch(() => null);
      if (!res) return say('the server does not answer');
      return res.ok ? '' : heard((await res.json().catch(() => ({}))).error || res.statusText);
    }

    /** Shows the entrance, and resolves when the reader has entered. */
    function asks() {
      if (entered) return entered.done;
      closed = true;
      entered = {};
      entered.done = new Promise((resolve) => { entered.resolve = resolve; });
      $('entrance-inside').classList.add('hidden');
      $('entrance').classList.remove('hidden');
      $('in-entrance').focus({ preventScroll: true });
      return entered.done;
    }
    $('entrance-plain').classList.toggle('hidden', !bare(place));
    $('entrance').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const waits = entered;
      const key = $('in-entrance').value.trim();
      $('in-entrance').value = '';
      $('btn-enter').disabled = true;
      $('entrance-state').textContent = '';
      const why = await reason(post('api/enter', { key }));
      // another radio was chosen meanwhile: the answer is nobody's, but a session that began lets in who waits again by now
      if (entered !== waits && (why || !entered)) return;
      $('btn-enter').disabled = false;
      $('entrance-state').textContent = why;
      if (why) { $('in-entrance').focus({ preventScroll: true }); return; }
      $('entrance').classList.add('hidden');
      const { resolve } = entered;
      entered = null;
      paint();
      resolve();
    });
    $('btn-entrance-leave').addEventListener('click', async () => {
      const why = await reason(post('api/leave', {}));
      $('entrance-left').textContent = why;
      if (!why) reload(); // nothing the radio showed stays on the page
    });

    const clock = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' });
    const TAKES = { sees: say('sees'), hears: say('hears'), raw: say('takes the raw signal') };
    /** Who is connected, for who holds the tuning token: the server tells nobody else. */
    async function look() {
      const res = token() && await g.fetch('api/connected', { cache: 'no-store', headers: { Authorization: `Bearer ${token()}` } }).catch(() => null);
      const said = res && res.ok ? await res.json() : null;
      $('connected').classList.toggle('hidden', !said);
      if (!said) return;
      $('connected-sum').textContent = say('See: {1}, hear: {2}, take the raw signal: {3}', said.sees, said.hears, said.raw);
      $('connected-list').replaceChildren(...said.connected.map((c) => {
        const li = g.document.createElement('li');
        li.textContent = say('{1} {2}, since {3}', c.from, TAKES[c.takes], clock.format(c.since * 1000));
        return li;
      }));
    }
    /** Shows what belongs to a radio that was entered. */
    function paint() {
      $('entrance-inside').classList.toggle('hidden', !closed || !!entered);
      return closed && !entered ? look() : null;
    }

    return { asks, paint, closed: () => closed,
      /** Asked every few seconds: who is connected, while it is looked at. */
      again: () => (!g.document.hidden && $('entrance-inside').offsetParent ? paint() : null),
      /** Another radio was chosen in place of entering: nobody waits any more. */
      hide() { entered = null; $('btn-enter').disabled = false; $('entrance-state').textContent = ''; $('entrance').classList.add('hidden'); paint(); },
      /** Whether an answer was that refusal. It is remembered: the mark may be missing in a page of one's own. */
      refused(status, said) { const is = refuses(status, said); closed ||= is; return is; },
      /** The session ended while the page was in use: whoever enters again begins with a page that knows nothing. */
      over() { if (!entered) asks().then(reload); } };
  };
  Object.assign(g.WaveglassEntrance, { refuses, bare });
})(globalThis);

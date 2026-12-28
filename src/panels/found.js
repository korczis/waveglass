// What has been found in this band: how much of it was looked at, which signals there are or were,
// and on what grounds each is called what it is. All of it is the engine's (src/survey.js). With a `range`
// it shows that one instead, as the scan of a whole range does (src/scan-view.js).
(function () {
  const { mhz, keyed, set, part, node, ago, BUTTON } = window.WaveglassPanelKit;
  const EVERY_MS = 1000;
  const CELLS = 60;
  const SHOWN = 100;
  const STATES = { active: 'bg-success', gone: 'bg-body-subtle', unknown: 'border border-body-subtle' };
  // unseen is hatched: it is not the same as empty
  const FOG = 'repeating-linear-gradient(135deg, var(--color-default-medium) 0 2px, transparent 2px 5px)';

  window.WaveglassPanels.found = { title: (say) => say('Found'), make({ root, say, word, listen, survey, range: whole, bandPage, lineAt = () => null, lineWords, lineWhy }) {
    const words = { any: say('All'), active: say('On air'), gone: say('Gone') };
    const said = { active: say('on air'), gone: say('gone'), unknown: say('not looked at lately') };
    const head = node(`<div class="mb-1"><div data-strip role="img" class="flex h-6 overflow-hidden rounded-base border border-default"></div>
      <p data-seen class="mt-1 text-xs text-body"></p>
      <div role="group" class="flex gap-1">${Object.entries(words).map(([k, w]) => `<button type="button" data-state="${k}" aria-pressed="${k === 'any'}" class="min-h-11 px-3 text-xs font-medium text-body lg:min-h-8 ${BUTTON}">${w}</button>`).join('')}</div></div>`);
    head.querySelector('[role="group"]').setAttribute('aria-label', say('Which signals to list'));
    const strip = part(head, 'strip');
    strip.append(...Array.from({ length: CELLS }, () => node('<span class="flex-1"></span>')));
    const list = node('<ul class="divide-y divide-default"></ul>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    root.append(head, list, empty);
    let state = 'any';
    let painted = 0;
    head.addEventListener('click', (e) => {
      const b = e.target.closest('[data-state]');
      if (!b) return;
      state = b.dataset.state;
      painted = 0;
      for (const x of head.querySelectorAll('[data-state]')) x.setAttribute('aria-pressed', String(x === b));
    });
    const paintRows = keyed(list, (s) => {
      // the frequency is never cut: on a phone the words wrap, and the band's name has the line under it
      const li = node(`<li class="flex flex-wrap items-center"><button type="button" class="flex flex-1 min-h-11 items-center gap-2 px-2 text-xs ${BUTTON}">
        <span data-dot class="h-2 w-2 shrink-0 rounded-full"></span><span data-name class="flex-1 min-w-16 text-left font-semibold text-heading"></span>
        <span data-when class="text-right tabular-nums text-body"></span><span data-level class="shrink-0 min-w-12 whitespace-nowrap text-right tabular-nums text-body"></span></button>
        <button type="button" data-ask aria-expanded="false" class="shrink-0 min-h-11 min-w-11 px-2 text-xs font-medium text-fg-brand rounded-base hover:underline"></button>
        <dl data-why class="hidden w-full max-lg:order-1 grid-cols-[auto_1fr] gap-x-2 px-2 pb-2 text-xs"></dl></li>`);
      const page = s.band && bandPage ? bandPage(s.band) : '';
      if (page) {
        const a = node('<a data-band class="flex min-w-0 min-h-11 items-center px-1 max-lg:order-1 max-lg:w-full max-lg:px-2 lg:flex-1 lg:min-w-14 lg:max-w-fit text-xs font-medium text-fg-brand hover:underline"><span class="truncate"></span></a>');
        a.href = page;
        set(a.firstChild, word(s.band));
        a.title = word(s.band);
        li.insertBefore(a, part(li, 'ask'));
      }
      const why = part(li, 'why');
      set(part(li, 'ask'), say('Why?'));
      li.firstChild.addEventListener('click', () => listen(Math.round(s.mhz * 1e6)));
      part(li, 'ask').addEventListener('click', () => {
        const open = why.classList.toggle('hidden');
        why.classList.toggle('grid', !open);
        part(li, 'ask').setAttribute('aria-expanded', String(!open));
      });
      return li;
    });
    function row(li, s, dial) {
      const at = mhz(s.mhz * 1e6);
      part(li, 'dot').className = `h-2 w-2 shrink-0 rounded-full ${STATES[s.state]}`;
      part(li, 'dot').title = said[s.state];
      set(part(li, 'name'), s.name ? `${s.name} · ${at}` : at);
      const note = s.state === 'active' && !s.name ? lineAt({ at: s.mhz * 1e6 }) : null;
      const line = note && !note.coarse ? note : null; // it stands there, but nobody is on the air
      set(part(li, 'when'), line ? lineWords(line) : s.state === 'active' ? said.active : ago(s.last_ago_s * 1000, say));
      part(li, 'when').title = line ? lineWhy(line) : '';
      set(part(li, 'level'), `+${Math.round(s.best_snr_db)} dB`);
      li.firstChild.setAttribute('aria-pressed', String(Math.abs(s.mhz * 1e6 - dial) < 5000));
      const grounds = [[say('Measured'), say('{1} dB over the noise at most, heard in {2} of {3} looks, first {4}', s.best_snr_db.toFixed(0), s.heard, s.looks, ago(s.first_ago_s * 1000, say))],
        ...(s.band ? [[say('Allocated'), say('the band plan has {1} here', word(s.band))]] : []),
        ...(s.name ? [[say('Decoded'), say('its own transmission says {1}', s.name)]] : [])];
      const why = part(li, 'why');
      while (why.children.length < grounds.length * 2) why.append(node('<dt class="text-body"></dt>'), node('<dd class="min-w-0 text-heading"></dd>'));
      grounds.flat().forEach((text, i) => set(why.children[i], text));
    }
    return { paint({ band, frame, dial, now }) {
      const memory = survey();
      if (!memory || now - painted < EVERY_MS) return;
      painted = now;
      const edges = whole ? [whole.from_mhz, whole.to_mhz] : band.parts.length ? band.parts.flatMap((p) => [p.from, p.to]) : [(frame.freq - frame.rate / 2) / 1e6, (frame.freq + frame.rate / 2) / 1e6];
      const range = { from_mhz: Math.min(...edges), to_mhz: Math.max(...edges) };
      const map = memory.ask('survey', { ...range, points: CELLS });
      const found = memory.ask('emissions', { ...range, state, limit: SHOWN });
      if (!map || !found) { painted = 0; return; } // asked of a server, and not answered yet
      const cells = new Map(map.stretches.map((p) => [Math.round((p.from_mhz - range.from_mhz) / map.step_mhz), p]));
      [...strip.children].forEach((el, i) => {
        const p = cells.get(i);
        el.style.background = !p ? FOG : p.heard ? 'var(--color-brand)' : 'var(--color-neutral-tertiary)';
        el.style.opacity = p && p.heard ? String(0.35 + 0.65 * Math.min(1, p.heard / p.looks)) : '1';
      });
      const share = Math.round(map.seen * 100);
      set(part(head, 'seen'), whole ? say('{1} % of the range looked at; the hatched rest is unknown, not empty.', share) : say('{1} % of this band looked at since the page opened; the hatched rest is unknown, not empty.', share));
      strip.setAttribute('aria-label', whole ? say('{1} % of the range looked at', share) : say('{1} % of this band looked at', share));
      const { emissions, more } = found;
      paintRows(emissions.sort((a, b) => a.mhz - b.mhz), (s) => s.id, (li, s) => row(li, s, dial));
      set(empty, !emissions.length ? say('Nothing found yet that this list would show.') : more ? say('and {1} weaker ones', more) : '');
    } };
  } };
})();

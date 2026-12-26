// The bands of the Tune pane: one field that finds a band, a channel or a frequency, a ruler that says
// where each band lies, and the bands in the order their scripts give (their own order, else
// by frequency). What is found and where it stands is decided in src/finder.js; this file draws it.
//
//   menu = WaveglassBandsMenu({ $, say, word, esc, page, parse, pick })
//     page(band)            the link to the band's own page, as markup
//     parse(text)           a frequency in Hz, or 0
//     pick({ band, hz })    tune: a band (hz 0), or a frequency with the band that holds it, or null
//   menu.draw(bands)        the bands in their order, again when a script of one changed
//   menu.paint({ here, dial, reach, channels })   what changes: the band in use, the dial in Hz, the
//                           range of the radio, and the channels of the band in use (src/activity.js)
//   menu.look(text)         puts text in the field and shows what it finds
(function () {
  const F = window.WaveglassFinder;
  const { set, ago } = window.WaveglassPanelKit;
  const SHOWN = 8; // results at once: more letters say more than a longer list
  const ROW = 'flex flex-1 min-w-0 min-h-11 items-center gap-2 px-2 text-left text-sm text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand disabled:text-body disabled:cursor-not-allowed disabled:hover:bg-transparent';
  const short = (n) => String(Number(n.toFixed(4)));

  window.WaveglassBandsMenu = ({ $, say, word, esc, page, parse, pick }) => {
    const [field, list, results, ruler] = ['find-band', 'bands-list', 'find-list', 'band-ruler'].map($);
    let bands = [];
    let entries = [];
    let scale = null;
    let found = [];
    let now = { here: '', dial: 0, reach: [0, Infinity], channels: [] };
    const range = (b) => [...new Set(window.WaveglassBands.edges(b).map(short))].join('–');
    const reached = (b) => b.mhz * 1e6 >= now.reach[0] && b.mhz * 1e6 <= now.reach[1];
    const buttons = () => [...(results.hidden ? list : results).querySelectorAll('button:not(:disabled)')];

    function draw(all) {
      bands = all;
      entries = F.index(bands, word);
      scale = F.ruler(bands);
      list.innerHTML = bands.map((b) => `<li class="flex items-center"><button type="button" data-band="${esc(b.id)}" data-mhz="${Number(b.mhz)}" class="${ROW} aria-[current=true]:bg-brand-softer aria-[current=true]:font-medium lg:min-h-9">
        <span class="flex-1 min-w-0 truncate">${esc(word(b.label))}</span><span data-range class="shrink-0 text-xs tabular-nums text-body">${range(b)}</span></button>${page(b)}</li>`).join('');
      const at = (start, width) => `style="left:${start / 10}%${width ? `;width:${width / 10}%` : ''}"`;
      ruler.innerHTML = `<span class="absolute inset-x-0 top-1 h-2 bg-neutral-tertiary rounded-full"></span>${bands.map((b) => {
        const { start, width } = F.mark(scale, ...window.WaveglassBands.edges(b));
        return `<span data-mark="${esc(b.id)}" class="absolute top-1 h-2 rounded-full bg-body opacity-50 data-[lit=true]:bg-brand data-[lit=true]:opacity-100 data-[lit=true]:z-10" ${at(start, width)}></span>`;
      }).join('')}<span data-dial class="absolute top-0 z-20 h-4 w-0.5 -ms-px rounded-full bg-heading"></span>${scale.ticks.map((t) => `<span class="absolute top-4 -translate-x-1/2 whitespace-nowrap text-[0.6875rem] leading-4 tabular-nums text-body" ${at(F.place(scale, t))}>${t < 1000 ? t : `${t / 1000} GHz`}</span>`).join('')}`;
      paint(now);
      if (field.value) look(field.value);
    }
    /** The band whose mark is lit: the one pointed at, else the one in use. */
    const light = (id) => { for (const m of ruler.querySelectorAll('[data-mark]')) m.dataset.lit = String(m.dataset.mark === (id || now.here)); };
    function paint(next) {
      const moved = next.here !== now.here;
      now = next;
      for (const b of list.querySelectorAll('button')) {
        const band = bands.find((x) => x.id === b.dataset.band);
        const on = band.id === now.here;
        if (b.getAttribute('aria-current') !== String(on)) b.setAttribute('aria-current', String(on));
        const out = !reached(band);
        if (b.disabled !== out) b.disabled = out;
        set(b.querySelector('[data-range]'), out ? say('out of reach') : range(band));
      }
      ruler.querySelector('[data-dial]').style.left = `${(F.place(scale, now.dial / 1e6) / 10).toFixed(1)}%`;
      if (moved || !ruler.querySelector('[data-lit]')) light();
      const band = bands.find((b) => b.id === now.here);
      const part = band && band.parts.find((p) => now.dial >= p.from * 1e6 && now.dial <= p.to * 1e6);
      const open = now.channels.filter((c) => c.open).length;
      set($('band-here'), [band ? word(band.label) : say('Outside the bands'), part && part.name !== band.label && word(part.name), open > 0 && say('{1} on air', open)].filter(Boolean).join(' · '));
      for (const b of results.querySelectorAll('[data-heard]')) {
        const c = channel(Number(b.dataset.heard), b.dataset.of);
        b.dataset.open = String(!!c && !!c.open);
        set(b, !c ? '' : c.open ? say('on air') : c.last ? ago(Date.now() - c.last, say) : '');
      }
    }
    /** What is known of a channel now; nothing is said of a band the radio does not hear. */
    const channel = (hz, id) => (id === now.here ? now.channels.find((x) => x.hz === hz) : null);

    function line(x, i) {
      const name = x.kind === 'hz' ? say('Tune to {1} MHz', short(x.hz / 1e6)) : /^\d+$/.test(x.name) ? say('Channel {1}', x.name) : word(x.name);
      const about = x.kind === 'band' ? [`${range(x.band)} MHz`] : [x.kind === 'channel' && `${short(x.hz / 1e6)} MHz`, x.band ? word(x.band.label) : say('Outside the bands'), x.about && word(x.about)];
      const out = x.band && !reached(x.band) && x.kind !== 'hz';
      return `<li><button type="button" data-found="${x.kind}" data-at="${i}" ${out ? 'disabled' : ''} class="${ROW} w-full py-1.5 ${i ? '' : 'bg-neutral-secondary-medium'}">
        <span class="flex-1 min-w-0"><span class="flex gap-2"><span data-name class="flex-1 min-w-0 truncate font-medium">${esc(name)}</span><span ${x.kind === 'channel' ? `data-heard="${x.hz}" data-of="${esc(x.band.id)}"` : ''} class="shrink-0 text-xs font-medium text-body data-[open=true]:text-fg-success-strong"></span></span>
        <span data-about class="block text-xs text-body">${esc((out ? [say('out of reach'), ...about] : about).filter(Boolean).join(' · '))}</span></span></button></li>`;
    }
    function look(text) {
      if (field.value !== text) field.value = text;
      const asked = text.trim() !== '';
      found = asked ? F.find(entries, text, { hz: parse(text), here: now.here, reach: now.reach }) : [];
      results.innerHTML = found.slice(0, SHOWN).map(line).join('');
      results.hidden = !asked;
      list.hidden = asked;
      set($('find-state'), !asked ? '' : !found.length ? say('Nothing is called that. Try a band, a channel\'s number or MHz.')
        : found.length > SHOWN ? say('{1} found, the first {2} shown', found.length, SHOWN) : say('{1} found', found.length));
      paint(now);
    }
    function choose(x) {
      const inside = $('pane-tune').contains(document.activeElement);
      look('');
      pick(x.kind === 'band' ? { band: x.band, hz: 0 } : { band: x.band, hz: x.hz });
      const row = x.band && list.querySelector(`[data-band="${CSS.escape(x.band.id)}"]`);
      if (inside) (row || field).focus(); // what had the focus is gone
    }

    field.addEventListener('input', () => look(field.value));
    $('find-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const first = results.querySelector('button:not(:disabled)');
      if (first) first.click();
    });
    results.addEventListener('click', (ev) => { const b = ev.target.closest('[data-at]'); if (b) choose(found[Number(b.dataset.at)]); });
    list.addEventListener('click', (ev) => { const b = ev.target.closest('[data-band]'); if (b) pick({ band: bands.find((x) => x.id === b.dataset.band), hz: 0 }); });
    $('band-finder').addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && field.value) { ev.stopPropagation(); ev.preventDefault(); look(''); field.focus(); return; }
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      const all = buttons();
      const i = all.indexOf(document.activeElement) + (ev.key === 'ArrowDown' ? 1 : -1);
      if (document.activeElement !== field && !all.includes(document.activeElement)) return;
      ev.preventDefault();
      ev.stopPropagation(); // the arrows move the dial elsewhere
      (i < 0 ? field : all[Math.min(i, all.length - 1)]).focus();
    });
    for (const [on, off] of [['pointerover', 'pointerleave'], ['focusin', 'focusout']]) {
      list.addEventListener(on, (ev) => { const b = ev.target.closest('[data-band]'); if (b) light(b.dataset.band); });
      list.addEventListener(off, () => light());
    }
    return { draw, paint, look: (text) => { look(text); field.focus(); } };
  };
})();

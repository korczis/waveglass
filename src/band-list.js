// The list of bands as the pane shows it, derived from the bands themselves (server/bands.json):
// where each lies, whether the chosen radio receives it, what one does there and what is heard in it
// now. The build draws the same rows before any script runs. No DOM and no state.
//
//   edges(band)                 { from, to }: the lowest and the highest of its parts and channels, Hz
//   reach(band, [lo, hi])       'all', 'part' or 'no': how much of it the radio receives
//   opens(band, [lo, hi])       { freq, listen } to tune, inside the radio's range; null when out of it
//   heard(band, signals, view)  how many signals stand in it, null when the radio does not look there
//   use(band)                   'listen', 'data' (devices are decoded) or 'view'
//   range(band), brief(band)    its limits in MHz, exact and as short as a row needs
//   rows(bands, on)             the list's items as HTML
(function (g) {
  function edges(band) {
    const all = [...band.parts.flatMap((p) => [p.from, p.to]), ...band.plan.map((c) => c.mhz)];
    const [from, to] = all.length ? [Math.min(...all), Math.max(...all)] : [band.mhz, band.mhz];
    return { from: Math.round(from * 1e6), to: Math.round(to * 1e6) };
  }
  function reach(band, [lo, hi]) {
    const { from, to } = edges(band);
    if (to < lo || from > hi) return 'no';
    return from >= lo && to <= hi ? 'all' : 'part';
  }
  const within = (lo, hi, x) => Math.max(lo, Math.min(hi, x));
  /** A band the radio has only a part of is opened where the radio still tunes. */
  function opens(band, range) {
    if (reach(band, range) === 'no') return null;
    const [lo, hi] = range;
    return { freq: within(lo, hi, Math.round(band.mhz * 1e6)), listen: band.start ? within(lo, hi, Math.round(band.start * 1e6)) : 0 };
  }
  /** The radio hears only what is in view, so of a band elsewhere it says nothing, not "silent". */
  function heard(band, signals, { freq, rate }) {
    const { from, to } = edges(band);
    if (to < freq - rate / 2 || from > freq + rate / 2) return null;
    return signals.filter((s) => s.hz >= from && s.hz <= to).length;
  }
  const use = (band) => (band.audible ? 'listen' : band.panels.includes('devices') ? 'data' : 'view');
  const span = (from, to) => (from === to ? String(from) : `${from}–${to}`);
  function range(band) {
    const { from, to } = edges(band);
    return span(from / 1e6, to / 1e6);
  }
  /** The same in the width of a row: tenths of a MHz, whole ones above 1 GHz, never narrower than it is. */
  function brief(band) {
    const { from, to } = edges(band);
    const unit = from < 1e9 ? 1e5 : 1e6;
    return span(Math.floor(from / unit) * unit / 1e6, Math.ceil(to / unit) * unit / 1e6);
  }

  // Not received: a sign with a shape of its own, beside the word a screen reader says.
  const NO = '<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-width="2" d="m6 6 12 12M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>';
  // a longer name has a higher row from the start, so that another font moves nothing: letters, then rows
  const HIGH = [[28, 'lg:min-h-16'], [16, 'lg:min-h-12'], [-1, 'lg:min-h-8']];
  const high = (name) => HIGH.find(([letters]) => name.length > letters)[1];
  /** `word` gives a band's text in the page's language, `say` the page's own; `page(band)` is the link to its
   *  page. Under a heading that names them (`named: false`) the limits stand in the place of the name;
   *  `inset` lines the names up with those of the branches beside them. */
  function rows(bands, { say, word, esc, modes, limits, page = () => '', named = true, inset = false }) {
    return bands.map((b) => {
      const at = reach(b, limits);
      const link = page(b);
      const does = b.audible ? modes[b.mode].label : use(b) === 'data' ? say('data') : say('view'); // only what is listened to has a receiver to name
      const why = at === 'no' ? say('This radio does not receive it') : at === 'part' ? say('This radio receives a part of it') : word(b.about);
      return `<li class="group relative flex items-center"><button type="button" data-band="${b.id}" data-mhz="${b.mhz}" data-mode="${b.mode}" data-reach="${at}" aria-pressed="false" title="${esc(`${range(b)} MHz. ${why}`)}"
        class="flex flex-1 min-w-0 min-h-11 items-center ${inset ? 'gap-1.5 ps-6.5' : 'gap-2 ps-2'} ${link ? 'pe-12' : 'pe-2'} text-sm text-heading rounded-base border-s-2 border-transparent hover:bg-neutral-tertiary-medium aria-pressed:border-brand aria-pressed:bg-neutral-tertiary aria-pressed:font-medium ${high(named ? word(b.label) : '')} lg:pe-2">
        <span class="block flex-1 min-w-0 text-start leading-4"><span${at === 'no' ? ' class="text-body"' : ''}>${
          named ? esc(word(b.label)) : `<span class="tabular-nums">${range(b)}</span>`}</span><span data-heard class="ms-1.5 text-xs font-medium leading-none tabular-nums text-fg-brand" hidden></span>${
          named ? `<span class="float-end ms-1 whitespace-nowrap text-xs font-normal leading-4 tabular-nums text-body">${brief(b)}</span>` : ''}</span>
        <span class="flex shrink-0 w-8.5 justify-end whitespace-nowrap text-xs font-normal text-body${link ? ' lg:group-hover:invisible lg:group-focus-within:invisible' : ''}">${at === 'no' ? `${NO}<span class="sr-only">${esc(say('out of range'))}</span>` : esc(does)}</span></button>
        ${link && `<span class="absolute end-0 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">${link}</span>`}</li>`;
    }).join('');
  }
  g.WaveglassBandList = { edges, reach, opens, heard, use, range, brief, rows, NO };
})(globalThis);

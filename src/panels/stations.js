// The board of stations: who is on the air, what they play and what they say about it (RDS).
(function () {
  const { mhz, keyed, set, part, node, lasted, BUTTON } = window.WaveglassPanelKit;
  window.WaveglassPanels.stations = { title: (say) => say('Stations'), make({ root, say, name, genre, listen }) {
    const list = node('<ul class="space-y-1"></ul>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    root.append(list, empty);
    const paintRows = keyed(list, (s) => {
      const li = node(`<li><button type="button" class="block w-full p-2 ${BUTTON}">
        <span class="flex items-baseline gap-2"><span data-name class="flex-1 min-w-0 truncate text-sm"></span>
          <span data-mhz class="shrink-0 text-xs tabular-nums text-body"></span></span>
        <span class="flex gap-2 h-4 mt-0.5 text-xs text-body"><span data-says class="flex-1 min-w-0 truncate"></span><span data-age class="shrink-0 min-w-[14ch] text-right tabular-nums"></span></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(s.hz));
      return li;
    });
    return { paint({ signals, dial, now, settled }) {
      set(empty, settled ? say('No station stands out in this span. Move the centre, or raise the gain.') : say('Reading the band…'));
      empty.classList.toggle('hidden', signals.length > 0);
      paintRows(signals, (s) => s.hz, (li, s) => {
        const heard = s.station;
        const named = name(s.hz);
        const title = part(li, 'name');
        set(title, named || say('No RDS name yet'));
        for (const c of ['font-semibold', 'text-heading']) title.classList.toggle(c, !!named);
        title.classList.toggle('text-body', !named);
        set(part(li, 'mhz'), `${mhz(s.hz)} MHz`);
        const says = heard ? [heard.rt, genre(heard.pty)].filter(Boolean).join(' · ') : '';
        set(part(li, 'says'), says);
        part(li, 'says').title = says; // a long text is cut: the pointer reads it whole
        const age = heard ? now - heard.at * 1000 : 0;
        set(part(li, 'age'), !heard ? '' : age < 15000 ? say('RDS now') : say('RDS {1} ago', lasted(age, say)));
        li.firstChild.setAttribute('aria-pressed', String(s.hz === dial));
      });
    } };
  } };
})();

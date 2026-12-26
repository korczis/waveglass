// The board of stations: who is on the air, what they play and what they say about it (RDS).
(function () {
  const { mhz, keyed, set, part, node, lasted, BUTTON } = window.WaveglassPanelKit;
  window.WaveglassPanels.stations = { title: (say) => say('Stations'), make({ root, say, name, genre, listen, board }) {
    const { ORDERS, create, pick } = window.WaveglassOrder;
    const order = create({ lang: document.documentElement.lang });
    const bar = node(`<div class="flex items-center justify-end gap-2 mb-1"><label for="stations-order" class="text-xs text-body"></label>
      <select id="stations-order" class="pe-8 ps-2 py-0 h-11 text-xs bg-neutral-secondary-medium border border-default-medium text-heading rounded-base focus:ring-brand focus:border-brand lg:h-8"></select></div>`);
    const choice = bar.lastElementChild;
    bar.firstElementChild.textContent = say('Order by');
    choice.append(...ORDERS.map((o) => new Option(o.title(say), o.id)));
    choice.value = pick(board.get('order')).id;
    const list = node('<ul class="space-y-1"></ul>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    root.append(bar, list, empty);
    const paintRows = keyed(list, (s) => {
      const li = node(`<li><button type="button" class="block w-full p-2 ${BUTTON}">
        <span class="flex items-baseline gap-2"><span data-name class="flex-1 min-w-0 truncate text-sm"></span>
          <span data-mhz class="shrink-0 text-xs tabular-nums text-body"></span></span>
        <span class="flex gap-2 h-4 mt-0.5 text-xs text-body"><span data-says class="flex-1 min-w-0 truncate"></span><span data-age class="shrink-0 min-w-[14ch] text-right tabular-nums"></span></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(s.hz));
      return li;
    });
    let last = null;
    choice.addEventListener('change', () => { board.set('order', choice.value); if (last) paint(last); }); // before the first frame there is nothing to order
    function paint(view) {
      last = view;
      const { signals, dial, now, settled } = view;
      set(empty, settled ? say('No station stands out in this span. Move the centre, or raise the gain.') : say('Reading the band…'));
      empty.classList.toggle('hidden', signals.length > 0);
      const rows = order.arrange(signals.map((s) => ({ hz: s.hz, name: name(s.hz), level: s.level, station: s.station })), choice.value);
      paintRows(rows, (s) => s.hz, (li, s) => {
        const heard = s.station;
        const named = s.name;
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
    }
    return { paint };
  } };
})();

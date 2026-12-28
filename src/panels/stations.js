// The board of stations: who is on the air, what they play and what they say about it (RDS).
(function () {
  const { mhz, keyed, set, part, node, lasted, BUTTON } = window.WaveglassPanelKit;
  window.WaveglassPanels.stations = { title: (say) => say('Stations'), make({ root, say, name, genre, listen, board, saved, lineAt, lineWords, lineWhy, tally }) {
    const { ORDERS, create, pick } = window.WaveglassOrder;
    const lang = document.documentElement.lang;
    const order = create({ lang });
    const frequency = new Intl.NumberFormat(lang, {
      minimumFractionDigits: 3, maximumFractionDigits: 3, useGrouping: false,
    });
    const bar = node(`<div class="flex items-center justify-end gap-2 mb-1"><label for="stations-order" class="text-xs text-body"></label>
      <select id="stations-order" class="pe-8 ps-2 py-0 h-11 text-xs bg-neutral-secondary-medium border border-default-medium text-heading rounded-base focus:ring-brand focus:border-brand lg:h-8"></select></div>`);
    const choice = bar.lastElementChild;
    bar.firstElementChild.textContent = say('Order by');
    choice.append(...ORDERS.map((o) => new Option(o.title(say), o.id)));
    choice.value = pick(board.get('order')).id;
    const search = node(`<input id="stations-find" type="search" class="min-w-0 flex-1 h-11 lg:h-8 px-2 text-xs
      bg-neutral-secondary-medium border border-default-medium text-heading rounded-base
      focus:ring-brand focus:border-brand">`);
    search.placeholder = say('Name, MHz, RadioText');
    search.setAttribute('aria-label', say('Name, MHz, RadioText'));
    bar.firstElementChild.className = 'sr-only';
    bar.prepend(search);
    const filters = node('<div role="group" class="flex -space-x-px mt-2"></div>');
    filters.setAttribute('aria-label', say('Stations'));
    const controls = node('<div class="station-tools sticky top-0 z-10 pb-2 bg-neutral-primary-soft"></div>');
    const count = node('<span class="text-fg-brand"></span>');
    for (const [value, label] of [['all', say('All')], ['rds', say('With RDS')],
      ['saved', say('Saved')]]) {
      const button = node(`<button type="button" class="flex-1 border border-default-medium
        text-xs min-h-11 lg:min-h-8 font-medium text-heading hover:bg-neutral-tertiary-medium
        first:rounded-s-base last:rounded-e-base aria-pressed:bg-brand aria-pressed:text-white
        focus:z-10"></button>`);
      button.textContent = label;
      button.dataset.filter = value;
      button.setAttribute('aria-pressed', String(value === 'all'));
      button.onclick = () => {
        for (const b of filters.children) b.setAttribute('aria-pressed', String(b === button));
        filter = value;
        update();
      };
      filters.append(button);
    }
    const headings = node(`<div class="station-grid mt-2 px-2 py-1 text-xs bg-neutral-secondary
      text-body"><span>MHz</span><span></span><span></span><span>RDS</span></div>`);
    headings.children[1].append(say('Stations') + ' ', count);
    headings.children[2].textContent = say('Signal');
    controls.append(bar, filters, headings);
    const list = node('<ul class="divide-y divide-default"></ul>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    root.append(controls, list, empty);
    const paintRows = keyed(list, (s) => {
      const li = node(`<li><button type="button" class="station-grid w-full min-h-11 lg:min-h-9
        tabular-nums text-xs text-body px-2 py-1 ${BUTTON}">
        <span data-mhz class="font-medium text-heading"></span>
        <span data-name class="truncate"></span>
        <span><span data-level></span><span class="block h-1 mt-0.5 rounded-full bg-neutral-quaternary">
          <span data-bar class="block h-full rounded-full bg-brand"></span></span></span>
        <span data-age></span><span data-says class="truncate"></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(s.hz));
      return li;
    });
    let last = null;
    let filter = 'all';
    let selected = 0;
    function update() {
      root.parentElement.scrollTop = 0;
      if (last) paint(last);
    }
    search.oninput = update;
    choice.addEventListener('change', () => { board.set('order', choice.value); if (last) paint(last); }); // before the first frame there is nothing to order
    function paint(view) {
      last = view;
      const { signals, dial, now, settled } = view;
      set(empty, settled ? say('No station stands out in this span. Move the centre, or raise the gain.') : say('Reading the band…'));
      const query = search.value.toLowerCase().trim().replace(/^(\d+),/, '$1.'); // 99,1 is 99.1; a comma between words is one
      const kept = filter === 'saved' ? new Set(saved()) : null;
      const matches = signals.map((s) => ({ ...s, name: name(s.hz) })).filter((s) => {
        if (kept && !kept.has(s.hz)) return false;
        if (filter === 'rds' && !s.station) return false;
        return [s.name, mhz(s.hz), s.station?.rt, genre(s.station?.pty)]
          .join(' ').toLowerCase().includes(query);
      });
      const rows = order.arrange(matches, choice.value);
      tally(count, rows, rows.length === signals.length);
      empty.classList.toggle('hidden', rows.length > 0);
      if (signals.length && !rows.length) set(empty, say('No matching stations.'));
      paintRows(rows, (s) => s.hz, (li, s) => {
        const heard = s.station;
        const named = s.name;
        const title = part(li, 'name');
        const line = named ? null : lineAt(s);
        set(title, named || (line ? lineWords(line) : say('No RDS name yet')));
        title.title = line ? lineWhy(line) : '';
        for (const c of ['font-semibold', 'text-heading']) title.classList.toggle(c, !!named);
        title.classList.toggle('text-body', !named);
        set(part(li, 'mhz'), frequency.format(s.hz / 1e6));
        set(part(li, 'level'), '+' + Math.round(s.level) + ' dB');
        part(li, 'bar').style.width = Math.max(0, Math.min(100, 2 * s.level)) + '%';
        const says = heard ? [heard.rt, genre(heard.pty)].filter(Boolean).join(' · ') : '';
        set(part(li, 'says'), says);
        part(li, 'says').title = says; // a long text is cut: the pointer reads it whole
        const age = heard ? now - heard.at * 1000 : 0;
        const stamp = part(li, 'age');
        set(stamp, !heard ? '–' : age < 15000 ? say('now') : lasted(age, say));
        stamp.title = !heard ? '' : age < 15000 ? say('RDS now') : say('RDS {1} ago', lasted(age, say));
        li.firstChild.setAttribute('aria-pressed', String(s.hz === dial));
        if (s.hz === dial && selected !== dial && root.offsetHeight) {
          selected = dial;
          const box = root.parentElement;
          const y = li.getBoundingClientRect().top - box.getBoundingClientRect().top;
          if (y < controls.offsetHeight || y + li.offsetHeight > box.clientHeight) {
            box.scrollTop += y - (box.clientHeight + controls.offsetHeight) / 2;
          }
        }
      });
    }
    return { paint };
  } };
})();

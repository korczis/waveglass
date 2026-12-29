// The board of channels: every one of the plan with its number, lit while somebody transmits.
(function () {
  const { mhz, keyed, set, part, node, BUTTON } = window.WaveglassPanelKit;
  const FULL_DB = 50;
  /** The plan first, each channel in its place; what nobody planned comes after it. */
  const order = (a, b) => b.planned - a.planned || a.hz - b.hz;
  /** The width of a level's bar in percent, in steps of five: noise does not shake it. */
  const bar = (snr) => Math.round(Math.min(1, snr / FULL_DB) * 20) * 5;
  /** How far to scroll box `b` for tile `a` to stand in its middle; 0 where all of it is seen. */
  const scroll = (a, b) => (a.top < b.top || a.bottom > b.bottom ? a.top - b.top - (b.height - a.height) / 2 : 0);
  window.WaveglassPanels.channels = { title: (say) => say('Channels'), order, bar, scroll, make({ root, say, word, esc, listen, lineAt, lineWords, lineWhy }) {
    const grid = node('<ul class="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5"></ul>');
    root.append(grid);
    const paintTiles = keyed(grid, (c) => {
      const about = c.about ? word(c.about) : '';
      const li = node(`<li class="${about ? 'col-span-2' : ''}"><button type="button" class="block w-full h-full min-h-14 p-1.5 border border-default ${BUTTON} data-[open=true]:border-success data-[open=true]:bg-success-soft">
        <span class="flex items-baseline gap-1"><span data-name class="flex-1 min-w-0 truncate text-sm font-semibold text-heading"></span><span data-state class="shrink-0 text-xs font-medium text-fg-success-strong"></span></span>
        <span class="block text-xs tabular-nums text-body">${mhz(c.hz)}</span><span data-line class="block text-xs text-fg-warning empty:hidden"></span>${about ? `<span class="block text-xs text-body">${esc(about)}</span>` : ''}
        <span class="block w-full h-1 mt-1 bg-neutral-quaternary rounded-full"><span data-bar class="block h-1 rounded-full bg-brand"></span></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(c.hz));
      return li;
    });
    let seen = null;
    return { paint({ channels, dial }) {
      paintTiles([...channels].sort(order), (c) => c.hz, (li, c) => {
        const b = li.firstChild;
        set(part(li, 'name'), c.name ? word(c.name) : say('heard'));
        const line = lineAt(c); // one of an even row of lines is not somebody on the air
        const bare = !!line && !line.coarse;
        set(part(li, 'state'), c.open && !bare ? say('on air') : '');
        set(part(li, 'line'), line ? lineWords(line) : '');
        b.title = line ? lineWhy(line) : '';
        part(li, 'bar').style.width = `${bar(c.snr)}%`;
        b.dataset.open = String(c.open && !bare);
        b.setAttribute('aria-pressed', String(c.hz === dial));
      });
      // the channel on the dial comes into view once, when it is chosen
      const now = dial !== seen && grid.querySelector('[aria-pressed="true"]');
      seen = dial;
      const box = now && grid.closest('.overflow-y-auto');
      if (box) box.scrollTop += scroll(now.getBoundingClientRect(), box.getBoundingClientRect());
    } };
  } };
})();

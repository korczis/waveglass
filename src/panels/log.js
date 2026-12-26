// The log: every transmission heard since the band was opened, the newest on top.
(function () {
  const { mhz, keyed, set, part, node, lasted, BUTTON } = window.WaveglassPanelKit;
  const SHOWN = 60;
  window.WaveglassPanels.log = { title: (say) => say('Log'), make({ root, say, word, name, listen, lineAt, lineWords }) {
    const list = node('<ol class="divide-y divide-default"></ol>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    empty.textContent = say('Every transmission is written here with its time, length and strength.');
    root.append(list, empty);
    const clock = new Intl.DateTimeFormat(document.documentElement.lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const paintRows = keyed(list, (e) => {
      const li = node(`<li><button type="button" class="flex w-full min-h-11 items-center gap-2 px-2 text-xs ${BUTTON}">
        <time class="shrink-0 tabular-nums text-body">${clock.format(e.from)}</time>
        <span data-name class="flex-1 min-w-0 truncate font-semibold text-heading"></span>
        <span data-length class="shrink-0 w-14 text-right tabular-nums text-body"></span><span data-level class="shrink-0 w-12 text-right tabular-nums text-body"></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(e.hz));
      return li;
    });
    return { paint({ log }) {
      empty.classList.toggle('hidden', log.length > 0);
      paintRows(log.slice(0, SHOWN), (e) => `${e.hz}/${e.from}`, (li, e) => {
        const called = e.name ? word(e.name) : name(e.hz);
        const line = lineAt(e.hz);
        set(part(li, 'name'), [called, mhz(e.hz), line && lineWords(line)].filter(Boolean).join(' · '));
        set(part(li, 'length'), e.to ? lasted(e.to - e.from, say) : line && !line.coarse ? '' : say('on air'));
        set(part(li, 'level'), `+${Math.round(e.snr)} dB`);
      });
    } };
  } };
})();

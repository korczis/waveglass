// The loudest: the strongest transmissions heard since the band was opened, each with a bar.
(function () {
  const { mhz, keyed, set, part, node, BUTTON } = window.WaveglassPanelKit;
  const SHOWN = 8;
  const FULL_DB = 50; // the bar is full this far above the noise
  window.WaveglassPanels.loudest = { title: (say) => say('Loudest'), make({ root, say, word, listen }) {
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    empty.textContent = say('The strongest transmissions stand here once one is heard.');
    const list = node('<ol class="divide-y divide-default"></ol>');
    root.append(empty, list);
    const rows = keyed(list, (e) => {
      const li = node(`<li><button type="button" class="flex w-full min-h-11 items-center gap-2 px-2 text-xs ${BUTTON}">
        <span data-name class="w-40 shrink-0 truncate font-semibold text-heading"></span>
        <span class="h-2 min-w-0 flex-1 rounded-full bg-neutral-tertiary"><span data-bar class="block h-2 rounded-full bg-brand"></span></span>
        <span data-level class="w-12 shrink-0 text-right tabular-nums text-body"></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(e.hz));
      return li;
    });
    return { paint({ log }) {
      const best = new Map(); // one row to a frequency, at the strongest it was heard
      for (const e of log) if (!best.has(e.hz) || best.get(e.hz).snr < e.snr) best.set(e.hz, e);
      const top = [...best.values()].sort((a, b) => b.snr - a.snr).slice(0, SHOWN);
      empty.classList.toggle('hidden', top.length > 0);
      rows(top, (e) => String(e.hz), (li, e) => {
        set(part(li, 'name'), e.name ? `${word(e.name)} · ${mhz(e.hz)}` : mhz(e.hz));
        set(part(li, 'level'), `+${Math.round(e.snr)} dB`);
        part(li, 'bar').style.width = `${Math.min(100, Math.round((e.snr / FULL_DB) * 100))}%`;
      });
    } };
  } };
})();

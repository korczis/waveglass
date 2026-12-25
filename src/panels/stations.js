// The board of stations: who is on the air, what they play and what they say about it (RDS).
(function () {
  const { mhz, keyed, set, part, node, lasted, BUTTON } = window.WaveglassPanelKit;
  window.WaveglassPanels.stations = { title: (say) => say('Stations'), make({ root, say, name, genre, listen }) {
    const list = node('<ul class="space-y-1"></ul>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    empty.textContent = say('No station stands out in this span. Move the centre, or raise the gain.');
    root.append(list, empty);
    const paintRows = keyed(list, (s) => {
      const li = node(`<li><button type="button" class="block w-full min-h-20 p-2 ${BUTTON}">
        <span class="flex items-baseline gap-2"><span data-name class="flex-1 min-w-0 truncate font-semibold text-heading"></span>
          <span data-mhz class="shrink-0 text-xs tabular-nums text-body"></span></span>
        <span data-text class="block min-h-8 mt-0.5 text-xs text-body line-clamp-2"></span>
        <span class="flex gap-2 text-xs text-body"><span data-genre class="truncate"></span><span data-age class="ml-auto shrink-0 tabular-nums"></span></span></button></li>`);
      li.firstChild.addEventListener('click', () => listen(s.hz));
      return li;
    });
    return { paint({ signals, dial, now }) {
      empty.classList.toggle('hidden', signals.length > 0);
      paintRows(signals, (s) => s.hz, (li, s) => {
        const heard = s.station;
        set(part(li, 'name'), name(s.hz) || say('No RDS name yet'));
        set(part(li, 'mhz'), `${mhz(s.hz)} MHz`);
        set(part(li, 'text'), (heard && heard.rt) || '');
        set(part(li, 'genre'), heard ? genre(heard.pty) : '');
        const age = heard ? now - heard.at * 1000 : 0;
        set(part(li, 'age'), !heard ? '' : age < 15000 ? say('RDS now') : say('RDS {1} ago', lasted(age, say)));
        li.firstChild.setAttribute('aria-pressed', String(s.hz === dial));
      });
    } };
  } };
})();

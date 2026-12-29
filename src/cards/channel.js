// The channel card: which channel is on the dial and its job, whether somebody speaks on it, and
// who spoke last anywhere in the band, one click away.
(function () {
  const { mhz, node, set, part, facts, ago } = window.WaveglassPanelKit;
  /** The channel on the dial: of those it stands in, a planned one first, then the nearest. */
  const nearest = (channels, dial, width) => channels.filter((c) => Math.abs(c.hz - dial) <= width / 2)
    .sort((a, b) => b.planned - a.planned || Math.abs(a.hz - dial) - Math.abs(b.hz - dial))[0];
  window.WaveglassCards.channel = { nearest, make({ root, say, word, tones, listen, split, lineWhy, lineBrief }) {
    const head = node(`<div><div class="flex items-center gap-2 h-8"><span data-name aria-live="polite" class="truncate text-2xl font-bold tracking-tight text-heading"></span><span data-state></span></div>
      <p data-about class="mt-1 min-h-10 text-sm text-body line-clamp-2 lg:min-h-5 lg:line-clamp-1"></p></div>`);
    const last = node('<button type="button" class="flex w-full min-h-11 items-center gap-2 text-left text-xs text-body rounded-base hover:bg-neutral-tertiary-medium lg:min-h-7"><span data-label class="shrink-0"></span><span data-who class="min-w-0 truncate font-medium text-fg-brand"></span><span data-when class="ml-auto shrink-0 w-24 text-right tabular-nums"></span></button>');
    const own = facts({ duty: say('Time on air'), heard: say('Last heard') });
    root.append(head, own.root, last);
    set(part(last, 'label'), say('Last in the band'));
    let to = 0;
    last.addEventListener('click', () => { if (to) listen(to); });
    return { paint({ band, channels, log, dial, now, line }) {
      const near = nearest(channels, dial, band.width);
      const place = band.parts.find((p) => dial >= p.from * 1e6 && dial <= p.to * 1e6);
      const bare = !!line && !line.coarse;
      const open = !!(near && near.open) && !bare;
      set(part(head, 'name'), near && near.name ? word(near.name) : say('No channel of the plan'));
      set(part(head, 'about'), line ? lineBrief(line) : (near && near.about && word(near.about)) || (place ? word(place.name) : ''));
      part(head, 'about').title = line ? lineWhy(line) : '';
      head.toggleAttribute('data-line', !!line); // its evidence takes two lines: see styles/app.css
      const state = part(head, 'state');
      set(state, bare ? say('interference?') : open ? say('on air') : say('quiet'));
      state.className = `ml-auto shrink-0 min-w-24 whitespace-nowrap text-center text-xs font-medium px-2.5 py-0.5 rounded-sm ${tones[bare ? 'yellow' : open ? 'green' : 'gray']}`;
      own.set({ duty: near ? `${Math.round(near.duty * 100)} %` : '–', heard: near && near.open ? say('now') : near && near.last ? ago(now - near.last, say) : '–' });
      const [call] = split(log).air;
      to = call ? call.hz : 0;
      last.disabled = !call;
      set(part(last, 'who'), call ? (call.name ? `${word(call.name)} · ${mhz(call.hz)}` : mhz(call.hz)) : say('nobody yet'));
      set(part(last, 'when'), !call ? '' : call.to ? ago(now - call.to, say) : say('on air'));
    } };
  } };
})();

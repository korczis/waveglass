// The traffic card, for a band with nothing to hear: how many transmit now, who is on the air most,
// and how much of the band is taken.
(function () {
  const { mhz, node, set, part, facts, ago } = window.WaveglassPanelKit;
  const MINUTE = 60000;
  /** The channel most on the air, the stronger of two alike; nobody where none was. */
  const busiest = (channels) => channels.filter((c) => c.duty > 0).sort((a, b) => b.duty - a.duty || b.snr - a.snr)[0];
  window.WaveglassCards.traffic = { busiest, make({ root, say, word, listen, split }) {
    const head = node(`<div><p class="flex items-baseline gap-2 h-8"><span data-count class="min-w-[2ch] text-2xl font-bold tabular-nums tracking-tight text-heading"></span><span data-label class="truncate text-sm text-body"></span></p>
      <button type="button" class="flex w-full min-h-11 items-center gap-2 text-left text-sm rounded-base hover:bg-neutral-tertiary-medium lg:min-h-7"><span data-busy class="shrink-0 text-body"></span><span data-who class="min-w-0 truncate font-medium text-fg-brand"></span><span data-duty class="ml-auto shrink-0 w-12 text-right tabular-nums text-body"></span></button></div>`);
    const own = facts({ rate: say('Bursts a minute'), last: say('Last heard'), top: say('Strongest'), use: say('Band in use') }, { long: true });
    root.append(head, own.root);
    set(part(head, 'busy'), say('Busiest'));
    let to = 0;
    head.querySelector('button').addEventListener('click', () => { if (to) listen(to); });
    return { paint({ channels, log: all, pulse, now }) {
      const { air, lines: bare } = split(channels);
      const log = split(all).air;
      const open = air.filter((c) => c.open);
      const heard = busiest(air);
      set(part(head, 'count'), String(open.length));
      const left = bare.filter((c) => c.open).length;
      set(part(head, 'label'), left ? say('on air now; {1} more look like interference', left) : say('on air now'));
      to = heard ? heard.hz : 0;
      head.querySelector('button').disabled = !heard;
      set(part(head, 'who'), !heard ? say('nobody yet') : heard.name ? `${word(heard.name)} · ${mhz(heard.hz)}` : mhz(heard.hz));
      set(part(head, 'duty'), heard ? `${Math.round(heard.duty * 100)} %` : '');
      const call = log[0];
      own.set({ rate: String(log.filter((e) => e.from > now - MINUTE).length), last: !call ? '–' : call.to ? ago(now - call.to, say) : say('now'),
        top: log.length ? `+${Math.round(Math.max(...log.map((e) => e.snr)))} dB` : '–', use: pulse.length ? `${Math.round(pulse[pulse.length - 1] * 100)} %` : '–' });
    } };
  } };
})();

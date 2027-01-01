// The last call: who was heard last in the band and when, one click away.
(function () {
  const { mhz, node, set, part, ago } = window.WaveglassPanelKit;
  window.WaveglassCards['last-call'] = { make({ root, say, word, listen }) {
    const call = node(`<button type="button" class="block w-full min-h-11 rounded-base text-left hover:bg-neutral-tertiary-medium">
      <span data-who class="block truncate text-2xl font-bold tracking-tight text-heading"></span>
      <span data-when class="block text-sm tabular-nums text-body"></span></button>`);
    root.append(call);
    let to = 0;
    call.addEventListener('click', () => listen(to));
    return { paint({ log, now }) {
      const last = log[0];
      call.disabled = !last;
      to = last ? last.hz : 0;
      set(part(call, 'who'), !last ? say('nobody yet') : last.name ? `${word(last.name)} · ${mhz(last.hz)}` : mhz(last.hz));
      set(part(call, 'when'), !last ? say('waiting for a call') : last.to ? ago(now - last.to, say) : say('on air'));
    } };
  } };
})();

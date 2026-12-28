// The timeline: one line for each channel that was heard, the last two minutes from left to right.
(function () {
  const { mhz, keyed, set, part, node, BUTTON } = window.WaveglassPanelKit;
  const { WINDOW_MS } = window.WaveglassActivity;
  const LEAST = 2; // pixels: the shortest burst is seen, and one that begins now as well
  /** Where a transmission stands on a line `w` pixels wide that ends now: [left, width]. */
  function span(e, now, w) {
    const x = (t) => (1 - (now - t) / WINDOW_MS) * w;
    const left = Math.max(0, Math.min(w - LEAST, x(e.from)));
    return [left, Math.max(LEAST, x(e.to || now) - left)];
  }
  window.WaveglassPanels.activity = { title: (say) => say('Activity'), span, make({ root, say, word, name, listen, tokens, lineAt, lineWords, lineWhy }) {
    const list = node('<ul class="space-y-0.5"></ul>');
    const axis = node('<p class="flex justify-between mt-1 text-xs text-body"><span></span><span></span></p>');
    axis.firstChild.textContent = say('2 min ago');
    axis.lastChild.textContent = say('now');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    empty.textContent = say('Nothing has transmitted here yet. Every channel that does gets a line.');
    root.append(list, axis, empty);
    const paintRows = keyed(list, (c) => {
      const li = node(`<li><button type="button" class="block w-full min-h-11 px-2 py-1 ${BUTTON}">
        <span class="flex items-baseline gap-2 text-xs"><span data-name class="flex-1 min-w-0 truncate font-semibold text-heading"></span><span data-duty class="shrink-0 tabular-nums text-body"></span></span>
        <canvas class="block w-full h-3 mt-1 rounded-sm bg-neutral-quaternary" aria-hidden="true"></canvas></button></li>`);
      li.firstChild.addEventListener('click', () => listen(c.hz));
      return li;
    });
    function strip(canvas, events, now, bare) {
      const w = Math.round(canvas.clientWidth * devicePixelRatio);
      if (canvas.width !== w) { canvas.width = w; canvas.height = 12; }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, 12);
      ctx.fillStyle = bare ? tokens().muted : tokens().series;
      for (const e of events) { const [left, wide] = span(e, now, w); ctx.fillRect(left, 0, wide, 12); }
    }
    return { paint({ channels, log, dial, now }) {
      const recent = log.filter((e) => (e.to || now) > now - WINDOW_MS);
      const heard = channels.filter((c) => recent.some((e) => e.hz === c.hz));
      empty.classList.toggle('hidden', heard.length > 0);
      axis.classList.toggle('hidden', heard.length === 0);
      paintRows(heard, (c) => c.hz, (li, c) => {
        const called = c.name ? word(c.name) : name(c.hz);
        set(part(li, 'name'), called ? `${called} · ${mhz(c.hz)}` : mhz(c.hz));
        const line = lineAt(c); // a steady line of an even row is there all the time, but nobody is on the air
        const bare = !!line && !line.coarse;
        set(part(li, 'duty'), bare ? lineWords(line) : say('{1} % on air', Math.round(c.duty * 100)));
        part(li, 'duty').classList.toggle('text-fg-warning', bare);
        li.firstChild.title = line ? lineWhy(line) : '';
        li.firstChild.setAttribute('aria-pressed', String(c.hz === dial));
        strip(li.querySelector('canvas'), recent.filter((e) => e.hz === c.hz), now, bare);
      });
    } };
  } };
})();

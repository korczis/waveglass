// The points of a digital signal: one dot a symbol, over the places its modulation uses. The panel comes with
// a receiver that gives points and stands first while it runs; what it draws is also said in words.
(function () {
  const { node, set, part, facts } = window.WaveglassPanelKit;
  /** Where `x` thousandths stand in a drawing `w` wide that shows `reach` of them either side: never outside
   *  it (proofs/Waveglass/Symbols.lean). */
  const place = (w, reach, x) => Math.max(0, Math.min(w, Math.floor((w * (x + reach)) / (2 * reach))));
  /** How much of the plane is shown: a third more than the farthest place. */
  const reachOf = (table) => Math.max(1000, ...table.flat().map(Math.abs)) * 4 / 3;
  const signed = (v) => (v > 0 ? '+' : '') + v;

  window.WaveglassPanels.constellation = { title: (say) => say('Constellation'), place, reachOf, make({ root, say, word, tokens, tones, receiver }) {
    const box = node(`<div tabindex="0" role="group" aria-label="${say('Constellation')}" class="@container rounded-base focus:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:h-full lg:overflow-y-auto"><div class="flex flex-col gap-3 @lg:flex-row">
      <canvas role="img" class="order-2 block w-full max-w-80 shrink-0 aspect-square mx-auto rounded-base bg-neutral-secondary-soft lg:max-w-52 @lg:order-none @lg:mx-0 @lg:w-1/2"></canvas>
      <div class="contents @lg:block @lg:min-w-0 @lg:flex-1"><div class="order-1">
        <p class="flex flex-wrap items-center gap-2"><span data-state role="status"></span><span data-name class="text-sm font-medium text-heading"></span></p>
        <p data-reading class="mt-1 text-sm text-heading"></p>
        <p data-rate class="mt-1 text-sm text-body"></p></div>
        <div data-more class="order-3 min-w-0">
        <div data-advice class="mt-2 text-sm text-body"><p data-try class="font-medium text-heading"></p><ul class="mt-1 ps-5 list-disc space-y-1"></ul></div>
        <p data-silent class="mt-2 text-sm text-body"></p>
        <p data-how class="mt-2 text-xs text-body"></p>
        </div></div></div></div>`);
    const canvas = box.querySelector('canvas');
    const own = facts({ rate: say('Symbol rate'), evm: say('Error (EVM)'), carrier: say('Carrier offset'), level: say('Level') }, { id: 'symbols', long: true });
    part(box, 'more').prepend(own.root);
    set(part(box, 'try'), say('What to try'));
    box.querySelector('ul').append(...[
      say('Set the symbol rate to the sender\'s, as exactly as you know it: at best the receiver finds 0.15 per cent off by itself.'),
      say('Put the dial in the middle of the signal.'),
      say('Try another roll-off, then a wider carrier loop.'),
      say('Try another modulation: each has its own places.'),
    ].map((text) => { const li = document.createElement('li'); li.textContent = text; return li; }));
    // the lock is decided by the error alone, and points at a wrong rate can lie near their places: test/dsp.test.mjs
    set(part(box, 'rate'), say('The receiver can say locked at a wrong symbol rate too, so the rate has to be known.'));
    set(part(box, 'silent'), say('This receiver gives points and no sound, and it does not read the message.'));
    set(part(box, 'how'), say('Each dot is one symbol: how far it lies from the middle is its strength, which way it lies is its phase. The rings are the places the modulation uses. A cloud around each ring is noise; dots all over the plane mean that the receiver has not found the symbols.'));
    root.append(box);

    function draw(points, table) {
      const px = devicePixelRatio;
      const w = Math.max(1, Math.round(canvas.clientWidth * px));
      if (canvas.width !== w || canvas.height !== w) { canvas.width = w; canvas.height = w; }
      const ctx = canvas.getContext('2d');
      const { series, muted, grid } = tokens();
      const reach = reachOf(table);
      const at = (i, q) => [place(w, reach, Math.round(i)), w - place(w, reach, Math.round(q))];
      const ring = ([x, y], r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); };
      ctx.clearRect(0, 0, w, w);
      ctx.lineWidth = px;
      ctx.strokeStyle = grid;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, w); ctx.moveTo(0, w / 2); ctx.lineTo(w, w / 2);
      ctx.stroke();
      ctx.fillStyle = series;
      for (let k = 0; k < points.length; k += 2) {
        ctx.globalAlpha = 0.25 + (0.75 * k) / points.length; // the newest are the darkest
        ring(at(points[k] * 1000, points[k + 1] * 1000), 2 * px);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = muted;
      for (const [i, q] of table) { ring(at(i, q), 6 * px); ctx.stroke(); }
    }
    return { paint({ frame }) {
      const { table = [], label } = receiver();
      const channel = frame.channel;
      const s = channel && channel.symbols;
      const locked = !!s && s.locked;
      const state = part(box, 'state');
      set(state, !s ? say('nothing received yet') : locked ? say('locked') : say('not locked'));
      state.className = `whitespace-nowrap text-xs font-medium px-2.5 py-0.5 rounded-sm ${tones[locked ? 'green' : 'gray']}`;
      set(part(box, 'name'), word(label));
      const many = s ? s.points.length / 2 : 0;
      const error = s && s.evm !== null ? (s.evm * 100).toFixed(1) : null;
      set(part(box, 'reading'), !s ? say('Put the dial on a digital signal: its points appear here.')
        : locked && error !== null ? say('{1} dots stand around the {2} places, {3} % away from them on average.', many, table.length, error)
          : say('{1} dots, and no pattern the receiver can hold.', many));
      part(box, 'rate').classList.toggle('hidden', !locked);
      part(box, 'advice').classList.toggle('hidden', locked);
      // a rate and an offset are worth something only while the loops hold
      own.set({ rate: locked ? `${s.rate.toFixed(0)} Bd` : '–', evm: locked && error !== null ? `${error} %` : '–',
        carrier: locked && s.carrier !== null ? `${signed(Math.round(s.carrier))} Hz` : '–', level: s && channel.db !== null ? `${channel.db.toFixed(1)} dBFS` : '–' });
      const text = `${say('Constellation')}: ${word(label)}. ${locked ? say('locked') : say('not locked')}`;
      if (canvas.getAttribute('aria-label') !== text) canvas.setAttribute('aria-label', text);
      draw(s ? s.points : [], table);
    } };
  } };
})();

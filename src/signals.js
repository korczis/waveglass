// The signals in view, one row each: the station's name first when it has one, its frequency and
// genre under it, its level at the end. Rows are kept by frequency and changed in place, so ten
// frames a second neither move a row under the pointer nor take the keyboard's focus from it.
(function () {
  const ROW = `<button type="button" class="flex flex-1 min-w-0 min-h-12 items-center gap-3 px-2 py-1 text-left rounded-base hover:bg-neutral-tertiary-medium aria-pressed:bg-brand-softer aria-pressed:inset-ring aria-pressed:inset-ring-brand">
      <span class="flex-1 min-w-0"><span data-first class="block truncate text-sm font-semibold text-heading"></span><span data-second class="block truncate text-xs tabular-nums text-body"></span></span>
      <span class="w-14 shrink-0 text-right"><span data-level class="block text-xs tabular-nums text-body"></span>
        <span class="block w-full h-1 mt-1 bg-neutral-quaternary rounded-full"><span data-bar class="block h-1 rounded-full bg-brand"></span></span></span></button><span data-page class="contents"></span>`;
  const FULL_DB = 50; // the bar's full length

  /** The strongest level between two frequencies, in dBFS, or null outside the frame. With `spike`,
   *  the bin at the centre and its neighbours are the converter's own (native/spectrum.rs peaks() skips
   *  the same three), so they count only when the channel holds nothing else. */
  function level(frame, from, to, spike) {
    const lo = frame.freq - frame.rate / 2;
    const bin = frame.rate / frame.bins;
    const a = Math.floor((from - lo) / bin);
    const b = Math.ceil((to - lo) / bin);
    if (b < 0 || a >= frame.bins) return null;
    const dc = Math.floor(frame.bins / 2);
    let best = null;
    let own = -200;
    for (let i = Math.max(0, a); i <= Math.min(frame.bins - 1, b); i++) {
      if (spike && Math.abs(i - dc) <= 1) own = Math.max(own, frame.db[i]);
      else best = Math.max(best === null ? -200 : best, frame.db[i]);
    }
    return best === null ? own : best;
  }

  /** The level and its distance from the noise in the same width, as the receiver of a channel reads them: what a
   *  sideband's meter shows, as the spectrum's bins do not end at the dial. Null without such a reading. */
  function heard(frame, width) {
    const c = frame.channel;
    if (!c || typeof c.db !== 'number' || c.bandwidth !== width) return null;
    return { level: c.db, snr: Math.max(0, c.db - globalThis.WaveglassFloor.noise(frame, frame.listen) - 10 * Math.log10(width)) };
  }

  window.WaveglassSignals = ({ list, tally, empty, reading, page, genre, name, line }) => {
    const rows = new Map();
    const held = window.WaveglassPanelKit.hold(list);
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    function row(hz) {
      const li = document.createElement('li');
      li.className = 'flex items-center gap-1';
      li.innerHTML = ROW;
      const part = (k) => li.querySelector(`[data-${k}]`);
      const r = { li, hz, button: li.querySelector('button'), first: part('first'), second: part('second'), level: part('level'), bar: part('bar'), page: part('page'), html: '' };
      r.button.dataset.listen = String(hz);
      return r;
    }
    function paint(all, dial, settled) {
      tally(all);
      const still = held() && rows.size > 0;
      const signals = still ? all.filter((s) => rows.has(s.hz)) : all;
      for (const [hz, r] of rows) if (!still && !signals.some((s) => s.hz === hz)) { r.li.remove(); rows.delete(hz); }
      if (still && !signals.length) return;
      if (!signals.length) {
        if (!list.querySelector('[data-empty]')) list.innerHTML = '<li data-empty class="px-2 py-2 text-sm text-body"></li>';
        set(list.firstChild, settled ? empty : reading);
        return;
      }
      if (!rows.size) list.textContent = '';
      let before = null;
      for (const s of signals) {
        let r = rows.get(s.hz);
        if (!r) {
          r = row(s.hz);
          rows.set(s.hz, r);
          if (before) before.after(r.li); else list.prepend(r.li);
        }
        before = r.li;
        const mhz = (s.hz / 1e6).toFixed(3);
        const called = name(s.hz);
        set(r.first, called || mhz);
        const note = line(s);
        set(r.second, [called && `${mhz} MHz`, note && note.words, s.station && genre(s.station.pty), s.station && s.station.rt].filter(Boolean).join(' · '));
        r.button.title = note ? note.why : (s.station && s.station.rt) || '';
        set(r.level, `+${s.level} dB`);
        r.button.classList.toggle('opacity-60', !s.live); // heard a moment ago
        r.bar.style.width = `${Math.min(100, (s.level / FULL_DB) * 100).toFixed(0)}%`;
        r.button.setAttribute('aria-pressed', String(s.hz === dial));
        const html = page(s.hz);
        if (html !== r.html) { r.html = html; r.page.innerHTML = html; }
      }
    }
    return { paint };
  };
  window.WaveglassSignals.level = level;
  window.WaveglassSignals.heard = heard;
})();

// The tuning bar: the signal before and after, the scan, and the band's presets as one row. The
// presets are the stations you kept in this band and the channels its plan gives a job.
(function () {
  const { set, mhz } = window.WaveglassPanelKit;
  const KEYS = 9; // Shift+1 to Shift+9
  window.WaveglassTuner = ({ $, say, word, esc, kept, tune, retune, recall, seek, hear, onScan }) => {
    const scan = window.WaveglassScanner.create();
    let band = null;
    let presets = [];
    let drawn = '';
    let silent = false; // a scan just begun: its first station is heard, and until then the dial is the scan's alone
    function paintScan() {
      const s = scan.state();
      $('btn-scan').setAttribute('aria-pressed', String(s.on));
      set($('scan-label'), s.on ? say('Stop scan') : say('Scan'));
      $('btn-skip').classList.toggle('invisible', !s.hz);
      set($('scan-state'), !s.on ? '' : s.hz ? say('on {1}', mhz(s.hz)) : say('looking…'));
      onScan(s);
      if (silent && s.hz) { silent = false; hear(band); }
    }
    function toggle() {
      if (scan.state().on) scan.stop();
      else if (band) { scan.start(band); silent = true; }
      paintScan();
    }
    function go(i) {
      const p = presets[i];
      if (p) { if (p.kept) recall(p.kept); else tune(p.hz); }
    }
    $('btn-scan').addEventListener('click', toggle);
    $('btn-skip').addEventListener('click', () => scan.skip());
    $('seek-down').addEventListener('click', () => seek(-1));
    $('seek-up').addEventListener('click', () => seek(1));
    $('presets').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(Number(b.dataset.preset)); });
    /** Once a frame. */
    function frame(view) {
      if (band !== view.band) { band = view.band; if (scan.state().on) scan.stop(); }
      const was = JSON.stringify(scan.state());
      const move = scan.step(view);
      if (move) { if (move.freq) retune(move); else tune(move.listen); }
      if (JSON.stringify(scan.state()) !== was) paintScan();
      presets = [...kept(band).map((m) => ({ hz: m.hz, name: m.name || mhz(m.hz), about: say('Kept by you'), kept: m })),
        ...band.plan.filter((c) => c.about).map((c) => ({ hz: Math.round(c.mhz * 1e6), name: word(c.name), about: word(c.about) }))]
        .filter((p, i, all) => all.findIndex((q) => q.hz === p.hz) === i);
      const now = JSON.stringify([band.id, presets]);
      if (now !== drawn) {
        drawn = now;
        $('presets').innerHTML = presets.map((p, i) => `<li class="shrink-0"><button type="button" data-preset="${i}" data-hz="${p.hz}" title="${esc(p.about)}${i < KEYS ? ` (Shift+${i + 1})` : ''}"
          class="inline-flex min-h-11 items-center gap-1.5 px-3 text-xs whitespace-nowrap text-heading bg-neutral-primary-soft border border-default-medium rounded-base hover:bg-neutral-tertiary-medium aria-pressed:bg-brand-softer aria-pressed:border-brand lg:min-h-8">
          <span class="font-semibold">${esc(p.name)}</span><span class="tabular-nums text-body">${mhz(p.hz)}</span></button></li>`).join('')
          || `<li class="line-clamp-2 text-xs leading-5 text-body">${esc(say('Keep a station with the star or S: it gets a button here.'))}</li>`;
      }
      for (const b of $('presets').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.hz) === view.dial));
    }
    return { frame, toggle, go, state: scan.state };
  };
})();

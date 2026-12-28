// The view of a band: its panels as tabs, composed from src/panels/ by what the band's script says
// (bands/<id>.rhai). A frequency outside every band gets the view of a band without a plan.
(function () {
  const PAINT_MS = 300; // panels are read, not watched; a panel that counts frames still sees each

  window.WaveglassBandView = ({ $, board, say, word, tools }) => {
    const act = window.WaveglassActivity.create();
    const tabs = $('band-tabs');
    const body = $('band-panels');
    let band = null;
    let shown = '';
    let open = null;       // the kind of the open panel
    let made = new Map();  // kind -> { root, panel }
    let painted = 0;
    let card = null;       // { kind, panel }: the card beside the dial

    function pick(kind, focus) {
      open = kind;
      painted = 0;
      for (const b of tabs.children) {
        const on = b.dataset.panel === kind;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      }
      for (const [k, m] of made) m.root.classList.toggle('hidden', k !== kind);
      if (made.has(kind)) return;
      const root = document.createElement('div');
      root.id = `panel-${kind}`;
      root.className = 'lg:h-full';
      root.setAttribute('role', 'tabpanel');
      root.setAttribute('aria-labelledby', `tab-${kind}`);
      body.append(root);
      made.set(kind, { root, panel: window.WaveglassPanels[kind].make({ root, say, word, board, ...tools }) });
    }
    /** The reader's own choice, the only one that is remembered: a band that came by itself writes nothing. */
    function choose(kind, focus) {
      if (band.id) board.set('panels', { ...board.get('panels'), [band.id]: kind });
      pick(kind, focus);
    }
    function show(next) {
      const text = JSON.stringify(next); // the editor changes a band in place, so its text is compared
      if (text === shown) return;
      shown = text;
      const keep = band && next.panels.includes(open) && band.id === next.id;
      band = next;
      $('band-title').textContent = word(band.label);
      if (!card || card.kind !== band.card) {
        $('now-playing').textContent = '';
        card = { kind: band.card, panel: window.WaveglassCards[band.card].make({ root: $('now-playing'), say, word, ...tools }) };
      }
      $('btn-band-edit').textContent = band.id ? say('Edit this view') : say('Write a module');
      for (const { panel } of made.values()) if (panel.destroy) panel.destroy();
      body.textContent = '';
      made = new Map();
      tabs.innerHTML = band.panels.map((k) => `<button type="button" role="tab" id="tab-${k}" data-panel="${k}" aria-controls="panel-${k}"
        class="inline-flex min-h-11 items-center px-2 text-sm font-medium text-body border-b-2 border-transparent whitespace-nowrap hover:text-heading aria-selected:text-fg-brand aria-selected:border-brand lg:min-h-9">${window.WaveglassPanels[k].title(say)}</button>`).join('');
      const kept = board.get('panels')[band.id];
      pick(keep ? open : band.panels.includes(kept) ? kept : band.panels[0]);
    }
    tabs.addEventListener('click', (e) => { const b = e.target.closest('[role="tab"]'); if (b) choose(b.dataset.panel); });
    tabs.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation(); // the page's own arrows move the dial
      const i = band.panels.indexOf(open) + step;
      choose(band.panels[(i + band.panels.length) % band.panels.length], true);
    });
    /** Opens a panel of the band, or the next one. */
    const go = (kind) => choose(band.panels.includes(kind) ? kind : band.panels[(band.panels.indexOf(open) + 1) % band.panels.length]);
    /** Once a frame. */
    function frame(f, signals, dial, settled) {
      act.read(f, band, signals);
      for (const { panel } of made.values()) if (panel.read) panel.read(f);
      const now = Date.now();
      if (now - painted < PAINT_MS) return;
      painted = now;
      made.get(open).panel.paint({ frame: f, band, signals, channels: act.channels(), log: act.log(), dial, now, settled });
    }
    /** The card, at the pace the page's words change; `more` is what the receiver says. */
    const dialCard = (more) => card.panel.paint({ band, channels: act.channels(), log: act.log(), pulse: act.pulse(), now: Date.now(), ...more });
    return { show, go, frame, dialCard, band: () => band, open: () => open, activity: act };
  };
})();

// The rail: one button for each pane of the sidebar, one pane open at a time. From lg up it stands
// at the left edge and the open pane's own button folds the pane away; on a phone it is the bar at
// the bottom and the pane is Flowbite's drawer over the page. Each pane keeps its scroll.
(function () {
  const OPEN = 'waveglass.pane';
  const FOLDED = 'waveglass.pane.folded';
  window.WaveglassRail = ({ $, wide, drawer, resize }) => {
    const buttons = [...document.querySelectorAll('#rail [data-pane-open]')];
    const panes = [...document.querySelectorAll('#sidebar [data-pane]')];
    const kinds = buttons.map((b) => b.dataset.paneOpen);
    const folded = () => document.documentElement.classList.contains('pane-folded');
    let open = kinds.includes(localStorage.getItem(OPEN)) ? localStorage.getItem(OPEN) : kinds[0];
    function paint() {
      const seen = wide.matches ? !folded() : !!drawer() && drawer().isVisible();
      for (const p of panes) p.classList.toggle('hidden', p.dataset.pane !== open);
      for (const b of buttons) b.setAttribute('aria-expanded', String(seen && b.dataset.paneOpen === open));
    }
    function fold(on) {
      document.documentElement.classList.toggle('pane-folded', on);
      localStorage.setItem(FOLDED, on ? '1' : '0');
      resize(); // once, at the end: the pane does not slide
    }
    /** Brings a pane in view, wherever the page stands. */
    function show(kind) {
      open = kind;
      localStorage.setItem(OPEN, kind);
      if (wide.matches) { if (folded()) fold(false); } else if (drawer() && !drawer().isVisible()) drawer().show();
      paint();
    }
    function press(kind) {
      const seen = buttons.find((b) => b.dataset.paneOpen === kind).getAttribute('aria-expanded') === 'true';
      if (!seen) return show(kind);
      if (wide.matches) fold(true); else drawer().hide();
      return paint();
    }
    $('rail').addEventListener('click', (e) => { const b = e.target.closest('[data-pane-open]'); if (b) press(b.dataset.paneOpen); });
    paint();
    return { show, press, paint, open: () => open };
  };
})();

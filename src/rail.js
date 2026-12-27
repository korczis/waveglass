// The rail: one button for each pane of the sidebar, one pane open at a time. From lg up it stands
// at the left edge and the open pane's own button folds the pane away; on a phone it is the bar at
// the bottom and the pane is Flowbite's drawer over the page, with the sidebar's foot after the
// pane's last line, so it takes no room from the rows. In the FM view, which has no sidebar, the
// foot is the page's last row. Each pane keeps its scroll.
(function () {
  window.WaveglassRail = ({ $, board, wide, drawer, resize }) => {
    const buttons = [...document.querySelectorAll('#rail [data-pane-open]')];
    const panes = [...document.querySelectorAll('#sidebar [data-pane]')];
    const foot = document.querySelector('footer');
    const kinds = buttons.map((b) => b.dataset.paneOpen);
    const folded = () => document.documentElement.classList.contains('pane-folded');
    let open = kinds.includes(board.get('pane')) ? board.get('pane') : kinds[0];
    function paint() {
      const desk = document.documentElement.classList.contains('fm-desk');
      const seen = wide.matches ? !folded() && !desk : !!drawer() && drawer().isVisible();
      for (const p of panes) p.classList.toggle('hidden', p.dataset.pane !== open);
      // in the FM view there is no sidebar to stand in: the foot is the page's last row
      const under = wide.matches ? $(desk ? 'main-content' : 'sidebar') : panes.find((p) => p.dataset.pane === open);
      if (foot.parentElement !== under) under.append(foot);
      for (const b of buttons) b.setAttribute('aria-expanded', String(seen && b.dataset.paneOpen === open));
    }
    function fold(on) {
      document.documentElement.classList.toggle('pane-folded', on);
      board.set('folded', on);
      resize(); // once, at the end: the pane does not slide
    }
    /** Brings a pane in view, wherever the page stands. */
    function show(kind) {
      if (document.documentElement.classList.contains('fm-desk')) board.set('fmDesk', false);
      open = kind;
      board.set('pane', kind);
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

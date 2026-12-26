// The tips: what a control does, said where it stands. A control writes its words once, as its
// title; this shows them on a hover and, which a browser's own tooltip never does, when the keyboard
// comes to it. It is one element for the whole page, so a control that comes later needs nothing.
(function () {
  const WAIT_MS = 350; // a pointer that only passes by opens nothing
  const LEAVE_MS = 150; // time to reach the tip itself
  const GAP = 8;
  const tip = document.createElement('div');
  tip.id = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual'); // the top layer: over a sheet, a dialog and the full screen
  tip.className = 'fixed m-0 max-w-xs px-3 py-2 text-sm font-medium text-white bg-dark border border-default-medium rounded-base shadow-xs';
  document.body.append(tip);
  let owner = null;
  let words = '';
  let described = null;
  let timer = 0;
  let focused = 0; // its own: the pointer that lies still under a closing tip says so, and that is no answer to a key

  /** Under its control, or over it where there is no room; never past an edge of the window. */
  function place() {
    const at = owner.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = tip;
    const under = at.bottom + GAP;
    tip.style.top = `${under + h > innerHeight ? Math.max(GAP, at.top - GAP - h) : under}px`;
    tip.style.left = `${Math.max(GAP, Math.min(innerWidth - w - GAP, at.left + at.width / 2 - w / 2))}px`;
  }
  function hide() {
    clearTimeout(timer);
    clearTimeout(focused);
    if (!owner) return;
    tip.hidePopover();
    // a script may have said something new meanwhile: its words stand
    if (!owner.hasAttribute('title')) owner.setAttribute('title', words);
    if (described === null) owner.removeAttribute('aria-describedby');
    else owner.setAttribute('aria-describedby', described);
    owner = null;
  }
  function show(el) {
    if (owner === el) return;
    hide();
    if (!el.isConnected || !el.title) return;
    owner = el;
    words = el.title;
    described = el.getAttribute('aria-describedby');
    el.removeAttribute('title'); // or the browser shows its own beside this one
    el.setAttribute('aria-describedby', described === null ? 'tip' : `${described} tip`);
    tip.textContent = words;
    tip.showPopover();
    place();
  }
  const told = (e) => (e.target.closest ? e.target.closest('[title]') : null);

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    clearTimeout(timer);
    if (tip.contains(e.target) || (owner && owner.contains(e.target))) return; // it can be read and copied
    const el = told(e);
    timer = el ? setTimeout(show, WAIT_MS, el) : setTimeout(hide, LEAVE_MS);
  });
  document.addEventListener('focusin', (e) => {
    const el = told(e);
    hide();
    // a menu that closes gives the focus back while it still closes, and no popover opens inside that
    if (el && e.target.matches(':focus-visible')) focused = setTimeout(show, 0, el);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  // only what carries the control away: a list that scrolls elsewhere is no reason
  addEventListener('scroll', (e) => { if (owner && e.target.contains(owner)) hide(); }, { capture: true, passive: true });
  addEventListener('resize', hide);
})();

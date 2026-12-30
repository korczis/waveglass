// Moving along the band: the wheel, a trackpad, a drag of the spectrum or the waterfall and the
// , and . keys carry the view with them, and the radio is tuned after it. The arithmetic is along(),
// in whole Hz, as proofs/Waveglass/Pan.lean states and proves it; the rest is the gesture.
(function (g) {
  const DRAG_PX = 5; // less is a click, which listens there
  const LINE_PX = 33; // a wheel that counts in lines

  /** How far from the centre a channel may lie: 45 % of the rate, and its widest filter (190 kHz to where it
   *  stops, native/receiver.rs IQ_STOP) must still fit in the band. A receiver asked for more is refused. */
  const reach = (rate) => Math.min(Math.floor((rate * 9) / 20), Math.floor(rate / 2) - 190000);

  /** The centre from which `listen` is received: the one asked for, or the nearest that reaches it. A tune
   *  says both, so it holds wherever the radio went since this page last heard from it. */
  const placed = ({ freq, listen, rate, lo, hi }) => {
    const far = reach(rate);
    return Math.max(lo, Math.min(hi, Math.max(listen - far, Math.min(listen + far, freq))));
  };

  /** The station that is left when only the centre goes to `freq`: the same while it is reached, else none. */
  const kept = ({ freq, listen, rate }) => (listen && Math.abs(listen - freq) <= reach(rate) ? listen : 0);

  /** The centre for a station picked in the view, so that the picture stays under the pointer: where the radio
   *  is, unless the receiver does not reach the station from there or the radio's own spike lies on it. Then it
   *  moves by the least that will do. A station outside the view gets a view of its own, `beside` its centre. */
  function centred({ listen, freq, rate, guard, beside, lo, hi }) {
    const far = reach(rate);
    const off = listen - freq;
    const up = (x) => Math.ceil(x / 1000) * 1000;
    const down = (x) => Math.floor(x / 1000) * 1000;
    let to = freq;
    if (Math.abs(off) > rate / 2) to = down(listen - Math.min(beside, far));
    else if (off > far) to = up(listen - far);
    else if (-off > far) to = down(listen + far);
    else if (Math.abs(off) < guard) {
      const [below, above] = [down(listen - guard), up(listen + guard)];
      to = (off < 0 && above <= hi) || below < lo ? above : below;
    }
    return placed({ freq: to, listen, rate, lo, hi });
  }

  /** What a click at `hz` means: the signal under the pointer, up to `near` Hz away, else the tuning grid.
   *  A channel may be narrower than a pixel, and one pixel beside a signal is still that signal. */
  function aimed({ hz, near, signals, grid }) {
    let best = null;
    for (const s of signals) if (Math.abs(s - hz) <= near && (best === null || Math.abs(s - hz) < Math.abs(best - hz))) best = s;
    return best === null ? grid(hz) : best;
  }

  /** Where the radio goes when the view's centre goes to `centre`: { view, freq, listen }. The station
   *  stays as long as the receiver reaches it; then it is taken along,
   *  on the tuning grid, by the edge. `guard` keeps it off the radio's own spike at the centre: the
   *  radio goes past it the way the view moves (`dir`), while the view itself moves on evenly. */
  function along({ centre, rate, listen, lo, hi, step, from = 0, guard, dir }) {
    const within = (x) => Math.max(lo, Math.min(hi, x));
    const view = within(Math.round(centre / 1000) * 1000);
    if (!listen) return { view, freq: view, listen: 0 };
    const far = reach(rate);
    let freq = view;
    if (Math.abs(view - listen) < guard) freq = within(listen + (dir < 0 ? -guard : guard));
    let at = listen;
    if (freq - at > far) at = Math.ceil((freq - far - from) / step) * step + from;
    else if (at - freq > far) at = Math.floor((freq + far - from) / step) * step + from;
    return { view, freq, listen: within(at) };
  }

  /** Splits a move of `share` of the span between a zoomed window [start, end] (%) and the radio. */
  function inZoom([start, end], share) {
    const by = Math.max(-start, Math.min(100 - end, share * 100));
    return { zoom: [start + by, end + by], rest: share - by / 100 };
  }

  /** Sends the newest of what it is given, one at a time and `gap` ms apart. */
  function paced(send, gap) {
    let next = null;
    let busy = false;
    const go = async (what) => {
      next = what;
      if (busy) return;
      busy = true;
      try {
        while (next) {
          const now = next;
          next = null;
          await send(now);
          await new Promise((r) => { setTimeout(r, gap); });
        }
      } finally { busy = false; }
    };
    return { go, busy: () => busy };
  }

  /** The gestures over `surfaces`. onMove(px) is called at most once a frame, px > 0 toward higher
   *  frequencies; `grabbed(ev)` says that something else takes this press; `scrolls()` that the page
   *  itself scrolls, and an upright wheel is the page's. */
  function gestures({ surfaces, onMove, grabbed, scrolls }) {
    let drag = null;
    let px = 0;
    let asked = false;
    const move = (by) => {
      px += by;
      if (asked) return;
      asked = true;
      g.requestAnimationFrame(() => { asked = false; const all = px; px = 0; if (all) onMove(all); });
    };
    for (const el of surfaces) {
      el.addEventListener('wheel', (ev) => {
        if (ev.ctrlKey || ev.metaKey) return; // the zoom's
        const sideways = Math.abs(ev.deltaX) > Math.abs(ev.deltaY);
        if (!sideways && scrolls()) return;
        ev.preventDefault();
        // up is higher, as over the dial
        move((sideways ? ev.deltaX : -ev.deltaY) * (ev.deltaMode ? LINE_PX : 1));
      }, { passive: false, capture: true }); // before the chart, which keeps a wheel to itself
      el.addEventListener('pointerdown', (ev) => {
        // a second finger is a pinch, not a drag
        drag = ev.isPrimary && !ev.button && !grabbed(ev) ? { x: ev.clientX, on: false } : null;
      });
    }
    g.addEventListener('pointermove', (ev) => {
      if (!drag || !ev.isPrimary) return;
      if (!drag.on && Math.abs(ev.clientX - drag.x) < DRAG_PX) return;
      drag.on = true;
      move(drag.x - ev.clientX);
      drag.x = ev.clientX;
    });
    for (const end of ['pointerup', 'pointercancel']) g.addEventListener(end, () => { drag = null; });
    return { held: () => !!(drag && drag.on) };
  }

  /** Calls onPress(what) for every press that ends where it began. `meant(x, y)`, from the corner of `el`, says
   *  what it means and is asked when it comes down: the radio may go elsewhere before the release, and the picture
   *  with it, but the reader aimed at the one before. Null is a press that means nothing. A chart's own click
   *  needs the same shape under the pointer at both ends, and a live line moves away in between. */
  function presses(el, meant, onPress) {
    let from = null;
    const far = (ev) => Math.hypot(ev.clientX - from.x, ev.clientY - from.y) >= DRAG_PX;
    el.addEventListener('pointerdown', (ev) => {
      const box = el.getBoundingClientRect();
      const what = ev.isPrimary && !ev.button ? meant(ev.clientX - box.left, ev.clientY - box.top) : null;
      from = what === null ? null : { x: ev.clientX, y: ev.clientY, what };
    });
    el.addEventListener('pointermove', (ev) => { if (from && ev.isPrimary && far(ev)) from = null; }); // there and back is a drag
    el.addEventListener('click', (ev) => {
      if (!from || far(ev)) return;
      const { what } = from;
      from = null;
      onPress(what);
    });
  }

  // A new intent invalidates all older replies, even while the dial is still debouncing.
  const accepted = (latest, ticket, dial, echo) => ticket === latest ? echo : dial;
  g.WaveglassPan = { accepted, reach, placed, kept, centred, aimed, along, inZoom, paced, gestures, presses };
})(globalThis);

// The orders a list of what is on the air can stand in, and the one that holds still. No DOM.
//
//   const order = WaveglassOrder.create({ lang })
//   order.arrange(rows, 'name')      the rows in that order; each is { hz, name, level }
//   WaveglassOrder.ORDERS            [{ id, title(say), of(row, tools) }], the first is the default
//
// `of` answers the list of values a row stands by; the frequency always decides last, so no two rows are
// equal and the same rows stand the same every time. An order of your own is one push into ORDERS: the
// page offers it. What wavers is held: a level counts as the one before until it moved by HOLD_DB
// (proofs/Waveglass/Order.lean), so the noise swaps no rows.
(function (g) {
  const HOLD_DB = 3;
  /** The value that counts: the one before, until the new one is `d` away from it. */
  const hold = (d, was, now) => (Math.abs(now - was) >= d ? now : was);
  const ORDERS = [
    // one without a name yet stands behind those that have one: it comes and goes and moves none of them
    { id: 'name', title: (say) => say('Name'), of: (r) => [r.name ? 0 : 1, r.name || ''] },
    { id: 'frequency', title: (say) => say('Frequency'), of: () => [] },
    { id: 'level', title: (say) => say('Strongest first'), of: (r, { steady }) => [-steady(r)] },
  ];
  /** The order asked for, or the default where there is none of that name. */
  const pick = (id) => ORDERS.find((o) => o.id === id) || ORDERS[0];

  function create({ lang = 'en' } = {}) {
    const words = new Intl.Collator(lang, { sensitivity: 'base', numeric: true });
    let held = new Map(); // hz -> the level that counts
    const differ = (a, b) => (typeof a === 'string' ? words.compare(a, b) : a - b);
    function arrange(rows, id) {
      held = new Map(rows.map((r) => [r.hz, held.has(r.hz) ? hold(HOLD_DB, held.get(r.hz), r.level) : r.level]));
      const { of } = pick(id);
      const by = new Map(rows.map((r) => [r, [...of(r, { steady: (x) => held.get(x.hz) }), r.hz]]));
      return [...rows].sort((a, b) => {
        const [x, y] = [by.get(a), by.get(b)];
        return x.map((v, i) => differ(v, y[i])).find((d) => d !== 0);
      });
    }
    return { arrange };
  }
  g.WaveglassOrder = { create, pick, hold, ORDERS, HOLD_DB };
})(globalThis);

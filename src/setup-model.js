// What the set-up view decides about radios, without a page: what an operator sets of one, whether a
// draft still stands on what is in force, the id of a new one, and what an import would change.
// proofs/Waveglass/Setup.lean proves that a new radio always finds an id nobody has.
(function (g) {
  const sorted = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  /** What an operator sets of a radio; the server leaves out what is empty. */
  const own = ({ id, name, driver, device = {}, enabled = false, start = {}, job }) => ({ id, name, driver, device, enabled, start, ...(job && { job }) });
  /** Which of it differs. */
  const changed = (a, b) => ['name', 'driver', 'device', 'start', 'enabled', 'job'].filter((k) => !same(own(a)[k], own(b)[k]));

  /** An id nobody of `taken` has, from a name. */
  function idOf(name, taken) {
    const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 28).replace(/-+$/, '') || 'radio';
    return [base, ...taken.map((_, n) => `${base}-${n + 2}`)].find((id) => !taken.includes(id)); // one more than are taken
  }

  /** What becomes of a draft made from `base` when `now` is in force: 'keep' it, 'renew' the form, or
   *  a 'clash' the operator settles. A job has a form of its own, so another job alone keeps the draft. */
  function standing(draft, base, now) {
    const news = changed(base, now);
    if (base.revision === now.revision || (draft && String(news) === 'job')) return 'keep';
    return draft && changed(draft, base).length && news.length ? 'clash' : 'renew';
  }

  /** What an import of `next` does to the radios `was`, one line a radio: { what, radio, old, fields }. */
  function plan(was, next) {
    const lines = next.map((radio) => {
      const old = was.find((r) => r.id === radio.id);
      const fields = old ? changed(old, radio) : [];
      return { what: !old ? 'added' : fields.length ? 'changed' : 'same', radio, old, fields };
    });
    return [...lines, ...was.filter((r) => !next.some((n) => n.id === r.id)).map((old) => ({ what: 'removed', radio: old, old, fields: [] }))];
  }

  g.WaveglassSetupModel = { own, same, changed, idOf, standing, plan };
})(globalThis);

// What a device can be set to, said by the device or its driver as data. One descriptor is one control:
//   { key, name, kind, … default, unit, group, advanced, guest }
//     kind 'range'    min, max, step      a number
//          'number'   min, max, scale     a number that is written, in a unit of its own: `scale` of what is held, MHz
//                                         for Hz; left empty there is none. It is held as it was written when it is
//                                         no number: whoever takes it says so
//          'switch'                       on or off
//          'choice'   options [{ value, name, also: [older names of the value] }]
//          'many'     options               any of them, or none
//          'action'                       a button; it keeps no value
//          'text'     hint, secret, needed   words: an address, a name; `needed`: not without one
//     powers     true: a switch that puts a voltage on the antenna. It is said beside it, and it starts off. A setting
//                that a device describes itself counts as one unless it says `powers: false`, and no other kind may: it is left out, as a page has no way yet
//                to warn of a value (the servers refuse one all the same, its "off" too)
//     confirm    a sentence the reader says yes to first: for an action that cannot be taken back
//     help       a sentence under it
//     needs      { key, is: [values] }: it works only while an earlier switch or choice holds one of these
//     advanced   folded away at first      guest   safe for somebody the device was shared with
// No page and no product here. proofs/Waveglass/Params.lean proves what `snap` and
// `allowed` promise.
(function (g) {
  const KINDS = ['range', 'number', 'switch', 'choice', 'many', 'action', 'text'];
  const text = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 80;
  const flag = (v) => v === undefined || typeof v === 'boolean';
  const digits = (n) => { const [, d = ''] = String(n).split('.'); return d.length; };

  /** The nearest value a range allows: inside min and max, on its step. */
  function snap({ min, max, step }, value) {
    const v = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
    const most = Math.floor((max - min) / step + 1e-9);
    const k = Math.min(most, Math.floor((v - min) / step + 0.5 + 1e-9));
    return Number((min + k * step).toFixed(Math.max(digits(min), digits(step))));
  }
  /** What is wrong with a descriptor, or ''. */
  function wrong(d) {
    if (!d || typeof d !== 'object') return 'a descriptor is an object';
    if (!/^[a-z][\w-]{0,63}$/i.test(d.key)) return `key: ${d.key}`;
    if (!text(d.name)) return `${d.key}: no name`;
    if (!KINDS.includes(d.kind)) return `${d.key}: kind ${d.kind}`;
    if (!flag(d.advanced) || !flag(d.guest)) return `${d.key}: advanced and guest are true or false`;
    if (d.powers && d.kind !== 'switch') return `${d.key}: only a switch may put a voltage on the antenna; say powers: false where it does not`;
    if (d.confirm !== undefined && (typeof d.confirm !== 'string' || !d.confirm || d.kind !== 'action')) return `${d.key}: only an action asks first, in words`;
    if (d.needs !== undefined && !(d.needs && typeof d.needs.key === 'string' && Array.isArray(d.needs.is) && d.needs.is.length)) return `${d.key}: needs a key and the values it may have`;
    if (d.kind === 'range') {
      if (![d.min, d.max, d.step].every((n) => Number.isFinite(n) && !/e/.test(String(n)))) return `${d.key}: min, max and step are plain numbers`;
      if (!(d.min < d.max && d.step > 0 && d.step <= d.max - d.min + 1e-9)) return `${d.key}: no value between ${d.min} and ${d.max} by ${d.step}`;
      if (d.default !== undefined && d.default !== snap(d, d.default)) return `${d.key}: its default ${d.default} is no value of it`;
    }
    if (d.kind === 'number') {
      if (![d.min ?? 0, d.max ?? 0, d.default ?? 0].every(Number.isFinite) || !((d.scale ?? 1) > 0)) return `${d.key}: min, max, scale and default are numbers`;
      if (d.min > d.max || d.default < d.min || d.default > d.max) return `${d.key}: no value between ${d.min} and ${d.max}, or its default is none`;
    }
    if (d.kind === 'switch' && !flag(d.default)) return `${d.key}: its default is on or off`;
    if (d.kind === 'text' && !(d.default === undefined || typeof d.default === 'string')) return `${d.key}: its default is words`;
    if (d.kind === 'choice' || d.kind === 'many') {
      if (!Array.isArray(d.options) || !d.options.length || !d.options.every((o) => o && text(o.name) && ['string', 'number'].includes(typeof o.value))) return `${d.key}: no options`;
      const values = d.options.map((o) => String(o.value));
      if (new Set(values).size < values.length) return `${d.key}: an option twice`;
      if (d.default !== undefined && !values.includes(String(d.default))) return `${d.key}: its default ${d.default} is no option`;
    }
    return '';
  }
  /** `value` as the control may hold it. */
  function fit(d, value) {
    if (d.kind === 'range') return snap(d, Number(value));
    if (d.kind === 'switch') return value === true || value === 1;
    if (d.kind === 'text') return String(value ?? '').trim().slice(0, 300);
    if (d.kind === 'number') return value ?? undefined;
    if (d.kind === 'many') {
      const its = d.options.map((o) => o.value).filter((v) => Array.isArray(value) && value.includes(v));
      return its.length ? its : undefined;
    }
    return (d.options.find((o) => String(o.value) === String(value) || (o.also || []).includes(value)) || d.options[0]).value;
  }
  /** A number as it is written, and what is held of what was written: a comma counts as a point. */
  const written = (d, value) => (typeof value === 'number' ? String(Number((value / (d.scale ?? 1)).toFixed(9))) : value ?? '');
  function typed(d, text) {
    const said = text.trim();
    const n = Number(said.replace(',', '.'));
    return said === '' ? undefined : Number.isFinite(n) ? Math.round(n * (d.scale ?? 1)) : said;
  }
  const initial = (d) => fit(d, d.powers ? false : d.default);

  /** Why `d` cannot need what it says, or ''. It needs one described before it, so no two wait for each other. */
  function unmet(d, before) {
    if (!d.needs) return '';
    const on = before.find((x) => x.key === d.needs.key);
    if (!on || !['switch', 'choice'].includes(on.kind)) return `${d.key}: needs ${d.needs.key}, which is no switch or choice described before it`;
    const values = on.kind === 'switch' ? [true, false] : on.options.map((o) => o.value);
    return d.needs.is.every((v) => values.includes(v)) ? '' : `${d.key}: needs ${d.needs.key} at a value it never has`;
  }
  /** The keys of those that work now, `value(d)` being what each holds: what is needed is met, and works itself. */
  function allowed(params, value) {
    const on = new Set();
    const at = new Map(params.map((d) => [d.key, d]));
    for (const d of params) if (!d.needs || (on.has(d.needs.key) && d.needs.is.includes(value(at.get(d.needs.key))))) on.add(d.key);
    return on;
  }

  /** The descriptors of a radio's limits: its gain stages, its switches, and those it describes itself.
   *  A wrong one is left out and named, so one bad entry takes no control away from the others. */
  function of(limits) {
    const all = [
      ...(limits.gains || []).map((x) => ({ key: x.id, name: x.label, kind: 'range', min: x.min, max: x.max, step: x.step, default: x.default, unit: 'dB', group: 'gain', via: 'gains', guest: true })),
      // a switch may put a voltage on the antenna or drive an amplifier: not a guest's, unless it says so
      ...(limits.switches || []).map((x) => ({ key: x.id, name: x.label, kind: 'switch', default: x.default && !x.powers_antenna, ...(x.powers_antenna && { powers: true }), group: 'gain', via: 'switches', guest: x.guest === true })),
      ...(limits.params || []).map((x) => ({ ...x, via: 'settings', powers: !x || x.powers !== false })),
    ];
    const params = []; const refused = [];
    for (const d of all) {
      const why = wrong(d) || (params.some((x) => x.key === d.key) ? `${d.key}: described twice` : unmet(d, params));
      if (why) refused.push(why); else params.push(d);
    }
    return { params, refused };
  }
  /** A tuning's value of a setting: the older flat field, else the one of its kind; undefined when it says none. */
  const held = (d, tuning) => (d.key in tuning ? tuning[d.key] : (tuning[d.via] || {})[d.key]);
  /** What a tune says to change some of them. */
  function update(changes) {
    const u = {};
    for (const [d, value] of changes) u[d.via] = { ...u[d.via], [d.key]: value };
    return u;
  }
  g.WaveglassParams = { snap, wrong, allowed, fit, written, typed, initial, of, held, update, KINDS };
})(globalThis);

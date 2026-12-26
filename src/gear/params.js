// What a device can be set to, said by the device or its driver as data. One descriptor is one control:
//   { key, name, kind, … default, unit, group, advanced, guest }
//     kind 'range'    min, max, step      a number
//          'switch'                       on or off
//          'choice'   options [{ value, name }]
//          'action'                       a button; it keeps no value
//     confirm    a sentence the reader says yes to first: for an action that cannot be taken back
//     advanced   folded away at first      guest   safe for somebody the device was shared with
// No page and no product here. proofs/Waveglass/Params.lean proves what `snap` promises.
(function (g) {
  const KINDS = ['range', 'switch', 'choice', 'action'];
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
    if (!/^[a-z][\w-]{0,31}$/i.test(d.key)) return `key: ${d.key}`;
    if (!text(d.name)) return `${d.key}: no name`;
    if (!KINDS.includes(d.kind)) return `${d.key}: kind ${d.kind}`;
    if (!flag(d.advanced) || !flag(d.guest)) return `${d.key}: advanced and guest are true or false`;
    if (d.confirm !== undefined && (typeof d.confirm !== 'string' || !d.confirm || d.kind !== 'action')) return `${d.key}: only an action asks first, in words`;
    if (d.kind === 'range') {
      if (![d.min, d.max, d.step].every((n) => Number.isFinite(n) && !/e/.test(String(n)))) return `${d.key}: min, max and step are plain numbers`;
      if (!(d.min < d.max && d.step > 0 && d.step <= d.max - d.min + 1e-9)) return `${d.key}: no value between ${d.min} and ${d.max} by ${d.step}`;
      if (d.default !== undefined && d.default !== snap(d, d.default)) return `${d.key}: its default ${d.default} is no value of it`;
    }
    if (d.kind === 'switch' && !flag(d.default)) return `${d.key}: its default is on or off`;
    if (d.kind === 'choice') {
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
    return (d.options.find((o) => String(o.value) === String(value)) || d.options[0]).value;
  }
  const initial = (d) => fit(d, d.default);

  /** The descriptors of a radio's limits: its gain stages, its switches, and those it describes itself.
   *  A wrong one is left out and named, so one bad entry takes no control away from the others. */
  function of(limits) {
    const all = [
      ...(limits.gains || []).map((x) => ({ key: x.id, name: x.label, kind: 'range', min: x.min, max: x.max, step: x.step, default: x.default, unit: 'dB', group: 'gain', via: 'gains', guest: true })),
      // a switch may put a voltage on the antenna or drive an amplifier: not a guest's, unless it says so
      ...(limits.switches || []).map((x) => ({ key: x.id, name: x.label, kind: 'switch', default: x.default, group: 'gain', via: 'switches', guest: x.guest === true })),
      ...(limits.params || []).map((x) => ({ ...x, via: 'settings' })),
    ];
    const params = []; const refused = [];
    for (const d of all) {
      const why = wrong(d) || (params.some((x) => x.key === d.key) ? `${d.key}: described twice` : '');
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
  g.WaveglassParams = { snap, wrong, fit, initial, of, held, update, KINDS };
})(globalThis);

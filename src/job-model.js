// What a radio's job takes, as descriptors (src/gear/params.js): server/jobs.json says it of each kind, the driver's
// record and the receivers give the bounds and the options, so a new kind, driver or receiver needs nothing here. No
// page and no words of its own. A switch that puts a voltage on the antenna is never among them, and what is drawn as
// 99.1 MHz is held in the job as 99100000 Hz: proofs/Waveglass/JobForm.lean proves both.
//
//   fields(kind, { spec, record, profiles, protocols, job }) → descriptors, each with `at`, its place in the job
//     kind      one of spec.kinds                 record    the driver's (server/driver.schema.json)
//     profiles  what this server receives         protocols [{ id, title }], the devices it reads
//     job       the job there is: a receiver it names stays among the options though this page does not know it
//   offers(sources) → the kinds this radio can do
//   values(fields, { job, start }) → { key: value } a form begins with: the job's, else what the radio starts with
//   write(kind, fields, value, was) → the job: `value(d)` is what a field holds, undefined for none; whether it runs
//                                     stays as `was` had it
//   about(fields, at, works) → the field a refusal names by its place, among those in force, or null
//   place(job) → [Hz], or [from, to]
(function (g) {
  const P = g.WaveglassParams;
  const path = (at) => at.split('.');
  const get = (from, at) => path(at).reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), from);
  /** `into` with `value` at this place, the rest as it was. */
  function put(into, [first, ...rest], value) {
    return { ...into, [first]: rest.length ? put(into[first] || {}, rest, value) : value };
  }
  const offered = (switches) => switches.filter((s) => !s.powers_antenna);

  /** A parameter of a receiver as a setting. */
  function parameter(p, x) {
    const its = { name: x.label, ...(x.help && { help: x.help }), ...(x.unit && { unit: x.unit }), default: x.default };
    if (typeof x.default === 'boolean') return { ...its, kind: 'switch' };
    if (x.values) return { ...its, kind: 'choice', options: x.values.map((v) => ({ value: v, name: `${v}${x.unit ? ` ${x.unit}` : ''}` })) };
    return { ...its, kind: 'range', min: x.min, max: x.max, step: x.step };
  }

  /** What one entry of the file becomes for this radio: one setting, or as many as it has gains or parameters. */
  const OF = {
    freq: (d, { record }) => [{ ...d, min: record.freq.min, max: record.freq.max }],
    rates: (d, { record, kind }) => {
      const [least, most] = (kind.within || {}).rate || [0, Infinity];
      const rates = record.rates.filter((r) => r >= least && r <= most);
      return [{ ...d, options: rates.map((r) => ({ value: r, name: `${r / 1e6} MS/s` })), default: rates.includes(record.default_rate) ? record.default_rate : rates[0] }];
    },
    profiles: (d, { profiles, job }) => {
      const options = profiles.filter((p) => p.gives.includes('audio')).map((p) => ({ value: p.id, name: p.label, also: p.aliases }));
      const its = get(job, d.at);
      if (its && !options.some((o) => o.value === its || o.also.includes(its))) options.push({ value: its, name: its });
      return [{ ...d, options, default: options[0].value }];
    },
    parameters: (d, { profiles }) => profiles.filter((p) => p.gives.includes('audio')).flatMap((p, i) => Object.entries(p.parameters)
      .map(([name, x]) => ({ ...parameter(p, x), key: `receiver-${i}-${name.replace(/_/g, '-')}`, at: `${d.at}.${name}`, advanced: true, needs: { key: 'tuning-profile', is: [p.id] } }))),
    gains: (d, { record }) => record.gains.map((x) => ({ at: `${d.at}.${x.id}`, name: x.label, kind: 'range', min: x.min, max: x.max, step: x.step, default: x.default, unit: 'dB', id: x.id, from: 'gains' })),
    switches: (d, { record }) => offered(record.switches).map((x) => ({ at: `${d.at}.${x.id}`, name: x.label, kind: 'switch', default: !!x.default, id: x.id, from: 'switches' })),
    protocols: (d, { protocols }) => [{ ...d, options: protocols.map((p) => ({ value: p.id, name: p.title })) }],
  };
  const keyOf = (at) => at.replace(/[._]/g, '-');

  function fields(kind, sources) {
    const { spec } = sources;
    const tuned = kind.tuning.map((name) => ({ ...spec.tuning[name], at: `tuning.${name}`,
      ...(kind.needed.includes(name) && { needed: true }), ...((kind.advanced || []).includes(name) && { advanced: true }),
      ...((kind.hints || {})[name] && { help: kind.hints[name] }) }));
    const own = kind.fields.map(({ hint, ...d }) => ({ ...d, ...(hint && { help: hint }) }));
    return [...own.filter((d) => d.first), ...tuned, ...own.filter((d) => !d.first)]
      .map((d) => (d.options ? { ...d, options: d.options.map((v) => ({ value: v, name: String(v) })) } : d))
      .flatMap((d) => (d.of ? OF[d.of](d, { ...sources, kind }) : [d]))
      .map((d) => ({ key: keyOf(d.at), via: 'job', ...d }));
  }
  /** A radio does a kind when each of its settings has a value there: one too narrow for a decoder has no rate for it. */
  const offers = (sources) => sources.spec.kinds.filter((k) => fields(k, sources).every((d) => !P.wrong(d)));

  function values(params, { job, start }) {
    // a receiver the job names is that receiver as it is, whatever the radio is saved with (`begins` in tuning.rs)
    const named = get(job, 'tuning.profile') !== undefined;
    const began = { ...start, profile: start.profile ?? start.mode, ...(named && { parameters: {} }) };
    return Object.fromEntries(params.map((d) => {
      const said = get(job, d.at);
      if (said !== undefined) return [d.key, said];
      const own = d.id ? P.held({ key: d.id, via: d.from }, start) : d.at.startsWith('tuning.') ? get(began, d.at.slice('tuning.'.length)) : undefined;
      return [d.key, own ?? d.default];
    }));
  }

  function write(kind, params, value, was) {
    let job = { kind: kind.id, ...(was && was.on === false && { on: false }), tuning: {} };
    for (const d of params) {
      const v = value(d);
      if (v !== undefined) job = put(job, path(d.at), v);
    }
    return job;
  }

  /** The setting a refusal is about, or null when it is about none that is drawn; `works` are the keys in force. */
  function about(params, at, works) {
    const its = params.filter((d) => works.has(d.key));
    return its.find((d) => d.at === at) || its.find((d) => d.at.startsWith(`${at}.`) || at.startsWith(`${d.at}.`)) || null;
  }

  /** Where a job is, in Hz: its station, the middle of its band, or the ends of its range. */
  const place = (job) => (job.from !== undefined ? [job.from, job.to] : [job.tuning.listen ?? job.tuning.freq]);

  g.WaveglassJobModel = { fields, offers, values, write, about, offered, place };
})(globalThis);

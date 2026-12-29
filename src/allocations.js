// The national frequency plan in the page (server/allocations/<country>.json, made by
// native/allocations from what the regulator publishes): what a frequency is for, and a view for
// every band the plan names and nobody has written a script for. No DOM and no state.
//
//   trim(plan, hz)                 the plan up to `hz`, as the build puts it in the page
//   ask(plan, hz, near)            { block, uses, channels }: what one frequency is for, the narrowest use first,
//                                  and the numbered channels it lies in
//   views(plan, lang, bands, how, protocols)  a band (src/bands.js) for each place of the plan a receiver has a use for;
//                                  `how` are the receivers (src/profiles.js), `protocols` what is decoded
//   script(band)                   the Rhai script that says the same band, to be changed in the page
//   signals(known, hz, near)       the signals of the knowledge base that are on the air there, the narrowest first
//   here(plan, lang, hz, words)    the answer for one frequency, as HTML
(function (g) {
  const { complete } = g.WaveglassBands;
  const { edges } = g.WaveglassBandList;
  const HZ = 1e6;
  const [LOW, TOP] = [HZ, 6000 * HZ]; // where a band may lie (server/band.schema.json)

  function trim(plan, hz) {
    const places = plan.places.filter(([from]) => from < hz);
    const used = new Set(places.map((p) => p[2]));
    return { source: plan.source, kinds: plan.kinds, services: plan.services, licences: plan.licences, places,
      // untested: scripts/build.mjs cuts the plan for the page, no browser does; test/allocations.test.mjs runs it
      uses: Object.fromEntries(Object.entries(plan.uses).filter(([id]) => used.has(id))), blocks: plan.blocks.filter((b) => b.from < hz),
      // untested: scripts/build.mjs cuts the plan for the page, no browser does; test/allocations.test.mjs runs it
      channels: plan.channels.filter(([from]) => from < hz), steps: plan.steps.filter(([from]) => from < hz) };
  }

  /** The blocks lie end to end, so the last that begins at or below `hz` is the only one to hold it. */
  function ask(plan, hz, near = 0) {
    let [lo, hi] = [0, plan.blocks.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (plan.blocks[mid].from <= hz) lo = mid + 1; else hi = mid;
    }
    const block = plan.blocks[lo - 1];
    if (!block || hz >= block.to) return null;
    return { block, uses: holding(plan.places, hz, near), channels: plan.channels.filter(holds(hz, near)).map(([, , id, name]) => ({ id, name })) };
  }

  // What receives a use that has nothing to hear: it only looks, so no noise is played for a signal.
  const LOOKS = 'waveglass.profile.analysis.spectrum';
  /** How far apart the channels of a use stand here: the smallest spacing, when the others are multiples of it. */
  function spacing(plan, id, from, to) {
    const all = plan.steps.filter((s) => s[2] === id && s[0] < to && from < s[1]).map((s) => s[3]);
    const least = Math.min(...all);
    return all.length && all.every((hz) => hz % least === 0) ? least : 0;
  }
  /** The places that hold a frequency, the narrowest first; what has two of them is said once. */
  const holds = (hz, near) => ([from, to]) => (from === to ? Math.abs(hz - from) <= near : from <= hz && hz < to);
  function holding(places, hz, near) {
    const out = new Map();
    for (const [from, to, id] of places.filter(holds(hz, near)).sort((a, b) => (a[1] - a[0]) - (b[1] - b[0]))) if (!out.has(id)) out.set(id, { id, from, to });
    return [...out.values()];
  }
  /** The least distance of two numbered channels, Hz: what lies between them belongs to one of them. */
  function apart(numbered) {
    const at = numbered.map(([a, b]) => (a + b) / 2).sort((a, b) => a - b);
    return Math.min(...at.slice(1).map((hz, i) => hz - at[i]).filter((d) => d > 0));
  }
  /** A place wider than an octave says where a system may be, not where it is: it counts where nothing narrower lies. */
  const signals = (known, hz, near = 0) => {
    const all = holding(known.places.map(([from, to, id]) => [from, to, { id, loose: to > 2 * from }]), hz, near);
    const exact = all.filter((s) => !s.id.loose);
    return [...new Set((exact.length ? exact : all).map((s) => s.id.id))];
  };
  /** The modulations those signals are sent in, each once: what is used at a frequency. */
  const modulated = (known, hz, near = 0) => [...new Set(signals(known, hz, near).flatMap((id) => known.uses[id]))].filter((id) => known.modulations[id]);

  /** Those of them that are there only on the many carriers of an OFDM signal: no receiver of one carrier gets them. */
  const carried = (known, hz, near = 0) => {
    const sent = signals(known, hz, near).map((id) => known.uses[id]);
    return modulated(known, hz, near).filter((id) => id !== 'ofdm' && sent.every((of) => !of.includes(id) || of.includes('ofdm')));
  };

  /** Somebody has written a script for it: the same limits, to a twentieth of its width. */
  const written = (bands, from, to) => bands.some((b) => { const e = edges(b); return Math.abs(e.from - from) + Math.abs(e.to - to) <= (to - from) / 20; });

  function views(plan, lang, bands, how, protocols) {
    const out = new Map();
    for (const [from, end, id] of plan.places) {
      const to = Math.min(end, TOP);
      const use = plan.uses[id];
      const heard = !!use.heard && from >= use.heard[0] && to <= use.heard[1];
      if (from >= to || from + to < 2 * LOW || !(heard || (use.panels && !use.mode)) || written(bands, from, to)) continue;
      const key = `${plan.source.country}-${id}-${from}-${to}`;
      if (out.has(key)) continue;
      const name = use.name[lang];
      // the channels the plan numbers, or else the single frequencies of the same use
      const numbered = plan.channels.filter((c) => c[2] === id && c[0] >= from && c[1] <= to);
      const channels = plan.places.filter((p) => p[2] === id && p[0] === p[1] && p[0] >= from && p[0] < to);
      const said = new Map(numbered.map(([a, b, , n]) => [(a + b) / 2, n]));
      for (const [hz] of channels) if (!said.has(hz)) said.set(hz, String(hz / HZ));
      const plain = [...said].sort((a, b) => a[0] - b[0]).map(([hz, n]) => ({ name: n, mhz: hz / HZ }));
      const wide = Math.min(...numbered.filter(([a, b]) => b > a).map(([a, b]) => b - a));
      // where the plan says no spacing, wide channels stand as far apart as their numbers say
      const step = spacing(plan, id, from, to) || (wide < Infinity && apart(numbered) < Infinity ? apart(numbered) : 0);
      const panels = use.panels && [...use.panels, ...(numbered.length && !use.panels.includes('channels') ? ['channels'] : [])];
      const made = { use: id, ...complete(key, { label: name, kind: use.kind, about: plan.kinds[use.kind][lang], mhz: Math.round((from + to) / 2) / HZ, mode: heard ? use.mode : LOOKS,
        audible: heard, parts: [{ from: from / HZ, to: to / HZ, name }], plan: plain, ...(panels ? { panels } : {}), ...(step ? { step } : {}), ...(wide < Infinity ? { width: wide } : {}) }, how) };
      made.panels = g.WaveglassModules.fills(made, protocols); // no tab for what no decoder reads there
      out.set(key, made);
    }
    // the narrowest first: the most exact view a frequency has is the one it opens with
    const width = (b) => { const e = edges(b); return e.to - e.from; };
    return [...out.values()].sort((a, b) => width(a) - width(b));
  }

  function script(band) {
    const q = JSON.stringify;
    const channels = band.plan.map((c) => `    channel(${q(c.name)}, ${c.mhz.toFixed(6)}),\n`).join('');
    return `// ${band.about}: as the frequency plan has it.\n#{\n  label: ${q(band.label)}, kind: ${q(band.kind)},\n  about: ${q(band.about)},\n`
      + `  mhz: ${band.mhz.toFixed(6)}, mode: ${q(band.mode)}, audible: ${band.audible}, step: ${band.step}, width: ${band.width},\n`
      + `  parts: [${band.parts.map((p) => `segment(${p.from.toFixed(6)}, ${p.to.toFixed(6)}, ${q(p.name)})`).join(', ')}],\n`
      + `${channels ? `  plan: [\n${channels}  ],\n` : ''}  panels: ${q(band.panels)},\n}\n`;
  }

  const NEAR = HZ / 160; // half a channel of 12.5 kHz
  function here(plan, lang, hz, { say, esc, newTab, known, page, modulation }) {
    const near = NEAR;
    const found = ask(plan, hz, near);
    if (!found) return `<p class="text-body">${esc(say('The plan does not reach this frequency.'))}</p>`;
    const { block, uses, channels } = found;
    const services = block.services.map((s) => `<span class="${s.primary ? 'font-medium text-heading' : ''}">${esc(plan.services[s.service][lang])}</span>`);
    const line = (word, text) => (text ? `<div class="flex gap-2"><dt class="shrink-0 w-20 text-body">${esc(word)}</dt><dd class="min-w-0 text-body">${text}</dd></div>` : '');
    // what the signals there are: each opens its page, with its facts, its sources and its computed wave
    const told = signals(known, hz, near).slice(0, 4).map((id) => `<a class="inline-flex min-h-11 min-w-11 items-center me-3 font-medium text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener" href="${esc(page(id))}">${esc(known.names[id][lang])}${newTab}</a>`).join('');
    const sent = modulated(known, hz, near).map((id) => `<a class="inline-flex min-h-11 min-w-11 items-center me-3 font-medium text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener" href="${esc(modulation(id))}">${esc(known.modulations[id])}${newTab}</a>`).join('');
    return `<dl class="space-y-1">${line(say('Given to'), [...new Set(services)].join(', '))}${line(say('Used by'), uses.map((u) => esc(plan.uses[u.id].name[lang])).join(', '))}${line(say('Channel'), channels.map((c) => `${esc(plan.uses[c.id].name[lang])} ${esc(c.name)}`).join(', '))}${line(say('Modulation'), sent)}${line(say('Learn about'), told)}</dl>
      <a class="inline-flex min-h-11 items-center font-medium text-fg-brand hover:underline lg:min-h-8" target="_blank" rel="noopener" href="${esc(plan.source.page[lang] + encodeURI(block.page[lang]))}">${esc(plan.source.authority[lang])}${newTab}</a>`;
  }
  g.WaveglassAllocations = { trim, ask, signals, modulated, carried, NEAR, views, script, here };
})(globalThis);

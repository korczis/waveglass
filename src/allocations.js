// The national frequency plan in the page (server/allocations/<country>.json, made by
// native/allocations from what the regulator publishes): what a frequency is for, and a view for
// every band the plan names and nobody has written a script for. No DOM and no state.
//
//   trim(plan, hz)                 the plan up to `hz`, as the build puts it in the page
//   ask(plan, hz, near)            { block, uses }: what one frequency is for, the narrowest use first
//   views(plan, lang, bands, how)  a band (src/bands.js) for each place of the plan a receiver has a use for;
//                                  `how` are the receivers (src/profiles.js)
//   script(band)                   the Rhai script that says the same band, to be changed in the page
//   signals(known, hz, near)       the signals of the knowledge base that are on the air there, the narrowest first
//   here(plan, lang, hz, words)    the answer for one frequency, as HTML
//   groups(plan, lang, views)      the kinds of use that have a view: [{ id, label, count, uses: [{ label, bands }] }]
(function (g) {
  const { complete } = g.WaveglassBands;
  const { edges } = g.WaveglassBandList;
  const HZ = 1e6;
  const [LOW, TOP] = [HZ, 6000 * HZ]; // where a band may lie (server/band.schema.json)

  function trim(plan, hz) {
    const places = plan.places.filter(([from]) => from < hz);
    const used = new Set(places.map((p) => p[2]));
    return { source: plan.source, kinds: plan.kinds, services: plan.services, licences: plan.licences, places,
      uses: Object.fromEntries(Object.entries(plan.uses).filter(([id]) => used.has(id))), blocks: plan.blocks.filter((b) => b.from < hz) };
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
    return { block, uses: holding(plan.places, hz, near) };
  }
  /** The places that hold a frequency, the narrowest first; what has two of them is said once. */
  function holding(places, hz, near) {
    const holds = ([from, to]) => (from === to ? Math.abs(hz - from) <= near : from <= hz && hz < to);
    const out = new Map();
    for (const [from, to, id] of places.filter(holds).sort((a, b) => (a[1] - a[0]) - (b[1] - b[0]))) if (!out.has(id)) out.set(id, { id, from, to });
    return [...out.values()];
  }
  const signals = (known, hz, near = 0) => holding(known.places, hz, near).map((s) => s.id);

  /** Somebody has written a script for it: the same limits, to a twentieth of its width. */
  const written = (bands, from, to) => bands.some((b) => { const e = edges(b); return Math.abs(e.from - from) + Math.abs(e.to - to) <= (to - from) / 20; });

  function views(plan, lang, bands, how) {
    const out = new Map();
    for (const [from, end, id] of plan.places) {
      const to = Math.min(end, TOP);
      const use = plan.uses[id];
      const heard = !!use.heard && from >= use.heard[0] && to <= use.heard[1];
      if (from >= to || from + to < 2 * LOW || !(heard || (use.panels && !use.mode)) || written(bands, from, to)) continue;
      const key = `${plan.source.country}-${id}-${from}-${to}`;
      if (out.has(key)) continue;
      const name = use.name[lang];
      // the single frequencies of the same use are its channels
      const channels = plan.places.filter((p) => p[2] === id && p[0] === p[1] && p[0] >= from && p[0] < to);
      const plain = [...new Set(channels.map((p) => p[0]))].map((hz) => ({ name: String(hz / HZ), mhz: hz / HZ }));
      out.set(key, { kind: use.kind, ...complete(key, { label: name, about: plan.kinds[use.kind][lang], mhz: Math.round((from + to) / 2) / HZ, mode: use.mode || 'nfm',
        audible: heard, parts: [{ from: from / HZ, to: to / HZ, name }], plan: plain, ...(use.panels ? { panels: use.panels } : {}) }, how) });
    }
    // the narrowest first: the most exact view a frequency has is the one it opens with
    const width = (b) => { const e = edges(b); return e.to - e.from; };
    return [...out.values()].sort((a, b) => width(a) - width(b));
  }

  function script(band) {
    const q = JSON.stringify;
    const channels = band.plan.map((c) => `    channel(${q(c.name)}, ${c.mhz.toFixed(6)}),\n`).join('');
    return `// ${band.about}: as the frequency plan has it.\n#{\n  label: ${q(band.label)},\n  about: ${q(band.about)},\n`
      + `  mhz: ${band.mhz.toFixed(6)}, mode: ${q(band.mode)}, audible: ${band.audible},\n`
      + `  parts: [${band.parts.map((p) => `segment(${p.from.toFixed(6)}, ${p.to.toFixed(6)}, ${q(p.name)})`).join(', ')}],\n`
      + `${channels ? `  plan: [\n${channels}  ],\n` : ''}  panels: ${q(band.panels)},\n}\n`;
  }

  function here(plan, lang, hz, { say, esc, newTab, known, page }) {
    const near = HZ / 160; // half a channel of 12.5 kHz
    const found = ask(plan, hz, near);
    if (!found) return `<p class="text-body">${esc(say('The plan does not reach this frequency.'))}</p>`;
    const { block, uses } = found;
    const services = block.services.map((s) => `<span class="${s.primary ? 'font-medium text-heading' : ''}">${esc(plan.services[s.service][lang])}</span>`);
    const line = (word, text) => (text ? `<div class="flex gap-2"><dt class="shrink-0 w-20 text-body">${esc(word)}</dt><dd class="min-w-0 text-body">${text}</dd></div>` : '');
    // what the signals there are: each opens its page, with its facts, its sources and its computed wave
    const told = signals(known, hz, near).slice(0, 4).map((id) => `<a class="inline-flex min-h-11 min-w-11 items-center me-3 font-medium text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener" href="${esc(page(id))}">${esc(known.names[id][lang])}${newTab}</a>`).join('');
    return `<dl class="space-y-1">${line(say('Given to'), [...new Set(services)].join(', '))}${line(say('Used by'), uses.map((u) => esc(plan.uses[u.id].name[lang])).join(', '))}${line(say('Learn about'), told)}</dl>
      <a class="inline-flex min-h-11 items-center font-medium text-fg-brand hover:underline lg:min-h-8" target="_blank" rel="noopener" href="${esc(plan.source.page[lang] + encodeURI(block.page[lang]))}">${esc(plan.source.authority[lang])}${newTab}</a>`;
  }

  function groups(plan, lang, list) {
    const kinds = Object.entries(plan.kinds).map(([id, label]) => ({ id, label: label[lang], count: 0, uses: new Map() }));
    for (const b of [...list].sort((a, b) => edges(a).from - edges(b).from)) {
      const k = kinds.find((x) => x.id === b.kind);
      k.count += 1;
      k.uses.set(b.label, [...(k.uses.get(b.label) || []), b]);
    }
    return kinds.filter((k) => k.count).map((k) => ({ ...k, uses: [...k.uses].map(([label, bands]) => ({ label, bands })) }));
  }
  g.WaveglassAllocations = { trim, ask, signals, views, script, here, groups };
})(globalThis);

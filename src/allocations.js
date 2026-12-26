// The national frequency plan in the page (server/allocations/<country>.json, made by
// native/allocations from what the regulator publishes): what a frequency is for, and a view for
// every band the plan names and nobody has written a script for. No DOM and no state.
//
//   trim(plan, hz)                 the plan up to `hz`, as the build puts it in the page
//   ask(plan, hz, near)            { block, uses, channels }: what one frequency is for, the narrowest use first,
//                                  and the numbered channels it lies in
//   views(plan, lang, bands)       a band (src/bands.js) for each place of the plan a receiver has a use for
//   script(band)                   the Rhai script that says the same band, to be changed in the page
//   here(plan, lang, hz, say, esc) the answer for one frequency, as HTML
//   kindOf(plan, band)             the branch a band stands in: its own word, else that of the nearest use
//   groups(plan, lang, bands, word) every band as a tree, by the alphabet: [{ id, label, count, items: [{ id, label, bands }] }]
(function (g) {
  const { complete } = g.WaveglassBands;
  const { edges } = g.WaveglassBandList;
  const HZ = 1e6;
  const [LOW, TOP] = [HZ, 6000 * HZ]; // where a band may lie (server/band.schema.json)

  function trim(plan, hz) {
    const places = plan.places.filter(([from]) => from < hz);
    const used = new Set(places.map((p) => p[2]));
    return { source: plan.source, kinds: plan.kinds, services: plan.services, licences: plan.licences, places,
      uses: Object.fromEntries(Object.entries(plan.uses).filter(([id]) => used.has(id))), blocks: plan.blocks.filter((b) => b.from < hz),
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
    const holds = ([from, to]) => (from === to ? Math.abs(hz - from) <= near : from <= hz && hz < to);
    const uses = new Map(); // a use under two licences is said once
    for (const [from, to, id] of plan.places.filter(holds).sort((a, b) => (a[1] - a[0]) - (b[1] - b[0]))) if (!uses.has(id)) uses.set(id, { id, from, to });
    return { block, uses: [...uses.values()], channels: plan.channels.filter(holds).map(([, , id, name]) => ({ id, name })) };
  }

  /** How far apart the channels of a use stand here: the smallest spacing, when the others are multiples of it. */
  function spacing(plan, id, from, to) {
    const all = plan.steps.filter((s) => s[2] === id && s[0] < to && from < s[1]).map((s) => s[3]);
    const least = Math.min(...all);
    return all.length && all.every((hz) => hz % least === 0) ? least : 0;
  }

  /** Somebody has written a script for it: the same limits, to a twentieth of its width. */
  const written = (bands, from, to) => bands.some((b) => { const e = edges(b); return Math.abs(e.from - from) + Math.abs(e.to - to) <= (to - from) / 20; });

  function views(plan, lang, bands) {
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
      const step = spacing(plan, id, from, to);
      const panels = use.panels && [...use.panels, ...(numbered.length && !use.panels.includes('channels') ? ['channels'] : [])];
      out.set(key, { use: id, ...complete(key, { label: name, kind: use.kind, about: plan.kinds[use.kind][lang], mhz: Math.round((from + to) / 2) / HZ, mode: use.mode || 'nfm',
        audible: heard, parts: [{ from: from / HZ, to: to / HZ, name }], plan: plain, ...(panels ? { panels } : {}), ...(step ? { step } : {}), ...(wide < Infinity ? { width: wide } : {}) }) });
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

  function here(plan, lang, hz, { say, esc, newTab }) {
    const found = ask(plan, hz, HZ / 160); // half a channel of 12.5 kHz
    if (!found) return `<p class="text-body">${esc(say('The plan does not reach this frequency.'))}</p>`;
    const { block, uses, channels } = found;
    const services = block.services.map((s) => `<span class="${s.primary ? 'font-medium text-heading' : ''}">${esc(plan.services[s.service][lang])}</span>`);
    const line = (word, text) => (text ? `<div class="flex gap-2"><dt class="shrink-0 w-16 text-body">${esc(word)}</dt><dd class="min-w-0 text-body">${text}</dd></div>` : '');
    return `<dl class="space-y-1">${line(say('Given to'), [...new Set(services)].join(', '))}${line(say('Used by'), uses.map((u) => esc(plan.uses[u.id].name[lang])).join(', '))}${line(say('Channel'), channels.map((c) => `${esc(plan.uses[c.id].name[lang])} ${esc(c.name)}`).join(', '))}</dl>
      <a class="inline-flex min-h-11 items-center font-medium text-fg-brand hover:underline lg:min-h-8" target="_blank" rel="noopener" href="${esc(plan.source.page[lang] + encodeURI(block.page[lang]))}">${esc(plan.source.authority[lang])}${newTab}</a>`;
  }

  /** The branch of a band that names none: the kind of the use whose limits are nearest to its own, first of
   *  those that lie over it. */
  function kindOf(plan, band) {
    const { from, to } = edges(band);
    const far = ([a, b]) => (a <= to && b >= from ? 0 : TOP * 2) + Math.abs(a - from) + Math.abs(b - to);
    return band.kind || plan.uses[plan.places.reduce((best, p) => (far(p) < far(best) ? p : best))[2]].kind;
  }

  /** The tree of every band there is: kinds by their name, in each its bands and uses by theirs, and the places
   *  of one use as they lie in the spectrum. The alphabet is the language's own. */
  function groups(plan, lang, bands, word = (t) => t) {
    const { compare } = new Intl.Collator(lang, { numeric: true });
    const byLabel = (a, b) => compare(a.label, b.label);
    const kinds = new Map();
    for (const b of [...bands].sort((a, b) => edges(a).from - edges(b).from)) {
      const kind = kindOf(plan, b);
      if (!kinds.has(kind)) kinds.set(kind, new Map());
      const items = kinds.get(kind);
      const id = b.use || b.id;
      if (!items.has(id)) items.set(id, { id, label: word(b.label), bands: [] });
      items.get(id).bands.push(b);
    }
    return [...kinds].map(([id, items]) => ({ id, label: plan.kinds[id][lang], items: [...items.values()].sort(byLabel),
      count: [...items.values()].reduce((n, x) => n + x.bands.length, 0) })).sort(byLabel);
  }
  g.WaveglassAllocations = { trim, ask, views, script, here, kindOf, groups };
})(globalThis);

// What can be received, as the page knows it: the profiles a radio offers (its status says them,
// limits.profiles) and, for the radios of this page itself (the simulator, one over USB), the
// registry and the resolver of native/profile as wasm, with the packages kept in this browser. The
// page holds no list of its own; the build and the tests run the same code.
//
//   WaveglassProfiles.of(list)                     lookups over what one radio offers
//   WaveglassProfiles.offered(limits, shipped)     that list; a radio older than profiles names its modes
//   WaveglassProfiles.missing(shipped, kinds)      the quick receivers it lacks: its program is older
//   WaveglassProfiles.stand(offered, shipped, name) how a radio without that profile receives it, if it can
//   await WaveglassProfiles.local({...})           this page's own registry, resolver and packages
//   WaveglassProfiles.chosen(local)                what is received on one radio of this page
//   WaveglassProfiles.controls(profile, ...)       the markup of a profile's parameters
(function (g) {
  const OLD = ['width', 'deemph', 'blend', 'stereo']; // said beside `parameters` too, for older pages and servers
  const CHOICE = ['mode', 'profile', 'parameters', ...OLD];
  const KEY = 'waveglass.profiles';
  const ID = /^local\.profile(\.[a-z0-9][a-z0-9-]*)+$/;

  /** Where the channel lies beside the dial, Hz: on both sides, or on the one its receiver listens to. */
  const span = (p, width) => (p.side === 'upper' ? [0, width] : p.side === 'lower' ? [-width, 0] : [-width / 2, width / 2]);
  const VOICE = 500; // Hz from a sideband's missing carrier to where a voice is strongest, about
  const APART = 700; // Hz from the dial within which a signal is the one that is tuned: half of the narrowest two voices' distance
  /** The dial that hears a signal { hz, at }: its own frequency, and on a sideband the place beside its peak
   *  where the carrier is to be expected, on 100 Hz. A guess: a voice's peak wanders with what is said. */
  const dialFor = (p, s) => (p.side ? Math.round((s.at + (p.side === 'upper' ? -VOICE : VOICE)) / 100) * 100 : s.hz);
  /** The signal the dial stands at, or undefined. */
  const tuned = (p, signals, dial) => signals.find((s) => (p.side ? Math.abs(dialFor(p, s) - dial) <= APART : s.hz === dial));
  /** The dial of the next signal above (dir > 0) or below, round the ends; null where there is none. */
  function following(p, signals, dial, dir) {
    const here = tuned(p, signals, dial);
    const all = signals.filter((s) => s !== here || signals.length === 1).map((s) => dialFor(p, s));
    if (dir < 0) all.reverse();
    const next = all.find((hz) => (dir > 0 ? hz > dial : hz < dial));
    return next !== undefined ? next : all.length ? all[0] : null;
  }
  const nameOf = (p) => p.aliases[0] || p.id;
  // The block that makes something to hear or to show of the band: the first of a profile.
  const receiverOf = (p) => p.compose[p.order[0]].block;
  // A number of the page is whole; its receiver takes it divided by `per` (Plan::told of native/profile).
  const told = (v, per) => (per ? v / per : v);

  function of(list) {
    const by = new Map(list.flatMap((p) => [p.id, ...p.aliases].map((name) => [name, p])));
    const quick = list.filter((p) => p.presentation.quick).sort((a, b) => a.presentation.quick - b.presentation.quick);
    return {
      list, quick, others: list.filter((p) => !quick.includes(p)),
      has: (name) => by.has(name),
      /** The profile of that id or older name; one this radio lacks answers with what a page can draw. */
      get: (name) => by.get(name) || { id: name, short: String(name).split('.').pop(), label: String(name), about: '', aliases: [], gives: [], compose: null, parameters: {}, missing: true,
        presentation: { step: 12500, stay: 30, occupied: 12500, dc_guard: 30000 } },
      /** The older name of the first profile with the same receiver: whose page and explanation fit. */
      kin: (name) => { const p = by.get(name); const like = p && list.find((q) => q.aliases.length && receiverOf(q) === receiverOf(p)); return like ? nameOf(like) : null; },
      hears: (name) => by.has(name) && by.get(name).gives.includes('audio'),
      /** Whether an output of it is of the domain `symbols`, whatever the modulation: drawn and not heard. */
      draws: (name) => by.has(name) && by.get(name).gives.includes('symbols'),
      /** How wide a signal of symbols is, Hz, as its rate and its roll-off say; 0 of any other receiver. */
      wide(params) {
        if (!this.draws(params.profile || params.mode)) return 0;
        const { values } = this.how(params);
        return Math.round(values['symbol-rate'] * (1 + values.rolloff));
      },
      name: (name) => (by.has(name) ? nameOf(by.get(name)) : name),
      /** What a receiver in this page is built from: the block, and every value it takes. */
      how(params) {
        const p = by.get(params.profile || params.mode);
        const own = (k, spec) => (params.parameters && k in params.parameters ? params.parameters[k] : OLD.includes(k) && params[k] != null ? params[k] : spec.default);
        return { block: receiverOf(p), station: p.gives.includes('station'), ...(p.rules && { rules: p.rules }), values: Object.fromEntries(Object.entries(p.parameters).map(([k, spec]) => [k, told(own(k, spec), spec.per)])) };
      },
    };
  }

  function offered(limits, shipped) {
    if (limits.profiles) return limits.profiles;
    return shipped.filter((p) => limits.modes[p.aliases[0]]).map((p) => {
      const { bandwidth, min, max, step } = limits.modes[p.aliases[0]];
      // such a radio has no squelch by noise and follows no carrier: a control for them would do nothing
      const { squelch, hang, afc, ctcss, ...known } = p.parameters;
      return { ...p, parameters: { ...known, width: { ...p.parameters.width, default: bandwidth, min, max, step } } };
    });
  }

  /** The quick receivers of the page's own list that a radio does not offer: it runs an older program. */
  const missing = (shipped, kinds) => of(shipped).quick.filter((p) => !kinds.has(p.id));

  /** What to ask a radio for that lacks the shipped profile `name`: the older name of the one with the same
   *  receiver, at the width `name` means, kept to what the radio takes. Null where it has none like it. */
  function stand(kinds, shipped, name) {
    const like = shipped.kin(name);
    if (!like || !kinds.has(like)) return null;
    const [wish, takes] = [shipped.get(name).parameters.width, kinds.get(like).parameters.width];
    return { mode: like, width: Math.min(takes.max, Math.max(takes.min, wish.default)) };
  }

  const wrong = ({ error, refusals = [] }) => Object.assign(new Error(typeof error === 'string' ? error : error.message),
    { refusals: refusals.length ? refusals : (error.refusals || []), line: error.line });

  /** This page's own registry. `wasm` and `rhai` answer the bytes of native/profile and native/rhai;
   *  the interpreter comes with the first package put in. */
  async function local({ wasm, rhai, storage }) {
    const { asker, interpreter } = g.WaveglassBands;
    const x = (await WebAssembly.instantiate(await wasm(), {})).instance.exports;
    const call = asker(x, x.wg_profiles);
    const ask = (q) => { const said = call(JSON.stringify(q)); if (said.error) throw wrong(said); return said.ok; };
    let host = null;
    let kept = { authority: '', packages: {} };
    try {
      const was = JSON.parse(storage.getItem(KEY));
      if (was && /^browser-[0-9a-f]{12}$/.test(was.authority) && was.packages && typeof was.packages === 'object') kept = was;
    } catch (_) { /* nothing kept, or nothing that can be read: a new one */ }
    if (!kept.authority) kept.authority = `browser-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    const records = (packages) => Object.fromEntries(Object.values(packages).map((p) => [p.file, p.record]));
    const registry = (packages) => ask({ op: 'registry', authority: kept.authority, own: records(packages) });
    // a package this build no longer takes stays kept and is said; the others work
    let running = {};
    const broken = {};
    for (const [id, p] of Object.entries(kept.packages)) {
      try { registry({ ...running, [id]: p }); running[id] = p; } catch (e) { broken[id] = e.message; }
    }
    let now = registry(running);
    const watchers = new Set();
    const users = new Set();
    const choosing = (packages) => (choice, update, at) => ask({ op: 'choose', authority: kept.authority, own: records(packages), now: choice || undefined, update, ...at });
    /** Every package changed at once: checked, tried on what is received now, kept, and only then in force. */
    function publish(id, p) {
      const without = ({ [id]: _, ...rest }) => (p ? { ...rest, [id]: p } : rest);
      const next = without(running);
      const shown = registry(next);
      for (const goesOn of users) goesOn(choosing(next));
      const packages = without(kept.packages);
      storage.setItem(KEY, JSON.stringify({ ...kept, packages })); // a full store refuses, and nothing changed
      kept.packages = packages;
      running = next;
      now = shown;
      delete broken[id];
      for (const w of watchers) w(now);
    }
    return {
      get registry() { return now; },
      own: () => Object.entries(kept.packages).map(([id, p]) => ({ id, source: p.source, broken: broken[id] || '' })),
      onChange(fn) { watchers.add(fn); },
      /** `goesOn(choose)` refuses a registry that what is received now could not be tuned by. */
      uses(goesOn) { users.add(goesOn); return () => users.delete(goesOn); },
      choose: (...asked) => choosing(running)(...asked),
      /** Checks a package's source and publishes it, whole or not at all: the profile. One that decides by
       *  expressions of its own is refused with them until `accept` says they were seen. */
      async install(source, accept) {
        host = host || await interpreter(await rhai());
        const said = host.call({ op: 'package', file: 'own.rhai', source });
        if (said.error) throw wrong(said);
        const id = String(said.ok.id);
        const rules = said.ok.rules || {};
        if (Object.keys(rules).length && !accept) {
          const message = `it decides by expressions of its own: ${Object.keys(rules).join(', ')}`;
          throw wrong({ error: message, refusals: [{ code: 'carries_rules', entity: id, field: 'rules', value: rules, message, remedy: '' }] });
        }
        publish(id, { file: `${id}.rhai`, source, record: said.ok });
        return now.profiles.find((q) => q.id === id);
      },
      remove: (id) => publish(id, null),
    };
  }

  /** What one radio of this page receives. `ask` says what a request comes to; `set` makes it so. */
  function chosen(all) {
    let now = null;
    let number = 0;
    const leave = all.uses((choose) => { if (now) choose(now.choice, {}, now.at); });
    // who asked for a value, and in what words, changes nothing that runs
    const runs = ({ parameters, ...plan }) => JSON.stringify([plan, Object.entries(parameters).map(([k, p]) => [k, p.value])]);
    const alike = (a, b) => runs(a.plan) === runs(b.plan) && JSON.stringify(a.told) === JSON.stringify(b.told);
    const shown = (of) => ({ configuration: number, plan: of.plan, wishes: of.choice.wishes });
    return {
      get told() { return now.told; },
      get number() { return number; },
      get how() { const node = now.plan.nodes[0]; return { block: node.block, station: now.plan.gives.includes('station'), ...(now.plan.rules && { rules: now.plan.rules }), values: Object.fromEntries(Object.entries(now.plan.parameters).map(([k, p]) => [k, told(p.value, p.per)])) }; },
      ask: (update, at) => ({ ...all.choose(now && now.choice, update, at), at }),
      set(next) { if (!now || !alike(now, next)) number += 1; now = next; },
      leave,
      plan: () => shown(now),
      /** What a request would come to; a listener stays while its receiver is the same. */
      preview: (next) => ({ ...shown(next), restarts: runs(next.plan) !== runs(now.plan) }),
    };
  }
  /** A request parted: the radio's own fields, and what is a choice of receiver. */
  function parted({ expect, ...update }) {
    const pick = (its) => Object.fromEntries(Object.entries(update).filter(([k]) => CHOICE.includes(k) === its));
    return { radio: pick(false), choice: pick(true), expect };
  }

  // ---- a profile's parameters as controls: what a package declares is what the page shows -------------
  const FIELD = 'bg-neutral-secondary-medium border border-default-medium text-heading text-sm rounded-base focus:ring-brand focus:border-brand block w-full h-11';
  const SWITCH = "relative w-9 h-5 shrink-0 bg-neutral-quaternary rounded-full peer peer-focus:ring-4 peer-focus:ring-brand-medium peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-default-medium after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand";
  const RULES = { floor: { about: 'Noise floor' }, squelch: { about: 'Squelch' }, afc: { about: 'Follow the carrier' } };
  function controls(profile, { esc, word, say = word }) {
    // a receiver that decides by expressions of its own says so where its settings are
    const own = Object.entries(profile.rules || {});
    const rules = own.length ? `<div class="mb-2 text-xs text-body"><p class="font-medium text-heading">${esc(say('This receiver decides by its own expressions'))}</p>${own.map(([name, text]) =>
      `<p class="mt-1">${esc(word((RULES[name] || { about: name }).about))}: <code class="break-words">${esc(text)}</code></p>`).join('')}<p id="rules-wrong" role="status" class="mt-1 text-fg-danger-strong"></p></div>` : '';
    // the width and the squelch have their own sliders beside the dial
    return rules + Object.entries(profile.parameters).filter(([k]) => k !== 'width' && k !== 'squelch').map(([k, p]) => {
      const id = `in-${esc(k)}`;
      const at = `id="${id}" data-parameter="${esc(k)}" aria-describedby="${id}-help"`;
      const label = `<label for="${id}" class="block mb-1 text-sm font-medium text-heading">${esc(word(p.label))}${p.unit ? ` <span class="font-normal text-body">(${esc(p.unit)})</span>` : ''}</label>`;
      const field = p.values ? `${label}<select ${at} class="${FIELD} ps-2 pe-9">${p.values.map((v) => `<option value="${esc(v)}">${esc(v)}${p.unit ? ` ${esc(p.unit)}` : ''}</option>`).join('')}</select>`
        : typeof p.default === 'boolean' ? `<label class="inline-flex min-h-11 items-center gap-3 cursor-pointer"><input ${at} type="checkbox" class="sr-only peer"><span class="${SWITCH}"></span><span class="text-sm font-medium text-heading">${esc(word(p.label))}</span></label>`
          : `${label}<input ${at} type="number" inputmode="numeric" min="${p.min}" max="${p.max}" step="${p.step}" class="${FIELD} px-2.5">`;
      return `<div class="mb-2">${field}<p id="${id}-help" class="mt-1 text-xs text-body">${esc(word(p.help))}</p></div>`;
    }).join('');
  }
  /** The value a control holds, as a request carries it. */
  const valueOf = (el) => (el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' && Number.isNaN(Number(el.value)) ? el.value : Number(el.value));
  function fill(box, params) {
    for (const el of box.querySelectorAll('[data-parameter]')) {
      const v = (params.parameters || params)[el.dataset.parameter];
      if (el.type === 'checkbox') el.checked = v !== false; else el.value = String(v);
    }
  }

  g.WaveglassProfiles = { of, span, dialFor, tuned, following, offered, missing, stand, local, chosen, parted, controls, RULES, valueOf, fill, ID, OLD };
})(globalThis);

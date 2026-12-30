// The settings of a device, drawn from their descriptors (src/gear/params.js): a slider with its number for
// a range, a toggle for a switch, a list for a choice, a button for an action. Another device brings
// others, so nothing here names one. What is changed is asked for at once, `onSet(update, descriptor)`;
// those said to be advanced are folded away, and one that needs another says so while it cannot be used. The values travel in the address too,
// but for what puts a voltage on the antenna: a link is made by somebody else, so it leaves that as it is.
// `unmet` says what becomes of one whose need is not met: 'told', it stands there and says so, or 'hidden'.
(function () {
  const TOGGLE = `<span class="relative w-9 h-5 shrink-0 bg-neutral-quaternary rounded-full peer peer-focus-visible:ring-4 peer-focus-visible:ring-brand-medium peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-default-medium after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand peer-indeterminate:bg-danger peer-indeterminate:after:opacity-0 group-disabled:opacity-50"></span>`;
  const FIELD = 'bg-neutral-secondary-medium border border-default-medium text-heading text-sm rounded-base focus:ring-brand focus:border-brand';
  const CHECK = 'w-4 h-4 shrink-0 border border-default-medium rounded-xs bg-neutral-secondary-medium text-brand focus:ring-2 focus:ring-brand-soft';
  const BUTTON = 'w-full min-h-11 px-3 text-sm font-medium text-heading bg-neutral-secondary-medium border border-default-medium rounded-base hover:bg-neutral-tertiary-medium focus:ring-4 focus:outline-none focus:ring-neutral-tertiary';
  const P = window.WaveglassParams;

  window.WaveglassFrontEnd = ({ box, esc, word, say, onSet = () => {}, prefix = 'in', records = {}, unmet = 'told' }) => {
    // a server older than the word does not say it of its switch: the shipped records do, and one nobody knows counts as such
    const known = new Map(Object.values(records).flatMap((r) => (r.switches || []).map((s) => [s.id, !!s.powers_antenna])));
    // nor may a setting by the name of such a switch say that it is harmless
    const told = (limits) => ({ ...limits, ...(limits.params && { params: limits.params.map((x) => (x && known.get(x.key) ? { ...x, powers: true } : x)) }), switches: (limits.switches || []).map((s) => ({ ...s, powers_antenna: s.powers_antenna ?? known.get(s.id) ?? true })) });
    let params = [];
    let guarded = new Set(); // the names of all that may power the antenna, those the page cannot draw too
    let shown = '';
    const past = new Set(); // what an earlier device wrote in the address
    const el = (d) => document.getElementById(`${prefix}-${d.key}`);
    const number = (d) => document.getElementById(`${prefix}-${d.key}-number`);
    const valued = () => params.filter((d) => d.kind !== 'action');

    const CONTROL = {
      range: (d, id, name) => `<div class="flex items-center justify-between gap-2"><label for="${id}" class="text-sm font-medium text-heading">${name}</label>
          <span class="flex items-center gap-1 text-sm text-body"><input id="${id}-number" type="number" min="${d.min}" max="${d.max}" step="${d.step}" aria-label="${name}${d.unit ? `, ${esc(d.unit)}` : ''}" class="${FIELD} w-20 h-11 px-2 text-right tabular-nums disabled:opacity-50 disabled:cursor-not-allowed lg:h-9">${esc(d.unit || '')}</span></div>
          <input id="${id}" name="${esc(d.key)}" type="range" min="${d.min}" max="${d.max}" step="${d.step}" class="w-full h-11 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed lg:h-8">`,
      number: (d, id, name) => `<label for="${id}" class="block mb-1 text-sm font-medium text-heading">${name}${d.unit ? ` <span class="font-normal text-body">(${esc(d.unit)})</span>` : ''}</label>
          <input id="${id}" name="${esc(d.key)}" type="text" inputmode="decimal" autocomplete="off"${d.needed ? ' required' : ''} class="${FIELD} block w-full h-11 px-3 tabular-nums">`,
      switch: (d, id, name) => `<label class="flex min-h-11 items-center justify-between gap-3 cursor-pointer"><span class="text-sm font-medium text-heading">${name}</span>
          <input id="${id}" name="${esc(d.key)}" type="checkbox" class="sr-only peer">${TOGGLE}</label>`,
      choice: (d, id, name) => `<label for="${id}" class="block mb-1 text-sm font-medium text-heading">${name}</label>
          <select id="${id}" name="${esc(d.key)}" class="${FIELD} block w-full h-11 ps-2 pe-9 disabled:opacity-50 disabled:cursor-not-allowed">${d.options.map((o) => `<option value="${esc(o.value)}">${esc(word(o.name))}</option>`).join('')}</select>`,
      many: (d, id, name) => `<legend class="mb-1 text-sm font-medium text-heading">${name}</legend><div id="${id}" class="grid gap-x-4 sm:grid-cols-2">${d.options.map((o) => `
          <label class="flex min-h-11 items-center gap-3 text-sm text-heading cursor-pointer"><input name="${esc(d.key)}" value="${esc(o.value)}" type="checkbox" class="${CHECK}"><span class="min-w-0 [overflow-wrap:anywhere]">${esc(word(o.name))}</span></label>`).join('')}</div>`,
      text: (d, id, name) => `<label for="${id}" class="block mb-1 text-sm font-medium text-heading">${name}</label>
          <input id="${id}" name="${esc(d.key)}" type="${d.secret ? 'password' : 'text'}" autocomplete="off" autocapitalize="off" spellcheck="false"${d.hint ? ` placeholder="${esc(d.hint)}"` : ''}${d.needed ? ' required' : ''} class="${FIELD} block w-full h-11 px-3 placeholder:text-body">`,
      action: (d, id, name) => `<button id="${id}" type="button" class="${BUTTON}">${name}</button>${d.confirm ? `
          <div id="${id}-ask" class="hidden mt-2 p-3 space-y-2 border border-danger-subtle rounded-base bg-danger-soft"><p class="text-xs font-medium text-fg-danger-strong">${esc(word(d.confirm))}</p>
          <button id="${id}-yes" type="button" class="w-full min-h-11 px-3 text-sm font-medium text-white bg-danger rounded-base hover:bg-danger-strong focus:ring-4 focus:outline-none focus:ring-danger-medium">${name}</button></div>` : ''}`,
    };
    const control = (d) => `<fieldset data-param="${esc(d.key)}" class="group min-w-0">${CONTROL[d.kind](d, `${prefix}-${esc(d.key)}`, esc(word(d.name)))}${d.powers ? `<p id="${prefix}-${esc(d.key)}-powers" class="pb-1 text-xs text-fg-danger-strong">${esc(say('It puts a voltage on the antenna: only with an antenna or amplifier made for it.'))}</p>` : ''}${d.needs ? `<p id="${prefix}-${esc(d.key)}-needs" class="hidden text-xs text-body">${esc(needs(d))}</p>` : ''}${d.help ? `<p id="${prefix}-${esc(d.key)}-help" class="mt-1 text-xs text-body">${esc(word(d.help))}</p>` : ''}<p id="${prefix}-${esc(d.key)}-wrong" class="hidden mt-1 text-sm font-medium text-fg-danger-strong [overflow-wrap:anywhere]"></p></fieldset>`;
    function needs(d) {
      const on = params.find((x) => x.key === d.needs.key);
      const name = (v) => (on.kind === 'switch' ? (v ? say('on') : say('off')) : word(on.options.find((o) => o.value === v).name));
      return say('Needs {1}: {2}', word(on.name), d.needs.is.map(name).join(' / '));
    }

    const boxes = (d) => [...el(d).querySelectorAll('input')];
    function put(d, value) {
      const v = P.fit(d, value);
      if (d.kind === 'many') { for (const b of boxes(d)) b.checked = (v || []).includes(b.value); return; }
      if (d.kind === 'switch') { el(d).checked = v; doubt(d, value === null); } else el(d).value = d.kind === 'number' ? P.written(d, v) : String(v);
      if (d.kind === 'range') number(d).value = String(v);
    }
    const get = (d) => P.fit(d, d.kind === 'switch' ? el(d).checked : d.kind === 'number' ? P.typed(d, el(d).value)
      : d.kind === 'many' ? boxes(d).filter((b) => b.checked).map((b) => b.value) : el(d).value);
    /** What is said of a setting under it, by the ids of those that are there. */
    const said = new Map();
    function describe(d, what, on) {
      const its = said.get(d.key) || said.set(d.key, new Set()).get(d.key);
      if (on) its.add(what); else its.delete(what);
      if (its.size) el(d).setAttribute('aria-describedby', [...its].map((x) => `${prefix}-${d.key}-${x}`).join(' ')); else el(d).removeAttribute('aria-describedby');
    }
    /** A switch nobody knows the state of is shown as neither on nor off, and it is said under it. */
    function doubt(d, on) {
      el(d).indeterminate = on;
      const p = document.getElementById(`${prefix}-${d.key}-wrong`);
      p.textContent = on ? say('Whether it is on is unknown.') : '';
      p.classList.toggle('hidden', !on);
      describe(d, 'wrong', on);
    }
    /** What "back to the defaults" sets. A switch goes off; a setting that may power the antenna is left as it is, as its "off" may be the dangerous side. */
    const reset = () => valued().filter((d) => d.default !== undefined && !(d.powers && d.via === 'settings'));
    /** What follows from the values: which settings work now, and whether any is off its default. */
    function settle() {
      const works = P.allowed(params, get);
      for (const d of params.filter((x) => x.needs)) {
        el(d).closest('fieldset').disabled = !works.has(d.key);
        el(d).closest('fieldset').classList.toggle('hidden', unmet === 'hidden' && !works.has(d.key));
        describe(d, 'needs', !works.has(d.key));
        document.getElementById(`${prefix}-${d.key}-needs`).classList.toggle('hidden', works.has(d.key));
      }
      const b = document.getElementById(`${prefix}-defaults`);
      if (b) b.disabled = reset().every((d) => get(d) === P.initial(d));
    }
    const ask = (d, value) => { onSet(P.update([[d, value]]), d); settle(); };
    function listen(d) {
      if (d.powers) describe(d, 'powers', true);
      if (d.help) describe(d, 'help', true);
      if (d.kind === 'range') {
        el(d).addEventListener('input', () => { number(d).value = el(d).value; });
        number(d).addEventListener('change', () => { put(d, number(d).value); ask(d, get(d)); });
      }
      if (d.kind !== 'action') { el(d).addEventListener('change', () => ask(d, get(d))); return; }
      if (!d.confirm) { el(d).addEventListener('click', () => ask(d, true)); return; }
      const asks = document.getElementById(`${prefix}-${d.key}-ask`);
      el(d).addEventListener('click', () => asks.classList.toggle('hidden'));
      document.getElementById(`${prefix}-${d.key}-yes`).addEventListener('click', () => { asks.classList.add('hidden'); el(d).focus(); ask(d, true); });
    }

    /** The controls of another device; the same ones are left as they are. Returns its descriptors. */
    function paint(limits) {
      const its = told(limits);
      guarded = new Set([...its.switches.filter((s) => s.powers_antenna).map((s) => s.id), ...(its.params || []).filter((x) => x && x.powers !== false).map((x) => x.key)]);
      const { params: now, refused } = P.of(its);
      return show(now, refused);
    }
    /** The controls of these descriptors, whoever they are of. */
    function show(now, refused = []) {
      const text = JSON.stringify(now);
      if (text === shown) return params;
      shown = text;
      said.clear();
      for (const why of refused) console.warn(`a setting left out: ${why}`);
      for (const d of params) past.add(d.key);
      params = now;
      const plain = params.filter((d) => !d.advanced);
      const more = params.filter((d) => d.advanced);
      box.innerHTML = plain.map(control).join('') + (more.length ? `<details id="${prefix}-advanced"><summary class="flex min-h-11 items-center text-sm font-medium text-fg-brand cursor-pointer hover:underline">${say('Advanced settings')}</summary><div class="space-y-3 pb-2">${more.map(control).join('')}</div></details>` : '')
        + (reset().length ? `<button id="${prefix}-defaults" type="button" class="min-h-11 text-xs font-medium text-fg-brand hover:underline disabled:text-body disabled:no-underline lg:min-h-8">${say('Back to the defaults')}</button>` : '');
      for (const d of params) listen(d);
      if (reset().length) document.getElementById(`${prefix}-defaults`).addEventListener('click', () => {
        for (const d of reset()) put(d, P.initial(d));
        onSet(P.update(reset().map((d) => [d, P.initial(d)])), null);
        settle();
      });
      return params;
    }
    function fill(p) {
      for (const d of valued()) put(d, P.held(d, p) === undefined ? P.initial(d) : P.held(d, p));
      settle();
    }
    /** Every switch that puts a voltage on the antenna goes off, and nobody is told. Returns their keys. */
    function unpower() {
      const its = params.filter((d) => d.powers);
      for (const d of its) put(d, false);
      settle();
      return its.map((d) => d.key);
    }
    /** Says under a setting why its value is not taken, and puts the reader there; '' takes that back. */
    function refuse(key, why) {
      const d = params.find((x) => x.key === key);
      const p = document.getElementById(`${prefix}-${key}-wrong`);
      p.textContent = why;
      p.classList.toggle('hidden', !why);
      describe(d, 'wrong', !!why);
      const at = d.kind === 'many' ? boxes(d)[0] : el(d);
      at.toggleAttribute('aria-invalid', !!why);
      if (!why) return;
      const folded = at.closest('details');
      if (folded) folded.open = true;
      at.focus();
    }
    /** The keys of those that work now. */
    const working = () => P.allowed(params, get);
    /** What the controls stand at, but for a described setting that may power the antenna: what it stands at may be unknown, and a change of it is asked for by itself. */
    const read = () => P.update(valued().filter((d) => !(d.powers && d.via === 'settings')).map((d) => [d, get(d)]));
    /** The switches that an address would turn on and that no address touches, by their names. */
    const heldBack = (q) => params.filter((d) => d.powers && q.get(d.key) === '1').map((d) => word(d.name));
    /** The switches that put a voltage on the antenna and are on in this tuning, by their keys. */
    const powered = (p) => params.filter((d) => d.powers && P.held(d, p)).map((d) => d.key);
    /** A tuning that is sent again after a question, without what puts a voltage on the antenna: its "on" may be an old one. */
    function harmless({ switches, settings, ...rest }) {
      const without = (all) => Object.fromEntries(Object.entries(all).filter(([id]) => !guarded.has(id)));
      return { ...without(rest), ...(switches && { switches: without(switches) }), ...(settings && { settings: without(settings) }) };
    }
    /** What the address asks of this device; what it says of another one is left out. */
    const says = (d, v) => d.kind !== 'range' || (v.trim() !== '' && Number.isFinite(Number(v))); // `lna=loud` asks for nothing, not for the least
    const fromUrl = (q) => P.update(valued().filter((d) => q.has(d.key) && !d.powers && says(d, q.get(d.key))).map((d) => [d, d.kind === 'switch' ? q.get(d.key) === '1' : P.fit(d, q.get(d.key))]));
    function toUrl(q, p) {
      for (const id of past) q.delete(id);
      for (const [id, v] of Object.entries(values(p))) q.set(id, String(v));
      for (const d of params) if (d.powers) q.delete(d.key);
    }
    /** Every setting of a tuning by its key, a switch as 0 or 1. */
    const values = (p) => Object.fromEntries(valued().map((d) => [d.key, P.held(d, p)]).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v]));
    const text = (p) => window.WaveglassFrontEnd.text(Object.fromEntries(valued().filter((d) => d.group === 'gain').map((d) => [d.key, d.kind === 'switch' && P.held(d, p) !== null ? !!P.held(d, p) : P.held(d, p)])));
    return { paint, show, fill, unpower, refuse, working, read, heldBack, powered, harmless, fromUrl, toUrl, values, text };
  };
  /** A frame's gains in words: the stages with their dB, the switches that are on, and with a question mark the ones nobody knows of. */
  window.WaveglassFrontEnd.text = (gain) => {
    const all = Object.entries(gain).map(([id, v]) => [id.toUpperCase(), v]);
    return [`${all.filter(([, v]) => typeof v === 'number').map(([n, v]) => `${n} ${v}`).join(' · ')} dB`,
      ...all.filter(([, v]) => v === true || v === null).map(([n, v]) => (v ? n : `${n} ?`))].join(' · ');
  };
})();

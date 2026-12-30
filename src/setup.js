// The radios this server runs, set up in the page: found, added, named, switched on and off, given the
// tuning they start with, exported and imported (GET, POST, PUT /api/radios, PATCH and DELETE
// /api/radios/<id>; native/server/front.rs). Every control of a radio comes from its driver's record,
// so another driver needs nothing here.
//
// A form is a draft until it is saved: how a radio fares is read every two seconds beside it and never
// into it. A radio somebody else changed meanwhile is shown both ways, and the operator chooses.
//
//   setup = WaveglassSetup({ $, say, word, heard, covered, server, onToggle, openRadio, jobs })
//     setup.open(), setup.close(), setup.isOpen(), setup.keyed(), setup.install(driver, { name, serial, key }, start)
//     server() gives { ask(method, path, body), params(id), demo } in place of this page's server, or null
//     openRadio(id, sound) opens a radio, with its sound when its job is to listen
//     jobs is { spec, sources } of src/job-form.js: what a radio does by itself is set in its card
//     setup.server is this page's server, { ask, params }: src/job-view.js sets the job of one radio there
(function () {
  const EVERY_MS = 2000;
  const KEY = 'waveglass.admin';
  const BTN = 'inline-flex min-h-11 items-center justify-center px-3 text-sm font-medium rounded-base focus:outline-none focus:ring-4 disabled:opacity-50';
  const SECOND = `${BTN} text-heading bg-neutral-secondary-medium border border-default-medium hover:bg-neutral-tertiary-medium focus:ring-neutral-tertiary`;
  const FIRST = `${BTN} text-white bg-brand hover:bg-brand-strong focus:ring-brand-medium`;
  const DANGER = `${BTN} text-white bg-danger hover:bg-danger-strong focus:ring-danger-medium`;
  const INPUT = 'block h-11 w-full px-3 text-sm bg-neutral-secondary-medium border border-default-medium text-heading rounded-base focus:ring-brand focus:border-brand';
  const LABEL = 'block mb-1 text-sm font-medium text-heading';
  const CHECK = 'w-5 h-5 shrink-0 border border-default-medium rounded-xs bg-neutral-secondary-medium text-brand focus:ring-2 focus:ring-brand-soft';
  const CARD = 'rounded-base border border-default bg-neutral-primary-soft p-4 shadow-xs sm:p-6';
  const TONE = { up: 'rounded-full bg-success', starting: 'rounded-full border-2 border-warning', stopping: 'rounded-full border-2 border-warning', failed: 'rounded-xs bg-danger', off: 'rounded-full border-2 border-default-strong' };
  const NOTICE = { bad: ['border-danger-subtle', 'bg-danger-soft', 'text-fg-danger-strong'], good: ['border-success-subtle', 'bg-success-soft', 'text-fg-success-strong'] };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const { own, same, changed, idOf, standing, plan } = window.WaveglassSetupModel;

  window.WaveglassSetup = ({ $, say, word, heard, covered, server, onToggle, openRadio, jobs }) => {
    const view = $('setup');
    const list = $('setup-list');
    const side = $('setup-side');
    const cards = new Map(); // id: { li, base: the radio the draft was made from, open }
    let all = null; // the last answer
    let timer = 0;
    let from = null; // the focus before the view

    /** This page's server, with the key this tab holds. */
    const here = {
      async ask(method, path, body) {
        const res = await fetch(`api/radios${path}`, { method, cache: 'no-store', body: body && JSON.stringify(body),
          headers: { Authorization: `Bearer ${sessionStorage.getItem(KEY) || ''}`, ...(body && { 'Content-Type': 'application/json' }) } });
        const said = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(said.error || res.statusText), { status: res.status, field: said.field });
        return said;
      },
      async params(id) {
        const res = await fetch(`api/params?bridge=${encodeURIComponent(id)}`, { cache: 'no-store' });
        const said = await res.json();
        if (!res.ok) throw new Error(said.error || res.statusText);
        delete said.ppm; // the device's, kept by itself: no part of what a radio starts with
        return said;
      },
    };
    let to = here;

    const isOpen = () => !view.classList.contains('hidden');
    const drafts = () => [...cards.values()].filter((c) => (c.li.querySelector('[data-settings]') && !same(read(c), own(c.base))) || (c.job && c.job.draft()));
    function notice(text, kind = 'bad') {
      const p = $('setup-state');
      p.classList.remove(...NOTICE.bad, ...NOTICE.good);
      p.classList.add(...NOTICE[kind]);
      p.classList.toggle('hidden', !text);
      p.textContent = text;
    }

    // ---- one radio -------------------------------------------------------------------------------
    const driver = (id) => (all && all.drivers[id]) || { label: id, rates: [], gains: [], switches: [], freq: { min: 0, max: 0 } };
    /** A gain or a switch at the start: what is configured, else the driver's own. */
    const at = (start, form, x) => { const v = (start[form] || {})[x.id]; return v !== undefined ? v : start[x.id] !== undefined ? start[x.id] : x.default; };

    function form(r) {
      const d = driver(r.driver);
      const n = `setup-${r.id}`;
      const field = (name, label, control, help = '') => `<div><label for="${n}-${name}" class="${LABEL}">${label}</label>${control}${help && `<p id="${n}-${name}-help" class="mt-1 text-xs text-body">${help}</p>`}</div>`;
      const gains = d.gains.map((g) => field(`gain-${g.id}`, `${esc(word(g.label))} <output class="font-normal text-body">${at(r.start, 'gains', g)} dB</output>`,
        `<input id="${n}-gain-${g.id}" data-gain="${esc(g.id)}" type="range" min="${g.min}" max="${g.max}" step="${g.step}" value="${at(r.start, 'gains', g)}" class="block h-11 w-full cursor-pointer accent-brand">`)).join('');
      const switches = d.switches.map((x) => `<label class="flex min-h-11 items-center gap-3 text-sm text-heading"><input data-switch="${esc(x.id)}" type="checkbox" class="${CHECK}"${at(r.start, 'switches', x) ? ' checked' : ''}>
          <span>${esc(word(x.label))}${x.powers_antenna ? `<span class="block text-xs text-fg-danger-strong">${say('It puts a voltage on the antenna: only with an antenna or amplifier made for it.')}</span>` : ''}</span></label>`).join('');
      return `<form data-settings class="mt-4 space-y-6 border-t border-default pt-4" novalidate>
        <div data-theirs class="hidden rounded-base border border-warning-subtle bg-warning-soft p-4 text-sm text-fg-warning"></div>
        <div class="grid gap-4 sm:grid-cols-2">
          ${field('name', say('Name'), `<input id="${n}-name" data-name maxlength="64" value="${esc(r.name)}" class="${INPUT}">`)}
          ${field('serial', say('Serial number of the device'), `<input id="${n}-serial" data-serial autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(r.device.serial || '')}" aria-describedby="${n}-serial-help" class="${INPUT}">`,
    say('It tells two radios of one kind apart. Empty takes the only one plugged in.'))}
        </div>
        <fieldset class="space-y-4"><legend class="mb-3 text-base font-semibold text-heading">${say('It starts with')}</legend>
          <div class="grid gap-4 sm:grid-cols-2">
            ${field('freq', say('Frequency, MHz'), `<input id="${n}-freq" data-freq type="text" inputmode="decimal" autocomplete="off" value="${r.start.freq ? r.start.freq / 1e6 : ''}" aria-describedby="${n}-freq-help" class="${INPUT}">`,
    say('From {1} to {2} MHz; empty is the driver\'s own.', d.freq.min / 1e6, d.freq.max / 1e6))}
            ${field('rate', say('Bandwidth'), `<select id="${n}-rate" data-rate class="${INPUT}">${d.rates.map((x) => `<option value="${x}"${x === (r.start.rate || d.default_rate) ? ' selected' : ''}>${x / 1e6} MS/s</option>`).join('')}</select>`)}
            ${gains}
          </div>
          ${switches}
          <button type="button" data-do="take" class="${SECOND}">${say('Take the tuning it has now')}</button>
        </fieldset>
        <p data-error role="alert" class="hidden text-sm font-medium text-fg-danger-strong"></p>
        <div class="flex flex-wrap gap-2"><button type="submit" class="${FIRST}">${say('Save')}</button>
          <button type="button" data-do="undo" class="${SECOND}">${say('Discard changes')}</button>
          <button type="button" data-do="remove" class="${SECOND} ms-auto">${say('Remove')}</button></div>
      </form>`;
    }

    /** The radio as the form has it; what the form does not show stays as it is. */
    function read(card) {
      const { li, base } = card;
      const f = li.querySelector('[data-settings]');
      const d = driver(base.driver);
      const start = structuredClone(card.taken || base.start);
      const was = structuredClone(start);
      const freq = f.querySelector('[data-freq]').value.trim().replace(',', '.');
      if (freq === '') delete start.freq; else start.freq = Math.round(Number(freq) * 1e6);
      const rate = Number(f.querySelector('[data-rate]').value);
      if (rate !== (was.rate || d.default_rate)) start.rate = rate;
      for (const [form, sel, value] of [['gains', 'gain', (el) => Number(el.value)], ['switches', 'switch', (el) => el.checked]]) {
        for (const el of f.querySelectorAll(`[data-${sel}]`)) {
          const x = d[form].find((y) => y.id === el.dataset[sel]);
          if (value(el) === at(was, form, x)) continue;
          delete start[x.id]; // the older form of the same setting would contradict it
          start[form] = { ...start[form], [x.id]: value(el) };
        }
      }
      const device = { ...base.device };
      const serial = f.querySelector('[data-serial]').value.trim();
      if (serial) device.serial = serial; else delete device.serial;
      return { ...own(base), name: f.querySelector('[data-name]').value.trim(), device, start };
    }

    /** Why a draft cannot be saved, or ''. */
    function wrong(r) {
      const d = driver(r.driver);
      if (!r.name) return say('Give the radio a name.');
      const f = r.start.freq;
      if (f !== undefined && !(f >= d.freq.min && f <= d.freq.max)) return say('This radio tunes from {1} to {2} MHz.', d.freq.min / 1e6, d.freq.max / 1e6);
      return '';
    }

    const STATE = () => ({ up: say('runs'), starting: say('starting'), stopping: say('stopping'), failed: say('does not run'), off: say('switched off') });
    const DEVICE = () => ({ streaming: say('is received now'), idle: say('waits for a listener'), failing: say('its device does not work'), taken: say('its device belongs to another radio') });

    function paintState(card, r) {
      const s = r.state || { process: 'off' };
      const q = (sel) => card.li.querySelector(sel);
      q('[data-title]').textContent = r.name;
      q('[data-dot]').className = `inline-block w-3 h-3 shrink-0 ${TONE[s.process]}`;
      const text = [STATE()[s.process], DEVICE()[s.device], word(driver(r.driver).label), r.device.serial].filter(Boolean).join(' · ');
      if (q('[data-about]').textContent !== text) q('[data-about]').textContent = text;
      const why = s.error ? heard(s.error) : '';
      q('[data-why]').textContent = why;
      q('[data-why]').classList.toggle('hidden', !why);
      const works = r.job || (s.job && s.job.why);
      q('[data-job-now]').textContent = works ? say('Its job: {1}', window.WaveglassJobForm.line(r.job, s.job, { say, word, spec: jobs.spec })) : '';
      q('[data-job-now]').classList.toggle('hidden', !works);
      if (card.job) card.job.paint(r, all.drivers[r.driver]);
      q('[data-on]').checked = r.enabled;
      q('[data-do="open"]').hidden = s.process !== 'up' || !!to.demo;
    }

    function unfold(card, on) {
      const old = card.li.querySelector('[data-settings]');
      if (old) old.remove();
      card.taken = null;
      card.li.querySelector('[data-do="edit"]').setAttribute('aria-expanded', String(on));
      if (on) card.li.insertAdjacentHTML('beforeend', form(card.base));
    }

    /** The radio's job, set in its card. */
    function work(card, on) {
      const box = card.li.querySelector('[data-job]');
      card.li.querySelector('[data-do="job"]').setAttribute('aria-expanded', String(on));
      box.classList.toggle('hidden', !on);
      box.textContent = '';
      card.job = null;
      if (!on) return;
      const { id } = card.base;
      card.job = window.WaveglassJobForm({ root: box, prefix: `job-${id}`, say, word, heard, esc, ...jobs, note: (text) => notice(text, 'good'),
        async send(body) {
          try { paint(await to.ask('PATCH', `/${id}`, body)); } catch (e) {
            if (e.status === 401 || e.status === 403) failed(e);
            if (e.status === 409) await refresh();
            throw e;
          }
        } });
      card.job.paint(all.radios.find((r) => r.id === id), all.drivers[card.base.driver]);
    }

    const LABELS = () => ({ name: say('Name'), driver: say('Kind'), device: say('Device'), start: say('It starts with'), enabled: say('On'), job: say('Job') });
    const VALUES = { name: String, driver: (id) => word(driver(id).label), device: summary, start: summary, enabled: (on) => (on ? say('yes') : say('no')),
      job: (job) => window.WaveglassJobForm.line(job, null, { say, word, spec: jobs.spec }) };
    /** The fields `keys` as a radio has them, in words. */
    const fields = (keys, r) => keys.map((k) => `${LABELS()[k]}: ${VALUES[k](own(r)[k])}`);
    /** A tuning in a line: whatever is in it. */
    function summary(v) {
      const parts = Object.entries(v).flatMap(([k, x]) => (x && typeof x === 'object' ? Object.entries(x) : [[k, x]]))
        .map(([k, x]) => `${k} ${['freq', 'listen'].includes(k) ? `${x / 1e6} MHz` : x}`);
      return parts.length ? parts.join(', ') : say('nothing of its own');
    }

    /** Somebody saved this radio while its draft was open: both are shown. */
    function clash(card, now) {
      if (card.theirs && card.theirs.revision === now.revision) return; // shown already
      card.theirs = now;
      const box = card.li.querySelector('[data-theirs]');
      box.innerHTML = `<p class="font-semibold">${say('Somebody changed this radio meanwhile.')}</p><ul class="my-2 list-disc ps-5">${fields(changed(card.base, now), now).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <div class="flex flex-wrap gap-2"><button type="button" data-do="theirs" class="${SECOND}">${say('Take theirs')}</button><button type="button" data-do="mine" class="${SECOND}">${say('Keep mine and save it')}</button></div>`;
      box.classList.remove('hidden');
    }

    /** Where a program reads this radio, or an agent uses it. */
    function ways(id) {
      const base = to.demo ? 'http://127.0.0.1:8073/' : window.location.href;
      const at = (path) => new URL(`${path}?bridge=${encodeURIComponent(id)}`, base).href;
      const rows = [[say('Spectrum, as server-sent events'), at('api/stream')], [say('Sound, 16-bit PCM at 48 kHz, left and right'), at('api/audio')],
        [say('Several streams on one connection, WebSocket'), new URL('api/ws', base).href.replace(/^http/, 'ws')],
        [say('and then send'), JSON.stringify({ subscribe: { id: 1, stream: 'frames', bridge: id } })],
        [say('An agent, over MCP'), `claude mcp add --transport http waveglass-${id} '${at('mcp')}'`]];
      return `<details data-ways class="mt-2"><summary class="flex min-h-11 cursor-pointer items-center text-sm font-medium text-fg-brand">${say('Addresses for programs and agents')}</summary>
        <dl class="space-y-3 pb-2">${rows.map(([what, where]) => `<div><dt class="text-sm text-body">${what}</dt><dd class="mt-1"><code class="block select-all rounded-base bg-neutral-secondary-medium px-3 py-2 text-sm text-heading [overflow-wrap:anywhere]">${esc(where)}</code></dd></div>`).join('')}</dl></details>`;
    }

    /** An answer in full: the server leaves out what is empty. */
    const whole = (answer) => ({ ...answer, radios: answer.radios.map((r) => ({ ...r, ...own(r) })) });
    function paint(answer) {
      all = whole(answer);
      for (const [id, card] of cards) if (!all.radios.some((r) => r.id === id)) { card.li.remove(); cards.delete(id); }
      for (const r of all.radios) {
        let card = cards.get(r.id);
        if (!card) {
          const li = document.createElement('li');
          li.className = CARD;
          li.dataset.radio = r.id;
          li.innerHTML = `<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span data-dot aria-hidden="true"></span>
              <div class="min-w-0 flex-1 basis-48"><h3 data-title class="truncate text-lg font-semibold text-heading"></h3><p data-about class="text-sm text-body"></p><p data-job-now class="hidden text-sm text-body"></p></div>
              <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-heading"><input data-on type="checkbox" role="switch" class="sr-only peer">
                <span class="relative h-6 w-11 rounded-full border border-default-medium bg-neutral-quaternary peer-checked:bg-brand peer-focus-visible:ring-4 peer-focus-visible:ring-brand-medium after:absolute after:start-0.5 after:top-0.5 after:h-4.5 after:w-4.5 after:rounded-full after:bg-white after:transition-transform motion-reduce:after:transition-none peer-checked:after:translate-x-5" aria-hidden="true"></span>${say('On')}</label>
              <button type="button" data-do="open" class="${SECOND}">${say('Listen')}</button>
              <button type="button" data-do="job" aria-expanded="false" class="${SECOND}">${say('Job')}</button>
              <button type="button" data-do="edit" aria-expanded="false" class="${SECOND}">${say('Settings')}</button>
            </div><p data-why class="hidden mt-2 text-sm text-fg-danger-strong [overflow-wrap:anywhere]"></p><div data-job class="hidden mt-4 border-t border-default pt-4"></div>${ways(r.id)}`;
          list.append(li);
          card = { li, base: r };
          cards.set(r.id, card);
        } else {
          const open = !!card.li.querySelector('[data-settings]');
          const now = standing(open && read(card), card.base, r);
          if (now === 'keep') card.base = r;
          if (now === 'clash') clash(card, r);
          if (now === 'renew') {
            card.base = r;
            if (open) unfold(card, true);
          }
        }
        paintState(card, r);
      }
      $('setup-key').classList.add('hidden');
      $('setup-main').classList.remove('hidden');
      list.classList.toggle('hidden', !all.radios.length);
      if (!all.radios.length && side.classList.contains('hidden')) {
        aside(`<h3 class="text-lg font-semibold text-heading">${say('No radio yet')}</h3><p class="mt-1 text-sm text-body">${say('Plug one in and press Find devices, or add the simulated one by hand to look around.')}</p>`, 'empty');
      } else if (all.radios.length && side.dataset.what === 'empty') aside('');
    }

    /** An answer to a change, or what went wrong. */
    async function change(work, done = '') {
      try {
        paint(await work());
        notice(done, 'good');
        return true;
      } catch (e) {
        failed(e);
        return false;
      }
    }
    function failed(e) {
      if (e.status === 401 || e.status === 403) {
        $('setup-main').classList.add('hidden');
        $('setup-key').classList.remove('hidden');
        // the first time nothing is wrong: nobody gave a key yet
        notice(e.status === 401 && !sessionStorage.getItem(KEY) ? '' : heard(e.message));
        return;
      }
      if (e.status === 404 && !all) {
        notice(say('This server runs the one radio it was started with. The command waveglass serve runs many, and they are set up here.'));
        return;
      }
      notice(heard(e.message));
    }
    async function refresh() {
      if (!isOpen() || $('setup-main').classList.contains('hidden')) return;
      try { paint(await to.ask('GET', '')); } catch (e) { failed(e); }
    }

    // ---- the panel for what is not one radio's: found devices, a new one, an import -------------
    function aside(html, what = '') {
      side.innerHTML = html;
      side.dataset.what = what;
      side.classList.toggle('hidden', !html);
    }
    const CLOSE = () => `<button type="button" data-do="aside-close" class="${SECOND}">${say('Cancel')}</button>`;
    async function add(name, kind, device) {
      const id = idOf(name, all.radios.map((r) => r.id));
      if (!(await change(() => to.ask('POST', '', { id, name, driver: kind, device }), say('{1} is added and switched off: look at its settings, then switch it on.', name)))) return;
      aside('');
      const card = cards.get(id);
      unfold(card, true);
      card.li.scrollIntoView({ block: 'nearest' });
      card.li.querySelector('[data-name]').focus();
    }
    async function find() {
      $('setup-find').disabled = true;
      aside(`<p role="status" class="text-sm text-body">${say('Looking for devices, which takes a few seconds …')}</p>`, 'found');
      try {
        const { devices } = await to.ask('GET', '/found');
        const rows = devices.map((d, i) => `<li class="flex flex-wrap items-center gap-3 border-t border-default py-3 first:border-t-0"><div class="min-w-0 flex-1 basis-48"><p class="font-medium text-heading">${esc(d.label || driver(d.driver).label)}</p>
            <p class="text-sm text-body">${esc([word(driver(d.driver).label), d.serial].filter(Boolean).join(' · '))}</p></div>
            ${d.radio ? `<span class="text-sm text-body">${say('set up as {1}', esc((all.radios.find((r) => r.id === d.radio) || {}).name || d.radio))}</span>` : `<button type="button" data-found="${i}" class="${FIRST}">${say('Add')}</button>`}</li>`).join('');
        aside(`<h3 class="text-lg font-semibold text-heading">${say('Devices plugged in')}</h3>${rows ? `<ul class="my-2">${rows}</ul>` : `<p class="my-2 text-sm text-body">${say('None was found. Check the cable, and that no other program holds the device.')}</p>`}${CLOSE()}`, 'found');
        side.querySelectorAll('[data-found]').forEach((b) => b.addEventListener('click', () => {
          const d = devices[Number(b.dataset.found)];
          add(word(driver(d.driver).label), d.driver, d.serial ? { serial: d.serial } : {});
        }));
      } catch (e) {
        aside('');
        failed(e);
      }
      $('setup-find').disabled = false;
    }
    function byHand() {
      const kinds = Object.entries(all.drivers).map(([id, d]) => `<option value="${esc(id)}">${esc(word(d.label))}${d.tested ? '' : ` (${say('not tested on hardware')})`}</option>`).join('');
      const broken = Object.entries(all.broken || {}).map(([id, why]) => `<li class="py-1"><code>${esc(id)}</code> ${esc(why)}</li>`).join('');
      aside(`<h3 class="text-lg font-semibold text-heading">${say('A new radio')}</h3><form id="setup-new" class="mt-3 space-y-4" novalidate><div class="grid gap-4 sm:grid-cols-2">
          <div><label for="setup-new-name" class="${LABEL}">${say('Name')}</label><input id="setup-new-name" maxlength="64" class="${INPUT}"></div>
          <div><label for="setup-new-driver" class="${LABEL}">${say('Kind')}</label><select id="setup-new-driver" class="${INPUT}">${kinds}</select></div></div>
        <div class="flex gap-2"><button type="submit" class="${FIRST}">${say('Add')}</button>${CLOSE()}</div></form>
        ${broken && `<div class="mt-4 rounded-base border border-warning-subtle bg-warning-soft p-4 text-sm text-fg-warning"><p class="font-medium">${say('Drivers of your own that make no record')}</p><ul class="mt-1 break-words">${broken}</ul></div>`}`, 'new');
      $('setup-new').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const name = $('setup-new-name').value.trim();
        if (!name) { notice(say('Give the radio a name.')); $('setup-new-name').focus(); return; }
        add(name, $('setup-new-driver').value, {});
      });
      $('setup-new-name').focus();
    }

    function exported() {
      const a = document.createElement('a');
      const file = { schema: all.schema, revision: all.revision, radios: all.radios.map(own) };
      a.href = URL.createObjectURL(new Blob([`${JSON.stringify(file, null, 1)}\n`], { type: 'application/json' }));
      a.download = 'waveglass-radios.json';
      a.click();
      URL.revokeObjectURL(a.href);
    }
    /** What an import would do, before it does it. */
    async function preview(file) {
      let next;
      try {
        next = JSON.parse(await file.text());
        if (next.schema !== all.schema || !Array.isArray(next.radios)) throw new Error('schema');
      } catch (_) {
        notice(say('{1} is not an export of radios.', file.name));
        return;
      }
      const LINE = { added: (l) => say('{1} is added, switched off', l.radio.name), removed: (l) => say('{1} is removed', l.old.name),
        same: (l) => say('{1} stays as it is', l.old.name), changed: (l) => say('{1} changes: {2}', l.old.name, fields(l.fields, l.radio).join('; ')) };
      const lines = plan(all.radios, next.radios).map((l) => LINE[l.what](l));
      aside(`<h3 class="text-lg font-semibold text-heading">${say('This import changes the radios')}</h3><ul class="my-3 list-disc ps-5 text-sm text-body">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        <p class="mb-3 text-sm text-body">${say('No import switches a voltage on an antenna on.')}</p><div class="flex gap-2"><button type="button" data-do="import" class="${FIRST}">${say('Import')}</button>${CLOSE()}</div>`, 'import');
      const at = all.revision;
      side.querySelector('[data-do="import"]').addEventListener('click', async () => {
        if (await change(() => to.ask('PUT', '', { revision: at, radios: next.radios.map(own) }), say('The radios are imported.'))) aside('');
      });
      side.querySelector('[data-do="import"]').focus();
    }

    // ---- what a card's controls do --------------------------------------------------------------
    async function save(card, revision = card.base.revision) {
      const r = read(card);
      const why = wrong(r);
      const error = card.li.querySelector('[data-error]');
      error.textContent = why;
      error.classList.toggle('hidden', !why);
      if (why) return;
      try {
        const { name, device, start } = r;
        const answer = await to.ask('PATCH', `/${r.id}`, { revision, name, device, start });
        card.base = whole(answer).radios.find((x) => x.id === r.id);
        card.theirs = null;
        unfold(card, false);
        paint(answer);
        const runs = card.base.enabled && !same(start, {}) ? say('{1} is saved. A running radio keeps its tuning; this one is for its next start.', name) : say('{1} is saved.', name);
        notice(runs, 'good');
        card.li.querySelector('[data-do="edit"]').focus();
      } catch (e) {
        if (e.status === 409) refresh(); else failed(e); // refresh shows what stands now beside the draft
      }
    }
    const DO = {
      edit: (card) => { unfold(card, !card.li.querySelector('[data-settings]')); const n = card.li.querySelector('[data-name]'); if (n) n.focus(); },
      undo: (card) => { if (card.theirs) card.base = card.theirs; card.theirs = null; unfold(card, false); card.li.querySelector('[data-do="edit"]').focus(); },
      theirs: (card) => { card.base = card.theirs; card.theirs = null; unfold(card, true); },
      mine: (card) => save(card, card.theirs.revision),
      job: (card) => { work(card, !card.job); if (card.job) card.li.querySelector('[data-job] select').focus(); },
      open: (card) => openRadio(card.base.id, (card.base.job || {}).kind === 'listen'),
      async take(card) {
        try {
          const now = await to.params(card.base.id);
          const draft = read(card);
          const shown = { ...card.base, name: draft.name, device: draft.device, start: now };
          unfold(card, true);
          card.li.querySelector('[data-settings]').outerHTML = form(shown);
          card.taken = now;
        } catch (e) { failed(e); }
      },
      remove(card, button) {
        if (!button.dataset.sure) { // asked in the button itself, and forgotten when the focus leaves it
          button.dataset.sure = '1';
          button.className = `${DANGER} ms-auto`;
          button.textContent = say('Really remove {1}?', card.base.name);
          button.addEventListener('blur', () => { delete button.dataset.sure; button.className = `${SECOND} ms-auto`; button.textContent = say('Remove'); }, { once: true });
          return;
        }
        change(() => to.ask('DELETE', `/${card.base.id}?revision=${card.base.revision}`), say('{1} is removed.', card.base.name));
      },
    };
    const cardOf = (el) => cards.get((el.closest('[data-radio]') || { dataset: {} }).dataset.radio);
    view.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-do]');
      if (!b) return;
      if (b.dataset.do === 'aside-close') { aside(''); paint(all); return; }
      const card = cardOf(b);
      if (card) DO[b.dataset.do](card, b);
    });
    list.addEventListener('submit', (ev) => { ev.preventDefault(); save(cardOf(ev.target)); });
    list.addEventListener('input', (ev) => {
      if (ev.target.matches('[data-gain]')) ev.target.closest('div').querySelector('output').textContent = `${ev.target.value} dB`;
    });
    list.addEventListener('change', async (ev) => {
      if (!ev.target.matches('[data-on]')) return;
      const card = cardOf(ev.target);
      const on = ev.target.checked;
      const now = all.radios.find((r) => r.id === card.base.id);
      if (!(await change(() => to.ask('PATCH', `/${now.id}`, { revision: now.revision, enabled: on })))) await refresh();
    });
    $('setup-find').addEventListener('click', find);
    $('setup-add').addEventListener('click', byHand);
    $('setup-export').addEventListener('click', exported);
    $('setup-import').addEventListener('click', () => $('setup-file').click());
    $('setup-file').addEventListener('change', async (ev) => { const [f] = ev.target.files; if (f) await preview(f); ev.target.value = ''; });
    $('setup-key').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      sessionStorage.setItem(KEY, $('in-admin-key').value.trim());
      if (await change(() => to.ask('GET', ''))) $('in-admin-key').value = ''; else sessionStorage.removeItem(KEY);
    });
    $('setup-close').addEventListener('click', () => close());
    window.addEventListener('beforeunload', (ev) => { if (isOpen() && drafts().length) ev.preventDefault(); });

    async function open() {
      if (isOpen()) return;
      from = document.activeElement;
      const before = to;
      to = server() || here;
      if (before.demo !== to.demo) { // the cards name the addresses of where they came from
        cards.forEach((c) => c.li.remove());
        cards.clear();
      }
      $('setup-demo').classList.toggle('hidden', !to.demo);
      view.classList.remove('hidden');
      for (const el of covered()) el.inert = true;
      onToggle();
      $('setup-close').focus();
      timer = setInterval(refresh, EVERY_MS);
      await change(() => to.ask('GET', ''));
    }
    function close() {
      if (!isOpen()) return;
      if (drafts().length && !view.dataset.sure) { // said once; the second time it closes
        view.dataset.sure = '1';
        notice(say('A radio has changes that are not saved. Save them, or close again to drop them.'));
        return;
      }
      delete view.dataset.sure;
      clearInterval(timer);
      for (const card of cards.values()) {
        if (card.li.querySelector('[data-settings]')) unfold(card, false);
        if (card.job) work(card, false);
      }
      view.classList.add('hidden');
      notice('');
      aside('');
      for (const el of covered()) el.inert = false;
      onToggle();
      if (from && from.isConnected && from.offsetParent) from.focus(); else $('btn-radio').focus();
    }
    return { open, close, isOpen, server: here, keyed: () => !!sessionStorage.getItem(KEY),
      /** A radio of this page's server, set elsewhere in the page: added, switched on, and its id returned. */
      async install(driver, { name, serial, key }, start) {
        if (key) sessionStorage.setItem(KEY, key);
        let now;
        try { now = await here.ask('GET', ''); } catch (e) { if (e.status === 401) sessionStorage.removeItem(KEY); throw e; }
        const id = idOf(name, now.radios.map((r) => r.id));
        now = await here.ask('POST', '', { id, name, driver, device: serial ? { serial } : {}, start });
        await here.ask('PATCH', `/${id}`, { revision: now.radios.find((r) => r.id === id).revision, enabled: true });
        return id;
      } };
  };
})();

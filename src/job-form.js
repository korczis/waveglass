// The job of one radio, set by whoever holds the admin key (ADR 0028): what the radio does with nobody at it, the
// settings of that kind (src/job-model.js), save and start, stop, and nothing at all. One form for the set-up card and
// for the radio's detail. What may be done the server decides: its refusal stands under the setting it names.
//
//   form = WaveglassJobForm({ root, prefix, say, word, heard, esc, spec, sources, send, note })
//     sources()   { profiles, protocols } as the page knows them now      send(body) → a promise of the change, with
//                 { status, field } on its error                          note(text) says that it is done
//   form.paint(radio, record)   the radio as GET /api/radios has it, and its driver's record; a draft stays
//   form.draft()                whether something in it is not saved
//   WaveglassJobForm.line(job, state, { say, word, spec }) → a job and how it fares, in a line
(function () {
  const M = window.WaveglassJobModel;
  const BTN = 'inline-flex min-h-11 items-center justify-center px-3 text-sm font-medium rounded-base focus:outline-none focus:ring-4 disabled:opacity-50';
  const SECOND = `${BTN} text-heading bg-neutral-secondary-medium border border-default-medium hover:bg-neutral-tertiary-medium focus:ring-neutral-tertiary`;
  const FIRST = `${BTN} text-white bg-brand hover:bg-brand-strong focus:ring-brand-medium`;
  const mhz = (hz) => String(Number((hz / 1e6).toFixed(6)));

  function line(job, state, { say, word, spec }) {
    if (!job) return state && state.why ? say('It has a job that this server does not understand.') : say('It has no job: it waits for a listener.');
    const STATE = { off: say('stopped'), starting: say('starting'), running: say('runs'), paused: say('waits: somebody took the radio over'),
      elsewhere: say('waits: the radio was tuned elsewhere'), failed: say('does not run') };
    const kind = spec.kinds.find((k) => k.id === job.kind);
    const how = state && state.state;
    return [kind ? word(kind.label) : job.kind, `${M.place(job).map(mhz).join('–')} MHz`, how && (STATE[how] || word(how))].filter(Boolean).join(' · ');
  }

  window.WaveglassJobForm = ({ root, prefix, say, word, heard, esc, spec, sources, send, note }) => {
    root.innerHTML = `<p data-job-line class="text-sm font-medium text-heading"></p><p data-job-why class="hidden mt-1 text-sm text-fg-danger-strong [overflow-wrap:anywhere]"></p>
      <form class="mt-4 space-y-4" novalidate>
        <div><label for="${prefix}-kind" class="mb-2 block text-sm font-medium text-heading">${say('What this radio does')}</label>
          <select id="${prefix}-kind" aria-describedby="${prefix}-about" class="block h-11 w-full px-3 text-sm bg-neutral-secondary-medium border border-default-medium text-heading rounded-base focus:ring-brand focus:border-brand"></select>
          <p id="${prefix}-about" class="mt-1 text-xs text-body"></p></div>
        <div data-job-fields class="grid items-start gap-4 sm:grid-cols-2 [&>details]:sm:col-span-2"></div>
        <p data-job-error role="alert" tabindex="-1" class="hidden text-sm font-medium text-fg-danger-strong [overflow-wrap:anywhere]"></p>
        <div class="flex flex-wrap gap-2"><button type="submit" class="${FIRST}"></button><button type="button" data-job-second class="${SECOND}"></button></div>
      </form>`;
    const q = (sel) => root.querySelector(sel);
    const choice = q('select');
    const [first, second] = [q('[type="submit"]'), q('[data-job-second]')];
    const front = window.WaveglassFrontEnd({ box: q('[data-job-fields]'), esc, word, say, prefix, unmet: 'hidden', onSet: () => unsaid() });
    let radio = null; // as it was last heard
    let record = null;
    let base = null; // { job, revision } the draft was made from
    let params = [];
    let wrongs = []; // the settings that say why they are refused
    let clean = '';

    const kind = () => spec.kinds.find((k) => k.id === choice.value) || null;
    const has = () => ({ spec, record, ...sources(), job: base.job });
    let sending = false; // the radio may be painted anew meanwhile: its buttons wait for the answer all the same
    const written = () => {
      const [its, works, held] = [kind(), front.working(), front.read().job || {}];
      return its && M.write(its, params, (d) => (works.has(d.key) ? held[d.key] : undefined), base.job);
    };
    const draft = () => !!base && JSON.stringify(written()) !== clean;

    function error(text) {
      q('[data-job-error]').textContent = text;
      q('[data-job-error]').classList.toggle('hidden', !text);
    }
    function unsaid() {
      error('');
      for (const key of wrongs) front.refuse(key, '');
      wrongs = [];
    }
    /** The settings of the kind that is chosen, at what the job says of them; one this radio has no value for is left out. */
    function draw() {
      const its = kind();
      const same = base.job && its && base.job.kind === its.id ? base.job : null;
      unsaid();
      params = front.show(its ? M.fields(its, has()).filter((d) => !window.WaveglassParams.wrong(d)).map((d) => (d.min === undefined || d.kind !== 'number' ? d
        : { ...d, help: [d.help && word(d.help), say('From {1} to {2}.', d.min / (d.scale || 1) < 0.01 ? 0 : d.min / (d.scale || 1), d.max / (d.scale || 1))].filter(Boolean).join(' ') })) : []);
      front.fill({ job: M.values(params, { job: same, start: radio.start || {} }) });
      q(`#${prefix}-about`).textContent = its ? word(its.about) : say('It waits for a listener, and nothing of it is kept.');
      buttons();
    }
    function buttons() {
      const [job, its] = [radio.job, kind()];
      const runs = !!job && job.on !== false;
      first.textContent = its ? say('Save and start') : say('Take the job away');
      first.disabled = sending || (!its && !job);
      second.disabled = sending;
      second.textContent = runs ? say('Stop') : say('Save, and do not start');
      second.classList.toggle('hidden', !its && !runs);
    }
    /** The form as the server has the job. */
    function begin() {
      base = { job: radio.job || null, revision: radio.revision };
      const does = M.offers(has());
      if (base.job && !does.some((k) => k.id === base.job.kind)) does.push(...spec.kinds.filter((k) => k.id === base.job.kind));
      choice.innerHTML = [`<option value="">${say('Nothing of its own')}</option>`, ...does.map((k) => `<option value="${esc(k.id)}">${esc(word(k.label))}</option>`)].join('');
      choice.value = base.job && does.some((k) => k.id === base.job.kind) ? base.job.kind : '';
      draw();
      clean = JSON.stringify(written());
    }

    function paint(now, its) {
      const before = radio;
      [radio, record] = [now, its];
      const state = now.state && now.state.job;
      q('[data-job-line]').textContent = line(now.job, state, { say, word, spec });
      const why = [state && state.why && heard(state.why), now.job && !now.enabled && say('The radio is switched off: the job begins when it is switched on.')].filter(Boolean).join(' ');
      q('[data-job-why]').textContent = why;
      q('[data-job-why]').classList.toggle('hidden', !why);
      q('form').classList.toggle('hidden', !its);
      if (!its) return;
      const stands = base && JSON.stringify(now.job || null) === JSON.stringify(base.job);
      if (!before || !base || (!stands && !draft())) begin(); else { if (stands) base.revision = now.revision; buttons(); }
    }

    async function ask(body, done) {
      unsaid();
      sending = true;
      buttons();
      try {
        await send({ revision: base.revision, ...body });
        begin();
        note(done);
      } catch (e) {
        const why = heard(e.message.replace(/^radio [\w-]+: /, ''));
        const its = e.field && M.about(params, e.field, front.working());
        if (its) { wrongs.push(its.key); front.refuse(its.key, why); } else {
          if (e.status === 409) base.revision = radio.revision;
          error(e.status === 409 ? say('Somebody changed this radio meanwhile: how it stands now is said above. Save again to put yours in its place.') : why);
          q('[data-job-error]').focus();
        }
      }
      sending = false;
      buttons();
    }
    choice.addEventListener('change', draw);
    q('form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      ev.stopPropagation(); // the card around it has a form of its own
      const job = written();
      ask(job ? { job, work: 'start' } : { job: null }, job ? say('The job of {1} is saved and starts.', radio.name) : say('{1} has no job any more.', radio.name));
    });
    second.addEventListener('click', () => {
      if (radio.job && radio.job.on !== false) ask({ work: 'stop' }, say('The job of {1} is stopped.', radio.name));
      else ask({ job: written(), work: 'stop' }, say('The job of {1} is saved, and does not run.', radio.name));
    });
    return { paint, draft };
  };
  window.WaveglassJobForm.line = line;
})();

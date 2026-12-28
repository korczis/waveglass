// The job of the radio the page shows (ADR 0028), as one of the views of its band (src/scan-view.js has the choice):
// what the radio does by itself and how it fares, the form that sets it (src/job-form.js) for whoever holds the admin
// key, and what a job that decodes has read, the newest first.
//
//   const jobs = WaveglassJobView({ $, say, word, heard, esc, spec, sources, kinds, protocol, server, keyed, id, ask, onKey })
//     server()  { ask(method, path, body) } of this page's radios     keyed()  whether this tab holds the admin key
//     id()      the radio the page shows, '' when it is none of this server     ask(path) → JSON, as anybody may ask it
//     onKey()   opens the place where the key is given
//   jobs.has(job)          whether there is anything to see
//   jobs.show(job, open)   with every answer of the server, about every five seconds
(function () {
  const MOST = 100;
  const { keyed: rows, set, part, node, reader } = window.WaveglassPanelKit;

  window.WaveglassJobView = ({ $, say, word, heard, esc, spec, sources, kinds, protocol, server, keyed, id, ask, onKey }) => {
    let form = null; // { of: the radio it is for, view }
    const { value: shown, order } = reader(kinds, say, word);
    $('job-key').addEventListener('click', () => onKey());

    const plain = (names) => order(names.filter((k) => kinds[k] && !kinds[k].personal));
    /** The time of day, and the day with it when it was another one. */
    function when(at) {
      const [t, lang] = [new Date(at * 1000), document.documentElement.lang];
      return t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString(lang) : t.toLocaleString(lang);
    }
    const paintRows = rows($('job-readings'), (r) => {
      const { title, href } = protocol(r.protocol);
      const li = node(`<li class="p-2 rounded-base border border-default"><div class="flex flex-wrap items-center gap-x-3">
        <a class="flex-1 min-w-0 basis-40 inline-flex min-h-11 items-center text-sm font-semibold text-fg-brand hover:underline lg:min-h-6 [overflow-wrap:anywhere]"></a><time class="shrink-0 text-xs tabular-nums text-body"></time></div>
        <dl class="flex flex-wrap gap-x-4 gap-y-0.5 text-xs"></dl></li>`);
      const a = li.querySelector('a');
      a.href = href;
      a.textContent = `${word(title)} · ${say('device {1}', r.device)}`;
      li.querySelector('time').dateTime = new Date(r.at * 1000).toISOString();
      for (const k of plain(Object.keys(r.values))) {
        const cell = node('<div class="flex gap-2 min-w-0"><dt class="text-body"></dt><dd class="font-medium tabular-nums text-heading [overflow-wrap:anywhere]"></dd></div>');
        cell.firstChild.textContent = word(kinds[k].label);
        cell.lastChild.textContent = shown(k, r.values[k]);
        li.querySelector('dl').append(cell);
      }
      return li;
    });

    async function readings(radio) {
      let told;
      try { told = await ask(`api/readings?limit=${MOST}`); } catch (_) { return; } // the server is away: what is known stays
      if (radio !== id()) return;
      const of = new Map(told.devices.map((d) => [d.device, d.protocol]));
      paintRows(told.readings.map((r) => ({ ...r, protocol: of.get(r.device) })).filter((r) => r.protocol), (r) => `${r.at} ${r.device} ${JSON.stringify(r.values)}`, (li, r) => set(li.querySelector('time'), when(r.at)));
      set($('job-readings-about'), !told.readings.length ? say('Nothing was read yet. A thermometer sends about once a minute, a remote only when it is pressed.')
        : told.more ? say('The newest {1}; older ones that are kept: {2}.', told.readings.length, told.more) : say('All that is kept: {1}.', told.readings.length));
    }

    function hand(on) {
      $('job-set').classList.toggle('hidden', !on);
      $('job-key').classList.toggle('hidden', on);
    }
    /** The form, of the radio as this server's list has it. */
    function paint(radio, all) {
      const its = all.radios.find((r) => r.id === radio);
      hand(!!its);
      if (!its) { $('job-key').classList.add('hidden'); return; } // a radio of another server: its own page sets it
      if (!form || form.of !== radio) {
        form = { of: radio, view: window.WaveglassJobForm({ root: $('job-set'), prefix: 'job-here', say, word, heard, esc, spec, sources,
          note: (text) => set($('job-said'), text),
          async send(body) {
            set($('job-said'), '');
            try { paint(radio, await server().ask('PATCH', `/${radio}`, body)); } catch (e) {
              if (e.status === 409) await settings(radio);
              throw e;
            }
          } }) };
      }
      form.view.paint(its, all.drivers[its.driver]);
    }
    async function settings(radio) {
      try {
        const all = await server().ask('GET', '');
        if (radio === id()) paint(radio, all);
      } catch (e) {
        if (e.status === 401 || e.status === 403) hand(false); // the key is no longer the one
      }
    }

    async function show(job, open) {
      if (!open) return;
      const radio = id();
      const reads = !!job && job.kind === 'decode';
      set($('job-line'), window.WaveglassJobForm.line(job && job.tuning ? job : null, job, { say, word, spec }));
      set($('job-why'), job && job.why ? heard(job.why) : '');
      part($('job-view'), 'readings').classList.toggle('hidden', !reads);
      if (!keyed()) hand(false);
      await Promise.all([reads && readings(radio), keyed() && settings(radio)]);
    }
    return { has: (job) => !!id() && (!!job || keyed()), show };
  };
})();

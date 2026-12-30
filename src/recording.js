// A recording read from a file, under the devices heard: the raw pulses of a .sub or a receiver's samples, by the
// decoder of the air (native/recording.rs), in this page, piece by piece, so of any length; the file goes nowhere.
//
//   WaveglassReading({ recorded })                 the page's one reading; it outlives the panels, which come and go
//     recorded(file, { name, format, rate, centre }, { shares, signal })     with the band
//                    the answer, in time; shares(0 to 1) says how much is read, and the signal ends it
//   WaveglassRecording({ root, say, heard, protocol, reading, order })       its form, its bar and its answer
//     order(values)  its values as [name, text], for the reader
//   WaveglassRecordingNotice({ root, say, reading, where, go })              a line where no panel shows it
//     where()        { open, can, band, id, moves }: whether the Devices tab is open, whether this band has one, the
//                    band's name and id, and whether a scan moves the radio; null before there is a band.
//                    While a scan or a job stands in the band's place (data-scan), the tab is not before
//                    the reader
//     go(id)         opens that tab, of the band `id`, or of the one that stands there when it is null
(function () {
  const { set, part, node, mhz, BUTTON } = window.WaveglassPanelKit;
  const FIELD = 'block w-full h-11 px-2 text-sm bg-neutral-secondary-medium border border-default-medium text-heading rounded-base focus:ring-brand focus:border-brand lg:h-9';
  window.WaveglassReading = ({ recorded }) => {
    const watchers = new Set();
    // stage: '' nothing yet, 'reads', 'read' with what it `is`, 'stopped'; open: whether the reader has its form open
    let now = { stage: '', file: null, said: {}, share: 0, is: null, open: false };
    let control = new AbortController();
    const put = (more) => { now = { ...now, ...more }; for (const watcher of watchers) watcher(now); };
    /** Reads a file. One that is still read ends first: there are never two. */
    async function read(file, said) {
      control.abort();
      control = new AbortController();
      const { signal } = control;
      put({ stage: 'reads', file, said, share: 0, is: null });
      const is = await recorded(file, { name: file.name, ...said }, { signal, shares: (share) => { if (!signal.aborted) put({ share }); } })
        .catch((e) => ({ status: 'error', why: e.message }));
      if (!signal.aborted) put({ stage: 'read', is });
    }
    const stop = () => { control.abort(); put({ stage: 'stopped', file: null }); };
    /** Calls `watcher` with what stands now and with every change; what it gives ends that. */
    const watch = (watcher) => { watchers.add(watcher); watcher(now); return () => { watchers.delete(watcher); }; };
    return { read, stop, watch, open: (open) => { if (open !== now.open) put({ open }); }, now: () => now };
  };

  window.WaveglassRecording = ({ root, say, heard, protocol, reading, order }) => {
    const box = node(`<details class="mt-2 px-2 border-t border-default"><summary class="flex min-h-11 items-center text-sm font-medium text-heading cursor-pointer lg:min-h-9"></summary>
      <p data-about class="text-xs text-body"></p>
      <fieldset class="min-w-0 grid grid-cols-2 gap-2 my-2 text-xs text-body">
        <label class="col-span-2"><span data-l="file"></span><input name="file" type="file" class="block w-full min-h-11 text-sm text-body file:min-h-11 file:mr-2 file:px-3 file:border-0 file:rounded-base file:bg-brand file:text-white lg:file:min-h-9"></label>
        <label class="col-span-2"><span data-l="format"></span><select name="format" class="${FIELD}"><option value=""></option>${['cs8', 'cu8', 'cs16', 'cu16', 'cf32'].map((f) => `<option>${f}</option>`).join('')}</select></label>
        <label><span data-l="rate"></span><input name="rate" type="number" min="1" step="any" inputmode="decimal" class="${FIELD}"></label>
        <label><span data-l="centre"></span><input name="centre" type="number" min="0" step="any" inputmode="decimal" class="${FIELD}"></label>
      </fieldset>
      <div data-reads class="hidden pb-2 space-y-2">
        <div role="progressbar" aria-valuemin="0" aria-valuemax="100" class="w-full h-2 bg-neutral-tertiary rounded-full overflow-hidden"><div class="h-full bg-brand"></div></div>
        <div class="flex items-center justify-between gap-2 text-sm text-body"><span data-share class="tabular-nums"></span><button type="button" data-stop class="min-h-11 px-3 text-sm font-medium text-body lg:min-h-9 ${BUTTON}"></button></div>
      </div>
      <p data-name class="hidden text-xs font-medium text-heading wrap-anywhere"></p>
      <div data-out role="status" class="pb-2 space-y-1 text-sm"></div></details>`);
    set(box.querySelector('summary'), say('Read a recording from a file'));
    set(part(box, 'about'), say('A .sub file of raw pulses, or samples as receivers write them. It may be of any length; it is read in this page and sent nowhere. A SigMF recording is not read here.'));
    const labels = { file: say('File with the recording'), format: say('Format of the samples'), rate: say('Samples a second, in thousands'), centre: say('Middle of the recording, MHz') };
    for (const [k, text] of Object.entries(labels)) set(box.querySelector(`[data-l="${k}"]`), text);
    const form = box.querySelector('fieldset');
    const out = part(box, 'out');
    const name = part(box, 'name');
    const reads = part(box, 'reads');
    const bar = reads.firstElementChild;
    set(part(reads, 'stop'), say('Stop reading'));
    bar.setAttribute('aria-label', say('How much of the file is read'));
    set(form.elements.format.options[0], say('as its name says'));
    const line = (text, tone = 'text-body') => { const p = node(`<p class="${tone}"></p>`); p.textContent = text; return p; };
    const VERDICT = { valid: say('It was read'), ambiguous: say('More than one kind of device sends this, and the frame does not say which'), partial: say('Nearly a reading'),
      no_match: say('No device of a known protocol in it'), unsupported: say('This cannot be read here'), error: say('Something is missing or wrong') };

    /** What was read, each device or burst as its protocol, a link to its page, and its values. */
    function row(r) {
      const { title, href } = protocol(r.protocol);
      const el = node('<div data-reading class="p-2 rounded-base border border-default"><a class="inline-flex min-h-11 items-center text-sm font-semibold text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener"></a><dl class="grid grid-cols-2 gap-x-3 text-xs"></dl></div>');
      if (href) el.firstChild.href = href; // one's own protocol has no page
      set(el.firstChild, heard(title));
      for (const [name, text] of order(r.values)) {
        const cell = node('<div class="flex gap-2 min-w-0"><dt class="text-body"></dt><dd class="font-medium tabular-nums text-heading"></dd></div>');
        set(cell.firstChild, name);
        set(cell.lastChild, text);
        el.lastChild.append(cell);
      }
      return el;
    }
    /** One frame that several records read: the reader turns from one reading to the next. None is believed. */
    function readings(candidates) {
      const el = node('<div data-open class="p-2 rounded-base border border-default"><div role="group" class="flex flex-wrap gap-1"></div><div data-one></div><p class="mt-1 text-xs text-body"></p></div>');
      el.firstChild.setAttribute('aria-label', say('The readings of one frame'));
      set(el.lastChild, say('None of them is taken for the right one, so no device is named.'));
      const buttons = candidates.map((c, i) => {
        const b = node(`<button type="button" class="min-h-11 px-2 text-xs font-medium text-body lg:min-h-8 ${BUTTON}"></button>`);
        set(b, heard(protocol(c.protocol).title));
        b.addEventListener('click', () => turn(i));
        return b;
      });
      function turn(i) {
        buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
        part(el, 'one').replaceChildren(row(candidates[i]));
      }
      el.firstChild.append(...buttons);
      turn(0);
      return el;
    }
    function show(is) {
      const bursts = is.heard || [];
      const read = is.report ? [...is.report.devices, ...(is.earlier || [])] : bursts.flatMap((b) => b.readings);
      const unsure = is.report ? is.report.unsure : []; // samples: the receiver of the air names the records only
      const open = new Map(bursts.filter((b) => b.status === 'ambiguous').map((b) => [JSON.stringify(b.candidates.map((c) => [c.protocol, c.values])), b.candidates.filter((c) => c.status === 'valid')]));
      const kinds = new Set(unsure.map((u) => u.protocols.map((id) => heard(protocol(id).title)).join(' / ')));
      const from = is.layers && is.layers[0] === 'iq' ? say('Read from samples: burst, pulses, bits, frame, check.') : is.layers && is.layers.length ? say('Read from pulses another receiver measured: bits, frame, check. The signal itself is not in the file.') : '';
      const left = is.left_out || {};
      const more = [left.devices && say('Devices heard with no room for them here: {1}', left.devices), left.bursts && say('Bursts with no room for them here: {1}', left.bursts),
        left.unsure && say('More bursts that several protocols read, not listed: {1}', left.unsure)].filter(Boolean);
      out.dataset.status = is.status;
      out.replaceChildren(line(VERDICT[is.status], 'font-semibold text-heading'), ...(is.why ? [line(heard(is.why))] : []), ...read.map(row), ...[...kinds].map((k) => line(k)), ...[...open.values()].map(readings), ...more.map((m) => line(m)),
        ...(is.claimed ? [line(say('The file says: {1}, {2} bits.', is.claimed.protocol, is.claimed.bits || '?'))] : []),
        ...(from ? [line(`${is.hz ? `${mhz(is.hz)} MHz · ` : ''}${from}`, 'text-xs text-body')] : []));
    }
    function shares(share) {
      const percent = Math.floor(100 * share);
      bar.setAttribute('aria-valuenow', percent);
      bar.firstElementChild.style.width = `${percent}%`;
      set(part(reads, 'share'), say('{1} % read', percent));
    }
    let drawn = { stage: '', file: null, is: null, open: false };
    /** What stands now. A panel made while a file is read, or after, shows it as the one before did. */
    function paint(now) {
      shares(now.share);
      if (now.open !== drawn.open) box.open = now.open;
      const same = ['stage', 'file', 'is'].every((k) => now[k] === drawn[k]);
      drawn = now;
      if (same) return;
      reads.classList.toggle('hidden', now.stage !== 'reads');
      name.classList.toggle('hidden', !now.file);
      set(name, now.file ? now.file.name : '');
      delete out.dataset.status;
      // the same file is chosen again after these, and to a field that still holds it that would be no change
      if (now.stage === 'stopped' || (now.is && now.is.status === 'error')) form.elements.file.value = '';
      if (now.is) return show(now.is);
      out.replaceChildren(line(now.stage === 'reads' ? say('Reading…') : say('Reading was stopped.')));
    }
    /** Reads the file of the field, or the one read before when something else was said of it: a new panel's field is empty. */
    function read(by) {
      const field = form.elements.file;
      const file = field.files[0] || (by === field ? null : reading.now().file);
      const number = (key, times) => (form.elements[key].value ? Math.round(Number(form.elements[key].value) * times) : null);
      return file && reading.read(file, { format: form.elements.format.value, rate: number('rate', 1e3), centre: number('centre', 1e6) });
    }
    const { said } = reading.now();
    form.elements.format.value = said.format || '';
    form.elements.rate.value = said.rate ? said.rate / 1e3 : '';
    form.elements.centre.value = said.centre ? said.centre / 1e6 : '';
    form.addEventListener('change', (e) => read(e.target));
    box.addEventListener('toggle', () => reading.open(box.open));
    part(reads, 'stop').addEventListener('click', reading.stop);
    root.append(box);
    return { read, destroy: reading.watch(paint) };
  };

  window.WaveglassRecordingNotice = ({ root, say, reading, where, go }) => {
    root.append(...node(`<div><span data-text role="status" class="grow basis-64 min-w-0 wrap-anywhere"></span><span data-share class="tabular-nums"></span>
      <button type="button" id="recording-stop" class="min-h-11 px-3 font-medium text-body lg:min-h-8 ${BUTTON}"></button><button type="button" id="recording-show" class="min-h-11 px-3 font-medium text-body lg:min-h-8 ${BUTTON}"></button></div>`).childNodes);
    const [stop, open] = root.querySelectorAll('button');
    set(stop, say('Stop reading'));
    set(open, say('Show the answer'));
    let seen = null; // the last answer that stood before the reader
    let home = {};   // the last band whose Devices tab was open; one a scan only passes is not
    const failed = (is) => is.status === 'error' || is.status === 'unsupported';
    function paint() {
      const at = where();
      if (!at) return;
      const now = reading.now();
      const before = at.open && !root.closest('[data-scan]');
      if (before && (!at.moves || !home.id)) home = at;
      const here = before && now.open;
      if (here) seen = now.is;
      const runs = now.stage === 'reads';
      const away = !here && (runs || (now.is && now.is !== seen));
      root.classList.toggle('hidden', !away);
      root.classList.toggle('flex', Boolean(away));
      if (!away) return;
      set(part(root, 'text'), runs ? say('The recording {1} is being read', now.file.name)
        : failed(now.is) ? say('The recording {1} could not be read. The Devices tab of the band {2} says why.', now.file.name, home.band)
          : say('The recording {1} is read. Its answer stands in the Devices tab of the band {2}.', now.file.name, home.band));
      set(part(root, 'share'), runs ? say('{1} % read', Math.floor(100 * now.share)) : '');
      stop.classList.toggle('hidden', !runs);
      open.classList.toggle('hidden', runs || !(at.can || at.moves));
    }
    stop.addEventListener('click', reading.stop);
    open.addEventListener('click', () => { reading.open(true); go(where().moves ? home.id : null); paint(); });
    reading.watch(paint);
    return { paint };
  };
})();

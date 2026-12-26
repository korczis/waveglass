// A recording read from a file, under the devices heard: a Flipper's .sub or a receiver's samples, by the
// decoder of the air (native/recording.rs), in this page; the file goes nowhere.
//
//   WaveglassRecording({ root, say, heard, protocol, recorded, order })
//     recorded(bytes, { name, format, rate, centre })  the answer, in time
//     order(values)                                    its values as [name, text], for the reader
(function () {
  const { set, part, node, mhz, BUTTON } = window.WaveglassPanelKit;
  const LONGEST = 256 * 1024 * 1024; // as native/recording.rs
  const FIELD = 'block w-full h-11 px-2 text-sm bg-neutral-secondary-medium border border-default-medium text-heading rounded-base focus:ring-brand focus:border-brand lg:h-9';
  window.WaveglassRecording = ({ root, say, heard, protocol, recorded, order }) => {
    const box = node(`<details class="mt-2 px-2 border-t border-default"><summary class="flex min-h-11 items-center text-sm font-medium text-heading cursor-pointer lg:min-h-9"></summary>
      <p data-about class="text-xs text-body"></p>
      <form class="grid grid-cols-2 gap-2 my-2 text-xs text-body">
        <label class="col-span-2"><span data-l="file"></span><input name="file" type="file" class="block w-full min-h-11 text-sm text-body file:min-h-11 file:mr-2 file:px-3 file:border-0 file:rounded-base file:bg-brand file:text-white lg:file:min-h-9"></label>
        <label class="col-span-2"><span data-l="format"></span><select name="format" class="${FIELD}"><option value=""></option>${['cs8', 'cu8', 'cs16', 'cu16', 'cf32'].map((f) => `<option>${f}</option>`).join('')}</select></label>
        <label><span data-l="rate"></span><input name="rate" type="number" min="1" step="any" inputmode="decimal" class="${FIELD}"></label>
        <label><span data-l="centre"></span><input name="centre" type="number" min="0" step="any" inputmode="decimal" class="${FIELD}"></label>
      </form>
      <div data-out role="status" class="pb-2 space-y-1 text-sm"></div></details>`);
    set(box.querySelector('summary'), say('Read a recording from a file'));
    set(part(box, 'about'), say('A Flipper Zero\'s .sub, or the samples of HackRF, rtl_433 or URH. It is read in this page and sent nowhere.'));
    const labels = { file: say('File with the recording'), format: say('Format of the samples'), rate: say('Samples a second, in thousands'), centre: say('Middle of the recording, MHz') };
    for (const [k, text] of Object.entries(labels)) set(box.querySelector(`[data-l="${k}"]`), text);
    const form = box.querySelector('form');
    const out = part(box, 'out');
    set(form.elements.format.options[0], say('as its name says'));
    const line = (text, tone = 'text-body') => { const p = node(`<p class="${tone}"></p>`); p.textContent = text; return p; };
    const VERDICT = { valid: say('It was read'), ambiguous: say('More than one kind of device sends this, and the frame does not say which'), partial: say('Nearly a reading'),
      no_match: say('No device of a known protocol in it'), unsupported: say('This cannot be read here'), error: say('Something is missing or wrong') };

    /** What was read, each device or burst as its protocol, a link to its page, and its values. */
    function reading(r) {
      const { title, href } = protocol(r.protocol);
      const el = node('<div data-reading class="p-2 rounded-base border border-default"><a class="inline-flex min-h-11 items-center text-sm font-semibold text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener"></a><dl class="grid grid-cols-2 gap-x-3 text-xs"></dl></div>');
      el.firstChild.href = href;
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
        part(el, 'one').replaceChildren(reading(candidates[i]));
      }
      el.firstChild.append(...buttons);
      turn(0);
      return el;
    }
    function show(is) {
      const bursts = is.heard || [];
      const read = is.report ? is.report.devices : bursts.flatMap((b) => b.readings);
      const unsure = is.report ? is.report.unsure || [] : []; // samples: the receiver of the air names the records only
      const open = new Map(bursts.filter((b) => b.status === 'ambiguous').map((b) => [JSON.stringify(b.candidates.map((c) => [c.protocol, c.values])), b.candidates.filter((c) => c.status === 'valid')]));
      const kinds = new Set(unsure.map((u) => u.protocols.map((id) => heard(protocol(id).title)).join(' / ')));
      const from = is.layers && is.layers[0] === 'iq' ? say('Read from samples: burst, pulses, bits, frame, check.') : is.layers && is.layers.length ? say('Read from pulses the Flipper measured: bits, frame, check. The signal itself is not in the file.') : '';
      out.dataset.status = is.status;
      out.replaceChildren(line(VERDICT[is.status], 'font-semibold text-heading'), ...(is.why ? [line(heard(is.why))] : []), ...read.map(reading), ...[...kinds].map((k) => line(k)), ...[...open.values()].map(readings),
        ...(is.claimed ? [line(say('The file says: {1}, {2} bits.', is.claimed.protocol, is.claimed.bits || '?'))] : []),
        ...(from ? [line(`${is.hz ? `${mhz(is.hz)} MHz · ` : ''}${from}`, 'text-xs text-body')] : []));
    }
    let asked = 0;
    async function read() {
      const file = form.elements.file.files[0];
      if (!file) return;
      const mine = ++asked; // a file chosen meanwhile is the one that is shown
      const number = (name, times) => (form.elements[name].value ? Math.round(Number(form.elements[name].value) * times) : null);
      delete out.dataset.status;
      out.replaceChildren(line(say('Reading…')));
      let is;
      try {
        is = file.size > LONGEST ? { status: 'error', why: `the file is longer than ${LONGEST / 1024 / 1024} MiB` }
          : await recorded(new Uint8Array(await file.arrayBuffer()), { name: file.name, format: form.elements.format.value, rate: number('rate', 1e3), centre: number('centre', 1e6) });
      } catch (e) { is = { status: 'error', why: e.message }; }
      if (mine === asked) show(is);
    }
    form.addEventListener('change', read);
    form.addEventListener('submit', (e) => { e.preventDefault(); read(); });
    root.append(box);
    return { read };
  };
})();

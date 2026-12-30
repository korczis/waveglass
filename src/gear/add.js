// "Add a radio": the reader chooses its type, and at that moment what connects it and what it can be set to
// stand under it, drawn from the type's record (src/gear/types.js) by the renderer of every setting
// (src/front-end.js). One Connect, whatever it is. No type is named here.
//
//   add = WaveglassAddRadio({ $, esc, word, say, heard, danger, any, sources, here, connect, own, changed })
//     changed()      the reader's own drivers are others now
//     any            { label, about } of the radio known by its address alone
//     sources()      { shipped, server, own }: the records there are now
//     here()         { codes, browser, served, keyed }: what this page can use now; keyed: it holds the server's admin key
//     connect        { usb, serial, page, server, address }: (type, settings, asked) → a promise of { on, said }: whether
//                    it is connected, and what is left to say, or ''; it throws what went wrong. `asked` holds what src/gear/types.js asks by way of 'connect'
//     own            the reader's own drivers (src/gear/own.js)
//   add.paint()      the list again, the choice kept          add.offer(address)   an address a link brought, for a yes
//   add.tell(text, bad), add.sending()    what is said under Connect, and whether it is at work
(function () {
  const T = window.WaveglassTypes;
  const NOTE = 'block text-xs text-body';
  const RADIO = 'w-4 h-4 shrink-0 text-brand bg-neutral-secondary-medium border border-default-medium rounded-full focus:ring-2 focus:ring-brand-soft disabled:opacity-50';

  window.WaveglassAddRadio = ({ $, esc, word, say, heard, danger, any, sources, here, connect, own, changed }) => {
    let types = [];
    let type = null;
    let way = null;
    let busy = false;
    const form = $('add-form');
    let whose = ''; // the type and the way the form is written for
    let named = ''; // the address it is written for
    const touched = new Set(); // what the reader set, of all that is shown; nothing after "Back to the defaults"
    const fields = window.WaveglassFrontEnd({ box: $('add-params'), esc, word, say, prefix: 'add', onSet(u, d) {
      if (!d) { touched.clear(); return; }
      if (d.key === 'radio-address') {
        const address = u.connect[d.key];
        if (named && address !== named) blank(address); // what was set was for the radio there
        named = address;
      }
      touched.add(d.key);
    } });
    /** Nothing written for one radio reaches another: each control at its default again. */
    function blank(address = '') { fields.fill({ connect: { 'radio-address': address } }); touched.clear(); named = address; }
    const tell = (text, bad = false) => { $('add-state').textContent = text; danger($('add-state'), bad); };

    const WAY = {
      usb: () => [say('USB on this computer'), say('the browser asks which device this page may use')],
      serial: () => [say('Serial port of this computer'), say('the browser asks which device this page may use')],
      page: () => [say('In this page'), say('nothing to plug in')],
      server: () => [say('This page\'s server'), say('plugged into the server, for everybody who opens it')],
      address: () => [say('At an address'), say('a waveglass server on your network, VPN or the internet')],
    };
    const WHY = {
      browser: (w) => (w.api === 'usb' ? say('this browser has no WebUSB: Chrome or Edge, on a secure page, has it') : say('this browser has no Web Serial: Chrome or Edge on a computer, on a secure page, has it')),
      code: () => say('this page has no code that speaks its protocol'),
      server: () => say('this page has no server of its own'),
      unknown: () => say('the server does not know this driver: put its file into the server\'s drivers folder'),
    };
    const why = (w) => WHY[w.why](w);
    const waysOf = (t) => T.ways(t, here());

    /** `box` shows `html`; the same is left as it is, and the control that had the focus has it again. */
    function draw(box, html) {
      if (box.drawn === html) return;
      box.drawn = html;
      const { name, value } = box.contains(document.activeElement) ? document.activeElement : {};
      box.innerHTML = html;
      const same = [...box.querySelectorAll('input')].find((i) => i.name === name && i.value === value);
      if (same) same.focus({ preventScroll: true });
    }

    // ---- the types ------------------------------------------------------------------------------
    function row(t) {
      const ways = waysOf(t);
      const usable = T.first(ways);
      const from = { own: say('your own'), server: say('the server\'s own') }[t.from];
      const about = [word(t.about), from, usable ? '' : say('not here: {1}', [...new Set(ways.map(why))].join('; '))].filter(Boolean).join(' · ');
      return `<input type="radio" name="add-type" value="${esc(t.id)}" aria-describedby="add-type-${esc(t.id)}" class="${RADIO}">
        <span class="flex-1 min-w-0"><span class="block text-sm font-semibold text-heading">${esc(word(t.label))}</span><span id="add-type-${esc(t.id)}" class="${NOTE}">${esc(about)}</span></span>`;
    }
    /** The list again. A row that is there stays there, so who is writing in the form under it writes on. */
    function paint() {
      types = [...T.all(sources()), T.any(any.label, any.about)];
      const id = type && type.id;
      const list = $('add-types');
      type = types.find((t) => t.id === id) || null;
      if (!type) { $('add-device').append(form); form.classList.add('hidden'); }
      for (const li of [...list.children]) if (!types.some((t) => t.id === li.dataset.type)) li.remove();
      types.forEach((t, i) => {
        let li = rowOf(t.id);
        if (!li) {
          li = document.createElement('li');
          li.dataset.type = t.id;
          li.append(Object.assign(document.createElement('label'), { className: 'flex min-h-13 items-center gap-3 px-3 py-1.5 cursor-pointer hover:bg-neutral-secondary-medium has-[:checked]:bg-brand-softer' }));
        }
        if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null);
        draw(li.firstElementChild, row(t));
      });
      if (type) pick(id, true);
      paintOwn();
    }
    const rowOf = (id) => [...$('add-types').children].find((e) => e.dataset.type === id);
    /** The type `id` is chosen: its ways and its settings stand under it. */
    function pick(id, still = false) {
      type = types.find((t) => t.id === id);
      const li = rowOf(id);
      li.querySelector('input').checked = true;
      if (form.parentElement !== li) li.append(form);
      form.classList.remove('hidden');
      $('add-title').textContent = say('How {1} is connected, and its settings', word(type.label));
      $('add-note').textContent = type.tested ? '' : say('This record was not tried on the hardware.');
      $('add-record').classList.toggle('hidden', !type.note);
      if (!still) $('add-record').open = false;
      $('add-about').textContent = word(type.note);
      const ways = waysOf(type);
      if (!still) tell('');
      const held = form.contains(document.activeElement);
      paintWays(ways);
      const kept = still && way && ways.find((w) => w.api === way.api && !w.why); // repainted: the reader is filling it in
      go(kept || T.first(ways));
      // what had the focus can be used no more: it goes to the way chosen now, or to the type when there is none
      if (held && !form.contains(document.activeElement)) (form.querySelector('[name="add-way"]:checked') || li.querySelector('input')).focus({ preventScroll: true });
      if (!still) li.scrollIntoView({ block: 'nearest' });
    }
    // ---- its ways -------------------------------------------------------------------------------
    function paintWays(ways) {
      const near = ways.some((w) => ['usb', 'serial', 'page'].includes(w.api));
      draw($('add-ways'), `<fieldset><legend class="mb-1 text-sm font-medium text-heading">${esc(say('How is it connected?'))}</legend>${ways.map((w) => {
        const [name, about] = WAY[w.api]();
        return `<label class="flex min-h-11 items-center gap-3 py-1 ${w.why ? 'cursor-not-allowed' : 'cursor-pointer'}"><input type="radio" name="add-way" value="${w.api}" aria-describedby="add-way-${w.api}" class="${RADIO}"${w.why ? ' disabled' : ''}>
          <span class="min-w-0"><span class="block text-sm ${w.why ? 'text-body' : 'text-heading'}">${esc(name)}</span><span id="add-way-${w.api}" class="${NOTE}">${esc(w.why ? why(w) : about)}</span></span></label>`;
      }).join('')}${near || type.id === T.ANY ? '' : `<p class="${NOTE}">${esc(say('No code of this page speaks to it over USB: a waveglass server runs it, on this computer or elsewhere.'))}</p>`}</fieldset>`);
    }
    const NAMES = { 'radio-address': () => say('Address'), 'radio-name': () => say('Name'), 'device-serial': () => say('Serial number of the device'), 'start-rate': () => say('Bandwidth'), 'admin-key': () => say('Admin key of this server') };
    /** What is asked for the way that is chosen: what connects it first, then what its record says it can be set to. */
    const asks = () => (way.api === 'server' && !here().keyed ? [{ key: 'admin-key', kind: 'text', secret: true, needed: true, via: 'connect' }] : [])
      .concat(T.settings(type, way)).map((d) => (NAMES[d.key] ? { ...d, name: NAMES[d.key]() } : d));
    /** The way `w` is chosen, or there is none. True when the controls were drawn anew. */
    function go(w) {
      way = w;
      const was = whose;
      whose = w ? `${type.id} ${w.api}` : '';
      $('add-connect').disabled = busy || !w;
      if (w) form.querySelector(`[name="add-way"][value="${w.api}"]`).checked = true;
      $('add-net').classList.toggle('hidden', !w || w.api !== 'address');
      const drawn = $('add-params').firstElementChild;
      fields.show(w ? asks() : []);
      const anew = drawn !== $('add-params').firstElementChild;
      if (anew || whose !== was) blank(); // the same controls may be another radio's; what was written for this one stays
      $('add-asks').textContent = !w ? '' : type.id === T.ANY ? say('Its settings stand in the pane Device once it answers.')
        : w.api === 'address' ? say('Its listeners share it. What you change here is set once it answers; what you leave stays as the radio has it.')
          : type.kind === 'device' ? say('Its controls stand in the pane Device once it answers.') : '';
      return anew;
    }

    async function send() {
      if (busy || !way) return;
      const written = fields.read();
      const { connect: asked = {}, ...set } = written;
      const lacks = asks().find((d) => d.needed && !asked[d.key]);
      if (lacks) {
        tell(say('{1} is needed.', lacks.name), true);
        $('add-params').querySelector(`[name="${lacks.key}"]`).focus();
        return;
      }
      busy = true;
      $('add-connect').disabled = true;
      tell('');
      const { 'start-rate': rate } = asked;
      const settings = { ...(rate && { rate }), ...set };
      if (way.api === 'address') { // a radio others may be listening to: only what was changed
        if (!touched.has('start-rate')) delete settings.rate;
        for (const part of ['gains', 'switches']) {
          const mine = Object.entries(settings[part] || {}).filter(([key]) => touched.has(key));
          if (mine.length) settings[part] = Object.fromEntries(mine); else delete settings[part];
        }
      }
      const at = whose;
      let on = false;
      try {
        const answer = await connect[way.api](type, settings, asked);
        on = answer.on;
        if (answer.said) tell(answer.said);
      } catch (e) { tell(heard(e.message), true); }
      busy = false;
      const anew = go(way); // the server's key is asked for once
      if (whose !== at) return; // another one was chosen meanwhile
      if (on) { blank(); return; }
      // what was written stays for the next try, but no voltage waits in it
      if (anew) fields.fill(written);
      for (const key of fields.unpower()) touched.delete(key);
    }

    // ---- the reader's own drivers ----------------------------------------------------------------
    const place = (file, e) => (e.line ? say('{1}, line {2}, column {3}: {4}', file, e.line, e.column, heard(e.message)) : `${file}: ${heard(e.message)}`);
    function said(text, bad = false) { $('own-state').textContent = text; danger($('own-state'), bad); }
    function paintOwn() {
      const speaks = types.filter((t) => t.from === 'shipped' && t.id !== T.ANY && waysOf(t).some((w) => ['usb', 'serial'].includes(w.api) && w.why !== 'code')).map((t) => word(t.label));
      $('own-limits').textContent = say('A file is data: it runs no program, asks no network, and cannot hide that a switch puts a voltage on the antenna. It cannot bring a new wire protocol either: over USB and serial ports this page speaks to {1}, and any other radio needs a waveglass server.', speaks.join(', '));
      $('own-list').innerHTML = own.list().map((d) => `<li class="flex items-center gap-2 py-1"><span class="flex-1 min-w-0"><span class="block text-sm font-medium text-heading">${esc(word(d.label))}</span><span class="${NOTE} [overflow-wrap:anywhere]${d.wrong ? ' text-fg-danger-strong' : ''}">${esc(d.wrong ? place(d.file, d.wrong) : d.file)}</span></span>
        <button type="button" data-own="${esc(d.id)}" class="min-h-11 shrink-0 px-3 text-xs font-medium text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">${esc(say('Remove'))}<span class="sr-only"> ${esc(word(d.label))}</span></button></li>`).join('');
    }
    async function put(file) {
      try {
        const record = await own.put(file.name, await file.text());
        paint();
        changed();
        said(say('{1} is in the list above, and chosen.', record.label));
        pick(file.name.replace(/\.[^.]*$/, ''));
      } catch (e) { said(place(file.name, e), true); }
    }

    $('add-types').addEventListener('change', (e) => {
      if (e.target.name === 'add-type') pick(e.target.value);
      if (e.target.name === 'add-way') go(waysOf(type).find((w) => w.api === e.target.value));
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
    $('own-file').addEventListener('change', async (e) => {
      const [file] = e.target.files;
      if (file) await put(file);
      e.target.value = ''; // the same file again, corrected, is a change too
    });
    $('own-list').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-own]');
      if (!b) return;
      const { file } = own.list().find((d) => d.id === b.dataset.own);
      await own.remove(b.dataset.own);
      paint();
      changed();
      said(say('{1} is removed.', file));
      $('own-file').focus();
    });
    paint();
    own.read().then(() => { if (own.list().length) { paint(); changed(); } }).catch((e) => said(say('The interpreter did not load: {1}', e.message), true));
    return { paint, tell, sending: () => busy,
      /** A link names the type to begin with; false, and nothing changes, when there is none of that name. */
      choose(id) { const here = types.some((t) => t.id === id); if (here) pick(id); return here; },
      offer(address) { pick(T.ANY); blank(address); $('add-params').querySelector('input').focus(); tell(say('A link brought this address. Connect opens it.')); } };
  };
})();

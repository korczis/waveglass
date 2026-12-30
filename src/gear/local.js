// Devices plugged into this computer. Which there are is said by their records (drivers/*.json, src/gear/types.js),
// and this file knows none. What speaks to one is code that registers itself in globalThis.WaveglassDrivers, by
// the name a record calls it:
//
//   { code, api: 'usb' | 'serial', may: [ability],
//     back,                      true: it is connected again by itself when it is plugged in again
//     make(context) → { open(handle, { id, note(text), gone(why), settings, limits }) → { note, identity?, close(), left?(), source?, params?, values?, set? },
//                       why(error) → text } }      (what `set(update, descriptor)` leaves in force, `values()` says)
//
// `identity` is which device it is, by its own word: the row and the port may be another's next time.
// `source` is given by a device that receives a band (src/usb.js), `params` by one that is set. `limits` is what the
// record says of it, `left()` is what its reader must do about it after it was closed, or '', `settings` what the reader set before it was connected. What was allowed before is listed
// without a question; the browser's own window opens by a click only.
(function (g) {
  const APIS = {
    usb: { list: 'getDevices', ask: 'requestDevice', numbers: (h) => [h.vendorId, h.productId], is: (h, f) => h.vendorId === f.vendorId && h.productId === f.productId },
    serial: { list: 'getPorts', ask: 'requestPort', numbers: (h) => { const i = h.getInfo(); return [i.usbVendorId, i.usbProductId]; }, is: (h, f) => { const i = h.getInfo(); return i.usbVendorId === f.usbVendorId && i.usbProductId === f.usbProductId; } },
  };
  const WAY = 'local';

  /** `drivers()` is what src/gear/types.js makes of the records and the code, `browser` holds the browser's
   *  `usb` and `serial`, or not; `select()` is the choice of a receiver this is (src/radios.js), `take(source)` puts a source on the page and `leave()` gives the page its own back; `tell(text, bad)` says what no row can.
   *  `kinds` keeps, between visits, which type its reader chose for a device, by its numbers: two types may be for one device. */
  g.WaveglassLocal = ({ gear, put, drivers, browser, kinds, context, say, word, heard, tell, select, take, leave, opened }) => {
    const known = new Map(); // id → { handle, driver, link, wanted }
    const names = new Map(); // a handle's id, the same for as long as the browser gives the same handle
    const counts = {};
    const made = new Map();
    const code = (driver) => { if (!made.has(driver.code)) made.set(driver.code, driver.code.make(context)); return made.get(driver.code); };
    const matches = (handle, d) => d.filters.some((f) => APIS[d.api].is(handle, f));
    const numbers = (api, handle) => { const n = APIS[api].numbers(handle); return `${api}:${n.join(':')}`; };
    function driverOf(api, handle) {
      const its = drivers().filter((d) => d.api === api && matches(handle, d));
      return its.find((d) => d.id === kinds.get()[numbers(api, handle)]) || its[0];
    }
    const idOf = (handle, driver) => {
      if (!names.has(handle)) { counts[driver.id] = (counts[driver.id] || 0) + 1; names.set(handle, `${WAY}:${driver.id}-${counts[driver.id]}`); }
      return names.get(handle);
    };
    /** The devices there are now; `chosen` is one the browser's own window just gave, over `chosen.api`. A list the
     *  browser refuses is told of, but not when a device was `opened` meanwhile: that is the last word then. */
    async function refresh({ chosen, opened: works = false } = {}) {
      const found = [];
      for (const api of Object.keys(APIS)) {
        if (!browser[api]) continue;
        let handles;
        try { handles = await browser[api][APIS[api].list](); } catch (e) { // what was known of it stays, and the page goes on
          handles = [...known.values()].filter((k) => k.driver.api === api).map((k) => k.handle);
          if (!works) tell(heard(e.message), true);
        }
        if (chosen && chosen.api === api) handles = new Set([...handles, chosen.handle]); // it may be used, whatever the list says
        for (const handle of handles) {
          const held = known.get(names.get(handle));
          // one in use stays what it is, whatever becomes of its record
          const driver = handle.connected !== false && (held && (held.link || phase(names.get(handle)) === 'opening') ? held.driver : driverOf(api, handle));
          if (!driver) continue;
          if (held && held.driver.id !== driver.id) { known.delete(names.get(handle)); names.delete(handle); }
          const id = idOf(handle, driver);
          if (known.has(id)) known.get(id).driver = driver; else known.set(id, { handle, driver, link: null, wanted: false });
          const { link } = known.get(id);
          found.push({ id: id.slice(WAY.length + 1), name: driver.name, about: link ? link.note : `${api === 'usb' ? 'USB' : say('serial port')} · ${word(driver.about)}`, kind: driver.kind, transport: api, may: driver.may });
        }
      }
      put(found);
      return found;
    }
    const phase = (id) => (gear.get().devices.find((d) => d.id === id) || { phase: 'gone' }).phase;
    // another device took the page, or this one was closed: its link is over
    gear.on((s, e) => {
      const k = e.type === 'closed' && known.get(e.id);
      if (!k) return;
      const { link } = k;
      k.link = null;
      k.wanted = false;
      warn(e.id, link);
    });
    /** What must not be passed over about a device that was closed stands in its row until it is unplugged. */
    function warn(id, link) {
      const why = (link && link.left && link.left()) || '';
      if (!why) return;
      gear.send({ type: 'open', id });
      gear.send({ type: 'failed', id, why });
      known.get(id).left = true;
      tell(why, true);
    }
    /** Lets go of the device; the page has its own source back when this one was it. */
    async function release(k) {
      const { link } = k;
      k.link = null;
      if (link && link.source) await leave(); else if (link) await link.close();
    }
    async function connect(id, settings = {}) {
      const k = known.get(id);
      if (k.link && phase(id) === 'failed') await release(k);
      if (!gear.send({ type: 'open', id })) { gear.send({ type: 'inspect', id }); if (k.link) opened(id); return; }
      // one that receives takes the page, unless another is chosen before it answers; one beside it takes nothing
      const choice = k.driver.kind === 'radio' ? select() : null;
      tell('');
      const driver = code(k.driver);
      k.wanted = true; // a cable that comes loose while it is being opened is no farewell
      k.returned = k.left = false;
      try {
        k.link = await driver.open(k.handle, { id, settings, limits: k.driver.limits, note: (note) => gear.send({ type: 'trying', id, note }),
          gone: (why) => { k.link = null; gear.send({ type: 'failed', id, why }); refresh(); } });
        if (choice && choice.aborted) { const { link } = k; k.link = null; await link.close(); gear.send({ type: 'closed', id }); warn(id, link); return; }
        const { source, params } = k.link;
        gear.send({ type: 'described', id, params: params || [] });
        if (source) { source.id = id; await take(source); }
        if (choice && choice.aborted) return; // the one chosen since then closed it
        gear.send({ type: 'opened', id });
        gear.send({ type: 'inspect', id });
        await refresh({ opened: true });
        opened(id);
      } catch (e) {
        gear.send({ type: 'failed', id, why: driver.why(e) });
        if (e.name === 'SecurityError') k.wanted = false; // plugging it in again gives no permission
        if (k.wanted && k.returned && k.driver.back) await connect(id, settings); // it came back meanwhile
      }
    }
    async function disconnect(id, why = say('disconnected'), unplugged = false) {
      const k = known.get(id);
      const { link } = k;
      k.wanted = k.left = false;
      await release(k);
      gear.send({ type: 'closed', id });
      tell(why);
      if (!unplugged) warn(id, link);
      await refresh();
    }
    async function forget(id) {
      const k = known.get(id);
      if (phase(id) !== 'idle') await disconnect(id);
      try { await k.handle.forget(); } catch (e) { tell(heard(e.message), true); return; }
      const { [numbers(k.driver.api, k.handle)]: _, ...rest } = kinds.get();
      kinds.set(rest);
      known.delete(id);
      names.delete(k.handle);
      await refresh();
      tell(say('forgotten: the browser asks again next time'));
    }
    /** Connects a device of the type `id` over `api`: the one that is allowed and at rest when there is one alone,
     *  else the one its reader chooses in the browser's own window. Returns a word about a choice that was not
     *  made, or of a device that is in use already, or ''; what went wrong is thrown. */
    async function add(id, api, settings) {
      const driver = drivers().find((d) => d.id === id && d.api === api);
      const idle = [...known].filter(([at, k]) => k.handle.connected !== false && k.driver.api === api && matches(k.handle, driver) && phase(at) === 'idle');
      let handle;
      try {
        if (idle.length === 1) [[, { handle }]] = idle;
        else {
          tell(say('choose the device in the browser\'s window…'));
          handle = await browser[api][APIS[api].ask]({ filters: driver.filters });
        }
      } catch (e) {
        tell('');
        if (e.name === 'NotFoundError') return say('no device chosen: plug it in by a data cable, and choose it in the browser\'s window');
        throw new Error(e.name === 'SecurityError' ? say('this page may not ask for it: the browser or its administrator forbids it') : e.message);
      }
      tell('');
      // no second opening, and what was set here did not reach it
      if (['opening', 'on', 'lost'].includes(phase(names.get(handle)))) return say('{1} is in use already, and nothing was set: set it in the pane Device, or disconnect it first', known.get(names.get(handle)).driver.name);
      kinds.set({ ...kinds.get(), [numbers(api, handle)]: id });
      await refresh({ chosen: { api, handle } });
      if (handle.connected === false) throw new Error(say('the chosen device is not connected: plug it in, and choose it again'));
      const at = names.get(handle);
      await connect(at, settings);
      const d = gear.get().devices.find((x) => x.id === at);
      if (d && d.phase === 'failed') throw new Error(d.why);
      return '';
    }
    /** Another handle may stand for the same device after it was plugged in again. */
    async function back() {
      const found = await refresh();
      for (const [id, k] of known) {
        if (!k.wanted || k.link || !k.driver.back) continue;
        if (phase(id) === 'opening') { k.returned = true; continue; }
        const now = found.map((d) => `${WAY}:${d.id}`).find((x) => known.get(x).driver.id === k.driver.id && known.get(x).driver.api === k.driver.api);
        if (!now) continue;
        if (now !== id) { gear.send({ type: 'closed', id }); known.delete(id); }
        await connect(now);
      }
    }
    for (const api of Object.keys(APIS)) {
      if (!browser[api]) continue;
      browser[api].addEventListener('connect', (e) => { if (drivers().some((d) => d.api === api && matches(e.device || e.target, d))) back(); });
      browser[api].addEventListener('disconnect', async (e) => {
        const [id, k] = [...known].find(([, x]) => x.handle === (e.device || e.target)) || [];
        if (k && k.link && k.link.source) await disconnect(id, say('{1} was unplugged', k.driver.name), true);
        else {
          if (k && k.left) { k.left = false; gear.send({ type: 'closed', id }); }
          await refresh();
        }
      });
    }
    return { refresh, connect, disconnect, forget, add,
      /** The controls of a connected device that is set by itself, not by a tuning. */
      link: (id) => (known.has(id) ? known.get(id).link : null),
      /** Which device it is, by its own word; null for one that does not say. */
      identity: (id) => { const { link } = known.get(id) || {}; return (link && link.identity) || null; },
      acts: (d) => (['on', 'lost'].includes(d.phase) || (known.has(d.id) && known.get(d.id).link) ? [{ act: 'disconnect', label: say('Disconnect'), run: (key) => disconnect(`${WAY}:${key}`) }]
        : d.phase === 'opening' ? [] : [{ act: 'forget', label: say('Forget'), run: (key) => forget(`${WAY}:${key}`) }]),
      /** Best effort: a closing page may not finish this. */
      letGo() { for (const k of known.values()) { k.wanted = false; if (k.link) k.link.close(); } } };
  };
  g.WaveglassDrivers = []; // each driver's file, loaded after this one, adds its own code
})(globalThis);

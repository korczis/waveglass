// Devices plugged into this computer. Which there are is said by the drivers, and this file knows none:
// a driver is an entry of globalThis.WaveglassDrivers, and a new one needs no line here or in the page.
//
//   (what `set(update, descriptor)` leaves in force, `values()` says)
//   { id, api: 'usb' | 'serial', name, about, kind: 'radio' | 'device', may: [ability], filters: [the browser's own filters],
//     back,                      true: it is connected again by itself when it is plugged in again
//     make(context) → { open(handle, { id, note(text), gone(why) }) → { note, close(), source?, params?, values?, set? },
//                       why(error) → text } }
//
// `source` is given by a device that receives a band (src/usb.js), `params` by one that is set. What was
// allowed before is listed without a question; the browser's own window opens by a click only, and
// WebUSB and Web Serial each have their own, so there is one way for each and none for a product.
(function (g) {
  const APIS = {
    usb: { list: 'getDevices', ask: 'requestDevice', is: (h, f) => h.vendorId === f.vendorId && h.productId === f.productId },
    serial: { list: 'getPorts', ask: 'requestPort', is: (h, f) => { const i = h.getInfo(); return i.usbVendorId === f.usbVendorId && i.usbProductId === f.usbProductId; } },
  };
  const WAY = 'local';

  /** `browser` holds the browser's `usb` and `serial`, or not; `take(source)` puts a source on the page and
   *  `leave()` gives the page its own back; `tell(text, bad)` says what no row can. */
  g.WaveglassLocal = ({ gear, put, drivers, browser, context, say, heard, tell, take, leave, opened }) => {
    const known = new Map(); // id → { handle, driver, link, wanted }
    const names = new Map(); // a handle's id, the same for as long as the browser gives the same handle
    const counts = {};
    const made = new Map(drivers.map((d) => [d, d.make(context)]));
    const usable = [...new Set(drivers.map((d) => d.api))];
    const idOf = (handle, driver) => {
      if (!names.has(handle)) { counts[driver.id] = (counts[driver.id] || 0) + 1; names.set(handle, `${WAY}:${driver.id}-${counts[driver.id]}`); }
      return names.get(handle);
    };
    async function refresh() {
      const found = [];
      for (const api of usable) {
        if (!browser[api]) continue;
        for (const handle of await browser[api][APIS[api].list]()) {
          const driver = handle.connected !== false && drivers.find((d) => d.api === api && d.filters.some((f) => APIS[api].is(handle, f)));
          if (!driver) continue;
          const id = idOf(handle, driver);
          if (!known.has(id)) known.set(id, { handle, driver, link: null, wanted: false });
          const { link } = known.get(id);
          found.push({ id: id.slice(WAY.length + 1), name: driver.name, about: link ? link.note : `${api === 'usb' ? 'USB' : say('serial port')} · ${say(driver.about)}`, kind: driver.kind, transport: api, may: driver.may });
        }
      }
      put(found);
      return found;
    }
    const phase = (id) => gear.get().devices.find((d) => d.id === id).phase;
    // another device took the page, or this one was closed: its link is over
    gear.on((s, e) => { const k = e.type === 'closed' && known.get(e.id); if (k) { k.link = null; k.wanted = false; } });
    /** Lets go of the device; the page has its own source back when this one was it. */
    async function release(k) {
      const { link } = k;
      k.link = null;
      if (link && link.source) await leave(); else if (link) await link.close();
    }
    async function connect(id) {
      const k = known.get(id);
      if (phase(id) === 'failed') await release(k);
      if (!gear.send({ type: 'open', id })) { gear.send({ type: 'inspect', id }); if (k.link) opened(id); return; }
      tell('');
      const driver = made.get(k.driver);
      try {
        k.link = await driver.open(k.handle, { id, note: (note) => gear.send({ type: 'trying', id, note }),
          gone: (why) => { k.link = null; gear.send({ type: 'failed', id, why }); refresh(); } });
        const { source, params } = k.link;
        k.wanted = true;
        gear.send({ type: 'described', id, params: params || [] });
        if (source) { source.id = id; await take(source); }
        gear.send({ type: 'opened', id });
        gear.send({ type: 'inspect', id });
        await refresh();
        opened(id);
      } catch (e) { gear.send({ type: 'failed', id, why: driver.why(e) }); }
    }
    async function disconnect(id, why = say('disconnected')) {
      const k = known.get(id);
      k.wanted = false;
      await release(k);
      gear.send({ type: 'closed', id });
      tell(why);
      await refresh();
    }
    async function forget(id) {
      const k = known.get(id);
      if (phase(id) !== 'idle') await disconnect(id);
      await k.handle.forget();
      known.delete(id);
      names.delete(k.handle);
      await refresh();
      tell(say('forgotten: the browser asks again next time'));
    }
    /** The browser's own window, for every device of that kind the page has a driver for. */
    async function choose(api) {
      tell(say('choose the device in the browser\'s window…'));
      let handle;
      try {
        handle = await browser[api][APIS[api].ask]({ filters: drivers.filter((d) => d.api === api).flatMap((d) => d.filters) });
      } catch (e) {
        if (e.name === 'NotFoundError') tell(say('no device chosen: plug it in by a data cable, and choose it in the browser\'s window'));
        else tell(e.name === 'SecurityError' ? say('this page may not ask for it: the browser or its administrator forbids it') : heard(e.message), true);
        return;
      }
      tell('');
      await refresh();
      await connect(names.get(handle));
    }
    /** Another handle may stand for the same device after it was plugged in again. */
    async function back() {
      const found = await refresh();
      for (const [id, k] of known) {
        if (!k.wanted || k.link || !k.driver.back) continue;
        const now = found.map((d) => `${WAY}:${d.id}`).find((x) => known.get(x).driver === k.driver);
        if (!now) continue;
        if (now !== id) { gear.send({ type: 'closed', id }); known.delete(id); }
        await connect(now);
      }
    }
    for (const api of usable) {
      if (!browser[api]) continue;
      browser[api].addEventListener('connect', back);
      browser[api].addEventListener('disconnect', async (e) => {
        const [id, k] = [...known].find(([, x]) => x.handle === (e.device || e.target)) || [];
        if (k && k.link && k.link.source) await disconnect(id, say('{1} was unplugged', k.driver.name)); else await refresh();
      });
    }
    return { refresh, connect, disconnect, forget, choose,
      /** The controls of a connected device that is set by itself, not by a tuning. */
      link: (id) => (known.has(id) ? known.get(id).link : null),
      acts: (d) => (['on', 'lost'].includes(d.phase) || (known.has(d.id) && known.get(d.id).link) ? [{ act: 'disconnect', label: say('Disconnect'), run: (key) => disconnect(`${WAY}:${key}`) }]
        : d.phase === 'opening' ? [] : [{ act: 'forget', label: say('Forget'), run: (key) => forget(`${WAY}:${key}`) }]),
      ways: () => usable.map((api) => ({ api, there: !!browser[api], names: drivers.filter((d) => d.api === api).map((d) => d.name) })),
      /** Best effort: a closing page may not finish this. */
      letGo() { for (const k of known.values()) if (k.link) k.link.close(); } };
  };
  g.WaveglassDrivers = []; // each driver's file, loaded after this one, adds its own
})(globalThis);

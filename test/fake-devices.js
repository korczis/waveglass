// Two devices nobody has heard of, for test/devices.cjs: a receiver on USB with stages of its own names,
// and a lamp on a serial port. Each is a record (test/fake-records.json, which the test puts beside the
// page's own) and code as src/gear/local.js describes it, and nothing else in the page knows of them.
(() => {
  const log = [];
  const handle = (more) => ({ async forget() { this.of.allow([]); }, ...more });
  // what was allowed stays allowed on the next visit, as in a browser
  const api = (list, ask, h) => { const a = { addEventListener() {}, allowed: sessionStorage.getItem(list) ? [h] : [], allow(l) { a.allowed = l; sessionStorage[l.length ? 'setItem' : 'removeItem'](list, 'yes'); },
    async [list]() { return a.allowed; }, async [ask]() { a.allow([h]); return h; } }; h.of = a; return a; };
  const usb = handle({ vendorId: 0xfeed, productId: 1 });
  const port = handle({ getInfo: () => ({ usbVendorId: 0xfeed, usbProductId: 2 }) });
  Object.defineProperty(navigator, 'usb', { value: api('getDevices', 'requestDevice', usb) });
  Object.defineProperty(navigator, 'serial', { value: api('getPorts', 'requestPort', port) });
  const receiver = { code: 'zorp', api: 'usb',
    make: (context) => ({ why: (e) => e.message, async open(_, { settings, limits: told }) {
      log.push(`with ${JSON.stringify(settings)} of ${told.rates}`);
      const inner = window.WaveglassDemo.createDemo([], [], await context.profiles());
      const { limits: known } = await inner.status();
      const own = { gains: { frob: 6, ...settings.gains }, switches: { hum: false }, settings: { taper: 'hann', trim: 0.5 } };
      const limits = { ...known, freq: told.freq, gains: told.gains, switches: [{ id: 'hum', label: 'Hum filter', default: false }],
        params: [{ key: 'taper', name: 'Taper', kind: 'choice', powers: false, options: [{ value: 'hann', name: 'Hann' }, { value: 'flat', name: 'Flat top' }], default: 'hann' },
          { key: 'trim', name: 'Trim', kind: 'range', powers: false, min: -2, max: 2, step: 0.25, unit: 'ppm', default: 0.5, advanced: true, needs: { key: 'taper', is: ['flat'] } }, { key: 'broken', name: 'Broken', kind: 'range', powers: false, min: 5, max: 1, step: 1 }] };
      const all = (p) => ({ ...p, ...own, gains: { ...own.gains }, switches: { ...own.switches }, settings: { ...own.settings } });
      let end = () => {};
      window.__zorp = { own, stop: (why) => end(why) };
      return { note: 'Zorp 9000 · serial 7', close() {}, source: { simulated: false, usb: true, channel: inner.channel, audioSource: inner.audioSource,
        async status() { const s = await inner.status(); return { ...s, simulated: false, station: 'Zorp', limits, params: all(s.params) }; },
        async tune({ gains, switches, settings, ...u }) { log.push(JSON.stringify({ gains, switches, settings })); Object.assign(own.gains, gains); Object.assign(own.switches, switches); Object.assign(own.settings, settings); return all(await inner.tune(u)); },
        connect(onFrame, onState) { end = (why) => { stop(); onState(why, true); }; const stop = inner.connect((f) => onFrame({ ...f, simulated: false, gain: { ...own.gains, ...own.switches } })); return stop; },
        close() { log.push('closed'); } } };
    } }) };
  const lamp = { code: 'lamp', api: 'serial',
    make: () => ({ why: (e) => e.message, async open(_, { gone }) {
      const at = { level: 40, on: true };
      window.__lamp = { at, gone };
      return { note: 'Glow Worm · 3 LEDs', async close() { log.push('dark'); }, values: () => at,
        params: [{ key: 'on', name: 'Lit', kind: 'switch', powers: false, default: true, via: 'settings' }, { key: 'level', name: 'Brightness', kind: 'range', powers: false, min: 0, max: 100, step: 5, unit: '%', default: 40, via: 'settings', needs: { key: 'on', is: [true] } },
          { key: 'blink', name: 'Blink once', kind: 'action', powers: false, via: 'settings' }, { key: 'wipe', name: 'Wipe its memory', kind: 'action', powers: false, confirm: 'This cannot be taken back.', via: 'settings' }],
        async set({ settings }) { log.push(JSON.stringify(settings)); if (settings.level === 100) throw new Error('too bright'); const { blink, wipe, ...kept } = settings; return Object.assign(at, kept); } };
    } }) };
  window.__devices = { log };
  let drivers;
  Object.defineProperty(window, 'WaveglassDrivers', { get: () => drivers, set(v) { v.push(receiver, lamp); drivers = v; } });
})();

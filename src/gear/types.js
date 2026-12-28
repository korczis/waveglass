// The types of radio and device the page can add, derived from their records (server/driver.schema.json):
// what each is called, how it can be connected here, and what is set before it is. A record is the whole
// type; a protocol that only code can speak is a driver of src/gear/local.js, which a record names. No page,
// no words of its own and no product here. proofs/Waveglass/Types.lean proves what `ways` and `first` promise.
//
//   all({ shipped, server, own }) → [type]      each argument is records by their names. A name belongs to the first that has it
//     type   { id, label, about, tested, note, kind, from: 'shipped' | 'server' | 'own', record }
//   any(label, about)                           the type of a radio known by its address alone
//   ways(type, { codes, browser, served }) → [{ api, why, entry? }]
//     api    'usb', 'serial'   a device plugged into this computer      'page'     a part of the page itself
//            'server'          a radio of this page's server            'address'  a waveglass server elsewhere
//     why    ''  it can be used, else 'browser' (this browser has not the API), 'code' (this page has not the code),
//            'server' (this page has no server), 'unknown' (the server has not this driver)
//     codes    what registered in globalThis.WaveglassDrivers     browser  { usb, serial }: which of the two it has
//     served   the names of the drivers this page's server has, or null when there is no server
//   settings(type, way) → descriptors (src/gear/params.js) of what is asked before it is connected. Those by way
//     of 'connect' are the page's own, and it says their names
//   drivers(types, codes) → what src/gear/local.js opens: the record's part and the code's
(function (g) {
  const P = g.WaveglassParams;
  const ANY = 'any'; // the radio nobody knows the type of: only its address is needed
  const FILTER = { usb: (x) => ({ vendorId: x.vendor, productId: x.product }), serial: (x) => ({ usbVendorId: x.vendor, usbProductId: x.product }) };
  const mhz = (hz) => Number((hz / 1e6).toFixed(3));
  const about = (r) => r.about || (r.freq ? `${mhz(r.freq.min)}–${mhz(r.freq.max)} MHz` : '');

  function all(sources) {
    const out = [];
    for (const from of ['shipped', 'server', 'own']) {
      for (const [id, record] of Object.entries(sources[from] || {})) {
        if (!out.some((t) => t.id === id)) out.push({ id, label: record.label, about: about(record), tested: record.tested === true, note: record.note || '', kind: record.kind || 'radio', from, record });
      }
    }
    return out;
  }

  /** The type for a radio of any kind that a server elsewhere runs: its address says the rest. */
  const any = (label, about) => ({ id: ANY, label, about, tested: true, note: '', kind: 'radio', from: 'shipped', record: {} });

  const speaks = (codes, entry) => codes.find((c) => c.code === entry.code && c.api === entry.api);
  function ways(type, { codes, browser, served }) {
    if (type.id === ANY) return [{ api: 'address', why: '' }];
    const out = (type.record.browser || []).map((entry) => ({ api: entry.api, entry,
      why: entry.api === 'page' ? '' : !speaks(codes, entry) ? 'code' : browser[entry.api] ? '' : 'browser' }));
    if (type.record.match) {
      out.push({ api: 'server', why: !served ? 'server' : served.includes(type.id) ? '' : 'unknown' });
      out.push({ api: 'address', why: '' });
    }
    return out;
  }
  /** The way offered first: the first that can be used. */
  const first = (list) => list.find((w) => !w.why) || null;

  /** What a radio of this record takes, in the form a radio says its own limits in. */
  const limits = (record, entry = {}) => ({ rates: record.rates.filter((r) => !entry.rates || entry.rates.includes(r)), freq: [record.freq.min, record.freq.max],
    gains: record.gains.map(({ element, ...x }) => x), switches: record.switches.map(({ gain, setting, ...x }) => ({ ...x, powers_antenna: !!x.powers_antenna })),
    ...('dc_spike' in record && { dc_spike: record.dc_spike }) });

  // a key of the page's own holds a dash, which no key of a record may
  const ask = (key, more) => ({ key, kind: 'text', via: 'connect', ...more });
  function settings(type, way) {
    const address = way.api === 'address' ? [ask('radio-address', { hint: '192.0.2.20', needed: true })] : [];
    if (type.kind === 'device' || type.id === ANY) return address;
    const own = limits(type.record, way.entry);
    const start = own.rates.includes(type.record.default_rate) ? type.record.default_rate : own.rates[0];
    return [...address, ...(way.api === 'server' ? [ask('radio-name', { default: type.label, needed: true }), ask('device-serial')] : []),
      { key: 'start-rate', kind: 'choice', via: 'connect', options: own.rates.map((r) => ({ value: r, name: `${r / 1e6} MS/s` })), default: start },
      ...P.of({ gains: own.gains, switches: own.switches }).params];
  }

  /** Each way of a type over a browser's API that the page has the code for. */
  const drivers = (types, codes) => types.flatMap((t) => (t.record.browser || []).map((entry) => [entry, speaks(codes, entry)]).filter(([, code]) => code)
    .map(([entry, code]) => ({ id: t.id, api: entry.api, name: t.label, about: t.about, kind: t.kind, filters: entry.ids.map(FILTER[entry.api]),
      may: code.may, back: code.back, code, limits: t.kind === 'radio' ? limits(t.record, entry) : null })));

  g.WaveglassTypes = { all, any, ways, first, settings, drivers, limits, ANY };
})(globalThis);

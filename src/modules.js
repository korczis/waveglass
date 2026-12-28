// A module: what the page does with a frequency. It is a band's record (bands/<id>.rhai, or a place
// of the frequency plan) joined with the decoders that read what is sent there. The frequency alone
// finds it: the receiver follows from the module, never the module from the receiver. No DOM, no state.
//
//   resolve(bands, { freq, listen, rate }, { named, opened })   { band, by, name }: the module and why it is
//                 `by`: 'named' (the address says it), 'opened' (the reader opened it), 'channel', 'part',
//                 'range' (between its parts), 'view' (its centre is in view), '' with no band
//   decoders(band, protocols)    the protocols (server/protocols.json) sent within the band
//   fills(band, protocols)       its panels that have something to show; lacks(…) says why of each other one
//   told(bands, protocols, mhz)  the module of one frequency as the API and the agents' tool module answer it
//                                (native/server/modules.rs answers alike: native/server/tests/data/modules.jsonl)
(function (g) {
  const { edges } = g.WaveglassBandList;
  const HZ = 1e6;
  const GRADES = ['channel', 'part', 'range'];
  // What a panel draws besides the spectrum: readings of devices, of any kind or of one.
  const NEEDS = { devices: () => true, sky: (p) => p.category === 'aircraft', map: (p) => p.category === 'aircraft' };

  // In whole hertz, as a radio is tuned: 512.0003 * 1e6 is a hair over 512000300, and a band's own edge would lie outside it.
  const whole = (mhz) => Math.round(mhz * HZ);
  // A band's limits, read again only when its channels or parts are others (the editor puts new ones in).
  const known = new WeakMap();
  function limits(band) {
    let its = known.get(band);
    if (!its || its.plan !== band.plan || its.parts !== band.parts) {
      its = { plan: band.plan, parts: band.parts, ...edges(band),
        channels: band.plan.map((c) => ({ hz: whole(c.mhz), name: c.name })),
        spans: band.parts.map((p) => ({ from: whole(p.from), to: whole(p.to), name: p.name })) };
      known.set(band, its);
    }
    return its;
  }
  /** The closest hold a band has on a frequency, the narrowest thing first; null when it has none. */
  function holds(band, hz) {
    const { from, to, channels, spans } = limits(band);
    const near = Math.min(band.width, band.step) / 2;
    if (hz < from - near || hz > to + near) return null;
    const channel = channels.find((c) => Math.abs(c.hz - hz) <= near);
    if (channel) return { grade: 0, name: channel.name };
    if (hz < from || hz > to) return null;
    const part = spans.find((p) => p.from <= hz && hz <= p.to);
    return part ? { grade: 1, name: part.name } : { grade: 2, name: '' };
  }
  /** Written by hand first; then the closest hold; then what can be listened to. Less is better. */
  const planned = (band) => band.use !== undefined;
  const rank = (band, { grade }) => (planned(band) ? 6 : 0) + 2 * grade + (band.audible ? 0 : 1);

  function resolve(bands, { freq, listen, rate }, { named = '', opened = null } = {}) {
    const asked = named && bands.find((b) => b.id === named);
    if (asked) return { band: asked, by: 'named', name: '' };
    const hz = listen || freq;
    if (opened && holds(opened, hz)) return { band: opened, by: 'opened', name: '' };
    let best = null;
    for (const band of bands) {
      const held = holds(band, hz);
      // the first of equals stays: the list of the plan has the narrowest first
      if (held && (!best || rank(band, held) < best.rank)) best = { ...held, band, rank: rank(band, held) };
    }
    if (best) return { band: best.band, by: GRADES[best.grade], name: best.name };
    const inView = (b) => Math.abs(b.mhz * HZ - freq) < rate * 0.45;
    if (opened && inView(opened)) return { band: opened, by: 'opened', name: '' };
    const near = bands.find((b) => !planned(b) && inView(b));
    return near ? { band: near, by: 'view', name: '' } : { band: undefined, by: '', name: '' };
  }

  function decoders(band, protocols) {
    const { from, to } = limits(band);
    return protocols.filter(({ radio }) => (radio.mhz + radio.within) * HZ >= from && (radio.mhz - radio.within) * HZ <= to);
  }
  function fills(band, protocols) {
    const its = decoders(band, protocols);
    return band.panels.filter((k) => !NEEDS[k] || its.some(NEEDS[k]));
  }
  function lacks(band, protocols) {
    const shown = fills(band, protocols);
    return band.panels.filter((k) => !shown.includes(k))
      .map((k) => `the panel ${k} shows what a decoder reads, and no protocol of protocols/ is sent in this band`);
  }
  function told(bands, protocols, mhz) {
    if (typeof mhz !== 'number' || !(mhz >= 0.001 && mhz <= 10000)) throw new Error('mhz must be a number from 0.001 to 10000');
    const { band, by, name } = resolve(bands, { freq: Math.round(mhz * HZ), listen: 0, rate: 0 });
    const module = band ? Object.fromEntries(['id', 'label', 'about', 'mode', 'step', 'width', 'card', 'panels'].map((k) => [k, band[k]])) : null;
    return { schema: 'waveglass-module/1', mhz, by, name, module, decoders: band ? decoders(band, protocols).map(({ id, label }) => ({ id, label })) : [] };
  }
  g.WaveglassModules = { resolve, decoders, fills, lacks, told };
})(globalThis);

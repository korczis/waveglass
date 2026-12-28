// Where the radio's centre may stand so that a protocol's receiver works. Its record says it: `within`
// MHz on each side of the carrier must lie in the span (protocols/*.rhai), so 1090 MHz at 2.4 MS/s is
// read from 200 kHz around it and at 2 MS/s from 1090 alone. The server decides the same in
// native/profile/carrier.rs; proofs/Waveglass/Carrier.lean holds both.
//
//   reads(radio, rate, freq)     whether that record's receiver works there
//   rates(radio)                 [the least, the most] sample rate at which it does
//   needs(radios, rate, freq)    what is missing where a carrier is in view and none is read, else null:
//                                { hz, rates: [least, most], centre: [from, to] }, centre null at a wrong rate
//   place(at, band, radios, { rate, rates, freq })   where a band is opened: { ...at, freq, rate }
//   held(at, band, radios, { now, rates, freq })     where a dial, a memory or a link that says `at` ends, so that
//                                a band that is only read is read: { ...at, freq?, rate? }; `now` is the tuning in force
//   why(needs, say)              the same as a sentence, in English without `say`
(function (g) {
  const RATE_MAX = 10000000; // as native/devices.rs: above this it costs more than half a core
  const hz = (mhz) => Math.round(mhz * 1e6);
  const clamp = (lo, hi, x) => Math.max(lo, Math.min(hi, x));
  /** How far from the carrier the centre may stand; under zero the span is too narrow. */
  const room = (radio, rate) => Math.floor(rate / 2) - hz(radio.within);
  const takes = (radio, rate) => rate <= RATE_MAX && room(radio, rate) >= 0;
  const reads = (radio, rate, freq) => takes(radio, rate) && Math.abs(hz(radio.mhz) - freq) <= room(radio, rate);

  const rates = (radio) => [2 * hz(radio.within), RATE_MAX];

  function needs(radios, rate, freq) {
    if (radios.some((r) => reads(r, rate, freq))) return null;
    const radio = radios.find((r) => Math.abs(hz(r.mhz) - freq) < rate / 2);
    if (!radio) return null;
    const [at, far] = [hz(radio.mhz), room(radio, rate)];
    return { hz: at, rates: rates(radio), centre: takes(radio, rate) ? [at - far, at + far] : null };
  }

  /** The band's own centre, or the nearest from which the devices that send in the band are read; at the
   *  nearest rate the radio has that suffices. A radio with none keeps the rate, and the panel says why. */
  function place(at, band, radios, { rate, rates, freq: [lo, hi] }) {
    const { from, to } = g.WaveglassBandList.edges(band);
    const mine = radios.filter((r) => hz(r.mhz) >= from && hz(r.mhz) <= to);
    const enough = rates.filter((r) => mine.every((x) => takes(x, r)));
    const under = enough.filter((r) => r <= rate);
    if (!mine.length || !enough.length) return { ...at, rate };
    const chosen = under.length ? Math.max(...under) : Math.min(...enough);
    const freq = mine.reduce((f, x) => clamp(hz(x.mhz) - room(x, chosen), hz(x.mhz) + room(x, chosen), f), at.freq);
    return { ...at, freq: clamp(lo, hi, freq), rate: chosen };
  }

  /** A band with nothing to hear is tuned to for what its decoders read, so a dial on their carrier takes the
   *  centre and the rate along. What reads already stays: the reader chose it. A rate that suits stays too;
   *  otherwise it is the band's own. A dial beside the carrier, a centre far from it, and a radio no rate of which suits, are left alone. */
  function held(at, band, radios, { now, rates, freq: range }) {
    if (!band || band.audible) return at;
    const { from, to } = g.WaveglassBandList.edges(band);
    const mine = radios.filter((r) => hz(r.mhz) >= from && hz(r.mhz) <= to &&
      (at.listen ? Math.abs(at.listen - hz(r.mhz)) <= hz(r.within) : Math.abs(at.freq - hz(r.mhz)) <= band.rate / 2));
    const suits = (rate) => rates.includes(rate) && mine.every((r) => takes(r, rate));
    if (!mine.length || !rates.some(suits)) return at;
    const [rate, freq] = [at.rate || (now && now.rate), at.freq || now.freq];
    if (suits(rate) && mine.every((r) => reads(r, rate, freq))) return at;
    return place({ ...at, freq }, band, radios, { rate: suits(at.rate) ? at.rate : band.rate, rates, freq: range });
  }

  const plain = (text, ...values) => text.replace(/\{(\d)\}/g, (_, i) => values[i - 1]);
  const why = ({ hz: at, rates, centre }, say = plain) => (centre
    ? say('A device that sends on {1} MHz is in view and cannot be read from this centre: tune between {2} and {3} MHz.', at / 1e6, ...centre.map((x) => x / 1e6))
    : say('A device that sends on {1} MHz is in view and cannot be read at this sample rate: choose one from {2} to {3} MS/s.', at / 1e6, ...rates.map((x) => x / 1e6)));

  g.WaveglassCarrier = { reads, rates, needs, place, held, why };
})(globalThis);

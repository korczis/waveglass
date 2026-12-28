// What the page says of the aircraft a radio hears: which of them are still there, and where there are
// none, why. No DOM and no state.
//
//   present(frame, protocols)    the frame's `devices` without those silent for longer than their record's
//                                `silent_s` (protocols/*.rhai), by the radio's own clock; as it came otherwise
//   why(frame, record, { rates, freq }, say)     null where an aircraft has a place, else { kind, text, fix }:
//        old        the radio's program has no decoder of aircraft
//        centre     from this centre they are not read         rate   nor at this sample rate
//        narrow     this radio has no rate, or no frequency, at which they are
//        quiet      it listens and hears none                 placeless   it hears some, and none said its place
//        `fix`: opening the band puts it right
(function (g) {
  function present({ devices: said, t }, protocols) {
    if (!said || !said.devices) return said;
    const silent = (d) => (protocols.find((p) => p.id === d.protocol) || {}).silent_s;
    const devices = said.devices.filter((d) => !(silent(d) && t - d.last > silent(d)));
    return devices.length === said.devices.length ? said : { ...said, devices };
  }

  const plain = (text, ...values) => text.replace(/\{(\d)\}/g, (_, i) => values[i - 1]);
  function why(frame, { id, radio }, { rates, freq: [lo, hi] }, say = plain) {
    const { reads, needs, why: lacks } = g.WaveglassCarrier;
    const [hz, said] = [Math.round(radio.mhz * 1e6), frame.devices];
    const mine = said && said.devices ? said.devices.filter((d) => d.protocol === id) : [];
    if (mine.some((d) => 'latitude' in d.values)) return null;
    if (mine.length) return { kind: 'placeless', fix: false, text: say('Aircraft heard: {1}. None has said its place yet: it takes two of its messages, sent within ten seconds.', mine.length) };
    if (said === undefined) return { kind: 'old', fix: false, text: say('This radio runs an older program without a decoder of aircraft. Update the program on the computer the radio is plugged into.') };
    if (!reads(radio, frame.rate, frame.freq)) {
      const able = hz >= lo && hz <= hi && rates.some((r) => reads(radio, r, hz));
      if (!able) return { kind: 'narrow', fix: false, text: say('This radio cannot read aircraft: that takes {1} MHz and a sample rate from {2} to {3} MS/s.', radio.mhz, ...g.WaveglassCarrier.rates(radio).map((r) => r / 1e6)) };
      const need = needs([radio], frame.rate, frame.freq);
      return need ? { kind: need.centre ? 'centre' : 'rate', fix: true, text: lacks(need, say) }
        : { kind: 'centre', fix: true, text: say('Aircraft send on {1} MHz, and the radio looks elsewhere: from {2} to {3} MHz.', radio.mhz, (frame.freq - frame.rate / 2) / 1e6, (frame.freq + frame.rate / 2) / 1e6) };
    }
    if (said === null) return { kind: 'old', fix: false, text: say('This radio runs an older program without a decoder of aircraft. Update the program on the computer the radio is plugged into.') };
    return { kind: 'quiet', fix: false, text: say('The radio listens on {1} MHz and hears no aircraft. Give the antenna a clear view of the sky and look at the gain: aircraft are heard only in a direct line.', radio.mhz) };
  }
  g.WaveglassAircraft = { present, why };
})(globalThis);

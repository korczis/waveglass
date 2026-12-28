// The centre stays off 1090, where every aircraft sends: the radio's own spike stands at the centre. A radio
// of a narrower span is centred nearer, where the aircraft are still read (src/carrier.js).
// An aircraft is far and its pulses are short, so the gain is high: LNA 32 and VGA 50 are what
// FlightAware's dump1090 starts a HackRF with (HackRF.lna_gain and vga_gain in its sdr_hackrf.c, read on
// 2026-12-27), and a dongle's tuner gives all it has. The band switches no amplifier.
// One frequency for all of them: what each said and where it is comes first, how busy the channel is last.
#{
  label: "ADS-B",
  about: "Aircraft send their position on 1090 MHz in bursts of 120 µs. The view puts each one together from its messages: flight, height, speed, course and place.",
  mhz: 1092.0, start: 1090, audible: false, mode: "waveglass.profile.analysis.spectrum", hear: "am", step: 100000, width: 2000000,
  gain: #{ lna: 32, vga: 50, tuner: 100 },
  plan: [#{ name: "Mode S", mhz: 1090, about: "Replies and positions of aircraft" }],
  panels: ["devices", "sky", "map", "density", "activity"],
}

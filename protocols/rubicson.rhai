// Thermometers without a hygrometer, whose frame looks like a Nexus-TH's: where that one has its
// humidity, this one has a check. Read as a Nexus it would show a humidity nobody measured.
// The fields are described in prose by the owner of a Solight TE44; the check is not. Its polynomial and
// its start were searched for over ten recorded frames: of all 65 536 pairs one fits (0x31 from 0x6c,
// with the 28 bits filled up to 32 by zeros).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Rubicson", category: "weather",
  about: "Room and garden thermometers without a hygrometer, sold under many names in Europe. One sends its reading twelve times in a row, with a check.",
  models: ["Solight TE44", "Solight TE66", "EMOS E0107T"],
  line: #{ zero: [500, 1000], one: [500, 2000], mark: [500, 4000] },
  frame: #{ bits: 36, repeats: 12, tail: 2 }, // an older make sends two bits more
  fields: [
    field("id", 8), field("battery_ok", 1), fixed(1, 0), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), fixed(4, 15), check(8),
  ],
  checks: [crc(8, 0x31, 0x6c, #{ over: [0, 28], pad: 4 }), agree(3)],
  rivals: ["nexus-th"], // reads the check as a humidity when it is 100 or less; the check decides
  // an invented device; channel 2, 21.5 degrees
  example: #{ raw: "5a90d7fd8", values: #{ id: 90, battery_ok: true, channel: 2, temperature: 21.5 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/solight_te44"],
}])

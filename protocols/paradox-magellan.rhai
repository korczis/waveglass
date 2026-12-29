// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// Bits 2 and 4 to 7 of the state were not told apart.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Paradox Magellan", category: "security",
  about: "Door contacts and smoke detectors of a house alarm. Each sends its number and its state, with a check. This page only listens: nothing here can send or silence one.",
  models: ["Paradox Magellan"],
  line: #{ zero: [396, 198], one: [198, 396], mark: [1186, 396] },
  frame: #{ bits: 32, repeats: 4, tail: 1 },
  fields: [
    field("id", 16, #{ lsb: true }), field("alarm", 1), field("tamper", 1), spare(1), field("battery_ok", 1, #{ flip: true }), spare(4), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 24] }), agree(3)],
  // an invented device
  example: #{ raw: "2c4880c6", values: #{ id: 4660, alarm: true, tamper: false, battery_ok: true } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/paradox_magellan"],
}])

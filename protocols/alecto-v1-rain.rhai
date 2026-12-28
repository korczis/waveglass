// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Alecto V1 rain", category: "weather",
  about: "The rain gauge of an older weather station: how much rain fell since it was started, with a short sum.",
  line: #{ zero: [465, 2031], one: [465, 4058], mark: [465, 8900] },
  frame: #{ bits: 36, repeats: 8 },
  fields: [field("id", 8, #{ lsb: true }), field("battery_ok", 1, #{ flip: true }), fixed(7, 108), field("rain", 16, #{ lsb: true, scale: 0.25 }), check(4)],
  checks: [sum(4, 4, #{ over: [0, 32], lsb: true, add: 7 }), agree(3)],
  rivals: ["prologue"],
  // an invented device
  example: #{ raw: "306c0f40b", values: #{ id: 12, battery_ok: true, rain: 188 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/alectov1"],
}])

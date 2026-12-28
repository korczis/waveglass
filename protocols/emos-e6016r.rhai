// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The owner of one tells that each tip of its paddle is 0.7 mm, and recorded two tips. Sixteen bits are not known.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "EMOS E6016R", category: "weather",
  about: "The rain gauge of the EMOS E6016 weather station. Each tip of its paddle is 0.7 mm. It sends each reading five times, with a sum of its bytes.",
  models: ["EMOS E6016R"],
  line: #{ zero: [245, 732], one: [732, 245], mark: [2930, 1952] },
  frame: #{ bits: 72, repeats: 5 },
  fields: [fixed(24, 0xaaa58a), field("id", 8), spare(16), field("rain", 16, #{ scale: 0.7 }), check(8)],
  checks: [sum(8, 8, #{ over: [0, 64] }), agree(3)],
  // an invented device
  example: #{ raw: "aaa58a5a0000002053", values: #{ id: 90, rain: 22.4 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/emos_e6016r"],
}])

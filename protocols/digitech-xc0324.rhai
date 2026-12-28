// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// Only the gap says which bit it is. A row begins with a pulse a quarter shorter than the others, and that is
// all that parts one row from the next, so the times are held to 13 %.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Digitech XC0324", category: "weather",
  about: "An outdoor thermometer of the Digitech weather stations. It sends each reading three times, with a check.",
  models: ["Digitech XC0324"],
  line: #{ zero: [440, 538], one: [440, 1027], mark: [328, 538], tolerance: 0.13 },
  frame: #{ bits: 48, repeats: 3 },
  fields: [
    fixed(8, 0x5f), field("id", 8), field("temperature", 12, #{ lsb: true, add: -400, scale: 0.1 }), spare(12), check(8),
  ],
  checks: [xor(8, #{ over: [0, 40] }), agree(2)],
  // an invented device
  example: #{ raw: "5f5ae64000a3", values: #{ id: 90, temperature: 21.5 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/XC-0324"],
}])

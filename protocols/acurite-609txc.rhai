// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Acurite 609TXC", category: "weather",
  about: "An outdoor thermometer and hygrometer of AcuRite. It sends each reading six times, with a sum of its bytes.",
  models: ["AcuRite 609TXC"],
  line: #{ zero: [480, 1018], one: [480, 2014], mark: [480, 8966] },
  frame: #{ bits: 40, repeats: 6 },
  fields: [
    field("id", 8), field("battery_ok", 1, #{ flip: true }), fixed(3, 2), field("temperature", 12, #{ signed: true, scale: 0.1 }),
    field("humidity", 8), check(8),
  ],
  checks: [sum(8, 8, #{ over: [0, 32] }), agree(3)],
  // an invented device
  example: #{ raw: "5a2f9d2c52", values: #{ id: 90, battery_ok: true, temperature: -9.9, humidity: 44 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/acurite/Acurite_609A1TX"],
}])

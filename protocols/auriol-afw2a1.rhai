// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Auriol AFW2A1", category: "weather",
  about: "A thermometer and hygrometer whose frame has the shape of a Nexus-TH and another constant in the middle.",
  models: ["Auriol AFW2A1"],
  line: #{ zero: [500, 1000], one: [500, 2000], mark: [500, 4000] },
  frame: #{ bits: 36, repeats: 12 },
  fields: [
    field("id", 8), field("battery_ok", 1), field("pressed", 1), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), fixed(4, 10), field("humidity", 8),
  ],
  // an invented device
  example: #{ raw: "5a90c1a33", values: #{ id: 90, battery_ok: true, pressed: false, channel: 2, temperature: 19.3, humidity: 51 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/auriol/Auriol_AFW2A1"],
}])

// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "Opus XT300", category: "weather",
  about: "A soil moisture probe. It sends how wet and how warm the soil is, with a sum of its bytes.",
  models: ["Opus XT300"],
  line: #{ zero: [1364, 948], one: [532, 948] },
  frame: #{ bits: 40, lead: [6, 9] },
  fields: [fixed(6, 21), field("channel", 2), field("moisture", 8), field("temperature", 8, #{ add: -40 }), fixed(8, 255), check(8)],
  checks: [sum(8, 8, #{ over: [0, 32] })],
  // an invented device
  example: #{ raw: "562f3dffc1", values: #{ channel: 2, moisture: 47, temperature: 21 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/Opus-XT300"],
}])

// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The speed is counted in fifths of a metre a second; alecto-v1-gust.rhai is the other message.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Alecto V1 wind", category: "weather", device: "alecto-v1-wind",
  about: "The wind sensor of an older weather station: how fast the wind blows. It stands in one row with the gusts and the direction the sensor sends beside it.",
  line: #{ zero: [477, 2007], one: [477, 3991], mark: [477, 8900] },
  frame: #{ bits: 36, repeats: 3 },
  fields: [
    field("id", 8, #{ lsb: true }), field("battery_ok", 1, #{ flip: true }), fixed(7, 104), fixed(8, 0), field("wind", 8, #{ lsb: true, scale: 0.72 }), check(4),
  ],
  checks: [sum(4, 4, #{ over: [0, 32], lsb: true, minus: true, add: 1 }), agree(3)],
  rivals: ["prologue"], // it has no check, and four bits here do not decide
  // an invented device
  example: #{ raw: "38680030f", values: #{ id: 28, battery_ok: true, wind: 8.64 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/alectov1", "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/auriol/Auriol_H13726A"],
}])

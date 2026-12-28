// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The other message of the sensor in alecto-v1-wind.rhai.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Alecto V1 gust", category: "weather", device: "alecto-v1-wind",
  about: "The second message of an older wind sensor: how fast its gusts are and where the wind comes from.",
  line: #{ zero: [477, 2007], one: [477, 3991], mark: [477, 8900] },
  frame: #{ bits: 36, repeats: 3 },
  fields: [
    field("id", 8, #{ lsb: true }), field("battery_ok", 1, #{ flip: true }), fixed(6, 55),
    field("wind_from", 9, #{ lsb: true }), field("gust", 8, #{ lsb: true, scale: 0.72 }), check(4),
  ],
  checks: [sum(4, 4, #{ over: [0, 32], lsb: true, minus: true, add: 1 }), agree(3)],
  rivals: ["prologue"], // it has no check, and four bits here do not decide
  // an invented device
  example: #{ raw: "386f0e288", values: #{ id: 28, battery_ok: true, wind_from: 225, gust: 14.4 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/alectov1", "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/auriol/Auriol_H13726A"],
}])

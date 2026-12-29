// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "TX141W", category: "weather",
  about: "An outdoor thermometer and hygrometer of LaCrosse. It sends each reading three times or more, with a check.",
  models: ["LaCrosse TX141W"],
  line: #{ zero: [240, 490], one: [485, 246], mark: [733, 733] }, // a frame's bits stand turned over: a long pulse is a zero there
  frame: #{ bits: 64, repeats: 3, tail: 1 },
  fields: [
    fixed(5, 1), field("id", 19), spare(1), field("pressed", 1), field("channel", 2), spare(4),
    field("temperature", 12, #{ add: -500, scale: 0.1 }), fixed(4, 0), field("humidity", 8), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 56] }), agree(2)],
  // an invented device
  example: #{ raw: "0923450019f02a0c", values: #{ id: 74565, pressed: false, channel: 0, temperature: -8.5, humidity: 42 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/lacrosse/tx141w"],
}])

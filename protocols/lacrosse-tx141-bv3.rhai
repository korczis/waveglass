// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The eight bits after the temperature are the sum of the three bytes before them and 86, less 255 as often as
// it goes. No check of a record can say so yet, and none is published: three equal rows prove a reading, and a burst
// another record reads too is open.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "LaCrosse TX141-Bv3", category: "weather",
  about: "An outdoor thermometer of LaCrosse without a hygrometer, a later make. It sends each reading four times or more.",
  models: ["LaCrosse TX141-Bv3"],
  line: #{ zero: [216, 518], one: [460, 272], mark: [950, 1000] },
  frame: #{ bits: 33, repeats: 4 },
  fields: [
    field("id", 8), field("battery_ok", 1), field("pressed", 1), field("channel", 2),
    field("temperature", 12, #{ add: -500, scale: 0.1 }), spare(8), spare(1),
  ],
  // an invented device
  example: #{ raw: "5a92cb000", values: #{ id: 90, battery_ok: true, pressed: false, channel: 1, temperature: 21.5 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/lacrosse/tx141-bv3"],
}])

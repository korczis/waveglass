// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// What its last eight bits check by was not found, so only equal rows prove a reading.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "GT-WT-03", category: "weather",
  about: "A thermometer and hygrometer that repeats each reading more than twenty times.",
  models: ["GlobalTronics GT-WT-03"],
  line: #{ zero: [244, 611], one: [611, 244], mark: [855, 855] },
  frame: #{ bits: 41, repeats: 23 },
  fields: [
    field("id", 8), field("humidity", 8), field("battery_ok", 1, #{ flip: true }), field("pressed", 1), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), spare(8), fixed(1, 0),
  ],
  // an invented device
  example: #{ raw: "5a341ff2000", values: #{ id: 90, humidity: 52, battery_ok: true, pressed: false, channel: 2, temperature: -1.4 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/GT-WT-03"],
}])

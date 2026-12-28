// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// A thermometer without a hygrometer, filed as a Prologue, sends the same 37 bits with a humidity of 0: it is not
// this one, and its battery flag may mean the opposite.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "ThermoPro TX-2", category: "weather",
  about: "The outdoor thermometer and hygrometer of a room station. Its frame is that of a Prologue with one more bit and the battery flag turned over.",
  models: ["ThermoPro TX-2"],
  line: #{ zero: [500, 1912], one: [500, 3836], mark: [500, 8700] },
  frame: #{ bits: 37, repeats: 7 },
  fields: [
    fixed(4, 9), field("id", 8), field("battery_ok", 1, #{ flip: true }), field("pressed", 1), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), field("humidity", 8, #{ min: 1 }), fixed(1, 1),
  ],
  // an invented device
  example: #{ raw: "95a1107331", values: #{ id: 90, battery_ok: true, pressed: false, channel: 2, temperature: 26.3, humidity: 51 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/thermopro_tx2"],
}])

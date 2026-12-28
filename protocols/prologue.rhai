// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The first four bits are 9 or 5 in every recording. A frame without a hygrometer sends 204 as humidity.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Prologue", category: "weather",
  about: "Thermometers with or without a hygrometer. A frame has no check: only equal rows prove a reading.",
  models: ["Prologue"],
  line: #{ zero: [500, 1950], one: [500, 3870], mark: [500, 8700] },
  frame: #{ bits: 36, repeats: 7 },
  fields: [
    one_of(4, [9, 5]), field("id", 8), field("battery_ok", 1), field("pressed", 1), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), field("humidity", 8, #{ absent: 204 }),
  ],
  rivals: ["alecto-v1", "alecto-v1-rain", "alecto-v1-wind", "alecto-v1-gust"], // their sum has four bits, which a frame of this one passes by chance
  // an invented device
  example: #{ raw: "95a90bf3c", values: #{ id: 90, battery_ok: true, pressed: false, channel: 2, temperature: 19.1, humidity: 60 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/prologue"],
}])

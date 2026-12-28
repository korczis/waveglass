// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// A long pulse is a one. The temperature is sent in Fahrenheit.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Bresser 3CH", category: "weather",
  about: "A thermometer and hygrometer with three channels. It repeats each reading, with a sum of its bytes.",
  models: ["Bresser 3CH", "Ascot"],
  line: #{ zero: [290, 590], one: [581, 297], mark: [870, 890] },
  frame: #{ bits: 40, repeats: 15, tail: 1 },
  fields: [
    field("id", 8), field("battery_ok", 1, #{ flip: true }), spare(1), field("channel", 2),
    field("temperature", 12, #{ add: -900, scale: 0.1, fahrenheit: true }), field("humidity", 8), check(8),
  ],
  checks: [sum(8, 8, #{ over: [0, 32] }), agree(3)],
  // an invented device
  example: #{ raw: "5a263141f2", values: #{ id: 90, battery_ok: true, channel: 2, temperature: 20.3, humidity: 65 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/Ascot"],
}])

// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The battery is left out: two published readings of one and the same frame call it good and low.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Vauno EN8822", category: "weather",
  about: "A thermometer and hygrometer with three channels, also sold by Auriol. It sends each reading six times, with a sum of its digits.",
  models: ["Vauno EN8822C", "Auriol AHFL", "Auriol AFT 77 A1"],
  line: #{ zero: [600, 2065], one: [600, 4125], mark: [600, 8950] },
  frame: #{ bits: 42, repeats: 6 },
  fields: [
    field("id", 8), spare(2), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), field("humidity", 7), spare(5), check(6),
  ],
  checks: [sum(6, 4, #{ over: [0, 36] }), agree(3)],
  // an invented device
  example: #{ raw: "5a10d7740b3", values: #{ id: 90, channel: 2, temperature: 21.5, humidity: 58 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/vauno-en8822c-1", "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/auriol/Auriol_AFT77A1"],
}])

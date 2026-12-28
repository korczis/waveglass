// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// What the bits before the channel and after the temperature say was not found.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Eurochron EFTH-800", category: "weather",
  about: "An outdoor thermometer and hygrometer. It sends each reading two times or more, with a check.",
  models: ["Eurochron EFTH-800"],
  line: #{ zero: [246, 488], one: [488, 246], mark: [735, 733] },
  frame: #{ bits: 48, repeats: 5, tail: 1 },
  fields: [
    spare(1), field("channel", 3, #{ add: 1 }), field("id", 12), spare(1), field("temperature", 11, #{ add: -1024, scale: 0.1 }), spare(4),
    field("humidity", 8, #{ bcd: true }), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 40] }), agree(2)],
  // an invented device
  example: #{ raw: "1b7834a03589", values: #{ channel: 2, id: 2936, temperature: -18.2, humidity: 35 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/Eurochron-EFTH800"],
}])

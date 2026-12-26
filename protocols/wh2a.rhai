// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// No recording is below zero, so how a frost is written is not known: such a frame is not read.
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "WH2A", category: "weather",
  about: "An outdoor thermometer like the WH2 that adds a sum of its bytes after the check, so nothing else is taken for it.",
  models: ["Fine Offset WH2A"],
  line: #{ zero: [1476, 966], one: [499, 966] },
  frame: #{ bits: 48, lead: [6, 9] },
  fields: [
    fixed(4, 4), field("id", 8), fixed(1, 0), field("temperature", 11, #{ scale: 0.1 }), field("humidity", 8, #{ absent: 255 }), check(8), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 32] }), sum(8, 8, #{ over: [0, 40] })],
  // an invented device
  example: #{ raw: "45a0d729bda2", values: #{ id: 90, temperature: 21.5, humidity: 41 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/fineoffset"],
}])

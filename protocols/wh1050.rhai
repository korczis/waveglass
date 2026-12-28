// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "WH1050", category: "weather",
  about: "The mast of a weather station without a wind vane: temperature, humidity, wind and rain in one frame, with a check.",
  models: ["Fine Offset WH1050"],
  line: #{ zero: [1465, 980], one: [485, 980] },
  frame: #{ bits: 72, lead: [6, 9] },
  fields: [
    fixed(4, 5), field("id", 8), spare(1), field("temperature", 11, #{ add: -400, scale: 0.1 }), field("humidity", 8),
    field("wind", 8, #{ scale: 1.224 }), field("gust", 8, #{ scale: 1.224 }), field("rain", 16, #{ scale: 0.3 }), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 64] })],
  // an invented device
  example: #{ raw: "55a13b290a14002dc7", values: #{ id: 90, temperature: -8.5, humidity: 41, wind: 12.24, gust: 24.48, rain: 13.5 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/fineoffset/fineoffset_wh1050"],
}])

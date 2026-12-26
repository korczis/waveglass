// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// Its type is 1010, whose first one cannot be told from the preamble. So it is counted there, and the
// check starts from what it leaves: 0x31 in place of 0.
// The same mast also sends the time of a radio clock, as another frame that is not read here.
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "WH1080", category: "weather",
  about: "The mast of a weather station with a wind vane: temperature, humidity, wind, its direction and rain in one frame, with a check.",
  models: ["Fine Offset WH1080"],
  line: #{ zero: [1465, 1036], one: [490, 1036] },
  frame: #{ bits: 79, lead: [7, 10] },
  fields: [
    fixed(3, 2), field("id", 8), spare(1), field("temperature", 11, #{ add: -400, scale: 0.1 }), field("humidity", 8),
    field("wind", 8, #{ scale: 1.224 }), field("gust", 8, #{ scale: 1.224 }), spare(4), field("rain", 12, #{ scale: 0.3 }),
    spare(4), field("wind_from", 4, #{ scale: 22.5 }), check(8),
  ],
  checks: [crc(8, 0x31, 0x31, #{ over: [0, 71] })],
  // an invented device
  example: #{ raw: "4b44ce78020604ca1dc0", values: #{ id: 90, temperature: 21.5, humidity: 60, wind: 1.224, gust: 3.672, rain: 183.9, wind_from: 315 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/fineoffset"],
}])

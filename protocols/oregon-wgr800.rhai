// Oregon Scientific's wind sensor of the third generation, by the same two descriptions as oregon-thgr810.rhai.
// Its published frame was computed again: the sum holds. The two call the first speed the current one and
// the gust; it is the gust here, as the average stands beside it.
compose([base("modulation/ook-433"), base("coding/manchester"), base("framing/checked"), #{
  label: "Oregon WGR800", category: "weather",
  about: "The wind sensor of newer Oregon Scientific weather stations: where the wind comes from, its speed and its gusts, with a sum of its digits.",
  models: ["Oregon Scientific WGR800"],
  line: #{ cell: 488, gap: 10000 }, // 1024 bits a second; the lowest bit of each digit goes first
  frame: #{ bits: 76, after: [16, 0xfff5] }, // the ones of the preamble, then the digit A
  fields: [
    one_of(16, [0x8912, 0x8992]), spare(4), field("id", 8, #{ lsb: true }), spare(2), field("battery_ok", 1, #{ flip: true }), spare(1),
    field("wind_from", 4, #{ lsb: true, scale: 22.5 }), spare(8),
    field("gust", 12, #{ lsb: true, bcd: true, scale: 0.36 }), field("wind", 12, #{ lsb: true, bcd: true, scale: 0.36 }), check(8), // sent in tenths of a metre a second
  ],
  checks: [sum(8, 4, #{ over: [0, 68], lsb: true })],
  // an invented device: the published frame with the bits nobody knows at zero (test/protocols.test.mjs reads it whole)
  example: #{ raw: "89120170000e00200ec", values: #{ id: 232, battery_ok: true, wind_from: 0, gust: 2.52, wind: 1.44 } },
  sources: ["https://github.com/robwlakes/ArduinoWeatherOS", "http://www.osengr.org/WxShield/Downloads/Weather-Sensor-RF-Protocols.pdf"],
}])

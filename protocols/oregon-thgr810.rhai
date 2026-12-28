// Oregon Scientific's thermometer and hygrometer of the third generation. The layout is that of two people
// who measured it, osengr with an oscilloscope and R. W. Lakes on a WMR86. The frame published by the second
// was computed again: its sum holds. The check after the sum is described by one of them alone, so it is not asked for.
compose([base("modulation/ook-433"), base("coding/manchester"), base("framing/checked"), #{
  label: "Oregon THGR810", category: "weather",
  about: "An outdoor thermometer and hygrometer of newer Oregon Scientific weather stations, with a sum of its digits.",
  models: ["Oregon Scientific THGR810", "Oregon Scientific THGN801", "Oregon Scientific THGR8101"],
  line: #{ cell: 488, gap: 10000 }, // 1024 bits a second; the lowest bit of each digit goes first
  frame: #{ bits: 68, after: [16, 0xfff5] }, // the ones of the preamble, then the digit A
  fields: [
    one_of(16, [0xf142, 0xf1d2]), field("channel", 4, #{ lsb: true }), field("id", 8, #{ lsb: true }), spare(2), field("battery_ok", 1, #{ flip: true }), spare(1),
    field("temperature", 16, #{ lsb: true, bcd: true, magnitude: true, scale: 0.1 }), field("humidity", 8, #{ lsb: true, bcd: true }), spare(4), check(8),
  ],
  checks: [sum(8, 4, #{ over: [0, 60], lsb: true })],
  // an invented device: the published frame with the bits nobody knows at zero (test/protocols.test.mjs reads it whole)
  example: #{ raw: "f14283d0924002012", values: #{ channel: 1, id: 188, battery_ok: true, temperature: 24.9, humidity: 40 } },
  sources: ["https://github.com/robwlakes/ArduinoWeatherOS", "http://www.osengr.org/WxShield/Downloads/Weather-Sensor-RF-Protocols.pdf"],
}])

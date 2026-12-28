// Ambient Weather's outdoor thermometer and hygrometer, from the posts of those who measured it. The check
// was derived by one of them from thirteen thousand messages of his own; it holds for the frames another
// had printed before it was known, which were computed again. That a one is a pulse and then a gap, the second
// first byte 46, and which way the battery flag is meant were measured in recordings (protocols/captures.json).
compose([base("modulation/ook-433"), base("coding/manchester"), base("framing/checked"), #{
  label: "Ambient F007TH", category: "weather",
  about: "An outdoor thermometer and hygrometer with eight channels. It sends three copies about once a minute, each with a digest.",
  models: ["Ambient Weather F007TH"],
  line: #{ cell: 488, gap: 10000 },
  frame: #{ bits: 48, after: [12, 0xffd] }, // the ones of the preamble, then a zero and a one
  fields: [
    one_of(8, [0x45, 0x46]), field("id", 8), field("battery_ok", 1, #{ flip: true }), field("channel", 3, #{ add: 1 }),
    field("temperature", 12, #{ add: -400, scale: 0.1, fahrenheit: true }), field("humidity", 8), check(8),
  ],
  checks: [lfsr(8, 0x98, 0x3e, #{ over: [0, 40], xor: 0x64 })],
  example: #{ raw: "45e8146522ca", values: #{ id: 232, battery_ok: true, channel: 2, temperature: 22.5, humidity: 34 } }, // 72.5 degrees Fahrenheit
  sources: ["https://forum.arduino.cc/t/208820", "https://eclecticmusingsofachaoticmind.wordpress.com/2015/01/21/home-automation-temperature-sensors/", "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/ambient_weather"],
}])

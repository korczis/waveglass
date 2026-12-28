// Fine Offset's outdoor thermometer and hygrometer, sold under many names.
// From Luc Small's description of the Maplin station's sensor: the pulses, the order of the fields and
// the polynomial. It leaves two things open, and both were measured on recordings (kept outside this
// repository, protocols/captures.json): the remainder starts at 0 (the one start of 256 that fits every
// frame), and a temperature below zero is a sign and an amount, not a complement of two.
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "WH2", category: "weather",
  about: "The outdoor thermometer of cheap weather stations, with or without a hygrometer. It sends one frame about every 48 seconds, with a check that a damaged frame does not pass.",
  models: ["Fine Offset WH2", "Telldus 313159", "Telldus 313160", "Rosenborg 66796"],
  line: #{ zero: [1500, 1000], one: [500, 1000] }, // microseconds: pulse, gap
  frame: #{ bits: 40, lead: [6, 9] }, // the ones before it: 8 are described, 7 to 9 were recorded
  fields: [
    fixed(4, 4), field("id", 8), field("temperature", 12, #{ magnitude: true, scale: 0.1 }),
    field("humidity", 8, #{ absent: 255 }), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 32] })],
  // an invented device; -8.5 degrees, 41 %
  rivals: ["wh5"], // the same frame after seven ones
  example: #{ raw: "45a8552915", values: #{ id: 90, temperature: -8.5, humidity: 41 } },
  sources: ["http://lucsmall.com/2012/04/29/weather-station-hacking-part-2/"],
}])

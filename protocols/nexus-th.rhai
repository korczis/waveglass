// Room and garden thermometers sold under many names.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Nexus-TH", category: "weather",
  about: "Room and garden thermometers with a hygrometer, sold under many names. One sends its reading about once a minute, twelve times in a row.",
  line: #{ zero: [500, 1000], one: [500, 2000], mark: [500, 4000] }, // microseconds: pulse, gap
  frame: #{ bits: 36, repeats: 12 },
  fields: [
    field("id", 8), field("battery_ok", 1), fixed(1, 0), field("channel", 2, #{ add: 1 }),
    field("temperature", 12, #{ signed: true, scale: 0.1 }), fixed(4, 15), field("humidity", 8),
  ],
  // an invented device; channel 2, -1.2 degrees, 63 %
  example: #{ raw: "5a9ff4f3f", values: #{ id: 90, battery_ok: true, channel: 2, temperature: -1.2, humidity: 63 } },
  sources: ["https://github.com/Binky7/nexus433"],
}])

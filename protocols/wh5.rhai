// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// Its frame is a WH2's bit for bit, check and all, and its temperature starts 40 degrees lower: the same
// bits are 22.5 degrees here and 62.5 there. A WH2 sends eight ones before the frame and this one seven, and
// a receiver may lose one. So with eight ones it is a WH2, and with fewer the burst stays open.
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "WH5", category: "weather",
  about: "A thermometer and hygrometer whose frame is that of a WH2 with another meaning of the temperature. Where the two cannot be told apart, no temperature is shown.",
  models: ["Fine Offset WH5", "Imagintronix WH5"],
  line: #{ zero: [1420, 1000], one: [440, 1000] },
  frame: #{ bits: 40, lead: [6, 7] },
  fields: [fixed(4, 4), field("id", 8), field("temperature", 12, #{ add: -400, scale: 0.1 }), field("humidity", 8), check(8)],
  checks: [crc(8, 0x31, 0, #{ over: [0, 32] })],
  rivals: ["wh2"],
  // an invented device
  example: #{ raw: "4032712db4", values: #{ id: 3, temperature: 22.5, humidity: 45 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/imagintronix_wh5"],
}])

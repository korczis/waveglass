// The humidity of the sensors in lacrosse-tx3.rhai: the same frame, another type and no offset.
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "LaCrosse TX3 humidity", category: "weather", device: "lacrosse-tx3",
  about: "The second message of an older LaCrosse outdoor sensor: how humid the air is. It stands in one row with the temperature the sensor sends beside it.",
  models: ["LaCrosse TX3-TH", "LaCrosse TX4"],
  line: #{ zero: [1300, 1050], one: [500, 1050] }, // microseconds: pulse, gap
  frame: #{ bits: 44 },
  fields: [
    fixed(8, 10), fixed(4, 14), field("id", 7), check(1), field("humidity", 12, #{ bcd: true, scale: 0.1 }),
    check(8), check(4), // the first eight are the first two digits once more
  ],
  checks: [parity(#{ over: [20, 12] }), xor(8, #{ over: [20, 8] }), sum(4, 4, #{ over: [0, 40] })],
  example: #{ raw: "0aecc60060c", values: #{ id: 102, humidity: 60 } }, // the second frame of the page
  sources: ["https://www.f6fbb.org/domo/sensors/tx3_th.php", "https://www.f6fbb.org/domo/sensors/tx_signals.php"],
}])

// The temperature of LaCrosse's older sensors; lacrosse-tx3-humidity.rhai is their other message.
// From the pages of F6FBB, who measured a TX3-TH with a logic analyser: the lengths, the fields, the parity
// and the sum. The eight frames published there were computed again, and one of them is a frame the sum
// passes and the parity refuses, so both are asked for.
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "LaCrosse TX3", category: "weather", device: "lacrosse-tx3",
  about: "The outdoor sensors of older LaCrosse weather stations. The temperature and the humidity are two messages, each with a parity bit and a sum.",
  models: ["LaCrosse TX3-TH", "LaCrosse TX4"],
  line: #{ zero: [1300, 1050], one: [500, 1050] }, // microseconds: pulse, gap
  frame: #{ bits: 44 },
  fields: [
    fixed(8, 10), fixed(4, 0), field("id", 7), check(1), field("temperature", 12, #{ bcd: true, add: -500, scale: 0.1 }),
    check(8), check(4), // the first eight are the first two digits once more
  ],
  checks: [parity(#{ over: [20, 12] }), xor(8, #{ over: [20, 8] }), sum(4, 4, #{ over: [0, 40] })],
  example: #{ raw: "0a00e73173d", values: #{ id: 7, temperature: 23.1 } }, // the first frame of the page
  sources: ["https://www.f6fbb.org/domo/sensors/tx3_th.php", "https://www.f6fbb.org/domo/sensors/tx_signals.php"],
}])

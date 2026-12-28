// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// Every number is sent with its lowest bit first. The check is a sum of four bits, so equal rows are asked for too.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Alecto V1", category: "weather",
  about: "The thermometer and hygrometer of an older weather station. It repeats each reading, with a short sum.",
  line: #{ zero: [477, 2007], one: [477, 3991], mark: [477, 8900] },
  frame: #{ bits: 36, repeats: 7 },
  fields: [
    field("id", 8, #{ lsb: true }), field("battery_ok", 1, #{ flip: true }), one_of(2, [0, 1, 2]), spare(1),
    field("temperature", 12, #{ lsb: true, signed: true, scale: 0.1 }), field("humidity", 8, #{ lsb: true, bcd: true }), check(4),
  ],
  checks: [sum(4, 4, #{ over: [0, 32], lsb: true, minus: true, add: 1 }), agree(3)],
  rivals: ["prologue"],
  // an invented device
  example: #{ raw: "3400486ca", values: #{ id: 44, battery_ok: true, temperature: 28.8, humidity: 36 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/alectov1"],
}])

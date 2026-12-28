// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
// The rain is counted in two bytes with a constant between them, which no field of a record can say yet: it is not
// shown rather than shown wrong. In the one recording with a low battery the bit after it is a one too.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "TFA Drop", category: "weather",
  about: "A rain gauge of TFA Dostmann, also sold by LaCrosse. It sends each reading several times, with a check. How much it rained is not read yet.",
  models: ["TFA Drop 30.3233.01", "LaCrosse TX14R"],
  line: #{ zero: [232, 500], one: [472, 262], mark: [714, 756] },
  frame: #{ bits: 64, repeats: 6, tail: 1 },
  fields: [
    fixed(4, 3), field("id", 20), field("battery_ok", 1, #{ flip: true }), spare(15), fixed(8, 0xaa), spare(8), check(8),
  ],
  checks: [lfsr(8, 0x98, 0xc2, #{ over: [0, 56] }), agree(2)],
  // an invented device
  example: #{ raw: "3123450000aa00ae", values: #{ id: 74565, battery_ok: true } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/TFA-Drop-30.3233.01", "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/lacrosse/tx14r"],
}])

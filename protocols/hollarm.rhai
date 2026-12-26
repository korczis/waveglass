// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/proven"), #{
  label: "Hollarm", category: "remote",
  about: "A remote control with a number that never changes and a sum of its bytes.",
  models: ["Hollarm"],
  line: #{ unit: [165, 235], zero: [1, 5], one: [1, 8], mark: [1, 12], tolerance: 0.19 },
  frame: #{ bits: 40, repeats: 15, tail: 1 },
  fields: [field("id", 24), fixed(4, 2), field("button", 4), check(8)],
  checks: [sum(8, 8, #{ over: [0, 32] }), agree(3)],
  // an invented device
  example: #{ raw: "12345622be", values: #{ id: 1193046, button: 2 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/hollarm"],
}])

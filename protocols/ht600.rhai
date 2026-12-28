// Holtek's 3^18 encoders: eighteen pins, each low, high or open, sent in the order 0 to 17 whatever the
// package brings out. A pin that is not brought out is sent as open, one of the data pins 12 to 17 as low,
// so the parts of the series differ only in pins that never change and the frame names none of them.
// Written from the maker's data sheet of 2 October 1997 (p. 4 the word, p. 5 the pins, p. 6 the example).
// Every pin is drawn low first, then high, so the record is first: "gap". High is long gap and short
// pulse twice (11), low short gap and long pulse twice (00), open one of each (10).
// The word opens with 36 units of silence and thirteen units of sync: a pulse of one, then 1-2, 2-1, 1-2,
// 2-1. In this coding that is the mark [36, 1] and the bits 0101, twice the pair that is no pin, so
// no pin can be taken for the sync. Three words are sent for a press, the least three equal rows need.
// No real frame has been heard yet: the maker's drawing is all there is.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "HT600", category: "remote",
  about: "Holtek's 3^18 encoders in car and house alarms, garage doors and cordless remotes: eighteen pins, each wired low, high or left open. The code never changes, so a remote once heard is known for good.",
  models: ["HT600", "HT640", "HT680", "HT6187", "HT6207", "HT6247"],
  line: #{ unit: [150, 650], first: "gap", zero: [1, 2], one: [2, 1], mark: [36, 1], open: 2, tolerance: 0.3 },
  frame: #{ bits: 40, repeats: 3 },
  // the pins 0 to 11 and 12 to 17 as numbers to the base of three, the first pin highest: low 0, high 1, open 2
  fields: [fixed(4, 5), field("id", 24, #{ digits: [0, 1, 2] }), field("button", 12, #{ digits: [0, 1, 2] })],
  // the data sheet's HT680: 0 Z 0 1 Z Z 1 Z 0 0 Z Z, Z Z Z 1 Z Z
  example: #{ raw: "523ae0aaba", values: #{ id: 130904, button: 719 } },
  sources: ["https://docs.rs-online.com/adca/0900766b8002aab7.pdf"],
}])

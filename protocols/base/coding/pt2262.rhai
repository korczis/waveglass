// The line of the PT2262 and its copies (HX2262, SC5262), and of the chips that key like them: a short or a
// long pulse in a period of four units, two of them a pin. A pin that is low is 00, one that is high 11,
// one left open 01. The unit follows a resistor. It has the range of the EV1527, whose pulses are the
// same: a burst that fits both is then read by both, and said to be open.
#{ line: #{ unit: [150, 600], zero: [1, 3], one: [3, 1], mark: [1, 31], open: 1, tolerance: 0.35 } }

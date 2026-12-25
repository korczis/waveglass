// The learning-code chip of doorbells, door contacts and the cheapest remotes.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "EV1527", category: "remote",
  about: "The learning-code chip in doorbells, door contacts, motion sensors and cheap remotes. It sends the same number every time, so whoever has heard it once knows it for good.",
  // in units of the chip's own clock, which a resistor sets differently in every product
  line: #{ unit: [150, 600], zero: [1, 3], one: [3, 1], mark: [1, 31], tolerance: 0.35 },
  frame: #{ bits: 24, repeats: 4 },
  fields: [field("id", 20), field("button", 4)],
  example: #{ raw: "5a5a58", values: #{ id: 370085, button: 8 } },
  sources: ["https://www.alldatasheet.com/html-pdf/1138127/SILVAN/EV1527/507/2/EV1527.html"],
}])

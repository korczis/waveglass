// Holtek's 2^12-series encoder (HT12E): eight address bits set by DIP switches or solder and four
// data bits for the buttons, behind cheap remotes, doorbells, alarm fobs and gate openers. A fixed
// code: it sends the same number every time, so whoever has heard it once knows it for good.
// Clean-room from the Holtek datasheet (Fig.4 composition, Fig.5 address/data waveform, Fig. on
// p.8 worked example); no code from any other project. Over-air pulse ratio is datasheet-derived
// (1/3-bit element); a real capture confirms the sub-cycle count and the sync length.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "HT12E", category: "remote",
  about: "The Holtek 2^12 encoder: eight address bits (DIP switches or solder) and four data bits for the buttons, sent four times per press at 433.92 MHz. A fixed code — heard once, known for good.",
  // the chip's oscillator is set by a resistor, so the times are multiples of a unit read per burst
  line: #{ unit: [150, 650], zero: [1, 2], one: [2, 1], mark: [1, 12], tolerance: 0.3 },
  frame: #{ bits: 12, repeats: 4 },
  fields: [field("id", 8), field("button", 4)],
  // Holtek datasheet p.8: A0..AD11 = 1 0 1 0 0 0 1 1 1 1 1 0 -> address 10100011, data 1110
  example: #{ raw: "a3e", values: #{ id: 163, button: 14 } },
  sources: ["https://www.eleinmec.com/datasheets/ds_holtek_ht12e.pdf (Holtek 2^12 Series of Encoders, 15 Mar 1996; Fig.4, Fig.5, p.8)"],
}])

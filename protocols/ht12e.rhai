// Holtek's 2^12-series encoder (HT12E): eight address bits set by DIP switches or solder and four
// data bits for the buttons, behind cheap remotes, doorbells, alarm fobs and gate openers. Eight
// address bits are only 256 addresses, and the code is fixed (the same number every press), so it
// is weak: once a receiver is in range the fob is cheap to copy. "Known" means the code does not
// change, not that it is secret.
// Clean-room from the Holtek 2^12-Series datasheet (15 Mar 1996): Fig.4 composition, Fig.5
// address/data bit waveform, p.8 worked example. No code from any other project.
// Bit shape (Fig.5): each bit is drawn low first, then high, over three 1/3-bit elements. A "zero"
// is 1 element low then 2 high; a "one" is 2 low then 1 high. These chips key the gap before the
// pulse, so the record is first: "gap" and states each pair as [gap, pulse]: zero = [1, 2],
// one = [2, 1]. rc-switch marks HT12x inverted for the same reason.
// Pilot (Fig.4): the word opens with a 12-bit pilot held low, i.e. 36 elements of silence, then a
// one-element sync pulse; the mark is [pilot, sync] = [36, 1], and the reader skips the burst's
// opening sync. The exact sync pulse and the unit length still want a real capture to confirm; the
// field values below are the datasheet's worked example, and a hand-built datasheet waveform reads
// back to a3e (test/protocols.test.mjs).
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "HT12E", category: "remote",
  about: "The Holtek 2^12 encoder: eight address bits (DIP switches or solder) and four data bits for the buttons, sent four times per press at 433.92 MHz. A fixed code of only 256 addresses — it does not change, so a fob once heard is easy to copy.",
  // the chip's oscillator is set by a resistor, so the times are multiples of a unit read per burst.
  // At the slowest unit (650 us) the 36-element pilot is 23.4 ms, just inside algoglyph's 25 ms
  // burst-cutter quiet (dsp/burst.rs QUIET_S), so a word stays in one burst with little room to spare.
  line: #{ unit: [150, 650], first: "gap", zero: [1, 2], one: [2, 1], mark: [36, 1], tolerance: 0.3 },
  frame: #{ bits: 12, repeats: 4 },
  fields: [field("id", 8), field("button", 4)],
  // Holtek datasheet p.8: A0..AD11 = 1 0 1 0 0 0 1 1 1 1 1 0 -> address 10100011, data 1110
  example: #{ raw: "a3e", values: #{ id: 163, button: 14 } },
  sources: ["https://www.eleinmec.com/datasheets/ds_holtek_ht12e.pdf"],
}])

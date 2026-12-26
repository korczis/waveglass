// Holtek's HT6P20X (2^24 OTP encoder): twenty address bits and four data bits, followed by a
// four-bit anti-code, behind burglar/fire alarms, garage- and car-door controllers and security
// remotes. A fixed code: the same word every time, so once a receiver is in range it is cheap to
// copy; "known" means the word does not change, not that it is secret.
// Clean-room from the Holtek HT6P20X datasheet (Rev.1.70, 17 May 2010): the complete code word
// (p.3) is a 23-clock pilot, a 60-clock address period (A0..A19), a 12-clock data period (D3..D0)
// and a 4-bit anti-code, each bit three clocks of a 1/3-bit element. No code from any other
// project; facts from the datasheet.
// Anti-code (p.3): the datasheet draws it as a fixed 0101, the same for every word, NOT the
// complement of the data. It is modelled here as a fixed field, so a reading is refused unless the
// four anti-code bits are 0101 — a cheap integrity check that rejects a foreign frame.
// Bit shape (p.4): each bit is drawn low first, then high. A "zero" is 1 element low then 2 high; a
// "one" is 2 low then 1 high. The chip keys the gap before the pulse, so the record is first: "gap"
// and states each pair as [gap, pulse]: zero = [1, 2], one = [2, 1]. The pilot (23 clocks) and the
// sync pulse are the mark [23, 1], and the reader skips the burst's opening sync. The exact sync
// pulse and the unit length still want a real capture to confirm.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "HT6P20", category: "remote",
  about: "Holtek's 2^24 OTP encoder: twenty address bits and four data bits with a fixed 0101 anti-code, sent at 433.92 MHz behind alarms, gate and car-door remotes. A fixed code — it does not change, so a remote once heard is easy to copy.",
  // the oscillator is set by a resistor, so a bit's three clocks are multiples of a unit read per burst
  line: #{ unit: [150, 650], first: "gap", zero: [1, 2], one: [2, 1], mark: [23, 1], tolerance: 0.3 },
  frame: #{ bits: 28, repeats: 4 },
  // 20 address bits, 4 data bits (the buttons), then a fixed 0101 (=5) anti-code the reading must
  // match; fixed(bits, value) makes an unnamed field that is checked but not reported
  fields: [field("id", 20), field("button", 4), fixed(4, 5)],
  // datasheet: address 0x12345, data 0xa, anti-code 0101 (=5); the anti-code is checked, not reported
  example: #{ raw: "12345a5", values: #{ id: 74565, button: 10 } },
  sources: ["https://datasheetq.com/pdf-view/HT6P20B-Holtek.pdf"],
}])
